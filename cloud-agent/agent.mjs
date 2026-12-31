#!/usr/bin/env node
// oeper cloud host agent: turns a computer (or a Searver phone) into a host for oeper.dev/cloud.
// It connects OUT to the control plane, so no ports are opened and no router setup is needed.
// One file, no dependencies. Needs Node 22 or newer.
//
//   OEPER_CLOUD_TOKEN=och_... node agent.mjs
//
// Desktops: a Linux with TigerVNC (Xvnc) and a desktop such as XFCE, or Docker (see Dockerfile: each desktop walled off).
// Phones:   adb on this computer, and OEPER_CLOUD_DEVICES=<serial,serial> naming the ONLY devices that may be used.
//
// Settings (all optional except the token):
//   OEPER_CLOUD_URL      control plane address          https://cloud-api.oeper.dev
//   OEPER_CLOUD_DATA     where desktops keep files      ~/.oeper-cloud
//   OEPER_CLOUD_DESKTOP  auto | docker | process | off  auto
//   OEPER_CLOUD_DEVICES  adb serials to offer as phones (none)
//   OEPER_CLOUD_ADB      path to adb                    adb
//   OEPER_CLOUD_SCRCPY   path to scrcpy-server 3.3.4    downloaded on first use, checksum verified
import { spawn, execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '1.0.0';
const env = process.env;
const API = (env.OEPER_CLOUD_URL || 'https://cloud-api.oeper.dev').replace(/\/$/, '');
const WS = API.replace(/^http/, 'ws');
const TOKEN = (env.OEPER_CLOUD_TOKEN || '').trim();
const DATA = path.resolve(env.OEPER_CLOUD_DATA || path.join(os.homedir(), '.oeper-cloud'));
const DESKTOP = env.OEPER_CLOUD_DESKTOP || 'auto';
const DEVICES = (env.OEPER_CLOUD_DEVICES || '').split(',').map(s => s.trim()).filter(s => s && s !== 'none');
const ADB = env.OEPER_CLOUD_ADB || 'adb';
const SCRCPY_VERSION = '3.3.4';
const SCRCPY_SHA256 = '8588238c9a5a00aa542906b6ec7e6d5541d9ffb9b5d0f6e1bc0e365e2303079e';
const SCRCPY = env.OEPER_CLOUD_SCRCPY || path.join(DATA, 'scrcpy-server-' + SCRCPY_VERSION);
const IMAGE = 'oeper-desktop:1';

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, args, ms = 20_000) => new Promise(resolve => {
  execFile(cmd, args, { timeout: ms, maxBuffer: 4 << 20, windowsHide: true }, (err, stdout, stderr) =>
    resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || '') || (err ? err.message : '') }));
});
const has = cmd => (env.PATH || '').split(path.delimiter).some(dir => dir && fs.existsSync(path.join(dir, cmd)));
const safeId = id => typeof id === 'string' && /^[0-9a-f]{6,32}$/.test(id);

/** id -> { kind, stop(), target() } of everything that is running. */
const running = new Map();

// ── what this computer can do ───────────────────────────────────────────
async function desktopMode() {
  if (DESKTOP === 'off' || process.platform !== 'linux') return null;
  if (DESKTOP !== 'process' && has('docker') && (await run('docker', ['image', 'inspect', IMAGE])).ok) return 'container';
  if (DESKTOP !== 'docker' && has('Xvnc')) return 'process';
  return null;
}

async function phones() {
  if (!DEVICES.length) return [];
  for (const serial of DEVICES) if (/:\d+$/.test(serial)) await run(ADB, ['connect', serial], 8000);
  const list = (await run(ADB, ['devices'])).out.split('\n').map(l => l.trim().split(/\s+/)).filter(p => p[1] === 'device').map(p => p[0]);
  const out = [];
  for (const serial of DEVICES.filter(s => list.includes(s))) {
    const prop = async name => (await run(ADB, ['-s', serial, 'shell', 'getprop', name])).out.trim();
    out.push({ serial, model: await prop('ro.product.model') || serial, android: await prop('ro.build.version.release') });
  }
  return out;
}

