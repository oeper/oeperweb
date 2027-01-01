// What /setup builds in the owner's Discord server. Channels that already exist (same name) are left alone.
import logo from './logo.js';
import EMOJIS from './emojis.js';
import { BOARD } from './panel.js';
import { E, icon } from './icons.js';
import { FEEDBACK } from './feedback.js';
import { MICRO } from './micro.js';

const P = n => 1n << BigInt(n);
const VIEW = P(10), SEND = P(11), THREADS = P(35) | P(36), REACT = P(6), IN_THREADS = P(38);
// what it needs in anyone else's server: seeing a channel and writing in it (embeds, pictures, threads too)
export const GUEST = String(VIEW | SEND | P(14) | P(15) | P(16) | IN_THREADS);
// what it needs in the owner's server, where it also builds the channels: invites, manage channels + roles (for read-only channels), writing, emojis, votes and tickets
export const PERMISSIONS = String(P(0) | P(4) | VIEW | SEND | P(14) | P(15) | P(16) | P(28) | P(30) | P(6) | P(34) | IN_THREADS | THREADS);

const LOGO = 'https://oeper.dev/autoislands-media/logo.png';
const embed = (title, description, color = 0x23b14d, more = {}, components) => ({ embeds: [{ title, description, color, ...more }], ...(components ? { components } : {}) });
/** The name without emoji and symbols: that is how a channel is recognised, whatever it looks like. */
export const bare = name => name.normalize('NFKD').toLowerCase().replace(/[^a-z\- ]/g, '').trim().replace(/^-+|-+$/g, '');

/** Who may do what in a channel. quiet: true = only the bot writes, 'locked' = no reactions either, 'team' = only moderators see it. The server's owner and
 *  admins always can; Discord has no way around that. */
const rights = (guild, me, quiet, team) => quiet === 'team' ? [{ id: guild, type: 0, deny: String(VIEW) }, { id: me, type: 1, allow: String(VIEW | SEND) }, ...(team ? [{ id: team, type: 0, allow: String(VIEW | SEND) }] : [])] : [{ id: guild, type: 0, deny: String(SEND | THREADS | (quiet === 'locked' ? REACT | IN_THREADS : 0n)) }, { id: me, type: 1, allow: String(VIEW | SEND) }];

// [name, topic, read-only (see rights), message]. A message can be made from the ids of all channels, by bare name.
export const PLAN = [
  ['━━ 🏝️ START HERE ━━', [
    ['👋┃welcome', 'What this is and where to go', true, at => embed(`${E.logo} Welcome to AutoIslands!`, `Your **Islands Reborn** farm on Roblox, on its own. AutoIslands finds the ${E.ore} ores and ${E.tree} trees by looking at the screen, walks to your ${E.chest} chests and empties them.\n\n${E.island} **1. Get it**\nhttps://oeper.dev/autoislands\n\n${E.portal} **2. Link it**\nPress **Link Discord** in the macro, then **Enter the code** in <#${at.commands}>.\n\n${E.pickaxe} **3. Sit back**\nStart, stop and check it with buttons, even from your phone.\n\n💬 Say hi in <#${at.chat}>  ·  📮 Stuck, or an idea? <#${at.feedback}>`, 0x23b14d, { thumbnail: { url: LOGO }, footer: { text: 'Made by @oeper2 on Roblox, @oeper on Discord' } })],
    ['📜┃rules', 'Short and simple', 'locked', () => embed('📜 Rules', `${E.heart} **Be nice** to each other.\n\n${E.no} **No spam**, ads or scams.\n\n🔒 **Keep secrets secret:** never post your private server link, a webhook link or a password.\n\n${E.yes} **Only download** AutoIslands from oeper.dev.\n\n⚠️ **Macros can be against a game's rules.** Using one is your own choice.`, 0xfab41c)],
    ['📥┃download', 'Get AutoIslands here, nowhere else', 'locked', () => embed(`${E.logo} Download AutoIslands`, 'For **Islands Reborn** on Roblox. Free, for Windows, always the newest version.\n\nhttps://oeper.dev/autoislands\n\n🔒 This is the **only** real download. Never run an AutoIslands file someone sends you. AutoIslands Micro comes from that page or this bot, nowhere else.', 0x23b14d, { thumbnail: { url: LOGO } }, [{ type: 1, components: [{ type: 2, style: 5, ...icon(`${E.pickaxe} Download`), url: 'https://oeper.dev/autoislands' }] }])],
    ['🖥️┃micro', 'Farm in a second desktop and keep your own mouse', 'locked', () => MICRO],
    ['📢┃announcements', 'New versions and news', true]]],
  ['━━ 💬 COMMUNITY ━━', [
    ['💬┃chat', 'Anything goes, within the rules'],
    ['📮┃feedback', 'Ideas, help and feedback, by button', 'locked', () => FEEDBACK],
    ['🆘┃help', 'Say what you did, what happened, and which version you have. Private help: the button in feedback'],
    ['💡┃ideas', 'What should AutoIslands do next? Suggest something with the button in feedback, vote here'],
    ['📸┃show-your-island', 'Pictures of your farm']]],
  ['━━ ⛏️ AUTOISLANDS ━━', [
    ['🎮┃commands', 'Press Open my controls. Only you see your panel', false, () => BOARD],
    ['📬┃inbox', 'Feedback from people. Only the team sees this', 'team']]],
];
const all = () => PLAN.flatMap(([, channels]) => channels);
const ids = have => Object.fromEntries(all().map(([name]) => [bare(name), (have.find(c => c.type === 0 && bare(c.name) === bare(name)) || {}).id]));

