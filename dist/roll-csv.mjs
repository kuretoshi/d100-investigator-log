import {
  ALL_RESULTS, ATTRIBUTES, DIFFICULTIES, ROLL_SOURCES, canPushRoll, classifyRecord,
  editionOf, maxTarget, usesFixedThreshold, validateBackup, validValue,
} from './rules.mjs';

const BASE_COLUMNS = ['シナリオ', '探索者', '日時', '技能・能力値', '記録時の値', '出目', '結果', 'メモ', '入力方法'];
const META_COLUMN = 'D100取り込み情報';
const COLUMNS = [...BASE_COLUMNS, '版', '6版の判定方式', '必要難易度', 'ロール種別', '初回の出目', 'プッシュの理由', META_COLUMN];
const LEGACY_FORMULA = /^\s*[=+@\-\t\r]/;
const FORMULA = /^\s*[=+@\-\t\r\n＝＋－＠]/;
const DIFFICULTY_KEYS = new Map(Object.entries(DIFFICULTIES).map(([key, label]) => [label, key]));
const RESULT_LABELS = new Map(ALL_RESULTS.map(({ key, label }) => [key, label]));
const SOURCE_KEYS = new Map(Object.entries(ROLL_SOURCES).map(([key, label]) => [label, key]));
const DEFAULT_CHECK = '目星';

function quoteCell(value) {
  let text = String(value ?? '');
  if (FORMULA.test(text) || text.startsWith("'")) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function exportRollCSV(scenario, rolls, scenarioRolls) {
  const names = new Map(scenario.characters.map(character => [character.id, character.name]));
  const byId = new Map(scenarioRolls.map(roll => [roll.id, roll]));
  const rows = rolls.map(roll => {
    const edition = editionOf(roll);
    const usesMode = !usesFixedThreshold(edition, roll.kind);
    const { id, scenarioId, characterId, at, kind, noPush, pushOf } = roll;
    return [
      scenario.name, names.get(characterId), new Date(at).toLocaleString('ja-JP'), roll.checkName,
      roll.target, roll.value, RESULT_LABELS.get(classifyRecord(roll)), roll.note,
      ROLL_SOURCES[roll.source], edition === '6th' ? '6版' : '7版',
      edition === '6th' && usesMode ? (roll.mode ?? 'cc').toUpperCase() : '',
      edition === '7th' && usesMode ? DIFFICULTIES[roll.difficulty ?? 'regular'] : '',
      pushOf ? 'プッシュ' : '初回', byId.get(pushOf)?.value ?? roll.pushOriginalValue, roll.pushReason,
      JSON.stringify({ id, scenarioId, characterId, at, kind, noPush, pushOf }),
    ];
  });
  return '\uFEFF' + [COLUMNS, ...rows].map(row => row.map(quoteCell).join(',')).join('\r\n');
}

export function decodeRollCSV(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('shift_jis', { fatal: true }).decode(buffer);
  }
}

export function parseCells(text, separator = ',', includeEmpty = false) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  function finishCell() {
    row.push(cell);
    cell = '';
    closed = false;
  }
  function finishRow() {
    finishCell();
    if (includeEmpty || row.some(Boolean)) rows.push(row);
    row = [];
  }
  for (let i = text.startsWith('\uFEFF') ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === separator) {
      finishCell();
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRow();
    } else if (char === '"' && !closed && !cell) {
      quoted = true;
    } else if (closed || char === '"') {
      throw new Error('CSVの引用符が正しく閉じられていません。');
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error('CSVの引用符が正しく閉じられていません。');
  finishRow();
  return rows;
}

function readDate(text, iso) {
  if (iso) {
    const date = new Date(iso);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  } else {
    const match = text.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (match) {
      const [year, month, day, hour, minute, second] = match.slice(1).map(value => Number(value ?? 0));
      const date = new Date(year, month - 1, day, hour, minute, second);
      if (date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day
          && hour < 24 && minute < 60 && second < 60) return date.toISOString();
    }
  }
  throw new Error('日時を読み取れません。');
}

function integer(text, min, max) {
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isInteger(value) || value < min || value > max) {
    throw new Error('出目または目標値が範囲外です。');
  }
  return value;
}

