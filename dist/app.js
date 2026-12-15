import { ATTRIBUTES, EDITIONS, ROLL_SOURCES, SKILL_DEFAULTS, SIX_SKILL_DEFAULTS, editionOf, combinedEdition, resultForEdition, resultsForEdition, maxTarget, DIFFICULTIES, difficultyTarget, currentLuck, derivedChecks, filterChecks, normalizeSearchName, validPercentileScore, usesFixedThreshold, canPushRoll, isPushExcludedCheck, classify, classifyRecord, distribution, summarize, summarizeOverall, scopedRolls, validateBackup } from './rules.mjs';
import { fetchIacharaCharacter } from './iachara.mjs';
import { decodeRollCSV, exportRollCSV, prepareRollCSVImport } from './roll-csv.mjs';
import { groupSelectedCCfoliaRolls, matchCCfoliaSpeaker, parseCCfoliaRoomUrl, prepareCCfoliaImport, readCCfoliaFiles } from './ccfolia.mjs';
import { prepareExcelImport, prepareVideoExcelImport, readExcelMemo, readMemoRows, readPastedExcel, readVideoRollList } from './excel-rolls.mjs';
import { mergeBackup } from './import-data.mjs';

const KEY = 'd100-investigator-log-v1';
const UI_KEY = KEY + '-selection';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = () => crypto.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const clone = value => JSON.parse(JSON.stringify(value));
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const pct = (count, total) => total ? (count / total * 100).toFixed(1) : '0.0';
const fmt = number => new Intl.NumberFormat('ja-JP').format(number);
const dateLabel = value => value ? value.replaceAll('-', '.') : '日付未設定';
const editionLabel = edition => ({ '6th': '6版', '7th': '7版', mixed: '6版・7版' }[edition]);
const luckLabel = edition => edition === '6th' ? '幸運（POW×5）' : '現在の幸運';
const attributeMultipliers = [1, 2, 3, 4, 5];
const difficultyOf = roll => roll?.difficulty ?? 'regular';
const dieLabel = value => String(value).padStart(2, '0');
const isFailed = key => key === 'failure' || key === 'fumble';
const iconPaths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.8 7M3 5v6h6M12 7v5l3 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  repeat: '<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  folder: '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  book: '<path d="M4 3h13a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3V3Zm0 14a3 3 0 0 1 3-3h13M8 7h8M8 10h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  dice: '<path d="m12 2 9 6v9l-9 5-9-5V8Z"/><path d="m12 2 4 10-4 10-4-10Zm-9 6 9-2 9 2-5 4 5 5-9 1-9-1 5-5Z"/>',
  edit: '<path d="m16 3 5 5M4 20l4-1 12-12a3 3 0 0 0-4-4L4 15Zm0 0h16"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  chart: '<path d="M4 3v18h17M8 16v-4M13 16V7M18 16V4"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  storage: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0"/>',
  spark: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3ZM20 3v4M18 5h4"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] ?? iconPaths.info}</svg>`;
const btn = (action, label, glyph = '', classes = '', data = '') => `<button type="button" class="button ${classes}" data-action="${action}" ${data}>${glyph ? icon(glyph) : ''}${label}</button>`;
const iconBtn = (action, label, glyph, data = '', small = false) => `<button type="button" class="icon-btn ${small ? 'small' : ''}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${data}>${icon(glyph)}</button>`;
const badge = (key, edition) => { const r = resultForEdition(key, edition); return `<span class="result-badge" style="--result-color:${r.color}">${r.label}</span>`; };
const avatar = name => `<span class="avatar" aria-hidden="true">${esc([...name][0] || '?')}</span>`;

function initialData() { return { version: 1, scenarios: [{ id: id(), name: 'はじめてのシナリオ', date: today(), note: '', characters: [] }], rolls: [] }; }
let storageError = false;
let unreadable = '';
let data;
try { const raw = localStorage.getItem(KEY); data = raw ? validateBackup(JSON.parse(raw)) : initialData(); }
catch { try { unreadable = localStorage.getItem(KEY) ?? ''; } catch {} storageError = true; data = initialData(); }
let selection = {};
try { selection = JSON.parse(localStorage.getItem(UI_KEY) ?? '{}') ?? {}; } catch {}
let scenarioId = data.scenarios.some(s => s.id === selection.scenarioId) ? selection.scenarioId : data.scenarios[0].id;
let characterId = selection.characterId ?? data.scenarios[0].characters[0]?.id ?? '*';
let scenarioEdition = selection.scenarioEdition;
let view = 'dashboard';
let overallEdition;
let chartMode = 'actual';
let rollDifficulty = 'regular';
let sixMode = selection.sixMode === 'ccb' ? 'ccb' : 'cc';
let attributeMultiplier = attributeMultipliers.includes(selection.attributeMultiplier) ? selection.attributeMultiplier : 5;
let checkId = '';
let page = 0;
let filters = { query: '', result: '', check: '', attempt: '' };
let demoMode = false;
let realData;
let realSelection;
let saveTimer;
let toastTimer;
let capturing = false;
let screenshotScope = 'screen';
let undoAction;
let modalCallback;
let rollSource = 'manual';
let renderedRevision = 0;
let lastSubmit = 0;