export async function build(discord, guild, me) {
  const have = await discord('GET', `/guilds/${guild}/channels`), made = [], fresh = [];
  let team;
  for (const [title, channels] of PLAN) {
    let group = have.find(c => c.type === 4 && bare(c.name) === bare(title));
    for (const [name, topic, quiet, message] of channels) {
      if (have.some(c => c.type === 0 && bare(c.name) === bare(name))) continue;
      group = group || await discord('POST', `/guilds/${guild}/channels`, { name: title, type: 4 });
      if (quiet === 'team' && team === undefined) team = ((await discord('GET', `/guilds/${guild}/roles`)).find(r => bare(r.name) === 'moderator') || {}).id || null;
      const c = await discord('POST', `/guilds/${guild}/channels`, { name, type: 0, topic, parent_id: group.id,
        ...(quiet ? { permission_overwrites: rights(guild, me, quiet, team) } : {}) });
      have.push({ type: 0, name, id: c.id }); made.push(c.id);
      if (message) fresh.push([c.id, message]);
    }
  }
  const at = ids(have);
  for (const [id, message] of fresh) await discord('POST', `/channels/${id}/messages`, message(at));
  const invite = await discord('POST', `/channels/${at.welcome}/invites`, { max_age: 0, max_uses: 0, unique: false });
  return { made, invite: 'https://discord.gg/' + invite.code };
}

/** Bumped when src/emojis.js has new ones: /ready then adds what is missing. */
export const EMOJIS_MADE = '1';
/** Adds the emojis that aren't there yet (known by name; nothing is replaced or removed). Returns how many. */
export async function addEmojis(discord, guild) {
  const have = new Set((await discord('GET', `/guilds/${guild}/emojis`)).map(e => e.name)), todo = Object.entries(EMOJIS).filter(([name]) => !have.has(name));
  for (const [name, image] of todo) await discord('POST', `/guilds/${guild}/emojis`, { name, image });
  return todo.length;
}
/** The bot's own copy of them, for its messages: unlike a server's, those work in DMs and in every server. Returns name: id. */
export async function ownEmojis(discord, app) {
  const at = `/applications/${app}/emojis`, ids = Object.fromEntries((await discord('GET', at)).items.map(e => [e.name, e.id]));
  for (const [name, image] of Object.entries(EMOJIS)) ids[name] = ids[name] || (await discord('POST', at, { name, image })).id;
  return ids;
}

/** Bumped when the look below changes: /ready then dresses the owner's server once more. */
export const LOOK = '10';
/** Gives channels and messages the bot made earlier today's look, and the pictures. Channels it doesn't know are
 *  left alone, and so are messages someone else wrote. Returns what didn't work. */
export async function dress(discord, guild, me) {
  const failed = [], tried = (what, work) => work.catch(e => { failed.push(`${what}: ${e.code || e.status || e.message}`); });
  const have = await discord('GET', `/guilds/${guild}/channels`), at = ids(have);
  await tried('bot picture', discord('PATCH', '/users/@me', { avatar: logo }));
  await tried('app picture', discord('PATCH', '/applications/@me', { icon: logo }));
  await tried('server picture', discord('PATCH', `/guilds/${guild}`, { icon: logo }));
  for (const [title, channels] of PLAN) {
    for (const [name, type] of [[title, 4], ...channels.map(c => [c[0], 0])]) {
      const old = have.find(c => c.type === type && bare(c.name) === bare(name));
      if (old && old.name !== name) await tried(bare(name), discord('PATCH', `/channels/${old.id}`, { name }));
    }
    // in the order above, with new ones where they belong
    const mine = channels.map(([name]) => have.find(c => c.id === at[bare(name)])).filter(Boolean), places = mine.map(c => c.position).sort((a, b) => a - b);
    if (mine.some((c, n) => n && !(c.position > mine[n - 1].position))) await tried('order of ' + bare(title), discord('PATCH', `/guilds/${guild}/channels`, mine.map((c, n) => ({ id: c.id, position: (places[0] || 0) + n }))));
    for (const [name, , quiet, message] of channels) {
      const id = at[bare(name)];
      if (quiet === 'locked' && id) for (const { id: who, ...what } of rights(guild, me, quiet)) await tried(bare(name) + ' lock', discord('PUT', `/channels/${id}/permissions/${who}`, { allow: '0', deny: '0', ...what }));
      if (!message || !id) continue;
      await tried(bare(name) + ' message', (async () => {
        const mine = (await discord('GET', `/channels/${id}/messages?limit=50`)).filter(m => m.author && m.author.id === me && m.embeds.length).pop();
        if (mine) await discord('PATCH', `/channels/${id}/messages/${mine.id}`, message(at));
      })());
    }
  }
  return failed;
}
