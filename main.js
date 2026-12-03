'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

let pty;
try {
  pty = require('@homebridge/node-pty-prebuilt-multiarch');
} catch (e) {
  console.error('Failed to load node-pty:', e);
}

const STATE_FILE = () => path.join(app.getPath('userData'), 'state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8')); } catch { return {}; }
}
function saveState(patch) {
  const s = Object.assign(loadState(), patch);
  try {
    fs.mkdirSync(path.dirname(STATE_FILE()), { recursive: true });
    fs.writeFileSync(STATE_FILE(), JSON.stringify(s, null, 2));
  } catch (e) { console.error(e); }
}

function initialFolder() {
  const args = process.argv.slice(app.isPackaged ? 1 : 2).filter(a => !a.startsWith('-'));
  for (const a of args) {
    const p = path.resolve(a);
    try { if (fs.statSync(p).isDirectory()) return p; } catch {}
  }
  const last = loadState().folder;
  if (last && fs.existsSync(last)) return last;
  return os.homedir();
}

let win;
const terms = new Map();
const IS_WIN = process.platform === 'win32';
// Windows: PowerShell 7 if it's installed, otherwise the built-in Windows PowerShell
let defaultShell = null;
function findDefaultShell() {
  if (defaultShell) return defaultShell;
  if (!IS_WIN) { defaultShell = { path: process.env.SHELL || '/bin/bash', kind: 'bash' }; return defaultShell; }
  const dirs = (process.env.PATH || '').split(';').filter(Boolean);
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const cands = [path.join(pf, 'PowerShell', '7', 'pwsh.exe'), ...dirs.map(d => path.join(d, 'pwsh.exe'))];
  const pwsh = cands.find(c => { try { return fs.statSync(c).isFile(); } catch { return false; } });
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  defaultShell = { path: pwsh || path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), kind: 'powershell' };
  return defaultShell;
}
const shellKindOf = (p) => /pwsh|powershell/i.test(p) ? 'powershell' : /(^|[\\/])cmd(\.exe)?$/i.test(p) ? 'cmd' : 'bash';
const exeName = (p) => path.basename(p).replace(/\.(exe|cmd|bat|com)$/i, '');

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    width: st.width || 1440,
    height: st.height || 900,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#0B0D11',
    title: 'Forge',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('resize', () => {
    const [w, h] = win.getSize();
    saveState({ width: w, height: h });
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('forge-ticket:')) { win.webContents.send('board:openTicket', url.slice(13)); return { action: 'deny' }; }
    shell.openExternal(url);
    return { action: 'deny' };
  });
  // Windows sends this when the user logs off or shuts down
  win.on('session-end', () => { try { win.webContents.send('app:flush'); } catch {} });
  win.on('closed', () => {
    for (const t of terms.values()) { try { t.kill(); } catch {} }
    terms.clear();
    win = null;
  });
}

// ---------- Workspace / file system ----------
ipcMain.handle('ws:initial', () => ({ folder: initialFolder(), state: loadState(), home: os.homedir(), sep: path.sep, platform: process.platform, shellKind: findDefaultShell().kind }));
ipcMain.handle('ws:openFolderDialog', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});
ipcMain.handle('ws:openFileDialog', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('ws:saveAsDialog', async (_e, def) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: def });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('ws:setState', (_e, patch) => { saveState(patch); return true; });

