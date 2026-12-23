// Slash commands for the epic AI composer: /summarize, /eli5, /critique ... plus the person's own (/cmd add name = prompt).
// Pure helpers (no DOM) so the web page and the desktop app can share them. Custom commands live in localStorage 'oe-ai-slash'.
const KEY = 'oe-ai-slash';

export const BUILTIN = {
  summarize: { desc: 'summarize text or this chat', prompt: 'Summarize the following in a few clear bullet points. If nothing follows, summarize our conversation so far.' },
  tldr: { desc: 'one-sentence summary', prompt: 'Give a one-sentence TL;DR of the following. If nothing follows, of our conversation so far.' },
  eli5: { desc: 'explain it simply', prompt: 'Explain the following like I am five years old: simple words, one everyday example.' },
  critique: { desc: 'tear it apart (honestly)', prompt: 'Critique the following plainly and specifically: what is weak, what is wrong, what to fix. No flattery.' },
  proofread: { desc: 'fix spelling and grammar', prompt: 'Proofread the following. Return the corrected text first, then a short list of what you changed.' },
  translate: { desc: '/translate <language> <text>', prompt: 'Translate the following into {arg1|English}. Return only the translation.', arg1: true },
  rewrite: { desc: 'rewrite it better', prompt: 'Rewrite the following to be clearer and tighter, keeping the meaning and my voice. Give one version.' },
  steps: { desc: 'break it into steps', prompt: 'Turn the following goal into a short numbered plan of concrete steps.' },
  prosandcons: { desc: 'pros and cons', prompt: 'List the honest pros and cons of the following, then say which way you lean and why.' },
  quiz: { desc: 'quiz me (interactive)', prompt: 'Make an interactive quiz activity about the following: 8 multiple-choice questions from easy to hard, one at a time, instant feedback with a short explanation, a score at the end and a button to retry the ones I got wrong. If nothing follows, quiz me on what we talked about.' },
  flashcards: { desc: 'flashcards (interactive)', prompt: 'Make an interactive flashcards activity from the following: 12 cards, tap to flip, "Got it" and "Again" buttons (Again cards come back later), shuffle, and progress shown. If nothing follows, use what we talked about.' },
  activity: { desc: 'make an interactive activity', prompt: 'Make an interactive activity I can use right here (a practice set, game, simulation, calculator or tracker: whatever fits best) for the following:' },
  quizchat: { desc: 'quiz me in the chat', prompt: 'Quiz me on the following topic in the chat: ask ONE question at a time (start easy, get harder), wait for my answer, tell me plainly whether I was right and why, then ask the next. After 5 questions give my score and what to review.' },
  teach: { desc: 'teach me step by step', prompt: 'Teach me the following step by step like a tutor: check what I know first with one question, explain in small steps with an everyday example, then give me a practice question and wait for my answer.' },
  explain: { desc: 'explain clearly', prompt: 'Explain the following clearly and accurately, as if to a smart friend who is new to it.' },
};

export function customCommands() { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
function saveCustom(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} }
const clean = n => String(n || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);

/**
 * Turns what was typed into what to do:
 *   null                                    not a slash command: send it as it is
 *   { kind: 'send', text }                  send this (the command expanded into a prompt)
 *   { kind: 'local', message }              answer on the device (the /cmd manager), nothing is sent
 */
export function slashExpand(raw) {
  const t = String(raw || '').trim();
  if (!t.startsWith('/') || t.startsWith('//')) return null;
  const m = t.match(/^\/([a-zA-Z0-9_-]+)\s*([\s\S]*)$/);
  if (!m) return null;
  const name = m[1].toLowerCase(), rest = m[2].trim();
  if (name === 'research' || name === 'deepresearch') return rest ? { kind: 'research', topic: rest } : { kind: 'local', message: 'Deep research: type /research followed by what you want researched, for example /research how do heat pumps compare with gas boilers. It plans, reads many web pages and writes a cited report (oeper+).' };
  if (name === 'compare') return rest ? { kind: 'compare', question: rest } : { kind: 'local', message: 'Compare models: type /compare followed by a question, for example /compare explain how a heat pump works. It asks each model you can use the same thing at once and shows the answers side by side (oeper+ adds more models).' };
  if (name === 'cmd' || name === 'commands') {
    const custom = customCommands();
    const am = rest.match(/^add\s+([a-zA-Z0-9_-]+)\s*(?:=|:)?\s*([\s\S]+)$/i);
    if (am) { const n = clean(am[1]); if (!n || BUILTIN[n] || n === 'cmd') return { kind: 'local', message: `"/${n || am[1]}" can't be used as a command name.` }; custom[n] = am[2].trim().slice(0, 1500); saveCustom(custom); return { kind: 'local', message: `Saved /${n}. Use {{input}} in its prompt to say where your text goes.` }; }
    const rm = rest.match(/^(?:remove|delete)\s+([a-zA-Z0-9_-]+)$/i);
    if (rm) { const n = clean(rm[1]); if (!custom[n]) return { kind: 'local', message: `No command called /${n}.` }; delete custom[n]; saveCustom(custom); return { kind: 'local', message: `Removed /${n}.` }; }
    const mine = Object.keys(custom).map(n => `/${n}: ${custom[n].slice(0, 70)}`);
    return { kind: 'local', message: 'Commands: ' + Object.keys(BUILTIN).map(n => '/' + n).join(' ') + (mine.length ? '\n\nYours:\n' + mine.join('\n') : '') + '\n\nAdd your own: /cmd add name = your prompt (use {{input}} for your text). Remove: /cmd remove name.' };
  }
  const custom = customCommands();
  if (custom[name]) {
    const p = custom[name];
    return { kind: 'send', text: p.includes('{{input}}') ? p.split('{{input}}').join(rest) : (rest ? p + '\n\n' + rest : p) };
  }
  const b = BUILTIN[name];
  if (!b) return null;
  let arg = '', body = rest;
  if (b.arg1) { const w = rest.match(/^(\S+)\s*([\s\S]*)$/); if (w) { arg = w[1]; body = w[2]; } }
  const prompt = b.prompt.replace(/\{arg1\|([^}]*)\}/, (_, d) => arg || d);
  return { kind: 'send', text: body ? prompt + '\n\n' + body : prompt };
}

/** What to offer while the person is typing "/xyz" (nothing once there is a space: they are past the name). */
export function slashSuggest(text) {
  const m = String(text || '').match(/^\/([a-zA-Z0-9_-]*)$/);
  if (!m) return [];
  const q = m[1].toLowerCase();
  const all = [{ name: 'research', desc: 'deep research with sources (oeper+)' }, { name: 'compare', desc: 'ask every model you can use, side by side' }, ...Object.entries(BUILTIN).map(([n, b]) => ({ name: n, desc: b.desc })), ...Object.keys(customCommands()).map(n => ({ name: n, desc: 'yours' })), { name: 'cmd', desc: 'list, add or remove your own' }];
  return all.filter(c => c.name.startsWith(q)).slice(0, 8);
}
