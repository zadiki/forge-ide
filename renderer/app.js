'use strict';
/* Forge — renderer. Monaco for editors, xterm.js + node-pty for terminals. */
const F = window.forge;
const BOARD_PATH = 'forge:board';
/* Commands Forge types into terminals must suit the shell: bash on Linux, PowerShell (or cmd) on Windows */
const SH = { kind: F.platform === 'win32' ? 'powershell' : 'bash' };
function shQuote(str) {
  str = String(str);
  if (SH.kind === 'powershell') return "'" + str.replace(/'/g, "''").replace(/\r?\n/g, ' ') + "'";
  if (SH.kind === 'cmd') return '"' + str.replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  // bash: $'...' keeps line breaks
  return "$'" + str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n') + "'";
}
// Run b only if a succeeds
const shAnd = (a, b) => (SH.kind === 'powershell' ? `${a}; if ($?) { ${b} }` : `${a} && ${b}`);
window.forgeShell = { quote: shQuote, and: shAnd, get kind() { return SH.kind; } };
const isBoard = (p) => p === BOARD_PATH;
const $ = (s, r = document) => r.querySelector(s);

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}

const ICON = {
  close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  split: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>',
  zoom: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  chev: '<svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
};

const BADGES = {
  ts: ['TS', '#62D2C4'], tsx: ['TSX', '#62D2C4'], js: ['JS', '#F2B33D'], jsx: ['JSX', '#F2B33D'], mjs: ['JS', '#F2B33D'], cjs: ['JS', '#F2B33D'],
  json: ['{ }', '#F2B33D'], md: ['MD', '#7FB8FF'], py: ['PY', '#7FB8FF'], yml: ['YML', '#F2B33D'], yaml: ['YML', '#F2B33D'],
  html: ['<>', '#F28F6B'], css: ['#', '#C9A7FF'], scss: ['#', '#F57EB6'], sh: ['$', '#A3D9A5'], bash: ['$', '#A3D9A5'],
  go: ['GO', '#62D2C4'], rs: ['RS', '#F28F6B'], java: ['JV', '#F28F6B'], c: ['C', '#7FB8FF'], h: ['H', '#7FB8FF'], cpp: ['C++', '#7FB8FF'],
  php: ['PHP', '#C9A7FF'], rb: ['RB', '#F28F6B'], sql: ['SQL', '#F2B33D'], toml: ['TML', '#A9B1BE'], xml: ['<>', '#F28F6B'],
  txt: ['TXT', '#A9B1BE'], lock: ['LCK', '#8A93A3'], env: ['ENV', '#F2B33D'], dockerfile: ['DKR', '#7FB8FF']
};
function badgeFor(p) {
  if (isBoard(p)) return ['▦', 'var(--accent)'];
  const base = F.path.basename(p).toLowerCase();
  if (base === 'dockerfile') return BADGES.dockerfile;
  if (base.startsWith('.env')) return BADGES.env;
  const ext = F.path.extname(base).slice(1);
  return BADGES[ext] || ['·', '#8A93A3'];
}
const badgeEl = (p) => { const [t, c] = badgeFor(p); return h('span', { class: 'badge', style: `color:${c}` }, t); };

const PALETTE = ['#62D2C4', '#7FB8FF', '#F2B33D', '#C9A7FF', '#F28F6B', '#A3D9A5', '#F57EB6', '#A9B1BE'];

const S = {
  folder: null, home: '', layout: 2, termFocus: false,
  groups: [], activeGroup: 0,
  docs: new Map(),
  terms: [], activeTerm: null, termSeq: 0,
  git: null, files: [], filesAt: 0, untitled: 1,
  expanded: new Set(), dirCache: new Map(),
  allowClose: false,
  themes: [], badThemes: [], themeId: 'forge-dark', monacoTheme: 'vs-dark', xtermTheme: null,
  claudeReg: {}, restoreClaude: true, sessionsAll: {},
  picker: null,
  projects: []
};
const allTerms = () => S.projects.flatMap(p => p.terms);
const projectOf = (t) => S.projects.find(p => p.terms.includes(t));
const currentProject = () => S.projects.find(p => p.folder === S.folder);
// The open project whose folder contains `dir` (deepest match)
const projectFor = (dir) => S.projects.filter(p => dir === p.folder || (dir || '').startsWith(p.folder + F.path.sep)).sort((a, b) => b.folder.length - a.folder.length)[0];

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
const tilde = (p) => (p && S.home && p.startsWith(S.home) ? '~' + p.slice(S.home.length) : p);
const rel = (p) => (S.folder && p.startsWith(S.folder + F.path.sep) ? F.path.relative(S.folder, p) : tilde(p));

let saveTimer;
function serializeTerms(list = S.terms) {
  return list.map(t => ({
    id: t.id, cwd: t.cwd, name: t.custom ? t.name : null, color: t.color,
    claude: t.claude && (t.claude.sessionId || t.claude.active) ? { sessionId: t.claude.sessionId || null, active: !!t.claude.active, title: t.claude.title || '' } : null
  }));
}
const plainGroups = (groups) => (groups || []).map(g => ({ tabs: (g.tabs || []).filter(x => !x.startsWith('untitled:')), active: g.active && !g.active.startsWith('untitled:') ? g.active : null }));
// What gets saved for one project: its editor layout and tabs, and its terminals
function sessionFor(p) {
  const prev = S.sessionsAll[p.folder] || {};
  let o;
  if (p.folder === S.folder) o = { groups: plainGroups(S.groups), activeGroup: S.activeGroup, activeTerm: S.activeTerm ? S.activeTerm.id : null, termFocus: S.termFocus };
  else if (p.snapshot) o = { groups: plainGroups(p.snapshot.groups), activeGroup: p.snapshot.activeGroup, activeTerm: p.snapshot.activeTerm, termFocus: p.snapshot.termFocus };
  else o = { groups: prev.groups, activeGroup: prev.activeGroup, activeTerm: prev.activeTerm, termFocus: prev.termFocus };
  return Object.assign({ folder: p.folder }, o, { terms: p.restored ? serializeTerms(p.terms) : (prev.terms || []), savedAt: Date.now() });
}
function statePatch() {
  const css = getComputedStyle(document.documentElement);
  for (const p of S.projects) S.sessionsAll[p.folder] = sessionFor(p);
  const session = S.sessionsAll[S.folder];
  // keep the 20 most recent folders
  const keys = Object.keys(S.sessionsAll).sort((a, b) => (S.sessionsAll[b].savedAt || 0) - (S.sessionsAll[a].savedAt || 0));
  for (const k of keys.slice(20)) if (!S.projects.some(p => p.folder === k)) delete S.sessionsAll[k];
  // keep the 300 most recently touched Claude sessions
  const regKeys = Object.keys(S.claudeReg).sort((a, b) => (S.claudeReg[b].updated || 0) - (S.claudeReg[a].updated || 0));
  for (const k of regKeys.slice(300)) delete S.claudeReg[k];
  return {
    folder: S.folder,
    openProjects: S.projects.map(p => p.folder),
    layout: S.layout,
    termFocus: S.termFocus,
    theme: S.themeId,
    restoreClaude: S.restoreClaude,
    claudeSessions: S.claudeReg,
    panelH: parseInt(css.getPropertyValue('--panel-h')) || 300,
    sidebarW: parseInt(css.getPropertyValue('--sidebar-w')) || 268,
    sidebarHidden: $('#sidebar').classList.contains('collapsed'),
    session,
    sessions: S.sessionsAll
  };
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (S.booted) F.setState(statePatch()); }, 400);
}
// Terminal output worth keeping across restarts (Claude terminals are skipped: Claude reprints the conversation on resume)
function collectBuffers() {
  const out = {};
  for (const t of allTerms()) {
    if (!t.ser || (t.claude && t.claude.active)) { out[t.id] = ''; continue; }
    try { out[t.id] = t.ser.serialize({ scrollback: 3000 }); } catch {}
  }
  return out;
}
function flushNow() {
  if (!S.booted) return;
  clearTimeout(saveTimer);
  try { F.flushSync(statePatch(), collectBuffers()); } catch (e) { console.error(e); }
}
F.onFlush(flushNow);
F.onOpenFolder((dir) => { if (dir && dir !== S.folder) openFolder(dir); });
setInterval(() => { if (S.booted && allTerms().length) F.term.saveBuffers(collectBuffers()); }, 20000);

/* ---------------- Themes ---------------- */
const TH = window.ForgeThemes;
const sysDark = window.matchMedia('(prefers-color-scheme: dark)');
S.themes = TH.BUILTIN_THEMES.map(t => TH.completeTheme(t, TH.BUILTIN_THEMES));
const themeById = (id) => S.themes.find(t => t.id === id);
function resolveTheme(id) {
  if (id === 'system') return themeById(sysDark.matches ? 'forge-dark' : 'forge-light');
  return themeById(id) || themeById('forge-dark');
}
async function loadThemes() {
  let user = [];
  try { user = await F.themes.loadUser(); } catch {}
  S.badThemes = user.filter(u => u.invalid);
  S.themes = [
    ...TH.BUILTIN_THEMES.map(t => TH.completeTheme(t, TH.BUILTIN_THEMES)),
    ...user.filter(u => !u.invalid).map(u => TH.completeTheme(u, TH.BUILTIN_THEMES))
  ];
}
function swatchEl(t) {
  return h('span', { class: 'swatch', 'aria-hidden': 'true' },
    ...[t.ui.bg1, t.ui.accent, t.syntax.kw, t.syntax.str].map(c => h('span', { style: `background:${c}` })));
}
function applyTheme(id, { preview = false } = {}) {
  const t = resolveTheme(id);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(t.ui)) root.style.setProperty(TH.cssVarName(k), v);
  root.style.colorScheme = t.type === 'light' ? 'light' : 'dark';
  root.classList.toggle('theme-light', t.type === 'light');
  if (window.monaco && monaco.editor) {
    const name = 'forge-' + t.id.replace(/[^A-Za-z0-9-]/g, '-');
    try { monaco.editor.defineTheme(name, TH.monacoThemeOf(t)); monaco.editor.setTheme(name); S.monacoTheme = name; }
    catch (e) { toast(`Theme "${t.name}" has an invalid editor colour: ${e.message}`); }
  }
  S.xtermTheme = TH.xtermThemeOf(t);
  S.terms.forEach(x => { try { x.xterm.options.theme = S.xtermTheme; } catch {} });
  $('#st-theme').replaceChildren(swatchEl(t), id === 'system' ? `System (${t.name})` : t.name);
  if (!preview) { S.themeId = id; persist(); }
}
sysDark.addEventListener('change', () => { if (S.themeId === 'system') applyTheme('system'); });

async function pickTheme() {
  await loadThemes();
  const orig = S.themeId;
  const all = [TH.THEME_SYSTEM, ...S.themes];
  const items = all.map(t => ({
    label: t.name + (t.id === orig ? '  (current)' : ''),
    detail: t.id === 'system' ? 'matches your desktop' : t.custom ? `custom · ${t.file}` : (t.type === 'hc' ? 'high contrast' : t.type),
    swatch: t.id === 'system' ? resolveTheme('system') : t,
    group: t.id === 'system' ? null : t.custom ? 'Custom themes' : 'Built-in themes',
    preview: () => applyTheme(t.id, { preview: true }),
    run: () => applyTheme(t.id)
  }));
  items.push({ label: 'Open custom themes folder…', detail: 'add your own .json theme', group: 'More',
    preview: () => applyTheme(orig, { preview: true }),
    run: async () => { applyTheme(orig, { preview: true }); const d = await F.themes.openFolder(); toast(`Themes folder: ${tilde(d)} — add a .json file, then pick it here.`, 5000); } });
  openPicker({
    placeholder: 'Select a color theme  ·  ↑↓ to preview, Enter to apply',
    items, selectIndex: Math.max(0, all.findIndex(t => t.id === orig)),
    onCancel: () => applyTheme(orig, { preview: true })
  });
  if (S.badThemes.length) toast(`Couldn't read ${S.badThemes.map(b => b.name).join(', ')}`, 5000);
}

