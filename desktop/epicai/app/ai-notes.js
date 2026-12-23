// epic AI's notes (knowledge base): what epic AI keeps for you across every chat and device. Opened from the drawer or the "Notes" chip under an answer.
// Reads/writes the worker (src/kb.js): GET /api/kb, PUT /api/kb {id?, title, body, tags}, DELETE /api/kb/<id>. The model edits the same notes while chatting (kb_write).
// Identical copy in desktop/epicai/app/ai-notes.js.
export function mountNotes({ button, call, getUser }) {
  let overlay = null, notes = [], max = 150, q = '', editing = null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const BTN = 'background:none;border:1px solid rgba(128,128,128,.4);color:inherit;border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit;font-size:13px';
  const PRIMARY = 'background:var(--md-sys-color-primary,#a8c7fa);color:var(--md-sys-color-on-primary,#062e6f);border:0;border-radius:999px;padding:7px 16px;cursor:pointer;font:inherit;font-size:13px;font-weight:500';
  const FIELD = 'width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:1px solid rgba(128,128,128,.4);background:var(--md-sys-color-surface-variant,#2b2b2b);color:inherit;font:inherit;font-size:14px';
  function ago(ts) { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
  async function load() { try { const r = await call('GET', '/api/kb'); notes = r.notes || []; max = r.max || max; return true; } catch { return false; } }
  function shell() {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:230;background:rgba(0,0,0,.5);display:none;align-items:center;justify-content:center;padding:16px';
      overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
      overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      document.body.appendChild(overlay);
    }
    overlay.style.display = 'flex';
    return overlay;
  }
  function close() { if (overlay) overlay.style.display = 'none'; }
  const frame = inner => '<div style="background:var(--md-sys-color-surface-container,#1e1f20);color:var(--md-sys-color-on-surface,#e3e3e3);border-radius:20px;max-width:620px;width:100%;max-height:86vh;overflow:auto;padding:20px;box-sizing:border-box">' + inner + '</div>';

  function paintList() {
    const root = shell();
    const f = q.trim().toLowerCase();
    const shown = f ? notes.filter(n => (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(f)) : notes;
    root.innerHTML = frame(
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b style="font-size:1.15em;flex:1">Your notes</b><button data-act="new" style="' + PRIMARY + '">New note</button><button data-act="close" aria-label="close" style="background:none;border:0;color:inherit;font-size:1.4em;cursor:pointer">×</button></div>' +
      '<p style="margin:0 0 12px;font-size:12px;opacity:.7">What epic AI knows about your projects, plans and things you taught it, on every device. It reads these when a question might be covered and updates them as you chat. Anything you write or change here is treated as true. (' + notes.length + ' of ' + max + ')</p>' +
      '<input data-q placeholder="Search your notes" value="' + esc(q) + '" style="' + FIELD + ';margin-bottom:12px">' +
      (shown.length ? shown.map(n => '<div data-id="' + esc(n.id) + '" style="border:1px solid rgba(128,128,128,.3);border-radius:14px;padding:12px;margin-bottom:10px;cursor:pointer"><div style="display:flex;gap:8px;align-items:baseline"><b style="flex:1">' + esc(n.title) + '</b><span style="opacity:.6;font-size:.8em">' + ago(n.updated) + (n.source === 'ai' ? ' · by epic AI' : '') + '</span></div><div style="margin-top:4px;font-size:13px;opacity:.8;white-space:pre-wrap;max-height:4.4em;overflow:hidden">' + esc(n.body.slice(0, 220)) + '</div>' + ((n.tags || []).length ? '<div style="margin-top:6px;font-size:11px;opacity:.6">' + n.tags.map(t => '#' + esc(t)).join(' ') + '</div>' : '') + '</div>').join('')
        : '<p style="opacity:.7">' + (f ? 'No note matches.' : 'No notes yet. As you chat, epic AI writes notes here about things worth keeping, or press New note to write one yourself.') + '</p>'));
    const card = root.firstChild;
    const qi = card.querySelector('[data-q]');
    qi.addEventListener('input', () => { q = qi.value; const at = qi.selectionStart; paintList(); const n = overlay.querySelector('[data-q]'); n.focus(); n.setSelectionRange(at, at); });
    card.addEventListener('click', e => {
      const b = e.target.closest('button'); if (b && b.dataset.act === 'close') return close();
      if (b && b.dataset.act === 'new') return edit(null);
      const row = e.target.closest('[data-id]'); if (row) edit(notes.find(n => n.id === row.dataset.id));
    });
  }
  function edit(n) {
    editing = n;
    const root = shell();
    root.innerHTML = frame(
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><b style="font-size:1.15em;flex:1">' + (n ? 'Edit note' : 'New note') + '</b><button data-act="back" style="' + BTN + '">Back</button></div>' +
      '<input data-t maxlength="80" placeholder="Title" value="' + esc(n ? n.title : '') + '" style="' + FIELD + ';margin-bottom:10px">' +
      '<textarea data-b rows="10" maxlength="4000" placeholder="What should epic AI know? Short, factual lines work best." style="' + FIELD + ';resize:vertical;margin-bottom:10px">' + esc(n ? n.body : '') + '</textarea>' +
      '<input data-g maxlength="100" placeholder="Tags, separated by commas (optional)" value="' + esc(n ? (n.tags || []).join(', ') : '') + '" style="' + FIELD + ';margin-bottom:6px">' +
      '<div data-msg style="color:var(--md-sys-color-error,#f2b8b5);font-size:13px;min-height:18px"></div>' +
      '<div style="display:flex;gap:8px;margin-top:6px"><button data-act="save" style="' + PRIMARY + '">Save</button>' + (n ? '<button data-act="del" style="' + BTN + ';color:var(--md-sys-color-error,#f2b8b5)">Delete</button>' : '') + '</div>');
    const card = root.firstChild, msg = card.querySelector('[data-msg]');
    card.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'back') { await load(); paintList(); }
      if (b.dataset.act === 'del') { if (!confirm('Delete this note? epic AI will forget it.')) return; try { await call('DELETE', '/api/kb/' + n.id); } catch { msg.textContent = 'Could not delete it.'; return; } await load(); paintList(); }
      if (b.dataset.act === 'save') {
        const title = card.querySelector('[data-t]').value.trim(), body = card.querySelector('[data-b]').value.trim();
        if (!title || !body) { msg.textContent = 'A note needs a title and some text.'; return; }
        try { await call('PUT', '/api/kb', { id: n ? n.id : undefined, title, body, tags: card.querySelector('[data-g]').value.split(',').map(s => s.trim()).filter(Boolean), source: 'app' }); }
        catch (err) { msg.textContent = (err && err.message) || 'Could not save it.'; return; }
        await load(); paintList();
      }
    });
    card.querySelector('[data-t]').focus();
  }
  async function open(focusTitle) {
    if (!getUser()) { alert('Sign in to use your notes.'); return; }
    shell().innerHTML = frame('Loading…');
    if (!(await load())) { overlay.firstChild.textContent = 'Could not load your notes.'; return; }
    const hit = focusTitle && notes.find(n => n.title.toLowerCase() === String(focusTitle).toLowerCase());
    q = ''; if (hit) edit(hit); else paintList();
  }
  if (button) button.addEventListener('click', () => open());
  return { open, close };
}
