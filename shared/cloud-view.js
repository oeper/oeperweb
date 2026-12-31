// The window onto a desktop (VNC, drawn by noVNC) or a phone (H.264 from scrcpy, decoded with WebCodecs).
// Both travel through the relay: browser <-> cloud-api.oeper.dev <-> the host.

const icon = n => `<span class="material-symbols-rounded">${n}</span>`;
const button = (id, name, title) => `<button class="icon-btn" data-v="${id}" title="${title}">${icon(name)}</button>`;

export async function openViewer({ api, API, instance, toast, onClose }) {
  const box = document.getElementById('viewer');
  if (!box.hidden) return;
  const phone = instance.kind === 'phone';
  box.innerHTML = `<div class="viewer-bar">${button('close', 'arrow_back', 'Close')}<div class="title"></div>
      ${phone
    ? button('back', 'arrow_back_ios_new', 'Back') + button('home', 'circle', 'Home') + button('recents', 'crop_square', 'Recent apps') + button('voldown', 'volume_down', 'Volume down') + button('volup', 'volume_up', 'Volume up') + button('power', 'power_settings_new', 'Power') + button('keyboard', 'keyboard', 'Keyboard')
    : button('cad', 'keyboard_command_key', 'Ctrl + Alt + Del') + button('paste', 'content_paste', 'Paste into the desktop') + button('keyboard', 'keyboard', 'Keyboard')}
      ${button('full', 'fullscreen', 'Full screen')}</div>
    <div class="viewer-screen"><div class="viewer-note"><div class="spinner"></div><div class="what">Connecting…</div></div><textarea class="typing" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"></textarea></div>`;
  box.querySelector('.title').textContent = instance.name;
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('open'));
  document.body.style.overflow = 'hidden';

  const screen = box.querySelector('.viewer-screen'), note = box.querySelector('.viewer-note'), typing = box.querySelector('.typing');
  const say = (text, spinning = false) => {
    note.classList.remove('gone');
    note.innerHTML = `${spinning ? '<div class="spinner"></div>' : icon('link_off')}<div class="what"></div>${spinning ? '' : '<button class="btn" data-v="retry">Try again</button>'}`;
    note.querySelector('.what').textContent = text;
  };
  let session = null, closed = false, timer = 0;

  const close = (fromHistory = false) => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    session?.close();
    box.classList.remove('open');
    document.body.style.overflow = '';
    removeEventListener('popstate', back);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (!fromHistory && history.state?.viewer) history.back();
    setTimeout(() => { box.hidden = true; box.innerHTML = ''; onClose?.(); }, 300);
  };
  const back = () => close(true);
  history.pushState({ viewer: true }, '');
  addEventListener('popstate', back);

  async function connect() {
    session?.close();
    session = null;
    say('Connecting…', true);
    try {
      // the VNC library has to be here BEFORE the socket opens, or the desktop's first words arrive with nobody listening
      const RFB = phone ? null : (await import('./novnc/core/rfb.js')).default;
      const s = await api('POST', `instances/${instance.id}/connect`);
      if (closed) return;
      const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/v1/relay?s=${s.session}&side=client&t=${s.ticket}`);
      ws.binaryType = 'arraybuffer';
      const ready = () => { clearTimeout(timer); note.classList.add('gone'); };
      const lost = text => { clearTimeout(timer); if (!closed && session?.ws === ws) say(text); };
      clearTimeout(timer);
      timer = setTimeout(() => lost("The host didn't answer. Is it still online?"), 40_000);
      session = phone ? phoneScreen(ws, screen, typing, ready, lost) : desktopScreen(RFB, ws, screen, typing, ready, lost, toast);
      session.ws = ws;
      if (closed) session.close();
    } catch (e) { if (!closed) say(e.message); }
  }

  box.onclick = e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    const what = b.dataset.v;
    if (what === 'close') close();
    else if (what === 'retry') connect();
    else if (what === 'full') (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.())?.catch(() => {});
    else if (what === 'keyboard') (document.activeElement === typing ? typing.blur() : typing.focus());
    else session?.action(what);
  };
  connect();
}

// ── Linux desktop ───────────────────────────────────────────────────────
function desktopScreen(RFB, ws, screen, typing, ready, lost, toast) {
  const holder = document.createElement('div');
  holder.className = 'vnc';
  screen.prepend(holder);
  const rfb = new RFB(holder, ws);
  rfb.scaleViewport = true;
  rfb.background = '#000';
  rfb.focusOnClick = true;
  rfb.addEventListener('connect', () => { ready(); rfb.focus(); });
  rfb.addEventListener('disconnect', () => lost('The desktop disconnected.'));
  rfb.addEventListener('clipboard', e => { navigator.clipboard?.writeText(e.detail.text).catch(() => {}); });

  const sym = ch => { const c = ch.codePointAt(0); return ch === '\n' ? 0xff0d : c < 256 ? c : 0x01000000 + c; };
  const onInput = () => { for (const ch of typing.value) rfb.sendKey(sym(ch)); typing.value = ''; };
  const onKey = e => { const k = { Backspace: 0xff08, Enter: 0xff0d, Tab: 0xff09, Escape: 0xff1b }[e.key]; if (k) { e.preventDefault(); rfb.sendKey(k); } };
  typing.addEventListener('input', onInput);
  typing.addEventListener('keydown', onKey);

  return {
    async action(what) {
      if (what === 'cad') rfb.sendCtrlAltDel();
      if (what === 'paste') {
        try {
          const text = await navigator.clipboard.readText();
          rfb.clipboardPasteFrom(text);
          toast('Sent to the desktop: paste there with Ctrl+V');
        } catch { toast("The browser didn't let this page read your clipboard"); }
      }
    },
    close() {
      typing.removeEventListener('input', onInput);
      typing.removeEventListener('keydown', onKey);
      try { rfb.disconnect(); } catch { /* already gone */ }
      holder.remove();
    },
  };
}

// ── Android phone ───────────────────────────────────────────────────────
const KEYS = { back: 4, home: 3, recents: 187, power: 26, volup: 24, voldown: 25 };
const TYPED = { Enter: 66, Backspace: 67, Delete: 112, Tab: 61, Escape: 111, ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22 };

function phoneScreen(ws, screen, typing, ready, lost) {
  if (!('VideoDecoder' in window)) { ws.close(); throw new Error('This browser can\'t show phone screens (it has no WebCodecs). Try Chrome, Edge or Safari.'); }
  const canvas = document.createElement('canvas');
  canvas.className = 'phone';
  canvas.tabIndex = 0;
  screen.prepend(canvas);
  const paint = canvas.getContext('2d');
  let decoder = null, config = null, waitingForKey = true, stamp = 0, done = false;
  const send = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const fail = text => { if (!done) { done = true; lost(text); } };

  const newDecoder = () => {
    // the settings packet (SPS/PPS) names the codec: avc1.PPCCLL
    let at = -1;
    for (let i = 0; i + 7 < config.length; i++) if (!config[i] && !config[i + 1] && config[i + 2] === 1 && (config[i + 3] & 0x1f) === 7) { at = i + 4; break; }
    if (at < 0) return;
    const codec = 'avc1.' + [0, 1, 2].map(n => config[at + n].toString(16).padStart(2, '0')).join('');
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = new VideoDecoder({
      output(frame) {
        if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) { canvas.width = frame.displayWidth; canvas.height = frame.displayHeight; }
        paint.drawImage(frame, 0, 0);
        frame.close();
        ready();
      },
      error: e => fail('The picture stopped: ' + e.message),
    });
    decoder.configure({ codec, optimizeForLatency: true });
    waitingForKey = true;
  };

  ws.onmessage = e => {
    if (typeof e.data === 'string') {
      const m = JSON.parse(e.data);
      if (m.error) fail(m.error);
      return;
    }
    const bytes = new Uint8Array(e.data), flags = bytes[0], body = bytes.subarray(1);
    if (flags & 1) { config = body.slice(); newDecoder(); return; }
    if (!decoder || decoder.state !== 'configured') return;
    const key = !!(flags & 2);
    if (waitingForKey && !key) return;
    let data = body;
    if (key) { data = new Uint8Array(config.length + body.length); data.set(config); data.set(body, config.length); waitingForKey = false; }
    decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: (stamp += 33_000), data }));
  };
  ws.onclose = () => fail('The phone disconnected.');
  ws.onerror = () => fail('The connection broke.');

  // fingers: up to ten at once
  const fingers = new Map();
  const point = e => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.round((e.clientX - r.left) * canvas.width / r.width), y: Math.round((e.clientY - r.top) * canvas.height / r.height), w: canvas.width, h: canvas.height };
  };
  const touch = (a, e) => send({ t: 'touch', a, id: fingers.get(e.pointerId), ...point(e) });
  canvas.onpointerdown = e => {
    let id = 0;
    while ([...fingers.values()].includes(id)) id++;
    fingers.set(e.pointerId, id);
    canvas.setPointerCapture(e.pointerId);
    canvas.focus();
    touch(0, e);
  };
  canvas.onpointermove = e => { if (fingers.has(e.pointerId)) touch(2, e); };
  canvas.onpointerup = canvas.onpointercancel = e => { if (fingers.has(e.pointerId)) { touch(1, e); fingers.delete(e.pointerId); } };
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.onwheel = e => { e.preventDefault(); send({ t: 'scroll', ...point(e), dx: -Math.sign(e.deltaX), dy: -Math.sign(e.deltaY) }); };

  const onKey = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (TYPED[e.key]) { e.preventDefault(); send({ t: 'key', k: TYPED[e.key] }); } else if (e.key.length === 1 && e.target === canvas) { e.preventDefault(); send({ t: 'text', s: e.key }); }
  };
  const onInput = () => { if (typing.value) send({ t: 'text', s: typing.value }); typing.value = ''; };
  canvas.addEventListener('keydown', onKey);
  typing.addEventListener('keydown', onKey);
  typing.addEventListener('input', onInput);

  return {
    action(what) { if (KEYS[what]) send({ t: 'key', k: KEYS[what] }); },
    close() {
      done = true;
      typing.removeEventListener('keydown', onKey);
      typing.removeEventListener('input', onInput);
      if (decoder && decoder.state !== 'closed') decoder.close();
      try { ws.close(); } catch { /* closed */ }
      canvas.remove();
    },
  };
}