/* ---------------- Monaco ---------------- */
const EDITOR_OPTS = {
  fontFamily: "'JetBrains Mono', 'Ubuntu Mono', monospace",
  fontSize: 13, lineHeight: 20,
  automaticLayout: true,
  minimap: { enabled: true, renderCharacters: false, scale: 1, maxColumn: 80 },
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  cursorBlinking: 'smooth',
  cursorSmoothCaretAnimation: 'on',
  renderLineHighlight: 'all',
  bracketPairColorization: { enabled: true },
  padding: { top: 6 },
  fixedOverflowWidgets: true,
  model: null
};

function langName(model) {
  const id = model.getLanguageId();
  const l = monaco.languages.getLanguages().find(x => x.id === id);
  return (l && l.aliases && l.aliases[0]) || id;
}

/* ---------------- Documents ---------------- */
async function getDoc(path) {
  if (isBoard(path)) { if (!S.docs.has(path)) S.docs.set(path, { path, board: true }); return S.docs.get(path); }
  if (S.docs.has(path)) return S.docs.get(path);
  let r;
  try { r = await F.readFile(path); } catch (e) { toast(`Can't open ${F.path.basename(path)}: ${e.message.replace(/^.*Error: /, '')}`); return null; }
  if (r.binary) { toast(`${F.path.basename(path)} looks like a binary file, so it wasn't opened.`); return null; }
  if (S.docs.has(path)) return S.docs.get(path);
  const model = monaco.editor.createModel(r.text, undefined, monaco.Uri.file(path));
  const doc = { path, model, saved: model.getAlternativeVersionId(), untitled: false };
  model.onDidChangeContent(() => { refreshDirty(); });
  S.docs.set(path, doc);
  return doc;
}
function newUntitled() {
  const path = `untitled:Untitled-${S.untitled++}`;
  const model = monaco.editor.createModel('', 'plaintext', monaco.Uri.parse(path));
  const doc = { path, model, saved: model.getAlternativeVersionId(), untitled: true };
  model.onDidChangeContent(() => refreshDirty());
  S.docs.set(path, doc);
  const g = activeGroup();
  addTab(g, path);
  showTab(g, path, true);
}
const isDirty = (doc) => doc && doc.model && (doc.untitled ? doc.model.getValueLength() > 0 && doc.model.getAlternativeVersionId() !== doc.saved : doc.model.getAlternativeVersionId() !== doc.saved);
const displayName = (p) => (isBoard(p) ? 'Sprint Board' : p.startsWith('untitled:') ? p.slice(9) : F.path.basename(p));

let dirtyRaf;
function refreshDirty() {
  cancelAnimationFrame(dirtyRaf);
  dirtyRaf = requestAnimationFrame(() => { S.groups.forEach(renderTabs); renderOpenEditors(); });
}

/* ---------------- Editor groups ---------------- */
const activeGroup = () => S.groups[S.activeGroup] || S.groups[0];
const groupIndex = (g) => S.groups.indexOf(g);

function makeGroup() {
  const g = { tabs: [], active: null, views: new Map() };
  g.tabsEl = h('div', { class: 'tabs', role: 'tablist' });
  g.crumbs = h('div', { class: 'crumbs' }, '');
  g.host = h('div', { class: 'editor-host' });
  g.empty = h('div', { class: 'empty' },
    h('div', { class: 'big' }, 'No file open in this group'),
    h('div', { class: 'keys' },
      h('kbd', null, 'Ctrl P'), h('span', { style: 'text-align:left' }, 'Open a file'),
      h('kbd', null, 'Ctrl Shift P'), h('span', { style: 'text-align:left' }, 'Run a command'),
      h('kbd', null, 'Ctrl N'), h('span', { style: 'text-align:left' }, 'New file')),
    h('div', { style: 'font-size:12px' }, 'or drag a file from the explorer or a tab from another group here'));
  const splitBtn = h('button', { type: 'button', class: 'icon', 'aria-label': 'Open in next group', title: 'Split editor right (Ctrl+\\)', html: ICON.split, onclick: (e) => { e.stopPropagation(); splitRight(g); } });
  const closeBtn = h('button', { type: 'button', class: 'icon', 'aria-label': 'Close all editors in group', title: 'Close all in group', html: ICON.close, onclick: (e) => { e.stopPropagation(); closeAll(g); } });
  g.el = h('section', { class: 'group' },
    h('div', { class: 'group-head' }, g.tabsEl, h('div', { class: 'group-actions' }, splitBtn, closeBtn)),
    g.crumbs, g.host);
  g.host.append(g.empty);
  g.editor = monaco.editor.create(g.host, Object.assign({}, EDITOR_OPTS, { theme: S.monacoTheme }));
  g.editor.onDidFocusEditorWidget(() => setActiveGroup(groupIndex(g), false));
  g.editor.onDidChangeCursorPosition(() => { if (g === activeGroup()) updateStatus(); });
  g.el.addEventListener('mousedown', () => setActiveGroup(groupIndex(g), false));
  // Drag and drop: tabs between groups, files from explorer
  g.el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('forge/tab') || e.dataTransfer.types.includes('forge/file')) { e.preventDefault(); g.el.classList.add('drop'); } });
  g.el.addEventListener('dragleave', () => g.el.classList.remove('drop'));
  g.el.addEventListener('drop', async (e) => {
    e.preventDefault(); g.el.classList.remove('drop');
    const tab = e.dataTransfer.getData('forge/tab');
    const file = e.dataTransfer.getData('forge/file');
    if (tab) {
      const { from, path } = JSON.parse(tab);
      const src = S.groups[from];
      if (src && src !== g) { addTab(g, path); showTab(g, path, true); closeTab(src, path, true); }
    } else if (file) { await openFile(file, groupIndex(g)); }
  });
  return g;
}

function setActiveGroup(i, focus = true) {
  if (i < 0 || i >= S.groups.length) return;
  const changed = S.activeGroup !== i;
  S.activeGroup = i;
  S.groups.forEach((g, j) => g.el.classList.toggle('active', j === i && S.groups.length > 1));
  if (focus) S.groups[i].editor.focus();
  if (changed) { S.groups.forEach(renderTabs); renderOpenEditors(); renderTreeHighlight(); }
  updateStatus();
}

function setLayout(n) {
  n = [1, 2, 4].includes(n) ? n : 2;
  const before = S.groups.length;
  while (S.groups.length < n) S.groups.push(makeGroup());
  while (S.groups.length > n) {
    const g = S.groups.pop();
    const target = S.groups[n - 1];
    g.tabs.forEach(p => addTab(target, p));
    if (g.active && !target.active) showTab(target, g.active);
    g.editor.dispose();
    g.el.remove();
  }
  S.layout = n;
  const box = $('#editors');
  box.className = 'l' + n;
  S.groups.forEach(g => box.append(g.el));
  // Fill newly created groups with files that aren't visible anywhere yet
  for (let i = before; i < n; i++) {
    const visible = new Set(S.groups.map(x => x.active));
    const cand = S.groups.flatMap(x => x.tabs).find(p => !visible.has(p));
    if (cand) { addTab(S.groups[i], cand); showTab(S.groups[i], cand); }
  }
  if (S.activeGroup >= n) S.activeGroup = n - 1;
  document.querySelectorAll('[data-layout]').forEach(b => { const on = +b.dataset.layout === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  S.groups.forEach(renderTabs);
  setActiveGroup(S.activeGroup, false);
  renderOpenEditors();
  persist();
}

function addTab(g, path) {
  if (g.tabs.includes(path)) return;
  const i = g.active ? g.tabs.indexOf(g.active) + 1 : g.tabs.length;
  g.tabs.splice(i, 0, path);
}

function showTab(g, path, focus = false) {
  const doc = S.docs.get(path);
  if (!doc) return;
  if (g.active && g.active !== path && !isBoard(g.active)) g.views.set(g.active, g.editor.saveViewState());
  g.active = path;
  g.empty.classList.add('hidden');
  if (doc.board) {
    // The board lives in one group at a time: take it out of any other group first
    for (const x of S.groups) if (x !== g && x.tabs.includes(path)) closeTab(x, path, true);
    g.editor.setModel(null);
    g.el.classList.add('board-on');
    g.crumbs.textContent = 'Sprint board  ›  .forge/board.json';
    ForgeBoard.mount(g);
  } else {
    if (ForgeBoard.mountedIn === g) ForgeBoard.unmount(g);
    g.el.classList.remove('board-on');
    g.editor.setModel(doc.model);
    const vs = g.views.get(path);
    if (vs) g.editor.restoreViewState(vs);
    g.crumbs.textContent = doc.untitled ? displayName(path) : rel(path).split(F.path.sep).join('  ›  ');
  }
  renderTabs(g);
  if (focus) { setActiveGroup(groupIndex(g)); }
  renderOpenEditors();
  renderTreeHighlight();
  updateStatus();
  persist();
}

async function openFile(path, gi = S.activeGroup, focus = true) {
  const doc = await getDoc(path);
  if (!doc) return;
  const g = S.groups[gi] || activeGroup();
  addTab(g, path);
  showTab(g, path, focus);
}

function shownElsewhere(g, path) { return S.groups.some(x => x !== g && x.tabs.includes(path)); }

function closeTab(g, path, force = false) {
  const doc = S.docs.get(path);
  if (!force && doc && isDirty(doc) && !shownElsewhere(g, path)) {
    if (!confirm(`${displayName(path)} has unsaved changes. Close it anyway and lose them?`)) return false;
  }
  const i = g.tabs.indexOf(path);
  if (i < 0) return true;
  g.tabs.splice(i, 1);
  g.views.delete(path);
  if (g.active === path) {
    const next = g.tabs[Math.min(i, g.tabs.length - 1)];
    g.active = null;
    if (isBoard(path)) { ForgeBoard.unmount(g); g.el.classList.remove('board-on'); }
    if (next) showTab(g, next);
    else { g.editor.setModel(null); g.empty.classList.remove('hidden'); g.crumbs.textContent = ''; }
  }
  if (doc && !S.groups.some(x => x.tabs.includes(path))) { if (doc.model) doc.model.dispose(); S.docs.delete(path); }
  renderTabs(g); renderOpenEditors(); updateStatus(); persist();
  return true;
}
function closeAll(g) { for (const p of [...g.tabs]) if (!closeTab(g, p)) break; }
function closeActive() { const g = activeGroup(); if (g.active) closeTab(g, g.active); }

function splitRight(g = activeGroup()) {
  if (!g.active) return;
  let gi = groupIndex(g);
  if (S.groups.length === 1) setLayout(2);
  const target = S.groups[(gi + 1) % S.groups.length];
  addTab(target, g.active);
  showTab(target, g.active, true);
}

function renderTabs(g) {
  g.tabsEl.replaceChildren(...g.tabs.map((p, idx) => {
    const doc = S.docs.get(p);
    const sel = p === g.active;
    const dirty = isDirty(doc);
    const closeBtn = h('span', { class: 'close', role: 'button', 'aria-label': `Close ${displayName(p)}`, title: 'Close (Ctrl+W)', html: ICON.close,
      onclick: (e) => { e.stopPropagation(); closeTab(g, p); } });
    const b = h('button', {
      type: 'button', role: 'tab', class: `tab${sel ? ' sel' : ''}${dirty ? ' dirty' : ''}`, 'aria-selected': sel, draggable: 'true',
      title: doc && !doc.untitled && !doc.board ? tilde(p) : displayName(p),
      onclick: () => showTab(g, p, true),
      onauxclick: (e) => { if (e.button === 1) closeTab(g, p); }
    }, badgeEl(p), displayName(p), closeBtn);
    b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('forge/tab', JSON.stringify({ from: groupIndex(g), path: p })); e.dataTransfer.effectAllowed = 'move'; });
    return b;
  }));
  if (!g.active) { g.empty.classList.remove('hidden'); }
  const selEl = g.tabsEl.querySelector('.sel');
  if (selEl) selEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderOpenEditors() {
  $('#group-count-side').textContent = `${S.groups.length} GROUP${S.groups.length === 1 ? '' : 'S'}`;
  const rows = [];
  S.groups.forEach((g, i) => {
    if (!g.active) {
      rows.push(h('button', { type: 'button', class: `row${i === S.activeGroup ? ' on' : ''}`, onclick: () => setActiveGroup(i) },
        h('span', { class: 'badge' }, ''), h('span', { class: 'name', style: 'color:var(--muted)' }, 'Empty'), h('span', { class: 'meta' }, `Group ${i + 1}`)));
      return;
    }
    const dirty = isDirty(S.docs.get(g.active));
    rows.push(h('button', { type: 'button', class: `row${i === S.activeGroup ? ' on' : ''}`, title: tilde(g.active), onclick: () => setActiveGroup(i) },
      badgeEl(g.active), h('span', { class: 'name' }, displayName(g.active)),
      dirty ? h('span', { class: 'dot', style: 'background:var(--warn);width:7px;height:7px' }) : null,
      h('span', { class: 'meta' }, `Group ${i + 1}`)));
  });
  $('#open-editors').replaceChildren(...rows);
}

/* ---------------- Save ---------------- */
async function save(as = false) {
  const g = activeGroup();
  const doc = g && g.active && S.docs.get(g.active);
  if (!doc) return;
  let target = doc.path;
  if (doc.untitled || as) {
    const def = doc.untitled ? F.path.join(S.folder || S.home, displayName(doc.path)) : doc.path;
    target = await F.saveAsDialog(def);
    if (!target) return;
  }
  const text = doc.model.getValue();
  try { await F.writeFile(target, text); } catch (e) { toast(`Save failed: ${e.message}`); return; }
  if (target === doc.path) {
    doc.saved = doc.model.getAlternativeVersionId();
  } else {
    // Re-home to a real file model and swap it into every group showing the old one
    const old = doc.path;
    let nd = S.docs.get(target);
    if (!nd) {
      const model = monaco.editor.createModel(text, undefined, monaco.Uri.file(target));
      nd = { path: target, model, saved: model.getAlternativeVersionId(), untitled: false };
      model.onDidChangeContent(() => refreshDirty());
      S.docs.set(target, nd);
    } else { nd.model.setValue(text); nd.saved = nd.model.getAlternativeVersionId(); }
    for (const x of S.groups) {
      const i = x.tabs.indexOf(old);
      if (i >= 0) { x.tabs[i] = target; if (x.active === old) { x.active = null; showTab(x, target); } }
    }
    if (doc.untitled) { doc.model.dispose(); S.docs.delete(old); }
    S.dirCache.clear(); renderTree(); S.filesAt = 0;
  }
  refreshDirty(); refreshGit();
  toast(`Saved ${rel(target)}`, 1600);
}

/* ---------------- Explorer ---------------- */
async function readDirCached(dir) {
  if (!S.dirCache.has(dir)) {
    try { S.dirCache.set(dir, await F.readDir(dir)); } catch { S.dirCache.set(dir, []); }
  }
  return S.dirCache.get(dir);
}
let treeToken = 0;
async function renderTree() {
  if (!S.folder) return;
  const token = ++treeToken;
  $('#folder-name').textContent = F.path.basename(S.folder).toUpperCase() || S.folder;
  $('#folder-name').title = S.folder;
  const frag = document.createDocumentFragment();
  async function walk(dir, depth) {
    const items = await readDirCached(dir);
    for (const it of items) {
      if (token !== treeToken) return;
      const pad = `padding-left:${14 + depth * 14}px`;
      if (it.dir) {
        const open = S.expanded.has(it.path);
        const row = h('button', { type: 'button', class: 'row', style: pad, 'aria-expanded': open, title: tilde(it.path),
          onclick: () => { open ? S.expanded.delete(it.path) : S.expanded.add(it.path); renderTree(); } });
        row.innerHTML = ICON.chev;
        if (open) row.firstChild.classList.add('open');
        row.append(h('span', { class: 'name' }, it.name));
        frag.append(row);
        if (open) await walk(it.path, depth + 1);
      } else {
        const g = S.git && S.git.files[it.path];
        const row = h('button', { type: 'button', class: 'row', style: `padding-left:${14 + depth * 14 + 6}px`, 'data-path': it.path, draggable: 'true', title: tilde(it.path),
          onclick: () => openFile(it.path) },
          badgeEl(it.path), h('span', { class: `name${g ? ' git-' + g : ''}` }, it.name), g ? h('span', { class: `meta git-${g}` }, g) : null);
        row.addEventListener('dragstart', (e) => e.dataTransfer.setData('forge/file', it.path));
        frag.append(row);
      }
    }
  }
  await walk(S.folder, 0);
  if (token !== treeToken) return;
  $('#tree').replaceChildren(frag);
  renderTreeHighlight();
}
function renderTreeHighlight() {
  const g = activeGroup();
  const p = g && g.active;
  document.querySelectorAll('#tree .row[data-path]').forEach(r => r.classList.toggle('on', r.dataset.path === p));
}

async function openFolder(folder) {
  if (!folder) folder = await F.openFolderDialog();
  if (!folder) return;
  await switchProject(folder);
}

async function refreshGit() {
  if (!S.folder) return;
  const folder = S.folder;
  const info = await F.gitInfo(folder);
  const proj = S.projects.find(p => p.folder === folder);
  if (proj) proj.git = info;
  renderProjects();
  if (folder !== S.folder) return;
  S.git = info;
  ForgeBoard.onBranch(S.git && S.git.branch);
  const b = $('#st-branch');
  if (S.git && S.git.branch) { b.classList.remove('hidden'); b.lastElementChild.textContent = S.git.branch + (S.git.dirty ? '*' : ''); }
  else b.classList.add('hidden');
  const n = S.git ? Object.keys(S.git.files).length : 0;
  $('#st-changes').textContent = S.git ? `${n} change${n === 1 ? '' : 's'}` : '';
  renderTree();
}

/* ---------------- Terminals ---------------- */
const termByPty = new Map();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const shortTitle = (s, n = 28) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');
function ago(ms) {
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ms).toLocaleDateString();
}