async function info() {
  return {
    os: `${os.type()} ${os.release()}`, arch: os.arch(), agent: VERSION,
    ramMb: Math.round(os.totalmem() / 1048576), cpus: os.availableParallelism?.() || os.cpus().length || 1,
    desktop: await desktopMode(), phones: await phones(),
  };
}

// ── processes ───────────────────────────────────────────────────────────
function launch(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opts });
  child.tail = '';
  const keep = d => { child.tail = (child.tail + d).slice(-1500); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.done = new Promise(resolve => { child.on('exit', resolve); child.on('error', e => { keep(e.message); resolve(-1); }); });
  child.gone = false;
  child.done.then(() => { child.gone = true; });
  return child;
}
/** Ends a program and everything it started. */
async function end(child) {
  if (!child) return;
  const signal = s => { try { if (process.platform === 'win32') child.kill(s); else process.kill(-child.pid, s); } catch { /* gone */ } };
  signal('SIGTERM');
  await Promise.race([child.done, sleep(3000)]);
  signal('SIGKILL');
}

// ── Linux desktops ──────────────────────────────────────────────────────
const sockRoot = () => path.join(os.tmpdir(), 'oeper-cloud-' + (process.getuid?.() ?? 0));
const instanceDir = id => path.join(DATA, 'instances', id);

// XFCE's parts, started directly: its session manager crashes under proot (Searver), where everything is slow to appear.
// The first lines give a new desktop the normal panel without the "which panel?" question, and tell the dock's
// buttons which terminal, browser and file manager to open.
const XFCE = `P="$HOME/.config/xfce4/xfconf/xfce-perchannel-xml"; mkdir -p "$P"
[ -f "$P/xfce4-panel.xml" ] || cp /etc/xdg/xfce4/panel/default.xml "$P/xfce4-panel.xml" 2>/dev/null
H="$HOME/.config/xfce4/helpers.rc"
for L in 13:terminal-emulator 14:file-manager 15:web-browser 16:appfinder; do
  D="$HOME/.config/xfce4/panel/launcher-\${L%:*}"; mkdir -p "$D"; cp -n "/usr/share/applications/xfce4-\${L#*:}.desktop" "$D/" 2>/dev/null
done
[ -f "$H" ] || printf 'TerminalEmulator=xfce4-terminal\\nWebBrowser=firefox\\nFileManager=thunar\\n' > "$H"
xfsettingsd --no-daemon &
xfce4-panel &
xfdesktop &
exec xfwm4`;

function sessionCommand() {
  if (['xfwm4', 'xfce4-panel', 'xfdesktop', 'xfsettingsd'].every(has)) return ['sh', '-c', XFCE];
  const one = ['startxfce4', 'openbox-session', 'openbox', 'xterm'].find(has);
  return one ? [one] : null;
}

// Under proot (Searver) there are no namespaces, so bubblewrap cannot start at all, and the image loader that insists
// on it takes the panel down with its first icon. There, a stand-in runs the loader directly. Real Linux keeps the sandbox.
// Firefox's tabs crash there with their sandbox on, so it is off there too (and Firefox says so in a yellow bar).
async function noSandboxTools(dir) {
  if (!has('bwrap') || (await run('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'])).ok) return null;
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'bwrap'), `#!/bin/sh
while [ $# -gt 0 ]; do
  case "$1" in /usr/libexec/glycin-loaders/*) exec "$@" ;; esac
  shift
done
exit 1
`, { mode: 0o755 });
  return bin;
}

function freeDisplay() {
  for (let n = 20; n < 200; n++) if (!fs.existsSync(`/tmp/.X${n}-lock`) && !fs.existsSync(`/tmp/.X11-unix/X${n}`)) return n;
  throw new Error('no free display on this host');
}
async function waitFor(file, child, ms = 20_000) {
  for (let t = 0; t < ms; t += 150) {
    if (fs.existsSync(file)) return;
    if (child?.gone) break;
    await sleep(150);
  }
  throw new Error('the desktop did not start: ' + (child?.tail.trim().split('\n').slice(-3).join(' | ') || 'timed out'));
}

