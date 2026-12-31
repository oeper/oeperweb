// The oeper cloud console (cloud.html): hosts, desktops and phones, who may use them, API keys and activity.
// The API is cf-cloud/ (cloud-api.oeper.dev); the machines run cloud-agent/agent.mjs.
import { onAccountChange, mountAccountBar, getCurrentUser, signIn } from './account.js?v=46';
import { mountTopNav } from './topnav.js?v=61';
import { openViewer } from './cloud-view.js?v=1';

mountAccountBar(document.getElementById('accountBar'));
mountTopNav();

// Local testing only (ignored on oeper.dev): localStorage['oc-dev'] = '{"api":"http://127.0.0.1:8790","as":"you@example.com"}'
const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
let dev = null;
if (local) try { dev = JSON.parse(localStorage.getItem('oc-dev')); } catch { /* none */ }
const API = (dev?.api || 'https://cloud-api.oeper.dev').replace(/\/$/, '');

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = n => `<span class="material-symbols-rounded">${n}</span>`;
const ago = t => {
  if (!t) return 'never';
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} days ago`;
};
const gb = mb => (mb >= 1024 ? `${Math.round(mb / 102.4) / 10} GB` : `${mb} MB`);

const signedIn = () => !!(dev?.as || getCurrentUser());
async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (dev?.as) headers.Authorization = 'Test ' + dev.as;
  else if (getCurrentUser()) headers.Authorization = 'Bearer ' + await getCurrentUser().getIdToken();
  let res;
  try { res = await fetch(`${API}/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }); } catch { throw new Error("Couldn't reach oeper cloud. Check your connection."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `The server answered ${res.status}`), { status: res.status });
  return data;
}

// ── little pieces of UI ─────────────────────────────────────────────────
let toastTimer;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

let dialogDone = null;
/** A dialog; [onOk] may throw to keep it open with the reason shown. */
function dialog({ title, body, ok = 'OK', cancel = 'Cancel', danger = false, onOk }) {
  const d = $('dialog');
  d.innerHTML = `<form novalidate><h2 id="dialogTitle">${esc(title)}</h2>${body}<div class="banner" hidden></div>
    <div class="foot">${cancel ? `<button type="button" class="btn text" data-close>${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger' : ''}">${esc(ok)}</button></div></form>`;
  const form = d.querySelector('form'), error = d.querySelector('.banner'), submit = form.querySelector('.foot .btn:last-child');
  form.onsubmit = async e => {
    e.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    try {
      const keep = await onOk?.(new FormData(form), form);
      if (!keep) closeDialog();
    } catch (err) { error.textContent = err.message; error.hidden = false; }
    submit.disabled = false;
  };
  d.querySelector('[data-close]')?.addEventListener('click', closeDialog);
  d.classList.add('open');
  $('scrim').classList.add('open');
  dialogDone = () => { d.classList.remove('open'); $('scrim').classList.remove('open'); };
  setTimeout(() => (d.querySelector('input[type="text"], input[type="email"]') || submit).focus(), 60);
}
function closeDialog() { dialogDone?.(); dialogDone = null; }
$('scrim').addEventListener('click', closeDialog);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && dialogDone) closeDialog(); });

