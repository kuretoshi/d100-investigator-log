import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRecord } from '../dist/rules.mjs';
import { exportRollCSV, prepareRollCSVImport } from '../dist/roll-csv.mjs';
import { groupCCfoliaRolls, groupSelectedCCfoliaRolls, matchCCfoliaSpeaker, parseCCfoliaRoomUrl, prepareCCfoliaImport, readCCfoliaFile, readCCfoliaFiles } from '../dist/ccfolia.mjs';

test('URLリンクはココフォリアのHTTPSルームだけを開ける', () => {
  assert.equal(parseCCfoliaRoomUrl(' https://ccfolia.com/rooms/Ab9-_0 '), 'https://ccfolia.com/rooms/Ab9-_0');
  for (const url of ['https://ccfolia.com/', 'http://ccfolia.com/rooms/Ab9', 'https://ccfolia.com.example/rooms/Ab9',
    'https://guest@ccfolia.com/rooms/Ab9', 'https://ccfolia.com/room-packages/Ab9', 'javascript:alert(1)']) {
    assert.equal(parseCCfoliaRoomUrl(url), null);
  }
});

const empty = () => ({ version: 1, rolls: [], scenarios: [{ id: 'other', name: '別の事件', characters: [] }] });
const sheet = (edition = '7th') => ({
  name: '天城 凛', edition, occupation: '記者', sanity: 62,
  attributes: { STR: 50, CON: 50, POW: 50, DEX: 50, APP: 50, SIZ: 50, INT: 60, EDU: 70 },
  skills: [{ name: '目星', value: 85 }],
});
const makeId = () => {
  let next = 0;
  return () => 'new-' + next++;
};
const selection = {
  scenarioId: '', scenarioName: '旧市街', date: '2026-12-13', tab: 'メイン', speaker: '天城 凛', fileTitle: '卓',
};

function message(text, result, properties = {}) {
  return {
    name: '天城 凛', channel: 'main', text, extend: { roll: { result } },
    createdAt: 1797120000000, ...properties,
  };
}
function asFile(name, contents) {
  return Object.assign(new Blob([contents]), { name });
}

test('複数ログのタブをまとめ、各ファイル間の重複と同一ファイル内の同じ出目を区別する', async () => {
  const same = message('CC<=60 【目星】', '(1D100<=60) ＞ 50 ＞ レギュラー成功', { createdAt: null });
  const later = message('CC<=60 【目星】', '(1D100<=60) ＞ 72 ＞ 失敗', { createdAt: null });
  const info = message('CC<=33 【目星】', '(1D100<=33) ＞ 12 ＞ ハード成功', { channel: 'info' });
  const first = asFile('卓[all].json', JSON.stringify({ messages: [same, same, info] }));
  const second = asFile('卓[メイン].json', JSON.stringify({ messages: [same, same, later] }));
  const emptyTab = asFile('卓[雑談].json', JSON.stringify({ messages: [] }));
  const merged = await readCCfoliaFiles([first, second, emptyTab]);
  assert.deepEqual([...merged.tabs.keys()], ['メイン', '情報']);
  const rolls = groupCCfoliaRolls(merged.tabs.get('メイン')).get('天城 凛');
  assert.deepEqual(rolls.map(roll => roll.value), [50, 50, 72]);
  assert.equal(merged.tabs.get('情報').length, 1);
  await assert.rejects(readCCfoliaFiles([emptyTab]), /発言がありません/);
  await assert.rejects(readCCfoliaFiles([first, asFile('破損したログ.json', 'invalid')]), /破損したログ\.json/);
});

