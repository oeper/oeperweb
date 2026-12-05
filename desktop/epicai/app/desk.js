// What the Claude-style desktop features share: the native API, projects (a folder + instructions), the changes epic AI made to files,
// the commands it ran, and a tiny event bus. app.js fills in `host` (the open chat, dialogs, toasts) at start.
export const D = window.epicDesktop;
export const native = !!(D && D.fs);

export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// ── events ──
const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => { const h = e => fn(e.detail); bus.addEventListener(name, h); return () => bus.removeEventListener(name, h); };

/** filled in by app.js: cur(), chats(), save(), toast(msg), dialog(html), openChat(id), newChat(projectId), insertText(t), renderList() */
export const host = {};

// ── paths (Windows and macOS) ──
export const sepOf = p => (String(p).includes('\\') ? '\\' : '/');
export const baseName = p => String(p).split(/[\\/]/).filter(Boolean).pop() || String(p);
export const dirName = p => { const s = String(p).replace(/[\\/]+$/, ''); const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')); return i > 0 ? s.slice(0, i) : s; };
export const isAbs = p => /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(String(p));
export function join(base, rel) {
  if (!rel || rel === '.' || rel === './') return base;
  if (isAbs(rel)) return rel;
  const s = sepOf(base);
  const parts = String(rel).replace(/^\.[\\/]/, '').split(/[\\/]+/).filter(p => p && p !== '.');
  return String(base).replace(/[\\/]+$/, '') + s + parts.join(s);
}
export function relTo(root, p) {
  const r = String(root).replace(/[\\/]+$/, ''), q = String(p);
  const win = sepOf(r) === '\\';
  const a = win ? r.toLowerCase() : r, b = win ? q.toLowerCase() : q;
  if (b === a) return '.';
  if (b.startsWith(a) && /[\\/]/.test(q[r.length])) return q.slice(r.length + 1).replace(/\\/g, '/');
  return q;
}

// ── projects: a name, a folder epic AI may work in, instructions for every chat in it, how much it may do without asking ──
export const MODES = { ask: 'Ask before edits and commands', edits: 'Accept edits, ask before commands', all: 'Allow everything' };
export const projects = {
  list: load('epic-projects', []),
  save() { store('epic-projects', this.list); emit('projects'); },
  get(id) { return this.list.find(p => p.id === id) || null; },
  add(p) { const n = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: p.name || baseName(p.folder || '') || 'Project', folder: p.folder || '', instructions: p.instructions || '', mode: 'ask', createdAt: Date.now() }; this.list.unshift(n); this.save(); return n; },
  update(id, patch) { const p = this.get(id); if (p) { Object.assign(p, patch); this.save(); } return p; },
  remove(id) { this.list = this.list.filter(p => p.id !== id); this.save(); },
  byFolder(folder) { const f = String(folder).toLowerCase(); return this.list.find(p => String(p.folder).toLowerCase() === f) || null; },
};
export const chatProject = c => (c && c.projectId ? projects.get(c.projectId) : null);
export const curProject = () => chatProject(host.cur && host.cur());

// ── changes epic AI made to files, per chat, so the Changes pane can show diffs and undo them ──
const MAX_KEEP = 400000;   // characters of before/after text kept per change (bigger ones are listed without undo)
export const changes = {
  all: load('epic-changes', {}),
  forChat(id) { return this.all[id] || []; },
  add(chatId, rec) {
    const r = { id: 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), ...rec };
    if ((r.before || '').length > MAX_KEEP || (r.after || '').length > MAX_KEEP) { r.before = null; r.after = null; r.big = true; }
    (this.all[chatId] = this.all[chatId] || []).push(r);
    if (this.all[chatId].length > 120) this.all[chatId] = this.all[chatId].slice(-120);
    this.save(); emit('changes', chatId); return r;
  },
  update(chatId, id, patch) { const r = this.forChat(chatId).find(x => x.id === id); if (r) { Object.assign(r, patch); this.save(); emit('changes', chatId); } },
  save() {
    // localStorage is small: drop the text of the oldest chats' changes until it fits
    while (!store('epic-changes', this.all)) {
      const ids = Object.keys(this.all).sort((a, b) => (this.all[a].at(-1)?.at || 0) - (this.all[b].at(-1)?.at || 0));
      const victim = ids.find(id => this.all[id].some(r => r.before != null || r.after != null));
      if (!victim) { this.all = {}; store('epic-changes', this.all); return; }
      this.all[victim].forEach(r => { r.before = null; r.after = null; r.big = true; });
    }
  },
  forget(chatId) { delete this.all[chatId]; this.save(); },
};

