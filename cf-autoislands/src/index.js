// The AutoIslands Discord bot: slash commands come in from Discord (signed), go to the macro over its open connection,
// and the macro's reports go out as DMs or into a channel. See README.md.
import { Hub } from './hub.js';
import { Online } from './online.js';
import { api, discord } from './api.js';
import { E } from './icons.js';
import { FEEDBACK_IDS, feedback, feedbackForm } from './feedback.js';
import { FILE, FREE_NOW, MICRO_IDS, freeList, micro } from './micro.js';
import { deliver } from './card.js';
import * as live from './live.js';
import { ROLES_MADE, give, makeRoles, take } from './roles.js';
import { EMOJIS_MADE, LOOK, addEmojis, ownEmojis, GUEST, bare, build, dress, PERMISSIONS } from './server.js';
import { ADD, BOARD, NONE, form, linkButton, openButton, panel, permsForm, priceForm, unlinked } from './panel.js';
export { Hub, Online };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
const row = (...components) => ({ type: 1, components });
const hub = env => env.HUB.get(env.HUB.idFromName('main'));
// ---- slash commands ---------------------------------------------------------------
const WHERE = { contexts: [0, 1, 2], integration_types: [0, 1] };  // in servers, DMs with the bot and other DMs; added to a server or to your account
const account = { type: 3, name: 'account', description: 'Only this one, if you linked more PCs (the account name in its settings)', max_length: 30 };
const pick = (...names) => names.map(([name, value]) => ({ name, value }));
export const COMMANDS = [
  { name: 'link', description: 'Link AutoIslands on your PC to your Discord account', ...WHERE, options: [{ type: 3, name: 'code', description: 'The code AutoIslands shows after you press Link Discord', required: true, min_length: 8, max_length: 12 }] },
  { name: 'start', description: 'Start AutoIslands on your PC', ...WHERE, options: [{ type: 3, name: 'what', description: 'What it should do', required: true, choices: pick(['Trees', 'trees'], ['Ores', 'ores'], ['Slimes, safe spot', 'safe'], ['Slimes, greedy spot', 'greedy'], ['Slimes around you', 'slimes'], ['Empty the chests', 'collect'], ['My sequence (the chosen preset)', 'sequence']) }, account] },
  { name: 'stop', description: 'Stop AutoIslands on your PC', ...WHERE, options: [account] },
  { name: 'controls', description: 'Buttons to start, stop and set up AutoIslands', ...WHERE },
  { name: 'baker', description: 'What the baker pays, and from which price it tells you or sells', ...WHERE, options: [account] },
  { name: 'perms', description: 'Who gets build perms on your island as soon as they join', ...WHERE, options: [{ type: 3, name: 'add', description: 'Roblox username of somebody you trust', min_length: 3, max_length: 21 }, { type: 3, name: 'remove', description: 'Roblox username to take off the list', min_length: 3, max_length: 21 }, account] },
  { name: 'status', description: 'What AutoIslands is doing right now', ...WHERE, options: [account] },
  { name: 'screen', description: 'Watch your PC live: a new picture every 5 seconds, in your DMs', ...WHERE, options: [{ type: 3, name: 'show', description: 'What to watch (only Roblox, unless your PC allows more)', choices: pick(['Roblox', 'game'], ['Screen 1', '1'], ['Screen 2', '2'], ['Screen 3', '3'], ['Stop watching', 'off']) }, account] },
  { name: 'rejoin', description: 'Join your private server again (its link has to be in the settings)', ...WHERE, options: [account] },
  { name: 'updates', description: 'Where the reports go', ...WHERE, options: [{ type: 3, name: 'where', description: 'Your DMs, this channel, or nowhere', required: true, choices: pick(['My DMs', 'dm'], ['This channel', 'here'], ['Nowhere', 'off']) }, { type: 4, name: 'every', description: 'Minutes between them', min_value: 5, max_value: 60 }, account] },
  { name: 'unlink', description: 'Forget your PC', ...WHERE, options: [account] },
  { name: 'feedback', description: 'Suggest an idea, get help or say what you think', ...WHERE },
  { name: 'micro', description: 'Download your AutoIslands Micro', ...WHERE, options: [{ type: 6, name: 'to', description: 'Give it to this person (only for the maker)' }, { type: 3, name: 'roblox', max_length: 200, description: 'Let this Roblox account in without the game pass (only for the maker)' }, { type: 5, name: 'back', description: 'Take it back instead (only for the maker)' }, { type: 5, name: 'list', description: 'Show who gets in without the game pass (only for the maker)' }] },
  { name: 'setup', description: 'Put the AutoIslands buttons in this channel, for everyone here', contexts: [0], integration_types: [0], default_member_permissions: '32' },
];

