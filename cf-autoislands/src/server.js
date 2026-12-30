// What /setup builds in the owner's Discord server. Channels that already exist (same name) are left alone.
const P = n => 1n << BigInt(n);
const VIEW = P(10), SEND = P(11), THREADS = P(35) | P(36);
// what the bot asks for when it is added: invites, manage channels + roles (for read-only channels), and writing
export const PERMISSIONS = String(P(0) | P(4) | VIEW | SEND | P(14) | P(15) | P(16) | P(28) | THREADS);

const embed = (title, description) => ({ embeds: [{ title, description, color: 0x2f8a2b }] });
export const PLAN = [
  ['Start here', [
    ['welcome', 'What this is and where to go', true, embed('Welcome to AutoIslands', 'A Windows macro that farms your Roblox Islands for you: it finds ores and trees by looking at the screen, walks to your chests and empties them.\n\n**Get it:** https://oeper.dev/autoislands\n**Link it:** press **Link Discord** in the macro, then send `/link` with the code it shows.\n**Control it:** `/start`, `/stop` and `/status`, from here or in a DM with the bot.\n\nMade by @oeper2 on Roblox, @oeper on Discord.')],
    ['rules', 'Short and simple', true, embed('Rules', '1. Be nice to each other.\n2. No spam, ads or scams.\n3. Never share your private server link, a webhook link or a password here.\n4. Only download AutoIslands from oeper.dev.\n5. Macros can be against a game\'s rules. Using one is your own choice.')],
    ['announcements', 'New versions and news', true]]],
  ['Community', [
    ['chat', 'Anything goes, within the rules'],
    ['help', 'Say what you did, what happened, and which version you have'],
    ['ideas', 'What should AutoIslands do next?'],
    ['show-your-island', 'Pictures of your farm']]],
  ['AutoIslands', [
    ['commands', 'Use /start, /stop and /status here. Only you see the answers', false, embed('Commands', '`/link code` links your PC (press **Link Discord** in the macro for the code)\n`/start` trees, ores, chests or your sequence\n`/stop` lets go of everything\n`/status` what it is doing right now\n`/rejoin` joins your private server again\n`/updates` where reports go: your DMs, a channel, or nowhere\n`/unlink` forgets your PC')]]],
];

export async function build(discord, guild, me) {
  const have = await discord('GET', `/guilds/${guild}/channels`), made = [];
  let first = null;
  for (const [title, channels] of PLAN) {
    let group = have.find(c => c.type === 4 && c.name.toLowerCase() === title.toLowerCase());
    for (const [name, topic, quiet, message] of channels) {
      const old = have.find(c => c.type === 0 && c.name === name);
      if (old) { first = first || old.id; continue; }
      group = group || await discord('POST', `/guilds/${guild}/channels`, { name: title, type: 4 });
      const c = await discord('POST', `/guilds/${guild}/channels`, { name, type: 0, topic, parent_id: group.id,
        // read-only for everyone, except the bot itself
        ...(quiet ? { permission_overwrites: [{ id: guild, type: 0, deny: String(SEND | THREADS) }, { id: me, type: 1, allow: String(VIEW | SEND) }] } : {}) });
      first = first || c.id; made.push(c.id);
      if (message) await discord('POST', `/channels/${c.id}/messages`, message);
    }
  }
  const invite = await discord('POST', `/channels/${first}/invites`, { max_age: 0, max_uses: 0, unique: false });
  return { made, invite: 'https://discord.gg/' + invite.code };
}
