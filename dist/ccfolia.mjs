import { ATTRIBUTES, canPushRoll, derivedChecks, difficultyTarget, editionOf, maxTarget, normalizeCharacterName as normalizeName, validateBackup } from './rules.mjs';
import { openTextZip } from './zip-text.mjs';
import { copySheetCharacter, findImportCharacter, importId } from './import-data.mjs';

const ALL = /^(?:all|すべて|全ログ)$/i;
const DEFAULT_TABS = new Map([['main', 'メイン'], ['info', '情報'], ['other', '雑談']]);
const MAX_LOG_BYTES = 100 * 1024 * 1024;
const LARGE_LOG = 'ログの合計が100MBを超えています。必要なタブのファイルを選んでください。';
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
  const text = typeof input === 'string' ? input.trim() : '';
  let date;
  if (typeof input === 'number' || /^\d{13}$/.test(text)) {
    const milliseconds = Number(input);
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
    date = new Date(milliseconds);
  } else {
    const parts = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
    if (!parts) return null;
    const [, y, m, d, h, min, sec = '00', fraction = '', zone] = parts;
    const wallTime = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${min}:${sec}`;
    const utc = new Date(wallTime + 'Z');
    if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 19) !== wallTime) return null;
    const milliseconds = fraction ? '.' + fraction.slice(1, 4).padEnd(3, '0') : '';
    const offset = zone?.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2') ?? '';
    date = new Date(wallTime + milliseconds + offset);
  }
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function htmlTimestamp(row, time) {
  return timestamp(time?.getAttribute('datetime'))
    ?? timestamp(row.dataset.createdAt) ?? timestamp(time?.dataset.timestamp)
    ?? timestamp(time?.getAttribute('title')) ?? timestamp(time?.textContent);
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
      const time = article.querySelector('time[datetime]') ?? article.querySelector('.timestamp, time');
      return [{
        tab: tabName(article.querySelector('.channel-name')?.textContent, article.dataset.channel, fallback),
        speaker, command: article.querySelector('.message-text')?.textContent ?? '',
        result: article.querySelector('.roll-result')?.textContent ?? '',
        at: htmlTimestamp(article, time),
      }];
    });
  }
  const legacy = Array.from(root.querySelectorAll('p[style]')).flatMap(paragraph => {
    const time = paragraph.querySelector(':scope > time, :scope > .timestamp');
    const spans = Array.from(paragraph.querySelectorAll(':scope > span')).filter(span => span !== time);
    if (spans.length < 3 || !/color\s*:/.test(paragraph.getAttribute('style'))) return [];
    const speaker = spans[1].textContent.trim() || 'noname';
    if (speaker === 'system') return [];
    const body = spans[spans.length - 1];
    for (const br of body.querySelectorAll('br')) br.replaceWith('\n');
    return [{
      tab: tabName(spans[0].textContent, undefined, fallback), speaker,
      command: '', result: body.textContent.trim(), at: htmlTimestamp(paragraph, time),
    }];
  });
  if (!legacy.length && !root.querySelector('.log-title')
    && !/^ccfolia\s*-\s*logs$/i.test(root.querySelector('title')?.textContent.trim())) throw new Error(INVALID_LOG);
  return legacy;
}

async function readCCfoliaZip(buffer, limit) {
  const zip = openTextZip(buffer, {
    invalid: 'ZIPを読み取れません。ココフォリアから出力し直すか、ZIP内のHTML・JSONを選んでください。',
    unsupported: 'このブラウザではZIPを展開できません。ZIP内のHTML・JSONを選んでください。',
    tooLarge: LARGE_LOG,
    limit, include: name => /\.(?:html?|json)$/i.test(name),
  });
  const basename = path => path.split('/').at(-1);
  const json = zip.names.filter(path => /\.json$/i.test(path));
  const full = zip.names.filter(path => ALL.test(bracketName(basename(path)) ?? ''));
  const files = [];
  for (const path of json.length ? json : full.length ? full : zip.names) {
    files.push({ name: basename(path), text: await zip.text(path) });
  }
  return { files, size: zip.expandedBytes };
}

async function readLogMessages(file, remaining) {
  if (file.size > remaining) throw new Error(LARGE_LOG);
  const { files, size } = /\.zip$/i.test(file.name)
    ? await readCCfoliaZip(await file.arrayBuffer(), remaining)
    : { files: [{ name: file.name, text: await file.text() }], size: file.size };
  if (!files.length) throw new Error(INVALID_LOG);
  const messages = [];
  for (const { name, text } of files) {
    const parsed = /\.json$/i.test(name) || /^\s*\{/.test(text) ? readJSON(text) : readHTML(text, name);
    for (const row of parsed) messages.push({ ...row, logTitle: logTitle(name) });
  }
  return { messages, size };
}

export async function readCCfoliaFiles(files) {
  if (!files.length) throw new Error(INVALID_LOG);
  if (files.reduce((total, file) => total + file.size, 0) > MAX_LOG_BYTES) throw new Error(LARGE_LOG);
  const tabs = new Map();
  const seen = new Map();
  let order = 0;
  let remaining = MAX_LOG_BYTES;
  for (const file of files) {
    try {
      const { messages, size } = await readLogMessages(file, remaining);
      remaining -= size;
      // Keep repeats within an export, while collapsing copies from overlapping exports.
      const occurrences = new Map();
      for (const message of messages) {
        const key = JSON.stringify([message.tab, message.speaker, message.at ?? message.logTitle, message.command, message.result]);
        const count = (occurrences.get(key) ?? 0) + 1;
        occurrences.set(key, count);
        if (count <= (seen.get(key) ?? 0)) continue;
        seen.set(key, count);
        if (!tabs.has(message.tab)) tabs.set(message.tab, []);
        tabs.get(message.tab).push({ ...message, order: order++ });
      }
    } catch (error) {
      throw new Error(file.name + ' — ' + error.message);
    }
  }
  if (!tabs.size) throw new Error('選択したログに発言がありません。');
  for (const rows of tabs.values()) {
    if (rows.every(row => row.at)) rows.sort((a, b) => a.at.localeCompare(b.at));
  }
  return { tabs, fileTitle: logTitle(files[0].name) };
}

export function readCCfoliaFile(file) {
  return readCCfoliaFiles([file]);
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
    for (const roll of parsed) speakers.get(message.speaker).push({
      ...roll, at: message.at, logTitle: message.logTitle, tab: message.tab,
    });
  }
  return speakers;
}

export function groupSelectedCCfoliaRolls(tabs, selected) {
  const messages = selected.flatMap(tab => tabs.get(tab) ?? []);
  if (messages.every(message => message.at)) messages.sort((a, b) => a.at.localeCompare(b.at) || a.order - b.order);
  else messages.sort((a, b) => a.order - b.order);
  return groupCCfoliaRolls(messages);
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
  const { scenarioId, scenarioName, fileTitle, speaker, date } = selection;
  const next = structuredClone(data);
  let scenario = next.scenarios.find(item => item.id === scenarioId);
  if (scenarioId && !scenario) throw new Error('選択したシナリオが見つかりません。');
  const newScenario = !scenario;
  if (newScenario) {
    scenario = { id: createId(), name: scenarioName, date: '', note: '', characters: [] };
    next.scenarios.push(scenario);
  }
  let { character, template } = findImportCharacter(next.scenarios, scenario, selection.characterId, sheet);
  const newCharacter = !character;
  if (newCharacter) {
    if (!template) throw new Error('探索者を選ぶか、いあきゃらの閲覧用URLを入力してください。');
    character = copySheetCharacter(template, createId);
    scenario.characters.push(character);
  }
  const existing = new Map(next.rolls.map(roll => [roll.id, roll]));
  const claimed = new Set(next.rolls.map(roll => roll.pushOf));
  const lastFailure = new Map();
  const repetitions = new Map();
  const added = [];
  const preview = [];
  let duplicates = 0;
  let skipped = 0;
  let sheetValues = 0;
  let missingTime = 0;
  const midnight = new Date(date + 'T00:00:00').getTime();
  for (const [index, input] of entries.entries()) {
    const parsed = rollValues(input, sheet ?? character);
    if (!parsed) { skipped++; continue; }
    if (!input.at && !Number.isFinite(midnight)) throw new Error('日時がないロールに使うセッション日を入力してください。');
    const tab = input.tab ?? selection.tab;
    const checkKey = JSON.stringify([tab, parsed.roll.checkName]);
    const timeOrSession = input.at ?? [date, input.logTitle || fileTitle];
    const key = [tab, speaker, timeOrSession, input.command, input.result];
    const signature = JSON.stringify(key);
    const occurrence = (repetitions.get(signature) ?? 0) + 1;
    repetitions.set(signature, occurrence);
    const id = importId('ccfolia', [scenario.id, character.id, key, occurrence]);
    if (existing.has(id)) {
      duplicates++;
      const roll = existing.get(id);
      if (canPushRoll(roll)) lastFailure.set(checkKey, roll);
      else lastFailure.delete(checkKey);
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
      const parent = lastFailure.get(checkKey);
      if (parent && !claimed.has(parent.id)) {
        roll.pushOf = parent.id;
        claimed.add(parent.id);
      }
    }
    if (canPushRoll(roll)) lastFailure.set(checkKey, roll);
    else lastFailure.delete(checkKey);
    added.push(roll);
    if (preview.length < 5) preview.push({ ...roll, tab, hasLoggedTime: Boolean(input.at) });
  }
  if (added.length) {
    next.rolls = next.rolls.concat(added).sort((a, b) => a.at.localeCompare(b.at));
    if (newScenario) {
      const first = new Date(added.reduce((earliest, roll) => roll.at < earliest ? roll.at : earliest, added[0].at));
      scenario.date = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`;
    }
  }
  return {
    data: added.length ? validateBackup(next) : data,
    added: added.length, duplicates, skipped, sheetValues, missingTime, firstScenarioId: scenario.id,
    characterId: character.id, preview, newCharacter,
  };
}
