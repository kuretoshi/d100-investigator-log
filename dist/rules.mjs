export const RESULTS = [
  { key: 'critical', label: '決定的成功', english: 'CRITICAL', color: '#f0cf86', short: '決定的' },
  { key: 'extreme', label: 'イクストリーム成功', english: 'EXTREME', color: '#94c6b8', short: 'イクストリーム' },
  { key: 'hard', label: 'ハード成功', english: 'HARD', color: '#95b4db', short: 'ハード' },
  { key: 'regular', label: 'レギュラー成功', english: 'REGULAR', color: '#b2bdc7', short: 'レギュラー' },
  { key: 'failure', label: '失敗', english: 'FAILURE', color: '#a095b1', short: '失敗' },
  { key: 'fumble', label: '致命的失敗', english: 'FUMBLE', color: '#e19793', short: '致命的' },
];
const SPECIAL = { key: 'special', label: 'スペシャル成功', color: '#abbf91', short: 'スペシャル' };
export const ALL_RESULTS = [RESULTS[0], SPECIAL, ...RESULTS.slice(1)].map(result =>
  result.key === 'regular' ? { ...result, label: 'レギュラー成功／通常成功' } : result);
export const ROLL_SOURCES = { manual: '手入力', digital: 'アプリ', ccfolia: 'ココフォリア', excel: 'Excelメモ' };
const SIX_RESULTS = ALL_RESULTS.filter(result => !['extreme', 'hard'].includes(result.key)).map(result =>
  result.key === 'regular' ? { ...result, label: '通常成功', short: '通常' } : result);
export const EDITIONS = ['6th', '7th'];
export const SIX_MODES = ['cc', 'ccb'];
export const editionOf = entry => entry?.edition ?? '7th';
export const normalizeCharacterName = name => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
export const DIFFICULTIES = { regular: '通常', hard: 'ハード', extreme: 'イクストリーム' };

export function difficultyTarget(value, difficulty = 'regular') {
  if (difficulty === 'hard') return Math.floor(value / 2);
  if (difficulty === 'extreme') return Math.floor(value / 5);
  return value;
}

export function resultsForEdition(edition) {
  if (edition === '6th') return SIX_RESULTS;
  if (edition === 'mixed') return ALL_RESULTS;
  return RESULTS;
}
export function resultForEdition(key, edition = '7th') {
  return resultsForEdition(edition).find(result => result.key === key);
}

