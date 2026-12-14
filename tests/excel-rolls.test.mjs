import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRecord } from '../dist/rules.mjs';
import { exportRollCSV, prepareRollCSVImport } from '../dist/roll-csv.mjs';
import { prepareExcelImport, prepareVideoExcelImport, readExcelMemo, readMemoRows, readPastedExcel, readVideoRollList } from '../dist/excel-rolls.mjs';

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

test('動画のロール一覧をキャラクター別に取り込み、時刻と元の判定を残す', () => {
  const rows = readPastedExcel([
    '時計塔 ロール一覧',
    'No.\t時刻\t区分\tキャラクター\t技能・ロール\t目標値・式\t出目\t成否・結果\t備考',
    '1\t0.014918981481481481\t技能\t記者\t目星\t60\t4\tクリティカル\t補正なし',
    '2\t00:27:30\tSAN\t探偵\tSANチェック\t45\t99\tファンブル\t',
    '3\t00:28:00\tNPC\t門番\t幸運\t55\t57\t失敗\t',
    '4\t00:29:00\t技能\t探偵\t目星／聞き耳\t45／70\t50\t片方成功\t',
    '5\t00:30:00\tその他ダイス\t探偵\tダメージ\t1D6\t5\t―\t',
    '6\t00:31:00\t成長\t記者\t目星\t60\t67\t成長あり\t',
    '7\t00:32:00\tNPC\t門番\tシークレット\t不明\t非公開\t―\t',
  ].join('\n'));
  assert.equal(readVideoRollList(readPastedExcel(memo)), undefined);
  const list = readVideoRollList(rows);
  assert.deepEqual(list.characters.map(({ name, npc }) => [name, npc]), [['記者', false], ['探偵', false], ['門番', true]]);
  const nextId = ids();
  const source = { ...selection, scenarioName: list.title };
  const first = prepareVideoExcelImport(empty(), source, list.entries, nextId);
  assert.equal(list.title, '時計塔');
  assert.deepEqual(first.groups, ['記者', '探偵', '門番'].map(name => ({ name, added: 1, created: true })));
  assert.deepEqual(first.skipped, [6, 7, 8, 9]);
  assert.deepEqual(first.data.rolls.map(roll => [roll.checkName, classifyRecord(roll)]), [
    ['目星', 'critical'], ['正気度', 'failure'], ['幸運', 'failure'],
  ]);
  assert.match(first.data.rolls[0].note, /動画 00:21:29.*クリティカル.*補正なし/);
  assert.match(first.data.rolls[1].note, /動画 00:27:30.*ファンブル/);
  const replay = prepareVideoExcelImport(first.data, { ...source, scenarioId: first.firstScenarioId }, list.entries, nextId);
  assert.deepEqual([replay.added, replay.duplicates], [0, 3]);
  assert.equal(replay.data.scenarios[1].characters.length, 3);
});

test('動画のロール一覧は選んだキャラクターだけを追加し、あとでNPCを取り込める', () => {
  const list = readVideoRollList(readPastedExcel([
    'キャラクター\t技能・ロール\t目標値・式\t出目',
    '森　健\t目星\t60\t21',
    '門番（ＮＰＣ）\t聞き耳\t50\t31',
    '森健\t図書館\t55\t41',
    '星野\t目星\t60\t51',
  ].join('\n')));
  assert.deepEqual(list.characters.map(({ name, npc }) => [name, npc]), [['森　健', false], ['門番（ＮＰＣ）', true], ['星野', false]]);
  const [firstPc, npc, secondPc] = list.characters;
  const nextId = ids();
  const source = { ...selection, videoCharacters: [firstPc.key, secondPc.key] };
  const first = prepareVideoExcelImport(empty(), source, list.entries, nextId);
  assert.deepEqual([first.added, first.unselected, first.skipped.length], [3, 1, 0]);
  assert.deepEqual(first.data.scenarios[1].characters.map(c => c.name), ['森　健', '星野']);
  const existing = { ...source, scenarioId: first.firstScenarioId };
  const combined = prepareVideoExcelImport(first.data, { ...existing, videoCharacters: [...source.videoCharacters, npc.key] }, list.entries, nextId);
  assert.deepEqual([combined.added, combined.duplicates, combined.unselected], [1, 3, 0]);
  assert.deepEqual(combined.data.rolls.map(r => r.value), [21, 31, 41, 51]);
  assert.throws(() => prepareVideoExcelImport(first.data, { ...existing, videoCharacters: [] }, list.entries, nextId), /1人以上/);
});
