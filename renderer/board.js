'use strict';
/* Forge sprint board.
   Tickets, sprints and columns live in <project>/.forge/board.json, so the board is versioned and shared with git.
   The board opens as a tab ("forge:board") in any editor group. */
(function () {
  const COLS_DEFAULT = [
    { id: 'todo', name: 'To Do' },
    { id: 'progress', name: 'In Progress' },
    { id: 'review', name: 'In Review' },
    { id: 'done', name: 'Done' }
  ];
  const TYPES = {
    story: { label: 'Story', color: '#3FA864', svg: '<path d="M8 5h8v14l-4-3-4 3z"/>' },
    bug: { label: 'Bug', color: '#E0524B', svg: '<circle cx="12" cy="12" r="4.5"/>' },
    task: { label: 'Task', color: '#3E8EF7', svg: '<path d="m7.5 12.5 3 3 6-7"/>' }
  };
  const PRIOS = {
    highest: { label: 'Highest', color: '#E0524B', svg: '<path d="m6 13 6-5 6 5M6 18l6-5 6 5"/>' },
    high: { label: 'High', color: '#EB7B35', svg: '<path d="m6 15 6-6 6 6"/>' },
    medium: { label: 'Medium', color: '#D3A12A', svg: '<path d="M6 10h12M6 15h12"/>' },
    low: { label: 'Low', color: '#3E8EF7', svg: '<path d="m6 9 6 6 6-6"/>' }
  };
  const POINTS = [null, 1, 2, 3, 5, 8, 13, 21];

  const B = {
    data: null, folder: null, persisted: false, savedJson: '',
    view: 'board', query: '', onlyMine: false, root: null, mountedIn: null,
    selected: null, refs: {}, refsAt: 0, gitUser: '', branch: '', burnSprint: null, drag: null
  };

  /* ---------- helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const fmtDate = (s) => (s ? parseDate(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
  const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
  const today = () => isoDate(new Date());
  const initials = (n) => (n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  // "Send SMS receipt after successful payment" -> "send-sms-receipt-after-successful" (cut at a word, max ~40 chars)
  const slug = (s) => {
    const full = s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (full.length <= 40) return full;
    const cut = full.slice(0, 41);
    return (cut.lastIndexOf('-') > 15 ? cut.slice(0, cut.lastIndexOf('-')) : cut.slice(0, 40)).replace(/-+$/, '');
  };
  const svgIcon = (inner, color, size = 14, sw = 2.2) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const typeIcon = (t) => { const m = TYPES[t] || TYPES.task; return h('span', { class: 'ticon', style: `background:${m.color}`, title: m.label, html: svgIcon(m.svg, '#fff', 11, 3) }); };
  const prioIcon = (p) => { const m = PRIOS[p] || PRIOS.medium; return h('span', { class: 'picon', title: `${m.label} priority`, html: svgIcon(m.svg, m.color, 14, 2.4) }); };
  const avatar = (name) => (name ? h('span', { class: 'avatar', title: name }, initials(name)) : null);
  const cols = () => (B.data && B.data.columns) || COLS_DEFAULT;
  const doneCol = () => cols()[cols().length - 1].id;
  const colName = (id) => (cols().find(c => c.id === id) || { name: id }).name;
  const ticket = (key) => B.data && B.data.tickets.find(t => t.key === key);
  const sprint = (id) => B.data && B.data.sprints.find(s => s.id === id);
  const activeSprint = () => B.data && B.data.sprints.find(s => s.status === 'active');
  const openSprints = () => B.data ? B.data.sprints.filter(s => s.status !== 'closed') : [];
  const sprintTickets = (sid) => B.data.tickets.filter(t => t.sprint === sid);
  const pts = (list) => list.reduce((a, t) => a + (Number(t.points) || 0), 0);
  const keyRe = () => new RegExp(`\\b${B.data.key}-\\d+\\b`, 'g');
  const icon = (name) => ({
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    branch: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10a6 6 0 0 1-6 6H6"/></svg>',
    claude: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>',
    commit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg>',
    code: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5"/></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    lock: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    next: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h14M13 6l6 6-6 6"/></svg>',
    chain: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
  })[name];

  /* ---------- storage ---------- */
  function defaultBoard(folder) {
    const base = F.path.basename(folder || 'project').replace(/[^A-Za-z]/g, '');
    const key = (base.slice(0, 3) || 'FRG').toUpperCase();
    return { version: 1, key, nextNum: 1, columns: COLS_DEFAULT.map(c => Object.assign({}, c)), sprints: [{ id: 's1', number: 1, name: `${key} Sprint 1`, goal: '', status: 'planned', start: null, end: null }], tickets: [] };
  }
  async function load(folder) {
    B.folder = folder;
    B.selected = null;
    let raw = null;
    try { raw = await F.board.load(folder); } catch {}
    let data = null;
    if (raw) { try { data = JSON.parse(raw); } catch (e) { toast(`.forge/board.json couldn't be read (${e.message}). Fix the file or delete it to start fresh.`, 7000); } }
    B.persisted = !!data;
    B.savedJson = raw || '';
    B.data = data || defaultBoard(folder);
    B.data.columns = B.data.columns && B.data.columns.length ? B.data.columns : COLS_DEFAULT;
    B.data.tickets.forEach(t => { t.claude = t.claude || []; t.labels = t.labels || []; t.dependsOn = t.dependsOn || []; });
    try { F.board.watch(folder); } catch {}
    F.git.user(folder).then(u => { B.gitUser = u; }).catch(() => {});
    B.refs = {}; B.refsAt = 0;
    render();
    updateStatusChip();
  }
  let saveT;
  function save(now) {
    if (!B.folder || !B.data) return;
    B.data.version = 1;
    const json = JSON.stringify(B.data, null, 2) + '\n';
    if (json === B.savedJson) return;
    B.savedJson = json;
    B.persisted = true;
    clearTimeout(saveT);
    const write = () => F.board.save(B.folder, json).catch(e => toast(`Couldn't save the board: ${e.message}`));
    if (now) write(); else saveT = setTimeout(write, 250);
  }
  F.board.onChanged(async () => {
    if (!B.folder) return;
    const raw = await F.board.load(B.folder).catch(() => null);
    if (!raw || raw === B.savedJson) return;
    try { B.data = JSON.parse(raw); B.savedJson = raw; B.data.tickets.forEach(t => { t.claude = t.claude || []; t.labels = t.labels || []; t.dependsOn = t.dependsOn || []; }); softRender(); updateStatusChip(); toast('Board updated from disk (e.g. after git pull).', 2500); } catch {}
  });

  /* ---------- ticket operations ---------- */
  function createTicket(fields) {
    const key = `${B.data.key}-${B.data.nextNum++}`;
    const now = Date.now();
    const sp = fields.sprint !== undefined ? fields.sprint : (activeSprint() ? activeSprint().id : null);
    const t = Object.assign({
      key, title: 'Untitled', description: '', type: 'task', priority: 'medium', points: null, status: cols()[0].id,
      sprint: sp, assignee: '', labels: [], branch: null, claude: [], created: now, updated: now,
      addedToSprintAt: sp ? now : null, doneAt: null, order: now
    }, fields, { key });
    if (t.sprint === undefined) t.sprint = sp;
    B.data.tickets.push(t);
    save();
    return t;
  }
  function updateTicket(t, patch) {
    const before = { status: t.status, sprint: t.sprint };
    Object.assign(t, patch, { updated: Date.now() });
    if (patch.status !== undefined && patch.status !== before.status) t.doneAt = patch.status === doneCol() ? Date.now() : null;
    if (patch.sprint !== undefined && patch.sprint !== before.sprint) t.addedToSprintAt = patch.sprint ? Date.now() : null;
    if (patch.status !== undefined && before.status !== doneCol() && patch.status === doneCol()) {
      const freed = dependents(t).filter(x => !isDone(x) && blockers(x).length === 0);
      if (freed.length) toast(`${t.key} done. Now unblocked: ${freed.map(x => `${x.key} ${x.title}`).join(', ')}`, 6000);
    }
    save();
  }
  function deleteTicket(t) {
    B.data.tickets.splice(B.data.tickets.indexOf(t), 1);
    B.data.tickets.forEach(x => { if ((x.dependsOn || []).includes(t.key)) x.dependsOn = x.dependsOn.filter(k => k !== t.key); });
    if (B.selected === t.key) B.selected = null;
    save(); render();
  }
  /* ---------- dependencies ----------
     t.dependsOn = [keys]: t comes after those tickets and is blocked until they're Done.
     The inverse ("comes before" / "blocks") is derived, so there is one source of truth. */
  const isDone = (t) => t.status === doneCol();
  const deps = (t) => (t.dependsOn || []).map(ticket).filter(Boolean);
  const dependents = (t) => B.data.tickets.filter(x => (x.dependsOn || []).includes(t.key));
  const blockers = (t) => deps(t).filter(d => !isDone(d));
  // Would making `t` depend on `onKey` create a loop? True if `onKey` already (indirectly) depends on `t`.
  function wouldCycle(t, onKey) {
    if (t.key === onKey) return true;
    const seen = new Set(); const stack = [onKey];
    while (stack.length) {
      const k = stack.pop();
      if (k === t.key) return true;
      if (seen.has(k)) continue; seen.add(k);
      const x = ticket(k); if (x) stack.push(...(x.dependsOn || []));
    }
    return false;
  }
  function addDependency(t, onKey) {
    if (wouldCycle(t, onKey)) { toast(`Can't link: ${onKey} already comes after ${t.key}, so this would make a loop.`, 5000); return false; }
    if ((t.dependsOn || []).includes(onKey)) return false;
    updateTicket(t, { dependsOn: [...(t.dependsOn || []), onKey] });
    return true;
  }
  function removeDependency(t, onKey) { updateTicket(t, { dependsOn: (t.dependsOn || []).filter(k => k !== onKey) }); }
  // Pick a ticket to link. dir 'after': t depends on the pick. dir 'before': the pick depends on t.
  function pickLink(t, dir) {
    const items = B.data.tickets.filter(x => x !== t).filter(x => dir === 'after'
      ? !(t.dependsOn || []).includes(x.key) && !wouldCycle(t, x.key)
      : !(x.dependsOn || []).includes(t.key) && !wouldCycle(x, t.key))
      .sort((a, b) => (isDone(a) - isDone(b)) || (b.updated - a.updated))
      .map(x => ({ label: `${x.key}  ${x.title}`, detail: `${colName(x.status)}${x.sprint && sprint(x.sprint) ? ' · ' + sprint(x.sprint).name : ' · Backlog'}`,
        run: () => { if (dir === 'after') addDependency(t, x.key); else addDependency(x, t.key); B.selected = t.key; render(true); } }));
    openPicker({ placeholder: dir === 'after' ? `${t.key} comes after… (it can't start until that ticket is done)` : `${t.key} comes before… (that ticket waits for ${t.key})`, items });
  }
  // Moving a blocked ticket past the first column: ask first
  async function okToMove(t, status) {
    if (status === cols()[0].id || status === t.status) return true;
    const b = blockers(t);
    if (!b.length) return true;
    return confirmModal(`${t.key} is blocked`, `It comes after ${b.map(x => `${x.key} (${colName(x.status)})`).join(', ')}, which ${b.length === 1 ? "isn't" : "aren't"} done yet. Move it to ${colName(status)} anyway?`, 'Move anyway');
  }

  // Order a ticket before `beforeKey` among `siblings` (or at the end)
  function orderBefore(t, siblings, beforeKey) {
    const list = siblings.filter(x => x !== t).sort((a, b) => a.order - b.order);
    const i = beforeKey ? list.findIndex(x => x.key === beforeKey) : -1;
    if (i < 0) return (list.length ? list[list.length - 1].order : 0) + 1000;
    const prev = i > 0 ? list[i - 1].order : list[i].order - 2000;
    return (prev + list[i].order) / 2;
  }

  /* ---------- sprints ---------- */
  async function newSprint() {
    const n = Math.max(0, ...B.data.sprints.map(s => s.number || 0)) + 1;
    const v = await formModal({
      title: 'Create sprint', submit: 'Create',
      fields: [{ name: 'name', label: 'Name', value: `${B.data.key} Sprint ${n}` }, { name: 'goal', label: 'Sprint goal (optional)', type: 'textarea', value: '' }]
    });
    if (!v) return;
    B.data.sprints.push({ id: 's' + Date.now().toString(36), number: n, name: v.name || `${B.data.key} Sprint ${n}`, goal: v.goal || '', status: 'planned', start: null, end: null });
    save(); render();
  }
  async function startSprint(s) {
    if (activeSprint()) { toast(`Complete ${activeSprint().name} before starting another sprint.`); return; }
    const list = sprintTickets(s.id);
    const v = await formModal({
      title: `Start ${s.name}`, submit: 'Start sprint',
      note: `${list.length} ticket${list.length === 1 ? '' : 's'} · ${pts(list)} points` + (list.some(t => !t.points) ? ` · ${list.filter(t => !t.points).length} not estimated` : ''),
      fields: [
        { name: 'name', label: 'Name', value: s.name },
        { name: 'duration', label: 'Duration', type: 'select', value: '14', options: [['7', '1 week'], ['14', '2 weeks'], ['21', '3 weeks'], ['28', '4 weeks']] },
        { name: 'start', label: 'Start date', type: 'date', value: today() },
        { name: 'goal', label: 'Sprint goal', type: 'textarea', value: s.goal || '' }
      ]
    });
    if (!v) return;
    const start = v.start || today();
    Object.assign(s, { name: v.name || s.name, goal: v.goal || '', status: 'active', start, end: isoDate(addDays(parseDate(start), Number(v.duration) - 1)), startedAt: Date.now() });
    const now = Date.now();
    list.forEach(t => { t.addedToSprintAt = now; });
    s.committed = pts(list);
    B.view = 'board';
    save(); render();
  }
  async function completeSprint(s) {
    const list = sprintTickets(s.id);
    const open = list.filter(t => t.status !== doneCol());
    const planned = B.data.sprints.filter(x => x.status === 'planned');
    const v = await formModal({
      title: `Complete ${s.name}`, submit: 'Complete sprint',
      note: `${list.length - open.length} of ${list.length} tickets done · ${pts(list) - pts(open)} of ${pts(list)} points completed`,
      fields: open.length ? [{ name: 'moveTo', label: `Move ${open.length} unfinished ticket${open.length === 1 ? '' : 's'} to`, type: 'select', value: planned[0] ? planned[0].id : 'new',
        options: [...planned.map(p => [p.id, p.name]), ['new', 'A new sprint'], ['backlog', 'Backlog']] }] : []
    });
    if (!v) return;
    let target = null;
    if (open.length) {
      if (v.moveTo === 'new') {
        const n = Math.max(0, ...B.data.sprints.map(x => x.number || 0)) + 1;
        target = { id: 's' + Date.now().toString(36), number: n, name: `${B.data.key} Sprint ${n}`, goal: '', status: 'planned', start: null, end: null };
        B.data.sprints.push(target);
      } else if (v.moveTo !== 'backlog') target = sprint(v.moveTo);
      open.forEach(t => { t.sprint = target ? target.id : null; t.addedToSprintAt = null; t.carriedFrom = s.id; });
    }
    Object.assign(s, { status: 'closed', closedAt: Date.now(), completed: pts(list) - pts(open), completedCount: list.length - open.length, ticketsAtClose: list.map(t => t.key) });
    B.burnSprint = s.id;
    B.view = 'burndown';
    save(); render();
    toast(`${s.name} completed${open.length ? `; ${open.length} ticket${open.length === 1 ? '' : 's'} moved to ${target ? target.name : 'the backlog'}` : ''}.`, 4000);
  }

  /* ---------- git & Claude ---------- */
  const branchFor = (t) => `${t.key}-${slug(t.title) || 'work'}`;
  async function createBranch(t) {
    const name = t.branch || branchFor(t);
    const br = await F.git.branches(B.folder);
    if (!br.ok) { toast('This folder isn\'t a git repository.'); return; }
    const exists = br.branches.includes(name);
    const r = await F.git.switchBranch(B.folder, name, !exists);
    if (!r.ok) { toast(`git: ${r.error}`, 6000); return; }
    const patch = { branch: name };
    if (t.status === cols()[0].id) patch.status = cols()[1] ? cols()[1].id : t.status;
    updateTicket(t, patch);
    toast(`${exists ? 'Switched to' : 'Created and switched to'} ${name}`, 2500);
    refreshGit(); render();
  }
  const shellQuote = (str) => window.forgeShell.quote(str);
  const ansiCQuote = (str) => window.forgeShell.quote(str);
  async function handToClaude(t) {
    const id = uuid();
    const m = TYPES[t.type] || TYPES.task;
    let prompt = `Work on ticket ${t.key}: ${t.title}`;
    if (t.description) prompt += `\n\n${t.description}`;
    prompt += `\n\nTicket type: ${m.label}. Priority: ${(PRIOS[t.priority] || PRIOS.medium).label}.` + (t.points ? ` Estimate: ${t.points} points.` : '');
    if (t.branch) prompt += ` Work on the git branch ${t.branch}.`;
    const dd = deps(t);
    if (dd.length) prompt += `\n\nThis ticket depends on: ${dd.map(x => `${x.key} "${x.title}" (${colName(x.status)})`).join('; ')}.` + (blockers(t).length ? ' Some of those are not done yet, so check what they change before you start.' : '');
    const nx = dependents(t);
    if (nx.length) prompt += `\nTickets waiting on this one: ${nx.map(x => `${x.key} "${x.title}"`).join('; ')}.`;
    prompt += ` Mention ${t.key} in any commit messages.`;
    let cmd = `claude --session-id ${id} ${ansiCQuote(prompt)}`;
    if (t.branch && B.branch !== t.branch) cmd = window.forgeShell.and(`git switch ${shellQuote(t.branch)}`, cmd);
    const term = await newTerminal({ cwd: B.folder, command: cmd, name: t.key, claude: { sessionId: id, active: true, title: `${t.key}: ${t.title}` } });
    if (!term) return;
    markClaude(id, { cwd: term.cwd, status: 'running', termId: term.id, title: `${t.key}: ${t.title}`, ticket: t.key });
    const patch = { claude: [...(t.claude || []), id] };
    if (t.status === cols()[0].id && cols()[1]) patch.status = cols()[1].id;
    updateTicket(t, patch);
    render(); renderTermLists();
    if (S.termFocus === false && $('#terms').offsetHeight < 120) setTermFocus(true);
  }
  async function refreshRefs(force) {
    if (!B.folder || !B.data) return;
    if (!force && Date.now() - B.refsAt < 8000) return;
    B.refsAt = Date.now();
    try { B.refs = await F.board.refs(B.folder, B.data.key); } catch { B.refs = {}; }
    softRender();
  }
  function onBranch(branch) {
    B.branch = branch || '';
    updateStatusChip();
  }
  function ticketForBranch() {
    if (!B.data || !B.branch) return null;
    const m = new RegExp(`^${B.data.key}-\\d+`).exec(B.branch);
    return (m && ticket(m[0])) || B.data.tickets.find(t => t.branch === B.branch) || null;
  }
  function updateStatusChip() {
    const el = $('#st-ticket');
    if (!el) return;
    const t = ticketForBranch();
    el.classList.toggle('hidden', !t);
    if (t) { el.textContent = `${t.key} · ${colName(t.status)}`; el.title = `${t.key}: ${t.title}\nClick to open the ticket`; el.onclick = () => openTicket(t.key); }
  }

  /* ---------- open / mount ---------- */
  function ensureRoot() {
    if (B.root) return B.root;
    B.root = h('div', { class: 'board', role: 'region', 'aria-label': 'Sprint board' });
    B.root.addEventListener('focusout', () => setTimeout(() => { if (B.pendingRender && !B.root.querySelector('.inline-create')) { const a = document.activeElement; if (!(a && B.root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { B.pendingRender = false; render(true); } } }, 150));
    return B.root;
  }
  function mount(g) {
    const root = ensureRoot();
    if (root.parentNode !== g.host) g.host.append(root);
    root.classList.remove('hidden');
    B.mountedIn = g;
    render();
    refreshRefs();
  }
  function unmount(g) {
    if (B.root && (!g || B.mountedIn === g)) { B.root.classList.add('hidden'); B.mountedIn = null; }
  }
  async function open(view) {
    if (view) B.view = view;
    const gi = S.groups.findIndex(g => g.tabs.includes(BOARD_PATH));
    if (gi >= 0) { showTab(S.groups[gi], BOARD_PATH, true); return; }
    await openFile(BOARD_PATH);
  }
  async function openTicket(key) {
    if (!ticket(key)) { toast(`No ticket ${key} on this board.`); return; }
    B.selected = key;
    if (B.view === 'burndown') B.view = 'board';
    await open();
    render();
  }

  /* ---------- rendering ---------- */
  // For refreshes the user didn't trigger (git refs, file changes): wait until they've finished typing
  function softRender() {
    if (!B.root || !B.root.isConnected) return;
    const a = document.activeElement;
    if ((a && B.root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || B.root.querySelector('.inline-create')) { B.pendingRender = true; return; }
    render(true);
  }
  function matches(t) {
    if (B.onlyMine && B.gitUser && t.assignee !== B.gitUser) return false;
    if (!B.query) return true;
    const q = B.query.toLowerCase();
    return (`${t.key} ${t.title} ${t.assignee} ${(t.labels || []).join(' ')} ${t.type}`).toLowerCase().includes(q);
  }
  function render(keepScroll) {
    if (!B.root || !B.data || !B.root.isConnected) return;
    const scrollEl = B.root.querySelector('.board-view');
    const sc = keepScroll && scrollEl ? [scrollEl.scrollLeft, scrollEl.scrollTop] : null;
    const active = activeSprint();
    const head = h('div', { class: 'board-head' },
      h('div', { class: 'bh-titles' },
        h('div', { class: 'bh-title' }, B.view === 'backlog' ? 'Backlog' : B.view === 'chains' ? 'Dependency chains' : B.view === 'burndown' ? 'Sprint report' : (active ? active.name : 'Board')),
        h('div', { class: 'bh-meta' },
          B.view === 'board' && active ? `${fmtDate(active.start)} – ${fmtDate(active.end)} · ${Math.max(0, daysBetween(today(), active.end) + 1)} days left${active.goal ? ' · ' + active.goal : ''}`
            : `${B.data.key} · ${B.data.tickets.length} tickets` + (B.persisted ? ' · saved in .forge/board.json' : ' · not saved yet'))),
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Board view' },
        ...[['board', 'Board'], ['backlog', 'Backlog'], ['chains', 'Chains'], ['burndown', 'Burndown']].map(([id, label]) =>
          h('button', { type: 'button', class: B.view === id ? 'on' : '', 'aria-pressed': B.view === id, onclick: () => { B.view = id; render(); } }, label))),
      h('span', { class: 'grow' }),
      h('input', { class: 'bsearch', type: 'search', placeholder: 'Filter tickets', 'aria-label': 'Filter tickets', value: B.query,
        oninput: (e) => { B.query = e.target.value; const pos = e.target.selectionStart; render(true); const i = B.root.querySelector('.bsearch'); i.focus(); i.setSelectionRange(pos, pos); } }),
      B.gitUser ? h('button', { type: 'button', class: `chip${B.onlyMine ? ' on' : ''}`, 'aria-pressed': B.onlyMine, onclick: () => { B.onlyMine = !B.onlyMine; render(); } }, 'Only mine') : null,
      active ? h('button', { type: 'button', class: 'chip', onclick: () => completeSprint(active) }, 'Complete sprint') : null,
      h('button', { type: 'button', class: 'primary', onclick: () => quickCreate() }, h('span', { html: icon('plus') }), 'Create'));

    let body;
    if (B.view === 'backlog') body = renderBacklog();
    else if (B.view === 'chains') body = renderChains();
    else if (B.view === 'burndown') body = renderBurndown();
    else body = renderKanban(active);
    const main = h('div', { class: 'board-main' }, h('div', { class: 'board-view' }, body), B.selected && ticket(B.selected) ? renderDrawer(ticket(B.selected)) : null);
    B.root.replaceChildren(head, main);
    if (sc) { const v = B.root.querySelector('.board-view'); v.scrollLeft = sc[0]; v.scrollTop = sc[1]; }
  }

  function renderCard(t) {
    const running = (t.claude || []).some(id => claudeTerminalFor(id));
    const refs = B.refs[t.key];
    const b = blockers(t), after = dependents(t).filter(x => !isDone(x));
    const sel = B.selected && ticket(B.selected);
    const rel = sel && sel !== t ? ((sel.dependsOn || []).includes(t.key) ? ' rel-before' : (t.dependsOn || []).includes(sel.key) ? ' rel-after' : '') : '';
    const card = h('button', { type: 'button', class: `card${B.selected === t.key ? ' sel' : ''}${rel}${b.length && !isDone(t) ? ' blocked' : ''}`, draggable: 'true', 'data-key': t.key,
      onclick: () => { B.selected = B.selected === t.key ? null : t.key; render(true); } },
      h('span', { class: 'ct' }, t.title),
      (t.labels || []).length ? h('span', { class: 'labels' }, ...t.labels.slice(0, 3).map(l => h('span', { class: 'label' }, l))) : null,
      b.length && !isDone(t) ? h('span', { class: 'blockedby', title: b.map(x => `${x.key} ${x.title} (${colName(x.status)})`).join('\n') }, h('span', { html: icon('lock') }), `Waiting on ${b.map(x => x.key).join(', ')}`) : null,
      h('span', { class: 'cf' },
        typeIcon(t.type), h('span', { class: 'ckey' }, t.key), prioIcon(t.priority),
        after.length && !isDone(t) ? h('span', { class: 'cchain', title: `${after.length} ticket${after.length === 1 ? '' : 's'} wait for this: ${after.map(x => x.key).join(', ')}` }, h('span', { html: icon('next') }), String(after.length)) : null,
        t.branch ? h('span', { class: 'cicon', title: `Branch ${t.branch}`, html: icon('branch') }) : null,
        (t.claude || []).length ? h('span', { class: `cicon${running ? ' live' : ''}`, title: running ? 'Claude is working on this' : `${t.claude.length} Claude session${t.claude.length === 1 ? '' : 's'}`, html: icon('claude') }) : null,
        refs && refs.commits.length ? h('span', { class: 'cicon', title: `${refs.commits.length} commit${refs.commits.length === 1 ? '' : 's'}`, html: icon('commit') }) : null,
        h('span', { class: 'grow' }),
        t.points ? h('span', { class: 'pts', title: 'Story points' }, String(t.points)) : null,
        avatar(t.assignee)));
    card.addEventListener('dragstart', (e) => { B.drag = t.key; e.dataTransfer.setData('forge/ticket', t.key); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => card.classList.add('dragging'), 0); });
    card.addEventListener('dragend', () => { B.drag = null; card.classList.remove('dragging'); clearMarkers(); });
    return card;
  }
  function clearMarkers() { B.root && B.root.querySelectorAll('.drop-marker').forEach(m => m.remove()); B.root && B.root.querySelectorAll('.drop').forEach(m => m.classList.remove('drop')); }
  // Drop zone shared by Kanban columns and backlog sections; `itemSel` is the draggable item selector inside `list`
  function dropZone(zone, list, itemSel, onDrop) {
    const marker = h('div', { class: 'drop-marker' });
    const beforeOf = (y) => {
      const items = [...list.querySelectorAll(itemSel)].filter(c => c.dataset.key !== B.drag);
      return items.find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    };
    zone.addEventListener('dragover', (e) => {
      if (!e.dataTransfer.types.includes('forge/ticket')) return;
      e.preventDefault();
      zone.classList.add('drop');
      const b = beforeOf(e.clientY);
      if (b) list.insertBefore(marker, b); else list.append(marker);
    });
    zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) { zone.classList.remove('drop'); marker.remove(); } });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      const key = e.dataTransfer.getData('forge/ticket');
      const b = beforeOf(e.clientY);
      clearMarkers();
      const t = ticket(key);
      if (t) onDrop(t, b ? b.dataset.key : null);
    });
  }

  function renderKanban(active) {
    if (!active) {
      const planned = B.data.sprints.find(s => s.status === 'planned');
      return h('div', { class: 'bempty' },
        h('div', { class: 'big' }, 'No sprint is running'),
        h('div', null, planned ? `Add tickets to ${planned.name} in the backlog, then start it.` : 'Create a sprint in the backlog to get started.'),
        h('div', { class: 'brow' },
          h('button', { type: 'button', class: 'primary', onclick: () => { B.view = 'backlog'; render(); } }, 'Open backlog'),
          planned ? h('button', { type: 'button', class: 'chip', onclick: () => startSprint(planned) }, `Start ${planned.name}`) : null));
    }
    const list = sprintTickets(active.id).filter(matches);
    const grid = h('div', { class: 'cols' });
    for (const c of cols()) {
      const inCol = list.filter(t => t.status === c.id).sort((a, b) => a.order - b.order);
      const cards = h('div', { class: 'col-cards' }, ...inCol.map(renderCard));
      const addBtn = h('button', { type: 'button', class: 'col-add', onclick: () => inlineCreate(cards, { status: c.id, sprint: active.id }, addBtn) }, h('span', { html: icon('plus') }), 'Create ticket');
      const col = h('section', { class: 'col', 'aria-label': c.name },
        h('div', { class: 'col-head' }, h('span', null, c.name.toUpperCase()), h('span', { class: 'ccount' }, String(inCol.length)), h('span', { class: 'grow' }), pts(inCol) ? h('span', { class: 'cpts', title: 'Points in this column' }, `${pts(inCol)} pts`) : null),
        cards, addBtn);
      dropZone(col, cards, '.card', async (t, beforeKey) => {
        if (!(await okToMove(t, c.id))) { render(true); return; }
        updateTicket(t, { status: c.id, sprint: active.id, order: orderBefore(t, sprintTickets(active.id).filter(x => x.status === c.id), beforeKey) });
        render(true);
      });
      grid.append(col);
    }
    return grid;
  }

  function inlineCreate(container, fields, replaceEl) {
    const input = h('input', { class: 'tin', placeholder: 'What needs to be done?  (Enter to create, Esc to cancel)', 'aria-label': 'New ticket title' });
    const typeSel = h('select', { class: 'tin tsel', 'aria-label': 'Type' }, ...Object.entries(TYPES).map(([k, m]) => h('option', { value: k, selected: k === 'task' }, m.label)));
    const row = h('div', { class: 'inline-create' }, typeSel, input);
    (replaceEl || container.lastChild || container).after ? (replaceEl ? replaceEl.replaceWith(row) : container.append(row)) : container.append(row);
    input.focus();
    let done = false;
    const finish = (create) => {
      if (done) return; done = true;
      const title = input.value.trim();
      if (create && title) {
        const t = createTicket(Object.assign({ title, type: typeSel.value }, fields));
        render(true);
        // keep typing: reopen the inline box for the next ticket
        const again = B.root.querySelector(`[data-key="${t.key}"]`);
        if (again) { const zone = again.closest('.col, .bl-section'); const btn = zone && zone.querySelector('.col-add, .bl-add'); if (btn) btn.click(); }
      } else render(true);
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => setTimeout(() => { if (!row.contains(document.activeElement)) finish(!!input.value.trim()); }, 120));
  }

  function lozenge(status) {
    const i = cols().findIndex(c => c.id === status);
    const cls = i === cols().length - 1 ? 'done' : i === 0 ? 'todo' : i === 1 ? 'prog' : 'rev';
    return h('span', { class: `loz ${cls}` }, colName(status));
  }
  function renderBacklog() {
    const wrap = h('div', { class: 'backlog' });
    const sections = [...openSprints().sort((a, b) => (a.status === 'active' ? -1 : b.status === 'active' ? 1 : (a.number || 0) - (b.number || 0))), null];
    for (const s of sections) {
      const list = (s ? sprintTickets(s.id) : B.data.tickets.filter(t => !t.sprint)).filter(matches).sort((a, b) => a.order - b.order);
      const rows = h('div', { class: 'bl-rows' }, ...list.map(t => {
        const row = h('button', { type: 'button', class: `bl-row${B.selected === t.key ? ' sel' : ''}`, draggable: 'true', 'data-key': t.key, onclick: () => { B.selected = B.selected === t.key ? null : t.key; render(true); } },
          typeIcon(t.type), h('span', { class: 'ckey' }, t.key), h('span', { class: 'bl-title' }, t.title),
          blockers(t).length && !isDone(t) ? h('span', { class: 'blockedby sm', title: blockers(t).map(x => `${x.key} ${x.title}`).join('\n') }, h('span', { html: icon('lock') }), blockers(t).map(x => x.key).join(', ')) : null,
          ...(t.labels || []).slice(0, 2).map(l => h('span', { class: 'label' }, l)),
          t.branch ? h('span', { class: 'cicon', title: t.branch, html: icon('branch') }) : null,
          lozenge(t.status), prioIcon(t.priority), h('span', { class: 'pts' }, t.points ? String(t.points) : '–'), avatar(t.assignee) || h('span', { class: 'avatar empty' }));
        row.addEventListener('dragstart', (e) => { B.drag = t.key; e.dataTransfer.setData('forge/ticket', t.key); });
        row.addEventListener('dragend', () => { B.drag = null; clearMarkers(); });
        return row;
      }));
      const addBtn = h('button', { type: 'button', class: 'bl-add', onclick: () => inlineCreate(rows, { sprint: s ? s.id : null }, addBtn) }, h('span', { html: icon('plus') }), 'Create ticket');
      const all = s ? sprintTickets(s.id) : B.data.tickets.filter(t => !t.sprint);
      const meta = s ? (s.status === 'active' ? `${fmtDate(s.start)} – ${fmtDate(s.end)} · active` : 'planned') : 'not in a sprint';
      const actions = s ? [
        s.status === 'planned' && !activeSprint() ? h('button', { type: 'button', class: 'primary sm', onclick: () => startSprint(s), disabled: !all.length }, 'Start sprint') : null,
        s.status === 'active' ? h('button', { type: 'button', class: 'chip', onclick: () => completeSprint(s) }, 'Complete sprint') : null,
        h('button', { type: 'button', class: 'icon', 'aria-label': `Edit ${s.name}`, title: 'Edit sprint', html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>', onclick: () => editSprint(s) })
      ] : [h('button', { type: 'button', class: 'chip', onclick: newSprint }, 'Create sprint')];
      const sec = h('section', { class: 'bl-section', 'aria-label': s ? s.name : 'Backlog' },
        h('div', { class: 'bl-head' },
          h('span', { class: 'bl-name' }, s ? s.name : 'Backlog'),
          h('span', { class: 'bl-meta' }, `${meta} · ${all.length} ticket${all.length === 1 ? '' : 's'} · ${pts(all)} pts`),
          s && s.goal ? h('span', { class: 'bl-goal', title: s.goal }, s.goal) : null,
          h('span', { class: 'grow' }), ...actions),
        rows, addBtn);
      dropZone(sec, rows, '.bl-row', (t, beforeKey) => {
        const sid = s ? s.id : null;
        updateTicket(t, { sprint: sid, order: orderBefore(t, sid ? sprintTickets(sid) : B.data.tickets.filter(x => !x.sprint), beforeKey) });
        render(true);
      });
      wrap.append(sec);
    }
    return wrap;
  }
  async function editSprint(s) {
    const fields = [{ name: 'name', label: 'Name', value: s.name }, { name: 'goal', label: 'Sprint goal', type: 'textarea', value: s.goal || '' }];
    if (s.status === 'active') fields.push({ name: 'end', label: 'End date', type: 'date', value: s.end });
    const extra = s.status === 'planned' && !sprintTickets(s.id).length ? { danger: 'Delete sprint' } : {};
    const v = await formModal(Object.assign({ title: `Edit ${s.name}`, submit: 'Save', fields }, extra));
    if (!v) return;
    if (v.__danger) { B.data.sprints.splice(B.data.sprints.indexOf(s), 1); save(); render(); return; }
    Object.assign(s, { name: v.name || s.name, goal: v.goal || '' }, v.end ? { end: v.end } : {});
    save(); render();
  }

  /* ---------- chains view ---------- */
  function renderChains() {
    const scopeAll = B.chainScope === 'all';
    const inScope = (t) => scopeAll || !(t.sprint && sprint(t.sprint) && sprint(t.sprint).status === 'closed');
    const pool = B.data.tickets.filter(t => inScope(t) && matches(t));
    const keys = new Set(pool.map(t => t.key));
    const parents = (t) => (t.dependsOn || []).filter(k => keys.has(k)).map(ticket);
    const children = (t) => pool.filter(x => (x.dependsOn || []).includes(t.key));
    const nodes = pool.filter(t => parents(t).length || children(t).length);
    const toggle = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Which tickets' },
      ...[['open', 'Current work'], ['all', 'Everything']].map(([id, label]) =>
        h('button', { type: 'button', class: (scopeAll ? 'all' : 'open') === id ? 'on' : '', onclick: () => { B.chainScope = id; render(); } }, label)));
    if (!nodes.length) {
      return h('div', { class: 'chains-wrap' }, h('div', { class: 'chain-top' }, toggle),
        h('div', { class: 'bempty' }, h('div', { class: 'big' }, 'No linked tickets yet'),
          h('div', null, 'Open a ticket and use "Comes after" or "Comes before" to chain it to others. Chains show up here, in order.')));
    }

    // Connected components (union-find), then layers: a ticket sits one stage after the latest thing it depends on
    const parent = new Map(nodes.map(t => [t.key, t.key]));
    const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    nodes.forEach(t => parents(t).forEach(p => parent.set(find(t.key), find(p.key))));
    const comps = new Map();
    nodes.forEach(t => { const r = find(t.key); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); });
    const level = new Map();
    const lvl = (t) => { if (level.has(t.key)) return level.get(t.key); level.set(t.key, 0); const v = parents(t).length ? 1 + Math.max(...parents(t).map(lvl)) : 0; level.set(t.key, v); return v; };
    nodes.forEach(lvl);

    // Critical path: the chain with the most remaining points (unestimated tickets count as 1)
    const w = (t) => (isDone(t) ? 0 : (Number(t.points) || 1));
    const best = new Map();
    const f = (t) => { if (best.has(t.key)) return best.get(t.key); const kids = children(t).filter(c => !isDone(c)); const v = w(t) + (kids.length ? Math.max(...kids.map(f)) : 0); best.set(t.key, v); return v; };
    nodes.forEach(f);
    const crit = new Set(); const critEdges = new Set();
    let start = nodes.filter(t => !isDone(t) && !parents(t).some(p => !isDone(p))).sort((a, b) => f(b) - f(a))[0];
    let critPts = 0;
    while (start) {
      crit.add(start.key); critPts += w(start);
      const next = children(start).filter(c => !isDone(c)).sort((a, b) => f(b) - f(a))[0];
      if (next) critEdges.add(start.key + '>' + next.key);
      start = next;
    }
    const critList = [...crit];

    // Layout
    const NW = 232, NH = 78, GX = 64, GY = 14, PAD = 16, CGAP = 34;
    const pos = new Map();
    let top = PAD, maxX = 0;
    const compList = [...comps.values()].sort((a, b) => {
      const ca = a.some(t => crit.has(t.key)) ? 0 : 1, cb = b.some(t => crit.has(t.key)) ? 0 : 1;
      return ca - cb || b.length - a.length;
    });
    for (const comp of compList) {
      const byLevel = new Map();
      comp.forEach(t => { const l = level.get(t.key); if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l).push(t); });
      const levels = [...byLevel.keys()].sort((a, b) => a - b);
      let rows = 0;
      for (const l of levels) {
        const list = byLevel.get(l);
        // order each stage by where its parents sit, so arrows cross less
        list.sort((a, b) => {
          const ya = parents(a).map(p => (pos.get(p.key) || { y: 0 }).y), yb = parents(b).map(p => (pos.get(p.key) || { y: 0 }).y);
          const ma = ya.length ? ya.reduce((x, y) => x + y, 0) / ya.length : a.order, mb = yb.length ? yb.reduce((x, y) => x + y, 0) / yb.length : b.order;
          return ma - mb || (crit.has(b.key) - crit.has(a.key));
        });
        list.forEach((t, i) => pos.set(t.key, { x: PAD + l * (NW + GX), y: top + i * (NH + GY) }));
        rows = Math.max(rows, list.length);
        maxX = Math.max(maxX, PAD + l * (NW + GX) + NW);
      }
      top += rows * (NH + GY) - GY + CGAP;
    }
    const W = maxX + PAD, H = top - CGAP + PAD;

    // Arrows
    let paths = '';
    for (const t of nodes) {
      for (const p of parents(t)) {
        const a = pos.get(p.key), b = pos.get(t.key);
        const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x - 6, y2 = b.y + NH / 2, dx = Math.max(24, (x2 - x1) / 2);
        const isCrit = critEdges.has(p.key + '>' + t.key);
        const cls = isCrit ? 'crit' : isDone(p) ? 'done' : 'wait';
        paths += `<path class="edge ${cls}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" marker-end="url(#arrow-${cls})"><title>${p.key} → ${t.key}</title></path>`;
      }
    }
    const marker = (id, color) => `<marker id="arrow-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:${color}"/></marker>`;
    const svg = `<svg class="chain-svg" width="${W}" height="${H}" aria-hidden="true"><defs>${marker('crit', 'var(--accent)')}${marker('wait', 'var(--warn)')}${marker('done', 'var(--line3)')}</defs>${paths}</svg>`;

    const canvas = h('div', { class: 'chain-canvas', style: `width:${W}px;height:${H}px` });
    canvas.innerHTML = svg;
    for (const t of nodes) {
      const p = pos.get(t.key);
      const blocked = !isDone(t) && parents(t).some(x => !isDone(x));
      canvas.append(h('button', {
        type: 'button', class: `chain-node${isDone(t) ? ' done' : ''}${crit.has(t.key) ? ' crit' : ''}${B.selected === t.key ? ' sel' : ''}`,
        style: `left:${p.x}px;top:${p.y}px;width:${NW}px;height:${NH}px`, 'data-key': t.key,
        title: `${t.key}: ${t.title}\n${colName(t.status)}${blocked ? ' · blocked' : ''}`,
        onclick: () => { B.selected = B.selected === t.key ? null : t.key; render(true); }
      },
        h('span', { class: 'cn-top' }, typeIcon(t.type), h('span', { class: 'ckey' }, t.key), blocked ? h('span', { class: 'cn-lock', title: 'Waiting on another ticket', html: icon('lock') }) : null, h('span', { class: 'grow' }), lozenge(t.status)),
        h('span', { class: 'cn-title' }, t.title),
        h('span', { class: 'cn-meta' }, t.sprint && sprint(t.sprint) ? sprint(t.sprint).name : 'Backlog', t.points ? ` · ${t.points} pts` : '', t.assignee ? ` · ${t.assignee}` : '')));
    }

    const chainsN = comps.size;
    return h('div', { class: 'chains-wrap' },
      h('div', { class: 'chain-top' },
        toggle,
        h('span', { class: 'bl-meta' }, `${chainsN} chain${chainsN === 1 ? '' : 's'} · ${nodes.length} linked tickets`),
        h('span', { class: 'grow' }),
        h('span', { class: 'chain-legend' }, h('span', { class: 'lgk crit' }), 'Critical path', h('span', { class: 'lgk wait' }), 'Waiting', h('span', { class: 'lgk done' }), 'Done')),
      critList.length > 1 ? h('div', { class: 'critline' }, h('b', null, 'Critical path: '),
        ...critList.flatMap((k, i) => [i ? h('span', { class: 'arrow', html: icon('next') }) : null, h('a', { href: '#', onclick: (e) => { e.preventDefault(); B.selected = k; render(true); } }, k)]),
        h('span', { class: 'bl-meta' }, ` · ${critPts} point${critPts === 1 ? '' : 's'} of work in order; a delay on any of these delays the end of the chain`)) : null,
      h('div', { class: 'chain-scroll' }, canvas));
  }

  /* ---------- burndown ---------- */
  function sprintScope(s) {
    // Tickets that were in this sprint: current members, plus ones recorded at close / carried over from it
    const keys = new Set([...(s.ticketsAtClose || []), ...sprintTickets(s.id).map(t => t.key)]);
    B.data.tickets.forEach(t => { if (t.carriedFrom === s.id) keys.add(t.key); });
    return B.data.tickets.filter(t => keys.has(t.key));
  }
  function burnSeries(s) {
    const list = sprintScope(s);
    const startMs = parseDate(s.start).getTime();
    const days = daysBetween(s.start, s.end) + 1;
    const lastDay = s.status === 'closed' ? days - 1 : Math.min(days - 1, daysBetween(s.start, today()));
    const series = [];
    for (let d = 0; d <= lastDay; d++) {
      const endOfDay = startMs + (d + 1) * 86400000;
      const inScope = list.filter(t => (t.addedToSprintAt || s.startedAt || startMs) < endOfDay || d === 0);
      const remaining = inScope.filter(t => !(t.doneAt && t.doneAt < endOfDay)).reduce((a, t) => a + (Number(t.points) || 0), 0);
      series.push({ d, remaining, scope: pts(inScope) });
    }
    return { days, series, list };
  }
  function renderBurndown() {
    const candidates = B.data.sprints.filter(s => s.start).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
    if (!candidates.length) return h('div', { class: 'bempty' }, h('div', { class: 'big' }, 'No sprint data yet'), h('div', null, 'Start a sprint and the burndown appears here as tickets move to Done.'));
    const s = sprint(B.burnSprint) && sprint(B.burnSprint).start ? sprint(B.burnSprint) : (activeSprint() || candidates[0]);
    const { days, series, list } = burnSeries(s);
    const done = list.filter(t => t.status === doneCol());
    const committed = s.committed != null ? s.committed : (series[0] ? series[0].scope : 0);
    const scopeNow = pts(list);
    const remaining = series.length ? series[series.length - 1].remaining : scopeNow;
    const unest = list.filter(t => !t.points).length;

    // SVG chart
    const W = 760, H = 280, L = 44, R = 16, T = 16, Bm = 34;
    const maxY = Math.max(1, ...series.map(p => p.scope), committed);
    const x = (d) => L + (days <= 1 ? 0 : (d / (days - 1)) * (W - L - R));
    const y = (v) => T + (1 - v / maxY) * (H - T - Bm);
    const step = Math.max(1, Math.ceil(maxY / 5));
    let grid = '';
    for (let v = 0; v <= maxY; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" /><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${v}</text>`;
    const labEvery = Math.max(1, Math.ceil(days / 8));
    for (let d = 0; d < days; d += labEvery) grid += `<text x="${x(d)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--muted)">${fmtDate(isoDate(addDays(parseDate(s.start), d)))}</text>`;
    const ideal = `<line x1="${x(0)}" y1="${y(committed)}" x2="${x(days - 1)}" y2="${y(0)}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="5 5" />`;
    let pathD = '';
    series.forEach((p, i) => { pathD += i === 0 ? `M${x(0)},${y(p.remaining)}` : `H${x(p.d)}V${y(p.remaining)}`; });
    const dots = series.map(p => `<circle cx="${x(p.d)}" cy="${y(p.remaining)}" r="3" fill="var(--accent)"><title>${fmtDate(isoDate(addDays(parseDate(s.start), p.d)))}: ${p.remaining} points remaining</title></circle>`).join('');
    const todayD = daysBetween(s.start, today());
    const todayLine = s.status === 'active' && todayD >= 0 && todayD < days ? `<line x1="${x(todayD)}" x2="${x(todayD)}" y1="${T}" y2="${H - Bm}" stroke="var(--warn)" stroke-dasharray="2 4" /><text x="${x(todayD) + 4}" y="${T + 10}" font-size="11" fill="var(--warn)">today</text>` : '';
    const svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Burndown chart: ${remaining} of ${scopeNow} points remaining">${grid}${ideal}${todayLine}<path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" />${dots}</svg>`;

    const closed = B.data.sprints.filter(x => x.status === 'closed').sort((a, b) => (a.closedAt || 0) - (b.closedAt || 0)).slice(-6);
    const vmax = Math.max(1, ...closed.map(c => Math.max(c.completed || 0, c.committed || 0)));
    const avg = closed.length ? Math.round(closed.reduce((a, c) => a + (c.completed || 0), 0) / closed.length) : null;

    const tile = (label, value, note) => h('div', { class: 'tile' }, h('div', { class: 'tl' }, label), h('div', { class: 'tv' }, value), note ? h('div', { class: 'tn' }, note) : null);
    return h('div', { class: 'burn' },
      h('div', { class: 'burn-top' },
        h('label', { class: 'bl-meta' }, 'Sprint ',
          h('select', { class: 'tin tsel', onchange: (e) => { B.burnSprint = e.target.value; render(); } },
            ...candidates.map(c => h('option', { value: c.id, selected: c.id === s.id }, `${c.name}${c.status === 'active' ? ' (active)' : ''}`)))),
        h('span', { class: 'bl-meta' }, `${fmtDate(s.start)} – ${fmtDate(s.end)}${s.goal ? ' · ' + s.goal : ''}`)),
      h('div', { class: 'tiles' },
        tile('Committed', `${committed} pts`, scopeNow !== committed ? `${scopeNow > committed ? '+' : ''}${scopeNow - committed} pts scope change` : null),
        tile('Completed', `${scopeNow - remaining} pts`, `${done.length} of ${list.length} tickets`),
        tile('Remaining', `${remaining} pts`, unest ? `${unest} ticket${unest === 1 ? '' : 's'} not estimated` : null),
        tile(s.status === 'active' ? 'Days left' : 'Status', s.status === 'active' ? String(Math.max(0, daysBetween(today(), s.end) + 1)) : 'Completed', avg != null ? `Average velocity ${avg} pts` : null)),
      h('div', { class: 'chart', html: svg }),
      h('div', { class: 'legend' }, h('span', { class: 'lg ideal' }), 'Ideal', h('span', { class: 'lg actual' }), 'Remaining points'),
      closed.length ? h('div', { class: 'velocity' },
        h('div', { class: 'vh' }, 'Velocity (last sprints)'),
        ...closed.map(c => h('div', { class: 'vrow' },
          h('span', { class: 'vname' }, c.name),
          h('span', { class: 'vbars' },
            h('span', { class: 'vbar committed', style: `width:${((c.committed || 0) / vmax) * 100}%`, title: `Committed ${c.committed || 0}` }),
            h('span', { class: 'vbar done', style: `width:${((c.completed || 0) / vmax) * 100}%`, title: `Completed ${c.completed || 0}` })),
          h('span', { class: 'vnum' }, `${c.completed || 0} / ${c.committed || 0}`)))) : null);
  }

  /* ---------- ticket drawer ---------- */
  function renderDrawer(t) {
    const field = (label, el) => h('label', { class: 'tfield' }, h('span', null, label), el);
    const sel = (value, options, onchange, aria) => h('select', { class: 'tin', 'aria-label': aria, onchange: (e) => onchange(e.target.value) },
      ...options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
    const set = (patch) => { updateTicket(t, patch); render(true); updateStatusChip(); };
    const title = h('textarea', { class: 'tin ttitle', rows: '2', 'aria-label': 'Title' }, t.title);
    title.addEventListener('change', () => set({ title: title.value.trim() || t.title }));
    title.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
    const desc = h('textarea', { class: 'tin tdesc', rows: '6', placeholder: 'Add a description, acceptance criteria, links…', 'aria-label': 'Description' }, t.description || '');
    desc.addEventListener('change', () => set({ description: desc.value }));
    desc.addEventListener('keydown', (e) => e.stopPropagation());
    const assignee = h('input', { class: 'tin', value: t.assignee || '', placeholder: 'Unassigned', list: 'forge-people', 'aria-label': 'Assignee' });
    assignee.addEventListener('change', () => set({ assignee: assignee.value.trim() }));
    assignee.addEventListener('keydown', (e) => e.stopPropagation());
    const people = [...new Set([B.gitUser, ...B.data.tickets.map(x => x.assignee)].filter(Boolean))];
    const labels = h('input', { class: 'tin', value: (t.labels || []).join(', '), placeholder: 'e.g. backend, api', 'aria-label': 'Labels' });
    labels.addEventListener('change', () => set({ labels: labels.value.split(',').map(x => x.trim()).filter(Boolean) }));
    labels.addEventListener('keydown', (e) => e.stopPropagation());

    const refs = B.refs[t.key] || { commits: [], code: [] };
    const sessions = (t.claude || []).map(id => {
      const e = S.claudeReg[id] || { id, status: 'open', title: '' };
      const running = claudeTerminalFor(id);
      const st = running ? 'running' : e.status === 'closed' ? 'closed' : 'not closed';
      return h('button', { type: 'button', class: 'tlink', title: id, onclick: () => resumeClaude(Object.assign({ cwd: B.folder }, e, { id })) },
        h('span', { class: `sdot ${running ? 'run' : e.status === 'closed' ? 'closed' : 'open'}` }),
        h('span', { class: 'tl-main' }, e.title || `Session ${id.slice(0, 8)}`), h('span', { class: 'tl-meta' }, st));
    });
    const onBranchNow = t.branch && B.branch === t.branch;
    const blockedBy = blockers(t);
    const linkRow = (x, onRemove, removeLabel) => h('div', { class: 'tlink chainrow' },
      h('button', { type: 'button', class: 'tl-open', title: `Open ${x.key}`, onclick: () => { B.selected = x.key; render(true); } },
        typeIcon(x.type), h('span', { class: 'ckey' }, x.key), h('span', { class: 'tl-main' }, x.title)),
      lozenge(x.status),
      h('button', { type: 'button', class: 'icon', 'aria-label': removeLabel, title: removeLabel, html: icon('close'), onclick: onRemove }));
    const before = deps(t), after = dependents(t);
    const chainSec = h('div', { class: 'tsec' },
      h('h3', null, h('span', { html: icon('chain') }), 'Chain', h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'chip sm', onclick: () => { B.view = 'chains'; render(); } }, 'View chains')),
      h('div', { class: 'chain-sub' }, h('span', { class: 'chain-lbl' }, 'Comes after · depends on'),
        h('button', { type: 'button', class: 'linkadd', onclick: () => pickLink(t, 'after') }, h('span', { html: icon('plus') }), 'Add')),
      before.length ? h('div', { class: 'tlinks' }, ...before.map(x => linkRow(x, () => { removeDependency(t, x.key); render(true); }, `Remove: ${t.key} no longer depends on ${x.key}`)))
        : h('div', { class: 'tl-meta' }, 'Nothing has to happen first.'),
      h('div', { class: 'chain-sub' }, h('span', { class: 'chain-lbl' }, 'Comes before · blocks'),
        h('button', { type: 'button', class: 'linkadd', onclick: () => pickLink(t, 'before') }, h('span', { html: icon('plus') }), 'Add')),
      after.length ? h('div', { class: 'tlinks' }, ...after.map(x => linkRow(x, () => { removeDependency(x, t.key); render(true); }, `Remove: ${x.key} no longer depends on ${t.key}`)))
        : h('div', { class: 'tl-meta' }, 'No tickets are waiting for this one.'));

    return h('aside', { class: 'tdrawer', 'aria-label': `Ticket ${t.key}` },
      h('div', { class: 'td-head' },
        typeIcon(t.type), h('span', { class: 'ckey' }, t.key), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'icon', title: 'Copy key', 'aria-label': 'Copy ticket key', html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>', onclick: () => { navigator.clipboard.writeText(t.key); toast(`Copied ${t.key}`, 1200); } }),
        h('button', { type: 'button', class: 'icon', title: 'Close', 'aria-label': 'Close ticket panel', html: icon('close'), onclick: () => { B.selected = null; render(true); } })),
      title,
      blockedBy.length && !isDone(t) ? h('div', { class: 'blocked-banner', role: 'status' }, h('span', { html: icon('lock') }),
        h('span', null, 'Blocked: waiting on ', ...blockedBy.flatMap((x, i) => [i ? ', ' : '', h('a', { href: '#', onclick: (e) => { e.preventDefault(); B.selected = x.key; render(true); } }, x.key)]), ` (${blockedBy.map(x => colName(x.status)).join(', ')})`)) : null,
      h('div', { class: 'tgrid' },
        field('Status', sel(t.status, cols().map(c => [c.id, c.name]), async v => { if (await okToMove(t, v)) set({ status: v }); else render(true); }, 'Status')),
        field('Sprint', sel(t.sprint || '', [...openSprints().map(s => [s.id, s.name]), ['', 'Backlog']], v => set({ sprint: v || null }), 'Sprint')),
        field('Type', sel(t.type, Object.entries(TYPES).map(([k, m]) => [k, m.label]), v => set({ type: v }), 'Type')),
        field('Priority', sel(t.priority, Object.entries(PRIOS).map(([k, m]) => [k, m.label]), v => set({ priority: v }), 'Priority')),
        field('Story points', sel(t.points || '', POINTS.map(p => [p || '', p || 'None']), v => set({ points: v ? Number(v) : null }), 'Story points')),
        field('Assignee', assignee)),
      h('datalist', { id: 'forge-people' }, ...people.map(p => h('option', { value: p }))),
      field('Labels', labels),
      field('Description', desc),
      chainSec,

      h('div', { class: 'tsec' },
        h('h3', null, h('span', { html: icon('branch') }), 'Branch'),
        t.branch ? h('div', { class: 'tbranch' }, h('code', null, t.branch), onBranchNow ? h('span', { class: 'tl-meta' }, 'checked out') : h('button', { type: 'button', class: 'chip', onclick: () => createBranch(t) }, 'Switch to branch'))
          : h('div', { class: 'tbranch' }, h('code', { class: 'muted' }, branchFor(t)), h('button', { type: 'button', class: 'chip', onclick: () => createBranch(t) }, 'Create branch'))),

      h('div', { class: 'tsec' },
        h('h3', null, h('span', { html: icon('claude') }), 'Claude', h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'primary sm', onclick: () => handToClaude(t), title: 'Start a Claude Code session with this ticket as the task' }, 'Hand to Claude')),
        sessions.length ? h('div', { class: 'tlinks' }, ...sessions) : h('div', { class: 'tl-meta' }, 'Opens a new terminal running Claude Code with this ticket as the prompt' + (t.branch ? ', on its branch.' : '.'))),

      h('div', { class: 'tsec' },
        h('h3', null, h('span', { html: icon('code') }), 'Code', h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'icon', 'aria-label': 'Refresh code references', title: 'Refresh', html: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>', onclick: () => refreshRefs(true) })),
        refs.commits.length || refs.code.length ? h('div', { class: 'tlinks' },
          ...refs.commits.slice(0, 20).map(c => h('div', { class: 'tlink static', title: `${c.hash}\n${c.author}, ${c.date}` },
            h('span', { html: icon('commit') }), h('code', null, c.short), h('span', { class: 'tl-main' }, c.subject), h('span', { class: 'tl-meta' }, c.date))),
          ...refs.code.slice(0, 30).map(r => h('button', { type: 'button', class: 'tlink', title: r.text, onclick: () => openFileAt(r.file, r.line) },
            h('span', { html: icon('code') }), h('span', { class: 'tl-main mono' }, `${r.rel}:${r.line}`), h('span', { class: 'tl-meta' }, r.text.slice(0, 40)))))
          : h('div', { class: 'tl-meta' }, `Mention ${t.key} in a commit message or a code comment and it shows up here.`)),

      h('div', { class: 'td-foot' },
        h('span', { class: 'tl-meta' }, `Created ${ago(t.created)} · updated ${ago(t.updated)}`),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'chip danger', onclick: async () => { if (await confirmModal(`Delete ${t.key}?`, `"${t.title}" will be removed from the board.`, 'Delete')) deleteTicket(t); } }, 'Delete')));
  }

  async function openFileAt(file, line) {
    const gi = S.groups.findIndex(g => g.active !== BOARD_PATH);
    await openFile(file, gi >= 0 ? gi : S.activeGroup);
    const g = S.groups[gi >= 0 ? gi : S.activeGroup];
    if (g && g.editor.getModel()) { g.editor.revealLineInCenter(line); g.editor.setPosition({ lineNumber: line, column: 1 }); g.editor.focus(); }
  }

  /* ---------- modals ---------- */
  function formModal({ title, fields = [], submit = 'OK', note, danger }) {
    return new Promise(resolve => {
      const prev = document.activeElement;
      const inputs = {};
      const form = h('form', { class: 'modal-box', role: 'dialog', 'aria-label': title },
        h('h2', null, title),
        note ? h('p', { class: 'mnote' }, note) : null,
        ...fields.map(f => {
          let el;
          if (f.type === 'textarea') el = h('textarea', { class: 'tin', rows: '3', name: f.name }, f.value || '');
          else if (f.type === 'select') el = h('select', { class: 'tin', name: f.name }, ...f.options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(f.value) }, l)));
          else el = h('input', { class: 'tin', name: f.name, type: f.type || 'text', value: f.value == null ? '' : f.value });
          inputs[f.name] = el;
          return h('label', { class: 'tfield' }, h('span', null, f.label), el);
        }),
        h('div', { class: 'mactions' },
          danger ? h('button', { type: 'button', class: 'chip danger', onclick: () => done(Object.assign(read(), { __danger: true })) }, danger) : null,
          h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'chip', onclick: () => done(null) }, 'Cancel'),
          h('button', { type: 'submit', class: 'primary' }, submit)));
      const overlay = h('div', { class: 'modal' }, form);
      const read = () => Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
      function done(v) { overlay.remove(); resolve(v); if (prev && prev.focus) prev.focus(); }
      form.addEventListener('submit', (e) => { e.preventDefault(); done(read()); });
      overlay.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') done(null); });
      overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) done(null); });
      document.body.append(overlay);
      (form.querySelector('input, textarea, select') || form.querySelector('.primary')).focus();
    });
  }
  async function confirmModal(title, note, ok) { return !!(await formModal({ title, note, submit: ok })); }
  async function quickCreate(fields = {}) {
    const v = await formModal({
      title: 'Create ticket', submit: 'Create',
      fields: [
        { name: 'title', label: 'Summary', value: '' },
        { name: 'type', label: 'Type', type: 'select', value: 'task', options: Object.entries(TYPES).map(([k, m]) => [k, m.label]) },
        { name: 'priority', label: 'Priority', type: 'select', value: 'medium', options: Object.entries(PRIOS).map(([k, m]) => [k, m.label]) },
        { name: 'points', label: 'Story points', type: 'select', value: '', options: POINTS.map(p => [p || '', p || 'None']) },
        { name: 'sprint', label: 'Sprint', type: 'select', value: activeSprint() ? activeSprint().id : '', options: [...openSprints().map(s => [s.id, s.name]), ['', 'Backlog']] },
        { name: 'description', label: 'Description', type: 'textarea', value: '' }
      ]
    });
    if (!v || !v.title) return null;
    const t = createTicket(Object.assign({ title: v.title, type: v.type, priority: v.priority, points: v.points ? Number(v.points) : null, sprint: v.sprint || null, description: v.description, assignee: B.gitUser || '' }, fields));
    B.selected = t.key;
    await open();
    render();
    return t;
  }

  /* ---------- pickers ---------- */
  function pickTicket() {
    if (!B.data) return;
    const items = B.data.tickets.slice().sort((a, b) => b.updated - a.updated).map(t => ({
      label: `${t.key}  ${t.title}`, detail: `${colName(t.status)}${t.sprint && sprint(t.sprint) ? ' · ' + sprint(t.sprint).name : ' · Backlog'}`,
      group: null, run: () => openTicket(t.key)
    }));
    items.unshift({ label: '+ Create ticket', detail: '', run: () => quickCreate() });
    openPicker({ placeholder: 'Go to ticket  ·  type a key or words from the title', items });
  }

  /* ---------- links from code and terminals ---------- */
  function ticketTooltip(t) { return `${t.key}: ${t.title} — ${colName(t.status)}${t.assignee ? ' · ' + t.assignee : ''}`; }
  function registerEditorLinks() {
    if (!window.monaco || registerEditorLinks.done) return;
    registerEditorLinks.done = true;
    monaco.languages.registerLinkProvider('*', {
      provideLinks(model) {
        if (!B.data) return { links: [] };
        const links = [];
        const re = keyRe();
        const n = Math.min(model.getLineCount(), 20000);
        for (let ln = 1; ln <= n; ln++) {
          const text = model.getLineContent(ln);
          if (!text.includes(B.data.key + '-')) continue;
          let m; re.lastIndex = 0;
          while ((m = re.exec(text))) {
            const t = ticket(m[0]);
            if (!t) continue;
            links.push({ range: new monaco.Range(ln, m.index + 1, ln, m.index + 1 + m[0].length), url: 'forge-ticket:' + m[0], tooltip: ticketTooltip(t) });
          }
        }
        return { links };
      }
    });
    monaco.languages.registerHoverProvider('*', {
      provideHover(model, pos) {
        if (!B.data) return null;
        const text = model.getLineContent(pos.lineNumber);
        const re = keyRe(); let m;
        while ((m = re.exec(text))) {
          if (pos.column >= m.index + 1 && pos.column <= m.index + 1 + m[0].length) {
            const t = ticket(m[0]); if (!t) return null;
            return { range: new monaco.Range(pos.lineNumber, m.index + 1, pos.lineNumber, m.index + 1 + m[0].length),
              contents: [{ value: `**${t.key}** · ${(TYPES[t.type] || TYPES.task).label} · ${colName(t.status)}${t.points ? ` · ${t.points} pts` : ''}` }, { value: t.title + (t.assignee ? `\n\nAssignee: ${t.assignee}` : '') + (blockers(t).length && !isDone(t) ? `\n\nWaiting on: ${blockers(t).map(x => x.key).join(', ')}` : '') + (dependents(t).length ? `\n\nBlocks: ${dependents(t).map(x => x.key).join(', ')}` : '') }, { value: '_Ctrl+click to open the ticket_' }] };
          }
        }
        return null;
      }
    });
    if (monaco.editor.registerLinkOpener) {
      monaco.editor.registerLinkOpener({ open(resource) { const s = resource.toString(); if (s.startsWith('forge-ticket:')) { openTicket(decodeURIComponent(s.slice(13))); return true; } return false; } });
    }
  }
  F.board.onOpenTicket((key) => openTicket(key));
  function attachTerminal(t) {
    try {
      t.xterm.registerLinkProvider({
        provideLinks(y, cb) {
          if (!B.data) return cb(undefined);
          const line = t.xterm.buffer.active.getLine(y - 1);
          if (!line) return cb(undefined);
          const text = line.translateToString(true);
          const re = keyRe(); let m; const out = [];
          while ((m = re.exec(text))) {
            const tk = ticket(m[0]); if (!tk) continue;
            out.push({ range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } }, text: m[0], decorations: { underline: true, pointerCursor: true },
              activate: () => openTicket(tk.key), hover: () => {} });
          }
          cb(out.length ? out : undefined);
        }
      });
    } catch (e) { console.warn('terminal ticket links', e); }
  }

  window.ForgeBoard = {
    load, open, openTicket, mount, unmount, attachTerminal, registerEditorLinks, onBranch, pickTicket, quickCreate, refreshRefs,
    get mountedIn() { return B.mountedIn; },
    get data() { return B.data; },
    get state() { return B; }
  };
})();