async function startProcessDesktop(id, c) {
  const dir = instanceDir(id), home = path.join(dir, 'home'), runtime = path.join(dir, 'run');
  for (const d of [home, runtime, sockRoot()]) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }
  const sock = path.join(sockRoot(), id + '.sock');
  fs.rmSync(sock, { force: true });
  const n = freeDisplay();
  // VNC listens on a private unix socket only: nothing on the network, and nothing else on a phone, can reach it
  const x = launch('Xvnc', [`:${n}`, '-rfbunixpath', sock, '-rfbport', '-1', '-SecurityTypes', 'None', '-geometry', `${c.width}x${c.height}`, '-depth', '24', '-nolisten', 'tcp', '-AlwaysShared']);
  try { await waitFor(sock, x); } catch (e) { await end(x); throw e; }

  const session = sessionCommand();
  if (!session) { await end(x); throw new Error('no desktop is installed on this host (install xfce4)'); }
  const argv = has('dbus-run-session') ? ['dbus-run-session', ...session] : session;
  const shim = await noSandboxTools(dir);
  // built by the installer on old kernels (see faccessat-fix.c)
  const preload = path.join(path.dirname(fileURLToPath(import.meta.url)), 'faccessat-fix.so');
  const desktop = launch(argv[0], argv.slice(1), {
    cwd: home,
    env: { PATH: shim ? shim + path.delimiter + env.PATH : env.PATH, ...(shim && { MOZ_DISABLE_CONTENT_SANDBOX: '1' }), HOME: home, DISPLAY: `:${n}`, XDG_RUNTIME_DIR: runtime, LANG: env.LANG || 'C.UTF-8', SHELL: has('bash') ? 'bash' : '/bin/sh', USER: env.USER || 'cloud', TERM: 'xterm-256color', ...(c.tz && { TZ: c.tz }), ...(fs.existsSync(preload) && { LD_PRELOAD: preload }) },
  });
  let stopping = false;
  const entry = {
    kind: 'desktop',
    target: () => ({ path: sock }),
    async stop() { stopping = true; await end(desktop); await end(x); fs.rmSync(sock, { force: true }); },
  };
  const lastLines = child => child.tail.trim().split('\n').slice(-4).join(' | ').slice(-300);
  const died = async what => {
    if (stopping) return;
    log('desktop', id, what);
    await entry.stop();
    running.delete(id);
    send({ type: 'stopped', instance: id, reason: what });
  };
  desktop.done.then(code => died(`the desktop session ended (${code}): ${lastLines(desktop)}`));
  x.done.then(code => died(`the display server stopped (${code}): ${lastLines(x)}`));
  return entry;
}

