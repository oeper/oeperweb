// The epic AI inbox: results of scheduled tasks (a daily brief, "watch this page"), shown in a panel from the drawer, with an unread badge.
// The model creates the tasks while chatting (worker src/tasks.js); this only reads GET /api/inbox, marks things read and cancels tasks.
export function mountInbox({ button, badge, call, getUser, onAccountChange, parse }) {
  let overlay = null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function unread() {
    if (!getUser()) { badge.style.display = 'none'; return; }
    try { const r = await call('GET', '/api/inbox/unread'); badge.textContent = r.unread; badge.style.display = r.unread ? '' : 'none'; } catch {}
  }
  function ago(ts) { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
  async function open() {
    if (!getUser()) { alert('Sign in to use your inbox.'); return; }
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
      overlay.addEventListener('click', e => { if (e.target === overlay) overlay.style.display = 'none'; });
      document.body.appendChild(overlay);
    }
    overlay.style.display = 'flex';
    overlay.innerHTML = '<div style="background:var(--md-sys-color-surface-container,#1e1f20);color:var(--md-sys-color-on-surface,#e3e3e3);border-radius:20px;max-width:560px;width:100%;max-height:85vh;overflow:auto;padding:20px">Loading…</div>';
    let data; try { data = await call('GET', '/api/inbox'); } catch (e) { overlay.firstChild.textContent = 'Could not load your inbox.'; return; }
    const card = overlay.firstChild;
    const items = data.items || [], tasks = data.tasks || [];
    card.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><b style="font-size:1.15em;flex:1">Inbox</b>' + (items.length ? '<button data-act="clear" style="background:none;border:0;color:inherit;opacity:.7;cursor:pointer">clear all</button>' : '') + '<button data-act="close" style="background:none;border:0;color:inherit;font-size:1.3em;cursor:pointer">×</button></div>' +
      (items.length ? items.map(i => '<div style="border:1px solid rgba(128,128,128,.3);border-radius:14px;padding:12px;margin-bottom:10px"><div style="display:flex;gap:8px;align-items:baseline"><b style="flex:1">' + esc(i.title || 'Message') + (i.read ? '' : ' <span style="color:var(--md-sys-color-primary,#a8c7fa)">•</span>') + '</b><span style="opacity:.6;font-size:.8em">' + ago(i.ts) + '</span></div><div class="ib-body" style="margin-top:6px;line-height:1.45">' + (parse ? parse(i.body) : esc(i.body).replace(/\n/g, '<br>')) + '</div></div>').join('') : '<p style="opacity:.7">Nothing yet. Ask epic AI things like “every morning at 7:30 give me the weather and top news” or “check this page every day and tell me if the price drops”: the results show up here.</p>') +
      (tasks.length ? '<div style="margin-top:14px"><b>Running for you</b>' + tasks.map(t => '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(128,128,128,.2)"><span style="flex:1">' + esc(t.title) + '<br><span style="opacity:.6;font-size:.8em">' + (t.kind === 'brief' ? 'daily' : 'every ' + t.every_h + ' h') + ' · ran ' + t.runs + ' times</span></span><button data-cancel="' + esc(t.id) + '" style="background:none;border:1px solid rgba(128,128,128,.4);color:inherit;border-radius:10px;padding:4px 10px;cursor:pointer">stop</button></div>').join('') + '</div>' : '');
    card.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'close') overlay.style.display = 'none';
      if (b.dataset.act === 'clear') { await call('POST', '/api/inbox/delete', { id: 'all' }); open(); }
      if (b.dataset.cancel) { await call('DELETE', '/api/tasks/' + b.dataset.cancel); open(); }
    });
    if (items.some(i => !i.read)) { call('POST', '/api/inbox/read', { ids: 'all' }).then(unread).catch(() => {}); }
  }
  button.addEventListener('click', open);
  onAccountChange(unread); unread();
  setInterval(unread, 5 * 60 * 1000);
}
