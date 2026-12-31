// AutoIslands Micro, the edition people buy: a button opens a private chat with the owner, the owner's button there hands it over.
// Whoever has it gets the newest file from the bot, any time. The file is in a private bucket, never in this public repository.
import { E, icon } from './icons.js';
import { bare } from './server.js';
import { give, take } from './roles.js';

const row = (...components) => ({ type: 1, components }), button = (custom_id, label, style = 2) => ({ type: 2, custom_id, ...icon(label), style });
const quiet = { parse: [] }, DAY = 24 * 3600e3;
export const FILE = 'AutoIslands Micro.exe', NEEDS = '**Windows 10 or 11 Pro, Education or Enterprise** (not Home) and a password on your Windows account';
const START = '**How to start**\n1. Open the file. It checks if you have the game pass: a Roblox account that played on this PC needs it, and that account\'s inventory must be visible to everyone the first time.\n2. Press **Turn on**. Windows asks for permission once.\n3. Press **Start** and sign in with your Windows password. Micro never sees it.\n4. Roblox and AutoIslands open in there by themselves. If AutoIslands doesn\'t, open it there once. Minimize it if you like, but don\'t close it.';

export const PASS = 'https://www.roblox.com/game-pass/2135952665/AutoIslands-Micro', PRICE = '229 Robux';
const passButton = { type: 2, style: 5, label: `Game pass, ${PRICE}`, url: PASS, emoji: { name: '🎮' } };

/** true: everyone may download and use Micro, no game pass. false: back to the game pass (then also bump LOOK in server.js and change the page). */
export const FREE_NOW = true;

const PAID_BOARD = { embeds: [{ title: '🖥️ AutoIslands Micro', color: 0x4da3ff, thumbnail: { url: 'https://oeper.dev/autoislands-media/micro-logo.png?v=2' },
  description: `AutoIslands farms in a second desktop, in a window. It has a mouse of its own, so you keep yours.\n\n**You need**\n${NEEDS}. To play Roblox yourself meanwhile, you also need a second Roblox account.\n\n**How to get it**\nIt costs **${PRICE}**, once, as a Roblox game pass.\n1. Check your Windows edition: Settings, System, About.\n2. Buy the game pass on Roblox.\n3. Press **Buy Micro**. That opens a private chat with the maker, who gives you the file.\n\nMicro only starts if a Roblox account that played on your PC has the game pass.\n\nAutoIslands itself is free and works without Micro.` }],
  components: [row(passButton, button('r:buymicro:', '🛒 Buy Micro', 3), button('r:getmicro:', '📥 Download mine'))] };
const FREE_BOARD = { embeds: [{ title: '🖥️ AutoIslands Micro', color: 0x4da3ff, thumbnail: { url: 'https://oeper.dev/autoislands-media/micro-logo.png?v=2' },
  description: `AutoIslands farms in a second desktop, in a window. It has a mouse of its own, so you keep yours.\n\n**You need**\n${NEEDS}. To play Roblox yourself meanwhile, you also need a second Roblox account.\n\n**How to get it**\nIt's free for now. Press **Download Micro** and the bot sends you the file, or get it at https://oeper.dev/autoislands. Please check your Windows edition first: Settings, System, About.` }],
  components: [row(button('r:getmicro:', '📥 Download Micro', 3))] };
export const MICRO = FREE_NOW ? FREE_BOARD : PAID_BOARD;

export const MICRO_IDS = ['buymicro', 'getmicro', 'givemicro'];
const owns = async (H, user) => !!await H.get('micro:' + user);

/** Gives Micro to someone, or takes it back. Only called for the owner. */
async function hand({ D, H, home, roles }, user, yes = true) {
  await H.put('micro:' + user, yes ? new Date().toISOString().slice(0, 10) : '');
  if (roles.micro) await (yes ? give : take)(D, home, user, roles.micro).catch(e => console.error('micro role', e.message, e.code || ''));
}

