// Tasks pane: epic AI's to-do list for the open chat (it keeps it with the update_tasks tool), the commands it ran,
// and the tasks it runs for you on a schedule (daily briefs, page watches; from the inbox API).
import { el, esc, on, host, runs, ago } from './desk.js';
import { register } from './layout.js';

const ICON = { done: 'check_circle', in_progress: 'pending', pending: 'radio_button_unchecked' };

register({
  id: 'tasks', icon: 'checklist', title: 'Tasks', toolbar: true,
  create(box) {
    box.classList.add('tasks-pane');
    box.innerHTML = '<div class="tlist"></div>';
    const list = box.querySelector('.tlist');
    const openRuns = new Set();
    let scheduled = null;
    async function loadScheduled() {
      if (!host.user || !host.user()) { scheduled = []; return; }
      try { const r = await host.call('GET', '/api/inbox'); scheduled = r.tasks || []; } catch { scheduled = []; }
      render();
    }
    function render() {
      const c = host.cur && host.cur();
      const todo = (c && c.todo) || [];
      list.innerHTML = '';
      const sec = (title, n) => list.appendChild(el('div', 'tsec', `${esc(title)}${n != null ? `<span>${n}</span>` : ''}`));
      sec('To-dos', todo.length ? `${todo.filter(t => t.status === 'done').length}/${todo.length}` : null);
      if (!todo.length) list.appendChild(el('div', 'tree-msg', 'For bigger jobs epic AI writes its plan here and ticks it off as it works.'));
      for (const t of todo) list.appendChild(el('div', 'todo ' + (t.status || 'pending'), `<span class="ms">${ICON[t.status] || ICON.pending}</span><span>${esc(t.text)}</span>`));
      const mine = runs.filter(r => !c || r.chatId === c.id);
      sec('Commands', mine.length || null);
      if (!mine.length) list.appendChild(el('div', 'tree-msg', 'Commands epic AI runs in this chat show up here with their output.'));
      for (const r of mine) {
        const row = el('div', 'run' + (openRuns.has(r) ? ' open' : ''), `<div class="run-head"><span class="ms ${r.status}">${r.status === 'running' ? 'progress_activity' : r.status === 'ok' ? 'check_circle' : r.status === 'denied' ? 'block' : 'error'}</span><code>${esc(r.command)}</code><span class="when">${r.status === 'running' ? 'running' : (r.code != null ? 'exit ' + r.code + ' · ' : '') + ago(r.at)}</span></div><pre class="run-out"></pre>`);
        const out = row.querySelector('.run-out'); if (openRuns.has(r)) out.textContent = r.output || '(no output)';
        row.querySelector('.run-head').addEventListener('click', () => { if (openRuns.has(r)) openRuns.delete(r); else openRuns.add(r); row.classList.toggle('open'); out.textContent = r.output || '(no output)'; });
        list.appendChild(row);
      }
      sec('Scheduled', scheduled && scheduled.length ? scheduled.length : null);
      if (!scheduled) list.appendChild(el('div', 'tree-msg', 'Loading…'));
      else if (!scheduled.length) list.appendChild(el('div', 'tree-msg', 'Ask epic AI to do something every day or to watch a page, and it shows up here. Results go to your inbox.'));
      else for (const t of scheduled) list.appendChild(el('div', 'todo', `<span class="ms">schedule</span><span>${esc(t.title || t.kind || 'Task')}<small>${esc(t.when || (t.kind === 'brief' && t.at_hour != null ? `daily at ${String(t.at_hour).padStart(2, '0')}:00 UTC` : t.every_h ? `every ${t.every_h} hours` : ''))}</small></span>`));
    }
    const offs = [on('runs', render), on('chat', render), on('tasks', render), on('account', loadScheduled)];
    render(); loadScheduled();
    return { show: () => { render(); loadScheduled(); }, destroy: () => offs.forEach(f => f()) };
  },
});
