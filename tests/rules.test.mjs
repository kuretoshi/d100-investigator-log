import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, classifyRecord, canPushRoll, currentLuck, derivedChecks, filterChecks, distribution, summarize, summarizeOverall, scopedRolls, validateBackup, ATTRIBUTES } from '../dist/rules.mjs';
import { mergeBackup } from '../dist/import-data.mjs';

test('全体集計の結果とシナリオ・探索者の内訳を版ごとに分ける', () => {
  const six = { id: 'c6', name: '6版の探索者', edition: '6th' };
  const legacy = { id: 'c7', name: '7版の探索者' };
  const data = {
    scenarios: [
      { id: 's1', name: '混在するシナリオ', characters: [six, legacy] },
      { id: 's2', name: '別のシナリオ', characters: [{ id: 'empty', name: '記録前の探索者', edition: '6th' }] },
    ],
    rolls: [
      { scenarioId: 's1', characterId: 'c6', edition: '6th', target: 60, value: 12 },
      { scenarioId: 's1', characterId: 'c7', target: 60, value: 19 },
      { scenarioId: 's1', characterId: 'c7', target: 60, value: 70 },
    ],
  };
  const first = summarizeOverall(data, '6th');
  assert.deepEqual(first.counts, { '6th': 1, '7th': 2 });
  assert.equal(first.stat.total, 1);
  assert.equal(first.stat.counts.special, 1);
  assert.equal(first.stat.counts.hard, undefined);
  assert.deepEqual(first.scenarios.map(group => group.stat.total), [1, 0]);
  assert.deepEqual(first.characters.map(group => [group.name, group.stat.average]), [[six.name, 12], ['記録前の探索者', null]]);
  const second = summarizeOverall(data, '7th');
  assert.equal(second.stat.counts.hard, 1);
  assert.equal(second.stat.counts.special, undefined);
  assert.equal(second.stat.successRate, 50);
  assert.deepEqual(second.scenarios.map(group => group.stat.total), [2]);
  assert.deepEqual(second.characters.map(group => group.name), [legacy.name]);
});

test('同じシナリオ内の全探索者と個別探索者を版別に集計する', () => {
  const sixth = { scenarioId: 's1', characterId: 'six', edition: '6th', target: 60, value: 12 };
  const seventh = { scenarioId: 's1', characterId: 'seven', edition: '7th', target: 60, value: 20 };
  const legacy = { scenarioId: 's1', characterId: 'legacy', target: 60, value: 80 };
  const data = { rolls: [sixth, seventh, legacy, { ...sixth, scenarioId: 's2' }] };
  const sixRolls = scopedRolls(data, 's1', '*', '6th');
  const sevenRolls = scopedRolls(data, 's1', '*', '7th');
  assert.deepEqual(sixRolls, [sixth]);
  assert.deepEqual(sevenRolls, [seventh, legacy]);
  assert.deepEqual(scopedRolls(data, 's1', 'seven', '7th'), [seventh]);
  assert.deepEqual(scopedRolls(data, 's1', 'seven', '6th'), []);
  assert.equal(summarize(sixRolls, '6th').counts.special, 1);
  assert.equal(summarize(sixRolls, '6th').successRate, 100);
  assert.equal(summarize(sevenRolls, '7th').counts.hard, 1);
  assert.equal(summarize(sevenRolls, '7th').successRate, 50);
});

test('探索者別は同じ名前と版の記録をシナリオ横断で一行に集計する', () => {
  const data = {
    scenarios: [
      { id: 's1', name: '事件1', characters: [{ id: 'a', name: '月森 透' }] },
      { id: 's2', name: '事件2', characters: [{ id: 'b', name: '月森　透', edition: '7th' }, { id: 'c', name: '月森 透', edition: '6th' }] },
    ],
    rolls: [
      { scenarioId: 's1', characterId: 'a', target: 60, value: 12 },
      { scenarioId: 's2', characterId: 'b', edition: '7th', target: 60, value: 70 },
      { scenarioId: 's2', characterId: 'c', edition: '6th', target: 60, value: 25 },
    ],
  };
  const seven = summarizeOverall(data, '7th');
  assert.deepEqual(seven.scenarios.map(group => group.stat.total), [1, 1]);
  assert.deepEqual(seven.characters.map(({ name, stat }) => [name, stat.total, stat.successRate, stat.average]), [['月森 透', 2, 50, 41]]);
  assert.deepEqual(summarizeOverall(data, '6th').characters.map(({ name, stat }) => [name, stat.total]), [['月森 透', 1]]);
});

