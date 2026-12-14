import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTRIBUTES, classifyRecord, validateBackup } from '../dist/rules.mjs';
import { decodeRollCSV, exportRollCSV, prepareRollCSVImport } from '../dist/roll-csv.mjs';

const makeId = () => {
  let next = 0;
  return () => 'imported-' + next++;
};
const empty = () => ({ version: 1, rolls: [], scenarios: [{ id: 'blank', name: '別の事件', characters: [] }] });

function fixture() {
  const character = {
    id: 'c1', name: '月森, 透', edition: '7th',
    attributes: Object.fromEntries(ATTRIBUTES.map(([key]) => [key, 50])),
    skills: [{ id: 'skill1', name: '目星', value: 65 }], sanity: 41,
  };
  const scenario = { id: 's1', name: '=深い森', characters: [character] };
  const first = {
    id: 'r1', scenarioId: scenario.id, characterId: character.id, edition: '7th',
    checkName: '目星', value: 70, target: 65, difficulty: 'hard',
    at: '2026-12-13T00:01:02.345Z', note: '=書き置き,"続く"\r\n二行目', source: 'manual',
  };
  const push = {
    ...first, id: 'r2', value: 36, pushOf: 'r1', at: '2026-12-13T00:02:03.987Z',
    pushReason: "'=もう一度探す", note: '', source: 'digital',
  };
  const sanity = {
    id: 'r3', scenarioId: scenario.id, characterId: character.id, edition: '7th',
    checkName: '正気度', kind: 'sanity', target: 41, value: 96, note: '',
    at: '2026-12-13T00:03:00.000Z', source: 'manual',
  };
  const noPush = { ...first, id: 'r4', checkName: '隠密', noPush: true, difficulty: 'regular', target: 25 };
  return { version: 1, scenarios: [scenario], rolls: [first, push, sanity, noPush] };
}

test('CSVから既存データに追記し、時刻・改行・判定区分・プッシュの紐付けを維持する', () => {
  const data = fixture();
  const csv = exportRollCSV(data.scenarios[0], [...data.rolls].reverse(), data.rolls);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"'=書き置き,""続く""\r\n二行目"/);
  const destination = empty();
  const next = prepareRollCSVImport(csv, destination, makeId());
  assert.equal(destination.rolls.length, 0);
  assert.equal(next.added, 4);
  assert.equal(next.newCharacters, 1);
  assert.equal(next.newScenarios, 1);
  const created = next.data.scenarios[1].characters[0];
  assert.equal(created.sanity, 41);
  assert.equal(created.skills.find(skill => skill.name === '目星').value, 65);
  const imported = Object.fromEntries(next.data.rolls.map(roll => [roll.id, roll]));
  assert.deepEqual(imported.r1, data.rolls[0]);
  assert.deepEqual(imported.r2, { ...data.rolls[1], pushOriginalValue: 70 });
  assert.deepEqual(imported.r3, data.rolls[2]);
  assert.deepEqual(imported.r4, data.rolls[3]);
  assert.equal(classifyRecord(imported.r2), 'fumble');
  const repeated = prepareRollCSVImport(csv, next.data, makeId());
  assert.equal(repeated.added, 0);
  assert.equal(repeated.duplicates, 4);
  assert.deepEqual(repeated.data, next.data);
  assert.equal(prepareRollCSVImport(csv, data, makeId()).duplicates, 4);
});

test('7版のレギュラー成功と6版の通常成功をそれぞれ書き出し、旧表記のCSVも取り込める', () => {
  const data = fixture();
  const scenario = data.scenarios[0];
  const seventh = { ...data.rolls[0], value: 40, difficulty: 'regular' };
  const sixth = {
    ...seventh, id: 'sixth-roll', characterId: 'sixth-character', edition: '6th', difficulty: undefined, mode: 'cc',
  };
  scenario.characters.push({ ...scenario.characters[0], id: sixth.characterId, edition: '6th' });
  const rolls = [seventh, sixth];
  const csv = exportRollCSV(scenario, rolls, rolls);
  assert.ok(csv.includes('"40","レギュラー成功"'));
  assert.ok(csv.includes('"40","通常成功"'));
  const legacy = csv.replace('"レギュラー成功"', '"通常成功"');
  for (const file of [csv, legacy]) {
    const restored = prepareRollCSVImport(file, empty(), makeId());
    assert.deepEqual(restored.data.rolls.map(roll => classifyRecord(roll)), ['regular', 'regular']);
  }
});

