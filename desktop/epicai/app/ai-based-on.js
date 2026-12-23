// "Based on" row under an answer: the things besides the chat itself that an answer drew on (the web, your memory file, earlier chats,
// pages or files you attached). Each chip can be tapped for the detail. Same idea as the Android app's row; identical copy in desktop/epicai/app/.
// refs = [{ l: 'Web', n: ['Searching the web for "x"'] }, ...]  (stored on the answer message as `refs`)

const MAX_NOTES = 8;
const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Collects the refs of one turn while the request is built and streamed. */
export function makeRefs() {
  const map = new Map();
  return {
    add(label, note) {
      label = clip(label, 28); if (!label) return;
      if (!map.has(label)) map.set(label, []);
      const n = map.get(label);
      if (note) { note = clip(note, 160); if (!n.includes(note) && n.length < MAX_NOTES) n.push(note); }
    },
    has: label => map.has(clip(label, 28)),
    list: () => [...map].map(([l, n]) => ({ l, n })),
  };
}

/** Add the web chips for a worker status line ("Searching the web for …", "Reading host"). */
export function refFromStatus(refs, status) {
  const s = String(status || '');
  if (/^Searching/i.test(s)) refs.add('Web', s);
  else if (/^Reading/i.test(s)) refs.add('Web page', s);
}

let styled = false;
function style() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = `
.based-on{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin:2px 0 0 -4px;font-size:12px;color:var(--md-sys-color-on-surface-variant,#999)}
.based-on .bo-chip{font:inherit;color:inherit;background:none;border:0;border-radius:999px;width:26px;height:26px;opacity:.8;padding:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.based-on .bo-chip .material-symbols-rounded{font-size:16px}
.msg-actions .based-on{flex-wrap:nowrap;margin:0 0 0 4px;padding-left:6px;border-left:1px solid var(--md-sys-color-outline-variant,#555);align-self:center}
.based-on .bo-chip:hover,.based-on .bo-chip:focus-visible{opacity:1;background:color-mix(in srgb,var(--md-sys-color-on-surface,#fff) 8%,transparent)}
.bo-back{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}
.bo-card{background:var(--md-sys-color-surface-container-high,var(--md-sys-color-surface,#2b2b2b));color:var(--md-sys-color-on-surface,#eee);border-radius:20px;padding:20px 22px;max-width:420px;width:100%;max-height:80vh;overflow:auto;box-shadow:0 8px 40px rgba(0,0,0,.4)}
.bo-card h3{margin:0 0 10px;font-size:17px;font-weight:600}
.bo-card p{margin:0 0 8px;font-size:14px;line-height:1.45}
.bo-card ul{margin:0 0 8px;padding-left:18px;font-size:14px;line-height:1.5}
.bo-card button.bo-link{display:block;background:none;border:0;color:var(--md-sys-color-primary,#8ab4f8);font:inherit;font-size:14px;padding:4px 0;cursor:pointer;text-align:left}
.bo-card .bo-row{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
.bo-card .bo-row button{font:inherit;background:none;border:0;color:var(--md-sys-color-primary,#8ab4f8);padding:6px 10px;cursor:pointer;border-radius:8px}
`;
  document.head.appendChild(st);
}

const ICONS = { 'Web': 'public', 'Web page': 'article', 'Memory': 'psychology', 'Notes': 'sticky_note_2', 'Earlier chats': 'forum', 'Link': 'link', 'Your screen': 'visibility' };
const iconFor = label => ICONS[label] || 'description';   // anything else is a page or file that was attached

