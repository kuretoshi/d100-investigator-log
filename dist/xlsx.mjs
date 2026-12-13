import { openTextZip } from './zip-text.mjs';

const MiB = 1024 * 1024;
const INVALID = 'Excelブックを読み取れません。Excelで開き直し、.xlsxで保存してください。';
const children = (node, name) => [...(node?.children ?? [])].filter(child => child.localName === name);
const first = (node, name) => children(node, name)[0];

function xml(text, rootName) {
  if (/<!DOCTYPE/i.test(text)) throw new Error(INVALID);
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  if (root?.localName !== rootName || root.getElementsByTagName('parsererror').length) throw new Error(INVALID);
  return root;
}

function partPath(base, target) {
  const origin = 'https://workbook.invalid';
  const url = new URL(target, origin + '/' + base);
  if (url.origin !== origin || url.search || url.hash) throw new Error(INVALID);
  return decodeURIComponent(url.pathname.slice(1));
}

function relationships(root) {
  return children(root, 'Relationship').filter(rel => rel.getAttribute('TargetMode') !== 'External')
    .map(rel => ({ id: rel.getAttribute('Id'), type: rel.getAttribute('Type') ?? '', path: rel.getAttribute('Target') }));
}

function richText(node) {
  return (first(node, 't')?.textContent ?? '') + children(node, 'r').map(run => first(run, 't')?.textContent ?? '').join('');
}

function column(ref) {
  let value = 0;
  for (const char of ref.match(/^[A-Z]{1,3}(?=\d+$)/)?.[0] ?? '') value = value * 26 + char.charCodeAt(0) - 64;
  return value - 1;
}

function sheetRows(root, strings) {
  return children(first(root, 'sheetData'), 'row').map((row, index) => {
    const cells = [];
    let nextColumn = 0;
    for (const cell of children(row, 'c')) {
      const ref = cell.getAttribute('r');
      const position = ref ? column(ref) : nextColumn;
      if (position < 0 || position >= 16384) throw new Error(INVALID);
      nextColumn = position + 1;
      const value = first(cell, 'v')?.textContent ?? '';
      const type = cell.getAttribute('t');
      if (type === 's') cells[position] = /^\d+$/.test(value) ? strings[Number(value)] ?? '' : '';
      else if (type === 'inlineStr') cells[position] = richText(first(cell, 'is'));
      else if (type !== 'e') cells[position] = value;
    }
    return { number: Number(row.getAttribute('r')) || index + 1, cells };
  });
}

export async function readXlsx(file) {
  if (file.size > 30 * MiB) throw new Error('Excelファイルが30MBを超えています。必要なシートを別ファイルに保存してください。');
  const zip = openTextZip(await file.arrayBuffer(), {
    invalid: INVALID,
    unsupported: 'このブラウザではExcelブックを展開できません。セルをコピーして貼り付けてください。',
    tooLarge: 'Excelブック内のデータが大きすぎます。必要なシートを別ファイルに保存してください。',
    limit: 100 * MiB, include: name => /\.(?:xml|rels)$/i.test(name),
  });
  const packageRels = zip.names.includes('_rels/.rels') ? relationships(xml(await zip.text('_rels/.rels'), 'Relationships')) : [];
  const book = packageRels.find(rel => rel.path && rel.type.endsWith('/officeDocument'));
  const bookPath = book ? partPath('', book.path) : 'xl/workbook.xml';
  const split = bookPath.lastIndexOf('/') + 1;
  const relPath = bookPath.slice(0, split) + '_rels/' + bookPath.slice(split) + '.rels';
  const workbook = xml(await zip.text(bookPath), 'workbook');
  const rels = relationships(xml(await zip.text(relPath), 'Relationships'));
  const stringsPart = rels.find(rel => rel.path && rel.type.endsWith('/sharedStrings'));
  const strings = stringsPart ? children(xml(await zip.text(partPath(bookPath, stringsPart.path)), 'sst'), 'si').map(richText) : [];
  const sheets = new Map();
  for (const sheet of children(first(workbook, 'sheets'), 'sheet')) {
    const id = [...sheet.attributes].find(attr => attr.localName === 'id' && attr.namespaceURI)?.value;
    const rel = rels.find(item => item.id === id && item.path && item.type.endsWith('/worksheet'));
    const name = sheet.getAttribute('name');
    if (name && rel) sheets.set(name, partPath(bookPath, rel.path));
  }
  if (!sheets.size) throw new Error('Excelブックに読み込めるワークシートがありません。');
  return {
    names: [...sheets.keys()],
    async rows(sheet) {
      return sheetRows(xml(await zip.text(sheets.get(sheet)), 'worksheet'), strings);
    },
  };
}