const codeBlock = text => `<div class="code-wrap"><div class="code">${esc(text)}</div><button type="button" class="icon-btn" data-copy="${esc(text)}" title="Copy">${icon('content_copy')}</button></div>`;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copy]');
  if (b) navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Copied'), () => toast("Couldn't copy"));
});
const seg = (name, options, chosen) => `<div class="seg">${options.map(([v, label, small]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === chosen ? 'checked' : ''}><b>${esc(label)}${small ? `<small>${esc(small)}</small>` : ''}</b></label>`).join('')}</div>`;

/** Keeps a list of rows in step with [items]: rows are made once, changed only when their content changes, and slide away when gone. */
function rows(box, items, html) {
  const have = new Map([...box.children].filter(el => !el.classList.contains('leaving')).map(el => [el.dataset.id, el]));
  items.forEach((item, i) => {
    let el = have.get(String(item.id));
    const inner = html(item);
    if (!el) {
      el = document.createElement('div');
      el.className = 'row-card enter';
      el.style.animationDelay = `${Math.min(i, 8) * 40}ms`;
      el.dataset.id = item.id;
      el.style.maxHeight = '200px';
    }
    if (el._html !== inner) { el.innerHTML = inner; el._html = inner; }
    have.delete(String(item.id));
    const at = [...box.children].filter(c => !c.classList.contains('leaving'))[i];
    if (at !== el) box.insertBefore(el, at || null);
  });
  for (const el of have.values()) { el.classList.add('leaving'); setTimeout(() => el.remove(), 320); }
}
const empty = (name, title, text, button) => `<div class="empty">${icon(name)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${button || ''}</div>`;
const badge = status => {
  const map = { running: ['on', 'Running'], stopped: ['', 'Stopped'], starting: ['busy', 'Starting'], stopping: ['busy', 'Stopping'], offline: ['off', 'Host offline'], online: ['on', 'Online'], down: ['off', 'Offline'] };
  const [cls, text] = map[status] || ['', status];
  return `<span class="status ${cls}"><i></i>${text}</span>`;
};

// ── the pages ───────────────────────────────────────────────────────────
let me = null, data = { hosts: [], instances: [] };
const busy = new Map(); // instance id -> 'starting' | 'stopping' while a request is on its way

const PAGES = {
  overview: { label: 'Overview', icon: 'dashboard', sub: 'Everything running on your machines.' },
  desktops: { label: 'Desktops', icon: 'desktop_windows', sub: 'Linux computers you open in the browser.' },
  phones: { label: 'Phones', icon: 'smartphone', sub: 'Real Android devices, controlled from anywhere.' },
  hosts: { label: 'Hosts', icon: 'dns', sub: 'The machines that do the work.', owner: true },
  access: { label: 'Access', icon: 'group', sub: 'Who else may use oeper cloud.', owner: true },
  keys: { label: 'API keys', icon: 'key', sub: 'Drive oeper cloud from your own scripts.' },
  activity: { label: 'Activity', icon: 'history', sub: 'What happened, newest first.' },
};
let page = '';

function rail() {
  const items = Object.entries(PAGES).filter(([, p]) => !p.owner || me?.owner);
  $('railItems').innerHTML = '<div class="rail-drop"></div>' + items.map(([id, p]) => `<button class="rail-item" data-page="${id}">${icon(p.icon)}<span>${p.label}</span></button>`).join('');
  $('railItems').onclick = e => { const b = e.target.closest('[data-page]'); if (b) location.hash = b.dataset.page; };
}
function mark() {
  const on = $('railItems').querySelector(`[data-page="${page}"]`);
  $('railItems').querySelectorAll('.rail-item').forEach(b => b.classList.toggle('on', b === on));
  const drop = $('railItems').querySelector('.rail-drop');
  if (drop && on) { drop.style.transform = `translateY(${on.offsetTop}px)`; drop.style.height = on.offsetHeight + 'px'; on.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
}

function show() {
  if (!me?.allowed) return;
  const wanted = location.hash.slice(1);
  const next = PAGES[wanted] && (!PAGES[wanted].owner || me.owner) ? wanted : 'overview';
  const changed = next !== page;
  page = next;
  mark();
  if (!changed) return refresh();
  $('title').textContent = PAGES[page].label;
  $('subtitle').textContent = PAGES[page].sub;
  $('actions').innerHTML = {
    desktops: `<button class="btn" data-new="desktop">${icon('add')}New desktop</button>`,
    phones: me.owner ? `<button class="btn" data-new="phone">${icon('add')}Add phone</button>` : '',
    hosts: `<button class="btn" data-new="host">${icon('add')}Add host</button>`,
    access: `<button class="btn" data-new="person">${icon('person_add')}Add person</button>`,
    keys: `<button class="btn" data-new="key">${icon('add')}New key</button>`,
  }[page] || '';
  const view = $('view');
  view.innerHTML = '';
  view.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  refresh();
}
addEventListener('hashchange', show);

let loading = null, drawn = '';
/** Reads what this page needs and draws it; safe to call as often as you like. */
function refresh() {
  if (loading) return loading.then(() => (drawn === page ? undefined : refresh()));
  loading = (async () => {
    const at = page;
    try {
      const want = { overview: ['hosts', 'instances', 'me', 'activity'], desktops: ['instances', 'hosts'], phones: ['instances', 'hosts'], hosts: ['hosts'], access: ['access'], keys: ['keys'], activity: ['activity'] }[at];
      const got = await Promise.all(want.map(w => api('GET', w)));
      want.forEach((w, i) => { if (w === 'me') me = got[i]; else data[w] = got[i][w] ?? got[i].people ?? []; });
      $('banner').hidden = true;
      if (at === page) { draw[at]($('view')); drawn = at; }
    } catch (e) {
      $('banner').textContent = e.message;
      $('banner').hidden = false;
    }
  })().finally(() => { loading = null; });
  return loading;
}
setInterval(() => { if (me?.allowed && !document.hidden && $('viewer').hidden) refresh(); }, 5000);

function list(view, items, html, emptyHtml) {
  if (!items.length) { if (view.dataset.kind !== 'empty' || !view.firstChild) { view.innerHTML = emptyHtml; view.dataset.kind = 'empty'; } return; }
  if (view.dataset.kind !== 'rows' || !view.querySelector('.rows')) { view.innerHTML = '<div class="rows"></div>'; view.dataset.kind = 'rows'; }
  rows(view.querySelector('.rows'), items, html);
}

function instanceRow(i) {
  const status = busy.get(i.id) || i.status;
  const running = status === 'running', stopped = status === 'stopped';
  const bits = [i.kind === 'desktop' ? `${i.config.width}×${i.config.height}` : i.config.serial, i.hostName, me.owner && i.owner !== me.email ? i.owner : '', i.note || (i.used ? 'used ' + ago(i.used) : '')].filter(Boolean);
  return `<div class="lead-icon">${icon(i.kind === 'desktop' ? 'desktop_windows' : 'smartphone')}</div>
    <div class="main"><div class="name">${esc(i.name)}</div><div class="meta">${bits.map(esc).join(' · ')}</div></div>
    ${badge(status)}
    <div class="row-actions">
      <button class="btn tonal" data-act="open" data-id="${i.id}" ${running || stopped ? '' : 'disabled'}>${icon('open_in_full')}Open</button>
      ${running ? `<button class="icon-btn" data-act="stop" data-id="${i.id}" title="Stop">${icon('stop')}</button>` : `<button class="icon-btn" data-act="start" data-id="${i.id}" title="Start" ${stopped ? '' : 'disabled'}>${icon('play_arrow')}</button>`}
      <button class="icon-btn" data-act="delete" data-id="${i.id}" title="Delete">${icon('delete')}</button>
    </div>`;
}

const draw = {
  overview(view) {
    const count = k => data.instances.filter(i => i.kind === k);
    const run = l => l.filter(i => i.status === 'running').length;
    const tile = (to, ic, label, big, small) => `<button class="tile" data-go="${to}"><div class="label">${icon(ic)}${label}</div><div class="big">${big}</div><div class="small">${esc(small)}</div></button>`;
    const html = `<div class="tiles">
      ${tile('desktops', 'desktop_windows', 'Desktops', count('desktop').length, `${run(count('desktop'))} running`)}
      ${me.owner ? tile('phones', 'smartphone', 'Phones', count('phone').length, `${run(count('phone'))} running`) : ''}
      ${me.owner ? tile('hosts', 'dns', 'Hosts', data.hosts.length, `${data.hosts.filter(h => h.online).length} online`) : ''}
      ${tile('activity', 'schedule', 'Hours this month', me.used, me.hours == null ? 'no limit' : `of ${me.hours}`)}
    </div>
    ${!data.hosts.length && me.owner ? empty('dns', 'Start with a host', 'A host is any machine that runs your desktops or phones: a Searver phone, a Linux PC, or this computer for Android phones.', `<button class="btn" data-new="host">${icon('add')}Add a host</button>`) : ''}
    ${data.activity?.length ? `<div class="card"><h2>Latest</h2>${data.activity.slice(0, 5).map(a => `<p>${esc(a.what)} · ${ago(a.ts)}</p>`).join('')}</div>` : ''}`;
    if (view._html !== html || view.dataset.kind !== 'overview') { view.innerHTML = html; view._html = html; view.dataset.kind = 'overview'; }
  },
  desktops(view) {
    list(view, data.instances.filter(i => i.kind === 'desktop'), instanceRow,
      empty('desktop_windows', 'No desktops yet', 'A desktop is a Linux computer with its own files that you open in the browser.', `<button class="btn" data-new="desktop">${icon('add')}New desktop</button>`));
  },
  phones(view) {
    list(view, data.instances.filter(i => i.kind === 'phone'), instanceRow,
      empty('smartphone', 'No phones yet', 'Plug a spare Android phone into a host (or connect it over wireless adb), name it in the host\'s device list, then add it here.', me.owner ? `<button class="btn" data-new="phone">${icon('add')}Add phone</button>` : ''));
  },
  hosts(view) {
    list(view, data.hosts, h => `<div class="lead-icon">${icon('dns')}</div>
      <div class="main"><div class="name">${esc(h.name)}</div><div class="meta">${[
        h.desktop === 'container' ? 'desktops in containers' : h.desktop ? 'desktops (not walled off)' : 'no desktops',
        h.info.phones?.length ? `${h.info.phones.length} phone${h.info.phones.length > 1 ? 's' : ''}` : '',
        h.info.ramMb ? `${gb(h.info.ramMb)} · ${h.info.cpus} CPU` : '',
        h.online ? `${h.running} running` : 'last seen ' + ago(h.seen),
      ].filter(Boolean).map(esc).join(' · ')}</div></div>
      ${badge(h.online ? 'online' : 'down')}
      <div class="row-actions">
        <button class="icon-btn" data-act="share" data-id="${h.id}" title="${h.shared ? 'Shared with people you added: stop' : 'Share with people you added'}" ${h.shared || h.desktop === 'container' ? '' : 'disabled'}>${icon(h.shared ? 'group' : 'group_off')}</button>
        <button class="icon-btn" data-act="unhost" data-id="${h.id}" title="Remove">${icon('delete')}</button>
      </div>`,
      empty('dns', 'No hosts yet', 'Add one and follow the three lines it gives you.', `<button class="btn" data-new="host">${icon('add')}Add a host</button>`));
  },
  access(view) {
    list(view, data.access.map(p => ({ ...p, id: p.email })), p => `<div class="lead-icon">${icon('person')}</div>
      <div class="main"><div class="name">${esc(p.email)}</div><div class="meta">${p.instances} desktop${p.instances > 1 ? 's' : ''} · ${p.used} of ${p.hours} hours this month</div></div>
      <div class="row-actions"><button class="icon-btn" data-act="unperson" data-id="${esc(p.email)}" title="Remove">${icon('person_remove')}</button></div>`,
      empty('lock', 'Only you', 'People you add get desktops, and only on hosts that wall each desktop off in a container. Phones stay yours.', `<button class="btn" data-new="person">${icon('person_add')}Add person</button>`));
  },
  keys(view) {
    list(view, data.keys, k => `<div class="lead-icon">${icon('key')}</div>
      <div class="main"><div class="name">${esc(k.label)}</div><div class="meta">made ${ago(k.created)} · used ${ago(k.used)}</div></div>
      <div class="row-actions"><button class="icon-btn" data-act="unkey" data-id="${k.id}" title="Remove">${icon('delete')}</button></div>`,
      empty('key', 'No API keys', 'A key lets a script do what you can do here: start and stop desktops, list hosts, and so on.', `<button class="btn" data-new="key">${icon('add')}New key</button>`));
  },
  activity(view) {
    list(view, data.activity.map((a, i) => ({ ...a, id: `${a.ts}-${a.what}` })), a => `<div class="main"><div class="name">${esc(a.what)}</div><div class="meta">${esc(a.who)} · ${new Date(a.ts).toLocaleString()}</div></div>`,
      empty('history', 'Nothing yet', 'Creating, starting and stopping things shows up here.'));
  },
};

// ── making things ───────────────────────────────────────────────────────
const create = {
  async desktop() {
    const hosts = (await api('GET', 'hosts')).hosts.filter(h => h.online && h.desktop);
    if (!hosts.length) return dialog({ title: 'No host is ready', body: `<p class="hint">${me.owner ? 'Add a host that can run desktops (or start its agent), then try again.' : 'No shared host is online right now.'}</p>`, ok: me.owner ? 'Go to hosts' : 'OK', onOk: () => { if (me.owner) location.hash = 'hosts'; } });
    dialog({
      title: 'New desktop', ok: 'Create',
      body: `<label class="field"><span>Name</span><input type="text" name="name" maxlength="40" value="my desktop" autocomplete="off"></label>
        <label class="field"><span>Host</span><select name="host"><option value="auto">Pick the least busy</option>${hosts.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('')}</select></label>
        <div class="field"><span>Size</span>${seg('size', [['small', 'Small', '720p'], ['medium', 'Medium', '900p'], ['large', 'Large', '1080p']], 'small')}</div>
        <div class="field"><span>Stop by itself when idle</span>${seg('idle', [['15', '15 min'], ['30', '30 min'], ['240', '4 hours'], ...(me.owner ? [['0', 'Never']] : [])], '30')}</div>`,
      onOk: async f => {
        const { instance } = await api('POST', 'instances', { name: f.get('name'), kind: 'desktop', host: f.get('host'), size: f.get('size'), idleMinutes: Number(f.get('idle')), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
        location.hash = 'desktops';
        refresh();
        act('start', instance.id);
      },
    });
  },
  async phone() {
    const [{ hosts }, { instances }] = await Promise.all([api('GET', 'hosts'), api('GET', 'instances')]);
    const taken = new Set(instances.filter(i => i.kind === 'phone').map(i => i.host + ' ' + i.config.serial));
    const free = hosts.filter(h => h.online).flatMap(h => (h.info?.phones || []).filter(p => !taken.has(h.id + ' ' + p.serial)).map(p => ({ h, p })));
    if (!free.length) return dialog({ title: 'No free phone', body: '<p class="hint">No online host is offering a phone that isn\'t added already. Set the host\'s device list (OEPER_CLOUD_DEVICES) to the phone\'s adb serial and restart its agent.</p>', ok: 'OK', cancel: '' });
    dialog({
      title: 'Add a phone', ok: 'Add',
      body: `<label class="field"><span>Phone</span><select name="phone">${free.map(({ h, p }, n) => `<option value="${n}">${esc(p.model)} (Android ${esc(p.android)}) on ${esc(h.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Name</span><input type="text" name="name" maxlength="40" value="${esc(free[0].p.model)}" autocomplete="off"></label>`,
      onOk: async f => {
        const { h, p } = free[Number(f.get('phone'))];
        const { instance } = await api('POST', 'instances', { name: f.get('name'), kind: 'phone', host: h.id, serial: p.serial, idleMinutes: 30 });
        location.hash = 'phones';
        refresh();
        act('start', instance.id);
      },
    });
  },
  host() {
    dialog({
      title: 'Add a host', ok: 'Create',
      body: `<label class="field"><span>Name</span><input type="text" name="name" maxlength="40" placeholder="tablet, mini PC, this PC" autocomplete="off"></label>`,
      onOk: async f => {
        const { token, host } = await api('POST', 'hosts', { name: f.get('name') });
        refresh();
        setup(host.name, token);
        return true; // the dialog is now the setup instructions
      },
    });
  },
  person() {
    dialog({
      title: 'Add a person', ok: 'Add',
      body: `<label class="field"><span>Their oeper.dev email</span><input type="email" name="email" autocomplete="off"></label>
        <label class="field"><span>Desktops they may have</span><input type="number" name="instances" min="1" max="5" value="1"></label>
        <label class="field"><span>Hours a month</span><input type="number" name="hours" min="1" max="744" value="20"></label>`,
      onOk: async f => { await api('PUT', 'access/' + encodeURIComponent(f.get('email').trim()), { instances: f.get('instances'), hours: f.get('hours') }); refresh(); },
    });
  },
  key() {
    dialog({
      title: 'New API key', ok: 'Create',
      body: `<label class="field"><span>What is it for?</span><input type="text" name="label" maxlength="40" autocomplete="off"></label>`,
      onOk: async f => {
        const { key } = await api('POST', 'keys', { label: f.get('label') });
        refresh();
        dialog({ title: 'Copy your key now', ok: 'Done', cancel: '', body: `<p class="hint">It won't be shown again.</p>${codeBlock(key)}${codeBlock(`curl -H "Authorization: Bearer ${key}" ${API}/v1/instances`)}` });
        return true;
      },
    });
  },
};