function detail(ref, h) {
  const notes = ref.n || [];
  const li = a => '<ul>' + a.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
  switch (ref.l) {
    case 'Web': case 'Web page':
      return '<p>What it looked up to write this answer:</p>' + (notes.length ? li(notes) : '<p>It searched the web.</p>');
    case 'Memory':
      return '<p>It used what it has learned about you (your memory file): for example your name, interests or how you like answers. You can read, edit or switch that off in your memory settings.</p>';
    case 'Notes':
      return '<p>' + (notes.some(x => /\(saved\)$/.test(x)) ? 'It read or saved these notes of yours:' : 'It read these notes of yours:') + '</p>' + (notes.length ? li(notes) : '');
    case 'Earlier chats': {
      const chats = notes.map(n => ({ id: n.split('\u0001')[0], title: n.includes('\u0001') ? n.split('\u0001').slice(1).join('') : n }));
      return '<p>These chats of yours matched what you wrote' + (h.openChat ? '. Click one to open it:' : ':') + '</p>'
        + (chats.length ? chats.map((c, i) => h.openChat && (!h.chatExists || h.chatExists(c.id)) ? `<button class="bo-link" data-chat="${i}">${esc(c.title || 'Chat')}</button>` : `<p>• ${esc(c.title || 'Chat')}</p>`).join('') : '<p>It drew on your other chats.</p>');
    }
    case 'Link': return '<p>It opened the link in your message and read the page.</p>';
    default: return `<p>${notes.length ? esc(notes[0]) : 'A page or file you attached: it read “' + esc(ref.l) + '” to write this answer.'}</p>`;
  }
}

function openDetail(ref, h) {
  style();
  const back = document.createElement('div');
  back.className = 'bo-back';
  const card = document.createElement('div');
  card.className = 'bo-card';
  card.setAttribute('role', 'dialog');
  card.innerHTML = `<h3>${esc(ref.l)}</h3>${detail(ref, h)}<div class="bo-row">${ref.l === 'Memory' && h.openMemory ? '<button data-mem>Open memory file</button>' : ''}${ref.l === 'Notes' && h.openNotes ? '<button data-notes>Open notes</button>' : ''}<button data-ok>OK</button></div>`;
  back.appendChild(card);
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  back.addEventListener('click', e => { if (e.target === back) close(); });
  card.querySelector('[data-ok]').addEventListener('click', close);
  card.querySelector('[data-mem]')?.addEventListener('click', () => { close(); h.openMemory(); });
  card.querySelector('[data-notes]')?.addEventListener('click', () => { close(); h.openNotes(); });
  const chats = (ref.n || []).map(n => n.split('\u0001')[0]);
  card.querySelectorAll('[data-chat]').forEach(b => b.addEventListener('click', () => { const id = chats[+b.dataset.chat]; close(); h.openChat(id); }));
  document.body.appendChild(back);
}

/** Keeps the row of icons beside the answer's action buttons (or right after `anchor`, the bubble, while there are none) in step with `refs`: creates, replaces or removes it. Call it again whenever a chip is added. */
export function syncBasedOn(anchor, refs, handlers = {}) {
  if (!anchor) return null;
  const col = anchor.closest('.msg-col, .col') || anchor.parentElement;
  const old = col ? col.querySelector('.based-on') : null;
  const now = Array.isArray(refs) ? refs : [];
  const sig = now.map(r => r.l).join('|');
  if (old && old.dataset.sig === sig) return old;   // same chips: leave the row (and an open dialog's button) alone
  const row = basedOnEl(now, handlers);
  if (row) row.dataset.sig = sig;
  if (old) old.remove();
  if (row) { const act = col && col.querySelector('.msg-actions'); if (act) act.insertBefore(row, act.querySelector('.model-tag')); else anchor.after(row); }   // beside the action buttons; an answer still being written has none yet
  return row;
}

/** The "Based on" row for an answer, or null when it drew on nothing. handlers: { openChat(id), chatExists(id), openMemory() } (all optional). */
export function basedOnEl(refs, handlers = {}) {
  if (!Array.isArray(refs) || !refs.length) return null;
  style();
  const row = document.createElement('div');
  row.className = 'based-on';
  refs.forEach(r => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bo-chip'; b.title = r.l; b.setAttribute('aria-label', r.l + ': what this answer was based on');
    b.innerHTML = '<span class="material-symbols-rounded">' + iconFor(r.l) + '</span>';
    b.addEventListener('click', () => openDetail(r, handlers));
    row.appendChild(b);
  });
  return row;
}