test('プッシュのみの新しいCSVも読み込め、初回を後から含めても重複しない', () => {
  const data = fixture();
  const [first, push] = data.rolls;
  const filtered = exportRollCSV(data.scenarios[0], [push], data.rolls);
  const imported = prepareRollCSVImport(filtered, empty(), makeId()).data;
  assert.equal(imported.rolls.length, 1);
  assert.equal(imported.rolls[0].pushOriginalValue, first.value);
  assert.equal(imported.rolls[0].pushOf, first.id);
  assert.deepEqual(validateBackup(imported), imported);
  const restored = prepareRollCSVImport(exportRollCSV(data.scenarios[0], [push, first], data.rolls), imported, makeId());
  assert.equal(restored.added, 1);
  assert.equal(restored.duplicates, 1);
  assert.equal(restored.data.rolls.length, 2);
});

test('旧CSVはシナリオ名・探索者名で追記し、同じ秒の別ロールも維持する', () => {
  const header = 'シナリオ,探索者,日時,技能・能力値,記録時の値,出目,結果,メモ,入力方法';
  const row = '別の事件,月森 透,2026/12/13 10:20:30,目星,60,40,通常成功,,手入力';
  const csv = [header, row, row, ''].join('\n');
  const id = makeId();
  const imported = prepareRollCSVImport(csv, empty(), id);
  assert.equal(imported.newScenarios, 0);
  assert.equal(imported.added, 2);
  assert.equal(imported.data.rolls[0].scenarioId, 'blank');
  assert.equal(imported.data.rolls[0].at, new Date(2026, 11, 13, 10, 20, 30).toISOString());
  assert.notEqual(imported.data.rolls[0].id, imported.data.rolls[1].id);
  const repeated = prepareRollCSVImport(csv, imported.data, id);
  assert.equal(repeated.added, 0);
  assert.equal(repeated.duplicates, 2);
});

test('旧CSVの初回ロールを紐付け、単独のプッシュと6版CCBも復元する', () => {
  const header = 'シナリオ,探索者,日時,技能・能力値,記録時の値,出目,結果,メモ,入力方法,版,6版の判定方式,必要難易度,ロール種別,初回の出目,プッシュの理由';
  const first = '事件,月森,2026/12/13 10:20:30,目星,65,70,失敗,,手入力,7版,,ハード,初回,,';
  const push = '事件,月森,2026/12/13 10:21:30,目星,65,40,致命的失敗,,手入力,7版,,ハード,プッシュ,70,探し直す';
  const classic = '事件,犬飼,2026/12/13 10:22:30,STR（筋力）×5,60,5,決定的成功,,手入力,6版,CCB,,初回,,';
  const both = prepareRollCSVImport([header, push, first, classic].join('\r\n'), empty(), makeId());
  assert.equal(both.data.rolls[1].pushOf, both.data.rolls[0].id);
  assert.equal(both.data.rolls[2].mode, 'ccb');
  assert.equal(classifyRecord(both.data.rolls[2]), 'critical');
  assert.equal(both.data.scenarios[1].characters[1].attributes.STR, 12);
  const filtered = prepareRollCSVImport([header, push].join('\r\n'), empty(), makeId());
  assert.equal(filtered.data.rolls[0].pushOriginalValue, 70);
  assert.equal(classifyRecord(filtered.data.rolls[0]), 'fumble');
});

test('不正なCSVは一括で拒否し、UTF-8とShift_JISの内容を読み取る', () => {
  const header = 'シナリオ,探索者,日時,技能・能力値,記録時の値,出目,結果,メモ,入力方法';
  const good = '事件,月森,2026/12/13 10:20:30,目星,60,40,通常成功,,手入力';
  const data = empty();
  assert.throws(() => prepareRollCSVImport('別,形式\n内容,0', data, makeId()), /D100/);
  assert.throws(() => prepareRollCSVImport(header + '\n"閉じない値', data, makeId()), /引用符/);
  const invalid = good.replace(',40,', ',101,');
  assert.throws(() => prepareRollCSVImport([header, good, invalid].join('\n'), data, makeId()), /2件目/);
  assert.deepEqual(data, empty());
  assert.equal(decodeRollCSV(new TextEncoder().encode('\uFEFF' + good)), good);
  assert.equal(decodeRollCSV(Uint8Array.of(0x96, 0xda)), '目');
});