function readRows(text) {
  const [header, ...rows] = parseCells(text);
  if (!header || new Set(header).size !== header.length || BASE_COLUMNS.some(column => !header.includes(column))) {
    throw new Error('D100から書き出したロール履歴CSVを選んでください。');
  }
  if (!rows.length) throw new Error('CSVにロール履歴がありません。');
  if (rows.length > 200000) throw new Error('一度に読み込めるのは20万件までです。');
  const modern = header.includes(META_COLUMN);
  const formula = modern ? FORMULA : LEGACY_FORMULA;
  return rows.map((cells, index) => {
    try {
      if (cells.length !== header.length) throw new Error('列数が見出しと一致しません。');
      const unescape = cell => cell.startsWith("'") && (formula.test(cell.slice(1)) || (modern && cell[1] === "'")) ? cell.slice(1) : cell;
      const columns = Object.fromEntries(header.map((key, i) => [key, unescape(cells[i])]));
      const metadata = modern ? JSON.parse(columns[META_COLUMN]) : null;
      if (modern && (!metadata || ['id', 'scenarioId', 'characterId', 'at'].some(key => typeof metadata[key] !== 'string' || !metadata[key]))) {
        throw new Error('D100取り込み情報が不足しています。');
      }
      return readRecord(columns, metadata, index);
    } catch (error) {
      const message = error instanceof SyntaxError ? 'D100取り込み情報を読み取れません。' : error.message;
      throw new Error('CSVのデータ' + (index + 1) + '件目を読み込めません。' + message);
    }
  });
}

function readRecord(columns, metadata, index) {
  const scenarioName = columns.シナリオ;
  const characterName = columns.探索者;
  const checkName = columns['技能・能力値'];
  if (!scenarioName.trim() || !characterName.trim() || !checkName.trim()) {
    throw new Error('シナリオ名、探索者名、判定名が必要です。');
  }
  const editionLabel = columns.版 || '7版';
  if (!['6版', '7版'].includes(editionLabel)) throw new Error('対応する版は6版と7版です。');
  const edition = editionLabel === '6版' ? '6th' : '7th';
  const mode = columns['6版の判定方式']?.toLowerCase() || undefined;
  const difficultyLabel = columns.必要難易度;
  const difficulty = DIFFICULTY_KEYS.get(difficultyLabel);
  if (difficultyLabel && !difficulty) throw new Error('必要難易度を読み取れません。');
  if (mode && (edition !== '6th' || !['cc', 'ccb'].includes(mode))) throw new Error('6版の判定方式を読み取れません。');
  const source = SOURCE_KEYS.get(columns.入力方法);
  if (!source) throw new Error('入力方法を読み取れません。');
  const attempt = columns.ロール種別 || '初回';
  if (!['初回', 'プッシュ'].includes(attempt)) throw new Error('ロール種別を読み取れません。');
  const pushed = attempt === 'プッシュ';
  if (metadata && pushed !== Boolean(metadata.pushOf)) throw new Error('プッシュの紐づけ情報が一致しません。');
  const legacyKind = columns.必要難易度 === '' && !mode
    ? (checkName === '正気度' ? 'sanity' : checkName === '幸運' && edition === '7th' ? 'luck' : undefined)
    : undefined;
  const kind = metadata ? metadata.kind : legacyKind;
  const roll = {
    checkName, edition, note: columns.メモ,
    target: integer(columns.記録時の値, 0, usesFixedThreshold(edition, kind) ? 99 : maxTarget(edition)),
    value: integer(columns.出目, 1, 100), at: readDate(columns.日時, metadata?.at),
    source,
  };
  if (kind !== undefined) roll.kind = kind;
  if (mode) roll.mode = mode;
  if (difficulty) roll.difficulty = difficulty;
  if (metadata?.noPush !== undefined) roll.noPush = metadata.noPush;
  if (pushed) {
    roll.pushOriginalValue = integer(columns.初回の出目, 1, 100);
    roll.pushReason = columns.プッシュの理由 ?? '';
  }
  return { scenarioName, characterName, roll, metadata, pushed, index };
}

function matching(items, predicate) {
  const matches = items.filter(predicate);
  if (matches.length > 1) throw new Error('同名のシナリオまたは探索者が複数あります。元の端末から取り込み情報つきCSVを書き出してください。');
  return matches[0];
}

function fingerprint(roll, pushed = Boolean(roll.pushOf)) {
  return JSON.stringify([
    roll.scenarioId, roll.characterId, roll.at.slice(0, 19), roll.checkName, roll.target, roll.value,
    editionOf(roll), roll.mode ?? 'cc', roll.difficulty ?? 'regular', roll.kind ?? '', roll.note, roll.source, pushed,
  ]);
}

function pushKey(roll, value = roll.value) {
  return JSON.stringify([roll.scenarioId, roll.characterId, roll.checkName, value]);
}

export function inferCharacterValues(character, roll) {
  if (roll.kind === 'sanity') { character.sanity = roll.target; return; }
  if (roll.kind === 'luck' && roll.edition === '7th') { character.luck = roll.target; return; }
  const baseName = roll.checkName.replace(/×[1-5]$/, '');
  const attr = ATTRIBUTES.find(([key, label]) => baseName === key + '（' + label + '）');
  const derivedAttribute = { アイデア: 'INT', 知識: 'EDU', 幸運: 'POW' };
  const key = attr?.[0] ?? (Object.hasOwn(derivedAttribute, roll.checkName) ? derivedAttribute[roll.checkName] : undefined);
  if (key) {
    const multiplier = roll.edition === '6th' ? Number(roll.checkName.match(/×([1-5])$/)?.[1] ?? 5) : 1;
    const value = roll.target / multiplier;
    if (validValue(value)) character.attributes[key] = value;
  } else if (roll.checkName.length <= 80 && validValue(roll.target)) {
    const skill = character.skills.find(item => item.name === roll.checkName);
    if (skill) skill.value = roll.target;
    else if (character.skills.length < 500) character.skills.push({ id: 'csv-skill-' + character.skills.length, name: roll.checkName, value: roll.target });
  }
}

