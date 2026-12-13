import { ATTRIBUTES, difficultyTarget, editionOf, maxTarget, usesFixedThreshold, validateBackup } from './rules.mjs';
import { decodeRollCSV, inferCharacterValues, parseCells } from './roll-csv.mjs';
import { copySheetCharacter, findSheetCharacter, importId } from './import-data.mjs';
import { readXlsx } from './xlsx.mjs';

const MAX_ROWS = 20000;
const CHECK = ['技能', '技能名', '技能・能力値'];
const COMMAND = ['CCB', 'CC', 'コマンド', '判定コマンド'];
const LEVEL = { r: 'regular', h: 'hard', e: 'extreme' };
const NO_HEADER = '「技能」「出目」と「CCB」または「ダイス」の見出しがあるシートを選んでください。';
const normalized = value => String(value ?? '').normalize('NFKC').trim();
const cellsToRows = cells => cells.map((row, index) => ({ number: index + 1, cells: row }));

export function readPastedExcel(text) {
  return cellsToRows(parseCells(text, '\t', true));
}

export async function readExcelMemo(file) {
  if (/\.xlsx$/i.test(file.name)) return readXlsx(file);
  if (!/\.csv$/i.test(file.name)) throw new Error('.xlsxまたはCSVを選ぶか、Excelのセルを貼り付けてください。');
  if (file.size > 20 * 1024 * 1024) throw new Error('CSVファイルが20MBを超えています。必要な範囲を書き出してください。');
  const rows = cellsToRows(parseCells(decodeRollCSV(await file.arrayBuffer()), ',', true));
  return { names: [file.name], rows: async () => rows };
}

function columns(cells) {
  const names = cells.map(value => normalized(value).toUpperCase());
  const check = names.findIndex(name => CHECK.includes(name));
  const value = names.indexOf('出目');
  const command = names.findIndex(name => COMMAND.includes(name));
  const dice = names.indexOf('ダイス');
  if (check === -1 || value === -1 || (command === -1 && dice === -1)) return null;
  return {
    positions: { check, value, command, dice, initial: names.indexOf('初期値'), result: names.indexOf('判定'), growth: names.indexOf('成長有無') },
    mode: names[command] === 'CCB' ? 'ccb' : 'cc',
  };
}

