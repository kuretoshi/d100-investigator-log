import { ATTRIBUTES, canPushRoll, derivedChecks, difficultyTarget, editionOf, maxTarget, validateBackup } from './rules.mjs';
import { openTextZip } from './zip-text.mjs';
import { copySheetCharacter, findSheetCharacter, importId, normalizeCharacterName as normalizeName } from './import-data.mjs';

const ALL = /^(?:all|すべて|全ログ)$/i;
const DEFAULT_TABS = new Map([['main', 'メイン'], ['info', '情報'], ['other', '雑談']]);
const MAX_LOG_BYTES = 100 * 1024 * 1024;
const DIFFICULTIES = { r: 'regular', h: 'hard', e: 'extreme' };
const INVALID_LOG = 'ココフォリアのログを読み取れません。「ログ出力」や「全ログ出力」のファイルを選んでください。';

export function parseCCfoliaRoomUrl(text) {
  let url;
  try { url = new URL(String(text ?? '').trim()); } catch { return null; }
  if (url.origin !== 'https://ccfolia.com' || url.username || url.password
    || !/^\/rooms\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return null;
  return url.href;
}

function bracketName(name) {
  return name.match(/\[([^\]]+)\](?:_\d+)*(?:\.html?)?$/i)?.[1];
}

function logTitle(name) {
  return name.replace(/(?:\[[^\]]*\](?:_\d+)*|_log(?:_\d+)?)?\.(?:json|html?|zip)$/i, '');
}

function tabName(label, channel, fallback) {
  const value = String(label ?? '').trim().replace(/^\[([^\]]+)\]$/, '$1');
  const key = DEFAULT_TABS.get(channel);
  return key || DEFAULT_TABS.get(value.toLowerCase()) || value || fallback || channel || 'メイン';
}

function timestamp(input) {
  if (typeof input !== 'number' && (typeof input !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(input))) return null;
  const date = new Date(input);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function readJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(INVALID_LOG); }
  if (!Array.isArray(data?.messages)) throw new Error(INVALID_LOG);
  return data.messages.flatMap(message => {
    if (typeof message?.name !== 'string' || message.name === 'system' || message.type === 'system') return [];
    const result = message.extend?.roll?.result ?? message.roll?.result;
    return [{
      tab: tabName(message.channelName, message.channel), speaker: message.name.trim() || 'noname',
      command: typeof message.text === 'string' ? message.text : '',
      result: typeof result === 'string' ? result : '', at: timestamp(message.createdAt),
    }];
  });
}

function readHTML(text, name) {
  const template = document.createElement('template');
  template.innerHTML = text;
  const root = template.content;
  const label = bracketName(root.querySelector('.log-title')?.textContent.trim() || name);
  const fallback = label && !ALL.test(label) ? tabName(label) : '';
  const modern = root.querySelectorAll('article.message[data-channel]');
  if (modern.length) {
    return Array.from(modern).flatMap(article => {
      const speaker = article.querySelector('.speaker')?.textContent.trim();
      if (!speaker || article.classList.contains('system')) return [];
      return [{
        tab: tabName(article.querySelector('.channel-name')?.textContent, article.dataset.channel, fallback),
        speaker, command: article.querySelector('.message-text')?.textContent ?? '',
        result: article.querySelector('.roll-result')?.textContent ?? '',
        at: timestamp(article.querySelector('time[datetime]')?.getAttribute('datetime')),
      }];
    });
  }
  return Array.from(root.querySelectorAll('p[style]')).flatMap(paragraph => {
    const spans = paragraph.querySelectorAll(':scope > span');
    if (spans.length < 3 || !/color\s*:/.test(paragraph.getAttribute('style'))) return [];
    const speaker = spans[1].textContent.trim() || 'noname';
    if (speaker === 'system') return [];
    const body = spans[spans.length - 1];
    for (const br of body.querySelectorAll('br')) br.replaceWith('\n');
    return [{
      tab: tabName(spans[0].textContent, undefined, fallback), speaker,
      command: '', result: body.textContent.trim(), at: null,
    }];
  });
}

async function readCCfoliaZip(buffer) {
  const zip = openTextZip(buffer, {
    invalid: 'ZIPを読み取れません。ココフォリアから出力し直すか、ZIP内のHTML・JSONを選んでください。',
    unsupported: 'このブラウザではZIPを展開できません。ZIP内のHTML・JSONを選んでください。',
    tooLarge: 'ZIP内のログが大きすぎます。必要なタブのログを選んでください。',
    limit: MAX_LOG_BYTES, include: name => /\.(?:html?|json)$/i.test(name),
  });
  const basename = path => path.split('/').at(-1);
  const json = zip.names.filter(path => /\.json$/i.test(path));
  const full = zip.names.filter(path => ALL.test(bracketName(basename(path)) ?? ''));
  const files = [];
  for (const path of json.length ? json : full.length ? full : zip.names) {
    files.push({ name: basename(path), text: await zip.text(path) });
  }
  return files;
}