test('選んだ複数タブの発言日時を使い、タブをまたいでプッシュを紐付けない', async () => {
  const log = await readCCfoliaFile(asFile('卓.json', JSON.stringify({ messages: [
    message('CC<=65 【目星】', '(1D100<=65) ＞ 81 ＞ 失敗', { createdAt: '2026/11/18 16:00:00' }),
    message('CC<=65 【目星】 プッシュ', '(1D100<=65) ＞ 85 ＞ 失敗',
      { channel: 'info', createdAt: '2026-11-19T15:00:03+09:00' }),
    message('CC<=65 【目星】', '(1D100<=65) ＞ 01 ＞ 決定的成功', { channel: 'other' }),
  ] })));
  const entries = groupSelectedCCfoliaRolls(log.tabs, ['情報', 'メイン']).get('天城 凛');
  const plan = prepareCCfoliaImport(empty(), { ...selection, date: '' }, sheet(), entries, makeId());
  assert.deepEqual([plan.added, plan.missingTime], [2, 0]);
  assert.deepEqual(plan.data.rolls.map(roll => roll.at), [
    new Date(2026, 10, 18, 16, 0, 0).toISOString(), '2026-11-19T06:00:03.000Z',
  ].sort());
  assert.equal(plan.data.rolls.find(roll => roll.value === 85).pushOf, undefined);
  assert.match(plan.data.rolls.find(roll => roll.value === 85).note, /\[情報\]/);
  assert.ok(plan.preview.every(roll => roll.hasLoggedTime));
  const existing = { ...selection, scenarioId: plan.firstScenarioId, date: '' };
  const replay = prepareCCfoliaImport(plan.data, existing, sheet(),
    groupSelectedCCfoliaRolls(log.tabs, ['情報']).get('天城 凛'), makeId());
  assert.deepEqual([replay.added, replay.duplicates], [0, 1]);
});

test('JSONからタブと発言者を分離し、採用出目と判定時の目標値を保存する', async () => {
  const log = await readCCfoliaFile(asFile('卓_log.json', JSON.stringify({
    messages: [
      message('CC<=50 【目星】', '(1D100<=50) ＞ 28 ＞ レギュラー成功', { channel: 'other' }),
      message('CC<=40 【目星】', '(1D100<=40) ＞ 01 ＞ クリティカル', { name: '別の探索者' }),
      message('CC+1<=53 【目星】', '(1D100<=53) ボーナス・ペナルティダイス[1] ＞ 92, 52 ＞ 52 ＞ レギュラー成功'),
      message('CC<=65h 【目星】', '(1D100<=32) ＞ 33 ＞ 失敗'),
      message('CC<=45 【SAN値チェック】', '(1D100<=45) ＞ 96 ＞ ファンブル'),
      message('1D100 【目星】', '(1D100) ＞ 17'),
      message('1D100', '(1D100) ＞ 67'),
      message('1D6', '(1D6) ＞ 5'),
      message('CC<=40 【目星】', '(1D100<=40) ＞ 01 ＞ クリティカル', { type: 'system' }),
      message('相談', undefined, { channel: 'room-secret', channelName: '探索', name: 'KP' }),
    ],
  })));
  assert.deepEqual([...log.tabs.keys()], ['雑談', 'メイン', '探索']);
  const speakers = groupCCfoliaRolls(log.tabs.get('メイン'));
  assert.deepEqual([...speakers.keys()], ['別の探索者', '天城 凛']);
  assert.equal(matchCCfoliaSpeaker([...speakers.keys()], '天城　凛'), '天城 凛');
  assert.equal(matchCCfoliaSpeaker([...speakers.keys()], '表示名が違う探索者'), '');
  const data = empty();
  const plan = prepareCCfoliaImport(data, selection, sheet(), speakers.get('天城 凛'), makeId());
  assert.deepEqual([plan.added, plan.skipped, plan.sheetValues, plan.missingTime], [4, 1, 1, 0]);
  assert.deepEqual(data.rolls, []);
  assert.deepEqual(plan.data.rolls.map(r => [r.checkName, r.value, r.target, classifyRecord(r)]), [
    ['目星', 52, 53, 'regular'], ['目星', 33, 65, 'failure'], ['正気度', 96, 45, 'fumble'], ['目星', 17, 85, 'extreme'],
  ]);
  assert.equal(plan.data.rolls[0].at, new Date(1797120000000).toISOString());
  assert.ok(plan.data.rolls.every(r => r.source === 'ccfolia' && r.characterId === plan.characterId));
});