async function startContainerDesktop(id, c) {
  const dir = instanceDir(id), home = path.join(dir, 'home'), runtime = path.join(dir, 'run');
  for (const d of [home, runtime]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  // never root inside the container: an agent that runs as root hands the desktop to an ordinary user
  const root = process.getuid() === 0, uid = root ? 1000 : process.getuid(), gid = root ? 1000 : process.getgid();
  if (root) for (const d of [home, runtime]) fs.chownSync(d, uid, gid);
  const sock = path.join(runtime, 'vnc.sock'), name = 'oc-' + id;
  fs.rmSync(sock, { force: true });
  if (!(await run('docker', ['network', 'inspect', 'oeper-cloud'])).ok) await run('docker', ['network', 'create', 'oeper-cloud']);
  await run('docker', ['rm', '-f', name]);
  const started = await run('docker', ['run', '-d', '--name', name, '--hostname', 'cloud', '--network', 'oeper-cloud',
    '--user', `${uid}:${gid}`,'--memory', `${c.ramMb}m`, '--memory-swap', `${c.ramMb}m`,
    '--cpus', String(c.cpus), '--pids-limit', '1024', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '-v', `${home}:/home/cloud`, '-v', `${runtime}:/run/oc`, '-e', `GEOMETRY=${c.width}x${c.height}`, ...(c.tz ? ['-e', 'TZ=' + c.tz] : []), IMAGE], 60_000);
  if (!started.ok) throw new Error('docker: ' + started.err.trim().slice(0, 300));
  try { await waitFor(sock, null); } catch {
    const logs = await run('docker', ['logs', '--tail', '5', name]);
    await run('docker', ['rm', '-f', name]);
    throw new Error('the container desktop did not start: ' + (logs.out + logs.err).trim().slice(0, 300));
  }
  return containerEntry(id, sock);
}
function containerEntry(id, sock) {
  const name = 'oc-' + id;
  let stopping = false;
  const watcher = launch('docker', ['wait', name]);
  watcher.done.then(() => { if (!stopping) { running.delete(id); run('docker', ['rm', '-f', name]); send({ type: 'stopped', instance: id, reason: 'the desktop session ended' }); } });
  return { kind: 'desktop', container: true, target: () => ({ path: sock }), async stop() { stopping = true; await run('docker', ['rm', '-f', name], 60_000); await end(watcher); } };
}
/** Containers keep running while the agent restarts: pick them up again. */
async function adoptContainers() {
  if (await desktopMode() !== 'container') return;
  const names = (await run('docker', ['ps', '--filter', 'name=oc-', '--format', '{{.Names}}'])).out.split('\n').map(s => s.trim());
  for (const name of names) {
    const id = name.slice(3);
    if (name.startsWith('oc-') && safeId(id) && !running.has(id)) running.set(id, containerEntry(id, path.join(instanceDir(id), 'run', 'vnc.sock')));
  }
}

// ── Android phones (scrcpy over adb) ────────────────────────────────────
async function scrcpyServer() {
  const sum = () => createHash('sha256').update(fs.readFileSync(SCRCPY)).digest('hex');
  if (!fs.existsSync(SCRCPY)) {
    log('downloading scrcpy-server', SCRCPY_VERSION);
    const res = await fetch(`https://github.com/Genymobile/scrcpy/releases/download/v${SCRCPY_VERSION}/scrcpy-server-v${SCRCPY_VERSION}`);
    if (!res.ok) throw new Error('could not download scrcpy-server (' + res.status + ')');
    fs.mkdirSync(path.dirname(SCRCPY), { recursive: true });
    fs.writeFileSync(SCRCPY, Buffer.from(await res.arrayBuffer()));
  }
  if (sum() !== SCRCPY_SHA256) throw new Error('scrcpy-server does not match its checksum; delete ' + SCRCPY);
  return SCRCPY;
}

/** Reads exact amounts from a socket. */
function reader(socket) {
  let buf = Buffer.alloc(0), want = null, closed = false;
  const pump = () => {
    if (!want) return;
    if (buf.length >= want.n) { const out = buf.subarray(0, want.n); buf = buf.subarray(want.n); const w = want; want = null; w.resolve(out); } else if (closed) { want.reject(new Error('the phone closed the connection')); want = null; } else socket.resume();
  };
  socket.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; if (want && buf.length < want.n) return; socket.pause(); pump(); });
  socket.on('close', () => { closed = true; pump(); });
  socket.on('error', () => { closed = true; pump(); });
  return n => new Promise((resolve, reject) => { want = { n, resolve, reject }; pump(); });
}
const connect = port => new Promise((resolve, reject) => {
  const s = net.connect({ port, host: '127.0.0.1' }, () => { s.removeListener('error', reject); s.on('error', () => {}); s.setNoDelay(true); resolve(s); });
  s.once('error', reject);
});