// ── commands epic AI ran (this session only) ──
export const runs = [];
export function addRun(r) { runs.unshift(r); if (runs.length > 60) runs.length = 60; emit('runs'); return r; }

// ── a small line diff for the Changes pane and the edit approval cards ──
export function lineDiff(a, b, context = 3) {
  const A = String(a || '').split('\n'), B = String(b || '').split('\n');
  // trim the common start and end so the table stays small
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e);
  let ops = [];
  if (a2.length * b2.length > 4e6) { ops = [...a2.map(t => ['-', t]), ...b2.map(t => ['+', t])]; }
  else {
    const n = a2.length, m = b2.length, L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) { if (a2[i] === b2[j]) { ops.push([' ', a2[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) ops.push(['-', a2[i++]]); else ops.push(['+', b2[j++]]); }
    while (i < n) ops.push(['-', a2[i++]]); while (j < m) ops.push(['+', b2[j++]]);
  }
  const full = [...A.slice(Math.max(0, s - context), s).map(t => [' ', t]), ...ops, ...A.slice(A.length - e, A.length - e + context).map(t => [' ', t])];
  const firstLine = Math.max(0, s - context) + 1;
  return { ops: full, firstLine, adds: ops.filter(o => o[0] === '+').length, dels: ops.filter(o => o[0] === '-').length };
}
export function diffHtml(d, max = 600) {
  let ln = d.firstLine, rows = '';
  for (const [k, t] of d.ops.slice(0, max)) {
    const cls = k === '+' ? 'add' : k === '-' ? 'del' : '';
    rows += `<div class="dl ${cls}"><span class="dn">${k === '+' ? '' : ln}</span><span class="dk">${k === ' ' ? '' : k}</span><span class="dt">${esc(t) || ' '}</span></div>`;
    if (k !== '+') ln++;
  }
  if (d.ops.length > max) rows += `<div class="dl more">… ${d.ops.length - max} more lines</div>`;
  return `<div class="diff">${rows}</div>`;
}

// ── small helpers for panes ──
export function sizeText(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
export function ago(ts) { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }

/** asks for a folder with the system picker and makes (or finds) the project for it; resolves the project or null */
export async function pickProjectFolder() {
  const f = await D.fs.pickFolder();
  if (!f) return null;
  return projects.byFolder(f) || projects.add({ folder: f, name: baseName(f) });
}

/** a yes/no question in the app's own dialog (WebViews differ in how they show confirm()) */
export function confirmBox(title, text, ok = 'OK', danger = false) {
  return new Promise(res => {
    const d = host.dialog(`<h2>${esc(title)}</h2>${text ? `<div class="sub">${esc(text)}</div>` : ''}<div class="actions"><button class="btn ghost" data-close>Cancel</button><button class="btn${danger ? ' danger' : ''}" id="cbOk">${esc(ok)}</button></div>`);
    let done = false; const finish = v => { if (done) return; done = true; d.close(); res(v); };
    d.root.querySelector('#cbOk').addEventListener('click', () => finish(true));
    d.root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => finish(false)));
    document.getElementById('overlay').addEventListener('click', e => { if (e.target.id === 'overlay') finish(false); }, { once: true });
  });
}