export async function readCCfoliaFile(file) {
  if (file.size > MAX_LOG_BYTES) throw new Error('ログが100MBを超えています。必要なタブのログを選んでください。');
  const files = /\.zip$/i.test(file.name)
    ? await readCCfoliaZip(await file.arrayBuffer())
    : [{ name: file.name, text: await file.text() }];
  const messages = [];
  for (const { name, text } of files) {
    const parsed = /\.json$/i.test(name) || /^\s*\{/.test(text) ? readJSON(text) : readHTML(text, name);
    for (const row of parsed) messages.push({ ...row, logTitle: logTitle(name) });
  }
  if (!messages.length) throw new Error(INVALID_LOG);
  const tabs = new Map();
  for (const message of messages) {
    if (!tabs.has(message.tab)) tabs.set(message.tab, []);
    tabs.get(message.tab).push(message);
  }
  for (const rows of tabs.values()) {
    if (rows.every(row => row.at)) rows.sort((a, b) => a.at.localeCompare(b.at));
  }
  return { tabs, fileTitle: logTitle(file.name) };
}

export function readPercentileResults(message) {
  const result = message.result.normalize('NFKC');
  const starts = Array.from(result.matchAll(/\(\s*1D100(?:\s*<=\s*(\d{1,4}))?\s*\)\s*([^>\r\n]*?)\s*>/gi));
  const command = (message.command || result.slice(0, starts[0]?.index ?? 0)).normalize('NFKC').trim();
  if (!message.command && command && !/^(?:(?:x|rep)\d+\s+)?S?(?:CCB?|1D100|RES)/i.test(command)) return [];
  return starts.flatMap((match, i) => {
    const remainder = result.slice(match.index + match[0].length, starts[i + 1]?.index);
    const parts = remainder.split('>');
    const bonus = /ボーナス|ペナルティ|bonus|penalty/i.test(match[2]) || parts[0].includes(',');
    const adopted = parts[Number(bonus)]?.trim().match(/^(\d{1,3})(?=\s|$)/)?.[1];
    const value = Number(adopted);
    if (value < 1 || value > 100 || !Number.isInteger(value)) return [];
    const target = match[1] === undefined ? undefined : Number(match[1]);
    return [{ command, result: (match[0] + remainder).trim(), value, target }];
  });
}

export function groupCCfoliaRolls(messages) {
  const speakers = new Map();
  for (const message of messages) {
    const parsed = readPercentileResults(message);
    if (!parsed.length) continue;
    if (!speakers.has(message.speaker)) speakers.set(message.speaker, []);
    for (const roll of parsed) speakers.get(message.speaker).push({ ...roll, at: message.at, logTitle: message.logTitle });
  }
  return speakers;
}

export function matchCCfoliaSpeaker(names, sheetName) {
  const matching = names.filter(name => normalizeName(name) === normalizeName(sheetName));
  return matching.length === 1 ? matching[0] : names.length === 1 ? names[0] : '';
}

function checkFor(command, sheet, displayed) {
  const label = command.match(/【([^】]+)】|〈([^〉]+)〉|<([^<>]+)>/)?.slice(1).find(Boolean)?.trim();
  const suffix = command.replace(/^(?:(?:x|rep)\d+\s+)?S?(?:CCB?|1D100)\S*\s*/i, '').trim();
  const checkText = (label || suffix).replace(/\s*\(?(?:プッシュ(?:ロール)?|push(?:ed)?)\)?\s*$/i, '').trim();
  const text = normalizeName(checkText);
  const derived = derivedChecks(sheet);
  const sanity = /正気度|san(?:[値（(,]|チェック|ロール|c|$)/i.test(text);
  const luck = /幸運|^luck(?:roll)?$/i.test(text);
  if (sanity || luck) {
    const kind = sanity ? 'sanity' : 'luck';
    return derived.find(check => check.kind === kind) ?? { kind, name: sanity ? '正気度' : '幸運' };
  }
  const attrs = ATTRIBUTES.map(([key, name]) => ({
    name: key + '（' + name + '）', value: sheet.attributes[key] * (editionOf(sheet) === '6th' ? 5 : 1),
    aliases: [key, name, key + '（' + name + '）'],
  }));
  const checks = [...sheet.skills, ...derived, ...attrs];
  const exact = checks.find(check => [check.name, ...(check.aliases ?? [])].some(name => normalizeName(name) === text));
  return exact ?? { name: (checkText || (displayed === undefined ? '' : '技能名なしの判定')).slice(0, 100) };
}

function rollValues(input, sheet) {
  const edition = editionOf(sheet);
  const check = checkFor(input.command, sheet, input.target);
  const explicitDifficulty = edition === '7th' && !['sanity', 'luck'].includes(check.kind)
    ? input.command.match(/<=\s*(\d+)\s*([rhe])(?=\s|$|[【〈])/i) : null;
  let difficulty = DIFFICULTIES[explicitDifficulty?.[2].toLowerCase()];
  let target = input.target ?? check.value;
  if (difficulty) {
    const base = Number(explicitDifficulty[1]);
    if (input.target === undefined || difficultyTarget(base, difficulty) === input.target) target = base;
    else difficulty = undefined;
  }
  if (check.kind === 'sanity' || (check.kind === 'luck' && edition === '7th')) {
    if (target === undefined || target > 99) return null;
  }
  if (!check.name || !Number.isInteger(target) || target < 0 || target > maxTarget(edition)) return null;
  const roll = { checkName: check.name, target, value: input.value, edition };
  if (check.kind === 'luck' || check.kind === 'sanity') roll.kind = check.kind;
  if (edition === '6th' && check.kind !== 'sanity') roll.mode = /^(?:(?:x|rep)\d+\s+)?S?CCB/i.test(input.command) ? 'ccb' : 'cc';
  if (difficulty && difficulty !== 'regular') roll.difficulty = difficulty;
  return { roll, usedSheet: input.target === undefined && !explicitDifficulty };
}

export function prepareCCfoliaImport(data, selection, sheet, entries, createId) {
  const { scenarioId, scenarioName, fileTitle, tab, speaker, date } = selection;
  const next = structuredClone(data);
  let scenario = next.scenarios.find(item => item.id === scenarioId);
  if (scenarioId && !scenario) throw new Error('選択したシナリオが見つかりません。');
  if (!scenario) {
    scenario = { id: createId(), name: scenarioName, date, note: '', characters: [] };
    next.scenarios.push(scenario);
  }
  let character = findSheetCharacter(scenario.characters, sheet);
  const newCharacter = !character;
  if (newCharacter) {
    character = copySheetCharacter(sheet, createId);
    scenario.characters.push(character);
  }
  const existing = new Map(next.rolls.map(roll => [roll.id, roll]));
  const claimed = new Set(next.rolls.map(roll => roll.pushOf));
  const lastFailure = new Map();
  const repetitions = new Map();
  const added = [];
  let duplicates = 0;
  let skipped = 0;
  let sheetValues = 0;
  let missingTime = 0;
  const midnight = new Date(date + 'T00:00:00').getTime();
  for (const [index, input] of entries.entries()) {
    const parsed = rollValues(input, sheet);
    if (!parsed) { skipped++; continue; }
    const timeOrSession = input.at ?? [date, input.logTitle || fileTitle];
    const key = [tab, speaker, timeOrSession, input.command, input.result];
    const signature = JSON.stringify(key);
    const occurrence = (repetitions.get(signature) ?? 0) + 1;
    repetitions.set(signature, occurrence);
    const id = importId('ccfolia', [scenario.id, character.id, key, occurrence]);
    if (existing.has(id)) {
      duplicates++;
      const roll = existing.get(id);
      if (canPushRoll(roll)) lastFailure.set(roll.checkName, roll);
      else lastFailure.delete(roll.checkName);
      continue;
    }
    const roll = {
      ...parsed.roll, id, scenarioId: scenario.id, characterId: character.id, source: 'ccfolia',
      at: input.at ?? new Date(midnight + index).toISOString(),
      note: ('ココフォリア [' + tab + '] ' + [input.command, input.result].filter(Boolean).join(' ')).slice(0, 500),
    };
    if (parsed.usedSheet) sheetValues++;
    if (!input.at) missingTime++;
    if (/プッシュ(?:ロール)?|\bpush(?:ed)?\b/i.test(input.command)) {
      const parent = lastFailure.get(roll.checkName);
      if (parent && !claimed.has(parent.id)) {
        roll.pushOf = parent.id;
        claimed.add(parent.id);
      }
    }
    if (canPushRoll(roll)) lastFailure.set(roll.checkName, roll);
    else lastFailure.delete(roll.checkName);
    added.push(roll);
  }
  if (added.length) next.rolls = next.rolls.concat(added).sort((a, b) => a.at.localeCompare(b.at));
  return {
    data: added.length ? validateBackup(next) : data,
    added: added.length, duplicates, skipped, sheetValues, missingTime, firstScenarioId: scenario.id,
    characterId: character.id, preview: added.slice(0, 5), newCharacter,
  };
}