ipcMain.handle('fs:readDir', async (_e, dir) => {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  return entries
    .filter(d => d.name !== '.git')
    .map(d => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() }))
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
});
ipcMain.handle('fs:readFile', async (_e, p) => {
  const st = await fs.promises.stat(p);
  if (st.size > 20 * 1024 * 1024) throw new Error('File is larger than 20 MB');
  const buf = await fs.promises.readFile(p);
  if (buf.subarray(0, 8000).includes(0)) return { binary: true, text: '' };
  return { binary: false, text: buf.toString('utf8') };
});
// Images shown in the Markdown reading view, returned as data: URLs (SVG in <img> can't run scripts)
const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif' };
ipcMain.handle('fs:readImage', async (_e, p) => {
  const mime = IMG_MIME[path.extname(p).slice(1).toLowerCase()];
  if (!mime) throw new Error('Not an image file');
  const st = await fs.promises.stat(p);
  if (st.size > 15 * 1024 * 1024) throw new Error('Image is larger than 15 MB');
  return `data:${mime};base64,${(await fs.promises.readFile(p)).toString('base64')}`;
});
// Which of these paths exist (for clickable file paths in terminals)
ipcMain.handle('fs:whichExist', async (_e, list) => {
  const out = [];
  await Promise.all((list || []).slice(0, 64).map(async (p) => {
    try { const st = await fs.promises.stat(p); out.push({ path: p, dir: st.isDirectory() }); } catch {}
  }));
  return out;
});
ipcMain.handle('fs:writeFile', async (_e, p, text) => {
  await fs.promises.writeFile(p, text, 'utf8');
  return true;
});
ipcMain.handle('fs:listFiles', async (_e, root) => {
  // Bounded recursive walk for quick-open
  const out = [];
  const skip = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.cache', '.venv', 'venv', '__pycache__', '.next', 'target']);
  const stack = [[root, 0]];
  while (stack.length && out.length < 20000) {
    const [dir, depth] = stack.pop();
    let ents;
    try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const d of ents) {
      if (d.name.startsWith('.') && d.name !== '.env' && d.isDirectory()) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (!skip.has(d.name) && depth < 12) stack.push([p, depth + 1]); }
      else out.push(p);
    }
  }
  return out;
});
ipcMain.handle('git:info', (_e, cwd) => new Promise(resolve => {
  execFile('git', ['status', '--porcelain=v1', '-b'], { cwd, timeout: 4000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
    if (err) return resolve(null);
    const lines = stdout.split('\n').filter(Boolean);
    let branch = '';
    const files = {};
    for (const l of lines) {
      if (l.startsWith('## ')) { branch = l.slice(3).split('...')[0].replace('No commits yet on ', ''); continue; }
      const code = l.slice(0, 2);
      let f = l.slice(3);
      if (f.includes(' -> ')) f = f.split(' -> ')[1];
      f = f.replace(/^"|"$/g, '');
      files[path.join(cwd, f)] = code.includes('?') ? 'U' : code.includes('A') ? 'A' : code.includes('D') ? 'D' : 'M';
    }
    resolve({ branch, files, dirty: Object.keys(files).length > 0 });
  });
}));