function termLabel(t) {
  if (t.custom) return t.name;
  if (t.claude && t.claude.active) return t.claude.title ? 'Claude · ' + shortTitle(t.claude.title, 22) : 'Claude';
  if (t.proc && t.proc !== t.shell) return t.proc;
  const base = t.shell || 'shell';
  const same = S.terms.filter(x => !x.custom && !(x.claude && x.claude.active) && (x.shell || 'shell') === base && !(x.proc && x.proc !== x.shell));
  return same.length > 1 ? `${base} ${same.indexOf(t) + 1}` : base;
}

/* opts: { id, cwd, name, color, buffer, claude, command, after, focus } */
async function newTerminal(opts = {}) {
  if (S.terms.length >= 16) { toast('16 terminals is the limit.'); return; }
  const idx = S.termSeq++;
  const t = {
    id: opts.id || uuid(), color: opts.color || PALETTE[idx % PALETTE.length], cwd: opts.cwd || S.folder || S.home,
    custom: !!opts.name, name: opts.name || '', shell: '', proc: '', claude: opts.claude ? Object.assign({}, opts.claude) : null
  };
  t.nameBtn = h('button', { type: 'button', class: 'term-name', title: 'Double-click to rename', onclick: () => focusTerm(t), ondblclick: () => renameTerm(t) });
  t.meta = h('span', { class: 'term-meta' });
  t.pill = h('span', { class: 'claude-pill hidden' }, 'Claude');
  t.resumeBtn = h('button', { type: 'button', class: 'chip term-resume hidden', title: 'Resume this Claude session here', onclick: () => resumeInTerminal(t) }, 'Resume Claude');
  t.zoomBtn = h('button', { type: 'button', class: 'icon', 'aria-label': 'Maximize this terminal', title: 'Maximize / restore', html: ICON.zoom, onclick: () => toggleZoom(t) });
  t.body = h('div', { class: 'term-body' });
  t.el = h('section', { class: 'term', 'aria-label': 'Terminal' },
    h('div', { class: 'term-head' },
      h('span', { class: 'dot', style: `background:${t.color}` }), t.nameBtn, t.pill, t.meta, t.resumeBtn,
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Split this terminal', title: 'Split (Ctrl+Shift+5)', html: ICON.split, onclick: () => newTerminal({ cwd: t.cwd, after: t }) }),
      t.zoomBtn,
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Kill this terminal', title: 'Kill terminal', html: ICON.close, onclick: () => closeTerminal(t) })),
    t.body);

  const box = $('#terms');
  $('.terms-empty', box)?.remove();
  if (opts.after && opts.after.el.parentNode) { opts.after.el.after(t.el); S.terms.splice(S.terms.indexOf(opts.after) + 1, 0, t); }
  else { box.append(t.el); S.terms.push(t); }
  $('#terms').classList.remove('zoomed');
  S.terms.forEach(x => x.el.classList.remove('zoom'));

  t.xterm = new Terminal({
    fontFamily: "'JetBrains Mono', 'Ubuntu Mono', monospace", fontSize: 12.5, lineHeight: 1.25,
    cursorBlink: true, scrollback: 10000, theme: S.xtermTheme || undefined, allowTransparency: false, macOptionIsMeta: true, allowProposedApi: true
  });
  t.fit = new FitAddon.FitAddon();
  t.xterm.loadAddon(t.fit);
  try { t.ser = new SerializeAddon.SerializeAddon(); t.xterm.loadAddon(t.ser); } catch (e) { console.warn('serialize addon', e); }
  try { t.xterm.loadAddon(new WebLinksAddon.WebLinksAddon((_e, uri) => window.open(uri))); } catch {}
  t.xterm.open(t.body);
  ForgeBoard.attachTerminal(t);
  try { t.fit.fit(); } catch {}
  t.xterm.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') { const s = t.xterm.getSelection(); if (s) navigator.clipboard.writeText(s); return false; }
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') { navigator.clipboard.readText().then(x => t.xterm.paste(x)); return false; }
    return true;
  });
  t.el.addEventListener('focusin', () => setActiveTerm(t));
  t.el.addEventListener('mousedown', () => setActiveTerm(t));

  if (opts.buffer) {
    // keep only the newest "restored" marker so they don't pile up across restarts
    const buf = opts.buffer.split('\r\n').filter(l => !l.includes('── restored from')).join('\r\n').replace(/(\r\n)+$/, '');
    t.xterm.write(buf);
    t.xterm.write(`\r\n\x1b[2m── restored from ${opts.restoredAt ? new Date(opts.restoredAt).toLocaleString() : 'your last session'} ──\x1b[0m\r\n`);
  }

  let r;
  try {
    r = await F.term.create({ cwd: t.cwd, cols: t.xterm.cols, rows: t.xterm.rows });
  } catch (e) {
    t.xterm.write(`\r\n\x1b[31mCould not start a shell: ${e.message}\x1b[0m\r\n`);
    renderTermLists();
    return t;
  }
  t.pty = r.id; t.shell = r.shell;
  termByPty.set(t.pty, t);
  if (opts.command) {
    // Type the start-up command once the shell has printed its first output (its prompt)
    let sent = false;
    const send = () => { if (sent) return; sent = true; F.term.write(t.pty, opts.command + '\r'); };
    t.onFirstData = () => setTimeout(send, 150);
    setTimeout(send, 2500);
  }
  t.xterm.onData(d => F.term.write(t.pty, d));
  t.xterm.onResize(({ cols, rows }) => F.term.resize(t.pty, cols, rows));
  t.ro = new ResizeObserver(() => { if (t.body.offsetWidth > 0 && t.body.offsetHeight > 0) { try { t.fit.fit(); } catch {} } });
  t.ro.observe(t.body);
  setActiveTerm(t);
  if (opts.focus !== false) t.xterm.focus();
  renderTermLists();
  persist();
  return t;
}

function renameTerm(t) {
  const input = h('input', { class: 'term-rename', value: termLabel(t), 'aria-label': 'Terminal name' });
  t.nameBtn.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = (ok) => {
    if (done) return; done = true;
    if (ok) { const v = input.value.trim(); t.custom = !!v; t.name = v; }
    input.replaceWith(t.nameBtn);
    renderTermLists(); persist();
  };
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true));
}

function setActiveTerm(t) {
  if (S.activeTerm === t) return;
  S.activeTerm = t;
  S.terms.forEach(x => x.el.classList.toggle('active', x === t));
  renderTermLists();
  persist();
}
function focusTerm(t) {
  if (!t) return;
  const owner = projectOf(t);
  if (owner && owner.folder !== S.folder) { switchProject(owner.folder).then(() => focusTerm(t)); return; }
  if ($('#terms').classList.contains('zoomed') && !t.el.classList.contains('zoom')) toggleZoom(t, true);
  setActiveTerm(t);
  t.xterm.focus();
}
function toggleZoom(t, force) {
  const box = $('#terms');
  const on = force != null ? force : !(box.classList.contains('zoomed') && t.el.classList.contains('zoom'));
  S.terms.forEach(x => x.el.classList.toggle('zoom', on && x === t));
  box.classList.toggle('zoomed', on);
  t.zoomBtn.setAttribute('aria-label', on ? 'Restore terminal grid' : 'Maximize this terminal');
  t.xterm.focus();
}