const bytes = text => Uint8Array.from(text.match(/../g) || [], h => parseInt(h, 16));
export async function signed(env, request, body) {
  const sig = request.headers.get('X-Signature-Ed25519') || '', at = request.headers.get('X-Signature-Timestamp') || '';
  if (!/^[0-9a-f]{128}$/i.test(sig) || Math.abs(Date.now() / 1000 - Number(at)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', bytes(env.PUBLIC_KEY), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify('Ed25519', key, bytes(sig), new TextEncoder().encode(at + body));
}

const lines = got => got.map(p => (got.length > 1 ? `**${p.name || 'Unnamed PC'}:** ` : '') + (p.text || "AutoIslands isn't running on that PC, or it has no internet.")).join('\n');

async function owner(env) { const app = await discord(env)('GET', '/applications/@me'); return app.team ? app.team.owner_user_id : app.owner && app.owner.id; }

async function setup(env, guild) {
  const r = await build(discord(env), guild, env.APP_ID);
  await hub(env).put('server', guild); await hub(env).put('invite', r.invite);
  if (r.made.length) await hub(env).put('board', '1');
  return r;
}

const online = env => env.LIVE.get(env.LIVE.idFromName('main'));

/** The Linked role in the owner's server comes and goes with the link. Not being in that server is fine. */
async function badge(env, user) {
  const H = hub(env), home = await H.get('server'), role = JSON.parse(await H.get('roles') || '{}').linked;
  if (home && role) await ((await H.pcs(user)).length ? give : take)(discord(env), home, user, role).catch(() => { });
}

/** Makes the roles once, and asks Discord to be told about people who join. */
async function roles(env, home) {
  const H = hub(env), D = discord(env);
  if (await H.get('roles made') === ROLES_MADE || !await H.allow('roles', 3, 900e3)) return;
  const app = await D('GET', '/applications/@me');
  if (!(app.flags & (1 << 14 | 1 << 15))) await D('PATCH', '/applications/@me', { flags: (app.flags & (1 << 13 | 1 << 19)) | 1 << 15 });
  await H.put('roles', JSON.stringify(await makeRoles(D, home))); await H.put('roles made', ROLES_MADE);
  for (const user of (await H.users()).slice(0, 25)) await badge(env, user);
  await online(env).again();
}

const person = it => (it.member && it.member.user) || it.user;

/** The panel for one of this person's PCs, with fresh news from it. */
async function show(env, it, pc, more = {}) {
  const user = person(it).id, pcs = await hub(env).pcs(user);
  if (!pcs.length) return unlinked();
  const one = pcs.find(p => p.id === pc) || pcs[0], [got] = await hub(env).ask(user, one.id, { do: 'status' });
  return panel({ pcs, pc: one, got, inServer: !!it.guild_id, ...more });
}

async function link(env, it, code) {
  const user = person(it), r = await hub(env).link(user.id, user.global_name || user.username, code);
  if (r.error) return { content: r.error, components: [row(linkButton())] };
  await badge(env, user.id);
  const controls = [row(openButton(undefined, r.pc))];
  try {
    await say(env, user.id, 'dm', null, { embeds: [{ title: `${E.yes} AutoIslands is linked`, description: 'Reports show up here. The button opens your controls, any time.', color: 0x3fb950 }], components: controls });
    return { content: `${E.yes} Linked! Reports will show up in your DMs.`, components: controls };
  } catch { return { content: "Linked, but I can't send you DMs. Allow DMs from this server in its privacy settings, or let reports go to a channel in the settings.", components: controls }; }
}

const MANAGES = (1n << 3n) | (1n << 4n) | (1n << 5n), WRITES = (1n << 10n) | (1n << 11n) | (1n << 14n);
/** Why this person can't let the bot write in this channel, or '' when they can. */
function notHere(it) {
  // added to their account only: then it can answer them in a server, but it isn't in there
  if (it.authorizing_integration_owners && !it.authorizing_integration_owners[0]) return `I'm not in this server yet. Someone who manages it can [add me](${ADD}), then try again.`;
  if (!(BigInt(it.member.permissions || 0) & MANAGES)) return 'Only someone who can manage channels here can do that. Your own server or your DMs always work.';
  const mine = BigInt(it.app_permissions || 0);
  return !(mine & 8n) && (mine & WRITES) !== WRITES ? "I can't write in this channel. Let me see it, send messages and embed links, then try again." : '';
}

/** /setup in anyone's server: the buttons, for everybody there. Each person only ever reaches their own PC. */
async function board(env, it) {
  const why = notHere(it); if (why) return { content: why };
  if (!await hub(env).allow('board:' + it.guild_id, 5, 3600e3)) return { content: 'That was often. Try again in an hour.' };
  await discord(env)('POST', `/channels/${it.channel_id}/messages`, BOARD);
  return { content: `${E.yes} Done. Everyone here can use the buttons, and each person only controls their own PC.` };
}

/** Changes where reports go. Returns what to say about it. */
async function place(env, it, pc, where) {
  const user = person(it).id, H = hub(env);
  let to = where;
  if (to === 'here' && !it.guild_id) to = 'dm';
  if (to === 'here') {
    const why = notHere(it); if (why) return why;
    to = it.channel_id;
  }
  if (!await H.setPlace(user, pc, to)) return NONE;
  const said = await H.ask(user, pc, { do: 'set', reports: to !== 'off' });
  return (to === 'off' ? 'No more reports.' : to === 'dm' ? 'Reports go to your DMs.' : 'Reports go to this channel.')
    + (to !== 'off' && said.some(p => /^This version/.test(p.text || '')) ? ' Also tick **Send updates** in AutoIslands, or update it.' : '');
}

async function about(env, it) {
  const H = hub(env);
  let boss = await H.get('boss'); if (!boss) { boss = await owner(env); if (boss) await H.put('boss', boss); }
  return { D: discord(env), H, it, boss, home: await H.get('server'), invite: await H.get('invite'), files: env.FILES };
}
/** Ideas, tickets and feedback. */
const talk = async (env, it, what, extra) => feedback(await about(env, it), what, extra);

/** A slash command. */
export async function run(env, it) {
  const user = person(it), name = it.data.name, H = hub(env);
  const opt = Object.fromEntries((it.data.options || []).map(o => [o.name, o.value]));
  if (name === 'feedback') return talk(env, it, 'menu');
  if (name === 'micro') return micro(await about(env, it), 'command', '', opt.to, opt.back, opt);
  if (name === 'link') return link(env, it, opt.code);
  if (name === 'setup') {
    const home = await H.get('server');
    if (home && home !== it.guild_id || user.id !== await owner(env)) return board(env, it);
    const r = await setup(env, it.guild_id);
    return { content: (r.made.length ? `Made ${r.made.length} channels.` : 'Every channel was already there.') + `\nInvite that never runs out: ${r.invite}\nServer ID: ${it.guild_id}` };
  }
  const which = await H.pcs(user.id, opt.account);
  if (!which.length) return opt.account && (await H.pcs(user.id)).length ? { content: 'You have no PC with that account name.', components: [row(openButton())] } : unlinked();
  if (name === 'unlink') {
    for (const p of which) await H.unlink(user.id, p.id);
    await badge(env, user.id);
    return { content: which.length > 1 ? `Unlinked ${which.length} PCs.` : 'Unlinked.' };
  }
  if (name === 'baker') { const m = await show(env, it, which[0].id, { view: 'baker' }); return m.embeds[0].title.startsWith('🍞') ? m : { ...m, content: 'Open AutoIslands 1.0.5 or newer on your PC for this.' }; }
  if (name === 'perms') {
    const notes = [];
    if (opt.add) notes.push(lines(await H.ask(user.id, which[0].id, { do: 'perms', name: opt.add })));
    if (opt.remove) notes.push(lines(await H.ask(user.id, which[0].id, { do: 'perms', name: opt.remove.replace(/^@/, '').trim(), remove: true })));
    const m = await show(env, it, which[0].id, { view: 'perms', note: notes.join('\n') });
    return m.embeds[0].title.startsWith('🔨') ? m : { ...m, content: 'Open AutoIslands 1.0.21 or newer on your PC for this.' };
  }
  if (name === 'controls' || name === 'status' && which.length === 1) return show(env, it, which[0].id);
  if (name === 'screen') return { content: await look(env, user.id, which[0].id, opt.show || 'game') };
  let said;
  if (name === 'updates') {
    said = await place(env, it, opt.account, opt.where);
    if (opt.every) { await H.ask(user.id, opt.account, { do: 'every', minutes: opt.every }); if (/^Reports/.test(said)) said += ` One every ${opt.every} minutes.`; }
  } else said = lines(await H.ask(user.id, opt.account, { do: name, what: opt.what }));
  return which.length === 1 ? show(env, it, which[0].id, { note: said }) : { content: said, components: [row(openButton())] };
}

/** Starts or stops the live screen. Returns what to say about it. */
async function look(env, user, pc, show) {
  const H = hub(env), D = discord(env);
  if (show === 'off') return await live.stop(H, D, user, pc) ? 'Stopped watching.' : 'Nothing was live.';
  const got = await live.start(H, D, async () => channel(env, user, 'dm', await H.get('dm:' + user)), user, pc, show);
  return got.text || `🔴 Live in your DMs: ${got.link}\nIt stops by itself after ${live.MINUTES} minutes.`;
}

/** Buttons under the live screen itself: it stays that message. */
async function lookAgain(env, it, what, pc, chosen) {
  const user = person(it).id, H = hub(env), D = discord(env), now = await H.liveOf(pc);
  const shown = now || { pc, name: ((await H.pcs(user)).find(p => p.id === pc) || {}).name, show: 'game' };
  if (what === 'lookoff') { await live.stop(H, D, user, pc, false); return live.draw(shown, 'off'); }
  const here = { channel: it.channel_id, message: it.message.id };
  const got = await live.start(H, D, null, user, pc, what === 'look' && chosen || 'game', here);
  if (got.live) return live.draw(got.live, 'start');
  return { ...live.draw(shown, now ? 'start' : 'off'), content: got.text };
}

/** The answer to "Sell it?". The question goes away once the PC heard it; until then the buttons stay. */
async function sell(env, it) {
  const [, what, pc, price, item] = it.data.custom_id.split(':'), user = person(it).id, H = hub(env);
  const old = { embeds: it.message.embeds || [], components: it.message.components || [] };
  if (!(await H.pcs(user)).some(p => p.id === pc)) return { ...old, content: it.message.content || '' };       // someone else's
  const [got] = await H.ask(user, pc, { do: 'sell', item, price: Number(price), yes: what === 'sellyes' });
  if (got.text === null) return { ...old, content: "AutoIslands isn't running on that PC, or it has no internet. Press again once it is." };
  return { content: '', embeds: [{ ...(old.embeds[0] || {}), footer: undefined, description: got.text, color: what === 'sellyes' && /^OK/.test(got.text) ? 0x3fb950 : 0x8a9099 }], components: [row(openButton(undefined, pc))] };
}

/** The price form was sent. */
async function priced(env, it) {
  const [, , pc, known] = it.data.custom_id.split(':'), user = person(it).id, H = hub(env);
  const typed = Object.fromEntries(it.data.components.map(c => [c.components[0].custom_id, c.components[0].value]));
  if (!(await H.pcs(user)).some(p => p.id === pc)) return unlinked();
  const item = (known || typed.item || '').replace(/:/g, ' ').trim(), text = (typed.price || '').replace(/[\s,.]/g, '');
  const note = /^\d{1,9}$/.test(text) ? lines(await H.ask(user, pc, { do: 'baker', item, price: Number(text) })) : 'Write the price as a number, like 120.';
  return show(env, it, pc, { view: 'baker', item, note });
}

/** The name form was sent. */
async function named(env, it) {
  const pc = it.data.custom_id.split(':')[2], user = person(it).id, H = hub(env);
  if (!(await H.pcs(user)).some(p => p.id === pc)) return unlinked();
  return show(env, it, pc, { view: 'perms', note: lines(await H.ask(user, pc, { do: 'perms', name: String(it.data.components[0].components[0].value || '') })) });
}

/** A button or a dropdown. */
export async function press(env, it) {
  const [, what, pc] = it.data.custom_id.split(':'), user = person(it).id, H = hub(env), chosen = it.data.values || [];
  if (FEEDBACK_IDS.includes(what)) return talk(env, it, what, pc);
  if (MICRO_IDS.includes(what)) return micro(await about(env, it), what, pc);
  if (what === 'sellyes' || what === 'sellno') return sell(env, it);
  if (what === 'pc') return show(env, it, chosen[0]);
  const mine = await H.pcs(user);
  if (!mine.length) return unlinked();
  if (pc && !mine.some(p => p.id === pc)) return show(env, it, null, { note: what === 'open' ? '' : "That button belongs to someone else's PC, so nothing happened. This is yours." });
  const ask = order => H.ask(user, pc, order).then(lines);
  if (what === 'look' && it.data.custom_id[0] === 'r') return { content: await look(env, user, pc, 'game') };
  if (what === 'look' || what === 'lookoff') return lookAgain(env, it, what, pc, chosen[0]);
  if (what === 'lookpc') return mine.some(p => p.id === chosen[0]) ? lookAgain(env, it, what, chosen[0]) : unlinked();
  if (what === 'baker') return show(env, it, pc, { view: 'baker' });
  if (what === 'bitem') return show(env, it, pc, { view: 'baker', item: chosen[0] });
  const rest = it.data.custom_id.split(':').slice(3);
  if (what === 'bsell') return show(env, it, pc, { view: 'baker', item: rest[0], note: await ask({ do: 'baker', item: rest[0], sell: chosen[0] === 'off' ? '' : chosen[0] }) });
  if (what === 'btell') return show(env, it, pc, { view: 'baker', item: rest[1], note: await ask({ do: 'baker', item: rest[1], notify: rest[0] === '1' }) });
  if (what === 'bgone') return show(env, it, pc, { view: 'baker', note: await ask({ do: 'baker', item: rest[0], remove: true }) });
  if (what === 'perms') return show(env, it, pc, { view: 'perms' });
  if (what === 'permson' || what === 'permsall') return show(env, it, pc, { view: 'perms', note: await ask({ do: 'perms', [what === 'permson' ? 'on' : 'all']: rest[0] === '1' }) });
  if (what === 'permsgone') return show(env, it, pc, { view: 'perms', note: await ask({ do: 'perms', name: chosen[0], remove: true }) });
  if (what === 'settings' || what === 'unlink') return show(env, it, pc, { view: what });
  if (what === 'unlinkyes') { await H.unlink(user, pc); await badge(env, user); return { content: 'Unlinked.', components: [row(linkButton())] }; }
  if (what === 'start') return show(env, it, pc, { note: await ask({ do: 'start', what: chosen[0] }) });
  if (what === 'stop' || what === 'rejoin') return show(env, it, pc, { note: await ask({ do: what }) });
  if (what === 'place') return show(env, it, pc, { view: 'settings', note: await place(env, it, pc, chosen[0]) });
  if (what === 'every') return show(env, it, pc, { view: 'settings', note: await ask({ do: 'every', minutes: Number(chosen[0]) }) });
  if (what === 'pings') return show(env, it, pc, { view: 'settings', note: await ask({ do: 'set', pings: chosen, crystal: chosen.includes('crystal'), problem: chosen.includes('problem') }) });
  return show(env, it, pc);
}

async function answer(env, it, work) {
  let m;
  try { m = await work(); } catch (e) { console.error(it.data.name || it.data.custom_id, e.message, e.code || ''); m = { content: e.code === 50013 ? "I'm missing a permission for that. Let me see this channel, send messages and embed links in it." : `${E.no} That didn't work. Try again in a moment.`, components: [row(openButton())] }; }
  const { file, ...rest } = m, said = JSON.stringify({ embeds: [], components: [], ...rest, content: (m.content || '').slice(0, 1900), allowed_mentions: { parse: [] } });
  let body = said;
  if (file) { body = new FormData(); body.append('payload_json', said); body.append('files[0]', new Blob([file.data], { type: 'application/octet-stream' }), file.name); }
  const r = await fetch(`${api(env)}/webhooks/${env.APP_ID}/${it.token}/messages/@original`, { method: 'PATCH', headers: file ? {} : { 'Content-Type': 'application/json' }, body });
  if (!r.ok) console.error('answer refused', r.status, (await r.text()).slice(0, 300));
}

// ---- reports ----------------------------------------------------------------------
/** The channel for a place: 'dm' or a channel's id. */
async function channel(env, user, place, dm) {
  if (place !== 'dm') return place;
  if (!dm) { dm = (await discord(env)('POST', '/users/@me/channels', { recipient_id: user })).id; await hub(env).put('dm:' + user, dm); }
  return dm;
}
const say = async (env, user, place, dm, message) => discord(env)('POST', `/channels/${await channel(env, user, place, dm)}/messages`, message);

async function report(env, key, request) {
  if (Number(request.headers.get('content-length')) > 1.5e6) return json({ error: 'too big' }, 413);
  const to = await hub(env).route(key);
  if (to.error) return json({ error: to.error }, to.status);
  if (to.place === 'off') return json({ ok: true });
  let got; try { got = await request.json(); } catch { return json({ error: 'unreadable' }, 400); }
  let picture = null;
  if (typeof got.picture === 'string' && got.picture.length < 1.2e6) try {
    picture = Uint8Array.from(atob(got.picture), c => c.charCodeAt(0));
    if (picture[0] !== 0x89 || picture[1] !== 0x50) picture = null;
  } catch { picture = null; }
  const H = hub(env), at = 'card:' + to.pc;
  const send = async () => {
    const old = JSON.parse(await H.get(at) || 'null'), card = await deliver(discord(env), { ...to, channel: await channel(env, to.user, to.place, to.dm) }, got, picture, old);
    if (card) await H.put(at, JSON.stringify(card));
    return json({ ok: true });
  };
  try {
    try { return await send(); } catch (e) {
      if (to.place === 'dm' || e.status !== 403 && e.status !== 404) throw e;
      // the channel is gone, or the bot was taken out of that server: on in the DMs
      const was = to.place; to.place = 'dm';
      const sent = await send();
      await H.setPlace(to.user, to.pc, 'dm');
      await say(env, to.user, 'dm', to.dm, { content: `I can't write in <#${was}> any more, so your reports come here now.`, flags: 4096 }).catch(() => { });
      return sent;
    }
  } catch (e) { return json({ error: e.code === 50007 ? "The bot can't send you DMs" : e.status === 403 || e.status === 404 ? "The bot can't write in that channel" : 'Discord is not answering' }, 502); }
}

/** Tells Discord which commands there are and where to send them. Does nothing when that is already so. */
async function ready(env, origin) {
  if (!env.DISCORD_BOT_TOKEN) return { ready: false, why: 'The bot token is not set yet' };
  const H = hub(env), D = discord(env), want = JSON.stringify([COMMANDS, origin, GUEST]);
  if (await H.get('commands') !== want) {
    if (!await H.allow('ready', 6, 600e3)) return { ready: false, why: 'Tried too often, wait 10 minutes' };
    try {
      const app = await D('GET', '/applications/@me');
      if (app.id !== env.APP_ID) return { ready: false, why: 'That token belongs to another app' };
      await D('PUT', `/applications/${env.APP_ID}/commands`, COMMANDS);
      await D('PATCH', '/applications/@me', { interactions_endpoint_url: origin + '/discord', description: 'Controls AutoIslands, the macro for Islands Reborn, on your PC and tells you how it is doing. oeper.dev/autoislands',
        integration_types_config: { 0: { oauth2_install_params: { scopes: ['bot', 'applications.commands'], permissions: GUEST } }, 1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } } } });
    } catch (e) { return { ready: false, why: e.status === 401 ? 'Discord says the token is wrong' : e.message + (e.code ? ` (${e.code})` : '') }; }
    await H.put('commands', want);
  }
  // what Discord has right now, not what was sent once
  let seen;
  try {
    const [commands, guilds] = [await D('GET', `/applications/${env.APP_ID}/commands`), await D('GET', '/users/@me/guilds')];
    seen = { commands: commands.map(c => c.name), servers: guilds.length };
    if (!await H.get('server') && guilds.length) {
      // the owner's own server gets its channels without having to send /setup
      const boss = await owner(env);
      for (const g of guilds.slice(0, 20)) {
        const guild = await D('GET', `/guilds/${g.id}`);
        if (guild.owner_id !== boss) continue;
        if (!await H.allow('build', 3, 600e3)) break;
        await setup(env, g.id); break;
      }
    }
  } catch (e) { return { ready: false, why: e.status === 401 ? 'Discord says the token is wrong' : `${e.message}${e.code ? ` (${e.code})` : ''}`, ...seen }; }
  // new pictures get an id here; src/icons.js needs it
  if (await H.get('own emojis made') !== EMOJIS_MADE && await H.allow('own emojis', 3, 900e3)) try {
    await H.put('own emojis', JSON.stringify(await ownEmojis(D, env.APP_ID))); await H.put('own emojis made', EMOJIS_MADE);
  } catch (e) { seen.ownEmojisFailed = `${e.message}${e.code ? ` (${e.code})` : ''}`; }
  seen.ownEmojis = JSON.parse(await H.get('own emojis') || '{}');
  const home = await H.get('server');
  if (home) {
    seen.commandsAllowedThere = await D('GET', `/applications/${env.APP_ID}/guilds/${home}/commands`).then(() => true, e => e.code || e.status);
    if (await H.get('look') !== LOOK && await H.allow('look', 2, 900e3)) {
      await setup(env, home);                    // channels that are new since then
      const failed = await dress(D, home, env.APP_ID).catch(e => [e.message]);
      await H.put('look', LOOK); await H.put('look failed', failed.join(', '));
    }
    seen.rolesFailed = await roles(env, home).then(() => undefined, e => `${e.message}${e.code ? ` (${e.code})` : ''}`);
    if (await H.get('emojis made') !== EMOJIS_MADE && await H.allow('emojis', 3, 900e3))
      seen.emojisFailed = await addEmojis(D, home).then(async () => { await H.put('emojis made', EMOJIS_MADE); }, e => `${e.message}${e.code ? ` (${e.code})` : ''}`);
    seen.emojis = await D('GET', `/guilds/${home}/emojis`).then(l => l.map(e => e.name), () => undefined);
    // how many people have each role
    const counts = await D('GET', `/guilds/${home}/roles/member-counts`).catch(() => ({}));
    seen.roles = Object.fromEntries(Object.entries(JSON.parse(await H.get('roles') || '{}')).map(([key, id]) => [key, counts[id] ?? null]));
    const own = JSON.parse(await H.get('roles') || '{}').bot;
    if (own && await H.get('own role') !== own) seen.ownRoleFailed = await give(D, home, env.APP_ID, own).then(async () => { await H.put('own role', own); }, e => `${e.message}${e.code ? ` (${e.code})` : ''}`);
    // the counts leave bots out, so look at this one itself
    seen.botRoles = await Promise.all([D('GET', `/guilds/${home}/members/${env.APP_ID}`), D('GET', `/guilds/${home}/roles`)]).then(([me, all]) => all.filter(r => me.roles.includes(r.id)).map(r => r.name), e => e.code || e.status);
    const can = await D('GET', '/users/@me/guilds').then(l => BigInt(l.find(g => g.id === home).permissions)).catch(() => null);
    seen.missesPermissions = can === null || can & 8n ? undefined : [...Array(50).keys()].filter(n => (BigInt(PERMISSIONS) & ~can) >> BigInt(n) & 1n).join() || undefined;    // the numbers of the bits
    seen.lookFailed = await H.get('look failed') || undefined;
    const list = await D('GET', `/guilds/${home}/channels`).catch(() => []), there = list.find(c => c.type === 0 && bare(c.name) === 'commands');
    seen.channels = list.filter(c => c.type === 0).map(c => c.name);
    if (there && !await H.get('board') && await H.allow('board', 2, 600e3)) { await D('POST', `/channels/${there.id}/messages`, BOARD); await H.put('board', '1'); }
    seen.board = !!await H.get('board');
  }
  Object.assign(seen, await online(env).wake().catch(e => ({ bot: e.message })));
  return { ready: true, ...seen, server: await H.get('server'), invite: await H.get('invite'), add: ADD, addAtHome: `https://discord.com/oauth2/authorize?client_id=${env.APP_ID}&scope=bot+applications.commands&permissions=${PERMISSIONS}` };
}

