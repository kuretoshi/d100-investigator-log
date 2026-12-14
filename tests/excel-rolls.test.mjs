import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRecord } from '../dist/rules.mjs';
import { exportRollCSV, prepareRollCSVImport } from '../dist/roll-csv.mjs';
import { prepareExcelImport, readExcelMemo, readMemoRows, readPastedExcel } from '../dist/excel-rolls.mjs';

const memo = [
  'メイン',
  '',
  '\t\tCCB\t技能\t初期値\tダイス\t出目\t判定\t成長有無',
  '\t1\tCCB<=85\t目星\t\t1D100<=85\t86\t失敗\t',
  '\t2\tCCB<=80\tSAN値チェック\t\t1D100<=80\t23\t成功\t',
  '\t3\tCCB<=1\t生物学\t○\t1D100<=1\t33\t失敗\tあり',
  '\t4\tCCB<=18\t知識/3\t\t1D100<=18\t48\t失敗\t',
  '\t5\tCCB<=60\tDEX×5\t\t1D100<=60\t37\t成功\t',
  '\t6\tCCB<=85\t目星\t\t1D100<=85\t86\t失敗\t',
  '\t7\tCCB<=85\t目星\t\t1D100<=81\t04\t成功\t',
  '\t8\tCCB<=85\t目星\t\t1D100<=85\t101\t失敗\t',
].join('\r\n');

const empty = () => ({ version: 1, rolls: [], scenarios: [{ id: 'existing', name: '別シナリオ', characters: [] }] });
const selection = { scenarioName: '事件名', characterName: '探索者', edition: '6th', date: '2026-12-14', origin: ['出目メモ.xlsx', 'ログ'] };
const ids = () => {
  let count = 0;
  return () => 'new-' + count++;
};

test('3行目の見出しを見つけ、6版CCB・当時の目標値・初期値と成長欄のメモを保存する', () => {
  const original = empty();
  const plan = prepareExcelImport(original, selection, readMemoRows(readPastedExcel(memo)), ids());
  assert.equal(original.rolls.length, 0);
  assert.deepEqual([plan.added, plan.duplicates, plan.skipped], [6, 0, [10, 11]]);
  assert.deepEqual(plan.data.rolls.map(roll => [roll.checkName, roll.target, roll.value]), [
    ['目星', 85, 86], ['正気度', 80, 23], ['生物学', 1, 33], ['知識/3', 18, 48], ['DEX×5', 60, 37], ['目星', 85, 86],
  ]);
  const [first, sanity, marked] = plan.data.rolls;
  assert.equal(first.mode, 'ccb');
  assert.equal(classifyRecord(first), 'failure');
  assert.equal(sanity.kind, 'sanity');
  assert.equal(classifyRecord(sanity), 'regular');
  assert.match(marked.note, /初期値 ○.*元の判定 失敗.*成長有無 あり/);
  assert.equal(plan.data.scenarios[1].characters[0].attributes.DEX, 12);
  assert.equal(plan.data.scenarios[1].characters[0].skills.some(skill => skill.name === '知識/3'), false);
  assert.ok(plan.data.rolls.every(roll => roll.source === 'excel'));
});

test('同一ファイルを再取り込みしても重複せず、CSVバックアップでも入力方法を維持する', () => {
  const entries = readMemoRows(readPastedExcel(memo));
  const generated = ids();
  const plan = prepareExcelImport(empty(), selection, entries, generated);
  const destination = { ...selection, scenarioId: plan.firstScenarioId, characterId: plan.characterId };
  const replay = prepareExcelImport(plan.data, destination, entries, generated);
  assert.deepEqual([replay.added, replay.duplicates], [0, 6]);
  const exported = exportRollCSV(plan.data.scenarios[1], plan.data.rolls, plan.data.rolls);
  const csv = prepareRollCSVImport(exported, empty(), ids());
  assert.equal(csv.added, 6);
  assert.ok(csv.data.rolls.every(roll => roll.source === 'excel'));
});

test('キャラクターシートの版と現在値で探索者を登録し、ロールにはExcelの当時の値を使う', () => {
  const sheet = {
    name: '月森 透', edition: '7th', occupation: '記者', sanity: 54, luck: 46,
    attributes: { STR: 40, CON: 45, POW: 50, DEX: 55, APP: 60, SIZ: 65, INT: 70, EDU: 75 },
    skills: [{ name: '目星', value: 43 }],
  };
  const entries = readMemoRows(readPastedExcel(memo));
  const nextId = ids();
  const result = prepareExcelImport(empty(), { ...selection, characterName: undefined }, entries, nextId, sheet);
  const [character] = result.data.scenarios[1].characters;
  assert.deepEqual([character.name, character.edition, character.sanity, character.luck, character.skills[0].value],
    ['月森 透', '7th', 54, 46, 43]);
  assert.deepEqual(result.data.rolls.slice(0, 2).map(roll => [roll.edition, roll.target]), [['7th', 85], ['7th', 80]]);
  character.name = '月森　透';
  character.sanity = 33;
  const replay = prepareExcelImport(result.data, { ...selection, scenarioId: result.firstScenarioId }, entries, nextId, sheet);
  assert.deepEqual([replay.newCharacter, replay.characterId, replay.added, replay.duplicates], [false, character.id, 0, 6]);
  assert.equal(replay.data.scenarios[1].characters[0].sanity, 33);
});

test('ExcelのCSVから全角の目標値・出目を読み、7版の明示された必要難易度を使う', async () => {
  const file = new Blob(['\uFEFFCC,技能,ダイス,出目\r\nCC<=６５h,目星,1D100<=32,３３']);
  const workbook = await readExcelMemo(Object.assign(file, { name: 'メモ.csv' }));
  const entries = readMemoRows(await workbook.rows(workbook.names[0]));
  const plan = prepareExcelImport(empty(), { ...selection, edition: '7th' }, entries, ids());
  const [roll] = plan.data.rolls;
  assert.deepEqual([roll.target, roll.value, roll.difficulty, classifyRecord(roll)], [65, 33, 'hard', 'failure']);
  assert.throws(() => readMemoRows(readPastedExcel('シート\tメモ')), /見出し/);
});

test('Excelメモを別のシナリオに登録済みの探索者へ追加する', () => {
  const data = empty();
  const character = {
    id: 'registered', name: '月森 透', edition: '7th', occupation: '記者', sanity: 44,
    attributes: { STR: 40, CON: 45, POW: 50, DEX: 55, APP: 60, SIZ: 65, INT: 70, EDU: 75 },
    skills: [{ id: 'spot', name: '目星', value: 43 }],
  };
  data.scenarios[0].characters.push(character);
  const entries = readMemoRows(readPastedExcel(memo));
  const destination = { ...selection, characterId: character.id };
  const nextId = ids();
  const first = prepareExcelImport(data, destination, entries, nextId);
  const copy = first.data.scenarios[1].characters[0];
  assert.notEqual(copy.id, character.id);
  assert.equal(copy.sanity, 44);
  assert.equal(copy.skills[0].value, 43);
  assert.ok(first.data.rolls.every(roll => roll.characterId === copy.id && roll.edition === '7th'));
  assert.deepEqual(first.data.scenarios[0].characters, [character]);
  const replay = prepareExcelImport(first.data, { ...destination, scenarioId: first.firstScenarioId }, entries, nextId);
  assert.deepEqual([replay.newCharacter, replay.characterId, replay.added, replay.duplicates], [false, copy.id, 0, 6]);
});