test('6版のCCBを維持し、日時なしの同一出目を区別して再取り込み時に除外する', () => {
  const rows = ['(1D100<=60) ＞ 04 ＞ 決定的成功', '(1D100<=60) ＞ 04 ＞ 決定的成功', '(1D100<=60) ＞ 96 ＞ 致命的失敗']
    .map(result => ({ command: '', speaker: selection.speaker, at: null, result: 'CCB<=60 【目星】\n' + result }));
  const entries = groupCCfoliaRolls(rows).get(selection.speaker);
  const six = sheet('6th');
  const newId = makeId();
  const first = prepareCCfoliaImport(empty(), selection, six, entries, newId);
  const replay = prepareCCfoliaImport(first.data, { ...selection, scenarioId: first.firstScenarioId }, six, entries, newId);
  assert.deepEqual([first.added, first.missingTime, replay.added, replay.duplicates], [3, 3, 0, 3]);
  const nextSession = prepareCCfoliaImport(first.data, { ...selection, scenarioId: first.firstScenarioId, date: '2026-12-14' }, six, entries, newId);
  assert.deepEqual([nextSession.added, nextSession.duplicates], [3, 0]);
  assert.equal(first.data.rolls[0].at, new Date(selection.date + 'T00:00:00').toISOString());
  assert.equal(new Set(first.data.rolls.map(r => r.id)).size, 3);
  assert.deepEqual(first.data.rolls.map(r => [r.mode, classifyRecord(r)]), [['ccb', 'critical'], ['ccb', 'critical'], ['ccb', 'fumble']]);
  const csv = exportRollCSV(first.data.scenarios[1], first.data.rolls, first.data.rolls);
  assert.ok(prepareRollCSVImport(csv, empty(), makeId()).data.rolls.every(r => r.source === 'ccfolia'));
});

test('ココフォリアはURLなしで取り込み先の同名・同版探索者を使う', () => {
  const data = empty();
  const template = { ...sheet(), id: 'source', skills: [{ id: 'source-skill', name: '目星', value: 85 }] };
  const local = { ...sheet(), id: 'target', skills: [{ id: 'target-skill', name: '目星', value: 50 }] };
  data.scenarios[0].characters.push(template);
  data.scenarios.push({ id: 'destination', name: '旧市街', characters: [local] });
  const entries = groupCCfoliaRolls([
    { command: '1D100 【目星】', result: '(1D100) ＞ 67', speaker: selection.speaker },
  ]).get(selection.speaker);
  const generated = makeId();
  const first = prepareCCfoliaImport(data, { ...selection, scenarioId: 'destination', characterId: template.id }, undefined, entries, generated);
  assert.deepEqual([first.added, first.newCharacter, first.sheetValues, first.characterId], [1, false, 1, local.id]);
  assert.deepEqual(first.data.rolls.map(r => [r.characterId, r.target, classifyRecord(r)]), [[local.id, 50, 'failure']]);
  const second = prepareCCfoliaImport(first.data, { ...selection, characterId: template.id }, undefined, entries, generated);
  assert.equal(second.newCharacter, true);
  assert.deepEqual(second.data.rolls.map(r => [r.target, classifyRecord(r)]), [[50, 'failure'], [85, 'regular']]);
  const replay = prepareCCfoliaImport(second.data, { ...selection, scenarioId: second.firstScenarioId, characterId: second.characterId }, undefined, entries, generated);
  assert.deepEqual([replay.added, replay.duplicates], [0, 1]);
});

test('明示されたプッシュだけを同じ技能の失敗に紐付ける', () => {
  const characterSheet = sheet();
  const existing = { ...characterSheet, id: 'existing', skills: [{ id: 'edited', name: '目星', value: 91 }] };
  const data = empty();
  data.scenarios[0].characters.push(existing);
  const rows = [80, 88, 71].map((value, index) => ({
    command: 'CC<=65 【目星】' + (index === 2 ? ' プッシュ' : ''), speaker: selection.speaker,
    at: new Date(1797120000000 + index).toISOString(), result: `(1D100<=65) ＞ ${value} ＞ 失敗`,
  }));
  const plan = prepareCCfoliaImport(data, { ...selection, scenarioId: 'other' }, characterSheet,
    groupCCfoliaRolls(rows).get(selection.speaker), makeId());
  assert.equal(plan.newCharacter, false);
  assert.equal(plan.data.scenarios[0].characters[0].skills[0].value, 91);
  const [first, second, push] = plan.data.rolls;
  assert.equal(second.pushOf, undefined);
  assert.equal(push.pushOf, second.id);
  assert.deepEqual([first, second, push].map(classifyRecord), ['failure', 'failure', 'fumble']);
});