export default {
  scheduled: (_, env) => online(env).wake(),         // in case its own alarm ever stops
  async fetch(request, env, ctx) {
    const url = new URL(request.url), at = request.method + ' ' + url.pathname;
    const key = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (at === 'POST /discord') {
      const body = await request.text();
      if (!await signed(env, request, body).catch(() => false)) return new Response('Bad signature', { status: 401 });
      const it = JSON.parse(body);
      if (it.type === 1) return json({ type: 1 });
      const how = String((it.data && it.data.custom_id) || '').split(':');
      if (it.type === 3) {
        if (how[0] === 'm' && how[1] === 'perms') return json(permsForm(how[2]));
        if (how[0] === 'm' && how[1] === 'price') return json(priceForm(how[2], how[3]));
        if (how[0] === 'm') return json(feedbackForm(how[1], how[2]) || form());
        ctx.waitUntil(answer(env, it, () => press(env, it)));
        return json(how[0] === 'p' ? { type: 6 } : { type: 5, data: { flags: 64 } });   // change that panel, or open a new one
      }
      if (it.type === 5 && how[1] === 'perms') {
        ctx.waitUntil(answer(env, it, () => named(env, it)));
        return json({ type: 6 });
      }
      if (it.type === 5 && how[1] === 'price') {
        ctx.waitUntil(answer(env, it, () => priced(env, it)));
        return json({ type: 6 });                                    // changes the panel the form came from
      }
      if (it.type === 5) {
        ctx.waitUntil(answer(env, it, () => how[1] === 'code' ? link(env, it, it.data.components[0].components[0].value) : talk(env, it, how[1], how[2])));
        return json({ type: 5, data: { flags: 64 } });
      }
      if (it.type !== 2) return json({ error: 'unknown' }, 400);
      ctx.waitUntil(answer(env, it, () => run(env, it)));
      return json({ type: 5, data: { flags: 64 } });               // "thinking", and only that person sees the answer
    }
    if (at === 'GET /socket') return request.headers.get('Upgrade') === 'websocket' ? hub(env).fetch(request) : new Response('WebSocket only', { status: 426 });
    if (at === 'POST /pair') { const r = await hub(env).pair(key, request.headers.get('cf-connecting-ip') || 'x'); return json(r, r.error ? 429 : 200); }
    if (at === 'POST /join') { const r = await hub(env).join(key, (await request.json().catch(() => ({}))).name); return json(r, r.error ? r.status : 200); }
    if (at === 'POST /report') return report(env, key, request);
    if (at === 'POST /screen') {
      if (Number(request.headers.get('content-length')) > 1.5e6) return json({ error: 'too big' }, 413);
      const got = new Uint8Array(await request.arrayBuffer()), jpeg = got[0] === 0xff && got[1] === 0xd8;
      if (got.length > 1.5e6) return json({ error: 'too big' }, 413);
      if (got.length && !jpeg) return json({ error: 'not a picture' }, 400);
      return json({ on: await live.frame(hub(env), discord(env), key, got.length ? got : undefined) });
    }
    if (at === 'POST /unlink') return json({ ok: await hub(env).unlinkPc(key) });
    if (at === 'GET /ready') return json(await ready(env, url.origin));
    const free = url.pathname.match(/^\/micro\/free\/(\d{1,15})$/);        // Micro asks this before it opens
    if (free && request.method === 'GET') return new Response(String(FREE_NOW || !!(await freeList(hub(env)))[free[1]]), { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
    if (at === 'GET /micro/download' && FREE_NOW) {                        // the download on the page, only while it's free
      const file = await env.FILES.get(FILE); if (!file) return new Response('Not ready yet', { status: 404 });
      return new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size), 'Content-Disposition': `attachment; filename="${FILE}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    return new Response('AutoIslands bot. See https://oeper.dev/autoislands', { status: url.pathname === '/' ? 200 : 404 });
  },
};