// ---------- Terminals ----------
let nextTermId = 1;
ipcMain.handle('term:create', (e, opts) => {
  if (!pty) throw new Error('Terminal backend (node-pty) failed to load');
  const id = nextTermId++;
  const shellPath = opts.shell || findDefaultShell().path;
  const args = opts.args || (IS_WIN && shellKindOf(shellPath) === 'powershell' ? ['-NoLogo'] : []);
  const p = pty.spawn(shellPath, args, {
    useConpty: IS_WIN ? true : undefined,
    name: 'xterm-256color',
    cols: opts.cols || 80,
    rows: opts.rows || 24,
    cwd: opts.cwd && fs.existsSync(opts.cwd) ? opts.cwd : os.homedir(),
    env: Object.assign({}, process.env, { TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'Forge' })
  });
  terms.set(id, p);
  const wc = e.sender;
  p.onData(d => { if (!wc.isDestroyed()) wc.send('term:data', id, d); });
  p.onExit(({ exitCode }) => {
    terms.delete(id);
    if (!wc.isDestroyed()) wc.send('term:exit', id, exitCode);
  });
  return { id, pid: p.pid, shell: exeName(shellPath), kind: shellKindOf(shellPath) };
});
ipcMain.on('term:write', (_e, id, data) => { const t = terms.get(id); if (t) t.write(data); });
ipcMain.on('term:resize', (_e, id, cols, rows) => {
  const t = terms.get(id);
  if (t && cols > 0 && rows > 0) { try { t.resize(cols, rows); } catch {} }
});
ipcMain.on('term:kill', (_e, id) => { const t = terms.get(id); if (t) { try { t.kill(); } catch {} terms.delete(id); } });
ipcMain.handle('term:cwd', (_e, id) => {
  const t = terms.get(id);
  if (!t) return null;
  try { return fs.readlinkSync(`/proc/${t.pid}/cwd`); } catch { return null; }
});
// Foreground process of a terminal: its name, full command line and start time (used for labels and Claude detection)
let bootTimeMs = null;
function procStartMs(pid) {
  try {
    if (bootTimeMs == null) {
      const m = /btime (\d+)/.exec(fs.readFileSync('/proc/stat', 'utf8'));
      bootTimeMs = m ? Number(m[1]) * 1000 : 0;
    }
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return bootTimeMs + (Number(f[19]) / 100) * 1000; // field 22 = starttime in clock ticks (USER_HZ = 100 on Linux)
  } catch { return null; }
}
let winProcs = { at: 0, list: null, pending: null };
function windowsProcesses() {
  if (winProcs.list && Date.now() - winProcs.at < 2500) return Promise.resolve(winProcs.list);
  if (winProcs.pending) return winProcs.pending;
  const script = "Get-CimInstance Win32_Process | ForEach-Object { \"{0}`t{1}`t{2}`t{3}`t{4}\" -f $_.ProcessId, $_.ParentProcessId, $_.Name, $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 }), ($_.CommandLine -replace '[\\t\\r\\n]', ' ') }";
  winProcs.pending = new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 10000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, out) => {
      const list = [];
      if (!err) for (const line of String(out).split(/\r?\n/)) {
        const [pid, ppid, name, ft, cmd] = line.split('\t');
        if (!pid || isNaN(pid)) continue;
        list.push({ pid: Number(pid), ppid: Number(ppid), name: name || '', startMs: Number(ft) ? Number(ft) / 10000 - 11644473600000 : null, cmd: cmd || '' });
      }
      winProcs = { at: Date.now(), list, pending: null };
      resolve(list);
    });
  });
  return winProcs.pending;
}
// The program a Windows terminal is running: the newest command started by its shell (so Claude stays "Claude"
// while it runs git or tests), looking through cmd.exe wrappers such as claude.cmd. Console hosts are ignored.
async function windowsForeground(shellPid) {
  const list = await windowsProcesses();
  const kids = (pid) => list.filter(p => p.ppid === pid && !/^(conhost|OpenConsole)\.exe$/i.test(p.name)).sort((a, b) => (b.startMs || 0) - (a.startMs || 0));
  let cur = kids(shellPid)[0];
  if (!cur) return null;
  for (let i = 0; i < 4 && /^cmd\.exe$/i.test(cur.name); i++) { const next = kids(cur.pid)[0]; if (!next) break; cur = next; }
  return { comm: exeName(cur.name), cmdline: cur.cmd, pid: cur.pid, startMs: cur.startMs, shellPid };
}
ipcMain.handle('term:process', async (_e, id) => {
  const t = terms.get(id);
  if (!t) return null;
  if (IS_WIN) { try { return await windowsForeground(t.pid); } catch { return null; } }
  try {
    const stat = fs.readFileSync(`/proc/${t.pid}/stat`, 'utf8');
    const tpgid = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[5];
    if (!tpgid || tpgid === '-1') return null;
    const comm = fs.readFileSync(`/proc/${tpgid}/comm`, 'utf8').trim();
    let cmdline = '';
    try { cmdline = fs.readFileSync(`/proc/${tpgid}/cmdline`, 'utf8').split('\0').filter(Boolean).join(' '); } catch {}
    return { comm, cmdline, pid: Number(tpgid), startMs: procStartMs(tpgid), shellPid: t.pid };
  } catch {}
  return null;
});

