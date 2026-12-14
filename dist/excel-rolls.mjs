import { ATTRIBUTES, difficultyTarget, editionOf, maxTarget, normalizeCharacterName, usesFixedThreshold, validateBackup } from './rules.mjs';
import { decodeRollCSV, inferCharacterValues, parseCells } from './roll-csv.mjs';
import { copySheetCharacter, findImportCharacter, importId } from './import-data.mjs';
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

export function readVideoRollList(rows) {
  const columns = { time: '時刻', category: '区分', name: 'キャラクター', check: '技能・ロール',
    target: '目標値・式', value: '出目', result: '成否・結果', memo: '備考' };
  const required = ['name', 'check', 'target', 'value'];
  let title;
  let positions;
  const entries = [];
  const characters = new Map();
  for (const { number, cells } of rows) {
    if (!positions) {
      const labels = cells.map(normalized);
      const candidate = Object.fromEntries(Object.entries(columns).map(([key, label]) => [key, labels.indexOf(label)]));
      if (required.every(key => candidate[key] >= 0)) positions = candidate;
      else if (labels.filter(Boolean).length === 1) {
        const heading = labels.find(Boolean).match(/^(.+?)\s+ロール一覧$/);
        if (heading) title = heading[1];
      }
      continue;
    }
    const entry = Object.fromEntries(Object.entries(positions).map(([key, index]) => [key, String(cells[index] ?? '').trim()]));
    if (!entry.name && !entry.check && !entry.value) continue;
    if (entry.name) {
      const key = normalizeCharacterName(entry.name);
      if (!characters.has(key)) characters.set(key, { key, name: entry.name, npc: /\bNPC\b/i.test(normalized(entry.name)) });
      if (normalized(entry.category).toUpperCase() === 'NPC') characters.get(key).npc = true;
    }
    entries.push({ ...entry, number });
    if (entries.length > MAX_ROWS) throw new Error('一度に取り込めるのは2万行までです。必要な範囲に分けてください。');
  }
  return positions ? { title, entries, characters: [...characters.values()] } : undefined;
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

function videoTime(text) {
  const time = normalized(text);
  if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(time)) return time;
  if (!/^(?:0|0?\.\d+(?:e-\d+)?|\d+(?:\.\d+)?e-\d+)$/i.test(time)) return '';
  const seconds = Math.round(Number(time) * 86400);
  if (seconds < 0 || seconds >= 86400) return '';
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
}

function toVideoRoll(entry, edition) {
  if (['その他ダイス', '成長', '報酬'].includes(normalized(entry.category))) return null;
  const target = normalized(entry.target);
  const command = /^\d{1,4}$/.test(target) ? `CCB<=${target}` : target;
  const roll = toRoll({ ...entry, command }, edition);
  if (!roll) return null;
  const time = videoTime(entry.time);
  roll.note = [time && '動画 ' + time, entry.category, roll.checkName !== entry.check && entry.check,
    entry.result && '元の判定 ' + entry.result, entry.memo].filter(Boolean).join(' · ').slice(0, 500);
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

function excelDestination(data, selection, createId) {
  const { scenarioId, scenarioName, date } = selection;
  const day = new Date(date + 'T00:00:00').getTime();
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(day)) throw new Error('セッション日を入力してください。');
  const next = structuredClone(data);
  let scenario = next.scenarios.find(item => item.id === scenarioId);
  if (scenarioId && !scenario) throw new Error('取り込み先のシナリオを選び直してください。');
  if (!scenario) {
    if (!scenarioName?.trim()) throw new Error('新しいシナリオ名を入力してください。');
    scenario = { id: createId(), name: scenarioName.trim(), date, note: '', characters: [] };
    next.scenarios.push(scenario);
  }
  return { next, scenario, day };
}

function memoCharacter(name, edition, createId) {
  return { id: createId(), name, occupation: '', edition,
    attributes: Object.fromEntries(ATTRIBUTES.map(([key]) => [key, 0])), skills: [] };
}

