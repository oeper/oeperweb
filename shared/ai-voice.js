// The voice epic AI reads answers in (the browser's speech voices, so which ones exist depends on the device). Stored per browser:
// localStorage 'oe-ai-voice' = {name, rate, pitch}. Used by "read aloud" on /ai and in the desktop app (desktop/epicai/app/ai-voice.js is an identical copy).
const KEY = 'oe-ai-voice';
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 1));

export function getVoiceSettings() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  return { name: String(s.name || ''), rate: clamp(s.rate, 0.5, 2), pitch: clamp(s.pitch, 0.5, 2) };
}
export function saveVoiceSettings(s) { try { localStorage.setItem(KEY, JSON.stringify({ name: s.name || '', rate: clamp(s.rate, 0.5, 2), pitch: clamp(s.pitch, 0.5, 2) })); } catch {} }

/** The voices of this device (they load a moment after the page does). */
export function listVoices() {
  return new Promise(res => {
    const synth = window.speechSynthesis; if (!synth) return res([]);
    const now = synth.getVoices(); if (now.length) return res(now);
    let done = false; const fin = () => { if (!done) { done = true; res(synth.getVoices()); } };
    synth.addEventListener('voiceschanged', fin, { once: true }); setTimeout(fin, 1500);
  });
}

/** An utterance for `text` in the chosen voice, speed and pitch (the page language when no voice was chosen). */
export function utteranceFor(text, lang) {
  const u = new SpeechSynthesisUtterance(text), st = getVoiceSettings();
  const v = st.name ? speechSynthesis.getVoices().find(x => x.name === st.name) : null;
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang || navigator.language || 'en-US';
  u.rate = st.rate; u.pitch = st.pitch;
  return u;
}
export function sampleVoice() {
  const synth = window.speechSynthesis; if (!synth) return;
  synth.cancel(); synth.speak(utteranceFor("Hi, I'm epic AI. This is how I sound."));
}

/** Fills `host` with the picker: voice list (this language first), speed, pitch, "hear it". */
export async function mountVoicePicker(host) {
  if (!window.speechSynthesis) { host.textContent = 'this browser has no speech voices.'; return; }
  const st = getVoiceSettings(), voices = await listVoices();
  const lang = (navigator.language || 'en').split('-')[0];
  const sorted = [...voices].sort((a, b) => (b.lang.startsWith(lang) - a.lang.startsWith(lang)) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  host.innerHTML = `<div class="ev-f"><label>voice</label><select class="ev-voice"><option value="">default for this device</option>${sorted.map(v => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>`
    + `<div class="ev-f"><label>speed <b class="ev-rv"></b></label><input class="ev-rate" type="range" min="0.5" max="2" step="0.1"></div>`
    + `<div class="ev-f"><label>pitch <b class="ev-pv"></b></label><input class="ev-pitch" type="range" min="0.5" max="2" step="0.1"></div>`
    + `<div class="ev-f"><button type="button" class="ev-hear">hear it</button> <button type="button" class="ev-reset">reset speed and pitch</button></div>`;
  const sel = host.querySelector('.ev-voice'), rate = host.querySelector('.ev-rate'), pitch = host.querySelector('.ev-pitch');
  const paint = () => { host.querySelector('.ev-rv').textContent = Number(rate.value).toFixed(1) + 'x'; host.querySelector('.ev-pv').textContent = Number(pitch.value).toFixed(1); };
  sel.value = sorted.some(v => v.name === st.name) ? st.name : ''; rate.value = st.rate; pitch.value = st.pitch; paint();
  const save = () => { saveVoiceSettings({ name: sel.value, rate: rate.value, pitch: pitch.value }); paint(); };
  sel.addEventListener('change', () => { save(); sampleVoice(); });
  rate.addEventListener('input', save); pitch.addEventListener('input', save);
  rate.addEventListener('change', sampleVoice); pitch.addEventListener('change', sampleVoice);
  host.querySelector('.ev-hear').addEventListener('click', sampleVoice);
  host.querySelector('.ev-reset').addEventListener('click', () => { rate.value = 1; pitch.value = 1; save(); sampleVoice(); });
}