test('技能値65の全境界を正しく判定し、成功を重複集計しない', () => {
  const boundaries = [[1,'critical'],[2,'extreme'],[13,'extreme'],[14,'hard'],[32,'hard'],[33,'regular'],[65,'regular'],[66,'failure'],[96,'failure'],[99,'failure'],[100,'fumble']];
  for(const [roll,expected] of boundaries) assert.equal(classify(roll,65),expected,`65 / ${roll}`);
  assert.deepEqual(distribution(65),{critical:1,extreme:12,hard:19,regular:33,failure:34,fumble:1});
});
test('49と50で致命的失敗の範囲が切り替わる', () => {
  for(const roll of [96,97,98,99]){assert.equal(classify(roll,49),'fumble');assert.equal(classify(roll,50),'failure');}
  assert.equal(classify(95,49),'failure');assert.equal(classify(100,50),'fumble');
  assert.deepEqual(distribution(49),{critical:1,extreme:8,hard:15,regular:25,failure:46,fumble:5});
});
test('端数切り捨て、0、1、100以上、01・100の優先順位', () => {
  assert.equal(classify(12,63),'extreme');assert.equal(classify(13,63),'hard');
  assert.equal(classify(31,63),'hard');assert.equal(classify(32,63),'regular');
  assert.equal(classify(1,0),'critical');assert.equal(classify(2,0),'failure');
  assert.equal(classify(1,999),'critical');assert.equal(classify(99,999),'extreme');assert.equal(classify(100,999),'fumble');
  assert.deepEqual(distribution(120),{critical:1,extreme:23,hard:36,regular:39,failure:0,fumble:1});
});
test('全ての許容値について1〜100が6分類のいずれかに入り、理論確率が100%になる', () => {
  for(let value=0;value<=999;value++) {
    const counts=distribution(value);
    assert.equal(Object.values(counts).reduce((a,b)=>a+b),100);
    assert.equal(counts.critical,1);assert.equal(counts.fumble,value<50?5:1);
  }
});
test('範囲外・小数・文字列を受け付けない', () => {
  for(const roll of [0,-1,101,1.5,NaN,Infinity,'1',null])assert.throws(()=>classify(roll,50),RangeError);
  for(const value of [-1,1000,1.5,NaN,'50',null])assert.throws(()=>classify(50,value),RangeError);
});
test('シナリオと探索者を分けて集計し、保存時の技能値を利用する', () => {
  const data={rolls:[{scenarioId:'s1',characterId:'c1',value:10,target:65},{scenarioId:'s1',characterId:'c2',value:96,target:49},{scenarioId:'s2',characterId:'c1',value:50,target:80}]};
  assert.equal(scopedRolls(data,'s1').length,2);assert.equal(scopedRolls(data,'s1','c1').length,1);
  const summary=summarize(scopedRolls(data,'s1'));
  assert.equal(summary.counts.extreme,1);assert.equal(summary.counts.fumble,1);assert.equal(summary.successRate,50);assert.equal(summary.average,53);
  assert.equal(summarize([]).average,null);
});
function fixture() {
  return {version:1,scenarios:[{id:'s1',name:'星の眠る街',date:'2026-12-13',note:'テスト',characters:[{id:'c1',name:'月森 透',occupation:'探偵',attributes:Object.fromEntries(ATTRIBUTES.map(([key])=>[key,60])),skills:[{id:'sk1',name:'目星',value:65}]}]}],rolls:[{id:'r1',scenarioId:'s1',characterId:'c1',checkName:'目星',target:65,value:10,note:'古い手記',at:'2026-12-13T00:00:00.000Z',source:'manual'}]};
}
test('バックアップを損失なく復元し、後から探索者を編集しても記録の値は維持する', () => {
  const original=fixture();const restored=validateBackup(JSON.parse(JSON.stringify(original)));
  assert.deepEqual(restored,original);restored.scenarios[0].characters[0].skills[0].value=80;
  assert.equal(restored.rolls[0].target,65);assert.equal(summarize(restored.rolls).counts.extreme,1);
});
test('バックアップのシナリオ・探索者・ロールをIDで結合し、同じIDでは現在値を優先する', () => {
  const current = validateBackup(fixture());
  const backup = validateBackup(fixture());
  const [scenario] = backup.scenarios;
  scenario.note = '以前のメモ';
  scenario.characters[0].skills[0].value = 35;
  scenario.characters.push({ ...scenario.characters[0], id: 'c2', edition: '6th' });
  backup.scenarios.push({ ...scenario, id: 's2', characters: [{ ...scenario.characters[0], id: 'c3' }] });
  const [roll] = backup.rolls;
  roll.value = 50;
  backup.rolls.push(
    { ...roll, id: 'r2', edition: '6th', characterId: 'c2' },
    { ...roll, id: 'r3', scenarioId: 's2', characterId: 'c3' },
    { ...roll, id: 'r4', at: '2026-12-12T00:00:00.000Z' },
  );
  const merged = mergeBackup(current, validateBackup(backup));
  assert.deepEqual(merged.added, { scenarios: 1, characters: 2, rolls: 3 });
  assert.equal(merged.data.scenarios[0].note, 'テスト');
  assert.equal(merged.data.scenarios[0].characters[0].skills[0].value, 65);
  assert.deepEqual(merged.data.rolls.map(r => [r.id, r.value]), [['r4', 50], ['r1', 10], ['r2', 50], ['r3', 50]]);
  assert.deepEqual(current, validateBackup(fixture()));
  assert.deepEqual(mergeBackup(merged.data, backup), { data: merged.data, added: { scenarios: 0, characters: 0, rolls: 0 } });
});
test('結合で同じ初回ロールに別々のプッシュがつく場合は保存用データを作らない', () => {
  const initial = fixture();
  initial.rolls[0].value = 80;
  const current = validateBackup({ ...initial, rolls: [...initial.rolls, { ...initial.rolls[0], id: 'p1', value: 30, pushOf: 'r1' }] });
  const backup = validateBackup({ ...initial, rolls: [...initial.rolls, { ...initial.rolls[0], id: 'p2', value: 20, pushOf: 'r1' }] });
  assert.throws(() => mergeBackup(current, backup), /紐づけが競合/);
  assert.deepEqual(current.rolls.map(roll => roll.id), ['r1', 'p1']);
});
test('破損・異なる版・孤立した記録・重複ID・不正な数値のバックアップを拒否する', () => {
  const mutations=[
    d=>{d.version=2;},d=>{d.scenarios=[];},d=>{d.rolls[0].characterId='missing';},
    d=>{d.rolls[0].scenarioId='foreign';},d=>{d.rolls[0].value=0;},d=>{d.rolls[0].target='65';},
    d=>{d.scenarios[0].characters[0].attributes.STR=NaN;},d=>{d.rolls[0].at='invalid';},
    d=>{d.rolls[0].id='s1';},d=>{d.scenarios[0].characters[0].skills=[];},
    d=>{d.scenarios[0].characters[0].skills.push({...d.scenarios[0].characters[0].skills[0]});},
  ];
  for(const mutate of mutations){const data=fixture();mutate(data);assert.throws(()=>validateBackup(data));}
});