/** The Searver module that turns a phone into a host, as an import code. */
function searverCode(token) {
  const spec = {
    id: 'oeper-cloud', name: 'oeper cloud host', tagline: 'Runs your cloud desktops and phones for oeper.dev/cloud.', category: 'Cloud', author: 'oeper', license: 'MIT',
    description: 'Connects out to oeper cloud and runs Linux desktops (XFCE) you open in the browser, and streams Android phones over adb. Needs about 1.2 GB.',
    install: 'apk add --no-progress nodejs curl tzdata tigervnc xfce4 xfce4-terminal dbus adwaita-icon-theme librsvg font-noto font-noto-emoji thunar mousepad firefox android-tools\ndbus-uuidgen --ensure\ncurl -fsSL https://oeper.dev/cloud-agent/agent.mjs -o agent.mjs\n# phones older than Linux 5.8 need a small fix for the desktop menu and dock, compiled here\nif [ "$(printf "%s\\n5.8" "$(uname -r)" | sort -V | head -n1)" != 5.8 ]; then curl -fsSL https://oeper.dev/cloud-agent/faccessat-fix.c -o faccessat-fix.c && apk add --no-progress gcc musl-dev linux-headers && gcc -shared -fPIC -O2 -o faccessat-fix.so faccessat-fix.c && apk del gcc musl-dev linux-headers; fi',
    start: 'OEPER_CLOUD_DATA="$MODULE_DIR/data" exec node agent.mjs',
    ramMb: 900, diskMb: 1500, source: 'imported',
    params: [
      { key: 'OEPER_CLOUD_TOKEN', label: 'Host token', default: token, hint: '' },
      { key: 'OEPER_CLOUD_DEVICES', label: 'Android phones to offer (adb serials, or none)', default: 'none', hint: '192.168.1.20:5555' },
    ],
    notes: 'Desktops here are not walled off from the rest of Searver: keep them to yourself. Reinstall to update.',
  };
  const bytes = new TextEncoder().encode(JSON.stringify(spec));
  return 'SRVM1:' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function setup(name, token) {
  const url = API === 'https://cloud-api.oeper.dev' ? '' : `OEPER_CLOUD_URL=${API} `;
  dialog({
    title: `Set up "${name}"`, ok: 'Done', cancel: '',
    body: `<p class="hint">This token is shown only now.</p>
      <div class="field"><span>Machine</span>${seg('os', [['searver', 'Searver'], ['linux', 'Linux'], ['windows', 'Windows']], 'searver')}</div>
      <div data-os="searver"><p class="hint" style="margin-top:12px">In Searver: Modules, import with this code, install, start.</p>${codeBlock(searverCode(token))}</div>
      <div data-os="linux" hidden><p class="hint" style="margin-top:12px">Needs Node 22+. For desktops: TigerVNC and XFCE, or Docker (see cloud-agent/README).</p>${codeBlock(`curl -fsSLO https://oeper.dev/cloud-agent/agent.mjs && ${url}OEPER_CLOUD_TOKEN=${token} node agent.mjs`)}</div>
      <div data-os="windows" hidden><p class="hint" style="margin-top:12px">For Android phones only. Needs Node 22+ and adb. Replace SERIAL with the phone's adb serial.</p>${codeBlock(`curl.exe -fsSLO https://oeper.dev/cloud-agent/agent.mjs; $env:OEPER_CLOUD_TOKEN='${token}'; $env:OEPER_CLOUD_DEVICES='SERIAL'; node agent.mjs`)}</div>`,
  });
  $('dialog').onchange = e => {
    if (e.target.name === 'os') $('dialog').querySelectorAll('[data-os]').forEach(el => { el.hidden = el.dataset.os !== e.target.value; if (!el.hidden) el.animate([{ opacity: 0 }, { opacity: 1 }], 220); });
  };
}

// ── doing things ────────────────────────────────────────────────────────
async function act(action, id) {
  if (action === 'start' || action === 'stop') {
    if (busy.has(id)) return;
    busy.set(id, action === 'start' ? 'starting' : 'stopping');
    refresh();
    try { await api('POST', `instances/${id}/${action}`); } catch (e) { toast(e.message); }
    busy.delete(id);
    return refresh();
  }
  if (action === 'open') {
    const inst = data.instances.find(i => i.id === id);
    if (!inst || busy.has(id)) return;
    if (inst.status === 'stopped') await act('start', id);
    openViewer({ api, API, instance: inst, toast, onClose: refresh });
    return;
  }
  if (action === 'delete') {
    const inst = data.instances.find(i => i.id === id);
    if (!inst) return;
    const offline = inst.status === 'offline';
    return dialog({
      title: `Delete ${inst.name}?`, ok: 'Delete', danger: true,
      body: `<p class="hint">${inst.kind === 'desktop' ? (offline ? 'Its host is offline: it is removed from the list, but its files stay on the host.' : 'Its files on the host are deleted for good.') : 'The phone itself is not touched.'}</p>`,
      onOk: async () => { await api('DELETE', `instances/${id}${offline ? '?force=1' : ''}`); refresh(); },
    });
  }
  if (action === 'share') {
    const h = data.hosts.find(x => x.id === id);
    try { await api('PATCH', 'hosts/' + id, { shared: !h.shared }); toast(h.shared ? `${h.name} is private again` : `${h.name} is shared. Run lan-block.sh on it first.`); } catch (e) { toast(e.message); }
    return refresh();
  }
  if (action === 'unhost') {
    const h = data.hosts.find(x => x.id === id);
    return dialog({ title: `Remove ${h.name}?`, ok: 'Remove', danger: true, body: '<p class="hint">Its desktops and phones leave the list and its token stops working. Files on the machine stay there.</p>', onOk: async () => { await api('DELETE', `hosts/${id}?force=1`); refresh(); } });
  }
  if (action === 'unperson') return dialog({ title: `Remove ${id}?`, ok: 'Remove', danger: true, body: '<p class="hint">They can no longer use oeper cloud. Their desktops stay until you delete them.</p>', onOk: async () => { await api('DELETE', 'access/' + encodeURIComponent(id)); refresh(); } });
  if (action === 'unkey') return dialog({ title: 'Remove this key?', ok: 'Remove', danger: true, body: '<p class="hint">Scripts using it stop working.</p>', onOk: async () => { await api('DELETE', 'keys/' + id); refresh(); } });
}

document.addEventListener('click', e => {
  const n = e.target.closest('[data-new]');
  if (n) return void Promise.resolve(create[n.dataset.new]()).catch(err => toast(err.message));
  const go = e.target.closest('[data-go]');
  if (go) return void (location.hash = go.dataset.go);
  const a = e.target.closest('[data-act]');
  if (a) act(a.dataset.act, a.dataset.id);
});

// ── who is here ─────────────────────────────────────────────────────────
let run = 0;
async function start() {
  const at = ++run;
  const view = $('view');
  $('actions').innerHTML = '';
  $('banner').hidden = true;
  page = '';
  if (!signedIn()) {
    me = null; rail();
    $('title').textContent = 'oeper cloud';
    $('subtitle').textContent = 'Cloud desktops and phones.';
    view.innerHTML = empty('cloud', 'Sign in to continue', 'oeper cloud runs desktops and Android phones on machines you trust.', `<button class="btn" id="signIn">${icon('login')}Sign in</button>`);
    $('signIn').onclick = () => signIn();
    return;
  }
  try {
    const who = await api('GET', 'me');
    if (at !== run) return;
    me = who;
  } catch (e) {
    if (at !== run) return;
    view.innerHTML = empty('cloud_off', "Couldn't open oeper cloud", e.message, `<button class="btn" id="again">${icon('refresh')}Try again</button>`);
    $('again').onclick = start;
    return;
  }
  rail();
  if (!me.allowed) {
    $('title').textContent = 'oeper cloud';
    $('subtitle').textContent = '';
    $('railItems').innerHTML = '';
    view.innerHTML = empty('lock', 'Private for now', "oeper cloud isn't open to everyone yet.");
    return;
  }
  show();
}
if (dev?.as) start(); else onAccountChange(() => start());
