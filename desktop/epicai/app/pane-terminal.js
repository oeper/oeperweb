// Terminal pane: real shells (PowerShell on Windows, the login shell on macOS) on a pseudo-terminal, drawn with xterm.js.
// Several terminals can be open as sub-tabs; each starts in the chat's project folder (or the home folder).
import { D, el, esc, on, curProject } from './desk.js';
import { register } from './layout.js';

const CDN = 'https://cdn.jsdelivr.net/npm/';
const FILES = [
  ['css', '@xterm/xterm@5.5.0/css/xterm.min.css', 'sha384-tStR1zLfWgsiXCF3IgfB3lBa8KmBe/lG287CL9WCeKgQYcp1bjb4/+mwN6oti4Co'],
  ['js', '@xterm/xterm@5.5.0/lib/xterm.min.js', 'sha384-J4qzUjBl1FxyLsl/kQPQIOeINsmp17OHYXDOMpMxlKX53ZfYsL+aWHpgArvOuof9'],
  ['js', '@xterm/addon-fit@0.10.0/lib/addon-fit.min.js', 'sha384-XGqKrV8Jrukp1NITJbOEHwg01tNkuXr6uB6YEj69ebpYU3v7FvoGgEg23C1Gcehk'],
];
let loading = null;
function loadXterm() {
  return loading || (loading = Promise.all(FILES.map(([kind, path, sri]) => new Promise((res, rej) => {
    const n = kind === 'css' ? Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CDN + path }) : Object.assign(document.createElement('script'), { src: CDN + path });
    n.integrity = sri; n.crossOrigin = 'anonymous'; n.onload = res; n.onerror = () => rej(new Error('could not load the terminal (offline?)'));
    document.head.appendChild(n);
  }))).catch(e => { loading = null; throw e; }));
}
const b64bytes = b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const theme = () => { const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim(); return { background: v('--surface'), foreground: v('--text'), cursor: v('--primary'), selectionBackground: v('--container') }; };

register({
  id: 'terminal', icon: 'terminal', title: 'Terminal', toolbar: true, keys: 'Ctrl+`',
  create(box) {
    box.classList.add('term-pane');
    box.innerHTML = '<div class="pane-tools"><div class="subtabs"></div><button class="icon-btn sm" data-a="new" title="New terminal"><span class="ms">add</span></button></div><div class="terms"></div>';
    const strip = box.querySelector('.subtabs'), host_ = box.querySelector('.terms');
    const list = []; let cur = null, n = 0;
    const offs = [];

    async function add(cwd) {
      try { await loadXterm(); } catch (e) { host_.innerHTML = `<div class="pane-empty"><span class="ms">cloud_off</span><div>${esc(e.message)}</div></div>`; return; }
      const pr = curProject();
      const t = { name: 'Terminal ' + (++n), cwd: cwd || (pr && pr.folder) || null, div: el('div', 'term'), id: null, exited: false };
      host_.appendChild(t.div);
      t.x = new window.Terminal({ fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'), fontSize: 13, cursorBlink: true, theme: theme(), allowProposedApi: false, scrollback: 5000 });
      t.fit = new window.FitAddon.FitAddon(); t.x.loadAddon(t.fit);
      t.x.open(t.div);
      list.push(t); select(t);
      try { t.fit.fit(); } catch {}
      try { t.id = await D.term.open(t.cwd, t.x.cols || 80, t.x.rows || 24); }
      catch (e) { t.x.write('\r\n\x1b[31m' + String(e) + '\x1b[0m\r\n'); return; }
      t.x.onData(d => { if (!t.exited) D.term.write(t.id, d).catch(() => {}); });
      t.x.onResize(({ cols, rows }) => { if (t.id != null && !t.exited) D.term.resize(t.id, cols, rows); });
      // ctrl+c copies when there is a selection; ctrl+v pastes (as in Windows Terminal)
      t.x.attachCustomKeyEventHandler(e => {
        if (e.type !== 'keydown' || !(e.ctrlKey || e.metaKey)) return true;
        const k = e.key.toLowerCase();
        if (k === 'c' && t.x.hasSelection()) { navigator.clipboard.writeText(t.x.getSelection()); return false; }
        if (k === 'v') { navigator.clipboard.readText().then(s => s && D.term.write(t.id, s)); return false; }
        return true;
      });
      tabs();
    }
    function select(t) { cur = t; list.forEach(x => { x.div.hidden = x !== t; }); tabs(); requestAnimationFrame(() => { try { t.fit.fit(); t.x.focus(); } catch {} }); }
    function kill(t) {
      if (t.id != null && !t.exited) D.term.close(t.id);
      t.x.dispose(); t.div.remove(); list.splice(list.indexOf(t), 1);
      if (cur === t) { cur = list[list.length - 1] || null; if (cur) select(cur); }
      tabs();
    }
    function tabs() {
      strip.innerHTML = '';
      for (const t of list) {
        const b = el('div', 'stab' + (t === cur ? ' on' : '') + (t.exited ? ' dead' : ''), `<span class="ms">terminal</span><span>${esc(t.name)}</span><button class="x" title="Close"><span class="ms">close</span></button>`);
        b.addEventListener('click', e => { if (e.target.closest('.x')) kill(t); else select(t); });
        strip.appendChild(b);
      }
    }
    offs.push(D.term.onData((id, b64) => { const t = list.find(x => x.id === id); if (t) t.x.write(b64bytes(b64)); }));
    offs.push(D.term.onExit((id, code) => { const t = list.find(x => x.id === id); if (t) { t.exited = true; t.x.write(`\r\n\x1b[90m[process exited${code != null ? ' with code ' + code : ''}]\x1b[0m\r\n`); tabs(); } }));
    offs.push(on('layout', () => { if (cur && !box.hidden) try { cur.fit.fit(); } catch {} }));
    offs.push(on('theme', () => list.forEach(t => { t.x.options.theme = theme(); })));
    box.querySelector('[data-a=new]').onclick = () => add();
    add();
    return {
      show: () => { if (cur) requestAnimationFrame(() => { try { cur.fit.fit(); cur.x.focus(); } catch {} }); },
      focus: o => { if (o && o.cwd) add(o.cwd); },
      destroy: () => { [...list].forEach(kill); offs.forEach(f => f()); },
    };
  },
});
