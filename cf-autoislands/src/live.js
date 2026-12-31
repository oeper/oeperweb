// The live screen: one message in your DMs whose picture is changed every 5 seconds. Pictures are passed on, never kept.
// Always a DM, whatever place the reports go to: nobody else should see your screen. The macro only starts when asked, and stops when told to here.
import { E } from './icons.js';
import { button, openButton, row, select } from './panel.js';

export const MINUTES = 30;
const NAMES = { game: 'Roblox' }, called = show => NAMES[show] || `Screen ${show}`;
const at = ms => `<t:${Math.floor(ms / 1000)}:R>`;

/** how: 'start' (no picture yet), 'live', 'none' (nothing to see), 'off' */
export function draw(live, how, now = Date.now()) {
  const { pc, name, show, screens = 0, pcs = [] } = live;
  const e = { title: `${how === 'off' ? '⚫' : '🔴'} ${name || 'AutoIslands'}: ${called(show)}`, color: how === 'off' ? 0x8a9099 : 0xe5534b,
    description: { start: 'The first picture is on its way.', live: `Taken ${at(now)}. A new one every 5 seconds, stops ${at(live.until)}.`, none: "Nothing to see: Roblox isn't open there, or it's minimised.", off: 'Not watching any more.' }[how] };
  if (how === 'live') e.image = { url: 'attachment://screen.jpg' };
  const choices = [['🎮 Roblox', 'game', 'Only the game, also when something covers it'], ...[...Array(screens).keys()].map(n => [`🖥️ Screen ${n + 1}`, String(n + 1)])];
  const all = how === 'off' ? [row(button(`p:look:${pc}`, '▶️ Watch again', 'green'), openButton(undefined, pc))] : [
    ...(screens ? [select(`p:look:${pc}`, 'What to watch', choices.map(([label, value, what]) => [label, value, what || '', value === show]))] : []),
    ...(pcs.length > 1 ? [select('p:lookpc:', 'Which PC', pcs.map((p, n) => [p.name || `PC ${n + 1}`, p.id, '', p.id === pc]))] : []),
    row(button(`p:lookoff:${pc}`, '⏹️ Stop watching', 'red'), openButton(undefined, pc))];
  return { content: '', embeds: [e], components: all, attachments: [], allowed_mentions: { parse: [] } };
}

const link = live => `https://discord.com/channels/@me/${live.channel}/${live.message}`;
const show = (D, live, how) => D('PATCH', `/channels/${live.channel}/messages/${live.message}`, draw(live, how));

/** Starts it, or changes what it shows. dm() gives the DM channel. here = the live message that was clicked, which is then used again.
 *  Returns { live } or { text } when it can't. */
export async function start(H, D, dm, user, pc, what, here) {
  const pcs = await H.pcs(user), one = pcs.find(p => p.id === pc) || pcs[0], before = await H.liveOf(one.id);
  const live = { user, pc: one.id, name: one.name, show: what, pcs: pcs.map(p => ({ id: p.id, name: p.name })), screens: before ? before.screens : 0, until: Date.now() + MINUTES * 60e3 };
  try {
    live.channel = here ? here.channel : await dm();
    live.message = here ? here.message : (await D('POST', `/channels/${live.channel}/messages`, { ...draw(live, 'start'), attachments: undefined, flags: 4096 })).id;
  } catch { return { text: "I can't send you DMs, and your screen only goes there. Allow DMs from the server in its privacy settings." }; }
  await H.setLive(one.id, live);
  const [got] = await H.ask(user, one.id, { do: 'screen', show: what });
  if (!/^Showing/.test(got.text || '')) {
    await H.setLive(one.id, before);
    if (!here) await D('DELETE', `/channels/${live.channel}/messages/${live.message}`).catch(() => { });
    return { text: got.text ?? "AutoIslands isn't running on that PC, or it has no internet." };
  }
  if (got.state) { live.screens = got.state.screens || 0; await H.setLive(one.id, live); }
  // only one PC is watched at a time, and only one message is live
  for (const p of pcs) {
    const old = p.id === one.id ? before : await H.liveOf(p.id);
    if (!old) continue;
    if (p.id !== one.id) { await H.setLive(p.id, null); await H.ask(user, p.id, { do: 'screen', show: 'off' }); }
    if (old.message !== live.message) await show(D, old, 'off').catch(() => { });
  }
  return { live, link: link(live) };
}

/** Stops it. Returns what was live, if anything. */
export async function stop(H, D, user, pc, edit = true) {
  const live = await H.liveOf(pc);
  await H.setLive(pc, null);
  await H.ask(user, pc, { do: 'screen', show: 'off' });
  if (live && edit) await show(D, live, 'off').catch(() => { });
  return live;
}

/** A picture from the macro (empty: there is nothing to see). Returns whether it should go on. */
export async function frame(H, D, key, picture) {
  const live = await H.liveFor(key);
  if (!live) return false;
  if (live.until < Date.now()) { await H.setLive(live.pc, null); await show(D, live, 'off').catch(() => { }); return false; }
  const path = `/channels/${live.channel}/messages/${live.message}`, m = draw(live, picture ? 'live' : 'none');
  if (picture) m.attachments = [{ id: 0, filename: 'screen.jpg' }];
  try { await D('PATCH', path, m, picture); }
  catch (e) {
    if (e.status >= 500 || e.status === 429 || !e.status) return true;
    await H.setLive(live.pc, null); return false;                 // the message was deleted: that stops it too
  }
  const now = await H.liveOf(live.pc);
  if (now && now.message === live.message) return true;
  await show(D, live, 'off').catch(() => { });                    // it was stopped while this picture was on its way
  return !!now;
}