/** One viewer of one phone: starts scrcpy on it, pipes the picture out and the touches in. */
async function phoneSession(serial, relay) {
  const jar = await scrcpyServer();
  const pushed = await run(ADB, ['-s', serial, 'push', jar, '/data/local/tmp/oeper-scrcpy.jar'], 30_000);
  if (!pushed.ok) throw new Error('adb push failed: ' + pushed.err.trim().slice(0, 200));
  const scid = (randomBytes(4).readUInt32BE() & 0x7fffffff).toString(16).padStart(8, '0');
  const fwd = await run(ADB, ['-s', serial, 'forward', 'tcp:0', 'localabstract:scrcpy_' + scid]);
  const port = Number(fwd.out.trim());
  if (!port) throw new Error('adb forward failed: ' + fwd.err.trim().slice(0, 200));
  const server = launch(ADB, ['-s', serial, 'shell', `CLASSPATH=/data/local/tmp/oeper-scrcpy.jar app_process / com.genymobile.scrcpy.Server ${SCRCPY_VERSION} scid=${scid} log_level=warn audio=false control=true tunnel_forward=true max_size=1280 max_fps=30 video_bit_rate=3000000 stay_awake=true send_dummy_byte=true send_device_meta=true send_codec_meta=true send_frame_meta=true`]);

  let video, read, control;
  const close = async () => {
    video?.destroy(); control?.destroy();
    await end(server);
    await run(ADB, ['-s', serial, 'forward', '--remove', 'tcp:' + port]);
  };
  try {
    // adb accepts the connection before the server is listening, then drops it: the dummy byte says it is really there
    for (let i = 0; i < 60 && !read; i++) {
      try {
        const s = await connect(port);
        const r = reader(s);
        await r(1);
        video = s; read = r;
      } catch { await sleep(150); }
      if (server.gone) break;
    }
    if (!read) throw new Error('the screen server did not start: ' + server.tail.trim().slice(-200));
    control = await connect(port);
    control.on('data', () => {}); // clipboard and such: not used
    const name = (await read(64)).toString('utf8').replace(/\0.*$/s, '');
    const codec = await read(12);
    relay.send(JSON.stringify({ meta: { name, width: codec.readUInt32BE(4), height: codec.readUInt32BE(8) } }));
  } catch (e) { await close(); throw e; }

  (async () => {
    for (;;) {
      const head = await read(12);
      const flags = head.readBigUInt64BE(0);
      const data = await read(head.readUInt32BE(8));
      const out = Buffer.allocUnsafe(data.length + 1);
      out[0] = (flags >> 63n ? 1 : 0) | ((flags >> 62n) & 1n ? 2 : 0); // 1 = codec settings, 2 = key frame
      data.copy(out, 1);
      if (relay.readyState !== 1) break;
      relay.send(out);
      while (relay.bufferedAmount > 2_000_000 && relay.readyState === 1) await sleep(20); // slow link: let the encoder skip frames
    }
  })().catch(() => {}).finally(() => { try { relay.close(1000, 'the phone stopped'); } catch { /* closed */ } });

  // touches and keys from the browser, in scrcpy's control format
  const touch = (a, id, x, y, w, h) => {
    const b = Buffer.alloc(32);
    b.writeUInt8(2, 0); b.writeUInt8(a, 1); b.writeBigUInt64BE(BigInt(id), 2);
    b.writeInt32BE(x, 10); b.writeInt32BE(y, 14); b.writeUInt16BE(w, 18); b.writeUInt16BE(h, 20);
    b.writeUInt16BE(a === 1 ? 0 : 0xffff, 22);
    return b;
  };
  const key = (action, code) => { const b = Buffer.alloc(14); b.writeUInt8(0, 0); b.writeUInt8(action, 1); b.writeUInt32BE(code, 2); return b; };
  const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const input = text => {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (control.destroyed) return;
    const w = int(m.w, 1, 0xffff), h = int(m.h, 1, 0xffff);
    if (m.t === 'touch' && [0, 1, 2].includes(m.a)) control.write(touch(m.a, int(m.id, 0, 9), int(m.x, 0, w), int(m.y, 0, h), w, h));
    else if (m.t === 'key') { const code = int(m.k, 0, 300); control.write(Buffer.concat([key(0, code), key(1, code)])); }
    else if (m.t === 'text' && typeof m.s === 'string') {
      const body = Buffer.from(m.s.slice(0, 280), 'utf8');
      const b = Buffer.alloc(5); b.writeUInt8(1, 0); b.writeUInt32BE(body.length, 1);
      control.write(Buffer.concat([b, body]));
    } else if (m.t === 'scroll') {
      const b = Buffer.alloc(21);
      const amount = v => int((Math.max(-16, Math.min(16, Number(v) || 0)) / 16) * 0x7fff, -0x8000, 0x7fff);
      b.writeUInt8(3, 0); b.writeInt32BE(int(m.x, 0, w), 1); b.writeInt32BE(int(m.y, 0, h), 5); b.writeUInt16BE(w, 9); b.writeUInt16BE(h, 11);
      b.writeInt16BE(amount(m.dx), 13); b.writeInt16BE(amount(m.dy), 15);
      control.write(b);
    } else if (m.t === 'wake') control.write(Buffer.from([4, 0, 4, 1])); // back, or turn the screen on
  };
  return { input, close };
}

