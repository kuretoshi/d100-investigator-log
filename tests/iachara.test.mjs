import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIacharaUrl, readIacharaSheet } from '../dist/iachara.mjs';

function publicSheet() {
  return {
    success: true,
    data: {
      id: 123456,
      public: true,
      data: {
        version: '7th',
        profile: { name: 'テスト探索者', profession: '記者' },
        abilities: {
          str: { value: 50, fixedDiff: 5, tmpFixedDiff: -2 },
          con: { value: 45 }, pow: { value: 60 }, dex: { value: 60, tmpFixedDiff: 5 },
          app: { value: 40 }, siz: { value: 55 }, int: { value: 70 },
          edu: { value: 70, fixedDiff: 5 },
          luck: { value: 55, fixedDiff: 10, tmpFixedDiff: -3 },
          sanCurrent: 42,
          san: { fixedDiff: -10 },
        },
        searchSkills: {
          static: [{ name: '目星', defaultPoint: 25, professionPoint: 20, interestPoint: 10, growthPoint: 3, otherPoint: -1 }],
          additional: [{ name: '独自技能', defaultPoint: 10 }, { name: '独自技能', defaultPoint: 20 }],
        },
        actionSkills: { static: [{ name: '運転', additionalName: '自動車', defaultPoint: 20 }], additional: [] },
        negotiationSkills: { static: [{ name: '母国語', additionalName: '日本語', interestPoint: 2 }], additional: [] },
        knowledgeSkills: { static: [{ name: 'クトゥルフ神話', defaultPoint: 0 }], additional: [] },
        battleSkills: {
          static: [{ name: '回避', growthPoint: 5 }, { name: '射撃', additionalName: '拳銃', defaultPoint: 0, professionPoint: 30 }],
          additional: [],
        },
      },
    },
  };
}

test('公開閲覧URLからIDだけを抽出する', () => {
  assert.equal(parseIacharaUrl(' https://iachara.com/view/123456/?foo=bar '), '123456');
  assert.equal(parseIacharaUrl('https://iachara.com/char/123456/view'), '123456');
  for (const url of ['http://iachara.com/view/123456', 'https://iachara.com.evil.example/view/123456',
    'https://iachara.com@evil.example/view/123456', 'https://u@iachara.com/view/123456',
    'https://iachara.com/edit/123456', 'https://iachara.com/view/123456/extra']) {
    assert.throws(() => parseIacharaUrl(url), /閲覧用URL/);
  }
});

test('現在能力値、技能の合計、能力値依存の技能と専門分野をシートどおりに読む', () => {
  const character = readIacharaSheet(publicSheet(), '123456');
  assert.equal(character.name, 'テスト探索者');
  assert.equal(character.occupation, '記者');
  assert.equal(character.luck, 62);
  assert.equal(character.sanity, 42);
  assert.deepEqual(character.attributes, { STR: 53, CON: 45, POW: 60, DEX: 65, APP: 40, SIZ: 55, INT: 70, EDU: 75 });
  assert.deepEqual(Object.fromEntries(character.skills.map(({ name, value }) => [name, value])), {
    目星: 57, 独自技能: 10, '独自技能（2）': 20, '運転（自動車）': 20,
    '母国語（日本語）': 77, クトゥルフ神話: 0, 回避: 37, '射撃（拳銃）': 50,
  });
});

test('非公開・削除済み・別IDと対象外の版のシートを登録前に拒否する', () => {
  const sheet = publicSheet();
  sheet.data.public = false;
  assert.throws(() => readIacharaSheet(sheet, '123456'), /閲覧できません/);
  sheet.data.public = true;
  sheet.data.deleted = true;
  assert.throws(() => readIacharaSheet(sheet, '123456'), /閲覧できません/);
  sheet.data.deleted = false;
  assert.throws(() => readIacharaSheet(sheet, '654321'), /閲覧できません/);
  sheet.data.data.version = '5th';
  assert.throws(() => readIacharaSheet(sheet, '123456'), /6版または7版/);
});

test('6版では素の能力値で登録し、回避はDEX×2、母国語はEDU×5を初期値にする', () => {
  const payload = publicSheet();
  const source = payload.data.data;
  source.version = '6th';
  source.abilities.dex = { value: 12, fixedDiff: 1, tmpFixedDiff: -2 };
  source.abilities.edu = { value: 15, fixedDiff: 1 };
  const character = readIacharaSheet(payload, '123456');
  assert.equal(character.edition, '6th');
  assert.equal(character.attributes.DEX, 11);
  assert.equal(character.attributes.EDU, 16);
  assert.equal(character.luck, undefined);
  assert.equal(character.sanity, 42);
  const skills = Object.fromEntries(character.skills.map(({ name, value }) => [name, value]));
  assert.equal(skills.回避, 27);
  assert.equal(skills['母国語（日本語）'], 82);
  assert.equal(skills['射撃（拳銃）'], 30);
});

test('幸運欄がない7版シートは未設定として取り込み、現在値0は維持する', () => {
  const payload = publicSheet();
  const abilities = payload.data.data.abilities;
  delete abilities.luck;
  assert.equal(readIacharaSheet(payload, '123456').luck, undefined);
  abilities.luck = { value: 20, tmpFixedDiff: -20 };
  assert.equal(readIacharaSheet(payload, '123456').luck, 0);
});

test('現在SANが空欄のシートは未設定として扱い、0は読み込む', () => {
  const payload = publicSheet();
  const abilities = payload.data.data.abilities;
  delete abilities.sanCurrent;
  assert.equal(readIacharaSheet(payload, '123456').sanity, undefined);
  abilities.sanCurrent = 0;
  assert.equal(readIacharaSheet(payload, '123456').sanity, 0);
});
