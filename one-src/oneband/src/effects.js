/* oneBand — effects. Each builder returns {input, output, set(id,v), ap:{id:[AudioParam,map]}} */
(() => {
'use strict';
const RW = window.RW;
const P = (id, name, min, max, def, unit = '', o = {}) => Object.assign({ id, name, min, max, def, unit }, o);
const SYNC = ['free', '1/1', '1/2', '1/4', '1/4d', '1/4t', '1/8', '1/8d', '1/8t', '1/16', '1/16t', '1/32'];
const dbToG = db => Math.pow(10, db / 20);

// Crossfade helper: one AudioParam (0..1) drives wet up and dry down
function mixer(ctx, input, output, wetIn, wetOut, mix) {
  const dry = ctx.createGain(), wet = ctx.createGain();
  dry.gain.value = 0; wet.gain.value = 0;
  const c = ctx.createConstantSource(); c.offset.value = mix; c.start();
  const inv = ctx.createGain(); inv.gain.value = -1;
  const one = ctx.createConstantSource(); one.offset.value = 1; one.start();
  c.connect(wet.gain); c.connect(inv); inv.connect(dry.gain); one.connect(dry.gain);
  input.connect(dry); dry.connect(output);
  if (wetIn) input.connect(wetIn);
  wetOut.connect(wet); wet.connect(output);
  return { param: c.offset, stop: () => { try { c.stop(); one.stop(); } catch { /* */ } } };
}
const rateOf = (sync, hz, bpm) => sync && sync !== 'free' && RW.DIVS[sync] ? bpm / 60 / RW.DIVS[sync] : hz;
function curveFor(mode, drive) {
  const n = 2048, c = new Float32Array(n), k = 1 + drive * 30;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    if (mode === 'hard') c[i] = Math.max(-1, Math.min(1, x * k * 0.5));
    else if (mode === 'fuzz') c[i] = Math.sign(x) * (1 - Math.exp(-Math.abs(x * k))) * (x > 0 ? 1 : 0.7);
    else if (mode === 'tape') c[i] = Math.tanh(x * (1 + drive * 6)) * 0.9 + 0.05 * x * x;
    else c[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return c;
}

RW.FX_TYPES = {
  eq: {
    name: 'EQ', params: [P('low', 'Low', -18, 18, 0, 'dB'), P('mid', 'Mid', -18, 18, 0, 'dB'), P('midF', 'Mid freq', 150, 8000, 1000, 'Hz', { curve: 'log' }), P('high', 'High', -18, 18, 0, 'dB'), P('hpf', 'Low cut', 20, 1000, 20, 'Hz', { curve: 'log' })],
    build(ctx, p) {
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.7;
      const ls = ctx.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 140;
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.Q.value = 0.9;
      const hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 7000;
      hp.connect(ls); ls.connect(pk); pk.connect(hs);
      const ap = { low: [ls.gain], mid: [pk.gain], midF: [pk.frequency], high: [hs.gain], hpf: [hp.frequency] };
      return { input: hp, output: hs, ap, set(id, v) { ap[id][0].value = v; } };
    },
  },
  comp: {
    name: 'Compressor', params: [P('threshold', 'Threshold', -60, 0, -18, 'dB'), P('ratio', 'Ratio', 1, 20, 4, ':1'), P('attack', 'Attack', 0.001, 0.3, 0.01, 's', { curve: 'log' }), P('release', 'Release', 0.02, 1, 0.2, 's', { curve: 'log' }), P('knee', 'Knee', 0, 30, 6, 'dB'), P('makeup', 'Makeup', 0, 24, 3, 'dB')],
    build(ctx) {
      const c = ctx.createDynamicsCompressor(), g = ctx.createGain(); c.connect(g);
      const ap = { threshold: [c.threshold], ratio: [c.ratio], attack: [c.attack], release: [c.release], knee: [c.knee], makeup: [g.gain, dbToG] };
      return { input: c, output: g, ap, set(id, v) { const a = ap[id]; a[0].value = a[1] ? a[1](v) : v; } };
    },
  },
  reverb: {
    name: 'Reverb', params: [P('size', 'Decay', 0.3, 8, 2.2, 's', { curve: 'log' }), P('predelay', 'Pre-delay', 0, 0.2, 0.015, 's'), P('damp', 'Tone', 800, 16000, 6000, 'Hz', { curve: 'log' }), P('mix', 'Mix', 0, 1, 0.3)],
    build(ctx, p) {
      const input = ctx.createGain(), output = ctx.createGain();
      const pre = ctx.createDelay(1); pre.delayTime.value = p.predelay;
      const conv = ctx.createConvolver(); conv.buffer = RW.DSP.impulse(ctx, p.size);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.damp;
      pre.connect(conv); conv.connect(lp);
      const m = mixer(ctx, input, output, pre, lp, p.mix);
      let timer = null;
      const ap = { predelay: [pre.delayTime], damp: [lp.frequency], mix: [m.param] };
      return { input, output, ap, dispose: m.stop, set(id, v) {
        if (id === 'size') { clearTimeout(timer); timer = setTimeout(() => { conv.buffer = RW.DSP.impulse(ctx, v); }, 150); }
        else ap[id][0].value = v;
      } };
    },
  },
  delay: {
    name: 'Delay', params: [P('sync', 'Time', 0, 0, '1/8d', '', { options: SYNC }), P('ms', 'Free time', 10, 2000, 350, 'ms', { curve: 'log' }), P('feedback', 'Feedback', 0, 0.95, 0.4), P('tone', 'Tone', 400, 16000, 5000, 'Hz', { curve: 'log' }), P('ping', 'Ping-pong', 0, 0, 'on', '', { options: ['on', 'off'], rebuild: true }), P('mix', 'Mix', 0, 1, 0.25)],
    build(ctx, p, env) {
      const input = ctx.createGain(), output = ctx.createGain();
      const time = () => p.sync && p.sync !== 'free' ? RW.DIVS[p.sync] * 60 / env.bpm : p.ms / 1000;
      const dl = ctx.createDelay(4), dr = ctx.createDelay(4), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = p.tone; fb.gain.value = p.feedback;
      dl.delayTime.value = dr.delayTime.value = Math.min(3.9, time());
      const wetOut = ctx.createGain();
      if (p.ping === 'on') {
        const mono = ctx.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit';
        const merge = ctx.createChannelMerger(2);
        mono.connect(lp); lp.connect(dl); dl.connect(dr); dr.connect(fb); fb.connect(lp);
        dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(wetOut);
        var wetIn = mono;
      } else {
        lp.connect(dl); dl.connect(fb); fb.connect(lp); dl.connect(wetOut);
        var wetIn = lp; // eslint-disable-line no-redeclare
      }
      const m = mixer(ctx, input, output, wetIn, wetOut, p.mix);
      const ap = { feedback: [fb.gain], tone: [lp.frequency], mix: [m.param] };
      return { input, output, ap, dispose: m.stop, set(id, v) {
        p[id] = v;
        if (id === 'sync' || id === 'ms') { const t = Math.min(3.9, time()); dl.delayTime.setTargetAtTime(t, ctx.currentTime, 0.05); dr.delayTime.setTargetAtTime(t, ctx.currentTime, 0.05); }
        else if (ap[id]) ap[id][0].value = v;
      } };
    },
  },
  chorus: {
    name: 'Chorus', params: [P('rate', 'Rate', 0.05, 6, 0.8, 'Hz', { curve: 'log' }), P('depth', 'Depth', 0, 1, 0.5), P('mix', 'Mix', 0, 1, 0.5)],
    build(ctx, p) {
      const input = ctx.createGain(), output = ctx.createGain();
      const split = ctx.createGain(), merge = ctx.createChannelMerger(2);
      const dl = ctx.createDelay(0.1), dr = ctx.createDelay(0.1); dl.delayTime.value = 0.012; dr.delayTime.value = 0.017;
      const lfo = ctx.createOscillator(); lfo.frequency.value = p.rate;
      const gl = ctx.createGain(), gr = ctx.createGain(); gl.gain.value = p.depth * 0.005; gr.gain.value = -p.depth * 0.005;
      lfo.connect(gl); lfo.connect(gr); gl.connect(dl.delayTime); gr.connect(dr.delayTime); lfo.start();
      split.connect(dl); split.connect(dr); dl.connect(merge, 0, 0); dr.connect(merge, 0, 1);
      const m = mixer(ctx, input, output, split, merge, p.mix);
      const ap = { rate: [lfo.frequency], mix: [m.param] };
      return { input, output, ap, dispose: () => { m.stop(); lfo.stop(); }, set(id, v) {
        if (id === 'depth') { gl.gain.value = v * 0.005; gr.gain.value = -v * 0.005; } else ap[id][0].value = v;
      } };
    },
  },
  phaser: {
    name: 'Phaser', params: [P('rate', 'Rate', 0.05, 8, 0.4, 'Hz', { curve: 'log' }), P('depth', 'Depth', 0, 1, 0.7), P('feedback', 'Feedback', 0, 0.9, 0.5), P('mix', 'Mix', 0, 1, 0.5)],
    build(ctx, p) {
      const input = ctx.createGain(), output = ctx.createGain(), head = ctx.createGain();
      const lfo = ctx.createOscillator(); lfo.frequency.value = p.rate; lfo.start();
      const depth = ctx.createGain(); depth.gain.value = p.depth * 800; lfo.connect(depth);
      let prev = head; const stages = [];
      for (let i = 0; i < 6; i++) { const a = ctx.createBiquadFilter(); a.type = 'allpass'; a.frequency.value = 400 + i * 350; a.Q.value = 0.6; depth.connect(a.frequency); prev.connect(a); prev = a; stages.push(a); }
      const fb = ctx.createGain(); fb.gain.value = p.feedback; prev.connect(fb); fb.connect(head);
      const m = mixer(ctx, input, output, head, prev, p.mix);
      const ap = { rate: [lfo.frequency], feedback: [fb.gain], mix: [m.param] };
      return { input, output, ap, dispose: () => { m.stop(); lfo.stop(); }, set(id, v) { if (id === 'depth') depth.gain.value = v * 800; else ap[id][0].value = v; } };
    },
  },
  distortion: {
    name: 'Distortion', params: [P('mode', 'Type', 0, 0, 'soft', '', { options: ['soft', 'hard', 'fuzz', 'tape'] }), P('drive', 'Drive', 0, 1, 0.35), P('tone', 'Tone', 500, 16000, 6000, 'Hz', { curve: 'log' }), P('mix', 'Mix', 0, 1, 1), P('out', 'Output', -24, 6, -4, 'dB')],
    build(ctx, p) {
      const input = ctx.createGain(), output = ctx.createGain();
      const ws = ctx.createWaveShaper(); ws.curve = curveFor(p.mode, p.drive); ws.oversample = '4x';
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.tone;
      const og = ctx.createGain(); og.gain.value = dbToG(p.out);
      ws.connect(lp); lp.connect(og);
      const m = mixer(ctx, input, output, ws, og, p.mix);
      const ap = { tone: [lp.frequency], mix: [m.param], out: [og.gain, dbToG] };
      return { input, output, ap, dispose: m.stop, set(id, v) {
        p[id] = v;
        if (id === 'mode' || id === 'drive') ws.curve = curveFor(p.mode, p.drive);
        else { const a = ap[id]; a[0].value = a[1] ? a[1](v) : v; }
      } };
    },
  },
  bitcrush: {
    name: 'Bitcrusher', params: [P('bits', 'Bits', 2, 16, 8, 'bit', { step: 1 }), P('mix', 'Mix', 0, 1, 0.6)],
    build(ctx, p) {
      const input = ctx.createGain(), output = ctx.createGain();
      const ws = ctx.createWaveShaper();
      const mk = b => { const n = 8192, c = new Float32Array(n), st = Math.pow(2, b - 1); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * st) / st; } return c; };
      ws.curve = mk(p.bits);
      const m = mixer(ctx, input, output, ws, ws, p.mix);
      return { input, output, ap: { mix: [m.param] }, dispose: m.stop, set(id, v) { if (id === 'bits') ws.curve = mk(v); else m.param.value = v; } };
    },
  },
  filter: {
    name: 'Auto Filter', params: [P('type', 'Type', 0, 0, 'lowpass', '', { options: ['lowpass', 'highpass', 'bandpass', 'notch'] }), P('cutoff', 'Cutoff', 40, 18000, 1200, 'Hz', { curve: 'log' }), P('q', 'Resonance', 0.3, 20, 2, '', { curve: 'log' }), P('sync', 'LFO rate', 0, 0, '1/4', '', { options: SYNC }), P('hz', 'Free rate', 0.05, 12, 1, 'Hz', { curve: 'log' }), P('depth', 'LFO depth', 0, 4, 0, 'oct')],
    build(ctx, p, env) {
      const f = ctx.createBiquadFilter(); f.type = p.type; f.frequency.value = p.cutoff; f.Q.value = p.q;
      const lfo = ctx.createOscillator(); lfo.frequency.value = rateOf(p.sync, p.hz, env.bpm); lfo.start();
      const dg = ctx.createGain(); dg.gain.value = p.depth * 1200; lfo.connect(dg); dg.connect(f.detune);
      const ap = { cutoff: [f.frequency], q: [f.Q], depth: [dg.gain, v => v * 1200] };
      return { input: f, output: f, ap, dispose: () => lfo.stop(), set(id, v) {
        p[id] = v;
        if (id === 'type') f.type = v;
        else if (id === 'sync' || id === 'hz') lfo.frequency.value = rateOf(p.sync, p.hz, env.bpm);
        else { const a = ap[id]; a[0].value = a[1] ? a[1](v) : v; }
      } };
    },
  },
  tremolo: {
    name: 'Tremolo / Pan', params: [P('mode', 'Mode', 0, 0, 'tremolo', '', { options: ['tremolo', 'autopan'], rebuild: true }), P('sync', 'Rate', 0, 0, '1/8', '', { options: SYNC }), P('hz', 'Free rate', 0.1, 15, 4, 'Hz', { curve: 'log' }), P('depth', 'Depth', 0, 1, 0.6)],
    build(ctx, p, env) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = rateOf(p.sync, p.hz, env.bpm); lfo.start();
      const dg = ctx.createGain(); lfo.connect(dg);
      let node, ap;
      if (p.mode === 'autopan') { node = ctx.createStereoPanner(); node.pan.value = 0; dg.gain.value = p.depth; dg.connect(node.pan); ap = { depth: [dg.gain] }; }
      else { node = ctx.createGain(); node.gain.value = 1 - p.depth / 2; dg.gain.value = p.depth / 2; dg.connect(node.gain); ap = {}; }
      return { input: node, output: node, ap, dispose: () => lfo.stop(), set(id, v) {
        p[id] = v;
        if (id === 'sync' || id === 'hz') lfo.frequency.value = rateOf(p.sync, p.hz, env.bpm);
        else if (id === 'depth') { if (p.mode === 'autopan') dg.gain.value = v; else { node.gain.value = 1 - v / 2; dg.gain.value = v / 2; } }
      } };
    },
  },
  widener: {
    name: 'Stereo Width', params: [P('width', 'Width', 0, 2, 1.4)],
    build(ctx, p) {
      const input = ctx.createChannelSplitter(2), output = ctx.createChannelMerger(2);
      const mid = ctx.createGain(), side = ctx.createGain(), sideInv = ctx.createGain();
      const lm = ctx.createGain(), rm = ctx.createGain(), ls = ctx.createGain(), rs = ctx.createGain();
      lm.gain.value = 0.5; rm.gain.value = 0.5; ls.gain.value = 0.5; rs.gain.value = -0.5;
      input.connect(lm, 0); input.connect(rm, 1); input.connect(ls, 0); input.connect(rs, 1);
      lm.connect(mid); rm.connect(mid); ls.connect(side); rs.connect(side);
      side.gain.value = p.width; sideInv.gain.value = -1; side.connect(sideInv);
      mid.connect(output, 0, 0); mid.connect(output, 0, 1); side.connect(output, 0, 0); sideInv.connect(output, 0, 1);
      return { input, output, ap: { width: [side.gain] }, set(id, v) { side.gain.value = v; } };
    },
  },
  limiter: {
    name: 'Limiter', params: [P('drive', 'Input', 0, 18, 3, 'dB'), P('ceiling', 'Ceiling', -12, 0, -0.8, 'dB')],
    build(ctx, p) {
      const pre = ctx.createGain(), c = ctx.createDynamicsCompressor(), post = ctx.createGain();
      pre.gain.value = dbToG(p.drive); c.threshold.value = -2; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.002; c.release.value = 0.08;
      post.gain.value = dbToG(p.ceiling + 2);
      pre.connect(c); c.connect(post);
      const ap = { drive: [pre.gain, dbToG], ceiling: [post.gain, v => dbToG(v + 2)] };
      return { input: pre, output: post, ap, set(id, v) { ap[id][0].value = ap[id][1](v); } };
    },
  },
  utility: {
    name: 'Gain / Pan', params: [P('gain', 'Gain', -24, 24, 0, 'dB'), P('pan', 'Pan', -1, 1, 0, '', { bipolar: true })],
    build(ctx) {
      const g = ctx.createGain(), pn = ctx.createStereoPanner(); g.connect(pn);
      const ap = { gain: [g.gain, dbToG], pan: [pn.pan] };
      return { input: g, output: pn, ap, set(id, v) { const a = ap[id]; a[0].value = a[1] ? a[1](v) : v; } };
    },
  },
};
RW.fxDefaults = type => { const o = {}; for (const p of RW.FX_TYPES[type].params) o[p.id] = p.def; return o; };
RW.newFx = (type, params) => ({ id: RW.uid('fx_'), type, on: true, params: Object.assign(RW.fxDefaults(type), params || {}) });
RW.buildFx = (ctx, fx, env) => {
  const T = RW.FX_TYPES[fx.type];
  const p = Object.assign(RW.fxDefaults(fx.type), fx.params);
  const node = T.build(ctx, Object.assign({}, p), env);
  node.def = fx; node.type = fx.type;
  return node;
};
// structural key: rebuild when these change
RW.fxKey = (list, bpm) => JSON.stringify(list.map(f => {
  const T = RW.FX_TYPES[f.type]; if (!T) return null;
  const rb = T.params.filter(p => p.rebuild).map(p => f.params[p.id]);
  const sync = T.params.some(p => p.id === 'sync') ? bpm : 0;
  return [f.id, f.type, f.on, rb, sync];
}));
RW.FX_CHAINS = {
  'Clean vocal': [['eq', { low: -3, mid: 1.5, midF: 2800, high: 3, hpf: 90 }], ['comp', { threshold: -22, ratio: 4, makeup: 5 }], ['reverb', { size: 1.6, mix: 0.18 }]],
  'Lo-fi tape': [['filter', { type: 'lowpass', cutoff: 3800, q: 0.7 }], ['distortion', { mode: 'tape', drive: 0.35, mix: 0.8 }], ['bitcrush', { bits: 10, mix: 0.4 }], ['chorus', { rate: 0.35, depth: 0.3, mix: 0.4 }]],
  'Space echo': [['delay', { sync: '1/8d', feedback: 0.5, ping: 'on', mix: 0.3, tone: 3500 }], ['reverb', { size: 3.5, mix: 0.3 }]],
  'Big room': [['comp', { threshold: -16, ratio: 3 }], ['reverb', { size: 4.5, mix: 0.35, damp: 9000 }], ['widener', { width: 1.5 }]],
  'Radio': [['filter', { type: 'bandpass', cutoff: 1600, q: 1.2 }], ['distortion', { mode: 'hard', drive: 0.4, mix: 0.6 }]],
  'Wobble': [['filter', { type: 'lowpass', cutoff: 600, q: 6, sync: '1/8', depth: 2.5 }]],
  'Master glue': [['eq', { low: 1, high: 1.5, hpf: 25 }], ['comp', { threshold: -14, ratio: 2, attack: 0.03, release: 0.25, makeup: 2 }], ['limiter', { drive: 3, ceiling: -0.8 }]],
};
})();
