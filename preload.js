'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const path = require('path');

contextBridge.exposeInMainWorld('forge', {
  platform: process.platform,
  initial: () => ipcRenderer.invoke('ws:initial'),
  openFolderDialog: () => ipcRenderer.invoke('ws:openFolderDialog'),
  openFileDialog: () => ipcRenderer.invoke('ws:openFileDialog'),
  saveAsDialog: (def) => ipcRenderer.invoke('ws:saveAsDialog', def),
  setState: (patch) => ipcRenderer.invoke('ws:setState', patch),
  readDir: (dir) => ipcRenderer.invoke('fs:readDir', dir),
  readFile: (p) => ipcRenderer.invoke('fs:readFile', p),
  writeFile: (p, t) => ipcRenderer.invoke('fs:writeFile', p, t),
  readImage: (p) => ipcRenderer.invoke('fs:readImage', p),
  whichExist: (list) => ipcRenderer.invoke('fs:whichExist', list),
  listFiles: (root) => ipcRenderer.invoke('fs:listFiles', root),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  gitInfo: (cwd) => ipcRenderer.invoke('git:info', cwd),
  term: {
    create: (opts) => ipcRenderer.invoke('term:create', opts),
    write: (id, d) => ipcRenderer.send('term:write', id, d),
    resize: (id, c, r) => ipcRenderer.send('term:resize', id, c, r),
    kill: (id) => ipcRenderer.send('term:kill', id),
    cwd: (id) => ipcRenderer.invoke('term:cwd', id),
    process: (id) => ipcRenderer.invoke('term:process', id),
    onData: (fn) => ipcRenderer.on('term:data', (_e, id, d) => fn(id, d)),
    onExit: (fn) => ipcRenderer.on('term:exit', (_e, id, code) => fn(id, code)),
    saveBuffers: (bufs) => ipcRenderer.invoke('term:saveBuffers', bufs),
    loadBuffer: (id) => ipcRenderer.invoke('term:loadBuffer', id),
    pruneBuffers: (keep) => ipcRenderer.invoke('term:pruneBuffers', keep)
  },
  flushSync: (patch, bufs) => ipcRenderer.sendSync('ws:flushSync', patch, bufs),
  onFlush: (fn) => ipcRenderer.on('app:flush', () => fn()),
  onOpenFolder: (fn) => ipcRenderer.on('app:openFolder', (_e, dir) => fn(dir)),
  claude: {
    listSessions: (cwd, limit) => ipcRenderer.invoke('claude:listSessions', cwd, limit),
    findSession: (cwd, since, exclude) => ipcRenderer.invoke('claude:findSession', cwd, since, exclude),
    sessionInfo: (cwd, id) => ipcRenderer.invoke('claude:sessionInfo', cwd, id)
  },
  board: {
    load: (folder) => ipcRenderer.invoke('board:load', folder),
    save: (folder, json) => ipcRenderer.invoke('board:save', folder, json),
    watch: (folder) => ipcRenderer.invoke('board:watch', folder),
    refs: (cwd, key) => ipcRenderer.invoke('board:refs', cwd, key),
    onChanged: (fn) => ipcRenderer.on('board:changed', () => fn()),
    onOpenTicket: (fn) => ipcRenderer.on('board:openTicket', (_e, key) => fn(key))
  },
  git: {
    branches: (cwd) => ipcRenderer.invoke('git:branches', cwd),
    switchBranch: (cwd, name, create) => ipcRenderer.invoke('git:switch', cwd, name, create),
    user: (cwd) => ipcRenderer.invoke('git:user', cwd)
  },
  themes: {
    loadUser: () => ipcRenderer.invoke('themes:loadUser'),
    openFolder: () => ipcRenderer.invoke('themes:openFolder')
  },
  path: {
    basename: (p) => path.basename(p),
    dirname: (p) => path.dirname(p),
    relative: (a, b) => path.relative(a, b),
    join: (...a) => path.join(...a),
    extname: (p) => path.extname(p),
    resolve: (...a) => path.resolve(...a),
    isAbsolute: (p) => path.isAbsolute(p),
    sep: path.sep
  }
});
