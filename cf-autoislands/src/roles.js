// The roles of the owner's server. Made in this order, so a role is above the ones after it; the topmost colour a
// person has is the colour of their name. None of them gives any power: that is for the owner to decide.
import { bare } from './server.js';

export const ROLES = [
  { key: 'owner', name: '👑 Owner', color: 0xfab41c, hoist: true },
  { key: 'moderator', name: '🛡️ Moderator', color: 0x4da3ff, hoist: true },
  { key: 'tester', name: '🧪 Tester', color: 0xb57bff, hoist: true },
  { key: 'member', name: '🌴 Member', color: 0x2ecc71, hoist: true },     // everyone who joins
  { key: 'micro', name: '🖥️ Micro', color: 0x4da3ff, hoist: false },         // bought AutoIslands Micro
  { key: 'linked', name: '🔗 Linked', color: 0, hoist: false },           // has linked AutoIslands
  { key: 'bot', name: '🤖 Bot', color: 0x35d0ba, hoist: true },            // every bot, this one too
];
/** Bumped when the list above changes: /ready then makes what is missing. */
export const ROLES_MADE = '3';

/** Makes the roles that aren't there yet and gives the owner theirs. Returns the ids by key. */
export async function makeRoles(discord, guild) {
  const have = await discord('GET', `/guilds/${guild}/roles`), ids = {};
  for (const { key, ...role } of ROLES) {
    const old = have.find(r => !r.managed && bare(r.name) === bare(role.name));
    ids[key] = (old || await discord('POST', `/guilds/${guild}/roles`, { ...role, permissions: '0', mentionable: false })).id;
  }
  const boss = (await discord('GET', `/guilds/${guild}`)).owner_id;
  await give(discord, guild, boss, ids.owner).catch(() => { });
  return ids;
}

export const give = (discord, guild, user, role) => discord('PUT', `/guilds/${guild}/members/${user}/roles/${role}`);
export const take = (discord, guild, user, role) => discord('DELETE', `/guilds/${guild}/members/${user}/roles/${role}`);

/** Gives Member to the people who don't have it, and Bot to the bots. At most 35 at once (Cloudflare allows 50 requests a go); true = more to do. */
export async function sweep(discord, guild, member, bot) {
  let after = '0', given = 0;
  for (let page = 0; page < 5; page++) {
    const people = await discord('GET', `/guilds/${guild}/members?limit=1000&after=${after}`);
    for (const p of people) {
      const role = p.user.bot ? bot : member;
      if (!role || p.roles.includes(role)) continue;
      if (given++ >= 35) return true;
      await give(discord, guild, p.user.id, role);
    }
    if (people.length < 1000) return false;
    after = people[people.length - 1].user.id;
  }
  return false;
}