export function prepareRollCSVImport(text, data, createId) {
  const rows = readRows(text).sort((a, b) => a.roll.at.localeCompare(b.roll.at) || b.index - a.index);
  const next = structuredClone(data);
  const byId = new Map(next.rolls.map(roll => [roll.id, roll]));
  const previousCounts = new Map();
  for (const roll of next.rolls) {
    const key = fingerprint(roll);
    previousCounts.set(key, (previousCounts.get(key) ?? 0) + 1);
  }
  const scenarios = new Map();
  const characters = new Map();
  const newCharacters = new Map();
  const additions = [];
  let newScenarios = 0;
  let duplicates = 0;
  for (const row of rows) {
    const { metadata, scenarioName, characterName } = row;
    if (metadata && byId.has(metadata.id)) { duplicates++; continue; }
    const scenarioKey = metadata?.scenarioId ?? scenarioName;
    let scenario = scenarios.get(scenarioKey);
    if (!scenario) {
      scenario = matching(next.scenarios, item => metadata ? item.id === metadata.scenarioId : item.name === scenarioName);
      if (!scenario) {
        scenario = { id: metadata?.scenarioId ?? createId(), name: scenarioName, date: '', note: '', characters: [] };
        next.scenarios.push(scenario);
        newScenarios++;
      }
      scenarios.set(scenarioKey, scenario);
    }
    const edition = row.roll.edition;
    const characterKey = JSON.stringify([scenario.id, metadata?.characterId ?? characterName, edition]);
    let character = characters.get(characterKey);
    if (!character) {
      character = matching(scenario.characters, item => metadata ? item.id === metadata.characterId : item.name === characterName && editionOf(item) === edition);
      if (!character) {
        character = {
          id: metadata?.characterId ?? createId(), name: characterName, edition, occupation: '',
          attributes: Object.fromEntries(ATTRIBUTES.map(([key]) => [key, 0])), skills: [],
        };
        scenario.characters.push(character);
        newCharacters.set(character.id, character);
      }
      if (editionOf(character) !== edition) throw new Error('CSVと登録済みの探索者の版が一致しません。');
      characters.set(characterKey, character);
    }
    const roll = { ...row.roll, id: metadata?.id ?? createId(), scenarioId: scenario.id, characterId: character.id };
    if (!metadata) {
      const key = fingerprint(roll, row.pushed);
      const seen = previousCounts.get(key) ?? 0;
      if (seen > 0) { previousCounts.set(key, seen - 1); duplicates++; continue; }
    }
    if (metadata?.pushOf) roll.pushOf = metadata.pushOf;
    if (newCharacters.has(character.id)) inferCharacterValues(character, roll);
    byId.set(roll.id, roll);
    additions.push({ roll, pushed: row.pushed });
  }
  for (const character of newCharacters.values()) {
    if (!character.skills.length) character.skills.push({ id: 'csv-skill-0', name: DEFAULT_CHECK, value: 0 });
  }
  linkLegacyPushes(next.rolls, additions, createId);
  next.rolls = next.rolls.concat(additions.map(({ roll }) => roll)).sort((a, b) => a.at.localeCompare(b.at));
  return {
    data: validateBackup(next), added: additions.length, duplicates, newScenarios,
    newCharacters: newCharacters.size, firstScenarioId: additions[0]?.roll.scenarioId,
  };
}

function linkLegacyPushes(existing, additions, createId) {
  if (!additions.some(({ pushed, roll }) => pushed && !roll.pushOf)) return;
  const rolls = [...existing, ...additions.filter(entry => !entry.pushed).map(entry => entry.roll)];
  const reserved = new Set([...existing, ...additions.map(entry => entry.roll)].map(roll => roll.pushOf).filter(Boolean));
  const candidates = new Map();
  for (const roll of rolls) {
    if (!reserved.has(roll.id) && canPushRoll(roll)) {
      const key = pushKey(roll);
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push(roll);
    }
  }
  for (const { roll, pushed } of additions) {
    if (!pushed || roll.pushOf) continue;
    const possible = candidates.get(pushKey(roll, roll.pushOriginalValue)) ?? [];
    const eligible = possible.filter(parent => parent.at.slice(0, 19) <= roll.at.slice(0, 19) && !reserved.has(parent.id));
    roll.pushOf = eligible.length === 1 ? eligible[0].id : createId();
    reserved.add(roll.pushOf);
  }
}
