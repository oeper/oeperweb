// What /setup builds in the owner's Discord server. Channels that already exist (same name) are left alone.
import logo from './logo.js';
import { BOARD } from './panel.js';

const P = n => 1n << BigInt(n);
const VIEW = P(10), SEND = P(11), THREADS = P(35) | P(36);
// what the bot asks for when it is added: invites, manage channels + roles (for read-only channels), and writing
export const PERMISSIONS = String(P(0) | P(4) | VIEW | SEND | P(14) | P(15) | P(16) | P(28) | THREADS);

const LOGO = 'https://oeper.dev/autoislands-media/logo.png';
const embed = (title, description, color = 0x23b14d, more = {}) => ({ embeds: [{ title, description, color, ...more }] });
/** The name without emoji and symbols: that is how a channel is recognised, whatever it looks like. */
export const bare = name => name.normalize('NFKD').toLowerCase().replace(/[^a-z\- ]/g, '').trim().replace(/^-+|-+$/g, '');

// [name, topic, read-only, message]. A message can be made from the ids of all channels, by bare name.
export const PLAN = [
  ['━━ 🏝️ START HERE ━━', [
    ['👋┃welcome', 'What this is and where to go', true, at => embed('🌴 Welcome to AutoIslands!', `Your Roblox Islands farm, on its own. AutoIslands finds the ⛏️ ores and 🌳 trees by looking at the screen, walks to your 📦 chests and empties them.\n\n**✦ 1. Get it**\nhttps://oeper.dev/autoislands\n\n**✦ 2. Link it**\nPress **Link Discord** in the macro, then **Enter the code** in <#${at.commands}>.\n\n**✦ 3. Sit back**\nStart, stop and check it with buttons, even from your phone.\n\n💬 Say hi in <#${at.chat}>  ·  🆘 Stuck? <#${at.help}>  ·  💡 Wishes? <#${at.ideas}>`, 0x23b14d, { thumbnail: { url: LOGO }, footer: { text: 'Made by @oeper2 on Roblox, @oeper on Discord' } })],
    ['📜┃rules', 'Short and simple', true, () => embed('📜 Rules', '🤝 **Be nice** to each other.\n\n🚫 **No spam**, ads or scams.\n\n🔒 **Keep secrets secret:** never post your private server link, a webhook link or a password.\n\n✅ **Only download** AutoIslands from oeper.dev.\n\n⚠️ **Macros can be against a game\'s rules.** Using one is your own choice.', 0xfab41c)],
    ['📢┃announcements', 'New versions and news', true]]],
  ['━━ 💬 COMMUNITY ━━', [
    ['💬┃chat', 'Anything goes, within the rules'],
    ['🆘┃help', 'Say what you did, what happened, and which version you have'],
    ['💡┃ideas', 'What should AutoIslands do next?'],
    ['📸┃show-your-island', 'Pictures of your farm']]],
  ['━━ ⛏️ AUTOISLANDS ━━', [
    ['🎮┃commands', 'Press Open my controls. Only you see your panel', false, () => BOARD]]],
];
const all = () => PLAN.flatMap(([, channels]) => channels);
const ids = have => Object.fromEntries(all().map(([name]) => [bare(name), (have.find(c => c.type === 0 && bare(c.name) === bare(name)) || {}).id]));

export async function build(discord, guild, me) {
  const have = await discord('GET', `/guilds/${guild}/channels`), made = [], fresh = [];
  for (const [title, channels] of PLAN) {
    let group = have.find(c => c.type === 4 && bare(c.name) === bare(title));
    for (const [name, topic, quiet, message] of channels) {
      if (have.some(c => c.type === 0 && bare(c.name) === bare(name))) continue;
      group = group || await discord('POST', `/guilds/${guild}/channels`, { name: title, type: 4 });
      const c = await discord('POST', `/guilds/${guild}/channels`, { name, type: 0, topic, parent_id: group.id,
        // read-only for everyone, except the bot itself
        ...(quiet ? { permission_overwrites: [{ id: guild, type: 0, deny: String(SEND | THREADS) }, { id: me, type: 1, allow: String(VIEW | SEND) }] } : {}) });
      have.push({ type: 0, name, id: c.id }); made.push(c.id);
      if (message) fresh.push([c.id, message]);
    }
  }
  const at = ids(have);
  for (const [id, message] of fresh) await discord('POST', `/channels/${id}/messages`, message(at));
  const invite = await discord('POST', `/channels/${at.welcome}/invites`, { max_age: 0, max_uses: 0, unique: false });
  return { made, invite: 'https://discord.gg/' + invite.code };
}

/** Bumped when the look below changes: /ready then dresses the owner's server once more. */
export const LOOK = '2';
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
    for (const [name, , , message] of channels) {
      const id = at[bare(name)];
      if (!message || !id) continue;
      await tried(bare(name) + ' message', (async () => {
        const mine = (await discord('GET', `/channels/${id}/messages?limit=50`)).filter(m => m.author && m.author.id === me && m.embeds.length).pop();
        if (mine) await discord('PATCH', `/channels/${id}/messages/${mine.id}`, message(at));
      })());
    }
  }
  return failed;
}