function currentScenario() { return data.scenarios.find(s => s.id === scenarioId) ?? data.scenarios[0]; }
function currentCharacter() { return currentScenario().characters.find(c => c.id === characterId); }
function currentRolls() { return scopedRolls(data, scenarioId, characterId, scenarioEdition); }
function scenarioMembers() { return currentScenario().characters.filter(c => editionOf(c) === scenarioEdition); }
function scenarioLabel(scenario) {
  return scenario.characters.length ? `${scenario.name} · ${editionLabel(combinedEdition(scenario.characters))}` : scenario.name;
}
function scenariosByDate() {
  return [...data.scenarios].reverse().sort((a, b) => b.date.localeCompare(a.date));
}
function scenarioButton(scenario, details = false) {
  const active = scenario.id === scenarioId;
  const edition = scenario.characters.length ? editionLabel(combinedEdition(scenario.characters)) : '';
  const name = `<span>${esc(scenario.name)}${details ? `<small>${dateLabel(scenario.date)}${edition ? ' · ' + edition : ''}</small>` : ''}</span>`;
  return `<button type="button" class="scenario-link${details ? ' scenario-picker-link' : ''}${active ? ' active' : ''}" data-action="scenario" data-id="${esc(scenario.id)}"${active ? ' aria-current="true"' : ''}${details ? '' : ` title="${esc(scenarioLabel(scenario))}"`}>${icon('folder')}${name}${details || !edition ? '' : `<small>${edition}</small>`}</button>`;
}
function renderRecentScenarios() {
  const recent = scenariosByDate().slice(0, 6);
  if (!recent.some(scenario => scenario.id === scenarioId)) recent[recent.length - 1] = currentScenario();
  return `${recent.map(scenario => scenarioButton(scenario)).join('')}
    ${btn('browse-scenarios', `すべてのシナリオ <small>${fmt(data.scenarios.length)}件</small>`, 'search', 'scenario-link')}`;
}
function targetFor(check, edition) {
  return edition === '6th' && check.kind === '能力値' ? check.value * attributeMultiplier : check.value;
}
function scopedSummary() { return summarize(currentRolls(), scenarioEdition); }
function activeOverallEdition() {
  if (overallEdition) return overallEdition;
  if (data.rolls.length) return data.rolls.some(roll => editionOf(roll) === '7th') ? '7th' : '6th';
  return scenarioEdition;
}
function checks(character) {
  if (!character) return [];

  return [
    ...character.skills.map(s => ({ ...s, kind: '技能' })),
    ...ATTRIBUTES.map(([key, label]) => ({ id: 'attr-' + key, name: `${key}（${label}）`, value: character.attributes[key], kind: '能力値' })),
    ...derivedChecks(character),
  ];
}
function currentCheck() { const all = checks(currentCharacter()); return all.find(c => c.id === checkId) ?? all[0]; }
function saveSelection() {
  if (demoMode) return;
  normaliseSelection();
  try { localStorage.setItem(UI_KEY, JSON.stringify({ scenarioId, characterId, scenarioEdition, sixMode, attributeMultiplier })); } catch {}
}
function save() {
  renderedRevision++;
  if (demoMode) return true;
  try {
    if (unreadable) { localStorage.setItem(KEY + '-unreadable', unreadable); unreadable = ''; }
    localStorage.setItem(KEY, JSON.stringify(data)); storageError = false; saveSelection();
    return true;
  } catch { storageError = true; return false; }
}
function toast(message, undo, pushId) {
  clearTimeout(toastTimer); undoAction = undo;
  $('#toast').innerHTML = `<span>${esc(message)}</span>${pushId ? `<button type="button" data-action="push-roll" data-id="${esc(pushId)}">プッシュ</button>` : ''}${undo ? '<button type="button" data-action="undo">元に戻す</button>' : ''}`;
  $('#toast').classList.add('show'); toastTimer = setTimeout(() => { $('#toast').classList.remove('show'); undoAction = null; }, pushId ? 15000 : undo ? 10000 : 4000);
}
function resetScopeFilters() {
  checkId = '';
  rollDifficulty = 'regular';
  page = 0;
  filters = { query: '', result: '', check: '', attempt: '' };
}
function changeScenario(next) {
  if (view === 'summary') view = 'dashboard';
  scenarioId = next;
  characterId = currentScenario().characters[0]?.id ?? '*';
  resetScopeFilters();
  saveSelection();
  render();
}
function normaliseSelection() {
  if (!data.scenarios.some(s => s.id === scenarioId)) scenarioId = data.scenarios[0].id;
  const scenario = currentScenario();
  const character = currentCharacter();
  const edition = combinedEdition(scenario.characters);
  if (character) scenarioEdition = editionOf(character);
  else if (edition !== 'mixed') scenarioEdition = edition;
  else if (!EDITIONS.includes(scenarioEdition)) scenarioEdition = '7th';
  if (characterId !== '*' && !character) characterId = scenarioMembers()[0]?.id ?? '*';
}
function render() {
  normaliseSelection();
  const s = currentScenario();
  const summaryView = view === 'summary';
  const edition = summaryView ? activeOverallEdition() : scenarioEdition;
  const members = scenarioMembers();
  const scenarioRollCount = scopedRolls(data, s.id, '*', scenarioEdition).length;
  $('#app').innerHTML = `<div class="shell">
    <div class="mobile-overlay" data-action="close-menu"></div>
    <aside class="sidebar" aria-label="メインメニュー">
      <div class="brand"><img src="./icon.svg" alt=""><div><div class="brand-name">D100</div><small>探索者の出目帳</small></div></div>
      <nav class="nav" aria-label="画面切り替え">
        ${navButton('dashboard', 'ダッシュボード', 'dashboard')}
        ${navButton('summary', '全体集計', 'chart')}
        ${navButton('history', 'ロール履歴', 'history', scenarioRollCount)}
        ${navButton('characters', '探索者', 'users', members.length)}
      </nav>
      <div class="side-heading"><span>シナリオ</span>${iconBtn('new-scenario', 'シナリオを追加', 'plus', '', true)}</div>
      <div class="scenario-list">${renderRecentScenarios()}</div>
      <div class="sidebar-bottom">
        <a class="nav-btn guide-nav-link" href="./guide.html" title="使い方と判定ルール">${icon('info')}<span>使い方・判定ルール</span></a>
        <button class="nav-btn" data-action="backup" title="データの管理">${icon('storage')}<span>データの管理</span></button>
        <div class="side-foot"><div class="storage-state ${storageError ? 'error' : ''}">${demoMode ? 'サンプルを表示中' : storageError ? '端末への保存を確認' : 'この端末に自動保存'}</div><span>CALL OF CTHULHU · 6TH / 7TH</span></div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="breadcrumb">${iconBtn('menu', 'メニューを開く', 'menu', '', false).replace('class="icon-btn ', 'class="icon-btn menu-toggle ')}<span class="mobile-brand">D100</span><span class="desktop-crumb">出目帳</span><span class="slash">/</span><strong>${summaryView ? '全体集計' : esc(s.name)}</strong>
        <button type="button" class="scenario-mobile-button" data-action="browse-scenarios" aria-label="シナリオを切り替える" title="シナリオを探す"><span>${summaryView ? 'シナリオ' : esc(s.name)}</span>${icon('search')}</button></div>
        <div class="topbar-right"><span class="today mono">${dateLabel(today())}</span><span class="edition">CoC ${editionLabel(edition)}</span></div>
      </header>
      ${demoMode ? `<div class="demo-banner"><span>サンプルの記録を表示しています。あなたのデータは変更されません。</span>${btn('exit-demo', '自分の出目帳に戻る', '', 'small')}</div>` : ''}
      ${storageError ? `<div class="storage-warning" role="alert">${unreadable ? '保存データを読み込めませんでした。元データは「データの管理」から書き出せます。' : 'この端末に保存できていません。ページを閉じる前に「データの管理」でバックアップを書き出してください。'}</div>` : ''}
      ${summaryView ? renderOverallSummary(edition) : `
      <section class="page-heading${view === 'dashboard' ? ' dashboard-heading' : ''}"><div><div class="eyebrow">INVESTIGATOR’S FIELD NOTES</div><h1>${view === 'dashboard' ? '探索の記録' : view === 'history' ? 'ロール履歴' : '探索者の手帳'}</h1><p>${view === 'dashboard' ? '偶然の一投を、物語の記録に。' : view === 'history' ? 'あの瞬間の出目を、いつでも振り返る。' : '能力と技能を登録して、次の探索へ。'}</p></div><div class="page-heading-actions">${view === 'dashboard' ? screenshotButtons() : ''}${btn(view === 'characters' ? 'new-character' : 'new-scenario', `<span class="button-label">${view === 'characters' ? '探索者を追加' : 'シナリオを追加'}</span>`, 'plus', '')}</div></section>
      <section class="scenario-strip" aria-label="現在のシナリオ"><div class="scenario-emblem">${icon('book')}</div><div class="scenario-text"><h2>${esc(s.name)}</h2><div class="scenario-meta"><span>${icon('calendar')}${dateLabel(s.date)}</span><span>${icon('users')}${members.length}人の探索者</span>${s.note ? `<span title="${esc(s.note)}">${esc(s.note.length > 24 ? s.note.slice(0,24) + '…' : s.note)}</span>` : ''}</div></div><span class="tag">${fmt(scenarioRollCount)} ROLLS</span>${iconBtn('edit-scenario', 'シナリオを編集', 'edit')}</section>
        ${combinedEdition(s.characters) === 'mixed' ? renderScenarioEditions() : ''}
        ${view === 'characters' ? renderCharacters() : `${characterSwitch()}${view === 'dashboard' ? renderDashboard(scopedSummary()) : renderHistoryPage()}`}
      `}
      <footer class="page-footer"><span class="footer-brand">D100 <span style="color:#627e76">/</span> RECORD THE UNKNOWN.</span><span>${demoMode ? 'サンプルデータ' : 'このブラウザに保存 · バックアップ対応'} &nbsp; · &nbsp; 非公式ファンツール</span></footer>
    </main>
  </div>`;
  const check = currentCheck();
  if (check) checkId = check.id;
  if (view === 'dashboard') {
    bindCheckSearch();
    updatePreview();
  }
}
function navButton(target, label, glyph, count) {
  return `<button type="button" class="nav-btn ${view === target ? 'active' : ''}" data-action="view" data-view="${target}" title="${label}" ${view === target ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span>${count !== undefined ? `<span class="nav-count">${fmt(count)}</span>` : ''}</button>`;
}
function renderScenarioEditions() {
  return `<div class="scenario-editions"><span>シナリオの版</span>
    <div class="segmented" role="group" aria-label="シナリオの版">
      ${EDITIONS.map(edition => `<button type="button" class="${edition === scenarioEdition ? 'active' : ''}" data-action="scenario-edition" data-edition="${edition}" aria-pressed="${edition === scenarioEdition}">${editionLabel(edition)}</button>`).join('')}
    </div></div>`;
}
function characterSwitch() {
  return `<div class="character-switch"><div class="chips" role="group" aria-label="集計する探索者"><button class="chip ${characterId === '*' ? 'active' : ''}" data-action="character" data-id="*" aria-pressed="${characterId === '*'}">${icon('users')}全員</button>${scenarioMembers().map(c => `<button class="chip ${characterId === c.id ? 'active' : ''}" data-action="character" data-id="${esc(c.id)}" aria-pressed="${characterId === c.id}">${avatar(c.name)}${esc(c.name)}</button>`).join('')}</div>${btn('new-character', '<span class="add-character-label">探索者を追加</span>', 'plus', 'small')}</div>`;
}
function renderDashboard(stat) {
  return `${!currentScenario().characters.length ? `<div class="first-step">${icon('spark')}<div><strong>まずは、あなたの探索者を登録しましょう。</strong><p>能力値と技能値を入れると、出目の判定を始められます。</p></div>${btn('demo', 'サンプルを見る', '', 'small')}</div>` : ''}
  ${renderStats(stat, scenarioEdition)}
  <div class="workspace-grid">${renderRollPanel()}${renderChart(stat)}</div>
  <section class="panel history-panel"><div class="panel-head"><div class="panel-title">${icon('history')}<h2>最近のロール</h2><span class="history-count">${fmt(stat.total)}件</span></div>${btn('view-history', 'すべての履歴', '', 'ghost small')}</div>${renderTable([...currentRolls()].reverse().slice(0, 5))}</section>`;
}
function renderStats(stat, edition) {
  return `<section class="stats-grid" data-edition="${edition}" aria-label="結果ごとの記録回数と出現率">${stat.results.map(result =>
    `<div class="stat" style="--result-color:${result.color}"><div class="stat-label">${result.label}</div>
      <div class="stat-value"><strong>${fmt(stat.counts[result.key])}</strong><span>回</span></div>
      <div class="stat-rate">${pct(stat.counts[result.key], stat.total)}<small>%</small><span>出現率</span></div></div>`).join('')}</section>`;
}
function screenshotButtons() {
  const disabled = capturing ? 'disabled' : '';
  return `<div class="screenshot-actions" data-html2canvas-ignore>
    <select id="screenshot-scope" aria-label="画像に含める範囲" ${disabled}>
      <option value="screen">通常</option>
      <option value="summary"${screenshotScope === 'summary' ? ' selected' : ''}>集計のみ</option>
    </select>
    ${btn('save-screenshot', 'PNG保存', 'download', 'small', `aria-label="スクリーンショットを保存" title="スクリーンショットをPNGで保存" ${disabled}`)}
    ${btn('copy-screenshot', '画像をコピー', 'copy', 'small', `title="スクリーンショットをクリップボードにコピー" ${disabled}`)}
  </div>`;
}
function renderScreenshotHeading(title, context, edition) {
  return `<header class="page-heading screenshot-heading"><div><h1>${esc(title)}</h1><p>${esc(context)}</p></div>
    <span class="edition">CoC ${editionLabel(edition)}</span></header>`;
}
function renderOverallSummary(edition, image = false) {
  const { stat, counts, scenarios, characters } = summarizeOverall(data, edition);
  const context = `${fmt(scenarios.length)}シナリオ · ${fmt(characters.length)}人の探索者`;
  const heading = image ? renderScreenshotHeading('全体集計', context, edition)
    : `<section class="page-heading overall-heading"><div><h1>全体集計</h1><p>${context}</p></div>
    <div class="page-heading-actions"><div class="segmented overall-editions" role="group" aria-label="全体集計の版">
      ${['6th', '7th'].map(key => `<button type="button" class="${key === edition ? 'active' : ''}" data-action="overall-edition" data-edition="${key}" aria-pressed="${key === edition}">${editionLabel(key)} <span>${fmt(counts[key])}件</span></button>`).join('')}
    </div>${screenshotButtons()}</div></section>`;
  return `${heading}
    ${renderStats(stat, edition)}
    <div class="overall-chart">${renderChart(stat, edition)}</div>
    <div class="overall-breakdown">
      ${renderSummaryTable('シナリオ別', 'シナリオ', scenarios)}
      ${renderSummaryTable('探索者別', '探索者', characters)}
    </div>`;
}
function renderScreenshotSummary(edition) {
  if (view === 'summary') return renderOverallSummary(edition, true);
  const stat = scopedSummary();
  return `${renderScreenshotHeading(currentScenario().name, currentCharacter()?.name ?? '全探索者', edition)}
    ${renderStats(stat, edition)}
    <div class="overall-chart">${renderChart(stat, undefined, false)}</div>`;
}
function renderSummaryTable(title, label, groups) {
  const content = groups.length ? `<div class="table-wrap"><table aria-label="${title}">
    <thead><tr><th scope="col">${label}</th><th scope="col">記録数</th><th scope="col">成功率</th><th scope="col">平均出目</th></tr></thead>
    <tbody>${groups.map(({ name, stat }) =>
      `<tr><th scope="row">${esc(name)}</th>
        <td class="mono">${fmt(stat.total)}</td><td class="mono">${stat.total ? pct(stat.successes, stat.total) + '%' : '—'}</td>
        <td class="mono">${stat.average?.toFixed(1) ?? '—'}</td></tr>`
    ).join('')}</tbody></table></div>` : `<p class="overall-empty">この版の${label}はまだ登録されていません。</p>`;
  return `<section class="panel history-panel overall-table">
    <div class="panel-head"><div class="panel-title"><h2>${title}</h2></div></div>${content}</section>`;
}
function renderRollPanel() {
  const char = currentCharacter();
  if (!char) {
    const members = scenarioMembers();
    return `<section class="panel roll-panel"><div class="panel-head"><div class="panel-title">${icon('dice')}<h2>ロールを記録</h2></div><span class="panel-kicker">1D100</span></div><div class="empty"><div class="empty-emblem">${icon(members.length ? 'user' : 'book')}</div><h3>${members.length ? 'この一投は、誰のもの？' : 'ここから、物語を記録する。'}</h3><p>${members.length ? '上の探索者を選ぶと、登録した能力値・技能値でロールを記録できます。' : '探索者の能力値と技能値を登録すれば、出目を入力するだけで版に合わせた結果を自動判定します。'}</p>${members.length ? `<select id="quick-character" aria-label="記録する探索者"><option value="">探索者を選んで記録</option>${members.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>` : btn('new-character', '探索者を登録する', 'plus', 'primary')}<div class="empty-note">すべての一投を、探索者の足跡に。</div></div></section>`;
  }
  const check = currentCheck();
  const edition = editionOf(char);
  const editAttributes = btn('edit-attributes', '能力値を編集', 'edit', 'small', `data-id="${esc(char.id)}"`);
  return `<section class="panel roll-panel"><div class="panel-head"><div class="panel-title">${icon('dice')}<h2>ロールを記録</h2></div><span class="panel-kicker">${esc(char.name)} / ${editionLabel(edition)}</span></div><form id="roll-form" class="roll-body">
    ${edition === '7th' ? `<div class="current-values"><span>${luckLabel(edition)} <strong class="mono">${char.luck ?? '未設定'}</strong></span>
      <div class="inline-actions">${btn('edit-luck', char.luck === undefined ? '幸運を設定' : '幸運を編集', 'edit', 'small', `data-id="${esc(char.id)}"`)}
      ${editAttributes}</div></div>` : ''}
    <div class="current-values"><span>現在SAN <strong class="mono">${char.sanity ?? '未設定'}</strong></span>
      <div class="inline-actions">${edition === '6th' ? editAttributes : ''}
      ${btn('edit-sanity', char.sanity === undefined ? 'SANを設定' : 'SANを編集', 'edit', 'small', `data-id="${esc(char.id)}"`)}</div></div>
    ${renderCheckSearch(check, char.id)}
    ${edition === '6th' ? renderSixRollControls(check) : difficultyField('roll-difficulty', rollDifficulty)}
    <div class="thresholds" id="thresholds">${thresholdHTML(targetFor(check, edition), edition, rollDifficulty, check.kind)}</div>
    <div class="dice-row"><div class="dice-field"><label for="roll-value" class="eyebrow" style="display:none">出目</label><input id="roll-value" name="value" type="number" inputmode="numeric" min="1" max="100" step="1" placeholder="00" autocomplete="off" aria-label="出目（1〜100）" required>${icon('dice')}</div><button type="button" class="digital-btn" data-action="roll-dice">${icon('dice')}1D100を振る</button></div>
    <div class="result-preview" id="result-preview" aria-live="polite"><span class="blank-preview">出目を入力すると、ここに判定結果を表示</span></div>
    <input class="control note-field" name="note" id="roll-note" maxlength="500" placeholder="ひとことメモ（任意）" aria-label="ロールのメモ">
    ${edition === '7th' ? pushExclusionField('roll-no-push', check.name) : ''}
    <button class="button primary record-button" type="submit">${icon('plus')}この出目を記録する</button><p class="help-line">出目は1〜100。${edition === '7th' ? 'ボーナス・ペナルティダイス使用時は、採用した最終出目を入力してください。' : '能力値の倍率と6版の判定方式は卓のルールに合わせてください。'}</p>
  </form></section>`;
}
function checkLabel(check) { return `${check.name}〈${check.value}〉`; }
function renderCheckSearch(check, charId) {
  return `<div class="field"><label for="check-search">判定する技能・能力値</label>
    <div class="check-select">
      <div class="check-picker">
        <div class="search">${icon('search')}<input class="control" id="check-search" type="text" role="combobox"
          aria-expanded="false" aria-autocomplete="list" aria-controls="check-options" aria-describedby="check-selection"
          placeholder="${esc(checkLabel(check))}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
        <span id="check-selection" hidden>選択中 ${esc(checkLabel(check))}</span>
        <div class="check-options" id="check-options" role="listbox" aria-label="判定の候補" hidden></div>
        <p class="check-search-empty" id="check-search-empty" role="status" hidden>一致する技能・能力値がありません</p>
      </div>
      ${iconBtn('edit-character', '探索者の能力値・技能値を編集', 'edit', `data-id="${esc(charId)}"`)}
    </div></div>`;
}

function bindCheckSearch() {
  const input = $('#check-search');
  if (!input) return;
  const picker = input.closest('.check-picker');
  const list = $('#check-options', picker);
  const empty = $('#check-search-empty', picker);
  const allChecks = checks(currentCharacter());
  let activeIndex = -1;

  function showCandidates() {
    const matches = filterChecks(allChecks, input.value);
    activeIndex = -1;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'true');
    input.placeholder = '技能・能力値を検索';
    list.innerHTML = matches.map((check, index) => `<button class="check-option" type="button" role="option"
      id="check-option-${index}" data-check-id="${esc(check.id)}" tabindex="-1" aria-selected="${check.id === checkId}">
      <span>${esc(check.name)}</span><strong class="mono">${check.value}</strong></button>`).join('');
    list.hidden = matches.length === 0;
    list.scrollTop = 0;
    empty.hidden = matches.length > 0;
  }

  function closeCandidates() {
    const label = checkLabel(currentCheck());
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
    input.value = '';
    input.placeholder = label;
    $('#check-selection', picker).textContent = `選択中 ${label}`;
    list.hidden = true;
    empty.hidden = true;
  }

  function choose(option) {
    if (option) {
      selectCheck(option.dataset.checkId);
      closeCandidates();
    }
  }

  input.addEventListener('focus', showCandidates);
  input.addEventListener('click', () => {
    if (input.getAttribute('aria-expanded') === 'false') showCandidates();
  });
  input.addEventListener('input', event => {
    if (!event.isComposing) showCandidates();
  });
  input.addEventListener('compositionend', showCandidates);
  picker.addEventListener('focusout', event => {
    if (!picker.contains(event.relatedTarget)) closeCandidates();
  });
  list.addEventListener('pointerdown', event => {
    if (event.target.closest('.check-option')) event.preventDefault();
  });
  list.addEventListener('click', event => {
    const option = event.target.closest('.check-option');
    if (!option) return;
    choose(option);
    input.blur();
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const expanded = input.getAttribute('aria-expanded') === 'true';
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      closeCandidates();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!expanded) showCandidates();
      else choose(list.children[activeIndex] ?? list.firstElementChild);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) showCandidates();
      const count = list.children.length;
      if (!count) return;
      list.children[activeIndex]?.removeAttribute('data-active');
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = activeIndex < 0 && step < 0 ? count - 1 : (activeIndex + step + count) % count;
      const option = list.children[activeIndex];
      option.setAttribute('data-active', '');
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    }
  });
}
function sixModeField(inputId, mode) {
  return `<div class="field"><label for="${inputId}">6版の判定方式</label>
    <select id="${inputId}" name="mode">
      <option value="cc" ${mode === 'cc' ? 'selected' : ''}>CC（01／100）</option>
      <option value="ccb" ${mode === 'ccb' ? 'selected' : ''}>CCB（01〜05／96〜100）</option>
    </select></div>`;
}
function renderSixRollControls(check) {
  return `<div class="input-inline" id="six-roll-controls" ${check.kind === 'sanity' ? 'hidden' : ''}>
    ${sixModeField('six-mode', sixMode)}
    <div class="field roll-multiplier" id="roll-multiplier" ${check.kind === '能力値' ? '' : 'hidden'}>
      <label for="attribute-multiplier">能力値の倍率</label>
      <select id="attribute-multiplier">${attributeMultipliers.map(value =>
        `<option value="${value}" ${value === attributeMultiplier ? 'selected' : ''}>×${value}</option>`).join('')}</select>
    </div>
  </div>`;
}
function difficultyField(id, selected) {
  return `<div class="field"><label for="${id}">必要難易度</label>
    <select id="${id}" name="difficulty">${Object.entries(DIFFICULTIES).map(([value, label]) =>
      `<option value="${value}" ${value === selected ? 'selected' : ''}>${label}</option>`).join('')}</select></div>`;
}
function pushExclusionField(id, checkName, excluded = false) {
  const excludedSkill = isPushExcludedCheck(checkName);
  return `<label class="push-exclusion"><input type="checkbox" id="${id}" name="noPush" ${excluded || excludedSkill ? 'checked' : ''} ${excludedSkill ? 'disabled' : ''}>
    プッシュ対象外（戦闘・対抗ロールなど）</label>`;
}
function thresholdHTML(value, edition, difficulty, kind) {
  if (usesFixedThreshold(edition, kind)) return `<div class="required-threshold">成功<strong>${value} 以下</strong></div>`;
  if (edition === '6th') return `<div>通常<strong>${value}</strong></div><div>スペシャル<strong>${Math.floor(value / 5)}</strong></div>`;
  return Object.entries(DIFFICULTIES).map(([key, label]) =>
    `<div class="${key === difficulty ? 'required-threshold' : ''}">${label}<strong>${difficultyTarget(value, key)}</strong></div>`).join('');
}
function renderChart(stat, overall, interactive = !overall) {
  const check = interactive ? currentCheck() : null;
  if (interactive && chartMode === 'theory' && !check) chartMode = 'actual';
  const theory = Boolean(check) && chartMode === 'theory';
  const edition = editionOf(currentCharacter());
  const target = theory ? targetFor(check, edition) : null;
  const counts = theory ? distribution(target, edition, sixMode, rollDifficulty, check.kind) : stat.counts;
  const theoryTarget = theory && (usesFixedThreshold(edition, check.kind) ? `${check.name} ${target}以下`
    : edition === '6th' ? `値 ${target} / ${sixMode.toUpperCase()}`
      : `${DIFFICULTIES[rollDifficulty]} ${difficultyTarget(target, rollDifficulty)}以下`);
  const results = theory ? resultsForEdition(edition) : stat.results;
  const scopeLabel = overall ? editionLabel(overall) + 'の全シナリオ・全探索者'
    : characterId === '*' ? `このシナリオの${editionLabel(scenarioEdition)}の全探索者` : esc(currentCharacter()?.name);
  const total = theory ? 100 : stat.total;
  const successes = total - counts.failure - counts.fumble;
  let position = 0;
  const segments = results.map(r => { const start = position; position += total ? counts[r.key] / total * 100 : 0; return `${r.color} ${start}% ${position}%`; }).join(',');
  const gradient = total ? `conic-gradient(${segments})` : 'conic-gradient(#314247 0% 100%)';
  return `<section class="panel chart-panel"><div class="panel-head"><div class="panel-title">${icon('chart')}<h2>出目の傾向</h2></div>${interactive ? `<div class="segmented" role="group" aria-label="確率の表示"><button class="${!theory ? 'active' : ''}" data-action="chart-mode" data-mode="actual" aria-pressed="${!theory}">実測</button><button class="${theory ? 'active' : ''}" data-action="chart-mode" data-mode="theory" aria-pressed="${theory}" ${!check ? 'disabled title="探索者を選ぶと理論値を表示できます"' : ''}>理論値</button></div>` : ''}</div>
    <div class="chart-body"><div class="chart-content"><div class="donut" style="background:${gradient}" role="img" aria-label="${theory ? '理論上の' : '記録された'}成功率 ${total ? pct(successes, total) + '%' : '記録なし'}"><div class="donut-hole" aria-hidden="true"></div><div class="donut-center"><small>${theory ? '理論上の成功率' : '全成功の出現率'}</small><strong>${total ? pct(successes, total) : '—'}${total ? '<span>%</span>' : ''}</strong><span class="count">${theory ? theoryTarget : `${fmt(successes)} / ${fmt(total)} ROLLS`}</span></div></div>
    <div class="legend">${results.map(r => `<div class="legend-row" style="--result-color:${r.color}"><span class="legend-key"></span><span class="name">${r.key === 'extreme' ? r.short : r.label}</span><strong>${pct(counts[r.key], total)}%</strong></div>`).join('')}</div></div>
    <div class="chart-foot"><div class="chart-metric"><small>記録したロール</small><strong>${fmt(stat.total)}<span>回</span></strong></div><div class="chart-metric"><small>平均の出目</small><strong>${stat.average === null ? '—' : stat.average.toFixed(1)}</strong></div><div class="chart-metric"><small>全成功の回数</small><strong>${fmt(stat.successes)}<span>回</span></strong></div></div>
    <p class="chart-note">${theory ? `${esc(check.name)}〈${target}〉の理論値。${edition === '6th' && !usesFixedThreshold(edition, check.kind) ? sixMode.toUpperCase() + '方式の1D100。' : 'ボーナス・ペナルティなしの1D100。'}` : `${scopeLabel}の全判定を集計。${stat.pushTotal ? `プッシュ${stat.pushTotal}件（成功${stat.pushSuccesses}・失敗${stat.pushTotal - stat.pushSuccesses}）を含みます。` : '各出目は結果ひとつに分類します。'}`}</p></div></section>`;
}
function renderTable(rolls, full = false) {
  const s = currentScenario();
  const scenarioRolls = scopedRolls(data, s.id, '*', scenarioEdition);
  const byId = new Map(scenarioRolls.map(roll => [roll.id, roll]));
  const pushedIds = new Set(scenarioRolls.map(roll => roll.pushOf));
  if (!rolls.length) return `<div class="history-empty">${icon('history')}<div>${full && (filters.query || filters.result || filters.check || filters.attempt) ? '条件に一致するロールはありません' : 'まだロールの記録がありません'}<p>${full && (filters.query || filters.result || filters.check || filters.attempt) ? '検索や絞り込みの条件を変更してください。' : '記録した一投が、ここに並んでいきます。'}</p></div></div>`;
  return `<div class="table-wrap"><table><thead><tr><th>記録日時</th><th>探索者</th><th>技能・能力値</th><th>出目</th><th>判定結果</th><th><span class="tiny">操作</span></th></tr></thead><tbody>${rolls.map(r => {
    const char = s.characters.find(c => c.id === r.characterId);
    const edition = editionOf(r);
    const result = resultForEdition(classifyRecord(r), edition);
    const fixedThreshold = usesFixedThreshold(edition, r.kind);
    const targetSummary = fixedThreshold ? `${r.target}以下 · ${editionLabel(edition)}`
      : edition === '6th' ? `${r.target} / ${Math.floor(r.target / 5)} · 6版 ${(r.mode ?? 'cc').toUpperCase()}`
        : `${r.target} / ${Math.floor(r.target / 2)} / ${Math.floor(r.target / 5)} · 7版`;
    const when = new Date(r.at);
    const original = byId.get(r.pushOf);
    const pushAction = canPushRoll(r) && !pushedIds.has(r.id)
      ? btn('push-roll', 'プッシュ', 'repeat', 'push-row-btn small', `data-id="${esc(r.id)}"`) : '';
    const attempt = r.pushOf
      ? `<span class="push-tag ${isFailed(result.key) ? 'push-failed' : ''}">プッシュ${isFailed(result.key) ? '失敗' : '成功'}</span><div class="cell-sub">初回 ${dieLabel(original?.value ?? r.pushOriginalValue)}${original ? ' · ' + DIFFICULTIES[difficultyOf(original)] : ''}</div>`
      : pushedIds.has(r.id) ? '<div class="cell-sub">プッシュ記録あり</div>' : '';
    const difficulty = edition === '7th' && !fixedThreshold ? `<div class="cell-sub">必要難易度 ${DIFFICULTIES[difficultyOf(r)]}</div>` : '';
    const reason = r.pushReason ? `<div class="cell-sub" title="${esc(r.pushReason)}">理由：${esc(r.pushReason)}</div>` : '';
    return `<tr><td><span class="mono">${when.toLocaleTimeString('ja-JP', { hour:'2-digit', minute:'2-digit' })}</span><div class="cell-sub mono">${when.toLocaleDateString('ja-JP', { month:'2-digit',day:'2-digit' })}</div></td><td><div class="character-cell">${avatar(char?.name ?? '?')}<span>${esc(char?.name ?? '不明')}</span></div></td><td><div class="check-name">${esc(r.checkName)}</div><div class="check-target mono">${targetSummary}</div>${difficulty}${reason}${r.note ? `<div class="cell-sub" title="${esc(r.note)}">${esc(r.note)}</div>` : ''}</td><td><span class="roll-number" style="--result-color:${result.color}">${String(r.value).padStart(2,'0')}</span><div class="cell-sub">${ROLL_SOURCES[r.source] ?? ROLL_SOURCES.manual}</div></td><td>${badge(result.key, edition)}${attempt}</td><td><div class="row-actions">${pushAction}${iconBtn('edit-roll', `${r.checkName}の出目${r.value}を編集`, 'edit', `data-id="${esc(r.id)}"`, true)}${iconBtn('delete-roll', `${r.checkName}の出目${r.value}を削除`, 'trash', `data-id="${esc(r.id)}"`, true)}</div></td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function filteredRolls() {
  const query = filters.query.toLocaleLowerCase();
  const chars = currentScenario().characters;
  return [...currentRolls()].reverse().filter(r =>
    (!filters.attempt || Boolean(r.pushOf) === (filters.attempt === 'push')) && (!filters.result || classifyRecord(r) === filters.result) && (!filters.check || r.checkName === filters.check) && (!query || `${r.checkName} ${r.note} ${r.pushReason ?? ''} ${chars.find(c => c.id === r.characterId)?.name ?? ''} ${r.value}`.toLocaleLowerCase().includes(query)));
}
function renderHistoryPage() {
  const rolls = filteredRolls();
  const names = [...new Set(currentRolls().map(r => r.checkName))];
  const pages = Math.max(1, Math.ceil(rolls.length / 25));
  page = Math.min(page, pages - 1);
  return `<div class="filters"><div class="search">${icon('search')}<input class="control" id="history-search" type="search" placeholder="技能・メモ・探索者を検索" aria-label="履歴を検索" value="${esc(filters.query)}"></div><select id="result-filter" aria-label="判定結果で絞り込む"><option value="">すべての判定結果</option>${resultsForEdition(scenarioEdition).map(r => `<option value="${r.key}" ${filters.result === r.key ? 'selected' : ''}>${r.label}</option>`).join('')}</select><select id="check-filter" aria-label="技能・能力値で絞り込む"><option value="">すべての技能・能力値</option>${names.map(n => `<option value="${esc(n)}" ${filters.check === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${scenarioEdition !== '6th' ? attemptFilter() : ''}${btn('export-csv', 'CSV', 'download', 'small')}</div><section class="panel history-panel"><div class="panel-head"><div class="panel-title">${icon('history')}<h2>記録したロール</h2><span class="history-count">${fmt(rolls.length)}件</span></div><span class="tiny muted">新しい順</span></div>${renderTable(rolls.slice(page*25,(page+1)*25),true)}<div class="pager"><span>${rolls.length ? `${page*25+1}〜${Math.min((page+1)*25,rolls.length)} / ${fmt(rolls.length)}件` : '0件'}</span><div>${btn('prev-page','前へ','','small',page === 0 ? 'disabled' : '')}${btn('next-page','次へ','','small',page >= pages-1 ? 'disabled' : '')}</div></div></section>`;
}
function attemptFilter() {
  return `<select id="attempt-filter" aria-label="プッシュで絞り込む">
    <option value="">すべてのロール</option>
    <option value="initial" ${filters.attempt === 'initial' ? 'selected' : ''}>初回のみ</option>
    <option value="push" ${filters.attempt === 'push' ? 'selected' : ''}>プッシュのみ</option>
  </select>`;
}
function renderCharacters() {
  const s = currentScenario();
  const members = scenarioMembers();
  return `${data.scenarios.some(other => other.id !== s.id && other.characters.length) ? `<div class="inline-actions" style="margin-bottom:18px">${btn('copy-character','別のシナリオから探索者をコピー','copy','small')}</div>` : ''}${members.length ? `<div class="character-grid">${members.map(c => {
    const edition = editionOf(c);
    const stat = summarize(scopedRolls(data,s.id,c.id), edition);
    return `<article class="panel character-card"><div class="character-card-head">${avatar(c.name)}<div class="info"><h3>${esc(c.name)}</h3><p class="muted tiny">${editionLabel(edition)} · ${esc(c.occupation || '職業未設定')}</p></div>${iconBtn('edit-character','探索者を編集','edit',`data-id="${esc(c.id)}"`)}</div><div class="attribute-summary">${ATTRIBUTES.map(([key]) => `<div class="attr-item"><small>${key}</small><strong>${c.attributes[key]}</strong></div>`).join('')}<div class="attr-item"><small>${luckLabel(edition)}</small><strong>${currentLuck(c) ?? '未設定'}</strong></div><div class="attr-item"><small>現在SAN</small><strong>${c.sanity ?? '未設定'}</strong></div></div><div class="skill-tags">${c.skills.slice(0,6).map(sk => `<span class="skill-tag">${esc(sk.name)} <span class="mono">${sk.value}</span></span>`).join('')}${c.skills.length > 6 ? `<span class="skill-tag">ほか ${c.skills.length-6}技能</span>` : ''}</div><div class="character-card-bottom"><span class="tiny muted">${fmt(stat.total)} rolls · 成功率 ${stat.total ? stat.successRate.toFixed(1) + '%' : '—'}</span>${btn('record-character','記録する','dice','small',`data-id="${esc(c.id)}"`)}</div></article>`;
  }).join('')}</div>` : `<section class="panel"><div class="empty"><div class="empty-emblem">${icon('users')}</div><h3>まだ探索者がいません</h3><p>シナリオに参加する探索者を登録しましょう。能力値・技能値は、後からいつでも変更できます。</p>${btn('new-character','探索者を登録する','plus','primary')}</div></section>`}`;
}
function updatePreview() {
  const input = $('#roll-value');
  const check = currentCheck();
  if (!input || !check) return;
  const edition = editionOf(currentCharacter());
  const target = targetFor(check, edition);
  const fixedThreshold = usesFixedThreshold(edition, check.kind);
  const difficulty = $('#roll-difficulty');
  if (difficulty) {
    difficulty.disabled = fixedThreshold;
    difficulty.closest('.field').hidden = fixedThreshold;
    $('#roll-no-push').closest('.push-exclusion').hidden = fixedThreshold;
  }
  $('#thresholds').innerHTML = thresholdHTML(target, edition, rollDifficulty, check.kind);
  const multiplier = $('#roll-multiplier');
  if (multiplier) multiplier.hidden = check.kind !== '能力値';
  const sixControls = $('#six-roll-controls');
  if (sixControls) sixControls.hidden = fixedThreshold;
  const valid = input.value !== '' && Number.isInteger(Number(input.value)) && Number(input.value) >= 1 && Number(input.value) <= 100;
  $('#result-preview').innerHTML = valid ? `${badge(classify(Number(input.value), target, edition, sixMode, rollDifficulty, check.kind), edition)}<span class="muted">${Number(input.value)} / ${edition === '7th' && !fixedThreshold ? difficultyTarget(target, rollDifficulty) : target}</span>` : `<span class="blank-preview">${input.value !== '' ? '出目は1〜100の整数で入力してください' : '出目を入力すると、ここに判定結果を表示'}</span>`;
}

function updateRollSettings() {
  saveSelection();
  updatePreview();
  const chart = $('.chart-panel');
  if (chart) chart.outerHTML = renderChart(scopedSummary());
}
function selectCheck(id) {
  if (checkId === id) return;
  checkId = id;
  rollDifficulty = 'regular';
  const difficulty = $('#roll-difficulty');
  const noPush = $('#roll-no-push');
  if (difficulty) difficulty.value = rollDifficulty;
  if (noPush) noPush.checked = noPush.disabled = isPushExcludedCheck(currentCheck().name);
  updateRollSettings();
}

function openModal(title, body, footer = '', submit) {
  const modal = $('#modal');
  modalCallback = submit;
  modal.innerHTML = `<form id="modal-form"><div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>${iconBtn('close-modal','閉じる','close')}</div><div class="modal-body">${body}</div><div id="form-error" class="form-error" role="alert"></div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</form>`;
  if (!modal.open) modal.showModal();
  requestAnimationFrame(() => { const first = modal.querySelector('[autofocus]'); if(first) first.focus(); else modal.querySelector('button')?.focus(); });
}
function closeModal() { $('#modal').close(); modalCallback = null; }
function showError(error) { $('#form-error').textContent = error.message || String(error); $('#form-error').classList.add('visible'); $('#form-error').scrollIntoView({ block:'nearest' }); }
function formFooter(label = '保存する') { return `${btn('close-modal','キャンセル')}<button type="submit" class="button primary">${icon('check')}${label}</button>`; }
function openScenarioPicker() {
  const scenarios = scenariosByDate();
  const entries = scenarios.map(scenario => ({ scenario, name: normalizeSearchName(scenario.name) }));
  openModal('シナリオを探す', `
    <div class="search scenario-picker-search">${icon('search')}<input id="scenario-search" class="control" type="search" aria-label="シナリオ名で検索" placeholder="シナリオ名で検索" autocomplete="off" autofocus></div>
    <p class="form-help" id="scenario-search-status" role="status"></p>
    <div class="scenario-picker-results" id="scenario-matches"></div>`);
  const search = $('#scenario-search');
  const results = $('#scenario-matches');
  const status = $('#scenario-search-status');
  const update = () => {
    const query = normalizeSearchName(search.value).trim();
    const matches = entries.filter(item => item.name.includes(query));
    results.innerHTML = matches.map(({ scenario }) => scenarioButton(scenario, true)).join('');
    results.scrollTop = 0;
    status.textContent = matches.length ? `${fmt(matches.length)}件 · セッション日が新しい順` : '一致するシナリオがありません。';
  };
  search.addEventListener('input', update);
  search.addEventListener('keydown', event => {
    if (event.isComposing || event.key !== 'ArrowDown') return;
    const first = $('button', results);
    if (first) { event.preventDefault(); first.focus(); }
  });
  update();
}
function scenarioForm(edit = false) {
  const s = edit ? currentScenario() : { name:'', note:'', date:today() };
  const others = data.scenarios.flatMap(item => item.characters.map(c => ({ scenario:item, character:c })));
  openModal(edit ? 'シナリオを編集' : '新しいシナリオ', `<div class="field"><label for="scenario-name">シナリオ名</label><input class="control" id="scenario-name" name="name" value="${esc(s.name)}" maxlength="80" placeholder="例：星の眠る街" required autofocus></div><div class="field"><label for="scenario-date">セッション日</label><input class="control" id="scenario-date" name="date" type="date" value="${esc(s.date)}"></div><div class="field"><label for="scenario-note">メモ（任意）</label><textarea id="scenario-note" name="note" maxlength="1000" placeholder="卓名、キーパー、セッションのメモなど">${esc(s.note)}</textarea></div>${!edit && others.length ? `<div class="field"><label for="scenario-copy">探索者をコピーして参加（任意）</label><select name="copy" id="scenario-copy"><option value="">新しい探索者を後で登録する</option>${others.map(({scenario,character}) => `<option value="${esc(character.id)}">${esc(character.name)} / ${esc(scenario.name)}</option>`).join('')}</select><p class="form-help">能力値・技能値をコピーします。過去の記録は引き継ぎません。</p></div>` : ''}${edit ? `<div class="remove-section"><div><h3>シナリオを削除</h3><p>このシナリオの探索者と記録も削除されます。</p></div>${btn('delete-scenario','削除','trash','danger small')}</div>` : ''}`, formFooter(edit ? '変更を保存' : 'シナリオを作成'), form => {
    const fields = new FormData(form);
    const name = String(fields.get('name')).trim();
    if (!name) throw new Error('シナリオ名を入力してください。');
    if (edit) Object.assign(s,{name, date:String(fields.get('date')),note:String(fields.get('note')).trim()});
    else {
      const next = {id:id(),name,date:String(fields.get('date')),note:String(fields.get('note')).trim(),characters:[]};
      const copy = others.find(o => o.character.id === fields.get('copy'))?.character;
      if (copy) next.characters.push({...clone(copy),id:id()});
      data.scenarios.push(next);scenarioId = next.id;characterId = next.characters[0]?.id ?? '*';checkId = ''; rollDifficulty = 'regular';
    }
    save();closeModal();render();toast(edit ? 'シナリオを更新しました' : '新しいシナリオを作成しました');
  });
}
function skillRow(skill) {
  return `<div class="skill-edit-row" data-skill-id="${esc(skill.id)}"><input class="control skill-name" aria-label="技能名" value="${esc(skill.name)}" maxlength="80" placeholder="技能名" required><input class="control skill-value" aria-label="${esc(skill.name || '追加した技能')}の技能値" type="number" min="0" max="999" step="1" inputmode="numeric" value="${skill.value}" required>${iconBtn('remove-skill','この技能を削除','close')}</div>`;
}

async function readIacharaForModal(url) {
  const modal = $('#modal');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 15000);
  modal.addEventListener('close', cancel, { once: true });
  try {
    return await fetchIacharaCharacter(url, controller.signal);
  } catch (error) {
    if (controller.signal.aborted || error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('いあきゃらに接続できませんでした。通信環境を確認して再試行してください。');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    modal.removeEventListener('close', cancel);
  }
}

function openIacharaImport() {
  openModal('いあきゃらから取り込む', `<div class="field">
    <label for="iachara-url">いあきゃらの閲覧用URL</label>
    <input class="control" id="iachara-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://iachara.com/view/12345678" required autofocus>
    <p class="form-help">公開設定の6版・7版シートに対応しています。名前、職業、能力値、技能、現在SANと、7版シートに記載された幸運を読み込みます。</p>
  </div><p class="form-help" id="iachara-status" role="status"></p>`,
  `${btn('new-character', '手入力に戻る')}<button type="submit" class="button primary">${icon('download')}読み込む</button>`, async form => {
    const modal = $('#modal');
    const status = $('#iachara-status', form);
    const submit = $('button[type="submit"]', form);
    if (submit.disabled) return;
    $('#form-error').classList.remove('visible');
    submit.disabled = true;
    status.textContent = 'シートを読み込んでいます…';
    try {
      const character = await readIacharaForModal(new FormData(form).get('url'));
      if (modal.open && form.isConnected) characterForm(undefined, character);
    } catch (error) {
      if (modal.open && form.isConnected) showError(error);
    } finally {
      submit.disabled = false;
      status.textContent = '';
    }
  });
}

function defaultSkillRows(edition) {
  const defaults = edition === '6th' ? SIX_SKILL_DEFAULTS : SKILL_DEFAULTS;
  return defaults.map(([name, value]) => ({ id: id(), name, value: value ?? (name === '回避' ? 25 : 50) }));
}
function attributeHelp(edition) {
  return edition === '6th' ? '6版の能力値を入力してください。例：STR 12。能力値ロールの倍率は記録時に選べます。幸運の目標値はPOW×5で計算します。'
    : '7版の百分率で入力してください。例：STR 60。';
}
const pointLabels = { luck: '幸運', sanity: 'SAN' };
function pointValueField(field, value, { hidden = false, required = false } = {}) {
  return `<div class="field"${hidden ? ' hidden' : ''}><label for="character-${field}">${field === 'sanity' ? '現在SAN' : '現在の幸運'}</label>
    <input class="control" id="character-${field}" name="${field}" type="number" inputmode="numeric" min="0" max="99" step="1" value="${value ?? ''}" ${hidden ? 'disabled' : ''} ${required ? 'required autofocus' : ''}>
    </div>`;
}
function readPointValue(value, field) {
  if (value === '') return undefined;
  const points = Number(value);
  if (!validPercentileScore(points)) throw new Error(`${pointLabels[field]}は0〜99の整数で入力してください。`);
  return points;
}
function attributeInputFields(attributes) {
  return ATTRIBUTES.map(([key, label]) => `<div class="field"><label for="attr-${key}">${key}<span>${label}</span></label>
    <input class="control" id="attr-${key}" name="${key}" type="number" inputmode="numeric" min="0" max="999" step="1" value="${attributes[key]}" required></div>`).join('');
}
function readAttributes(fields) {
  const attributes = Object.fromEntries(ATTRIBUTES.map(([key]) => [key, Number(fields.get(key))]));
  if (Object.values(attributes).some(value => !Number.isInteger(value) || value < 0 || value > 999)) {
    throw new Error('能力値は0〜999の整数で入力してください。');
  }
  return attributes;
}
function editCurrentValues(characterId, field) {
  const character = currentScenario().characters.find(c => c.id === characterId);
  if (!character) return;
  const editingPoints = field !== 'attributes';
  const edition = editionOf(character);
  if (field === 'luck' && edition !== '7th') return;
  const label = editingPoints ? pointLabels[field] : '能力値';
  const inputs = editingPoints ? pointValueField(field, character[field], { required: true })
    : `<div class="attribute-inputs">${attributeInputFields(character.attributes)}</div>`;
  const hint = field === 'sanity' ? '減少・回復後の値を入力してください。'
    : field === 'luck' ? '7版の幸運を消費・回復した場合は、変更後の値を入力してください。'
      : edition === '6th' ? '次のロールから変更後の値を使い、幸運もPOW×5で計算します。'
        : '変更した値は次のロールから使われます。';
  openModal(`${label}を編集`, `<p class="info-text roll-dialog-context">${esc(character.name)} · ${editionLabel(edition)}</p>
    ${inputs}<p class="form-help">${hint}</p>`, formFooter(`${label}を保存`), form => {
    const rollValue = $('#roll-value')?.value;
    const rollNote = $('#roll-note')?.value;
    const noPush = $('#roll-no-push')?.checked;
    if (editingPoints) {
      const points = readPointValue(form.elements.namedItem(field).value, field);
      if (points === undefined) throw new Error(`現在の${label}を入力してください。`);
      character[field] = points;
    } else {
      character.attributes = readAttributes(new FormData(form));
    }
    save(); closeModal(); render();
    if (rollValue !== undefined) {
      $('#roll-value').value = rollValue;
      $('#roll-note').value = rollNote;
      if (noPush !== undefined) $('#roll-no-push').checked = noPush;
      updatePreview();
    }
    toast(editingPoints ? `${label}を ${character[field]} に更新しました` : '能力値を更新しました');
  });
}
function characterForm(charId, imported) {
  const existing = currentScenario().characters.find(c => c.id === charId);
  const defaultEdition = scenarioEdition === '6th' ? '6th' : '7th';
  const char = existing ?? (imported
    ? { ...imported, id: id(), skills: imported.skills.map(skill => ({ ...skill, id: id() })) }
    : { id: id(), name: '', occupation: '', edition: defaultEdition,
        attributes: Object.fromEntries(ATTRIBUTES.map(([key]) => [key, defaultEdition === '6th' ? 10 : 50])),
        skills: defaultSkillRows(defaultEdition) });
  const edition = editionOf(char);
  const editionField = existing || imported
    ? `<p class="form-help">クトゥルフ神話TRPG ${editionLabel(edition)}</p>`
    : `<div class="field"><label for="character-edition">ルールの版</label>
        <select id="character-edition" name="edition" data-edition="${edition}">
          <option value="7th" ${edition === '7th' ? 'selected' : ''}>7版（新クトゥルフ神話TRPG）</option>
          <option value="6th" ${edition === '6th' ? 'selected' : ''}>6版（クトゥルフ神話TRPG）</option>
        </select></div>`;
  let importIntro = '';
  if (imported) {
    importIntro = `<div class="notice" style="margin-top:0">いあきゃらから${editionLabel(edition)}の能力値8項目と技能${char.skills.length}件${char.luck === undefined ? '' : 'と幸運'}${char.sanity === undefined ? '' : 'と現在SAN'}を読み込みました。内容を確認して「探索者を登録」を押してください。</div>`;
  } else if (!existing) {
    importIntro = `<div class="inline-actions" style="margin-bottom:18px">${btn('import-iachara', 'いあきゃらから取り込む', 'download', 'secondary')}</div>`;
  }
  openModal(existing ? '探索者を編集' : imported ? '取り込んだ探索者を確認' : '探索者を登録', `${importIntro}${editionField}<div class="input-inline"><div class="field"><label for="character-name">探索者名</label><input class="control" id="character-name" name="name" value="${esc(char.name)}" placeholder="例：月森 透" maxlength="80" required ${imported ? '' : 'autofocus'}></div><div class="field"><label for="character-occupation">職業（任意）</label><input class="control" id="character-occupation" name="occupation" maxlength="100" value="${esc(char.occupation)}" placeholder="例：私立探偵"></div></div><div class="modal-section" style="margin-top:0"><h3>能力値</h3><p id="attribute-help">${attributeHelp(edition)}</p></div><div class="attribute-inputs">${attributeInputFields(char.attributes)}${pointValueField('luck', char.luck, { hidden: edition === '6th' })}${pointValueField('sanity', char.sanity)}</div>${!existing && !imported ? '<p class="form-help">能力値は仮の値です。キャラクターシートに合わせて変更してください。</p>' : ''}<div class="modal-section"><h3>技能値</h3><p>${imported ? '読み込んだ技能はここで編集できます。' : '回避・母国語を含め、キャラクターシートの最終値を入力してください。'}</p></div><div id="skill-editor" class="skill-editor">${char.skills.map(skillRow).join('')}</div><div class="inline-actions" style="margin-top:16px">${btn('add-skill','技能を追加','plus','small')}</div><p class="form-help">独自技能も追加できます。各値は0〜999の整数で入力してください。</p>${existing ? `<div class="notice">技能値を変更しても、過去のロールは記録時の値で残ります。</div><div class="remove-section"><div><h3>探索者を削除</h3><p>このシナリオでの探索者の記録も削除されます。</p></div>${btn('delete-character','削除','trash','danger small',`data-id="${esc(char.id)}"`)}</div>` : ''}`, formFooter(existing ? '変更を保存' : '探索者を登録'), form => {
    const fields = new FormData(form);
    const name = String(fields.get('name')).trim();
    if (!name) throw new Error('探索者名を入力してください。');
    const skills = $$('.skill-edit-row',form).map(row => ({id:row.dataset.skillId,name:$('.skill-name',row).value.trim(),value:Number($('.skill-value',row).value)}));
    if (!skills.length) throw new Error('技能をひとつ以上登録してください。');
    if (skills.some(s => !s.name)) throw new Error('技能名を入力してください。');
    if (new Set(skills.map(s => s.name)).size !== skills.length) throw new Error('同じ名前の技能が重複しています。');
    const attributes = readAttributes(fields);
    if (skills.some(s => !Number.isInteger(s.value) || s.value < 0 || s.value > 999)) throw new Error('技能値は0〜999の整数で入力してください。');
    const updatedEdition = fields.get('edition') ?? edition;
    const value = { id: char.id, name, edition: updatedEdition, occupation: String(fields.get('occupation')).trim(), attributes, skills };
    if (updatedEdition === '7th') value.luck = readPointValue($('#character-luck', form).value, 'luck');
    value.sanity = readPointValue($('#character-sanity', form).value, 'sanity');
    if(existing) Object.assign(existing,value); else currentScenario().characters.push(value);
    characterId=char.id;save();closeModal();render();toast(existing ? '探索者を更新しました' : `${name}を登録しました`);
  });
}
function changeCharacterEdition(select) {
  const form = select.form;
  const previous = select.dataset.edition;
  const edition = select.value;
  const oldDefault = previous === '6th' ? 10 : 50;
  const attributes = ATTRIBUTES.map(([key]) => form.elements.namedItem(key));
  if (attributes.every(input => Number(input.value) === oldDefault && input.value !== '')) {
    for (const input of attributes) input.value = edition === '6th' ? 10 : 50;
  }

  const previousSkills = defaultSkillRows(previous);
  const rows = $$('.skill-edit-row', form);
  const untouched = rows.length === previousSkills.length && rows.every((row, index) => {
    const preset = previousSkills[index];
    return $('.skill-name', row).value === preset.name && $('.skill-value', row).value === String(preset.value);
  });
  if (untouched) $('#skill-editor', form).innerHTML = defaultSkillRows(edition).map(skillRow).join('');
  $('#attribute-help', form).textContent = attributeHelp(edition);
  const luck = $('#character-luck', form);
  luck.disabled = luck.closest('.field').hidden = edition === '6th';
  select.dataset.edition = edition;
}
function editRoll(rollId) {
  const roll = data.rolls.find(r => r.id === rollId);
  if (!roll) return;
  const edition = editionOf(roll);
  const fixedThreshold = usesFixedThreshold(edition, roll.kind);
  const targetLabel = fixedThreshold ? `記録時の${pointLabels[roll.kind]}` : '記録時の能力値・技能値';
  const character = currentScenario().characters.find(c => c.id === roll.characterId);
  openModal(roll.pushOf ? 'プッシュロールを編集' : 'ロールを編集', `
    <p class="info-text roll-dialog-context">${esc(roll.checkName)} · ${esc(character?.name)}</p>
    <div class="input-inline">
      <div class="field"><label for="edit-roll-value">出目</label><input class="control" id="edit-roll-value" name="value" type="number" min="1" max="100" step="1" inputmode="numeric" value="${roll.value}" required autofocus></div>
      <div class="field"><label for="edit-roll-target">${targetLabel}</label><input class="control" id="edit-roll-target" name="target" type="number" min="0" max="${fixedThreshold ? 99 : maxTarget(edition)}" step="1" inputmode="numeric" value="${roll.target}" required></div>
    </div>
    ${fixedThreshold ? '' : edition === '6th' ? sixModeField('edit-six-mode', roll.mode ?? 'cc') : difficultyField('edit-roll-difficulty', difficultyOf(roll))}
    ${roll.pushOf ? pushReasonField(roll.pushReason) : ''}
    <div class="field"><label for="edit-roll-note">${roll.pushOf ? '結果・代償のメモ' : 'メモ'}</label><textarea id="edit-roll-note" name="note" maxlength="500">${esc(roll.note)}</textarea></div>
    ${edition === '7th' && !roll.pushOf && !fixedThreshold ? pushExclusionField('edit-no-push', roll.checkName, roll.noPush) : ''}
  `, formFooter('変更を保存'), form => {
    const fields = new FormData(form);
    const updated = { ...roll, value: Number(fields.get('value')), target: Number(fields.get('target')), note: String(fields.get('note')).trim() };
    if (!fixedThreshold) {
      if (edition === '6th') updated.mode = fields.get('mode');
      else updated.difficulty = fields.get('difficulty');
    }
    if (roll.pushOf) updated.pushReason = String(fields.get('pushReason')).trim();
    else if (edition === '7th' && !fixedThreshold) updated.noPush = fields.has('noPush') || isPushExcludedCheck(roll.checkName);
    classifyRecord(updated);
    if (!canPushRoll(updated) && data.rolls.some(entry => entry.pushOf === roll.id)) {
      throw new Error('この初回ロールにはプッシュが記録されています。成功・ファンブル・対象外に変更するには、先にプッシュの記録を削除してください。');
    }
    Object.assign(roll, updated);
    save(); closeModal(); render(); toast('ロールを更新しました');
  });
}
function pushReasonField(value = '') {
  return `<div class="field"><label for="push-reason">再挑戦の理由（任意）</label>
    <input class="control" id="push-reason" name="pushReason" maxlength="500" value="${esc(value)}"></div>`;
}
function openPushRoll(rollId) {
  const original = data.rolls.find(r => r.id === rollId);
  if (!original || !canPushRoll(original) || data.rolls.some(r => r.pushOf === rollId)) return;
  const scenario = data.scenarios.find(s => s.id === original.scenarioId);
  const character = scenario?.characters.find(c => c.id === original.characterId);
  let source = 'manual';
  openModal('プッシュロールを記録', `
    <div class="push-original">
      <div><strong>${esc(original.checkName)}</strong><div class="cell-sub">${esc(character?.name)} · 技能・能力値 ${original.target}</div>${original.scenarioId !== scenarioId ? `<div class="cell-sub">${esc(scenario?.name)}</div>` : ''}</div>
      <div>初回 ${dieLabel(original.value)}<div class="cell-sub">${DIFFICULTIES[difficultyOf(original)]} · 失敗</div></div>
    </div>
    <p class="form-help roll-dialog-context">キーパーが再挑戦を認めた場合に記録します。難易度が変わった場合はここで選べます。</p>
    ${difficultyField('push-difficulty', difficultyOf(original))}
    <div class="field"><label for="push-value">プッシュの出目</label>
      <div class="check-select"><input class="control" id="push-value" name="value" type="number" inputmode="numeric" min="1" max="100" step="1" required autofocus>
        ${btn('push-dice', '1D100を振る', 'dice', 'secondary')}</div></div>
    <div class="result-preview" id="push-preview" aria-live="polite"></div>
    ${pushReasonField()}
    <div class="field"><label for="push-note">結果・代償のメモ（任意）</label><textarea id="push-note" name="note" maxlength="500"></textarea></div>
  `, formFooter('プッシュを記録'), form => {
    if (!data.rolls.includes(original) || !canPushRoll(original) || data.rolls.some(r => r.pushOf === rollId)) {
      throw new Error('この初回ロールにはプッシュを追加できません。');
    }
    const fields = new FormData(form);
    const push = {
      id: id(), scenarioId: original.scenarioId, characterId: original.characterId, edition: '7th',
      checkName: original.checkName, target: original.target, value: Number(fields.get('value')),
      difficulty: fields.get('difficulty'), pushOf: original.id, pushReason: String(fields.get('pushReason')).trim(),
      note: String(fields.get('note')).trim(), at: new Date().toISOString(), source,
    };
    const result = classifyRecord(push);
    data.rolls.push(push);
    save(); closeModal(); render();
    toast(`${dieLabel(push.value)} · ${result === 'fumble' ? '致命的失敗（プッシュ）' : 'プッシュ成功'}を記録しました`, () => {
      data.rolls = data.rolls.filter(entry => entry.id !== push.id);
      save(); render(); toast('プッシュの記録を取り消しました');
    });
  });
  const form = $('#modal-form');
  const input = $('#push-value', form);
  const difficulty = $('#push-difficulty', form);
  const preview = $('#push-preview', form);
  const update = () => {
    if (!input.value || !input.validity.valid) {
      preview.textContent = `成功に必要な出目は ${difficultyTarget(original.target, difficulty.value)} 以下（01は決定的成功）`;
      return;
    }
    const result = classifyRecord({ value: Number(input.value), target: original.target, difficulty: difficulty.value, pushOf: original.id });
    preview.innerHTML = `${badge(result)}<span class="push-tag ${isFailed(result) ? 'push-failed' : ''}">プッシュ${isFailed(result) ? '失敗' : '成功'}</span>`;
  };
  input.addEventListener('input', () => { source = 'manual'; update(); });
  difficulty.addEventListener('change', update);
  $('[data-action="push-dice"]', form).addEventListener('click', () => {
    input.value = String(randomD100());
    source = 'digital'; update();
  });
  update();
}
function confirmAction(title, body, label, action) {
  openModal(title,body,`${btn('close-modal','キャンセル')}<button type="submit" class="button danger">${esc(label)}</button>`,()=>{closeModal();action();});
}
function backupModal() {
  openModal('データの管理',`<p class="info-text">${demoMode ? '現在はサンプルを表示中です。書き出しもサンプルデータになります。' : '記録はこのブラウザに保存しています。大切なセッションの記録をファイルにも残しましょう。'}</p><div class="notice">${data.scenarios.length}シナリオ · ${data.scenarios.reduce((sum,s)=>sum+s.characters.length,0)}探索者 · ${fmt(data.rolls.length)}ロール</div><div class="backup-actions"><button type="button" class="backup-action" data-action="export-json">${icon('download')}<span><strong>バックアップを書き出す</strong><small>全シナリオ・探索者・記録をJSONで保存</small></span></button><button type="button" class="backup-action" data-action="import-json">${icon('upload')}<span><strong>バックアップを読み込む</strong><small>別端末から移行。読み込み前に内容を確認できます。</small></span></button>${unreadable ? `<button type="button" class="backup-action" data-action="export-unreadable">${icon('download')}<span><strong>読み込めなかった元データを保存</strong><small>復旧用のファイルとして書き出します。</small></span></button>` : ''}<button type="button" class="backup-action" data-action="export-csv">${icon('chart')}<span><strong>表示中の履歴をCSVで書き出す</strong><small>現在のシナリオ・探索者・絞り込み条件に一致する記録</small></span></button><button type="button" class="backup-action" data-action="import-csv">${icon('upload')}<span><strong>ロール履歴CSVを読み込む</strong><small>D100で書き出したロールを追加</small></span></button><button type="button" class="backup-action" data-action="import-excel">${icon('upload')}<span><strong>Excelメモを読み込む</strong><small>CCB・技能・出目が並んだ表を追加</small></span></button><button type="button" class="backup-action" data-action="import-ccfolia">${icon('upload')}<span><strong>ココフォリアのログを読み込む</strong><small>シナリオ・探索者・タブを指定して追加</small></span></button></div><p class="form-help">ファイルはダウンロード先（iPadの「ファイル」など）から確認できます。JSONはこのアプリに再読み込みできます。</p><div class="danger-zone"><h3>データをリセット</h3><p>この出目帳の全シナリオ・探索者・ロールを削除します。</p>${btn('reset-data','すべてのデータを削除','trash','danger small')}</div>`,btn('close-modal','閉じる','','primary'));
}
function download(content, filename, type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function captureScreenshot(panel, summary) {
  await import('./vendor/html2canvas-pro.min.js');
  if (!panel.isConnected) throw new Error('画面が切り替わりました。');
  const { width, height } = panel.getBoundingClientRect();
  const canvas = await globalThis.html2canvas(panel, {
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    scale: Math.min(2, 8192 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height))),
    ignoreElements: element => element.classList.contains('menu-toggle'),
    onclone: summary ? (_, clonedPanel) => { clonedPanel.innerHTML = summary; } : undefined,
  });
  try {
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('PNGを作成できませんでした。');
    return png;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
async function exportScreenshot(button) {
  if (capturing) return;
  const copy = button.dataset.action === 'copy-screenshot';
  if (copy && (!navigator.clipboard?.write || typeof ClipboardItem !== 'function' || ClipboardItem.supports?.('image/png') === false)) {
    toast('このブラウザでは画像をコピーできません。「PNG保存」を使ってください。');
    return;
  }
  const panel = button.closest('main');
  const label = view === 'summary' ? '全体集計' : 'ダッシュボード';
  const edition = view === 'summary' ? activeOverallEdition() : scenarioEdition;
  const summary = screenshotScope === 'summary' ? renderScreenshotSummary(edition) : undefined;
  capturing = true;
  for (const control of $$('.screenshot-actions button, .screenshot-actions select')) control.disabled = true;
  toast('スクリーンショットを作成しています…');
  const png = captureScreenshot(panel, summary);
  try {
    if (copy) {
      // Safari requires the clipboard write to start during the original click.
      const write = navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      await Promise.all([write, png]);
      toast('画像をクリップボードにコピーしました');
    } else {
      download(await png, `D100-${label}-${editionLabel(edition)}${summary ? '-集計のみ' : ''}-${today()}.png`, 'image/png');
      toast('スクリーンショットを書き出しました');
    }
  } catch {
    toast(copy ? '画像をコピーできませんでした。「PNG保存」も使えます。'
      : 'スクリーンショットを保存できませんでした。もう一度お試しください。');
  } finally {
    await png.catch(() => {});
    capturing = false;
    for (const control of $$('.screenshot-actions button, .screenshot-actions select')) control.disabled = false;
  }
}
function exportJSON() { download(JSON.stringify({...data,exportedAt:new Date().toISOString()},null,2),`D100-backup-${today()}.json`,'application/json;charset=utf-8');toast('バックアップを書き出しました'); }
function exportCSV() {
  const scenario = currentScenario();
  const content = exportRollCSV(scenario, filteredRolls(), scopedRolls(data, scenario.id));
  download(content, `D100-rolls-${today()}.csv`, 'text/csv;charset=utf-8');
  toast('表示中の履歴をCSVで書き出しました');
}
async function openCSVImport(file) {
  if (file.size > 50 * 1024 * 1024) throw new Error('ファイルが大きすぎます。50MB以下のCSVを選んでください。');
  const text = decodeRollCSV(await file.arrayBuffer());
  if (demoMode) return;
  const imported = prepareRollCSVImport(text, data, id);
  const revision = renderedRevision;
  const summary = `追加 ${fmt(imported.added)}件 · 重複 ${fmt(imported.duplicates)}件`;
  const destination = imported.newScenarios || imported.newCharacters
    ? `<p class="info-text">新規シナリオ ${imported.newScenarios}件、探索者 ${imported.newCharacters}人を作成します。作成した探索者の能力値・技能値は、CSVにある判定時の値をもとに設定します。</p>` : '';
  openModal('ロール履歴CSVを読み込む', `<p class="info-text">${esc(file.name)}</p><div class="notice">${summary}</div>
    ${imported.added ? destination : '<p class="info-text">すべて読み込み済みです。</p>'}`,
    imported.added ? formFooter('ロールを追加') : btn('close-modal', '閉じる', '', 'primary'),
    () => applyRollImport(imported, revision));
}
function applyRollImport(imported, revision) {
  if (!imported?.added) return;
  if (revision !== renderedRevision) throw new Error('確認中にデータが更新されました。ファイルを選び直してください。');
  const previous = data;
  data = imported.data;
  if (!save()) {
    data = previous;
    throw new Error('端末に保存できませんでした。空き容量を確認して、もう一度お試しください。');
  }
  view = 'history';
  scenarioId = imported.firstScenarioId;
  characterId = imported.characterId ?? '*';
  if (imported.edition) scenarioEdition = imported.edition;
  checkId = '';
  rollDifficulty = 'regular';
  page = 0;
  filters = { query: '', result: '', check: '', attempt: '' };
  saveSelection(); closeModal(); render();
  toast(`ロールを ${fmt(imported.added)}件追加しました`);
}
const iacharaOption = '<option value="iachara" data-iachara>いあきゃらのURLから取り込む…</option>';
const usesIachara = select => select.selectedOptions[0]?.hasAttribute('data-iachara');

function populateImportCharacters(select, targetId, modes, preferred, fromSheet) {
  const option = (c, source = '') => `<option value="${esc(c.id)}">${esc(c.name)} · ${editionLabel(editionOf(c))}${source ? ' · ' + esc(source) : ''}</option>`;
  const local = data.scenarios.find(s => s.id === targetId)?.characters ?? [];
  const others = data.scenarios.filter(s => s.id !== targetId).flatMap(s => s.characters.map(c => option(c, s.name)));
  select.innerHTML = (local.length ? `<optgroup label="このシナリオの探索者">${local.map(c => option(c)).join('')}</optgroup>` : '')
    + modes
    + (others.length ? `<optgroup label="ほかのシナリオの探索者">${others.join('')}</optgroup>` : '');
  const matching = [...select.options].find(item => fromSheet ? item.hasAttribute('data-iachara')
    : item.value === preferred && !item.hasAttribute('data-iachara'));
  if (matching) matching.selected = true;
}

function openExcelImport(previous = {}) {
  let workbook = previous.workbook;
  let file = previous.file;
  let video = previous.video;
  let sheetRevision = 0;
  let loading = false;
  const defaults = previous.selection ?? {};
  openModal('Excelメモを読み込む', `
    <div class="field"><label for="excel-file">Excelファイル</label>
      <input class="control" id="excel-file" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" autofocus>
      <p class="form-help" id="excel-status" role="status"></p>
    </div>
    <div class="field" id="excel-sheet-field" hidden><label for="excel-sheet">ワークシート</label>
      <select id="excel-sheet"></select>
    </div>
    <details class="field excel-paste"><summary>Excelからセルを貼り付け</summary>
      <label for="excel-paste">見出しと出目を含む範囲</label>
      <textarea id="excel-paste" name="paste" rows="3" maxlength="2000000" placeholder="Excelで「技能」「出目」などの見出しを含めてコピー">${esc(previous.paste)}</textarea>
    </details>
    <div class="field"><label for="excel-scenario">シナリオ</label><select id="excel-scenario" name="scenario" aria-describedby="excel-scenario-status">
      ${data.scenarios.map(s => `<option value="${esc(s.id)}"${s.id === (defaults.scenarioId ?? scenarioId) ? ' selected' : ''}>${esc(s.name)}${s.date ? ' · ' + esc(s.date) : ''}</option>`).join('')}
      <option value=""${defaults.scenarioId === '' ? ' selected' : ''}>新しいシナリオ…</option>
    </select><p class="form-help" id="excel-scenario-status" role="status" hidden></p></div>
    <div class="field" id="excel-scenario-field" hidden><label for="excel-scenario-name">新しいシナリオ名</label>
      <input class="control" id="excel-scenario-name" name="scenarioName" maxlength="80" value="${esc(defaults.scenarioName)}">
    </div>
    <div class="field" id="excel-character-field"><label for="excel-character">探索者</label><select id="excel-character" name="character"></select></div>
    <div class="field" id="excel-iachara-field" hidden><label for="excel-url">いあきゃらの閲覧用URL</label>
      <input class="control" id="excel-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="https://iachara.com/view/12345678" value="${esc(previous.url)}" disabled>
      <p class="form-help">公開シートから探索者名・版・能力値・技能値を読み込みます。</p>
    </div>
    <div class="input-inline" id="excel-new-character">
      <div class="field" id="excel-manual-name"><label for="excel-character-name">新しい探索者名</label>
        <input class="control" id="excel-character-name" name="characterName" maxlength="80" value="${esc(defaults.characterName)}">
      </div>
      <div class="field"><label for="excel-edition">版</label><select id="excel-edition" name="edition">
        <option value="6th">6版</option><option value="7th"${defaults.edition === '7th' ? ' selected' : ''}>7版</option>
      </select></div>
    </div>
    <p id="excel-video-help" class="form-help" hidden>表のキャラクター名ごとに振り分けます。6版では目標値だけの行をCCBで判定します。</p>
    <fieldset id="excel-video-characters" class="field import-options" aria-describedby="excel-video-character-help" hidden disabled>
      <legend class="label">取り込むキャラクター</legend>
      <div class="import-option-grid"></div>
      <p id="excel-video-character-help" class="form-help" aria-live="polite"></p>
    </fieldset>
    <div class="field"><label for="excel-date">セッション日</label>
      <input class="control" id="excel-date" name="date" type="date" value="${esc(defaults.date ?? (currentScenario().date || today()))}" required>
      <p class="form-help">出目はこの日に、シートの上から順に記録します。動画の時刻は履歴のメモに残ります。</p>
    </div>
  `, formFooter('内容を確認'), async form => {
    if (submit.disabled) return;
    $('#form-error').classList.remove('visible');
    const fields = new FormData(form);
    const paste = String(fields.get('paste')).trimEnd();
    const worksheet = sheets.value;
    const url = fields.get('url')?.trim();
    const videoList = activeVideo();
    const scenarioName = scenario.value ? data.scenarios.find(s => s.id === scenario.value)?.name : scenarioInput.value.trim();
    const selectedCharacterId = usesIachara(character) ? '' : character.value;
    const selection = {
      scenarioId: scenario.value, scenarioName, characterId: selectedCharacterId, characterName: characterInput.value.trim(),
      videoCharacters: videoList ? fields.getAll('videoCharacter') : undefined,
      edition: fields.get('edition'), date: fields.get('date'), origin: paste.trim() ? '貼り付け' : [file?.name, worksheet],
    };
    loading = input.disabled = true;
    updateFile();
    try {
      let plan;
      if (videoList) plan = prepareVideoExcelImport(data, selection, videoList.entries, id);
      else {
        const rows = paste.trim() ? readPastedExcel(paste) : await workbook.rows(worksheet);
        if (!form.isConnected || !modal.open) return;
        const entries = readMemoRows(rows);
        if (url) status.textContent = 'いあきゃらのシートを読み込んでいます…';
        const sheet = url ? await readIacharaForModal(url) : undefined;
        if (!form.isConnected || !modal.open) return;
        plan = prepareExcelImport(data, selection, entries, id, sheet);
      }
      openExcelReview({ workbook, file, video, sheet: worksheet, paste, selection, url }, plan);
    } catch (error) {
      if (form.isConnected && modal.open) showError(error);
    } finally {
      loading = input.disabled = false;
      if (form.isConnected) updateFile();
    }
  });
  const modal = $('#modal');
  const form = $('#modal-form');
  const input = $('#excel-file', form);
  const sheets = $('#excel-sheet', form);
  const status = $('#excel-status', form);
  const paste = $('#excel-paste', form);
  const scenario = $('#excel-scenario', form);
  const scenarioStatus = $('#excel-scenario-status', form);
  const scenarioInput = $('#excel-scenario-name', form);
  const character = $('#excel-character', form);
  const characterInput = $('#excel-character-name', form);
  const urlInput = $('#excel-url', form);
  const edition = $('#excel-edition', form);
  const date = $('#excel-date', form);
  const submit = $('button[type="submit"]', form);
  const videoField = $('#excel-video-characters', form);
  const videoOptions = $('.import-option-grid', videoField);
  const videoHelp = $('#excel-video-character-help', form);
  const usesWorksheet = () => Boolean(workbook && /\.xlsx$/i.test(file?.name) && !paste.value.trim());
  const activeVideo = () => paste.value.trim() ? undefined : video;
  const renderVideoCharacters = (preferred) => {
    const selected = preferred && new Set(preferred);
    videoOptions.innerHTML = (video?.characters ?? []).map(({ key, name, npc }) =>
      `<label class="import-option"><input type="checkbox" name="videoCharacter" value="${esc(key)}"${(selected ? selected.has(key) : !npc) ? ' checked' : ''}><span>${esc(name)}${npc && !/\bNPC\b/i.test(name.normalize('NFKC')) ? '（NPC）' : ''}</span></label>`).join('');
  };
  const updateFile = preferred => {
    if (preferred !== undefined) {
      sheets.innerHTML = workbook ? workbook.names.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('') : '';
      if (workbook?.names.includes(preferred)) sheets.value = preferred;
    }
    const usesPaste = Boolean(paste.value.trim());
    const fromVideo = activeVideo();
    const needsCharacter = Boolean(fromVideo && !$('input:checked', videoOptions));
    $('#excel-sheet-field', form).hidden = !usesWorksheet();
    submit.disabled = loading || (!workbook && !usesPaste) || scenario.selectedIndex === -1 || needsCharacter;
    if (fromVideo) {
      videoHelp.textContent = !fromVideo.characters.length ? 'キャラクター名のある行がありません。'
        : needsCharacter ? '取り込むキャラクターを1人以上選んでください。' : 'NPCもチェックを付けると取り込めます。';
    }
    status.textContent = loading ? '読み込んでいます…' : usesPaste ? '貼り付けたセルを使います。'
      : workbook ? file.name + (activeVideo() ? ' · 動画のロール一覧' : '') : '.xlsxまたはCSVを選んでください。';
  };
  const updateCharacter = () => {
    const fromVideo = Boolean(activeVideo());
    const manual = !fromVideo && !character.value;
    const fromSheet = !fromVideo && Boolean(usesIachara(character));
    $('#excel-character-field', form).hidden = character.disabled = fromVideo;
    $('#excel-video-help', form).hidden = !fromVideo;
    videoField.hidden = videoField.disabled = !fromVideo;
    $('#excel-new-character', form).hidden = edition.disabled = !manual && !fromVideo;
    $('#excel-manual-name', form).hidden = characterInput.disabled = !manual;
    $('#excel-iachara-field', form).hidden = urlInput.disabled = !fromSheet;
    characterInput.required = manual;
    urlInput.required = fromSheet;
  };
  const updateScenario = (preferred, fromSheet) => {
    const selected = data.scenarios.find(s => s.id === scenario.value);
    const create = !selected && scenario.selectedIndex !== -1;
    $('#excel-scenario-field', form).hidden = scenarioInput.disabled = !create;
    scenarioInput.required = create;
    populateImportCharacters(character, scenario.value, '<option value="">新しい探索者…</option>' + iacharaOption, preferred, fromSheet);
    updateCharacter();
  };
  const updateDestination = () => {
    updateScenario(undefined, usesIachara(character));
    date.value = data.scenarios.find(s => s.id === scenario.value)?.date || today();
    updateFile();
  };
  const applyWorksheetName = () => {
    const title = activeVideo()?.title;
    const name = (title || (usesWorksheet() ? sheets.value : '')).trim().slice(0, 80);
    if (!name) { updateCharacter(); return; }
    const matches = data.scenarios.filter(s => s.name.trim() === name);
    const chosen = matches.length === 1 ? matches[0] : matches.find(s => s.id === scenario.value);
    if (matches.length > 1 && !chosen) {
      scenario.selectedIndex = -1;
      scenarioStatus.textContent = '同名のシナリオが複数あります。取り込み先を選んでください。';
    } else {
      scenario.value = chosen?.id ?? '';
      const source = title ? '表のタイトル' : 'ワークシート名';
      scenarioStatus.textContent = chosen ? `${source}と同名のシナリオを選びました。` : `${source}を新しいシナリオ名に入れました。`;
    }
    scenarioInput.value = name;
    scenarioStatus.hidden = false;
    updateDestination();
  };
  scenario.addEventListener('change', () => {
    scenarioStatus.hidden = true;
    updateDestination();
  });
  scenarioInput.addEventListener('input', () => { scenarioStatus.hidden = true; });
  const inspectSheet = async () => {
    const revision = ++sheetRevision;
    const source = workbook;
    const isCurrent = () => form.isConnected && modal.open && source === workbook && revision === sheetRevision;
    video = undefined;
    loading = true;
    updateFile();
    try {
      const detected = readVideoRollList(await source.rows(sheets.value));
      if (!isCurrent()) return;
      video = detected;
      renderVideoCharacters();
      applyWorksheetName();
    } catch (error) {
      if (isCurrent()) showError(error);
    } finally {
      if (isCurrent()) { loading = false; updateCharacter(); updateFile(); }
    }
  };
  sheets.addEventListener('change', inspectSheet);
  character.addEventListener('change', updateCharacter);
  videoField.addEventListener('change', () => updateFile());
  paste.addEventListener('input', () => { updateCharacter(); updateFile(); });
  if (paste.value) paste.closest('details').open = true;
  input.addEventListener('change', async () => {
    const selected = input.files?.[0];
    if (!selected) return;
    file = selected;
    workbook = undefined;
    video = undefined;
    loading = true;
    scenarioStatus.hidden = true;
    updateFile('');
    $('#form-error').classList.remove('visible');
    try {
      const opened = await readExcelMemo(selected);
      if (!form.isConnected || selected !== file || !modal.open) return;
      workbook = opened;
      paste.value = '';
      paste.closest('details').open = false;
      updateFile('');
      await inspectSheet();
    } catch (error) {
      if (form.isConnected && selected === file && modal.open) showError(error);
    } finally {
      if (form.isConnected && selected === file && modal.open && !workbook) {
        loading = false;
        updateFile('');
        updateCharacter();
      }
    }
  });
  renderVideoCharacters(defaults.videoCharacters);
  updateScenario(defaults.characterId ?? (characterId === '*' ? undefined : characterId), Boolean(previous.url));
  updateFile(previous.sheet ?? '');
}
function openExcelReview(previous, imported) {
  const { file, paste, sheet, selection, url } = previous;
  const revision = renderedRevision;
  const skipped = imported.skipped.slice(0, 8).join('、');
  openModal('Excelメモの取り込みを確認', `
    <p class="info-text">${esc(selection.scenarioName)}${imported.characterName ? ' · ' + esc(imported.characterName) : ''} · ${editionLabel(imported.edition)}<br>
      ${esc(selection.date)} · ${paste.trim() ? '貼り付けたセル' : esc([file.name, sheet !== file.name && sheet].filter(Boolean).join(' / '))}</p>
    <div class="notice">追加 ${fmt(imported.added)}件 · 重複 ${fmt(imported.duplicates)}件 · 除外 ${fmt(imported.skipped.length)}件${imported.unselected ? ` · 未選択のキャラクター ${fmt(imported.unselected)}行` : ''}</div>
    ${imported.groups?.length ? `<p class="form-help">${imported.groups.map(group => `${esc(group.name)} ${fmt(group.added)}件${group.created ? '（新規）' : ''}`).join(' · ')}</p>` : ''}
    ${skipped ? `<p class="form-help">${imported.groups ? '通常の1D100判定として集計できない行' : '出目・技能名・目標値を確認できなかった行'} ${esc(skipped)}${imported.skipped.length > 8 ? ' ほか' : ''}</p>` : ''}
    ${imported.added && imported.newCharacter ? `<p class="form-help">${selection.characterId ? '登録済みの探索者を取り込み先のシナリオにコピーします。' : url ? 'いあきゃらのシートから探索者を登録します。'
      : '探索者を登録します。能力値・技能値はメモから分かる範囲で設定します。'}</p>` : ''}
    ${imported.preview.length ? `<div class="rule-list">${imported.preview.map(roll =>
      `<div class="rule-row">${badge(classifyRecord(roll), editionOf(roll))}<p>${roll.characterName ? esc(roll.characterName) + ' · ' : ''}${esc(roll.checkName)} · 出目 ${dieLabel(roll.value)} / 目標値 ${roll.target}</p></div>`).join('')}</div>` : ''}
  `, `<button type="button" id="excel-back" class="button">条件を変更</button>
    <button type="submit" class="button primary"${imported.added ? '' : ' disabled'}>${icon('check')}ロールを追加</button>`,
    () => applyRollImport(imported, revision));
  $('#excel-back').addEventListener('click', () => openExcelImport(previous));
}
function openCCfoliaImport(previous = {}) {
  const selected = previous.selection?.scenarioId ?? scenarioId;
  let log = previous.log;
  let files = previous.files ?? [];
  let loading = false;
  let speakers = new Map();
  openModal('ココフォリアのログを読み込む', `
    <details class="field ccfolia-room"${previous.roomUrl ? ' open' : ''}>
      <summary>ルームURLから開く</summary>
      <label for="ccfolia-room-url">ココフォリアのルームURL</label>
      <div class="check-select">
        <input class="control" id="ccfolia-room-url" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="https://ccfolia.com/rooms/…" aria-describedby="ccfolia-room-help" value="${esc(previous.roomUrl)}">
        <a class="button secondary" id="ccfolia-room-link" target="_blank" rel="noopener noreferrer" aria-disabled="true">ルームを開く</a>
      </div>
      <p class="form-help" id="ccfolia-room-help">開いたルームのチャットメニューで「ログ出力」または「全ログ出力」を選び、保存したファイルをここで読み込みます。</p>
    </details>
    <div class="field" id="ccfolia-file-field"><label for="ccfolia-file">ログファイル</label>
      <input class="control" id="ccfolia-file" type="file" accept=".html,.htm,.json,.zip,text/html,application/json,application/zip" multiple autofocus>
      <p class="form-help" id="ccfolia-file-status" role="status">出力したHTML・JSON・ZIPを選ぶか、ここにドロップしてください。複数ファイルを選べます。</p>
    </div>
    <div class="field"><label for="ccfolia-scenario">シナリオ名</label><select id="ccfolia-scenario" name="scenario">
      ${data.scenarios.map(s => `<option value="${esc(s.id)}"${s.id === selected ? ' selected' : ''}>${esc(s.name)}${s.date ? ' · ' + esc(s.date) : ''}</option>`).join('')}
      <option value=""${selected === '' ? ' selected' : ''}>新しいシナリオ…</option>
    </select></div>
    <div class="field" id="ccfolia-new-scenario" hidden><label for="ccfolia-scenario-name">新しいシナリオ名</label>
      <input class="control" id="ccfolia-scenario-name" name="scenarioName" maxlength="80" value="${esc(previous.selection?.scenarioName)}">
    </div>
    <div class="field"><label for="ccfolia-character">探索者</label><select id="ccfolia-character" name="character"></select></div>
    <div class="field" id="ccfolia-url-field" hidden><label for="ccfolia-url">対象のキャラクターシートURL</label>
      <input class="control" id="ccfolia-url" name="url" type="url" placeholder="https://iachara.com/view/…" value="${esc(previous.url)}" autocomplete="url" disabled>
      <p class="form-help">いあきゃらの閲覧用URLを入力してください。6版・7版を自動で判別します。</p>
    </div>
    <fieldset class="field ccfolia-tabs">
      <legend class="label">取り込むタブ</legend>
      <label class="ccfolia-tab-option" id="ccfolia-select-all-field" hidden>
        <input id="ccfolia-select-all" type="checkbox">すべてのタブを選択
      </label>
      <div id="ccfolia-tab-options" class="ccfolia-tab-options"></div>
      <p class="form-help" id="ccfolia-time-status" role="status"></p>
    </fieldset>
    <div class="field" id="ccfolia-date-field" hidden><label for="ccfolia-date">日時がないロールのセッション日</label>
      <input class="control" id="ccfolia-date" name="date" type="date" value="${esc(previous.selection?.date || currentScenario().date || today())}" disabled>
      <p class="form-help">発言日時が入っているロールには、ログの日時を使います。</p>
    </div>
    <p class="form-help" id="ccfolia-sheet-status" role="status"></p>
  `, formFooter('内容を確認'), async form => {
    if (submit.disabled || !log) return;
    $('#form-error').classList.remove('visible');
    const fields = new FormData(form);
    const scenarioName = fields.get('scenario') ? data.scenarios.find(s => s.id === fields.get('scenario'))?.name
      : String(fields.get('scenarioName')).trim();
    const selection = {
      scenarioId: fields.get('scenario'), scenarioName, tabs: fields.getAll('tab'),
      characterId: usesIachara(character) ? '' : character.value,
      date: fields.get('date') ?? '', fileTitle: log.fileTitle,
    };
    if (!scenarioName || !speakers.size) {
      showError(new Error(!scenarioName ? 'シナリオ名を入力してください。' : '選んだタブに取り込める1D100のロールがありません。'));
      return;
    }
    const selectedSpeakers = speakers;
    const saved = { log, files, selection, url: fields.get('url'), roomUrl: parseCCfoliaRoomUrl(roomUrl.value) };
    if (selection.characterId) {
      const registered = data.scenarios.flatMap(s => s.characters).find(c => c.id === selection.characterId);
      if (!registered) {
        showError(new Error('取り込み先の探索者を選び直してください。'));
        return;
      }
      openCCfoliaReview(saved, registered, selectedSpeakers);
      return;
    }
    loading = true;
    input.disabled = submit.disabled = true;
    sheetStatus.textContent = 'シートを読み込んでいます…';
    try {
      const sheet = await readIacharaForModal(saved.url);
      if (modal.open && form.isConnected) openCCfoliaReview(saved, sheet, selectedSpeakers);
    } catch (error) {
      if (modal.open && form.isConnected) showError(error);
    } finally {
      loading = false;
      input.disabled = false;
      sheetStatus.textContent = '';
      if (form.isConnected) updateTabSelection();
    }
  });
  const modal = $('#modal');
  const form = $('#modal-form');
  const input = $('#ccfolia-file', form);
  const fileField = $('#ccfolia-file-field', form);
  const roomUrl = $('#ccfolia-room-url', form);
  const roomLink = $('#ccfolia-room-link', form);
  const scenario = $('#ccfolia-scenario', form);
  const name = $('#ccfolia-scenario-name', form);
  const character = $('#ccfolia-character', form);
  const url = $('#ccfolia-url', form);
  const tabOptions = $('#ccfolia-tab-options', form);
  const selectAll = $('#ccfolia-select-all', form);
  const date = $('#ccfolia-date', form);
  const timeStatus = $('#ccfolia-time-status', form);
  const fileStatus = $('#ccfolia-file-status', form);
  const sheetStatus = $('#ccfolia-sheet-status', form);
  const submit = $('button[type="submit"]', form);
  const updateScenario = () => {
    const create = !scenario.value;
    $('#ccfolia-new-scenario', form).hidden = name.disabled = !create;
    name.required = create;
    if (create && !name.value && log) name.value = log.fileTitle.slice(0, 80);
  };
  const updateCharacter = () => {
    const fromSheet = Boolean(usesIachara(character));
    $('#ccfolia-url-field', form).hidden = url.disabled = !fromSheet;
    url.required = fromSheet;
  };
  const updateCharacters = (preferred, fromSheet) => {
    populateImportCharacters(character, scenario.value, iacharaOption, preferred, fromSheet);
    updateCharacter();
  };
  const updateTabSelection = () => {
    const controls = $$('input[name="tab"]', tabOptions);
    const selected = controls.filter(input => input.checked).map(input => input.value);
    selectAll.checked = controls.length > 0 && selected.length === controls.length;
    selectAll.indeterminate = selected.length > 0 && selected.length < controls.length;
    speakers = log ? groupSelectedCCfoliaRolls(log.tabs, selected) : new Map();
    const needsDate = [...speakers.values()].some(entries => entries.some(roll => !roll.at));
    $('#ccfolia-date-field', form).hidden = date.disabled = !needsDate;
    date.required = needsDate;
    timeStatus.textContent = speakers.size && !needsDate ? 'ログの発言日時を使います。' : '';
    submit.disabled = loading || !selected.length;
  };
  const updateTabs = (preferred = []) => {
    const names = log ? [...log.tabs.keys()] : [];
    const chosen = preferred.length ? preferred : [log?.tabs.has('メイン') ? 'メイン' : names[0]];
    $('#ccfolia-select-all-field', form).hidden = names.length < 2;
    tabOptions.innerHTML = names.length ? names.map(tab =>
      `<label class="ccfolia-tab-option"><input name="tab" type="checkbox" value="${esc(tab)}"${chosen.includes(tab) ? ' checked' : ''}>${esc(tab)}</label>`).join('')
      : '<p class="form-help">ログを選ぶとタブが表示されます。</p>';
    updateTabSelection();
    updateScenario();
  };
  tabOptions.addEventListener('change', updateTabSelection);
  selectAll.addEventListener('change', () => {
    for (const input of $$('input[name="tab"]', tabOptions)) input.checked = selectAll.checked;
    updateTabSelection();
  });
  scenario.addEventListener('change', () => {
    updateScenario();
    updateCharacters(undefined, usesIachara(character));
  });
  character.addEventListener('change', updateCharacter);
  const updateRoomLink = () => {
    const url = parseCCfoliaRoomUrl(roomUrl.value);
    if (url) roomLink.href = url;
    else roomLink.removeAttribute('href');
    roomLink.setAttribute('aria-disabled', String(!url));
  };
  roomUrl.addEventListener('input', updateRoomLink);
  updateRoomLink();
  const fileLabel = () => files.length === 1 ? files[0].name : `${fmt(files.length)}ファイル`;
  const loadFiles = async selectedFiles => {
    if (!selectedFiles?.length || loading) return;
    const batch = Array.from(selectedFiles);
    files = batch;
    log = undefined;
    updateTabs();
    $('#form-error').classList.remove('visible');
    fileStatus.textContent = 'ログを読み込んでいます…';
    try {
      const read = await readCCfoliaFiles(batch);
      if (!modal.open || !form.isConnected || files !== batch) return;
      log = read;
      fileStatus.textContent = `${fileLabel()} · ${fmt(log.tabs.size)}タブ`;
      updateTabs();
    } catch (error) {
      if (!modal.open || !form.isConnected || files !== batch) return;
      fileStatus.textContent = fileLabel();
      showError(error);
    }
  };
  input.addEventListener('change', () => loadFiles(input.files));
  fileField.addEventListener('dragover', event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  });
  fileField.addEventListener('drop', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (loading) return;
    input.files = event.dataTransfer.files;
    loadFiles(input.files);
  });
  if (log) fileStatus.textContent = `${fileLabel()} · ${fmt(log.tabs.size)}タブ`;
  updateCharacters(previous.selection?.characterId ?? (characterId === '*' ? undefined : characterId), Boolean(previous.url));
  updateTabs(previous.selection?.tabs);
}
function openCCfoliaReview(saved, selectedCharacter, speakers) {
  const { selection } = saved;
  const names = [...speakers.keys()];
  let imported;
  let revision;
  openModal('ココフォリアの取り込みを確認', `
    <p class="info-text">${esc(selection.scenarioName)} · ${esc(selection.tabs.join('、'))}<br>${esc(selectedCharacter.name)} · ${editionLabel(editionOf(selectedCharacter))}</p>
    <div class="field"><label for="ccfolia-speaker">ログの発言者名</label>
      <select id="ccfolia-speaker" name="speaker" required autofocus><option value="">発言者を選択</option>
        ${names.map(name => `<option value="${esc(name)}">${esc(name)} · ${fmt(speakers.get(name).length)}件</option>`).join('')}
      </select><p class="form-help">この探索者として記録したい発言者を選んでください。</p>
    </div>
    <div id="ccfolia-preview" aria-live="polite"></div>
  `, `<button type="button" id="ccfolia-back" class="button">条件を変更</button>
    <button type="submit" class="button primary">${icon('check')}ロールを追加</button>`,
    () => applyRollImport(imported, revision));
  const form = $('#modal-form');
  const speaker = $('#ccfolia-speaker', form);
  const preview = $('#ccfolia-preview', form);
  const submit = $('button[type="submit"]', form);
  const update = () => {
    $('#form-error').classList.remove('visible');
    imported = undefined;
    submit.disabled = true;
    preview.replaceChildren();
    if (!speakers.has(speaker.value)) return;
    try {
      const sheet = selection.characterId ? undefined : selectedCharacter;
      imported = prepareCCfoliaImport(data, { ...selection, speaker: speaker.value }, sheet, speakers.get(speaker.value), id);
      revision = renderedRevision;
      submit.disabled = !imported.added;
      preview.innerHTML = `
        <div class="notice">追加 ${fmt(imported.added)}件 · 重複 ${fmt(imported.duplicates)}件${imported.skipped ? ` · 判定に必要な情報がないため除外 ${fmt(imported.skipped)}件` : ''}</div>
        ${imported.added && imported.newCharacter ? `<p class="form-help">${selection.characterId ? '登録済みの探索者を取り込み先のシナリオにコピーします。' : 'キャラクターシートから探索者を登録します。'}</p>` : ''}
        ${imported.sheetValues ? `<p class="form-help">${fmt(imported.sheetValues)}件は探索者の現在値で判定します。</p>` : ''}
        ${imported.added > imported.missingTime ? `<p class="form-help">${fmt(imported.added - imported.missingTime)}件はログの発言日時で記録します。</p>` : ''}
        ${imported.missingTime ? `<p class="form-help">日時のない${fmt(imported.missingTime)}件は ${esc(selection.date)} にログの順番で記録します。</p>` : ''}
        ${imported.preview.length ? `<div class="rule-list">${imported.preview.map(roll =>
          `<div class="rule-row">${badge(classifyRecord(roll), editionOf(roll))}<p>${esc(roll.checkName)} · 出目 ${dieLabel(roll.value)} / 目標値 ${roll.target}<br>
            <small class="muted">${selection.tabs.length > 1 ? esc(roll.tab) + ' · ' : ''}${roll.hasLoggedTime ? esc(new Date(roll.at).toLocaleString('ja-JP', { hour12: false })) : esc(selection.date)}</small></p></div>`).join('')}</div>` : ''}`;
    } catch (error) {
      showError(error);
    }
  };
  $('#ccfolia-back', form).addEventListener('click', () => openCCfoliaImport(saved));
  speaker.value = matchCCfoliaSpeaker(names, selectedCharacter.name);
  speaker.addEventListener('change', update);
  update();
}
function copyCharacterModal() {
  const others=data.scenarios.filter(s=>s.id!==scenarioId).flatMap(s=>s.characters.map(c=>({s,c})));
  if(!others.length){toast('コピーできる探索者がほかのシナリオにいません');return;}
  openModal('探索者をコピー',`<p class="form-help" style="margin:0 0 18px">能力値と技能値をこのシナリオにコピーします。記録はシナリオごとに管理されます。</p><div class="copy-list">${others.map(({s,c})=>`<button type="button" class="copy-choice" data-action="do-copy-character" data-id="${esc(c.id)}">${avatar(c.name)}<span>${esc(c.name)}<small>${esc(s.name)}</small></span></button>`).join('')}</div>`,btn('close-modal','閉じる'));
}
function randomD100() {
  const values = new Uint32Array(1);
  do { crypto.getRandomValues(values); } while (values[0] >= 4294967200);
  return values[0] % 100 + 1;
}
function rollDice() {
  const input = $('#roll-value');
  if (!input) return;
  input.value = String(randomD100());
  rollSource = 'digital';
  updatePreview();
  input.focus();
}
function recordRoll(form) {
  if (Date.now() - lastSubmit < 400) return;
  const char = currentCharacter();
  const check = currentCheck();
  if (!char || !check) return;
  const edition = editionOf(char);
  const target = targetFor(check, edition);
  const value = Number($('#roll-value', form).value);
  const checkName = edition === '6th' && check.kind === '能力値' ? `${check.name}×${attributeMultiplier}` : check.name;
  const roll = { id: id(), scenarioId, characterId: char.id, edition, checkName, target, value, note: $('#roll-note', form).value.trim(), source: rollSource, at: new Date().toISOString() };
  if (Object.hasOwn(pointLabels, check.kind)) roll.kind = check.kind;
  if (!usesFixedThreshold(edition, check.kind)) {
    if (edition === '6th') roll.mode = sixMode;
    else {
      roll.difficulty = rollDifficulty;
      if ($('#roll-no-push', form).checked) roll.noPush = true;
    }
  }
  const key = classifyRecord(roll);
  lastSubmit = Date.now();
  data.rolls.push(roll);
  save(); rollSource = 'manual'; render(); $('#roll-value')?.focus();
  toast(`${dieLabel(value)} · ${resultForEdition(key, edition).label} を記録しました`, () => {
    data.rolls = data.rolls.filter(r => r.id !== roll.id && r.pushOf !== roll.id);
    save(); render(); toast('記録を取り消しました');
  }, canPushRoll(roll) ? roll.id : undefined);
}
function deleteRoll(rollId) {
  const removed = data.rolls.flatMap((roll, index) =>
    roll.id === rollId || roll.pushOf === rollId ? [{ roll, index }] : []);
  if (!removed.length) return;

  const remove = () => {
    const ids = new Set(removed.map(({ roll }) => roll.id));
    data.rolls = data.rolls.filter(roll => !ids.has(roll.id));
    save(); render();
    toast(removed.length > 1 ? '初回とプッシュの記録を削除しました' : 'ロールを削除しました', () => {
      for (const { roll, index } of removed) data.rolls.splice(index, 0, roll);
      save(); render(); toast('ロールを復元しました');
    });
  };
  if (removed.length > 1) {
    confirmAction('初回ロールとプッシュを削除', '<p class="info-text">この初回ロールに紐づくプッシュの記録も削除します。</p>', '両方を削除', remove);
  } else {
    remove();
  }
}
function demoData() {
  const first={id:id(),name:'月森 透',occupation:'私立探偵',luck:65,sanity:60,attributes:{STR:55,CON:60,POW:65,DEX:70,APP:50,SIZ:60,INT:75,EDU:70},skills:SKILL_DEFAULTS.map(([name,value])=>({id:id(),name,value:({'目星':75,'聞き耳':65,'図書館':60,'心理学':50,'説得':55,'回避':35,'母国語':70})[name]??value??25}))};
  const second={...clone(first),id:id(),name:'雨宮 灯',occupation:'民俗学者'};
  const s={id:id(),name:'星の眠る街',date:today(),note:'夜の図書館、失われた手記。',characters:[first,second]};
  const values=[42,23,87,12,65,1,59,34,77,49,100,9,28,61,18,73,5,54,37,88,16,46,68,31];
  return {version:1,scenarios:[s],rolls:values.map((value,i)=>({id:id(),scenarioId:s.id,characterId:i%4===0?second.id:first.id,value,target:[75,65,60][i%3],checkName:['目星','聞き耳','図書館'][i%3],note:i===5?'古い日記の隠し場所を発見':'',at:new Date(Date.now()-(values.length-i)*1000*60*4).toISOString(),source:'manual'}))};
}

document.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');if(!target)return;
  const action=target.dataset.action;const targetId=target.dataset.id;
  switch(action){
    case 'view': view=target.dataset.view;page=0;render();break;
    case 'view-history':view='history';page=0;render();break;
    case 'browse-scenarios':openScenarioPicker();break;
    case 'scenario':if(target.closest('#modal'))closeModal();changeScenario(targetId);break;
    case 'scenario-edition': {
      if (scenarioEdition === target.dataset.edition) break;
      scenarioEdition = target.dataset.edition;
      characterId = '*';
      resetScopeFilters();
      saveSelection();
      render();
      $('[data-action="scenario-edition"][aria-pressed="true"]')?.focus({ preventScroll: true });
      break;
    }
    case 'character':characterId=targetId;resetScopeFilters();saveSelection();render();break;
    case 'record-character':characterId=targetId;checkId = ''; rollDifficulty = 'regular';view='dashboard';saveSelection();render();$('#roll-value')?.focus();break;
    case 'new-scenario':scenarioForm();break;
    case 'edit-scenario':scenarioForm(true);break;
    case 'new-character':characterForm();break;
    case 'import-iachara':openIacharaImport();break;
    case 'edit-character':characterForm(targetId??characterId);break;
    case 'edit-luck':editCurrentValues(targetId,'luck');break;
    case 'edit-sanity':editCurrentValues(targetId,'sanity');break;
    case 'edit-attributes':editCurrentValues(targetId,'attributes');break;
    case 'close-modal':closeModal();break;
    case 'backup':backupModal();break;
    case 'chart-mode':{chartMode=target.dataset.mode;const previous=$('.chart-panel');previous.outerHTML=renderChart(scopedSummary());break;}
    case 'overall-edition': {
      overallEdition = target.dataset.edition;
      render();
      $('[data-action="overall-edition"][aria-pressed="true"]')?.focus({ preventScroll: true });
      break;
    }
    case 'roll-dice':rollDice();break;
    case 'push-roll':openPushRoll(targetId);break;
    case 'edit-roll':editRoll(targetId);break;
    case 'delete-roll':deleteRoll(targetId);break;
    case 'undo':{const undo=undoAction;undoAction=null;undo?.();break;}
    case 'add-skill':{const container=$('#skill-editor');container.insertAdjacentHTML('beforeend',skillRow({id:id(),name:'',value:0}));container.lastElementChild.querySelector('input').focus();break;}
    case 'remove-skill':if($$('.skill-edit-row').length<=1)showError(new Error('技能をひとつ以上残してください。'));else target.closest('.skill-edit-row').remove();break;
    case 'export-json':exportJSON();break;
    case 'export-csv':exportCSV();break;
    case 'export-unreadable':download(unreadable,'D100-recovery-'+today()+'.json','application/json');toast('元データを書き出しました');break;
    case 'import-json':if(demoMode){toast('サンプル表示を終了してから読み込んでください');break;}$('#backup-file').value='';$('#backup-file').click();break;
    case 'import-csv':if(demoMode){toast('サンプル表示を終了してから読み込んでください');break;}$('#csv-file').value='';$('#csv-file').click();break;
    case 'import-excel':if(demoMode){toast('サンプル表示を終了してから読み込んでください');break;}openExcelImport();break;
    case 'import-ccfolia':if(demoMode){toast('サンプル表示を終了してから読み込んでください');break;}openCCfoliaImport();break;
    case 'copy-character':copyCharacterModal();break;
    case 'save-screenshot':
    case 'copy-screenshot':exportScreenshot(target);break;
    case 'do-copy-character':{const c=data.scenarios.flatMap(s=>s.characters).find(c=>c.id===targetId);if(c){const copy={...clone(c),id:id()};currentScenario().characters.push(copy);characterId=copy.id;save();closeModal();render();toast(`${copy.name}をコピーしました`);}break;}
    case 'delete-scenario':{const s=currentScenario();const count=scopedRolls(data,s.id).length;confirmAction('シナリオを削除',`<p class="info-text">「${esc(s.name)}」と、${s.characters.length}人の探索者、${count}件の記録を削除します。</p><div class="notice">削除後は元に戻せません。必要なら先にバックアップを書き出してください。</div>`,'このシナリオを削除',()=>{data.scenarios=data.scenarios.filter(item=>item.id!==s.id);data.rolls=data.rolls.filter(r=>r.scenarioId!==s.id);if(!data.scenarios.length)data.scenarios=initialData().scenarios;scenarioId=data.scenarios[0].id;characterId='*';save();render();toast('シナリオを削除しました');});break;}
    case 'delete-character':{const s=currentScenario();const c=s.characters.find(c=>c.id===targetId);if(!c)break;confirmAction('探索者を削除',`<p class="info-text">「${esc(c.name)}」と、このシナリオでの${scopedRolls(data,s.id,c.id).length}件の記録を削除します。ほかのシナリオの探索者には影響しません。</p><div class="notice">削除後は元に戻せません。</div>`,'探索者と記録を削除',()=>{s.characters=s.characters.filter(c=>c.id!==targetId);data.rolls=data.rolls.filter(r=>r.characterId!==targetId);characterId=s.characters[0]?.id??'*';save();render();toast('探索者を削除しました');});break;}
    case 'reset-data':confirmAction('すべてのデータを削除',`<p class="info-text">${data.scenarios.length}シナリオ、${data.scenarios.reduce((sum,s)=>sum+s.characters.length,0)}探索者、${data.rolls.length}件のロールをすべて削除します。</p><div class="notice">元に戻せません。先にバックアップを書き出すことをおすすめします。</div>`,'すべて削除する',()=>{data=initialData();scenarioId=data.scenarios[0].id;characterId='*';checkId = ''; rollDifficulty = 'regular';view='dashboard';filters={query:'',result:'',check:''};save();render();toast(demoMode?'サンプル内のデータをリセットしました':'すべてのデータを削除しました');});break;
    case 'menu':$('.sidebar').classList.add('open');$('.mobile-overlay').classList.add('open');break;
    case 'close-menu':$('.sidebar').classList.remove('open');$('.mobile-overlay').classList.remove('open');break;
    case 'prev-page':page=Math.max(0,page-1);render();break;
    case 'next-page':page++;render();break;
    case 'demo':if(!demoMode){realData=data;realSelection={scenarioId,characterId,scenarioEdition};data=demoData();scenarioId=data.scenarios[0].id;characterId='*';resetScopeFilters();demoMode=true;view='dashboard';render();}break;
    case 'exit-demo':data=realData;({scenarioId,characterId,scenarioEdition}=realSelection);demoMode=false;resetScopeFilters();view='dashboard';chartMode='actual';render();break;
  }
});
document.addEventListener('submit',event=>{
  if(event.target.id==='roll-form'){event.preventDefault();try{recordRoll(event.target);}catch(error){toast(error.message);}}
  if(event.target.id==='modal-form'){event.preventDefault();try{modalCallback?.(event.target);}catch(error){showError(error);}}
});
document.addEventListener('change',event=>{
  const el=event.target;
  if (el.id === 'screenshot-scope') screenshotScope = el.value;
  if (el.id === 'character-edition') changeCharacterEdition(el);
  if(el.id==='quick-character'&&el.value){characterId=el.value;checkId = ''; rollDifficulty = 'regular';saveSelection();render();}
  if (['six-mode', 'attribute-multiplier', 'roll-difficulty'].includes(el.id)) {
    if (el.id === 'roll-difficulty') rollDifficulty = el.value;
    if (el.id === 'six-mode') sixMode = el.value;
    if (el.id === 'attribute-multiplier') attributeMultiplier = Number(el.value);
    updateRollSettings();
  }
  if(el.id==='attempt-filter'){filters.attempt=el.value;page=0;render();}
  if(el.id==='result-filter'){filters.result=el.value;page=0;render();}
  if(el.id==='check-filter'){filters.check=el.value;page=0;render();}
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.id==='roll-value'){rollSource='manual';updatePreview();}
  if(el.id==='history-search'){filters.query=el.value;page=0;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(view!=='history')return;const start=el.selectionStart;render();const input=$('#history-search');if(!input)return;input.focus();try{input.setSelectionRange(start,start);}catch{}},200);}
});
function openBackupReview(file, backup) {
  let revision = renderedRevision;
  let merge;
  let mergeError;
  try { merge = mergeBackup(data, backup); } catch (error) { mergeError = error.message; }
  const canMerge = merge && merge.data !== data;
  const counts = ({ scenarios, characters, rolls }) => `${fmt(scenarios)}シナリオ · ${fmt(characters)}探索者 · ${fmt(rolls)}ロール`;
  const backupCounts = counts({
    scenarios: backup.scenarios.length,
    characters: backup.scenarios.reduce((sum, scenario) => sum + scenario.characters.length, 0),
    rolls: backup.rolls.length,
  });
  const method = canMerge ? `
    <fieldset class="field import-options">
      <legend class="label">読み込み方法</legend>
      <label class="import-option"><input type="radio" name="restore-mode" value="merge" checked> 現在のデータに結合する</label>
      <label class="import-option"><input type="radio" name="restore-mode" value="replace"> バックアップの内容で置き換える</label>
    </fieldset>
    <p class="info-text">結合では ${counts(merge.added)} を追加します。同じIDのデータは現在の内容を優先します。</p>
    ` : `
    <p class="info-text">${esc(mergeError ?? 'このバックアップには新しく追加できるデータがありません。')}</p>
    <p class="info-text">復元する場合は、現在の出目帳をバックアップの内容で置き換えます。</p>`;
  openModal('バックアップを読み込む',`
    <p class="info-text">「${esc(file.name)}」の内容を確認してください。</p>
    <div class="notice">バックアップ ${backupCounts}<br>現在 ${fmt(data.scenarios.length)}シナリオ · ${fmt(data.rolls.length)}ロール</div>
    ${method}
    <div class="inline-actions" style="margin-top:18px">${btn('export-json', '現在のデータを先に保存', 'download', 'small')}</div>
    `, formFooter(canMerge ? '選んだ方法で読み込む' : 'この内容で置き換える'), form => {
    if (demoMode || revision !== renderedRevision) throw new Error('確認中にデータが更新されました。もう一度ファイルを選び直してください。');
    const combine = canMerge && new FormData(form).get('restore-mode') === 'merge';
    const previous = data;
    data = combine ? merge.data : backup;
    if (!save()) {
      data = previous;
      revision = renderedRevision;
      throw new Error('端末に保存できませんでした。空き容量を確認して、もう一度お試しください。');
    }
    if (!combine) {
      scenarioId = data.scenarios[0].id;
      characterId = currentScenario().characters[0]?.id ?? '*';
      view = 'dashboard';
      resetScopeFilters();
      saveSelection();
    }
    closeModal();
    render();
    toast(combine ? 'バックアップを現在のデータに結合しました' : 'バックアップを読み込みました');
  });
}
$('#backup-file').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 50 * 1024 * 1024) throw new Error('ファイルが大きすぎます。50MB以下のJSONを選んでください。');
    const raw = await file.text();
    if (demoMode || input.files?.[0] !== file) return;
    openBackupReview(file, validateBackup(JSON.parse(raw.replace(/^\uFEFF/, ''))));
  } catch (error) {
    if (demoMode || input.files?.[0] !== file) return;
    openModal('読み込めませんでした', `<p class="info-text">${esc(error instanceof SyntaxError ? 'JSONファイルを読み取れませんでした。D100のバックアップファイルを選んでください。' : error.message)}</p>`,
      btn('close-modal', '閉じる', '', 'primary'));
  }
});
$('#csv-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await openCSVImport(file);
  } catch (error) {
    openModal('CSVを読み込めませんでした', `<p class="info-text">${esc(error.message)}</p>`, btn('close-modal', '閉じる', '', 'primary'));
  }
});
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')){const rect=$('#modal').getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeModal();}});
$('#modal').addEventListener('close',()=>{modalCallback=null;});
window.addEventListener('storage',event=>{
  if(event.key!==KEY||demoMode||!event.newValue)return;
  try{data=validateBackup(JSON.parse(event.newValue));renderedRevision++;closeModal();render();toast('別のタブで更新された記録を反映しました');}catch{}
});
render();
if(!storageError)save();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
