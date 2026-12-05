// Full pages in the main column, like the Claude app's sidebar destinations: Projects, Plugins, Artifacts; and the Ctrl+K search.
import { D, native, el, esc, host, on, projects, changes, relTo, baseName, ago, MODES, confirmBox, pickProjectFolder } from './desk.js';
import * as plugins from './plugins.js';
import { open as openPane } from './layout.js';
import { activityTitle, openActivity } from './ai-activity.js';

let current = null, cleanup = null;
export const pageOpen = () => current;

export function showPage(name, arg) {
  const page = document.getElementById('page');
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  current = name;
  document.body.classList.add('on-page');
  page.hidden = false; page.innerHTML = ''; page.scrollTop = 0;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === name));
  if (name === 'projects') cleanup = arg ? projectPage(page, arg) : projectsPage(page);
  else if (name === 'plugins') cleanup = plugins.renderPage(page);
  else if (name === 'artifacts') cleanup = artifactsPage(page);
  document.getElementById('title').textContent = name === 'projects' && arg ? (projects.get(arg) || {}).name || 'Project' : name[0].toUpperCase() + name.slice(1);
}
export function closePage() {
  if (!current) return;
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  current = null;
  const page = document.getElementById('page'); page.hidden = true; page.innerHTML = '';
  document.body.classList.remove('on-page');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
}

// ── projects ──
function projectsPage(root) {
  root.innerHTML = `<div class="page-head"><h1>Projects</h1><button class="btn" data-a="new"><span class="ms">add</span>New project</button></div><div class="sub page-sub">A project is a folder on this computer plus instructions. Chats in a project can read and edit its files, run commands in it, and follow its instructions.</div><div class="proj-grid"></div>`;
  const grid = root.querySelector('.proj-grid');
  const draw = () => {
    grid.innerHTML = '';
    if (!projects.list.length) grid.innerHTML = '<div class="pane-empty big"><span class="ms">folder_special</span><div>No projects yet.</div></div>';
    for (const p of projects.list) {
      const n = host.chats().filter(c => c.projectId === p.id && c.messages.length).length;
      const card = el('button', 'proj-card', `<span class="ms">folder</span><div class="proj-name"></div><div class="proj-path"></div><div class="proj-meta">${n} chat${n === 1 ? '' : 's'}</div>`);
      card.querySelector('.proj-name').textContent = p.name; card.querySelector('.proj-path').textContent = p.folder || 'No folder';
      card.addEventListener('click', () => showPage('projects', p.id));
      grid.appendChild(card);
    }
  };
  root.querySelector('[data-a=new]').onclick = async () => { if (!native) return; const p = await pickProjectFolder(); if (p) showPage('projects', p.id); };
  draw();
  return on('projects', draw);
}
function projectPage(root, id) {
  const p = projects.get(id);
  if (!p) { projectsPage(root); return null; }
  root.innerHTML = `<div class="page-head"><button class="icon-btn" data-a="back" title="All projects"><span class="ms">arrow_back</span></button><h1 class="pname" contenteditable="plaintext-only" spellcheck="false"></h1><button class="btn" data-a="chat"><span class="ms">edit_square</span>New chat</button></div>
    <div class="proj-cols"><div class="proj-main"><div class="proj-sec">Chats</div><div class="proj-chats"></div></div>
    <div class="proj-side">
      <div class="proj-sec">Folder</div><div class="proj-folder"><span class="ms">folder</span><span class="pf"></span></div><div class="proj-btns"><button class="btn ghost sm" data-a="files">Show files</button><button class="btn ghost sm" data-a="term">Terminal here</button><button class="btn ghost sm" data-a="folder">Change</button></div>
      <div class="proj-sec">Instructions</div><textarea class="proj-ins" placeholder="How epic AI should work in this project: the stack, conventions, what to avoid, how to test…" spellcheck="false"></textarea>
      <div class="proj-sec">Permissions</div><select class="proj-mode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <div class="proj-danger"><button class="btn danger sm" data-a="delete">Remove project</button></div>
    </div></div>`;
  const name = root.querySelector('.pname'), ins = root.querySelector('.proj-ins'), mode = root.querySelector('.proj-mode');
  name.textContent = p.name; ins.value = p.instructions || ''; mode.value = p.mode || 'ask';
  root.querySelector('.pf').textContent = p.folder || 'none';
  name.addEventListener('blur', () => { const v = name.textContent.trim().slice(0, 60); if (v && v !== p.name) { projects.update(id, { name: v }); host.renderList(); document.getElementById('title').textContent = v; } else name.textContent = p.name; });
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
  let t = 0; ins.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => projects.update(id, { instructions: ins.value.slice(0, 6000) }), 400); });
  mode.addEventListener('change', () => projects.update(id, { mode: mode.value }));
  const chatsEl = root.querySelector('.proj-chats');
  const drawChats = () => {
    chatsEl.innerHTML = '';
    const list = host.chats().filter(c => c.projectId === id && c.messages.length).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!list.length) chatsEl.innerHTML = '<div class="tree-msg">No chats in this project yet.</div>';
    for (const c of list) {
      const r = el('button', 'proj-chat', `<span class="nm"></span><span class="when">${ago(c.updatedAt || 0)}</span>`);
      r.querySelector('.nm').textContent = c.title || 'new chat';
      r.onclick = () => host.openChat(c.id);
      chatsEl.appendChild(r);
    }
  };
  drawChats();
  root.querySelector('[data-a=back]').onclick = () => showPage('projects');
  root.querySelector('[data-a=chat]').onclick = () => host.newChat(id);
  root.querySelector('[data-a=files]').onclick = () => { host.newChat(id); openPane('files'); };
  root.querySelector('[data-a=term]').onclick = () => openPane('terminal', { cwd: p.folder });
  root.querySelector('[data-a=folder]').onclick = async () => { const f = await D.fs.pickFolder(); if (f) { projects.update(id, { folder: f }); root.querySelector('.pf').textContent = f; } };
  root.querySelector('[data-a=delete]').onclick = async () => {
    if (!(await confirmBox('Remove ' + p.name + '?', 'Its chats stay (outside any project). No files are deleted.', 'Remove', true))) return;
    host.chats().forEach(c => { if (c.projectId === id) delete c.projectId; });
    projects.remove(id); host.save(); host.renderList(); showPage('projects');
  };
  return null;
}

