import { ATTRIBUTES, EDITIONS, validPercentileScore, validValue } from './rules.mjs';

const API = 'https://apiv3.iachara.com';
// Public Firebase project identifier used by the いあきゃら guest viewer.
const FIREBASE_WEB_KEY = 'AIzaSyBRP4ntIWd48qx6Liqk-1DnigSMM_xNLgs';
const SKILL_GROUPS = ['searchSkills', 'actionSkills', 'negotiationSkills', 'knowledgeSkills', 'battleSkills'];
const POINT_FIELDS = ['professionPoint', 'interestPoint', 'growthPoint', 'otherPoint'];
const SPECIALTY_BASES = new Map([
  ['射撃', new Map([['拳銃', 20], ['ライフル/ショットガン', 25], ['弓', 15], ['マシンガン', 15], ['重火器', 10], ['サブマシンガン', 15], ['火炎放射器', 10]])],
  ['近接戦闘', new Map([['斧', 15], ['格闘', 25], ['絞殺ひも', 15], ['チェーンソー', 10], ['刀剣', 20], ['フレイル', 10], ['むち', 5], ['槍', 20]])],
  ['科学', new Map([['数学', 10], ...['暗号学', '化学', '気象学', '工学', '植物学', '生物学', '地質学', '天文学', '動物学', '物理学', '法医学', '薬学'].map(name => [name, 1])])],
]);
const UNAVAILABLE = 'シートを閲覧できません。URLと、いあきゃらの公開設定を確認してください。';
const INVALID_DATA = 'シートから能力値・技能値を読み取れませんでした。';
let guestSession;

export function parseIacharaUrl(input) {
  let url;
  try { url = new URL(input.trim()); } catch {}
  const id = url?.pathname.match(/^\/view\/([1-9]\d{0,19})\/?$/)?.[1]
    ?? url?.pathname.match(/^\/char\/([1-9]\d{0,19})\/view\/?$/)?.[1];
  if (!id || url.origin !== 'https://iachara.com' || url.username || url.password) {
    throw new Error('いあきゃらの閲覧用URL（https://iachara.com/view/…）を入力してください。');
  }
  return id;
}

export function readIacharaSheet(response, requestedId) {
  const sheet = response?.data;
  if (response?.success !== true || sheet?.public !== true || sheet.deleted || String(sheet.id) !== requestedId) {
    throw new Error(UNAVAILABLE);
  }
  const source = sheet.data;
  const edition = source?.version;
  if (!EDITIONS.includes(edition)) throw new Error('クトゥルフ神話TRPGの6版または7版のシートを選んでください。');
  const name = source.profile?.name?.trim() || sheet.name?.trim();
  if (!name || name.length > 80) throw new Error('シートの探索者名を読み取れませんでした。');
  const attributes = Object.fromEntries(ATTRIBUTES.map(([key]) => {
    const ability = source.abilities?.[key.toLowerCase()];
    const value = addPoints([ability?.value, ability?.fixedDiff ?? 0, ability?.tmpFixedDiff ?? 0]);
    if (!validValue(value)) throw new Error(`${key}の現在値を取り込めません。0〜999の整数に対応しています。`);
    return [key, value];
  }));

  const skills = [];
  const usedNames = new Set();
  for (const group of SKILL_GROUPS) {
    const category = source[group];
    if (!Array.isArray(category?.static) || !Array.isArray(category.additional)) throw new Error(INVALID_DATA);
    for (const skill of category.static) addSkill(skill, true);
    for (const skill of category.additional) addSkill(skill, false);
  }
  if (!skills.length || skills.length > 500) throw new Error(INVALID_DATA);
  const character = { edition, name, occupation: source.profile?.profession?.trim().slice(0, 100) ?? '', attributes, skills };
  if (edition === '7th') {
    const luck = source.abilities?.luck;
    const value = addPoints([luck?.value, luck?.fixedDiff ?? 0, luck?.tmpFixedDiff ?? 0]);
    if (validPercentileScore(value)) character.luck = value;
  }
  const sanity = addPoints([source.abilities?.sanCurrent]);
  if (validPercentileScore(sanity)) character.sanity = sanity;
  return character;

  function addSkill(skill, standard) {
    const baseName = typeof skill?.name === 'string' && skill.name.trim();
    if (!baseName) return;
    const specialty = typeof skill.additionalName === 'string' ? skill.additionalName.trim() : '';
    const label = specialty ? `${baseName}（${specialty}）` : baseName;
    let initial = skill.defaultPoint;
    if (standard) {
      if (baseName === '回避') initial = edition === '6th' ? attributes.DEX * 2 : Math.floor(attributes.DEX / 2);
      else if (baseName === '母国語') initial = edition === '6th' ? attributes.EDU * 5 : attributes.EDU;
      else if (edition === '7th') initial = SPECIALTY_BASES.get(baseName)?.get(specialty) ?? initial;
    }
    const value = addPoints([initial, ...POINT_FIELDS.map(field => skill[field] ?? 0)]);
    if (!validValue(value)) throw new Error(`「${label}」の技能値を取り込めません。0〜999の整数に対応しています。`);

    let uniqueName = label.slice(0, 80);
    for (let occurrence = 2; usedNames.has(uniqueName); occurrence++) {
      const suffix = `（${occurrence}）`;
      uniqueName = label.slice(0, 80 - suffix.length) + suffix;
    }
    usedNames.add(uniqueName);
    skills.push({ name: uniqueName, value });
  }
}

function addPoints(points) {
  return points.reduce((total, point) => {
    if (typeof point === 'string' && /^[+-]?\d+$/.test(point.trim())) point = Number(point);
    return Number.isSafeInteger(point) ? total + point : NaN;
  }, 0);
}

function request(url, signal, options) {
  return fetch(url, { signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', ...options });
}

async function guestToken(signal) {
  if (guestSession?.expiresAt > Date.now() + 30000) return guestSession.token;
  const headers = { 'Content-Type': 'application/json' };
  const guest = await request(`${API}/v3/auth/guestToken`, signal, { method: 'POST', headers });
  if (!guest.ok) throw new Error('いあきゃらのゲスト閲覧を開始できませんでした。時間をおいて再試行してください。');
  const { token } = await guest.json();
  if (typeof token !== 'string' || !token) throw new Error('いあきゃらのゲスト閲覧を開始できませんでした。');
  const exchange = await request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${FIREBASE_WEB_KEY}`, signal, {
    method: 'POST', headers, body: JSON.stringify({ token, returnSecureToken: true }),
  });
  if (!exchange.ok) throw new Error('いあきゃらのゲスト閲覧に接続できませんでした。時間をおいて再試行してください。');
  const auth = await exchange.json();
  if (typeof auth.idToken !== 'string' || !auth.idToken) throw new Error('いあきゃらのゲスト閲覧に接続できませんでした。');
  guestSession = { token: auth.idToken, expiresAt: Date.now() + Number(auth.expiresIn) * 1000 };
  return guestSession.token;
}

export async function fetchIacharaCharacter(input, signal) {
  const id = parseIacharaUrl(input);
  const read = async () => request(`${API}/v3/charasheet/${id}`, signal, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${await guestToken(signal)}` },
  });
  let response = await read();
  if (response.status === 401) {
    guestSession = undefined;
    response = await read();
  }
  if ([401, 403, 404, 410].includes(response.status)) throw new Error(UNAVAILABLE);
  if (!response.ok) throw new Error('いあきゃらからシートを読み込めませんでした。時間をおいて再試行してください。');
  return readIacharaSheet(await response.json(), id);
}