// ---------- Terminal scrollback persistence ----------
const BUF_DIR = () => path.join(app.getPath('userData'), 'terminals');
const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '');
ipcMain.handle('term:saveBuffers', async (_e, bufs) => {
  await fs.promises.mkdir(BUF_DIR(), { recursive: true });
  for (const [id, data] of Object.entries(bufs || {})) {
    await fs.promises.writeFile(path.join(BUF_DIR(), safeId(id) + '.ansi'), String(data).slice(-1500000));
  }
  return true;
});
ipcMain.handle('term:loadBuffer', async (_e, id) => {
  try { return await fs.promises.readFile(path.join(BUF_DIR(), safeId(id) + '.ansi'), 'utf8'); } catch { return ''; }
});
ipcMain.handle('term:pruneBuffers', async (_e, keep) => {
  const keepSet = new Set((keep || []).map(safeId));
  try {
    for (const f of await fs.promises.readdir(BUF_DIR())) {
      if (f.endsWith('.ansi') && !keepSet.has(f.slice(0, -5))) await fs.promises.unlink(path.join(BUF_DIR(), f)).catch(() => {});
    }
  } catch {}
  return true;
});
// Synchronous save used while the window is closing (normal quit, logout, shutdown, reboot)
ipcMain.on('ws:flushSync', (e, patch, bufs) => {
  try {
    if (patch) saveState(patch);
    if (bufs) {
      fs.mkdirSync(BUF_DIR(), { recursive: true });
      for (const [id, data] of Object.entries(bufs)) fs.writeFileSync(path.join(BUF_DIR(), safeId(id) + '.ansi'), String(data).slice(-1500000));
    }
  } catch (err) { console.error(err); }
  e.returnValue = true;
});

// ---------- Claude Code sessions ----------
// Claude Code keeps each conversation as <config>/projects/<encoded cwd>/<session-id>.jsonl
const claudeProjectsDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readHead(file, bytes = 262144) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally { await fh.close(); }
}
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(c => (c && c.type === 'text' ? c.text : '')).join(' ');
  return '';
}
async function sessionInfo(file) {
  const st = await fs.promises.stat(file);
  const id = path.basename(file, '.jsonl');
  let title = '', cwd = '', created = null, count = 0;
  try {
    const head = await readHead(file);
    for (const line of head.split('\n')) {
      if (!line.trim()) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (!cwd && o.cwd) cwd = o.cwd;
      if (!created && o.timestamp) created = Date.parse(o.timestamp) || null;
      if (o.type === 'summary' && o.summary && !title) title = o.summary;
      if (o.type === 'user' && o.message && !o.isMeta) {
        const t = textOf(o.message.content).trim();
        if (t && !t.startsWith('<') && !t.startsWith('Caveat:')) { count++; if (!title) title = t; }
      }
    }
  } catch {}
  return { id, file, title: title.replace(/\s+/g, ' ').slice(0, 120), cwd, mtime: st.mtimeMs, created, size: st.size, prompts: count };
}
async function sessionFilesFor(cwd) {
  const root = claudeProjectsDir();
  const out = [];
  const enc = path.join(root, cwd.replace(/[^A-Za-z0-9]/g, '-'));
  const dirs = [];
  if (fs.existsSync(enc)) dirs.push(enc);
  else {
    // Unknown encoding: look through every project folder and match on the cwd recorded inside the files
    try { for (const d of (await fs.promises.readdir(root)).slice(0, 400)) dirs.push(path.join(root, d)); } catch {}
  }
  for (const d of dirs) {
    let files; try { files = await fs.promises.readdir(d); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.jsonl') || !UUID_RE.test(f.slice(0, -6))) continue;
      const full = path.join(d, f);
      if (d !== enc) {
        try { if (!(await readHead(full, 8192)).includes(JSON.stringify(cwd).slice(1, -1))) continue; } catch { continue; }
      }
      out.push(full);
    }
  }
  return out;
}
ipcMain.handle('claude:listSessions', async (_e, cwd, limit = 60) => {
  const files = await sessionFilesFor(cwd);
  const infos = [];
  for (const f of files) { try { infos.push(await sessionInfo(f)); } catch {} }
  return infos.sort((a, b) => b.mtime - a.mtime).slice(0, limit);
});
ipcMain.handle('claude:findSession', async (_e, cwd, sinceMs, exclude) => {
  const ex = new Set(exclude || []);
  let best = null;
  for (const f of await sessionFilesFor(cwd)) {
    const id = path.basename(f, '.jsonl');
    if (ex.has(id)) continue;
    try {
      const st = await fs.promises.stat(f);
      if (st.mtimeMs >= (sinceMs || 0) - 5000 && (!best || st.mtimeMs > best.mtime)) best = { id, mtime: st.mtimeMs };
    } catch {}
  }
  return best ? best.id : null;
});
ipcMain.handle('claude:sessionInfo', async (_e, cwd, id) => {
  for (const f of await sessionFilesFor(cwd)) if (path.basename(f, '.jsonl') === id) return sessionInfo(f);
  return null;
});