// ── sessions: one browser window on one instance ────────────────────────
const sessions = new Set();

function openSession(instance, session, ticket) {
  const entry = running.get(instance.id);
  const relay = new WebSocket(`${WS}/v1/relay?s=${session}&side=host&t=${ticket}`);
  relay.binaryType = 'arraybuffer';
  const state = { instance: instance.id, close: () => { try { relay.close(1000, 'stopped'); } catch { /* closed */ } } };
  sessions.add(state);
  let socket = null, phone = null, started = false, over = false;
  const finish = () => {
    if (over) return;
    over = true;
    sessions.delete(state);
    socket?.destroy();
    phone?.close();
  };
  relay.onmessage = async event => {
    if (typeof event.data === 'string') {
      if (event.data === '{"relay":"peer"}' && !started) {
        started = true;
        if (entry.kind === 'phone') {
          try {
            phone = await phoneSession(entry.serial, relay);
            if (over) await phone.close();
          } catch (e) {
            log('phone session failed:', e.message);
            try { relay.send(JSON.stringify({ error: e.message })); relay.close(1000, 'failed'); } catch { /* closed */ }
          }
        } else {
          socket = net.connect(entry.target());
          socket.on('data', d => {
            if (relay.readyState !== 1) return;
            relay.send(d);
            if (relay.bufferedAmount > 4_000_000) { socket.pause(); const t = setInterval(() => { if (relay.bufferedAmount < 1_000_000 || relay.readyState !== 1) { clearInterval(t); socket.resume(); } }, 25); }
          });
          socket.on('error', e => log('desktop socket:', e.message));
          socket.on('close', () => { try { relay.close(1000, 'the desktop closed'); } catch { /* closed */ } });
        }
      } else phone?.input(event.data);
    } else socket?.write(Buffer.from(event.data));
  };
  relay.onclose = finish;
  relay.onerror = finish;
}

// ── commands from the control plane ─────────────────────────────────────
const busy = new Map(); // one thing at a time per instance