/** { Roblox user number: name } of who may use Micro without the game pass. */
export const freeList = async H => JSON.parse(await H.get('microfree') || '{}');

/** Finds a Roblox account by its name, number or profile link. null: no such account. */
async function player(said) {
  said = String(said).trim().replace(/^@/, '');
  const id = (said.match(/users\/(\d{1,15})/) || said.match(/^(\d{1,15})$/) || [])[1], ask = (path, how) => fetch('https://users.roblox.com/v1/' + path, { ...how, signal: AbortSignal.timeout(8000) });
  if (id) { const r = await ask('users/' + id); if (r.status === 404) return null; if (!r.ok) return { id, name: id }; return { id, name: (await r.json()).name }; }
  const r = await ask('usernames/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: [said], excludeBannedUsers: false }) });
  if (!r.ok) throw new Error('Roblox says ' + r.status);
  const one = (await r.json()).data[0]; return one ? { id: String(one.id), name: one.name } : null;
}

/** /micro roblox: and list: */
async function letIn(H, said, back) {
  const free = await freeList(H), names = () => Object.entries(free).map(([id, name]) => `[${name}](https://www.roblox.com/users/${id}/profile)`).join(', ') || 'nobody yet';
  if (!said) return { content: `**In without the game pass:** ${names()}` };
  const known = Object.keys(free).find(id => id === said.trim() || free[id].toLowerCase() === said.trim().replace(/^@/, '').toLowerCase());
  let who = back && known ? { id: known, name: free[known] } : null;
  if (!who) try { who = await player(said); } catch (e) { console.error('roblox name', e.message); return { content: "Roblox didn't answer. Use the link to their Roblox profile instead of the name." }; }
  if (!who) return { content: `I can't find a Roblox account called **${said.slice(0, 40)}**. Use the username, not the display name.` };
  if (back) { if (!free[who.id]) return { content: `**${who.name}** isn't on the list.` }; delete free[who.id]; } else { if (!free[who.id] && Object.keys(free).length >= 40) return { content: 'The list is full (40). Take someone off first.' }; free[who.id] = who.name; }
  await H.put('microfree', JSON.stringify(free));
  return { content: `${E.yes} **${who.name}** ${back ? 'needs the game pass again' : 'can use Micro without the game pass'}. They press **Check again** in Micro, or open it again.${back ? '' : '\nThey also need the file: `/micro to:` with their Discord name.'}\n\n**In without the game pass:** ${names()}` };
}

/** ctx: as in feedback.js, and files (the bucket). what: a button's name, or 'command' for /micro. */
export async function micro(ctx, what, extra, to, back, opt = {}, free = FREE_NOW) {
  const { D, H, it, home, boss, invite, files } = ctx, user = (it.member && it.member.user) || it.user, id = user.id;
  if (!home) return { content: "The AutoIslands server isn't ready yet." };
  ctx.roles = JSON.parse(await H.get('roles') || '{}');

  if (what === 'command' && (opt.roblox || opt.list)) {
    if (id !== boss) return { content: 'Only the maker can do that.' };
    const r = await letIn(H, opt.roblox, back);
    if (to && opt.roblox && r.content.startsWith(E.yes)) { await hand(ctx, to, !back); r.content = r.content.replace(/\nThey also need[^\n]*/, `\n<@${to}> can download the file with /micro.`); }
    return r;
  }

  if (what === 'command' && to) {
    if (id !== boss) return { content: 'Only the maker can hand out Micro.' };
    await hand(ctx, to, !back);
    return { content: back ? `${E.yes} <@${to}> no longer has Micro. A copy they already have keeps working.` : `${E.yes} <@${to}> has Micro now. They press **Download mine** in the Micro channel, or send /micro.` };
  }

  if (what === 'getmicro' || what === 'command') {
    if (!free && id !== boss && !await owns(H, id)) return { content: "You don't have Micro yet.", components: [row(button('r:buymicro:', '🛒 Buy Micro', 3))] };
    if (!await H.allow('getmicro:' + id, 10, DAY)) return { content: 'You downloaded it 10 times today. Try again tomorrow.' };
    const file = files && await files.get(FILE);
    if (!file) return { content: "The file isn't ready yet. Try again later." };
    return { content: `🖥️ **AutoIslands Micro**, the newest version. ${free ? 'Get it only from this bot or oeper.dev/autoislands.' : "It's for you only, so please don't share it."}\n\n${free ? START.replace(/ It checks if you have the game pass[^\n]*/, '') : START}\n\nWindows may say it doesn't know this app, because it isn't signed.`, file: { name: FILE, data: await file.arrayBuffer() } };
  }

  if (what === 'buymicro') {
    if (free) return { content: 'Micro is free for now.', components: [row(button('r:getmicro:', '📥 Download Micro', 3))] };
    if (await owns(H, id)) return { content: 'You already have Micro.', components: [row(button('r:getmicro:', '📥 Download mine', 1))] };
    const open = await H.get('order:' + id);
    if (open) { const t = await D('GET', `/channels/${open}`).catch(e => { if (e.status === 404) return null; throw e; }); if (t && !(t.thread_metadata && t.thread_metadata.archived)) return { content: `Your chat about Micro is already open: <#${open}>` }; }
    if (!await H.allow('order:' + id, 3, DAY)) return { content: 'You asked 3 times today. Try again tomorrow.' };
    const inside = await D('GET', `/guilds/${home}/members/${id}`).then(() => true, e => { if (e.status === 404) return false; throw e; });
    if (!inside) return { content: `Join the AutoIslands server first: ${invite}` };
    const at = (await D('GET', `/guilds/${home}/channels`)).find(c => c.type === 0 && bare(c.name) === 'help'), name = String(user.global_name || user.username).slice(0, 60);
    if (!at) throw new Error('no channel help');
    const t = await D('POST', `/channels/${at.id}/threads`, { name: `🖥️ Micro, ${name}`, type: 12, invitable: false, auto_archive_duration: 10080 });
    await H.put('order:' + id, t.id); await H.put('ticket of:' + t.id, id);          // the ticket's Close button works here too
    const users = [...new Set([id, boss].filter(Boolean))];
    await D('POST', `/channels/${t.id}/messages`, { content: users.map(u => `<@${u}>`).join(' '), allowed_mentions: { parse: [], users },
      embeds: [{ title: '🖥️ AutoIslands Micro', color: 0x4da3ff, thumbnail: { url: 'https://oeper.dev/autoislands-media/micro-logo.png?v=2' }, description: `<@${id}> wants Micro. It costs **${PRICE}**, once, as a Roblox game pass.\n\n**Before you buy**, check that you have ${NEEDS}.\n\nBought it? Say so here, with the name of your Roblox account. Then the maker gives you the file.\n\nNever send passwords or card numbers here.`, footer: { text: 'Give Micro only works for the maker' } }],
      components: [row(passButton, button(`r:givemicro:${id}`, '🎁 Give Micro', 3), button('r:close:', `${E.yes} Close the chat`))] });
    return { content: `${E.yes} Your private chat: <#${t.id}>. The maker answers there.` };
  }

  if (what === 'givemicro') {
    if (id !== boss) return { content: 'Only the maker can press this.' };
    if (!/^\d+$/.test(extra || '') || await H.get('ticket of:' + it.channel_id) !== extra) return { content: "This isn't a chat about Micro." };
    if (await owns(H, extra)) return { content: 'They already have it.' };
    await hand(ctx, extra);
    await D('POST', `/channels/${it.channel_id}/messages`, { content: `🎉 <@${extra}> Micro is yours! Press the button to get it. New versions come the same way.`, allowed_mentions: { parse: [], users: [extra] }, components: [row(button('r:getmicro:', '📥 Download mine', 3))] });
    return { content: `${E.yes} Handed over.` };
  }
  return { content: 'That button is too old.' };
}