// ── artifacts: what epic AI made (files it wrote, activities, pictures) ──
function artifactsPage(root) {
  root.innerHTML = `<div class="page-head"><h1>Artifacts</h1></div><div class="sub page-sub">Things epic AI made for you: files it created or edited, interactive activities, and pictures.</div><div class="art-list"></div>`;
  const list = root.querySelector('.art-list');
  const items = [];
  for (const c of host.chats()) {
    c.messages.forEach((m, i) => {
      if (m.role !== 'assistant') return;
      for (const mm of String(m.content || '').matchAll(/```activity\s*\n([\s\S]*?)```/g)) items.push({ kind: 'activity', at: c.updatedAt || 0, title: activityTitle(mm[1]), chat: c, src: mm[1] });
      for (const p of m.images || []) items.push({ kind: 'picture', at: c.updatedAt || 0, title: String(p.prompt || 'Picture').slice(0, 80), chat: c });
      void i;
    });
    const seen = new Set();
    for (const r of [...changes.forChat(c.id)].reverse()) { if (seen.has(r.path)) continue; seen.add(r.path); const pr = projects.get(c.projectId); items.push({ kind: 'file', at: r.at, title: pr ? relTo(pr.folder, r.path) : baseName(r.path), path: r.path, chat: c }); }
  }
  items.sort((a, b) => b.at - a.at);
  if (!items.length) { list.innerHTML = '<div class="pane-empty big"><span class="ms">auto_awesome</span><div>Nothing yet. Ask epic AI for a quiz, a picture or a change to your files.</div></div>'; return null; }
  const ICON = { activity: 'interactive_space', picture: 'image', file: 'description' };
  for (const it of items.slice(0, 300)) {
    const r = el('div', 'art-item', `<span class="ms">${ICON[it.kind]}</span><div class="plug-txt"><div class="plug-name"></div><div class="plug-desc"></div></div><span class="when">${ago(it.at)}</span>`);
    r.querySelector('.plug-name').textContent = it.title; r.querySelector('.plug-desc').textContent = (it.kind === 'file' ? 'File · ' : it.kind === 'activity' ? 'Activity · ' : 'Picture · ') + (it.chat.title || 'chat');
    r.onclick = () => { if (it.kind === 'activity') openActivity(it.src); else if (it.kind === 'file') { host.openChat(it.chat.id); openPane('files', { path: it.path }); } else host.openChat(it.chat.id); };
    list.appendChild(r);
  }
  return null;
}

// ── search (Ctrl+K) ──
export function openSearch() {
  if (document.querySelector('.search-dlg')) return;
  const o = el('div', 'search-dlg', `<div class="sd-box"><label class="sd-in"><span class="ms">search</span><input placeholder="Search chats and projects" spellcheck="false"></label><div class="sd-list"></div><div class="sd-foot">↑↓ to move · Enter to open · Esc to close</div></div>`);
  document.body.appendChild(o);
  const input = o.querySelector('input'), list = o.querySelector('.sd-list');
  let rows = [], at = 0;
  const close = () => o.remove();
  o.addEventListener('mousedown', e => { if (e.target === o) close(); });
  const fill = () => {
    const q = input.value.trim().toLowerCase();
    const res = [];
    for (const p of projects.list) if (!q || p.name.toLowerCase().includes(q)) res.push({ icon: 'folder', title: p.name, sub: 'Project', go: () => showPage('projects', p.id) });
    for (const c of host.chats().filter(c => c.messages.length).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))) {
      const t = (c.title || '').toLowerCase();
      let snip = '';
      if (q && !t.includes(q)) { const m = c.messages.find(m => String(m.content || '').toLowerCase().includes(q)); if (!m) continue; const s = String(m.content); const i = s.toLowerCase().indexOf(q); snip = (i > 30 ? '…' : '') + s.slice(Math.max(0, i - 30), i + 70).replace(/\s+/g, ' '); }
      const pr = c.projectId && projects.get(c.projectId);
      res.push({ icon: 'chat_bubble', title: c.title || 'new chat', sub: snip || ((pr ? pr.name + ' · ' : '') + ago(c.updatedAt || 0)), go: () => host.openChat(c.id) });
      if (res.length > 60) break;
    }
    rows = res; at = 0; draw();
  };
  const draw = () => {
    list.innerHTML = rows.length ? '' : '<div class="tree-msg">Nothing found.</div>';
    rows.forEach((r, i) => {
      const b = el('button', 'sd-row' + (i === at ? ' on' : ''), `<span class="ms">${r.icon}</span><span class="sd-t"></span><span class="sd-s"></span>`);
      b.querySelector('.sd-t').textContent = r.title; b.querySelector('.sd-s').textContent = r.sub;
      b.onclick = () => { close(); r.go(); };
      list.appendChild(b);
    });
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', fill);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % Math.max(1, rows.length); draw(); }
    else if (e.key === 'Enter' && rows[at]) { close(); rows[at].go(); }
  });
  fill(); input.focus();
}