function finishExcelImport(data, next, additions) {
  if (!additions.length) return data;
  next.rolls = next.rolls.concat(additions).sort((a, b) => a.at.localeCompare(b.at));
  return validateBackup(next);
}

export function prepareExcelImport(data, selection, entries, createId, sheet) {
  const { characterId, characterName, date, origin } = selection;
  const { next, scenario, day } = excelDestination(data, selection, createId);
  let { character, template } = findImportCharacter(next.scenarios, scenario, characterId, sheet);
  const newCharacter = !character;
  if (newCharacter) {
    if (!template && !characterName?.trim()) throw new Error('新しい探索者名を入力してください。');
    character = template ? copySheetCharacter(template, createId) : memoCharacter(characterName.trim(), selection.edition, createId);
    scenario.characters.push(character);
  }
  const inferValues = newCharacter && !template;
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
    Object.assign(roll, { id, scenarioId: scenario.id, characterId: character.id, at: new Date(day + index).toISOString() });
    if (inferValues) inferUnmodifiedValue(character, roll);
    additions.push(roll);
  }
  if (inferValues && !character.skills.length) character.skills.push({ id: createId(), name: '目星', value: 25 });
  return {
    data: finishExcelImport(data, next, additions), added: additions.length, duplicates, skipped,
    firstScenarioId: scenario.id, characterId: character.id, characterName: character.name, newCharacter, edition,
    preview: additions.slice(0, 5),
  };
}

export function prepareVideoExcelImport(data, selection, entries, createId) {
  const { edition, date, origin, videoCharacters } = selection;
  const selected = videoCharacters && new Set(videoCharacters);
  if (selected?.size === 0) throw new Error('取り込むキャラクターを1人以上選んでください。');
  const { next, scenario, day } = excelDestination(data, selection, createId);
  const existing = new Set(next.rolls.map(roll => roll.id));
  const characters = new Map();
  const seen = new Map();
  const additions = [];
  const preview = [];
  const skipped = [];
  let duplicates = 0;
  let unselected = 0;
  for (const [index, entry] of entries.entries()) {
    const name = entry.name.trim();
    const nameKey = normalizeCharacterName(name);
    if (name && selected && !selected.has(nameKey)) { unselected++; continue; }
    const roll = toVideoRoll(entry, edition);
    if (!name || name.length > 80 || !roll) { skipped.push(entry.number); continue; }
    let person = characters.get(nameKey);
    if (!person) {
      const { character } = findImportCharacter(next.scenarios, scenario, undefined, { name, edition });
      person = { character: character ?? memoCharacter(name, edition, createId), added: 0, created: !character };
      if (person.created) scenario.characters.push(person.character);
      characters.set(nameKey, person);
    }
    const character = person.character;
    const key = [character.id, entry.time, roll.checkName, roll.target, roll.value, roll.kind, roll.mode, roll.difficulty, roll.note];
    const signature = JSON.stringify(key);
    const count = (seen.get(signature) ?? 0) + 1;
    seen.set(signature, count);
    const id = importId('excel-video', [scenario.id, date, origin, key, count]);
    if (existing.has(id)) { duplicates++; continue; }
    Object.assign(roll, { id, scenarioId: scenario.id, characterId: character.id, at: new Date(day + index).toISOString() });
    if (person.created && !/[+＋−-]\s*\d+$|誤入力/.test(entry.check)) inferUnmodifiedValue(character, roll);
    person.added++;
    additions.push(roll);
    if (preview.length < 5) preview.push({ ...roll, characterName: character.name });
  }
  const groups = Array.from(characters.values(), ({ character, added, created }) => {
    if (created && !character.skills.length) character.skills.push({ id: createId(), name: '目星', value: 25 });
    return { name: character.name, added, created };
  });
  return { data: finishExcelImport(data, next, additions), added: additions.length, duplicates, skipped, unselected,
    firstScenarioId: scenario.id, edition, groups, preview };
}