function readCommand(text) {
  const match = normalized(text).replace(/≤/g, '<=')
    .match(/^(?:(CCB|CC)(?:[+-]\d+)?|1D100)\s*<=\s*(\d{1,4})([rhe])?(?=\s|$|[【(〈])/i);
  return match && { mode: match[1]?.toLowerCase(), target: Number(match[2]), difficulty: LEVEL[match[3]?.toLowerCase()] };
}

export function readMemoRows(rows) {
  let header;
  const entries = [];
  for (const { number, cells } of rows) {
    const found = columns(cells);
    if (found) { header = found; continue; }
    if (!header) continue;
    const fields = Object.fromEntries(Object.entries(header.positions).map(([key, index]) => [key, String(cells[index] ?? '').trim()]));
    if (!fields.value && (!fields.check || (!fields.command && !fields.dice))) continue;
    entries.push({ ...fields, number, mode: header.mode });
    if (entries.length > MAX_ROWS) throw new Error('一度に取り込めるのは2万行までです。必要な範囲に分けてください。');
  }
  if (!header) throw new Error(NO_HEADER);
  if (!entries.length) throw new Error('このシートには出目の記録がありません。');
  return entries;
}

function toRoll(entry, edition) {
  const command = readCommand(entry.command);
  const dice = readCommand(entry.dice);
  const source = command ?? dice;
  const name = normalized(entry.check);
  const valueText = normalized(entry.value);
  const value = Number(valueText);
  if (!source || !name || entry.check.length > 100 || !/^\d{1,3}$/.test(valueText) || value < 1 || value > 100) return null;
  const kind = /^(?:SAN(?:値)?|正気度)(?:チェック|ロール)?$/i.test(name) ? 'sanity'
    : /^(?:幸運|LUCK)(?:チェック|ロール)?$/i.test(name) ? 'luck' : undefined;
  const checkName = kind === 'sanity' ? '正気度' : kind === 'luck' ? '幸運' : entry.check;
  const fixed = usesFixedThreshold(edition, kind);
  const difficulty = edition === '7th' && !fixed ? command?.difficulty ?? dice?.difficulty : undefined;
  const target = source.target;
  if (target > (fixed ? 99 : maxTarget(edition))) return null;
  if (command && dice && dice.target !== target && (!difficulty || dice.target !== difficultyTarget(target, difficulty))) return null;
  const roll = { checkName, value, target, edition, source: 'excel' };
  if (kind) roll.kind = kind;
  if (difficulty && difficulty !== 'regular') roll.difficulty = difficulty;
  if (edition === '6th' && !fixed) roll.mode = command?.mode ?? dice?.mode ?? entry.mode;
  roll.note = [
    entry.command, entry.dice, checkName !== entry.check && entry.check,
    entry.initial && '初期値 ' + entry.initial, entry.result && '元の判定 ' + entry.result, entry.growth && '成長有無 ' + entry.growth,
  ].filter(Boolean).join(' · ').slice(0, 500);
  return roll;
}

function inferUnmodifiedValue(character, roll) {
  const name = normalized(roll.checkName);
  const attr = name.match(/^([A-Z]{3})\s*([×*xX]\s*([1-5]))?$/);
  const known = attr && ATTRIBUTES.find(([key]) => key === attr[1]);
  if (known) {
    const [, label] = known;
    inferCharacterValues(character, { ...roll, checkName: attr[1] + '（' + label + '）' + (attr[3] ? '×' + attr[3] : '') });
  } else if (!/(?:\/|÷|×)\s*\d+$/.test(name) && !roll.difficulty) inferCharacterValues(character, roll);
}

export function prepareExcelImport(data, selection, entries, createId, sheet) {
  const { scenarioId, scenarioName, characterId, characterName, date, origin } = selection;
  const next = structuredClone(data);
  let scenario = next.scenarios.find(item => item.id === scenarioId);
  if (scenarioId && !scenario) throw new Error('取り込み先のシナリオを選び直してください。');
  if (!scenario) {
    if (!scenarioName?.trim()) throw new Error('新しいシナリオ名を入力してください。');
    scenario = { id: createId(), name: scenarioName.trim(), date, note: '', characters: [] };
    next.scenarios.push(scenario);
  }
  let character = sheet ? findSheetCharacter(scenario.characters, sheet)
    : scenario.characters.find(char => char.id === characterId);
  if (characterId && !character) throw new Error('取り込み先の探索者を選び直してください。');
  const newCharacter = !character;
  if (newCharacter) {
    if (!sheet && !characterName?.trim()) throw new Error('新しい探索者名を入力してください。');
    character = sheet ? copySheetCharacter(sheet, createId) : {
      id: createId(), name: characterName.trim(), occupation: '', edition: selection.edition,
      attributes: Object.fromEntries(ATTRIBUTES.map(([key]) => [key, 0])), skills: [],
    };
    scenario.characters.push(character);
  }
  const inferValues = newCharacter && !sheet;
  const day = new Date(date + 'T00:00:00');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(day.getTime())) throw new Error('セッション日を入力してください。');
  const existing = new Set(next.rolls.map(roll => roll.id));
  const edition = editionOf(character);
  const seen = new Map();
  const additions = [];
  const skipped = [];
  let duplicates = 0;
  for (const [index, entry] of entries.entries()) {
    const roll = toRoll(entry, edition);
    if (!roll) { skipped.push(entry.number); continue; }
    const key = [roll.checkName, roll.target, roll.value, roll.kind, roll.mode, roll.difficulty, roll.note];
    const signature = JSON.stringify(key);
    const count = (seen.get(signature) ?? 0) + 1;
    seen.set(signature, count);
    const id = importId('excel', [scenario.id, character.id, date, origin, key, count]);
    if (existing.has(id)) { duplicates++; continue; }
    Object.assign(roll, { id, scenarioId: scenario.id, characterId: character.id, at: new Date(day.getTime() + index).toISOString() });
    if (inferValues) inferUnmodifiedValue(character, roll);
    additions.push(roll);
  }
  if (inferValues && !character.skills.length) character.skills.push({ id: createId(), name: '目星', value: 25 });
  if (additions.length) next.rolls = next.rolls.concat(additions).sort((a, b) => a.at.localeCompare(b.at));
  return {
    data: additions.length ? validateBackup(next) : data, added: additions.length, duplicates, skipped,
    firstScenarioId: scenario.id, characterId: character.id, characterName: character.name, newCharacter, edition,
    preview: additions.slice(0, 5),
  };
}