test('6版のCCとCCBは別々の判定境界・確率を使う', () => {
  assert.equal(classify(1, 0, '6th'), 'critical');
  assert.equal(classify(12, 64, '6th'), 'special');
  assert.equal(classify(13, 64, '6th'), 'regular');
  assert.equal(classify(96, 49, '6th'), 'failure');
  assert.equal(classify(100, 105, '6th'), 'fumble');
  assert.equal(classify(5, 4, '6th', 'ccb'), 'failure');
  assert.equal(classify(96, 97, '6th', 'ccb'), 'regular');
  assert.equal(classify(97, 90, '6th', 'ccb'), 'fumble');
  assert.deepEqual(distribution(65, '6th'), { critical: 1, special: 12, regular: 52, failure: 34, fumble: 1 });
  assert.deepEqual(distribution(65, '6th', 'ccb'), { critical: 5, special: 8, regular: 52, failure: 30, fumble: 5 });
});

test('旧データと6版を混在させても、記録時の版と方式で集計できる', () => {
  const data = fixture();
  const scenario = data.scenarios[0];
  const six = { ...structuredClone(scenario.characters[0]), id: 'c2', edition: '6th' };
  scenario.characters.push(six);
  data.rolls.push(
    { ...data.rolls[0], id: 'r2', characterId: six.id, edition: '6th', mode: 'cc' },
    { ...data.rolls[0], id: 'r3', characterId: six.id, edition: '6th', mode: 'ccb', value: 96 },
    { ...data.rolls[0], id: 'r4', characterId: six.id, edition: '6th', mode: 'cc', target: 1200 },
  );
  const restored = validateBackup(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(restored, data);
  const summary = summarize(restored.rolls);
  assert.deepEqual(summary.counts, { critical: 0, special: 2, extreme: 1, hard: 0, regular: 0, failure: 0, fumble: 1 });
  assert.equal(summary.successRate, 75);
  assert.throws(() => {
    restored.rolls[1].edition = '7th';
    validateBackup(restored);
  });
});

test('7版は必要難易度で成否を判定し、通常の失敗だけをプッシュ元にできる', () => {
  const initial = { ...fixture().rolls[0], checkName: 'STR（筋力）', target: 60, value: 43, difficulty: 'hard' };
  assert.equal(classifyRecord(initial), 'failure');
  assert.equal(canPushRoll(initial), true);
  assert.equal(classifyRecord({ ...initial, value: 30 }), 'hard');
  assert.equal(classifyRecord({ ...initial, value: 96 }), 'fumble');
  assert.equal(canPushRoll({ ...initial, value: 96 }), false);
  assert.equal(canPushRoll({ ...initial, difficulty: 'regular' }), false);
  assert.equal(canPushRoll({ ...initial, noPush: true }), false);
  assert.equal(canPushRoll({ ...initial, pushOf: 'another' }), false);
  assert.equal(canPushRoll({ ...initial, edition: '6th', value: 85 }), false);
  for (const checkName of ['ＳＡＮ値チェック', '〈幸運〉ロール', '射撃（拳銃）', '回避']) {
    assert.equal(canPushRoll({ ...initial, checkName }), false);
  }
  const hard = distribution(60, '7th', 'cc', 'hard');
  assert.equal(hard.critical + hard.extreme + hard.hard + hard.regular, 30);
  assert.equal(hard.fumble, 5);
});

test('プッシュの紐付けと難易度を復元し、両方を集計する', () => {
  const data = fixture();
  const first = { ...data.rolls[0], difficulty: 'hard', value: 43 };
  const push = { ...first, id: 'r2', pushOf: first.id, difficulty: 'regular', value: 42, pushReason: '道具を使う', note: '扉を開けた' };
  data.rolls = [first, push];
  const restored = validateBackup(data);
  assert.deepEqual(restored, data);
  const summary = summarize(restored.rolls);
  assert.equal(summary.total, 2);
  assert.equal(summary.counts.failure, 1);
  assert.equal(summary.counts.regular, 1);
  assert.equal(summary.pushTotal, 1);
  assert.equal(summary.pushSuccesses, 1);
  for (const rolls of [
    [push],
    [first, push, { ...push, id: 'r3' }],
    [{ ...first, value: 1 }, push],
    [{ ...first, noPush: true }, push],
    [first, { ...push, checkName: '別の技能' }],
    [first, { ...push, pushOf: push.id }],
    [first, { ...push, difficulty: 'impossible' }],
  ]) assert.throws(() => validateBackup({ ...data, rolls }));
});

test('保存済みのプッシュ失敗を致命的失敗に数え、初回の失敗はそのまま集計する', () => {
  const data = fixture();
  const first = { ...data.rolls[0], difficulty: 'hard', value: 43 };
  const push = { ...first, id: 'r2', pushOf: first.id, value: 33 };
  data.rolls = [first, push];

  const restored = validateBackup(data);
  assert.deepEqual(restored, data);
  assert.equal(classifyRecord(restored.rolls[0]), 'failure');
  assert.equal(classifyRecord(restored.rolls[1]), 'fumble');
  assert.equal(classifyRecord({ ...push, value: 100 }), 'fumble');
  assert.equal(classifyRecord({ ...push, value: 32 }), 'hard');

  const summary = summarize(restored.rolls);
  assert.equal(summary.counts.failure, 1);
  assert.equal(summary.counts.fumble, 1);
  assert.equal(summary.pushTotal, 1);
  assert.equal(summary.pushSuccesses, 0);
});

test('幸運は7版では現在値、6版では変更後のPOW×5を使う', () => {
  const data = fixture();
  const character = data.scenarios[0].characters[0];
  assert.equal(currentLuck(character), undefined);
  character.luck = 0;
  assert.equal(currentLuck(character), 0);
  assert.deepEqual(validateBackup(data), data);
  for (const luck of [-1, 100, 1.5, '25', null]) {
    character.luck = luck;
    assert.throws(() => validateBackup(data));
  }
  const classic = { edition: '6th', attributes: { POW: 12 } };
  assert.equal(currentLuck(classic), 60);
  classic.attributes.POW = 9;
  assert.equal(currentLuck(classic), 45);
});

test('7版の幸運は現在値以下で成功し、過去の判定には記録時の値を使う', () => {
  const data = fixture();
  const character = data.scenarios[0].characters[0];
  character.luck = 45;
  const roll = { ...data.rolls[0], checkName: '幸運', kind: 'luck', target: currentLuck(character), value: 45 };
  data.rolls = [roll];
  assert.equal(classifyRecord(roll), 'regular');
  assert.equal(classifyRecord({ ...roll, value: 46 }), 'failure');
  assert.equal(classifyRecord({ ...roll, value: 100 }), 'failure');
  assert.equal(classifyRecord({ ...roll, target: 0, value: 1 }), 'failure');
  assert.equal(canPushRoll({ ...roll, value: 46 }), false);
  assert.deepEqual(distribution(45, '7th', 'cc', 'regular', 'luck'), {
    critical: 0, extreme: 0, hard: 0, regular: 45, failure: 55, fumble: 0,
  });
  character.luck -= 6;
  character.attributes.POW -= 10;
  const restored = validateBackup(data);
  assert.deepEqual(restored, data);
  assert.equal(classifyRecord(restored.rolls[0]), 'regular');
  assert.equal(classifyRecord({ ...roll, target: currentLuck(character) }), 'failure');
});

test('アイデアと知識は版に合わせて現在のINT・EDUから計算する', () => {
  const character = { edition: '6th', attributes: { INT: 13, EDU: 16, POW: 10 } };
  const targets = () => Object.fromEntries(derivedChecks(character).map(check => [check.name, check.value]));
  assert.deepEqual(targets(), { アイデア: 65, 知識: 80, 幸運: 50 });
  character.attributes.INT = 11;
  assert.equal(targets().アイデア, 55);
  character.edition = '7th';
  character.attributes = { INT: 60, EDU: 75, POW: 45 };
  assert.deepEqual(targets(), { アイデア: 60, 知識: 75 });
  character.luck = 0;
  assert.equal(targets().幸運, 0);
});

test('正気度ロールは記録時のSANを使い、7版のファンブルを判定する', () => {
  const data = fixture();
  const character = data.scenarios[0].characters[0];
  assert.equal(derivedChecks(character).some(check => check.kind === 'sanity'), false);
  character.sanity = 49;
  const check = derivedChecks(character).find(check => check.kind === 'sanity');
  const roll = { ...data.rolls[0], checkName: check.name, kind: check.kind, target: check.value, value: 49 };
  data.rolls = [roll];
  assert.equal(classifyRecord(roll), 'regular');
  assert.equal(classifyRecord({ ...roll, value: 50 }), 'failure');
  assert.equal(classifyRecord({ ...roll, value: 96 }), 'fumble');
  assert.equal(classifyRecord({ ...roll, value: 96, target: 50 }), 'failure');
  assert.equal(classifyRecord({ ...roll, value: 100, target: 50 }), 'fumble');
  assert.equal(classifyRecord({ ...roll, edition: '6th', value: 96, mode: 'ccb' }), 'failure');
  assert.equal(classifyRecord({ ...roll, edition: '6th', value: 3, mode: 'ccb' }), 'regular');
  assert.equal(canPushRoll({ ...roll, value: 50 }), false);
  assert.deepEqual(distribution(49, '7th', 'cc', 'hard', 'sanity'), {
    critical: 0, extreme: 0, hard: 0, regular: 49, failure: 46, fumble: 5,
  });
  character.sanity = 0;
  const restored = validateBackup(data);
  assert.deepEqual(restored, data);
  assert.equal(derivedChecks(restored.scenarios[0].characters[0]).find(check => check.kind === 'sanity').value, 0);
  assert.equal(classifyRecord(restored.rolls[0]), 'regular');
  assert.equal(classifyRecord({ ...roll, target: 0, value: 1 }), 'failure');
  assert.throws(() => validateBackup({ ...data, rolls: [{ ...roll, target: 100 }] }));
  character.sanity = 100;
  assert.throws(() => validateBackup(data));
});

test('判定の検索は1文字の部分一致と全角英字・かなの表記差に対応する', () => {
  const checks = [
    { name: '目星' }, { name: '聞き耳' }, { name: 'STR（筋力）' },
    { name: 'クトゥルフ神話' }, { name: '正気度', kind: 'sanity' },
  ];
  const names = query => filterChecks(checks, query).map(check => check.name);
  assert.deepEqual(names('星'), ['目星']);
  assert.deepEqual(names('Ｔ'), ['STR（筋力）']);
  assert.deepEqual(names('く'), ['クトゥルフ神話']);
  assert.deepEqual(names('ＳＡＮ'), ['正気度']);
  assert.deepEqual(names('耳'), ['聞き耳']);
  assert.deepEqual(names('鍵'), []);
  assert.deepEqual(filterChecks(checks, '　'), checks);
});