export function combinedEdition(entries) {
  const editions = new Set(entries.map(editionOf));
  if (editions.size > 1) return 'mixed';
  return editions.has('6th') ? '6th' : '7th';
}
export const ATTRIBUTES = [
  ['STR', '筋力'], ['CON', '体力'], ['POW', '精神力'], ['DEX', '敏捷性'],
  ['APP', '外見'], ['SIZ', '体格'], ['INT', '知性'], ['EDU', '教育'],
];
export const SKILL_DEFAULTS = [
  ['目星', 25], ['聞き耳', 20], ['図書館', 20], ['応急手当', 30],
  ['心理学', 10], ['説得', 10], ['言いくるめ', 5], ['隠密', 20],
  ['近接戦闘（格闘）', 25], ['射撃（拳銃）', 20], ['回避', null], ['母国語', null],
];
export const SIX_SKILL_DEFAULTS = [
  ['目星', 25], ['聞き耳', 25], ['図書館', 25], ['応急手当', 30],
  ['心理学', 5], ['説得', 15], ['言いくるめ', 5], ['忍び歩き', 10],
  ['こぶし', 50], ['拳銃', 20], ['回避', 20], ['母国語', 50],
];
export function validValue(value) {
  return Number.isInteger(value) && value >= 0 && value <= 999;
}
export function validPercentileScore(value) {
  return Number.isInteger(value) && value >= 0 && value <= 99;
}
export function usesFixedThreshold(edition, kind) {
  return kind === 'sanity' || (kind === 'luck' && edition === '7th');
}
export function currentLuck(character) {
  return editionOf(character) === '6th' ? character.attributes.POW * 5 : character.luck;
}
export function derivedChecks(character) {
  const multiplier = editionOf(character) === '6th' ? 5 : 1;
  const { INT, EDU } = character.attributes;
  const luck = currentLuck(character);
  const checks = [
    { id: 'attr-IDEA', name: 'アイデア', value: INT * multiplier, kind: 'derived' },
    { id: 'attr-KNOW', name: '知識', value: EDU * multiplier, kind: 'derived' },
  ];
  if (luck !== undefined) checks.push({ id: 'attr-LUCK', name: '幸運', value: luck, kind: 'luck' });
  if (character.sanity !== undefined) {
    checks.push({ id: 'attr-SAN', name: '正気度', value: character.sanity, kind: 'sanity' });
  }
  return checks;
}
export function normalizeSearchName(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));
}
export function filterChecks(checks, query) {
  const term = normalizeSearchName(query).trim();
  return checks.filter(check => normalizeSearchName(check.name).includes(term)
    || (check.kind === 'sanity' && 'san'.includes(term)));
}
export function maxTarget(edition) {
  return edition === '6th' ? 4995 : 999;
}
function validTarget(value, edition) {
  return Number.isInteger(value) && value >= 0 && value <= maxTarget(edition);
}
function isSeventhFumble(roll, target) {
  return roll === 100 || (target < 50 && roll >= 96);
}
export function classify(roll, value, edition = '7th', mode = 'cc', difficulty = 'regular', kind) {
  if (!Number.isInteger(roll) || roll < 1 || roll > 100) throw new RangeError('出目は1〜100の整数で入力してください。');
  if (!validTarget(value, edition)) throw new RangeError(`判定の目標値は0〜${maxTarget(edition)}の整数で入力してください。`);
  if (usesFixedThreshold(edition, kind)) {
    if (kind === 'sanity' && edition === '7th' && isSeventhFumble(roll, value)) return 'fumble';
    return roll <= value ? 'regular' : 'failure';
  }
  if (edition === '6th') {
    if (mode === 'cc' && roll === 1) return 'critical';
    if (roll === 100) return 'fumble';
    if (roll > value) return mode === 'ccb' && roll >= 96 ? 'fumble' : 'failure';
    if (mode === 'ccb' && roll <= 5) return 'critical';
    return roll <= Math.floor(value / 5) ? 'special' : 'regular';
  }
  const target = difficultyTarget(value, difficulty);
  if (roll === 1) return 'critical';
  if (isSeventhFumble(roll, target)) return 'fumble';
  if (roll > target) return 'failure';
  if (roll <= Math.floor(value / 5)) return 'extreme';
  if (roll <= Math.floor(value / 2)) return 'hard';
  if (roll <= value) return 'regular';
  return 'failure';
}
export function classifyRecord(record) {
  const edition = editionOf(record);
  const result = classify(record.value, record.target, edition, record.mode, record.difficulty, record.kind);
  return edition === '7th' && record.pushOf && result === 'failure' ? 'fumble' : result;
}
export function isPushExcludedCheck(name) {
  const label = name.normalize('NFKC').replace(/[\s〈〉<>]/g, '');
  return /^(?:san(?:値)?(?:チェック|ロール)?|正気度(?:チェック|ロール)?|幸運(?:ロール)?|luck(?:roll)?|回避|近接戦闘|射撃)(?:$|[(：:])/iu.test(label);
}
export function canPushRoll(record) {
  return editionOf(record) === '7th' && !record.pushOf && !record.noPush
    && !usesFixedThreshold('7th', record.kind) && !isPushExcludedCheck(record.checkName) && classifyRecord(record) === 'failure';
}
export function distribution(value, edition = '7th', mode = 'cc', difficulty = 'regular', kind) {
  const counts = Object.fromEntries(resultsForEdition(edition).map(r => [r.key, 0]));
  for (let roll = 1; roll <= 100; roll++) counts[classify(roll, value, edition, mode, difficulty, kind)]++;
  return counts;
}
export function summarize(rolls, edition = combinedEdition(rolls)) {
  const results = resultsForEdition(edition);
  const counts = Object.fromEntries(results.map(r => [r.key, 0]));
  let totalValue = 0;
  let pushTotal = 0;
  let pushSuccesses = 0;
  for (const roll of rolls) {
    const result = classifyRecord(roll);
    counts[result]++;
    totalValue += roll.value;
    if (roll.pushOf) {
      pushTotal++;
      if (result !== 'failure' && result !== 'fumble') pushSuccesses++;
    }
  }
  const total = rolls.length;
  const successes = total - counts.failure - counts.fumble;
  return { results, counts, total, successes, pushTotal, pushSuccesses, successRate: total ? successes / total * 100 : 0, average: total ? totalValue / total : null };
}
export function scopedRolls(data, scenarioId, characterId = '*', edition) {
  return data.rolls.filter(r => r.scenarioId === scenarioId
    && (characterId === '*' || r.characterId === characterId)
    && (edition === undefined || editionOf(r) === edition));
}
export function summarizeOverall(data, edition) {
  const counts = { '6th': 0, '7th': 0 };
  const rolls = [];
  const byScenario = new Map();
  const byCharacterId = new Map();
  const byName = new Map();
  for (const scenario of data.scenarios) {
    const members = scenario.characters.filter(character => editionOf(character) === edition);
    if (!members.length) continue;
    byScenario.set(scenario.id, { name: scenario.name, rolls: [] });
    for (const character of members) {
      const name = normalizeCharacterName(character.name);
      if (!byName.has(name)) byName.set(name, { name: character.name, rolls: [] });
      byCharacterId.set(character.id, byName.get(name));
    }
  }
  for (const roll of data.rolls) {
    const version = editionOf(roll);
    counts[version]++;
    if (version !== edition) continue;
    rolls.push(roll);
    byScenario.get(roll.scenarioId)?.rolls.push(roll);
    byCharacterId.get(roll.characterId)?.rolls.push(roll);
  }
  const summarizeGroups = groups => Array.from(groups.values(), ({ name, rolls }) => ({ name, stat: summarize(rolls, edition) }));
  return { stat: summarize(rolls, edition), counts, scenarios: summarizeGroups(byScenario), characters: summarizeGroups(byName) };
}
export function validateBackup(input) {
  const fail = () => { throw new Error('対応するD100バックアップではないか、データが破損しています。'); };
  if (!input || input.version !== 1 || !Array.isArray(input.scenarios) || !input.scenarios.length || !Array.isArray(input.rolls)) fail();
  const ids = new Set();
  const scenarios = new Map();
  const checkId = id => { if (typeof id !== 'string' || !id || id.length > 100 || ids.has(id)) fail(); ids.add(id); };
  const checkText = (v, max = 200) => { if (typeof v !== 'string' || v.length > max) fail(); };
  const clean = { version: 1, scenarios: [], rolls: [] };
  if (input.scenarios.length > 1000 || input.rolls.length > 200000) fail();
  for (const scenario of input.scenarios) {
    checkId(scenario.id); checkText(scenario.name, 80); if (!scenario.name.trim()) fail();
    checkText(scenario.note ?? '', 1000);
    checkText(scenario.date ?? '', 20);
    if (scenario.date && !/^\d{4}-\d{2}-\d{2}$/.test(scenario.date)) fail();
    if (!Array.isArray(scenario.characters) || scenario.characters.length > 500) fail();
    const characters = new Map();
    const item = { id: scenario.id, name: scenario.name, note: scenario.note ?? '', date: scenario.date ?? '', characters: [] };
    for (const character of scenario.characters) {
      checkId(character.id); checkText(character.name, 80); if (!character.name.trim()) fail();
      checkText(character.occupation ?? '', 100);
      if (character.edition !== undefined && !EDITIONS.includes(character.edition)) fail();
      if (!character.attributes || !ATTRIBUTES.every(([key]) => validValue(character.attributes[key]))) fail();
      if (!Array.isArray(character.skills) || !character.skills.length || character.skills.length > 500) fail();
      const attrs = Object.fromEntries(ATTRIBUTES.map(([key]) => [key, character.attributes[key]]));
      const skillIds = new Set();
      const skills = character.skills.map(skill => {
        checkText(skill.id, 100); if (!skill.id || skillIds.has(skill.id)) fail(); skillIds.add(skill.id);
        checkText(skill.name, 80); if (!skill.name.trim() || !validValue(skill.value)) fail();
        return { id: skill.id, name: skill.name, value: skill.value };
      });
      const c = { id: character.id, name: character.name, occupation: character.occupation ?? '', attributes: attrs, skills };
      if (character.edition !== undefined) c.edition = character.edition;
      if (character.luck !== undefined) {
        if (editionOf(character) !== '7th' || !validPercentileScore(character.luck)) fail();
        c.luck = character.luck;
      }
      if (character.sanity !== undefined) {
        if (!validPercentileScore(character.sanity)) fail();
        c.sanity = character.sanity;
      }
      item.characters.push(c); characters.set(c.id, c);
    }
    clean.scenarios.push(item); scenarios.set(scenario.id, characters);
  }
  for (const roll of input.rolls) {
    checkId(roll.id);
    const character = scenarios.get(roll.scenarioId)?.get(roll.characterId);
    const edition = editionOf(roll);
    if (!character || edition !== editionOf(character)) fail();
    if (roll.edition !== undefined && !EDITIONS.includes(roll.edition)) fail();
    if (roll.kind !== undefined && roll.kind !== 'luck' && roll.kind !== 'sanity') fail();
    if (roll.mode !== undefined && (edition !== '6th' || !SIX_MODES.includes(roll.mode))) fail();
    if (roll.difficulty !== undefined && (edition !== '7th' || !Object.hasOwn(DIFFICULTIES, roll.difficulty))) fail();
    if (roll.noPush !== undefined && (edition !== '7th' || typeof roll.noPush !== 'boolean' || roll.pushOf !== undefined)) fail();
    if (roll.pushOf !== undefined) {
      if (edition !== '7th' || typeof roll.pushOf !== 'string' || !roll.pushOf || roll.pushOf.length > 100) fail();
    }
    if (roll.pushReason !== undefined) {
      if (!roll.pushOf) fail();
      checkText(roll.pushReason, 500);
    }
    if (roll.pushOriginalValue !== undefined &&
        (!roll.pushOf || !Number.isInteger(roll.pushOriginalValue) || roll.pushOriginalValue < 1 || roll.pushOriginalValue > 100)) fail();
    if (!Number.isInteger(roll.value) || roll.value < 1 || roll.value > 100 || !validTarget(roll.target, edition)) fail();
    if (usesFixedThreshold(edition, roll.kind) && (!validPercentileScore(roll.target) || roll.pushOf !== undefined)) fail();
    checkText(roll.checkName, 100); checkText(roll.note ?? '', 500);
    if (!Number.isFinite(Date.parse(roll.at))) fail();
    if (!Object.hasOwn(ROLL_SOURCES, roll.source)) fail();
    const entry = { id: roll.id, scenarioId: roll.scenarioId, characterId: roll.characterId, value: roll.value, target: roll.target, checkName: roll.checkName, note: roll.note ?? '', at: new Date(roll.at).toISOString(), source: roll.source };
    if (roll.edition !== undefined) entry.edition = roll.edition;
    if (roll.kind !== undefined) entry.kind = roll.kind;
    if (roll.mode !== undefined) entry.mode = roll.mode;
    if (roll.difficulty !== undefined) entry.difficulty = roll.difficulty;
    if (roll.noPush !== undefined) entry.noPush = roll.noPush;
    if (roll.pushOf !== undefined) entry.pushOf = roll.pushOf;
    if (roll.pushReason !== undefined) entry.pushReason = roll.pushReason;
    if (roll.pushOriginalValue !== undefined) entry.pushOriginalValue = roll.pushOriginalValue;
    clean.rolls.push(entry);
  }
  const records = new Map(clean.rolls.map(roll => [roll.id, roll]));
  const pushed = new Set();
  for (const roll of clean.rolls) {
    if (!roll.pushOf) continue;
    const parent = records.get(roll.pushOf);
    if (pushed.has(roll.pushOf)) fail();
    if (parent) {
      if (parent.scenarioId !== roll.scenarioId || parent.characterId !== roll.characterId
        || parent.checkName !== roll.checkName || !canPushRoll(parent)) fail();
    } else if (ids.has(roll.pushOf) || roll.pushOriginalValue === undefined) fail();
    pushed.add(roll.pushOf);
  }
  return clean;
}