// ---------- Sprint board (stored in the project so it travels with git) ----------
const boardFile = (folder) => path.join(folder, '.forge', 'board.json');
ipcMain.handle('board:load', async (_e, folder) => {
  try { return await fs.promises.readFile(boardFile(folder), 'utf8'); } catch { return null; }
});
ipcMain.handle('board:save', async (_e, folder, json) => {
  const f = boardFile(folder);
  await fs.promises.mkdir(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  await fs.promises.writeFile(tmp, json, 'utf8');
  await fs.promises.rename(tmp, f);
  return true;
});
let watchedBoard = null;
ipcMain.handle('board:watch', (e, folder) => {
  if (watchedBoard) fs.unwatchFile(watchedBoard);
  watchedBoard = boardFile(folder);
  const wc = e.sender;
  fs.watchFile(watchedBoard, { interval: 1000 }, (cur, prev) => {
    if (cur.mtimeMs !== prev.mtimeMs && !wc.isDestroyed()) wc.send('board:changed');
  });
  return true;
});
const git = (cwd, args, opts = {}) => new Promise(resolve => {
  execFile('git', args, Object.assign({ cwd, timeout: 15000, maxBuffer: 32 * 1024 * 1024 }, opts), (err, stdout, stderr) => {
    resolve({ ok: !err, code: err ? err.code : 0, stdout: stdout || '', stderr: (stderr || (err && err.message) || '').trim() });
  });
});
ipcMain.handle('git:branches', async (_e, cwd) => {
  const r = await git(cwd, ['branch', '--format=%(refname:short)']);
  const cur = await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return { ok: r.ok, branches: r.stdout.split('\n').filter(Boolean), current: cur.ok ? cur.stdout.trim() : '' };
});
ipcMain.handle('git:switch', async (_e, cwd, name, create) => {
  const chk = await git(cwd, ['check-ref-format', '--branch', name]);
  if (!chk.ok) return { ok: false, error: `"${name}" isn't a valid branch name` };
  const r = await git(cwd, create ? ['switch', '-c', name] : ['switch', name]);
  return r.ok ? { ok: true } : { ok: false, error: r.stderr.split('\n').filter(l => !/^hint:/.test(l)).join(' ').replace(/^error: /, '') };
});
ipcMain.handle('git:user', async (_e, cwd) => {
  const r = await git(cwd, ['config', 'user.name']);
  return r.ok ? r.stdout.trim() : (os.userInfo().username || '');
});
// Every commit and line of code that mentions a ticket key (e.g. FRG-12)
ipcMain.handle('board:refs', async (_e, cwd, key) => {
  const out = {};
  if (!/^[A-Z][A-Z0-9]{0,9}$/.test(key)) return out;
  const re = new RegExp(`\\b${key}-\\d+\\b`, 'g');
  const add = (k, kind, item) => { (out[k] || (out[k] = { commits: [], code: [] }))[kind].push(item); };
  const log = await git(cwd, ['log', '--all', '-n', '3000', '--date=short', '--pretty=format:%H%x1f%h%x1f%an%x1f%ad%x1f%s']);
  if (log.ok) {
    for (const line of log.stdout.split('\n')) {
      const [hash, short, author, date, subject] = line.split('\x1f');
      if (!subject) continue;
      for (const k of new Set(subject.match(re) || [])) add(k, 'commits', { hash, short, author, date, subject });
    }
  }
  const grep = await git(cwd, ['grep', '-n', '-I', '--untracked', '-E', `${key}-[0-9]+`, '--', '.', ':(exclude).forge']);
  if (grep.ok) {
    for (const line of grep.stdout.split('\n').slice(0, 5000)) {
      const m = /^(.*?):(\d+):(.*)$/.exec(line);
      if (!m) continue;
      for (const k of new Set(m[3].match(re) || [])) add(k, 'code', { file: path.join(cwd, m[1]), rel: m[1], line: Number(m[2]), text: m[3].trim().slice(0, 160) });
    }
  }
  return out;
});

// ---------- User themes ----------
const THEME_DIR = () => path.join(app.getPath('userData'), 'themes');
ipcMain.handle('themes:loadUser', async () => {
  const out = [];
  try {
    for (const f of await fs.promises.readdir(THEME_DIR())) {
      if (!f.endsWith('.json')) continue;
      try {
        const t = JSON.parse(await fs.promises.readFile(path.join(THEME_DIR(), f), 'utf8'));
        if (t && typeof t === 'object') out.push(Object.assign(t, { id: 'user:' + f.slice(0, -5), custom: true, file: f }));
      } catch (e) { out.push({ id: 'user:' + f.slice(0, -5), name: f + ' (invalid JSON)', invalid: true, error: e.message }); }
    }
  } catch {}
  return out;
});
ipcMain.handle('themes:openFolder', async () => {
  const dir = THEME_DIR();
  fs.mkdirSync(dir, { recursive: true });
  const readme = path.join(dir, 'README.md');
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(readme, [
      '# Forge custom themes', '',
      'Put one `.json` file per theme in this folder, then run **Preferences: Color Theme** (Ctrl+K Ctrl+T) in Forge.',
      'Any field you leave out is taken from the theme named in `extends` (forge-dark, forge-light, midnight,',
      'solarized-dark, solarized-light, high-contrast).', '',
      '```json',
      JSON.stringify({
        name: 'My Theme', type: 'dark', extends: 'forge-dark',
        ui: { bg1: '#101418', accent: '#FF8A65', accentHover: '#FFA182', onAccent: '#101418' },
        syntax: { kw: '#FF8A65', str: '#A5D6A7', fn: '#81D4FA' },
        terminal: ['#1C2029', '#F28F6B', '#A3D9A5', '#F2B33D', '#7FB8FF', '#C9A7FF', '#62D2C4', '#D6DAE1',
          '#6E7789', '#FFAB8C', '#BDE8BE', '#FFCB66', '#A5CCFF', '#DCC4FF', '#8AE3D8', '#FFFFFF']
      }, null, 2),
      '```', '',
      'ui keys: bg0 bg1 bg2 bg3 hover panel line line2 line3 lineSoft text text2 muted accent accentHover accentSoft',
      'accentText onAccent seg sel scroll warn ok danger teal overlay shadow',
      'syntax keys: kw str num cm ty fn pn id tag attr re lineNo lineHi editorSel',
      'terminal: 16 ANSI colours (black red green yellow blue magenta cyan white, then the bright versions)', ''
    ].join('\n'));
  }
  await shell.openPath(dir);
  return dir;
});

// Save everything before the session ends (logout, shutdown, reboot, or a plain SIGTERM)
function flushAndQuit() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('app:flush');
    setTimeout(() => app.quit(), 700);
  } else app.quit();
}
process.on('SIGTERM', flushAndQuit);
if (!IS_WIN) process.on('SIGHUP', flushAndQuit);

// One Forge at a time: a second launch focuses the existing window (and opens the folder it was given)
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const dir = argv.slice(1).filter(a => !a.startsWith('-')).map(a => path.resolve(a)).find(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
    if (dir) win.webContents.send('app:openFolder', dir);
  });
}

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return;
  createWindow();
  powerMonitor.on('shutdown', (e) => { e.preventDefault(); flushAndQuit(); });
});
app.on('window-all-closed', () => app.quit());