function closeTerminal(t, kill = true) {
  const list = (projectOf(t) || { terms: S.terms }).terms;
  const inView = list === S.terms;
  // A Claude session whose terminal is closed was never ended with /exit, so it stays "not closed" and can be picked again
  if (t.claude && t.claude.active && t.claude.sessionId) {
    const sid = t.claude.sessionId, cwd = t.cwd;
    markClaude(sid, { status: 'open', termId: null });
    F.claude.sessionInfo(cwd, sid).then(info => { if (info && info.title) { markClaude(sid, { title: info.title }); renderClaudeList(); } }).catch(() => {});
  }
  if (kill && t.pty != null) F.term.kill(t.pty);
  termByPty.delete(t.pty);
  t.ro && t.ro.disconnect();
  t.xterm.dispose();
  t.el.remove();
  const i = list.indexOf(t);
  if (i >= 0) list.splice(i, 1);
  if (inView && S.activeTerm === t) { S.activeTerm = null; const n = S.terms[Math.min(i, S.terms.length - 1)]; if (n) { setActiveTerm(n); } }
  if (!S.terms.some(x => x.el.classList.contains('zoom'))) $('#terms').classList.remove('zoomed');
  renderTermLists();
  persist();
}

// Pick a balanced grid: 1-3 side by side, 4 as 2x2, 5-6 as 3x2, 7-8 as 4x2, then 4 wide; never narrower than ~300px a column
function layoutTerms() {
  const box = $('#terms');
  const n = S.terms.length;
  if (!n) { box.style.gridTemplateColumns = 'minmax(0,1fr)'; return; }
  const ideal = n <= 3 ? n : n === 4 ? 2 : Math.min(4, Math.ceil(n / 2));
  const fit = Math.max(1, Math.floor((box.clientWidth - 16) / 300));
  box.style.gridTemplateColumns = `repeat(${Math.min(ideal, fit)}, minmax(0, 1fr))`;
}
new ResizeObserver(() => layoutTerms()).observe(document.getElementById('terms'));

function renderTermLists() {
  layoutTerms();
  renderProjects();
  const n = S.terms.length;
  $('#term-count-side').textContent = n;
  $('#st-terms').textContent = `${n} terminal${n === 1 ? '' : 's'}`;
  $('#term-chips').replaceChildren(...S.terms.map(t => h('button', {
    type: 'button', class: `chip${t === S.activeTerm ? ' on' : ''}`, 'aria-pressed': t === S.activeTerm, onclick: () => focusTerm(t)
  }, h('span', { class: 'dot', style: `background:${t.color};width:7px;height:7px` }), termLabel(t))));
  $('#term-sessions').replaceChildren(...S.terms.map(t => h('button', {
    type: 'button', class: `row${t === S.activeTerm ? ' on' : ''}`, onclick: () => focusTerm(t)
  }, h('span', { class: 'dot', style: `background:${t.color}` }), h('span', { class: 'name' }, termLabel(t)), h('span', { class: 'meta', style: 'font-family:var(--mono)' }, t.claude && t.claude.active ? 'claude' : t.shell))));
  S.terms.forEach(t => {
    t.nameBtn.textContent = termLabel(t);
    t.meta.textContent = tilde(t.cwd); t.meta.title = t.cwd;
    const active = !!(t.claude && t.claude.active);
    t.pill.classList.toggle('hidden', !active);
    t.pill.textContent = active && t.claude.sessionId ? 'Claude ' + t.claude.sessionId.slice(0, 8) : 'Claude';
    t.pill.title = active && t.claude.sessionId ? `Claude session ${t.claude.sessionId}` : 'Claude Code (session starts with your first message)';
    t.resumeBtn.classList.toggle('hidden', active || !(t.claude && t.claude.sessionId && t.claude.resumable));
  });
  if (!n) {
    const box = $('#terms');
    if (!$('.terms-empty', box)) box.append(h('div', { class: 'terms-empty' }, 'No terminals open',
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { type: 'button', class: 'primary', onclick: () => newTerminal() }, 'New terminal'),
        h('button', { type: 'button', class: 'chip', onclick: () => newClaudeSession() }, 'New Claude session'))));
  }
  renderClaudeList();
}

