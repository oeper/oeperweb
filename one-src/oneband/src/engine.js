/* oneBand — audio engine: graph, look-ahead scheduler, automation, offline render */
(() => {
'use strict';
const RW = window.RW;
const LOOKAHEAD = 0.12;

RW.autoValue = (pts, b) => {
  if (!pts.length) return 0;
  if (b <= pts[0].t) return pts[0].v;
  for (let i = 1; i < pts.length; i++) if (b <= pts[i].t) { const a = pts[i - 1], c = pts[i]; return a.v + (c.v - a.v) * (b - a.t) / ((c.t - a.t) || 1); }
  return pts[pts.length - 1].v;
};
RW.normToParam = (def, v) => def.curve === 'log' ? def.min * Math.pow(def.max / def.min, v) : def.min + v * (def.max - def.min);
RW.paramToNorm = (def, x) => def.curve === 'log' ? Math.log(x / def.min) / Math.log(def.max / def.min) : (x - def.min) / (def.max - def.min);

function rebuildChain(eng, input, output, oldNodes, list) {
  try { input.disconnect(); } catch { /* */ }
  for (const n of oldNodes) { try { n.output.disconnect(); } catch { /* */ } try { n.dispose && n.dispose(); } catch { /* */ } }
  const nodes = []; let prev = input;
  for (const f of list) {
    if (!f.on || !RW.FX_TYPES[f.type]) continue;
    try {
      const n = RW.buildFx(eng.ctx, f, { bpm: eng.bpm });
      n.applied = Object.assign({}, f.params);
      prev.connect(n.input); prev = n.output; nodes.push(n);
    } catch (e) { console.warn('Effect failed to build', f.type, e); }
  }
  prev.connect(output);
  return nodes;
}
function updateChain(nodes, list, skip) {
  for (const n of nodes) {
    const f = list.find(x => x.id === n.def.id);
    if (!f) continue;
    n.def = f;
    for (const k in f.params) {
      if (n.applied[k] === f.params[k]) continue;
      n.applied[k] = f.params[k];
      if (skip && skip.has(f.id + ':' + k)) continue;
      try { n.set(k, f.params[k]); } catch (e) { console.warn(e); }
    }
  }
}

class TrackNode {
  constructor(eng) {
    const ctx = eng.ctx;
    this.eng = eng;
    this.input = ctx.createGain(); this.post = ctx.createGain(); this.vol = ctx.createGain();
    this.pan = ctx.createStereoPanner(); this.mute = ctx.createGain();
    this.input.connect(this.post); this.post.connect(this.vol); this.vol.connect(this.pan); this.pan.connect(this.mute); this.mute.connect(eng.masterIn);
    this.fx = []; this.fxKey = null; this.instKey = null; this.inst = null; this.pending = []; this.audible = true;
    if (!eng.offline) { this.meter = ctx.createAnalyser(); this.meter.fftSize = 512; this.mute.connect(this.meter); }
  }
  setInstrument(def, P) {
    if (!def) { if (this.inst) { this.inst.dispose(); this.inst = null; this.instKey = null; } return; }
    const key = RW.instKey(def);
    if (this.inst && key === this.instKey) this.inst.update(RW.normalizeDef(def));
    else {
      if (this.inst) this.inst.dispose();
      this.inst = RW.createInstrument(this.eng.ctx, def, this.input, this.eng.offline);
      this.instKey = key;
    }
    this.inst.tuning = P.tuning;
    this.inst.setTempo(P.bpm);
  }
  setFx(list, skip) {
    const key = RW.fxKey(list, this.eng.bpm);
    if (key === this.fxKey) { updateChain(this.fx, list, skip); return false; }
    this.fxKey = key;
    this.fx = rebuildChain(this.eng, this.input, this.post, this.fx, list);
    return true;
  }
  dispose() {
    if (this.inst) this.inst.dispose();
    for (const n of this.fx) { try { n.dispose && n.dispose(); } catch { /* */ } }
    const m = this.mute; setTimeout(() => { try { m.disconnect(); } catch { /* */ } }, 300);
  }
}

class Engine {
  constructor(ctx, offline = false) {
    this.ctx = ctx; this.offline = offline; this.tracks = new Map(); this.P = null; this.bpm = 120;
    this.masterIn = ctx.createGain(); this.masterPost = ctx.createGain(); this.masterGain = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -0.5; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
    this.masterIn.connect(this.masterPost); this.masterPost.connect(this.masterGain);
    // Safety clipper after the limiter: transparent below -1 dBFS, rounds off fast overshoots so the output never passes 0 dBFS.
    this.clipPre = ctx.createGain(); this.clipPre.gain.value = 0.5; this.clip = ctx.createWaveShaper(); this.clip.oversample = '4x';
    { const N = 4096, T = 0.89, c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = 2 * (i / (N - 1) * 2 - 1), a = Math.abs(x); c[i] = a <= T ? x : Math.sign(x) * (T + (1 - T) * Math.tanh((a - T) / (1 - T))); } this.clip.curve = c; }
    this.masterGain.connect(this.limiter); this.limiter.connect(this.clipPre); this.clipPre.connect(this.clip); this.clip.connect(ctx.destination);
    this.limiterOn = true; this.masterFx = []; this.masterFxKey = null;
    this.audioSrcs = new Set(); this.playing = false; this.anchor = { time: 0, beat: 0 }; this.anchors = [];
    if (!offline) {
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.78;
      this.meterL = ctx.createAnalyser(); this.meterL.fftSize = 1024;
      this.clip.connect(this.analyser); this.clip.connect(this.meterL);
      this.click = ctx.createGain(); this.click.gain.value = 0.6; this.click.connect(ctx.destination);
      this.startTimer();
    }
  }
  /* ----- graph ----- */
  sync(P) {
    const prevBpm = this.bpm, wasPlaying = this.playing && this.P;
    const pos = wasPlaying ? this.position : 0;
    this.P = P;
    const tempoChanged = P.bpm !== prevBpm;
    this.bpm = P.bpm;
    const soloing = P.tracks.some(t => t.solo);
    const seen = new Set();
    for (const tr of P.tracks) {
      seen.add(tr.id);
      let tn = this.tracks.get(tr.id);
      if (!tn) { tn = new TrackNode(this); this.tracks.set(tr.id, tn); }
      tn.setInstrument(tr.kind === 'audio' ? null : tr.instrument, P);
      const owned = this.playing ? this.ownedSet(tr) : null;
      const rebuilt = tn.setFx(tr.fx || [], owned);
      tn.audible = !tr.mute && (!soloing || tr.solo);
      this.setP(tn.mute.gain, tn.audible ? 1 : 0);
      if (this.playing) { if (rebuilt) this.rescheduleTrack(tr); }
      else this.applyStatic(tr, tn);
      if (!this.hasLane(tr, 'vol')) this.setP(tn.vol.gain, tr.volume);
      if (!this.hasLane(tr, 'pan')) this.setP(tn.pan.pan, tr.pan);
    }
    for (const [id, tn] of this.tracks) if (!seen.has(id)) { tn.dispose(); this.tracks.delete(id); }
    const mk = RW.fxKey(P.masterFx, this.bpm);
    if (mk !== this.masterFxKey) { this.masterFxKey = mk; this.masterFx = rebuildChain(this, this.masterIn, this.masterPost, this.masterFx, P.masterFx); }
    else updateChain(this.masterFx, P.masterFx, null);
    this.setP(this.masterGain.gain, RW.faderToGain(P.masterVol));
    const lim = P.limiter !== false;
    if (lim !== this.limiterOn) {
      this.limiterOn = lim;
      this.masterGain.disconnect();
      if (lim) this.masterGain.connect(this.limiter);
      else { this.masterGain.connect(this.ctx.destination); if (this.analyser) { this.masterGain.connect(this.analyser); this.masterGain.connect(this.meterL); } }
    }
    if (tempoChanged && wasPlaying) this.play(pos, { keepCountIn: true });
  }
  setP(param, v) {
    if (this.offline) param.value = v;
    else param.setTargetAtTime(v, this.ctx.currentTime, 0.012);
  }
  hasLane(tr, param) { return (tr.auto || []).some(l => l.param === param && l.pts && l.pts.length); }
  ownedSet(tr) {
    const s = new Set();
    for (const l of tr.auto || []) if (l.pts && l.pts.length && l.param.startsWith('fx:')) { const [, a, b] = l.param.split(':'); s.add(a + ':' + b); }
    return s;
  }
  autoTarget(tn, param) {
    if (param === 'vol') return [tn.vol.gain, v => RW.faderToGain(v)];
    if (param === 'pan') return [tn.pan.pan, v => v * 2 - 1];
    if (param.startsWith('fx:')) {
      const [, fxId, pid] = param.split(':');
      const n = tn.fx.find(x => x.def.id === fxId);
      if (!n || !n.ap || !n.ap[pid]) return null;
      const def = RW.FX_TYPES[n.type].params.find(p => p.id === pid);
      const a = n.ap[pid];
      return [a[0], v => { const x = RW.normToParam(def, v); return a[1] ? a[1](x) : x; }];
    }
    return null;
  }
  applyStatic(tr, tn) {
    const b = RW.state.playhead || 0;
    for (const l of tr.auto || []) {
      if (!l.pts || !l.pts.length) continue;
      const tg = this.autoTarget(tn, l.param);
      if (tg) { tg[0].cancelScheduledValues(0); this.setP(tg[0], tg[1](RW.autoValue(l.pts, b))); }
    }
  }
  scheduleAutomation(from, at, until, only) {
    const P = this.P, spb = 60 / this.bpm;
    for (const tr of P.tracks) {
      if (only && tr !== only) continue;
      const tn = this.tracks.get(tr.id); if (!tn) continue;
      for (const l of tr.auto || []) {
        if (!l.pts || !l.pts.length) continue;
        const tg = this.autoTarget(tn, l.param); if (!tg) continue;
        const [param, map] = tg;
        param.cancelScheduledValues(at);
        param.setValueAtTime(map(RW.autoValue(l.pts, from)), at);
        for (const p of l.pts) if (p.t > from && p.t <= until) param.linearRampToValueAtTime(map(p.v), at + (p.t - from) * spb);
      }
    }
  }
  rescheduleTrack(tr) {
    if (!this.playing) return;
    const b = this.position, at = this.ctx.currentTime + 0.01;
    this.scheduleAutomation(b, at, this.loopActive(b) ? this.P.loop.end : Infinity, tr);
  }
  refreshAutomation() {
    if (!this.playing) { for (const tr of this.P.tracks) { const tn = this.tracks.get(tr.id); if (tn) this.applyStatic(tr, tn); } return; }
    const b = this.position, at = this.ctx.currentTime + 0.01;
    this.scheduleAutomation(b, at, this.loopActive(b) ? this.P.loop.end : Infinity);
  }
  /* ----- transport ----- */
  startTimer() {
    try {
      const src = 'let id=null;onmessage=e=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}';
      this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.worker.onmessage = () => this.tick();
      this.worker.postMessage(25);
    } catch { setInterval(() => this.tick(), 25); }
  }
  T(b) { return this.anchor.time + (b - this.anchor.beat) * 60 / this.bpm; }
  // The time now coming out of the speakers. currentTime only advances in audio-callback steps (often ~10 ms),
  // which made the playhead stutter; the output timestamp plus performance.now() gives a smooth clock.
  heard() {
    const ctx = this.ctx;
    let t = ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
    if (ctx.getOutputTimestamp) {
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.performanceTime > 0 && ts.contextTime > 0) {
        const s = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
        if (Math.abs(s - t) < 0.2) t = Math.min(s, ctx.currentTime);
      }
    }
    if (this.lastHeard != null && t < this.lastHeard && this.lastHeard - t < 0.03) t = this.lastHeard; // never step back
    this.lastHeard = t;
    return t;
  }
  get position() {
    if (!this.playing) return RW.state.playhead || 0;
    const t = this.heard();
    let a = this.anchors[0];
    for (const x of this.anchors) if (x.time <= t) a = x;
    if (t < a.time) return a.beat;
    return a.beat + (t - a.time) * this.bpm / 60;
  }
  loopActive(b) { const L = this.P.loop; return !this.offline && L.on && L.end - L.start >= 0.25 && b < L.end - 1e-9; }
  play(from, opts = {}) {
    const ctx = this.ctx;
    if (ctx.state !== 'running') ctx.resume();
    if (this.playing) this.silence();
    if (!opts.keepCountIn) this.countIn = opts.countIn ?? null;
    this.playing = true; this.lastHeard = null;
    const t0 = ctx.currentTime + 0.06;
    this.anchor = { time: t0, beat: from }; this.anchors = [this.anchor];
    this.cursor = from; this.fresh = true;
    for (const tn of this.tracks.values()) tn.pending = [];
    this.scheduleAutomation(from, t0, this.loopActive(from) ? this.P.loop.end : Infinity);
    this.tick();
    RW.bus.emit('transport', 'play');
  }
  silence() {
    const now = this.ctx.currentTime;
    for (const tn of this.tracks.values()) { tn.pending = []; if (tn.inst) { tn.inst.allOff(now); tn.inst.commit(Infinity); } }
    for (const s of this.audioSrcs) { try { s.stop(); } catch { /* */ } }
    this.audioSrcs.clear();
    for (const tr of this.P.tracks) { const tn = this.tracks.get(tr.id); if (!tn) continue; for (const l of tr.auto || []) { const tg = this.autoTarget(tn, l.param); if (tg) tg[0].cancelScheduledValues(0); } }
  }
  stop() {
    if (!this.playing) return;
    this.silence();
    this.playing = false; this.countIn = null;
    this.sync(this.P);
    RW.bus.emit('transport', 'stop');
  }
  tick() {
    if (this.playing && this.P) {
      const horizon = this.ctx.currentTime + LOOKAHEAD;
      let guard = 0;
      while (this.playing && this.T(this.cursor) < horizon && guard++ < 64) this.segment(horizon);
      if (this.anchors.length > 8) this.anchors.splice(0, this.anchors.length - 8);
    }
    const before = this.playing ? this.T(this.cursor) : Infinity;
    for (const tn of this.tracks.values()) if (tn.inst) tn.inst.commit(before);
  }
  segment(horizon) {
    const P = this.P;
    const b0 = this.cursor;
    let b1 = this.anchor.beat + (horizon - this.anchor.time) * this.bpm / 60;
    const loopOn = this.loopActive(b0);
    let wrap = false;
    if (loopOn && b1 >= P.loop.end) { b1 = P.loop.end; wrap = true; }
    if (b1 < b0) b1 = b0;
    this.gather(b0, b1, loopOn ? P.loop.end : Infinity, this.fresh);
    this.clicks(b0, b1);
    this.fresh = false;
    this.cursor = b1;
    if (wrap) {
      const tw = this.T(P.loop.end);
      for (const tn of this.tracks.values()) this.flushOffs(tn, tw + 1e-6);
      this.anchor = { time: tw, beat: P.loop.start }; this.anchors.push(this.anchor);
      this.cursor = P.loop.start; this.fresh = true;
      this.scheduleAutomation(P.loop.start, tw, P.loop.end);
      RW.bus.emit('loopwrap', tw);
    }
  }
  swing(b) {
    const P = this.P; if (!P.swing) return 0;
    const g = P.swingGrid || 0.25, pos = b / g, r = Math.round(pos);
    if (Math.abs(pos - r) > 1e-4 || r % 2 === 0) return 0;
    return P.swing * g * 0.5;
  }
  flushOffs(tn, before) {
    const q = tn.pending;
    let i = 0;
    while (i < q.length && q[i].time < before) { if (tn.inst) tn.inst.noteOff(q[i].time, q[i].tok); i++; }
    if (i) q.splice(0, i);
  }
  gather(b0, b1, segEnd, fresh) {
    const P = this.P;
    for (const tr of P.tracks) {
      const tn = this.tracks.get(tr.id); if (!tn) continue;
      if (this.offline && !tn.audible) continue;
      if (tr.kind === 'audio') { for (const r of tr.regions) this.gatherAudio(tn, r, b0, b1, segEnd, fresh); continue; }
      const inst = tn.inst; if (!inst) continue;
      const evs = [];
      for (const r of tr.regions) {
        if (r.mute || !r.notes) continue;
        const rEnd = r.start + r.length;
        if (r.start >= b1 || rEnd <= b0 - 1) continue;
        const clip = Math.max(0.0625, r.clipLen || r.length);
        const k0 = Math.max(0, Math.floor((b0 - r.start) / clip) - 1);
        for (let k = k0; r.start + k * clip < Math.min(b1, rEnd); k++) {
          const rs = r.start + k * clip, repEnd = Math.min(rs + clip, rEnd);
          for (const n of r.notes) {
            if (n.t >= clip || n.t < 0 || n.mute) continue;
            const s0 = rs + n.t;
            if (s0 >= repEnd) continue;
            const sh = this.swing(s0), s = s0 + sh;
            if (s < b0 || s >= b1) continue;
            if (n.pr != null && n.pr < 1 && Math.random() >= n.pr) continue;
            let e = Math.min(s0 + n.d + sh, repEnd, segEnd);
            if (e <= s) e = s + 0.02;
            evs.push({ time: this.T(s), n, offT: this.T(e) });
          }
        }
      }
      evs.sort((a, b) => a.time - b.time);
      const q = tn.pending;
      for (const ev of evs) {
        while (q.length && q[0].time <= ev.time + 1e-7) { inst.noteOff(q[0].time, q[0].tok); q.shift(); }
        const tok = inst.noteOn(ev.time, ev.n.p, ev.n.v ?? 0.8, { slide: !!ev.n.g });
        let i = q.length; while (i > 0 && q[i - 1].time > ev.offT) i--;
        q.splice(i, 0, { time: ev.offT, tok });
      }
      this.flushOffs(tn, this.T(b1));
    }
  }
  gatherAudio(tn, r, b0, b1, segEnd, fresh) {
    if (r.mute) return;
    const rEnd = r.start + r.length;
    if (r.start >= b1 || rEnd <= b0) return;
    let buf = RW.assets.resolved.get(r.asset);
    if (!buf) { RW.assets.getBuffer(r.asset).catch(() => {}); return; }
    if (r.reverse) buf = RW.reversedBuffer(buf);
    const spb = 60 / this.bpm, rate = Math.pow(2, (r.pitch || 0) / 12);
    const clip = Math.max(0.0625, r.clipLen || r.length);
    const ks = Math.max(0, Math.floor((b0 - r.start) / clip));
    for (let k = ks; r.start + k * clip < Math.min(b1, rEnd); k++) {
      const rs = r.start + k * clip, repEnd = Math.min(rs + clip, rEnd, segEnd);
      let sb;
      if (rs >= b0 && rs < b1) sb = rs; else if (fresh && rs < b0 && b0 < repEnd) sb = b0; else continue;
      if (repEnd <= sb) continue;
      const off = (r.offset || 0) + (sb - rs) * spb * rate;
      if (off >= buf.duration) continue;
      const when = this.T(sb), stopAt = this.T(repEnd);
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
      const g = this.ctx.createGain(); src.connect(g); g.connect(tn.input);
      const G = r.gain ?? 1, fi = r.fadeIn || 0, fo = r.fadeOut || 0;
      const gAt = b => G * (fi > 0 ? RW.clamp((b - r.start) / fi, 0, 1) : 1) * (fo > 0 ? RW.clamp((rEnd - b) / fo, 0, 1) : 1);
      g.gain.setValueAtTime(gAt(sb), when);
      if (fi > 0 && sb < r.start + fi) { const fe = Math.min(r.start + fi, repEnd); g.gain.linearRampToValueAtTime(gAt(fe), this.T(fe)); }
      if (fo > 0 && rEnd <= segEnd + 1e-9 && repEnd >= rEnd - fo - 1e-9) { const fb = Math.max(sb, rEnd - fo); if (fb > sb) g.gain.setValueAtTime(gAt(fb), this.T(fb)); g.gain.linearRampToValueAtTime(0, this.T(rEnd)); }
      else if (stopAt - when > 0.02) g.gain.setTargetAtTime(0, stopAt - 0.008, 0.002);
      src.start(when, off); src.stop(stopAt + 0.002);
      if (!this.offline) { this.audioSrcs.add(src); src.onended = () => { this.audioSrcs.delete(src); try { g.disconnect(); } catch { /* */ } }; }
    }
  }
  clicks(b0, b1) {
    if (this.offline) return;
    const P = this.P, ci = this.countIn;
    if (!P.metronome && ci == null) return;
    const bpb = RW.bpb(P);
    for (let b = Math.ceil(b0 - 1e-9); b < b1; b++) {
      if (!P.metronome && b >= ci) break;
      const acc = Math.abs(((b % bpb) + bpb) % bpb) < 1e-6;
      const t = this.T(b), o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = acc ? 1760 : 1180;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(acc ? 0.55 : 0.32, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(this.click); o.start(t); o.stop(t + 0.06);
    }
  }
  /* ----- live input ----- */
  liveOn(trackId, pitch, vel = 0.8) {
    const tn = this.tracks.get(trackId);
    if (!tn || !tn.inst) return null;
    if (this.ctx.state !== 'running') this.ctx.resume();
    return { tn, tok: tn.inst.noteOn(this.ctx.currentTime + 0.003, pitch, vel) };
  }
  liveOff(h) { if (h && h.tn.inst) h.tn.inst.noteOff(this.ctx.currentTime + 0.003, h.tok); }
  pedal(trackId, on) { const tn = this.tracks.get(trackId); if (tn && tn.inst) tn.inst.setPedal(this.ctx.currentTime, on); }
  preview(trackId, pitch, vel = 0.8, dur = 0.35) { const h = this.liveOn(trackId, pitch, vel); if (h) setTimeout(() => this.liveOff(h), dur * 1000); }
  peak(an) {
    if (!an) return 0;
    const d = this._buf && this._buf.length === an.fftSize ? this._buf : (this._buf = new Float32Array(an.fftSize));
    an.getFloatTimeDomainData(d);
    let m = 0; for (let i = 0; i < d.length; i++) { const a = d[i] < 0 ? -d[i] : d[i]; if (a > m) m = a; }
    return m;
  }
  /* ----- offline ----- */
  renderAll(from, to) {
    this.playing = true; this.anchor = { time: 0, beat: from }; this.cursor = from;
    for (const tn of this.tracks.values()) tn.pending = [];
    this.scheduleAutomation(from, 0, Infinity);
    this.gather(from, to, Infinity, true);
    for (const tn of this.tracks.values()) { this.flushOffs(tn, Infinity); if (tn.inst) tn.inst.commit(Infinity); }
  }
}
RW.Engine = Engine;

RW.render = async (proj, opts = {}) => {
  const P = RW.clone(proj);
  if (opts.only) for (const t of P.tracks) { t.solo = false; t.mute = !opts.only.includes(t.id); }
  P.loop = Object.assign({}, P.loop, { on: false });
  const from = opts.from ?? 0, to = opts.to ?? RW.songEnd(P);
  const sr = opts.sampleRate || 44100, tail = opts.tail ?? 2.5;
  const len = Math.max(0.5, (to - from) * 60 / P.bpm + tail);
  const ctx = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
  for (const id of RW.projectAssetIds(P)) { const m = RW.assets.meta.get(id); if (m && m.kind === 'audio') { try { await RW.assets.getBuffer(id); } catch { /* missing */ } } }
  const eng = new Engine(ctx, true);
  eng.bpm = P.bpm;
  eng.sync(P);
  await Promise.all([...eng.tracks.values()].map(tn => tn.inst ? tn.inst.ready : null));
  eng.renderAll(from, to);
  return ctx.startRendering();
};
})();