async function handle(cmd) {
  const { action, instance } = cmd;
  if (!instance || !safeId(instance.id)) throw new Error('bad instance');
  const id = instance.id, c = instance.config || {};
  const n = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  const size = { tz: /^[A-Za-z][A-Za-z0-9_+\-/]{0,40}$/.test(c.tz || '') ? c.tz : '', width: n(c.width, 640, 3840, 1280), height: n(c.height, 480, 2160, 720), ramMb: n(c.ramMb, 256, 16384, 768), cpus: n(c.cpus, 1, 16, 1) };
  const stopSessions = () => { for (const s of sessions) if (s.instance === id) s.close(); };

  if (action === 'start') {
    if (running.has(id)) return;
    if (instance.kind === 'phone') {
      const serial = String(c.serial || '');
      if (!(await phones()).some(p => p.serial === serial)) throw new Error('that phone is not connected to the host');
      running.set(id, { kind: 'phone', serial, stop: async () => {} });
    } else if (instance.kind === 'desktop') {
      const mode = await desktopMode();
      if (!mode) throw new Error('this host cannot run desktops');
      running.set(id, mode === 'container' ? await startContainerDesktop(id, size) : await startProcessDesktop(id, size));
    } else throw new Error('unknown kind');
    log('started', instance.kind, id);
  } else if (action === 'stop' || action === 'delete') {
    stopSessions();
    await running.get(id)?.stop();
    running.delete(id);
    if (action === 'delete' && instance.kind === 'desktop') fs.rmSync(instanceDir(id), { recursive: true, force: true });
    log(action === 'stop' ? 'stopped' : 'deleted', id);
  } else if (action === 'open') {
    if (!running.has(id)) throw new Error('it is not running');
    if (!/^[0-9a-f]{32}$/.test(cmd.session) || !/^[A-Za-z0-9_-]+$/.test(cmd.ticket)) throw new Error('bad session');
    openSession(instance, cmd.session, cmd.ticket);
  } else throw new Error('unknown command');
}

// ── the connection ──────────────────────────────────────────────────────
let socket = null, delay = 2000, quitting = false;
const send = message => { if (socket?.readyState === 1) socket.send(JSON.stringify(message)); };

async function open() {
  const hello = { type: 'hello', token: TOKEN, info: await info() };
  const ws = new WebSocket(WS + '/v1/agent');
  socket = ws;
  let heard = Date.now(), ping, refresh;
  ws.onopen = () => {
    ws.send(JSON.stringify({ ...hello, running: [...running.keys()] }));
    ping = setInterval(() => { if (Date.now() - heard > 75_000) ws.close(4002, 'no answer'); else if (ws.readyState === 1) ws.send('ping'); }, 25_000);
    refresh = setInterval(async () => send({ type: 'info', info: await info() }), 60_000);
  };
  ws.onmessage = event => {
    heard = Date.now();
    if (event.data === 'pong') return;
    let m;
    try { m = JSON.parse(event.data); } catch { return; }
    if (m.type === 'welcome') { delay = 2000; log(`connected as host "${m.name}" (desktops: ${hello.info.desktop || 'no'}, phones: ${hello.info.phones.length})`); return; }
    if (m.type !== 'cmd') return;
    const key = m.instance?.id || '';
    const job = (busy.get(key) || Promise.resolve()).then(() => handle(m))
      .then(() => send({ type: 'result', id: m.id, ok: true }))
      .catch(e => { log(m.action, 'failed:', e.message); send({ type: 'result', id: m.id, ok: false, error: e.message }); });
    busy.set(key, job);
  };
  ws.onerror = () => {};
  ws.onclose = event => {
    clearInterval(ping); clearInterval(refresh);
    if (quitting) return;
    if (event.code === 4001) { log('the control plane refused this host token; make a new host in oeper.dev/cloud'); delay = 300_000; } else log(`disconnected (${event.code}), trying again in ${Math.round(delay / 1000)} s`);
    setTimeout(() => open().catch(e => log(e.message)), delay);
    delay = Math.min(delay * 2, event.code === 4001 ? 600_000 : 60_000);
  };
}

async function quit() {
  if (quitting) return;
  quitting = true;
  for (const s of sessions) s.close();
  // containers carry on without the agent; plain desktops are its children and end with it
  for (const e of running.values()) if (!e.container) await e.stop();
  process.exit(0);
}

if (typeof WebSocket !== 'function') { console.error('oeper cloud needs Node 22 or newer.'); process.exit(1); }
if (!TOKEN) { console.error('Set OEPER_CLOUD_TOKEN to the host token from oeper.dev/cloud (Hosts > Add host).'); process.exit(1); }
fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
await adoptContainers();
log(`oeper cloud agent ${VERSION}, ${API}`);
await open();