/* ---------------- Claude Code sessions ---------------- */
// Registry (persisted): sessionId -> { id, cwd, title, status: 'running' | 'open' | 'closed', termId, updated }
//  running = Claude is running in a Forge terminal now
//  open    = never ended with /exit: its terminal was closed, or Forge / the computer restarted
//  closed  = Claude exited on its own (/exit, Ctrl+D twice)
function markClaude(id, patch) {
  if (!id) return;
  const e = S.claudeReg[id] || (S.claudeReg[id] = { id, cwd: '', title: '', status: 'open', termId: null });
  Object.assign(e, patch, { updated: Date.now() });
  persist();
}
// Works for Linux (/proc) and Windows (process list) command lines, quoted or not
const exeBase = (s) => String(s || '').replace(/^"|"$/g, '').split(/[\\/]/).pop().replace(/\.(exe|cmd|ps1|bat)$/i, '').toLowerCase();
function splitCmdline(cmd) { return (String(cmd || '').match(/"[^"]*"|\S+/g) || []).map(x => x.replace(/^"|"$/g, '')); }
function isClaudeProc(info) {
  if (!info) return false;
  if (exeBase(info.comm) === 'claude') return true;
  const tok = splitCmdline(info.cmdline);
  const base0 = exeBase(tok[0]);
  if (base0 === 'claude') return true;
  if (/^(node|bun|deno)$/.test(base0) && tok[1] && /claude-code|[\\/]claude(\.js)?$|^claude$/i.test(tok[1])) return true;
  return false;
}
function sessionFromArgs(cmdline) {
  const tok = splitCmdline(cmdline);
  if (tok.includes('--fork-session')) return null;
  for (let i = 0; i < tok.length; i++) {
    const a = tok[i];
    if ((a === '--resume' || a === '-r' || a === '--session-id') && UUID_RE.test(tok[i + 1] || '')) return tok[i + 1];
    const m = /^--(?:resume|session-id)=(.+)$/.exec(a);
    if (m && UUID_RE.test(m[1])) return m[1];
  }
  return null;
}
async function refreshClaudeTitle(t) {
  if (!t.claude || !t.claude.sessionId) return;
  const info = await F.claude.sessionInfo(t.cwd, t.claude.sessionId).catch(() => null);
  if (info) {
    t.claude.exists = true;
    if (info.title && info.title !== t.claude.title) { t.claude.title = info.title; markClaude(t.claude.sessionId, { title: info.title }); return true; }
  }
  return false;
}
function claudeTerminalFor(id) { return allTerms().find(t => t.claude && t.claude.active && t.claude.sessionId === id); }

async function newClaudeSession(cwd) {
  const id = uuid();
  const t = await newTerminal({ cwd: cwd || S.folder, command: `claude --session-id ${id}`, claude: { sessionId: id, active: true, title: '' } });
  if (t) { markClaude(id, { cwd: t.cwd, status: 'running', termId: t.id }); renderTermLists(); }
}
async function resumeClaude(entry) {
  const running = claudeTerminalFor(entry.id);
  if (running) { focusTerm(running); return; }
  const cwd = entry.cwd || S.folder;
  // Reopen it in the project it belongs to, if that project is open
  const owner = projectFor(cwd);
  if (owner && owner.folder !== S.folder) await switchProject(owner.folder);
  const t = await newTerminal({ cwd, command: `claude --resume ${entry.id}`, claude: { sessionId: entry.id, active: true, title: entry.title || '' } });
  if (t) { markClaude(entry.id, { cwd, title: entry.title || (S.claudeReg[entry.id] || {}).title || '', status: 'running', termId: t.id }); renderTermLists(); }
}
function resumeInTerminal(t) {
  if (!t.claude || !t.claude.sessionId || t.pty == null) return;
  F.term.write(t.pty, `claude --resume ${t.claude.sessionId}\r`);
  t.claude.resumable = false; renderTermLists(); focusTerm(t);
}

function renderClaudeList() {
  const box = $('#claude-sessions');
  if (!box) return;
  const here = (e) => (projectFor(e.cwd) || {}).folder === S.folder ? 0 : 1;
  const live = Object.values(S.claudeReg).filter(e => e.status === 'running' || e.status === 'open')
    .sort((a, b) => here(a) - here(b) || (a.status === b.status ? (b.updated || 0) - (a.updated || 0) : a.status === 'running' ? -1 : 1));
  $('#claude-count-side').textContent = live.length;
  if (!live.length) {
    box.replaceChildren(h('div', { class: 'empty-note' }, 'No open sessions. ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); newClaudeSession(); } }, 'Start one')));
    return;
  }
  box.replaceChildren(...live.slice(0, 30).map(e => {
    const running = e.status === 'running' && claudeTerminalFor(e.id);
    const owner = projectFor(e.cwd);
    const where = owner && owner.folder !== S.folder ? owner.name : (!owner && e.cwd && e.cwd !== S.folder ? tilde(e.cwd) : '');
    const dismiss = h('span', { class: 'icon', role: 'button', tabindex: '0', 'aria-label': 'Mark session as closed', title: 'Mark as closed (it stays in history)', html: ICON.close,
      style: 'width:20px;height:20px;display:flex;align-items:center;justify-content:center;border-radius:4px',
      onclick: (ev) => { ev.stopPropagation(); markClaude(e.id, { status: 'closed' }); renderClaudeList(); } });
    return h('button', { type: 'button', class: 'row', title: `${e.title || 'New session'}\n${e.id}${e.cwd ? '\n' + e.cwd : ''}\n${running ? 'Running — click to show' : 'Not closed — click to resume'}`,
      onclick: () => resumeClaude(e) },
      h('span', { class: `status ${running ? 'run' : 'open'}` }),
      h('span', { class: 'name' }, e.title || 'New session'),
      h('span', { class: 'meta' }, where ? (running ? `${where} · running` : where) : running ? 'running' : ago(e.updated)),
      running ? null : dismiss);
  }));
}

async function pickClaudeSession() {
  const reg = Object.values(S.claudeReg);
  const items = [{ label: '+ New Claude session', detail: tilde(S.folder), group: null, run: () => newClaudeSession() }];
  const tag = (txt, cls) => ({ tag: txt, tagClass: cls });
  for (const e of reg.filter(e => e.status === 'running' && claudeTerminalFor(e.id)).sort((a, b) => b.updated - a.updated))
    items.push(Object.assign({ label: e.title || 'New session', detail: (e.cwd !== S.folder ? tilde(e.cwd) + ' · ' : '') + e.id.slice(0, 8), group: 'Running now', run: () => resumeClaude(e) }, tag('RUNNING', 'run')));
  for (const e of reg.filter(e => e.status === 'open' || (e.status === 'running' && !claudeTerminalFor(e.id))).sort((a, b) => b.updated - a.updated))
    items.push(Object.assign({ label: e.title || 'New session', detail: (e.cwd !== S.folder ? tilde(e.cwd) + ' · ' : '') + ago(e.updated), group: 'Not closed', run: () => resumeClaude(e) }, tag('OPEN', 'open')));
  openPicker({ placeholder: 'Claude sessions  ·  pick one to open or resume', items, loading: 'Loading history for this folder…' });
  // Full history for this folder, straight from Claude Code's own session files
  const seen = new Set(items.map(i => i.id));
  const hist = S.folder ? await F.claude.listSessions(S.folder, 60).catch(() => []) : [];
  const extra = hist.filter(x => !(S.claudeReg[x.id] && S.claudeReg[x.id].status !== 'closed') && !seen.has(x.id)).map(x => ({
    label: x.title || '(no messages yet)', detail: `${ago(x.mtime)} · ${x.prompts} prompt${x.prompts === 1 ? '' : 's'}`, group: 'History in this folder',
    run: () => resumeClaude({ id: x.id, cwd: x.cwd || S.folder, title: x.title })
  }));
  if (S.picker && S.picker.placeholder.startsWith('Claude sessions')) { S.picker.items.push(...extra); S.picker.loading = null; renderQuick(); }
}

// Poll each terminal: cwd, foreground process, and whether Claude Code is running in it
let polling = false;
setInterval(async () => {
  if (polling || !S.booted) return;
  polling = true;
  let changed = false;
  try {
    for (const t of allTerms()) {
      if (t.pty == null) continue;
      const [cwd, info] = await Promise.all([F.term.cwd(t.pty), F.term.process(t.pty)]);
      if (cwd && cwd !== t.cwd) { t.cwd = cwd; changed = true; }
      const isClaude = isClaudeProc(info);
      const proc = info ? (isClaude ? 'claude' : info.comm) : '';
      if (proc !== t.proc) { t.proc = proc; changed = true; }
      if (isClaude) {
        if (!t.claude || !t.claude.active || t.claude.pid !== info.pid) {
          const fromArgs = sessionFromArgs(info.cmdline);
          const keep = t.claude && t.claude.active && !t.claude.pid ? t.claude.sessionId : null;
          t.claude = { sessionId: fromArgs || keep || null, active: true, pid: info.pid, startMs: info.startMs, title: (t.claude && t.claude.title) || '' };
          t.claudePolls = 0; changed = true;
        }
        if (!t.claude.sessionId) {
          const others = allTerms().filter(x => x !== t && x.claude && x.claude.sessionId).map(x => x.claude.sessionId);
          const found = await F.claude.findSession(t.cwd, t.claude.startMs || Date.now(), others).catch(() => null);
          if (found) { t.claude.sessionId = found; t.claude.title = (S.claudeReg[found] || {}).title || ''; changed = true; }
        }
        if (t.claude.sessionId) {
          const reg = S.claudeReg[t.claude.sessionId];
          if (!reg || reg.status !== 'running' || reg.termId !== t.id) { markClaude(t.claude.sessionId, { cwd: t.cwd, status: 'running', termId: t.id }); changed = true; }
          // look for the title every poll until there is one, then every ~15 s in case Claude renames the session
          if ((!t.claude.title || (t.claudePolls % 10) === 0) && await refreshClaudeTitle(t)) changed = true;
          t.claudePolls++;
        }
      } else if (t.claude && t.claude.active && t.claude.pid) {
        // Claude exited by itself while the terminal stayed open: the user ended the session
        t.claude.active = false; t.claude.resumable = true;
        if (t.claude.sessionId) markClaude(t.claude.sessionId, { status: 'closed', termId: null });
        changed = true;
      }
    }
  } finally { polling = false; }
  if (changed) { renderTermLists(); persist(); }
}, 1500);

F.term.onData((id, d) => { const t = termByPty.get(id); if (t) { t.xterm.write(d); if (t.onFirstData) { const f = t.onFirstData; t.onFirstData = null; f(); } } });
F.term.onExit((id) => { const t = termByPty.get(id); if (t) closeTerminal(t, false); });

function setTermFocus(on) {
  S.termFocus = on;
  $('#app').classList.toggle('term-focus', on);
  $('#focus-toggle').classList.toggle('on', on);
  $('#focus-toggle').setAttribute('aria-pressed', on);
  $('#act-terminal').classList.toggle('on', on);
  if (on && !S.terms.length) newTerminal();
  persist();
}

/* ---------------- Resizers ---------------- */
function dragResize(handle, onMove) {
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    handle.classList.add('drag');
    const move = (ev) => onMove(ev);
    const up = () => { handle.classList.remove('drag'); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); document.body.style.cursor = ''; persist(); };
    document.body.style.cursor = getComputedStyle(handle).cursor;
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
}
dragResize($('#hsplit'), (ev) => {
  if (S.termFocus) setTermFocus(false);
  const main = $('#main').getBoundingClientRect();
  const headH = $('#panel-head').offsetHeight + $('#hsplit').offsetHeight;
  const hpx = Math.max(90, Math.min(main.bottom - ev.clientY - headH / 2, main.height - headH - 90));
  document.documentElement.style.setProperty('--panel-h', hpx + 'px');
});
dragResize($('#sidebar-resizer'), (ev) => {
  const left = $('#sidebar').getBoundingClientRect().left;
  const w = Math.max(180, Math.min(ev.clientX - left, 520));
  document.documentElement.style.setProperty('--sidebar-w', w + 'px');
});

function toggleSidebar() {
  const s = $('#sidebar');
  s.classList.toggle('collapsed');
  $('#act-explorer').classList.toggle('on', !s.classList.contains('collapsed'));
  persist();
}

/* ---------------- Status bar ---------------- */
function updateStatus() {
  const g = activeGroup();
  const m = g && g.editor.getModel();
  $('#st-groups').textContent = `${S.groups.length} editor group${S.groups.length === 1 ? '' : 's'}`;
  if (m) {
    const p = g.editor.getPosition();
    const o = m.getOptions();
    $('#st-pos').textContent = p ? `Ln ${p.lineNumber}, Col ${p.column}` : '';
    $('#st-indent').textContent = o.insertSpaces ? `Spaces: ${o.tabSize}` : `Tab size: ${o.tabSize}`;
    $('#st-lang').textContent = langName(m);
  } else { $('#st-pos').textContent = ''; $('#st-indent').textContent = ''; $('#st-lang').textContent = ''; }
  updateTitle();
}
function updateTitle() {
  const g = activeGroup();
  const f = g && g.active ? displayName(g.active) + ' — ' : '';
  document.title = `${f}${S.folder ? F.path.basename(S.folder) + ' — ' : ''}Forge`;
}

/* ---------------- Commands, menus, quick open ---------------- */
const inTerminal = () => !!(document.activeElement && document.activeElement.closest('.term'));
const editorAction = (id) => () => { const g = activeGroup(); if (g && g.editor.getModel()) { g.editor.focus(); g.editor.trigger('forge', id, null); } };

const COMMANDS = [
  { id: 'openFolder', label: 'Open Project Folder…', key: 'Ctrl+O', menu: 'file', run: () => openFolder() },
  { id: 'projectPick', label: 'Switch Project…', key: 'Ctrl+Alt+P', menu: 'file', run: pickProject },
  { id: 'projectNext', label: 'Next Project', key: 'Ctrl+Alt+PgDn', run: () => cycleProject(1) },
  { id: 'projectPrev', label: 'Previous Project', key: 'Ctrl+Alt+PgUp', run: () => cycleProject(-1) },
  { id: 'projectClose', label: 'Close Project', menu: 'file', run: () => closeProject(currentProject()) },
  { id: 'openFile', label: 'Open File…', menu: 'file', run: async () => { for (const p of await F.openFileDialog()) await openFile(p); } },
  { id: 'newFile', label: 'New File', key: 'Ctrl+N', menu: 'file', run: newUntitled },
  { id: 'quickOpen', label: 'Go to File…', key: 'Ctrl+P', menu: 'file', run: () => openQuick('') },
  { sep: 'file' },
  { id: 'save', label: 'Save', key: 'Ctrl+S', menu: 'file', run: () => save(false) },
  { id: 'saveAs', label: 'Save As…', key: 'Ctrl+Shift+S', menu: 'file', run: () => save(true) },
  { id: 'saveAll', label: 'Save All', menu: 'file', run: async () => { for (const d of S.docs.values()) if (isDirty(d) && !d.untitled) { await F.writeFile(d.path, d.model.getValue()); d.saved = d.model.getAlternativeVersionId(); } refreshDirty(); refreshGit(); toast('All files saved', 1500); } },
  { sep: 'file' },
  { id: 'closeEditor', label: 'Close Editor', key: 'Ctrl+W', menu: 'file', run: closeActive },
  { id: 'closeGroup', label: 'Close All Editors in Group', menu: 'file', run: () => closeAll(activeGroup()) },
  { id: 'quit', label: 'Quit', key: 'Ctrl+Q', menu: 'file', run: () => window.close() },

  { id: 'undo', label: 'Undo', key: 'Ctrl+Z', menu: 'edit', run: editorAction('undo') },
  { id: 'redo', label: 'Redo', key: 'Ctrl+Y', menu: 'edit', run: editorAction('redo') },
  { sep: 'edit' },
  { id: 'find', label: 'Find', key: 'Ctrl+F', menu: 'edit', run: editorAction('actions.find') },
  { id: 'replace', label: 'Replace', key: 'Ctrl+H', menu: 'edit', run: editorAction('editor.action.startFindReplaceAction') },
  { id: 'comment', label: 'Toggle Line Comment', key: 'Ctrl+/', menu: 'edit', run: editorAction('editor.action.commentLine') },
  { id: 'format', label: 'Format Document', key: 'Ctrl+Shift+I', menu: 'edit', run: editorAction('editor.action.formatDocument') },
  { id: 'gotoLine', label: 'Go to Line…', key: 'Ctrl+G', menu: 'edit', run: editorAction('editor.action.gotoLine') },

  { id: 'layout1', label: 'Layout: Single Editor', key: 'Alt+1', menu: 'view', run: () => setLayout(1) },
  { id: 'layout2', label: 'Layout: Two Editors Side by Side', key: 'Alt+2', menu: 'view', run: () => setLayout(2) },
  { id: 'layout4', label: 'Layout: 2×2 Editor Grid', key: 'Alt+4', menu: 'view', run: () => setLayout(4) },
  { id: 'termFocus', label: 'Toggle Terminal Focus', key: 'Alt+T', menu: 'view', run: () => setTermFocus(!S.termFocus) },
  { sep: 'view' },
  { id: 'splitRight', label: 'Open Editor in Next Group', key: 'Ctrl+\\', menu: 'view', run: () => splitRight() },
  { id: 'focusG1', label: 'Focus Editor Group 1', key: 'Ctrl+1', run: () => setActiveGroup(0) },
  { id: 'focusG2', label: 'Focus Editor Group 2', key: 'Ctrl+2', run: () => setActiveGroup(1) },
  { id: 'focusG3', label: 'Focus Editor Group 3', key: 'Ctrl+3', run: () => setActiveGroup(2) },
  { id: 'focusG4', label: 'Focus Editor Group 4', key: 'Ctrl+4', run: () => setActiveGroup(3) },
  { id: 'sidebar', label: 'Toggle Sidebar', key: 'Ctrl+B', menu: 'view', run: toggleSidebar },
  { id: 'palette', label: 'Command Palette…', key: 'Ctrl+Shift+P', menu: 'view', run: () => openQuick('>') },
  { id: 'zoomIn', label: 'Editor Font Bigger', key: 'Ctrl+=', menu: 'view', run: () => fontZoom(1) },
  { id: 'zoomOut', label: 'Editor Font Smaller', key: 'Ctrl+-', menu: 'view', run: () => fontZoom(-1) },
  { id: 'theme', label: 'Color Theme…', key: 'Ctrl+K Ctrl+T', menu: 'view', run: pickTheme },
  { id: 'themeFolder', label: 'Open Custom Themes Folder', menu: 'view', run: async () => { const d = await F.themes.openFolder(); toast(`Themes folder: ${tilde(d)}`, 4000); } },
  { id: 'devtools', label: 'Reload Window', menu: 'view', run: () => { flushNow(); S.allowClose = true; location.reload(); } },

  { id: 'newTerm', label: 'New Terminal', key: 'Ctrl+Shift+`', menu: 'terminal', run: () => newTerminal() },
  { id: 'splitTerm', label: 'Split Active Terminal', key: 'Ctrl+Shift+5', menu: 'terminal', run: () => newTerminal({ cwd: S.activeTerm && S.activeTerm.cwd, after: S.activeTerm }) },
  { id: 'newTermHere', label: 'New Terminal in Active File’s Folder', menu: 'terminal', run: () => { const g = activeGroup(); newTerminal({ cwd: g && g.active && !g.active.startsWith('untitled:') ? F.path.dirname(g.active) : undefined }); } },
  { id: 'focusTerm', label: 'Focus Terminal', key: 'Ctrl+`', menu: 'terminal', run: () => (S.activeTerm ? focusTerm(S.activeTerm) : newTerminal()) },
  { id: 'nextTerm', label: 'Focus Next Terminal', key: 'Ctrl+PgDn', menu: 'terminal', run: () => cycleTerm(1) },
  { id: 'prevTerm', label: 'Focus Previous Terminal', key: 'Ctrl+PgUp', menu: 'terminal', run: () => cycleTerm(-1) },
  { id: 'zoomTerm', label: 'Maximize / Restore Active Terminal', menu: 'terminal', run: () => S.activeTerm && toggleZoom(S.activeTerm) },
  { sep: 'terminal' },
  { id: 'renameTerm', label: 'Rename Active Terminal…', menu: 'terminal', run: () => S.activeTerm && renameTerm(S.activeTerm) },
  { id: 'clearTerm', label: 'Clear Active Terminal', menu: 'terminal', run: () => S.activeTerm && S.activeTerm.xterm.clear() },
  { id: 'killTerm', label: 'Kill Active Terminal', menu: 'terminal', run: () => S.activeTerm && closeTerminal(S.activeTerm) },
  { id: 'killAll', label: 'Kill All Terminals', menu: 'terminal', run: () => [...S.terms].forEach(t => closeTerminal(t)) },

  { id: 'board', label: 'Open Sprint Board', key: 'Ctrl+Alt+B', menu: 'board', run: () => ForgeBoard.open('board') },
  { id: 'backlog', label: 'Open Backlog', menu: 'board', run: () => ForgeBoard.open('backlog') },
  { id: 'burndown', label: 'Open Burndown Report', menu: 'board', run: () => ForgeBoard.open('burndown') },
  { sep: 'board' },
  { id: 'ticketNew', label: 'Create Ticket…', key: 'Ctrl+Alt+N', menu: 'board', run: () => ForgeBoard.quickCreate() },
  { id: 'ticketGo', label: 'Go to Ticket…', key: 'Ctrl+Alt+G', menu: 'board', run: () => ForgeBoard.pickTicket() },
  { id: 'ticketBranch', label: 'Open Ticket for Current Branch', menu: 'board', run: () => { const el = $('#st-ticket'); if (el && !el.classList.contains('hidden')) el.click(); else toast('The current branch isn\u2019t linked to a ticket.'); } },

  { id: 'claudeNew', label: 'New Claude Session', key: 'Ctrl+Shift+A', menu: 'claude', run: () => newClaudeSession() },
  { id: 'claudePick', label: 'Claude Sessions…', key: 'Ctrl+Shift+J', menu: 'claude', run: pickClaudeSession },
  { id: 'claudeContinue', label: 'Continue Most Recent Claude Session Here', menu: 'claude', run: () => newTerminal({ cwd: S.folder, command: 'claude --continue' }) },
  { sep: 'claude' },
  { id: 'claudeRestore', get label() { return `Reopen Claude Sessions on Startup: ${S.restoreClaude ? 'On' : 'Off'}`; }, menu: 'claude',
    run: () => { S.restoreClaude = !S.restoreClaude; persist(); toast(S.restoreClaude ? 'Claude sessions that were running will reopen automatically after a restart.' : 'After a restart, unfinished Claude sessions will wait in the Claude Sessions list for you to pick.', 4500); } },
  { id: 'claudeTidy', label: 'Mark All Open Claude Sessions as Closed', menu: 'claude',
    run: () => { for (const e of Object.values(S.claudeReg)) if (e.status === 'open') e.status = 'closed'; persist(); renderClaudeList(); } }
];
const cmd = (id) => COMMANDS.find(c => c.id === id);
function cycleTerm(d) {
  if (!S.terms.length) return;
  const i = S.terms.indexOf(S.activeTerm);
  focusTerm(S.terms[(i + d + S.terms.length) % S.terms.length]);
}
let fontSize = 13;
function fontZoom(d) {
  fontSize = Math.max(9, Math.min(24, fontSize + d));
  S.groups.forEach(g => g.editor.updateOptions({ fontSize, lineHeight: Math.round(fontSize * 1.55) }));
  S.terms.forEach(t => { t.xterm.options.fontSize = fontSize - 0.5; try { t.fit.fit(); } catch {} });
}

// Menus
let openMenuBtn = null;
function closeMenu() { $('#menu').classList.add('hidden'); if (openMenuBtn) openMenuBtn.classList.remove('open'); openMenuBtn = null; }
function showMenu(btn) {
  if (openMenuBtn === btn) return closeMenu();
  closeMenu();
  const m = $('#menu');
  const items = COMMANDS.filter(c => c.menu === btn.dataset.menu || c.sep === btn.dataset.menu)
    .map(c => c.sep ? h('hr') : h('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(); c.run(); } }, c.label, c.key ? h('span', { class: 'k' }, c.key) : null));
  m.replaceChildren(...items);
  const r = btn.getBoundingClientRect();
  m.style.left = r.left + 'px'; m.style.top = (r.bottom + 4) + 'px';
  m.classList.remove('hidden');
  btn.classList.add('open'); openMenuBtn = btn;
  m.querySelector('button')?.focus();
}
document.querySelectorAll('.menus button').forEach(b => {
  b.addEventListener('click', (e) => { e.stopPropagation(); showMenu(b); });
  b.addEventListener('mouseenter', () => { if (openMenuBtn && openMenuBtn !== b) showMenu(b); });
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menu') && !e.target.closest('.menus')) closeMenu(); });
$('#menu').addEventListener('keydown', (e) => {
  const btns = [...$('#menu').querySelectorAll('button')];
  const i = btns.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
  if (e.key === 'Escape') { closeMenu(); }
});

// Quick open / command palette
let quickItems = [], quickSel = 0, quickPrevFocus = null;
function fuzzy(q, s) {
  const sl = s.toLowerCase();
  let qi = 0, score = 0, last = -2;
  const idx = [];
  for (let i = 0; i < sl.length && qi < q.length; i++) {
    if (sl[i] === q[qi]) {
      idx.push(i);
      score += i === last + 1 ? 6 : 1;
      if (i === 0 || /[\\/\-_. ]/.test(s[i - 1])) score += 4;
      last = i; qi++;
    }
  }
  return qi === q.length ? { score, idx } : null;
}
function highlight(s, idx) {
  const set = new Set(idx);
  const frag = document.createDocumentFragment();
  let buf = '', on = false;
  const flush = () => { if (!buf) return; frag.append(on ? h('b', null, buf) : document.createTextNode(buf)); buf = ''; };
  for (let i = 0; i < s.length; i++) { const m = set.has(i); if (m !== on) { flush(); on = m; } buf += s[i]; }
  flush();
  return frag;
}
const QUICK_PLACEHOLDER = 'Search files by name  ·  type > for commands';
function openPicker(picker) {
  closeMenu();
  if ($('#quick').classList.contains('hidden')) quickPrevFocus = document.activeElement;
  S.picker = picker;
  $('#quick').classList.remove('hidden');
  const inp = $('#quick-input');
  inp.value = ''; inp.placeholder = picker.placeholder || ''; inp.focus();
  renderQuick();
  if (picker.selectIndex) selQuick(picker.selectIndex, true);
}
async function openQuick(prefix) {
  closeMenu();
  S.picker = null;
  quickPrevFocus = document.activeElement;
  $('#quick').classList.remove('hidden');
  const inp = $('#quick-input');
  inp.placeholder = QUICK_PLACEHOLDER;
  inp.value = prefix; inp.focus();
  if (!prefix && S.folder && Date.now() - S.filesAt > 15000) {
    renderQuick();
    S.files = await F.listFiles(S.folder); S.filesAt = Date.now();
  }
  renderQuick();
}
function closeQuick(restore = true, cancelled = true) {
  $('#quick').classList.add('hidden');
  const p = S.picker;
  S.picker = null;
  $('#quick-input').placeholder = QUICK_PLACEHOLDER;
  if (p && cancelled && p.onCancel) p.onCancel();
  if (restore && quickPrevFocus && quickPrevFocus.focus) quickPrevFocus.focus();
}
function renderPicker(v, list) {
  const q = v.trim().toLowerCase();
  const items = S.picker.items.map(it => ({ it, m: q ? fuzzy(q, it.label) || fuzzy(q, (it.label + ' ' + (it.detail || '')).toLowerCase()) : { score: 0, idx: [] } }))
    .filter(x => x.m);
  if (q) items.sort((a, b) => b.m.score - a.m.score);
  quickItems = items.map(({ it, m }) => ({
    group: q ? null : it.group,
    el: [it.swatch ? swatchEl(it.swatch) : null,
      it.tag ? h('span', { class: `qtag ${it.tagClass || ''}` }, it.tag) : null,
      h('span', { class: 'qn' }, highlight(it.label, m.idx.filter(i => i < it.label.length))),
      it.detail ? h('span', { class: 'qd' }, it.detail) : null],
    run: () => it.run(), preview: it.preview
  }));
  const rows = [];
  let lastGroup;
  quickItems.forEach((it, i) => {
    if (it.group && it.group !== lastGroup) rows.push(h('div', { class: 'qgroup' }, it.group));
    lastGroup = it.group;
    const row = h('div', { class: `qi${i === 0 ? ' sel' : ''}`, role: 'option', onmousedown: (e) => { e.preventDefault(); pickQuick(i); } }, ...it.el);
    row.addEventListener('mousemove', () => { if (quickSel !== i) selQuick(i); });
    rows.push(row);
  });
  if (S.picker.loading) rows.push(h('div', { class: 'qempty' }, S.picker.loading));
  quickSel = 0;
  list.replaceChildren(...(rows.length ? rows : [h('div', { class: 'qempty' }, 'Nothing matches')]));
}
function renderQuick() {
  const v = $('#quick-input').value;
  const list = $('#quick-list');
  if (S.picker) { renderPicker(v, list); return; }
  if (v.startsWith('>')) {
    const q = v.slice(1).trim().toLowerCase();
    quickItems = COMMANDS.filter(c => !c.sep).map(c => ({ c, m: q ? fuzzy(q, c.label) : { score: 0, idx: [] } })).filter(x => x.m)
      .sort((a, b) => b.m.score - a.m.score).slice(0, 80)
      .map(({ c, m }) => ({ el: [h('span', { class: 'qn' }, highlight(c.label, m.idx)), c.key ? h('span', { class: 'k' }, c.key) : null], run: () => c.run() }));
  } else {
    const q = v.trim().toLowerCase().replace(/\s+/g, '');
    const open = [...new Set(S.groups.flatMap(g => g.tabs))].filter(p => !p.startsWith('untitled:') && !p.startsWith('forge:'));
    let res;
    if (!q) {
      const rest = S.files.filter(p => !open.includes(p)).slice(0, 60);
      res = [...open, ...rest].map(p => ({ p, nm: [], pm: [] }));
    } else {
      res = [];
      for (const p of S.files) {
        const r = rel(p), b = F.path.basename(p);
        const mb = fuzzy(q, b);
        const mp = mb ? null : fuzzy(q, r);
        if (mb) res.push({ p, score: mb.score * 2 + 20 - b.length * 0.05, nm: mb.idx, pm: [] });
        else if (mp) res.push({ p, score: mp.score - r.length * 0.05, nm: [], pm: mp.idx });
      }
      res.sort((a, b) => b.score - a.score);
      res = res.slice(0, 80);
    }
    quickItems = res.map(({ p, nm }) => ({
      el: [badgeEl(p), h('span', { class: 'qn' }, highlight(F.path.basename(p), nm)), h('span', { class: 'qp' }, F.path.dirname(rel(p)) === '.' ? '' : F.path.dirname(rel(p)))],
      run: (side) => { if (side) { if (S.groups.length === 1) setLayout(2); openFile(p, (S.activeGroup + 1) % S.groups.length); } else openFile(p); }
    }));
  }
  quickSel = 0;
  if (!quickItems.length) {
    list.replaceChildren(h('div', { class: 'qempty' }, v.startsWith('>') ? 'No matching commands' : (S.filesAt ? 'No matching files' : 'Indexing files…')));
    return;
  }
  list.replaceChildren(...quickItems.map((it, i) => {
    const row = h('div', { class: `qi${i === 0 ? ' sel' : ''}`, role: 'option', onmousedown: (e) => { e.preventDefault(); pickQuick(i, e.ctrlKey || e.altKey); } }, ...it.el);
    row.addEventListener('mousemove', () => selQuick(i));
    return row;
  }));
}
function selQuick(i, center) {
  const rows = $('#quick-list').querySelectorAll('.qi');
  if (!quickItems.length) return;
  quickSel = (i + quickItems.length) % quickItems.length;
  rows.forEach((r, j) => r.classList.toggle('sel', j === quickSel));
  rows[quickSel]?.scrollIntoView({ block: center ? 'center' : 'nearest' });
  const it = quickItems[quickSel];
  if (it && it.preview) it.preview();
}
function pickQuick(i, side) {
  const it = quickItems[i];
  closeQuick(false, false);
  if (it) it.run(side); else if (quickPrevFocus) quickPrevFocus.focus();
}
$('#quick-input').addEventListener('input', renderQuick);
$('#quick-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); selQuick(quickSel + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); selQuick(quickSel - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); pickQuick(quickSel, e.ctrlKey || e.altKey); }
  else if (e.key === 'Escape') { e.preventDefault(); closeQuick(); }
});
$('#quick').addEventListener('mousedown', (e) => { if (e.target.id === 'quick') closeQuick(); });

// Global shortcuts (capture phase so they win over Monaco / xterm)
window.addEventListener('keydown', (e) => {
  if (!$('#quick').classList.contains('hidden')) return;
  const ctrl = e.ctrlKey || e.metaKey, sh = e.shiftKey, alt = e.altKey;
  const term = inTerminal();
  let id = null;
  const chord = S.chordK && Date.now() - S.chordK < 1500;
  if (ctrl && !sh && e.code === 'KeyK' && !term) { S.chordK = Date.now(); return; }
  if (!['ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight'].includes(e.code)) S.chordK = 0;
  if (chord && ctrl && !sh && e.code === 'KeyT') id = 'theme';
  else if (ctrl && sh && e.code === 'KeyA') id = 'claudeNew';
  else if (ctrl && alt && !sh && e.code === 'KeyB') id = 'board';
  else if (ctrl && alt && !sh && e.code === 'KeyP') id = 'projectPick';
  else if (ctrl && alt && e.code === 'PageDown') id = 'projectNext';
  else if (ctrl && alt && e.code === 'PageUp') id = 'projectPrev';
  else if (ctrl && alt && !sh && /^Digit[1-9]$/.test(e.code)) { const p = S.projects[Number(e.code.slice(5)) - 1]; if (p) { e.preventDefault(); e.stopPropagation(); switchProject(p.folder); } return; }
  else if (ctrl && alt && !sh && e.code === 'KeyN') id = 'ticketNew';
  else if (ctrl && alt && !sh && e.code === 'KeyG') id = 'ticketGo';
  else if (ctrl && sh && e.code === 'KeyJ') id = 'claudePick';
  else if (ctrl && !sh && e.code === 'KeyP') id = 'quickOpen';
  else if (ctrl && sh && e.code === 'KeyP') id = 'palette';
  else if (ctrl && !sh && e.code === 'KeyS') id = 'save';
  else if (ctrl && sh && e.code === 'KeyS') id = 'saveAs';
  else if (ctrl && sh && e.code === 'Backquote') id = 'newTerm';
  else if (ctrl && !sh && e.code === 'Backquote') id = 'focusTerm';
  else if (ctrl && sh && e.code === 'Digit5') id = 'splitTerm';
  else if (ctrl && e.code === 'PageDown' && term) id = 'nextTerm';
  else if (ctrl && e.code === 'PageUp' && term) id = 'prevTerm';
  else if (alt && !ctrl && e.code === 'Digit1') id = 'layout1';
  else if (alt && !ctrl && e.code === 'Digit2') id = 'layout2';
  else if (alt && !ctrl && e.code === 'Digit4') id = 'layout4';
  else if (alt && !ctrl && e.code === 'KeyT') id = 'termFocus';
  else if (ctrl && !sh && !alt && /^Digit[1-4]$/.test(e.code)) id = 'focusG' + e.code.slice(5);
  else if (ctrl && e.code === 'Backslash') id = 'splitRight';
  else if (ctrl && !sh && e.code === 'KeyQ') id = 'quit';
  else if (!term) {
    if (ctrl && !sh && e.code === 'KeyN') id = 'newFile';
    else if (ctrl && !sh && e.code === 'KeyO') id = 'openFolder';
    else if (ctrl && !sh && e.code === 'KeyW') id = 'closeEditor';
    else if (ctrl && !sh && e.code === 'KeyB') id = 'sidebar';
    else if (ctrl && (e.code === 'Equal' || e.code === 'NumpadAdd')) id = 'zoomIn';
    else if (ctrl && (e.code === 'Minus' || e.code === 'NumpadSubtract')) id = 'zoomOut';
  }
  if (e.key === 'Escape' && openMenuBtn) { closeMenu(); return; }
  if (!id) return;
  e.preventDefault(); e.stopPropagation();
  cmd(id).run();
}, true);

// Buttons
$('#search').addEventListener('click', () => openQuick(''));
$('#act-search').addEventListener('click', () => openQuick(''));
$('#act-commands').addEventListener('click', () => openQuick('>'));
$('#act-explorer').addEventListener('click', toggleSidebar);
$('#act-terminal').addEventListener('click', () => setTermFocus(!S.termFocus));
$('#focus-toggle').addEventListener('click', () => setTermFocus(!S.termFocus));
$('#panel-max').addEventListener('click', () => setTermFocus(!S.termFocus));
document.querySelectorAll('[data-layout]').forEach(b => b.addEventListener('click', () => setLayout(+b.dataset.layout)));
$('#new-term').addEventListener('click', () => newTerminal());
$('#new-term-side').addEventListener('click', () => newTerminal());
$('#panel-new').addEventListener('click', () => newTerminal());
$('#panel-split').addEventListener('click', () => cmd('splitTerm').run());
$('#panel-killall').addEventListener('click', () => { if (!S.terms.length || confirm(`Kill all ${S.terms.length} terminals?`)) cmd('killAll').run(); });
$('#open-folder').addEventListener('click', () => openFolder());
$('#new-file').addEventListener('click', newUntitled);
$('#act-theme').addEventListener('click', pickTheme);
$('#act-board').addEventListener('click', () => ForgeBoard.open());
$('#st-theme').addEventListener('click', pickTheme);
$('#act-claude').addEventListener('click', pickClaudeSession);
$('#claude-all').addEventListener('click', pickClaudeSession);
$('#claude-new-side').addEventListener('click', () => newClaudeSession());
$('#panel-claude').addEventListener('click', () => newClaudeSession());
$('#refresh-tree').addEventListener('click', () => { S.dirCache.clear(); S.filesAt = 0; refreshGit(); });

// Files dropped from the OS file manager: folders open as workspace, files open in the group under the cursor
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
  const gEl = e.target.closest && e.target.closest('.group');
  const gi = gEl ? S.groups.findIndex(g => g.el === gEl) : S.activeGroup;
  for (const f of e.dataTransfer.files) {
    const p = F.pathForFile(f);
    if (!p) continue;
    if (!f.type && f.size % 4096 === 0) { try { await F.readDir(p); await openFolder(p); continue; } catch {} }
    await openFile(p, gi);
  }
});

window.addEventListener('focus', () => { S.dirCache.clear(); refreshGit(); ForgeBoard.refreshRefs(); });
window.addEventListener('beforeunload', (e) => {
  flushNow();
  if (S.allowClose) return;
  const dirty = [...S.docs.values()].filter(isDirty);
  if (!dirty.length) return;
  e.returnValue = false;
  setTimeout(() => {
    if (confirm(`You have ${dirty.length} unsaved file${dirty.length === 1 ? '' : 's'} (${dirty.map(d => displayName(d.path)).join(', ')}). Quit without saving?`)) {
      S.allowClose = true; window.close();
    }
  }, 0);
});

/* ---------------- Projects ----------------
   Several folders can be open at once. Each project keeps its own editor layout and tabs, file tree, git status,
   sprint board and terminals. Switching hides the other projects' terminals but never stops them. */
const PROJECT_COLORS = ['#6EA8FE', '#62D2C4', '#F2B33D', '#C9A7FF', '#F28F6B', '#A3D9A5', '#F57EB6', '#7FB8FF'];
function makeProject(folder) {
  const used = new Set(S.projects.map(p => p.color));
  const p = { folder, name: F.path.basename(folder) || folder, color: PROJECT_COLORS.find(c => !used.has(c)) || PROJECT_COLORS[S.projects.length % PROJECT_COLORS.length],
    terms: [], snapshot: null, expanded: new Set(), restored: false, git: null };
  S.projects.push(p);
  return p;
}
function snapshotEditors() {
  return {
    layout: S.layout, termFocus: S.termFocus, activeGroup: S.activeGroup,
    activeTerm: S.activeTerm ? S.activeTerm.id : null,
    groups: S.groups.map(g => {
      if (g.active && !isBoard(g.active) && g.editor.getModel()) g.views.set(g.active, g.editor.saveViewState());
      return { tabs: [...g.tabs], active: g.active, views: new Map(g.views) };
    })
  };
}
async function openDefaultFiles() {
  try {
    const items = (await readDirCached(S.folder)).filter(x => !x.dir);
    const pref = ['README.md', 'package.json', 'main.py', 'index.js', 'main.go', 'Cargo.toml', 'Makefile'];
    const picks = [...pref.map(n => items.find(x => x.name === n)).filter(Boolean), ...items].map(x => x.path);
    const uniq = [...new Set(picks)].slice(0, S.groups.length);
    for (let i = 0; i < uniq.length; i++) await openFile(uniq[i], i, false);
  } catch {}
}
// Put a project's editors back. Models are kept, so unsaved edits in other projects survive switching.
async function applyEditors(sess) {
  for (const g of S.groups) {
    if (ForgeBoard.mountedIn === g) ForgeBoard.unmount(g);
    g.el.classList.remove('board-on');
    g.tabs = []; g.active = null; g.views = new Map();
    g.editor.setModel(null); g.empty.classList.remove('hidden'); g.crumbs.textContent = '';
  }
  const n = sess && sess.groups && sess.groups.length ? sess.groups.length : 2;
  setLayout(n);
  if (sess && sess.groups) {
    for (let i = 0; i < S.groups.length; i++) {
      const sg = sess.groups[i], g = S.groups[i];
      if (!sg) continue;
      if (sg.views instanceof Map) g.views = new Map(sg.views);
      for (const p of sg.tabs || []) { const d = await getDoc(p); if (d && !g.tabs.includes(p)) g.tabs.push(p); }
      const act = sg.active && g.tabs.includes(sg.active) ? sg.active : g.tabs[0];
      if (act) showTab(g, act);
    }
    setActiveGroup(Math.min(sess.activeGroup || 0, S.groups.length - 1), false);
  } else {
    await openDefaultFiles();
    setActiveGroup(0, false);
  }
  S.groups.forEach(renderTabs);
  renderOpenEditors(); renderTreeHighlight(); updateStatus();
}
// Start a project's terminals from what was saved: same folders, names, colours and output; Claude sessions resume
async function restoreTerminals(p, session, { hidden = false, defaultCount = 1 } = {}) {
  const prevTerms = S.terms, prevActive = S.activeTerm;
  S.terms = p.terms;
  const saved = session && session.terms && session.terms.length ? session.terms.slice(0, 16) : Array.from({ length: defaultCount }, () => ({ cwd: p.folder }));
  const restoredAt = session && session.savedAt;
  let waiting = 0;
  for (const st0 of saved) {
    const opts = { id: st0.id, cwd: st0.cwd || p.folder, name: st0.name, color: st0.color, focus: false, restoredAt };
    const c = st0.claude;
    if (c && c.active && S.restoreClaude) {
      if (c.sessionId) {
        const info = await F.claude.sessionInfo(opts.cwd, c.sessionId).catch(() => null);
        // A session with no messages yet has no file to resume; start it again under the same id
        opts.command = info ? `claude --resume ${c.sessionId}` : `claude --session-id ${c.sessionId}`;
        opts.claude = { sessionId: c.sessionId, active: true, title: c.title || (info && info.title) || '' };
      } else opts.command = 'claude --continue';
    } else {
      if (st0.id) opts.buffer = await F.term.loadBuffer(st0.id);
      if (c && c.sessionId) { opts.claude = { sessionId: c.sessionId, active: false, resumable: true, title: c.title || '' }; if (c.active) waiting++; }
    }
    const t = await newTerminal(opts);
    if (t && hidden) t.el.classList.add('hidden');
    if (t && opts.claude && opts.claude.active && opts.claude.sessionId) markClaude(opts.claude.sessionId, { cwd: t.cwd, title: opts.claude.title, status: 'running', termId: t.id });
  }
  p.restored = true;
  if (hidden) {
    S.terms = prevTerms; S.activeTerm = prevActive;
    allTerms().forEach(x => x.el.classList.toggle('active', x === prevActive));
  }
  return waiting;
}
async function switchProject(folder, { firstBoot = false } = {}) {
  if (!folder || S.switching) return;
  const cur = currentProject();
  if (cur && cur.folder === folder) return;
  S.switching = true;
  try {
    if (cur) {
      cur.snapshot = snapshotEditors();
      cur.expanded = S.expanded;
      // Hide, don't stop: the terminals keep running in the background
      $('#terms').classList.remove('zoomed');
      cur.terms.forEach(t => { t.el.classList.add('hidden'); t.el.classList.remove('zoom'); });
    }
    const p = S.projects.find(x => x.folder === folder) || makeProject(folder);
    S.folder = folder; S.terms = p.terms; S.activeTerm = null; S.expanded = p.expanded;
    S.dirCache.clear(); S.files = []; S.filesAt = 0; S.git = p.git;
    renderProjects();
    await ForgeBoard.load(folder);
    const sess = p.snapshot || S.sessionsAll[folder] || null;
    await applyEditors(sess);
    p.terms.forEach(t => t.el.classList.remove('hidden'));
    if (!p.restored) await restoreTerminals(p, S.sessionsAll[folder], { defaultCount: firstBoot && S.projects.length === 1 ? 2 : 1 });
    const a = sess && sess.activeTerm && p.terms.find(t => t.id === sess.activeTerm);
    S.activeTerm = null; setActiveTerm(a || p.terms[0] || null);
    setTermFocus(!!(sess && sess.termFocus));
    renderTree(); refreshGit(); updateTitle(); renderTermLists(); renderClaudeList();
    persist();
  } finally { S.switching = false; }
}
async function closeProject(p) {
  if (!p) return;
  if (S.projects.length === 1) { toast('This is the only open project. Open another one first, then close this one.', 4000); return; }
  const busy = p.terms.filter(t => (t.proc && t.proc !== t.shell) || (t.claude && t.claude.active));
  const dirty = [...S.docs.values()].filter(d => isDirty(d) && d.path.startsWith(p.folder + F.path.sep));
  const notes = [];
  if (busy.length) notes.push(`${busy.length} terminal${busy.length === 1 ? ' is' : 's are'} still running (${[...new Set(busy.map(termLabel))].join(', ')}) and will be stopped. Claude sessions stay in the Claude Sessions list so you can resume them.`);
  if (dirty.length) notes.push(`${dirty.length} file${dirty.length === 1 ? ' has' : 's have'} unsaved changes that will be lost: ${dirty.map(d => displayName(d.path)).join(', ')}.`);
  if (notes.length && !confirm(`Close ${p.name}?\n\n${notes.join('\n\n')}`)) return;
  if (p.folder === S.folder) {
    const i = S.projects.indexOf(p);
    await switchProject((S.projects[i + 1] || S.projects[i - 1]).folder);
  }
  // Remember it so reopening brings back its tabs and terminals (and resumes its Claude sessions)
  S.sessionsAll[p.folder] = sessionFor(p);
  [...p.terms].forEach(t => closeTerminal(t));
  S.sessionsAll[p.folder].savedAt = Date.now();
  for (const d of [...S.docs.values()]) {
    if (d.path.startsWith(p.folder + F.path.sep) && !S.groups.some(g => g.tabs.includes(d.path))) { if (d.model) d.model.dispose(); S.docs.delete(d.path); }
  }
  S.projects.splice(S.projects.indexOf(p), 1);
  renderProjects(); renderClaudeList(); persist();
}
function cycleProject(d) {
  const i = S.projects.findIndex(p => p.folder === S.folder);
  if (S.projects.length > 1) switchProject(S.projects[(i + d + S.projects.length) % S.projects.length].folder);
}
function projectActivity(p) {
  const running = p.terms.filter(t => t.proc && t.proc !== t.shell && !(t.claude && t.claude.active));
  const claude = p.terms.filter(t => t.claude && t.claude.active);
  return { running, claude };
}
function renderProjects() {
  const bar = $('#projects');
  if (!bar) return;
  const branchIcon = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10a6 6 0 0 1-6 6H6"/></svg>';
  const tabs = S.projects.map((p, i) => {
    const on = p.folder === S.folder;
    const { running, claude } = projectActivity(p);
    const bits = [];
    if (running.length) bits.push(`${running.length} running (${[...new Set(running.map(t => t.proc))].join(', ')})`);
    if (claude.length) bits.push(`${claude.length} Claude session${claude.length === 1 ? '' : 's'}`);
    const close = h('span', { class: 'pclose', role: 'button', tabindex: '-1', 'aria-label': `Close project ${p.name}`, title: 'Close project', html: ICON.close,
      onclick: (e) => { e.stopPropagation(); closeProject(p); } });
    return h('button', {
      type: 'button', role: 'tab', class: `ptab${on ? ' on' : ''}`, 'aria-selected': on,
      title: `${tilde(p.folder)}\n${p.terms.length} terminal${p.terms.length === 1 ? '' : 's'}${bits.length ? ' · ' + bits.join(' · ') : ''}${i < 9 ? `\nCtrl+Alt+${i + 1}` : ''}`,
      onclick: () => switchProject(p.folder), onauxclick: (e) => { if (e.button === 1) closeProject(p); }
    },
      h('span', { class: 'dot', style: `background:${p.color}` }),
      h('span', { class: 'pname' }, p.name),
      p.git && p.git.branch ? h('span', { class: 'pbranch' }, h('span', { html: branchIcon }), p.git.branch + (p.git.dirty ? '*' : '')) : null,
      running.length ? h('span', { class: 'pbusy', title: running.map(t => `${termLabel(t)}: ${t.proc}`).join('\n') }, h('span', { class: 'pulse' }), String(running.length)) : null,
      claude.length ? h('span', { class: 'pclaude', title: `${claude.length} Claude session${claude.length === 1 ? '' : 's'} running` }, h('span', { html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>' }), String(claude.length)) : null,
      close);
  });
  bar.replaceChildren(...tabs,
    h('button', { type: 'button', class: 'ptab-add', 'aria-label': 'Open another project', title: 'Open another project (Ctrl+O)', html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', onclick: () => openFolder() }),
    h('span', { class: 'grow' }),
    h('button', { type: 'button', class: 'ptab-switch', title: 'Switch project (Ctrl+Alt+P)', onclick: pickProject }, 'Switch project', h('kbd', null, 'Ctrl Alt P')));
}
async function pickProject() {
  const items = S.projects.map((p, i) => {
    const { running, claude } = projectActivity(p);
    const bits = [`${p.terms.length} terminal${p.terms.length === 1 ? '' : 's'}`];
    if (running.length) bits.push(`${running.length} running`);
    if (claude.length) bits.push(`${claude.length} Claude`);
    return Object.assign({ label: p.name, detail: `${tilde(p.folder)} · ${bits.join(' · ')}`, group: 'Open projects', run: () => switchProject(p.folder) },
      p.folder === S.folder ? { tag: 'CURRENT', tagClass: 'run' } : i < 9 ? { tag: `⌃⌥${i + 1}` } : {});
  });
  const recent = Object.values(S.sessionsAll).filter(x => x.folder && !S.projects.some(p => p.folder === x.folder))
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)).slice(0, 15);
  for (const r of recent) items.push({ label: F.path.basename(r.folder), detail: `${tilde(r.folder)} · ${ago(r.savedAt)}`, group: 'Recent', run: () => switchProject(r.folder) });
  items.push({ label: 'Open folder…', detail: 'add another project', group: 'More', run: () => openFolder() });
  openPicker({ placeholder: 'Switch project  ·  terminals in other projects keep running', items });
}
setInterval(async () => {
  if (!S.booted) return;
  for (const p of S.projects) if (p.folder !== S.folder) { try { p.git = await F.gitInfo(p.folder); } catch {} }
  renderProjects();
}, 15000);

/* ---------------- Boot ---------------- */
require.config({ paths: { vs: '../node_modules/monaco-editor/min/vs' } });
window.MonacoEnvironment = { getWorkerUrl: () => '../node_modules/monaco-editor/min/vs/base/worker/workerMain.js' };

(async function boot() {
  const init = await F.initial();
  S.home = init.home;
  if (init.shellKind) SH.kind = init.shellKind;
  const st = init.state || {};
  // Theme first, so the window never flashes the wrong colours
  await loadThemes();
  S.themeId = st.theme || 'forge-dark';
  applyTheme(S.themeId, { preview: true });
  S.restoreClaude = st.restoreClaude !== false;
  S.claudeReg = st.claudeSessions || {};
  S.sessionsAll = st.sessions || {};
  if (st.session && st.session.folder && !S.sessionsAll[st.session.folder]) S.sessionsAll[st.session.folder] = st.session;
  if (st.panelH) document.documentElement.style.setProperty('--panel-h', st.panelH + 'px');
  if (st.sidebarW) document.documentElement.style.setProperty('--sidebar-w', st.sidebarW + 'px');
  if (st.sidebarHidden) toggleSidebar();
  try { await Promise.all([document.fonts.load('13px "JetBrains Mono"'), document.fonts.load('500 13px "JetBrains Mono"'), document.fonts.load('13px Inter')]); } catch {}

  await new Promise(res => require(['vs/editor/editor.main'], res));
  applyTheme(S.themeId, { preview: true });
  // Without a project-wide TS server, import resolution errors are noise; keep syntax errors only
  for (const d of [monaco.languages.typescript.typescriptDefaults, monaco.languages.typescript.javascriptDefaults]) {
    d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
    d.setCompilerOptions({ target: monaco.languages.typescript.ScriptTarget.ESNext, module: monaco.languages.typescript.ModuleKind.ESNext, allowJs: true, jsx: monaco.languages.typescript.JsxEmit.React, allowNonTsExtensions: true });
  }
  ForgeBoard.registerEditorLinks();

  // Fill in titles for sessions saved before their first message was written
  for (const e of Object.values(S.claudeReg)) {
    if (!e.title && e.cwd && e.status !== 'closed') F.claude.sessionInfo(e.cwd, e.id).then(info => { if (info && info.title) { e.title = info.title; renderClaudeList(); persist(); } }).catch(() => {});
  }
  // Anything that was "running" belonged to the previous run of Forge; it is now waiting to be reopened
  for (const e of Object.values(S.claudeReg)) if (e.status === 'running') { e.status = 'open'; e.termId = null; }

  // Projects: every folder that was open last time, plus the one Forge was launched with
  const wanted = [...new Set([...(st.openProjects && st.openProjects.length ? st.openProjects : []), init.folder].filter(Boolean))];
  const ok = await Promise.all(wanted.map(f => F.readDir(f).then(() => true).catch(() => false)));
  const folders = wanted.filter((f, i) => ok[i]);
  if (!folders.includes(init.folder)) folders.push(init.folder);
  folders.forEach(makeProject);
  // Background projects come back too (hidden), so their dev servers' shells and Claude sessions are ready when you switch
  let waiting = 0;
  for (const p of S.projects) if (p.folder !== init.folder) waiting += await restoreTerminals(p, S.sessionsAll[p.folder], { hidden: true });
  await switchProject(init.folder, { firstBoot: true });
  if (!S.sessionsAll[init.folder] && st.termFocus) setTermFocus(true);
  updateStatus();
  S.booted = true;
  F.term.pruneBuffers(Object.values(S.sessionsAll).flatMap(x => (x.terms || []).map(t => t.id)).concat(allTerms().map(t => t.id)));
  renderTermLists();
  persist();
  const open = Object.values(S.claudeReg).filter(e => e.status === 'open').length;
  if (waiting || (!S.restoreClaude && open)) toast(`${open} Claude session${open === 1 ? '' : 's'} weren't closed. Pick one under Claude Sessions to carry on.`, 6000);
  setInterval(refreshGit, 10000);
  for (const p of S.projects) if (p.folder !== S.folder) F.gitInfo(p.folder).then(g => { p.git = g; renderProjects(); }).catch(() => {});
  activeGroup().editor.focus();
})();
