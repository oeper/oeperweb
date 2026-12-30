// Ideas (public, with votes), tickets (a private thread with the owner) and feedback (only the team sees it), all by button.
// Everything lands in the owner's own server, wherever the button was pressed.
import { E, icon } from './icons.js';
import { bare } from './server.js';

const row = (...components) => ({ type: 1, components }), cut = (v, n) => String(v ?? '').trim().slice(0, n);
const button = (custom_id, label, style = 2) => ({ type: 2, custom_id, ...icon(label), style });
const line = (custom_id, label, placeholder, more = {}) => row({ type: 4, custom_id, style: 1, label, placeholder, required: true, max_length: 80, ...more });
const box = (custom_id, label, placeholder, more = {}) => line(custom_id, label, placeholder, { style: 2, max_length: 1500, ...more });
const DAY = 24 * 3600e3, quiet = { parse: [] };

export const FEEDBACK = { embeds: [{ title: `${E.heart} Tell us what you think`, color: 0x23b14d,
  description: `${E.island} **Suggest an idea**\nEveryone can see it and vote.\n\n${E.pickaxe} **Get help**\nOpens a private ticket, only for you and the team.\n\n${E.heart} **Give feedback**\nStars and a few words. Only the team sees it.\n\n🔒 Never send passwords or your private server link.` }],
  components: [row(button('m:idea:', `${E.island} Suggest an idea`, 3), button('m:ticket:', `${E.pickaxe} Get help`, 1), button('r:rate:', `${E.heart} Give feedback`))] };
const STARS = { content: 'How many stars does AutoIslands get?', components: [row(...[1, 2, 3, 4, 5].map(n => button(`m:feedback:${n}`, `⭐ ${n}`)))] };

const FORMS = {
  idea: () => ['Suggest an idea', line('title', 'Your idea in a few words', 'A counter for potatoes', { min_length: 4 }), box('text', 'Tell us more', 'What should it do, and when would you use it?', { required: false })],
  ticket: () => ['Get help', line('title', 'What is it about?', 'It stops at the second chest', { min_length: 4 }), box('text', 'What happened?', 'What did you do, and what did AutoIslands do?'), line('version', 'Your version', 'In the name of the file, like 1.0.2', { required: false, max_length: 20 })],
  feedback: stars => [`Feedback, ${stars} star${stars === '1' ? '' : 's'}`, box('text', 'What do you like, what is annoying?', 'As much or as little as you want', { required: false })],
};
/** The form a button opens, or null when it isn't one of these. */
export function feedbackForm(what, extra) {
  if (!FORMS[what] || (what === 'feedback' && !/^[1-5]$/.test(extra))) return null;
  const [title, ...components] = FORMS[what](extra);
  return { type: 9, data: { custom_id: `m:${what}:${extra || ''}`, title, components } };
}

const STATES = { open: ['Open', 0x23b14d, '💡'], planned: ['Planned', 0x4da3ff, '📌'], working: ['Being made', 0xfab41c, '🔨'], done: ['Done', 0x3fb950, E.yes], no: ['Not now', 0x8a9099, E.no] };

/** ctx: { D (Discord), H (hub), it, home, boss (the owner's id), invite } */
export async function feedback(ctx, what, extra) {
  const { D, H, it, home, boss, invite } = ctx, user = (it.member && it.member.user) || it.user, id = user.id;
  if (what === 'menu') return FEEDBACK;
  if (what === 'rate') return STARS;
  if (!home) return { content: "The AutoIslands server isn't ready yet." };
  const roles = JSON.parse(await H.get('roles') || '{}'), team = id === boss || (it.guild_id === home && it.member && (it.member.roles || []).includes(roles.moderator));
  const said = Object.fromEntries(((it.data && it.data.components) || []).flatMap(c => c.components || []).map(c => [c.custom_id, c.value]));
  const who = { name: cut(user.global_name || user.username, 60), ...(user.avatar ? { icon_url: `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.png?size=64` } : {}) };
  const place = async name => { const c = (await D('GET', `/guilds/${home}/channels`)).find(c => c.type === 0 && bare(c.name) === name); if (!c) throw new Error('no channel ' + name); return c.id; };

  if (what === 'idea') {
    if (!await H.allow('idea:' + id, 5, DAY)) return { content: 'You shared 5 ideas today. Keep the next one for tomorrow!' };
    const at = await place('ideas'), title = cut(said.title, 80);
    const m = await D('POST', `/channels/${at}/messages`, { embeds: [{ author: who, title: `💡 ${title}`, ...(cut(said.text, 1500) ? { description: cut(said.text, 1500) } : {}), color: STATES.open[1], fields: [{ name: 'Status', value: 'Open' }] }],
      components: [row(button('r:state:', '⚙️ Status'))], allowed_mentions: quiet });
    const own = Object.fromEntries((await D('GET', `/guilds/${home}/emojis`).catch(() => [])).map(e => [e.name, `${e.name}:${e.id}`]));
    for (const vote of [own.ai_yes || '👍', own.ai_no || '👎']) await D('PUT', `/channels/${at}/messages/${m.id}/reactions/${encodeURIComponent(vote)}/@me`).catch(e => console.error('vote', e.message, e.code || ''));
    await D('POST', `/channels/${at}/messages/${m.id}/threads`, { name: title, auto_archive_duration: 10080 }).catch(e => console.error('thread', e.message, e.code || ''));
    return { content: `${E.yes} Posted in <#${at}>. Thanks!` };
  }

  if (what === 'state' || what === 'setstate') {
    if (!team) return { content: 'Only the team can change the status. Vote with the reactions!' };
    if (what === 'state') return { content: `Status of **${cut(it.message.embeds[0].title, 100)}**`, components: [row({ type: 3, custom_id: `p:setstate:${it.channel_id}-${it.message.id}`, placeholder: 'Choose...', options: Object.entries(STATES).map(([value, [label, , mark]]) => ({ ...icon(`${mark} ${label}`), value })) })] };
    const [at, message] = String(extra).split('-'), next = STATES[(it.data.values || [])[0]];
    if (!/^\d+$/.test(at) || !/^\d+$/.test(message) || !next) return { content: 'That did not work.' };
    const m = await D('GET', `/channels/${at}/messages/${message}`), e = m.embeds[0];
    await D('PATCH', `/channels/${at}/messages/${message}`, { embeds: [{ ...(e.author ? { author: { name: e.author.name, icon_url: e.author.icon_url } } : {}), title: e.title, description: e.description, color: next[1], fields: [{ name: 'Status', value: next[2] === '💡' ? next[0] : `${next[2]} ${next[0]}` }] }] });
    await D('POST', `/channels/${message}/messages`, { content: `Status: **${next[0]}**`, allowed_mentions: quiet }).catch(() => { });     // its thread has the same id
    return { content: `${E.yes} Set to **${next[0]}**.` };
  }

  if (what === 'ticket') {
    const open = await H.get('ticket:' + id);
    if (open) { const t = await D('GET', `/channels/${open}`).catch(e => { if (e.status === 404) return null; throw e; }); if (t && !(t.thread_metadata && t.thread_metadata.archived)) return { content: `You already have a ticket: <#${open}>. Write there, or close it first.` }; }
    if (!await H.allow('ticket:' + id, 5, DAY)) return { content: 'You opened 5 tickets today. Write in your last one, or try again tomorrow.' };
    const inside = await D('GET', `/guilds/${home}/members/${id}`).then(() => true, e => { if (e.status === 404) return false; throw e; });
    if (!inside) return { content: `Tickets are in the AutoIslands server, so join it first: ${invite}` };
    const title = cut(said.title, 80), t = await D('POST', `/channels/${await place('help')}/threads`, { name: `🎫 ${title}`, type: 12, invitable: false, auto_archive_duration: 10080 });
    await H.put('ticket:' + id, t.id); await H.put('ticket of:' + t.id, id);
    const users = [...new Set([id, boss].filter(Boolean))], mods = roles.moderator ? [roles.moderator] : [];
    await D('POST', `/channels/${t.id}/messages`, { content: [...users.map(u => `<@${u}>`), ...mods.map(r => `<@&${r}>`)].join(' '),       // being mentioned is what lets someone in
      embeds: [{ author: who, title: `🎫 ${title}`, description: cut(said.text, 1500) || '-', color: 0x4da3ff, fields: [{ name: 'Version', value: cut(said.version, 20) || 'not given' }], footer: { text: 'Only you and the team can see this. Pictures help a lot.' } }],
      components: [row(button('r:close:', `${E.yes} Close the ticket`))], allowed_mentions: { parse: [], users, roles: mods } });
    return { content: `${E.yes} Your ticket: <#${t.id}>. Only you and the team can see it.` };
  }

  if (what === 'close') {
    const t = it.channel_id, of = await H.get('ticket of:' + t);
    if (!of) return { content: "This isn't a ticket." };
    if (of !== id && !team) return { content: 'Only the person who opened it and the team can close it.' };
    await D('POST', `/channels/${t}/messages`, { content: `${E.yes} Closed by <@${id}>. Need more help? Open a new ticket.`, allowed_mentions: quiet });
    await D('PATCH', `/channels/${t}`, { archived: true, locked: true });
    if (await H.get('ticket:' + of) === t) await H.put('ticket:' + of, '');
    return { content: 'Closed.' };
  }

  if (what === 'feedback' && /^[1-5]$/.test(extra)) {
    if (!await H.allow('feedback:' + id, 3, DAY)) return { content: 'You already gave feedback 3 times today. Thanks!' };
    await D('POST', `/channels/${await place('inbox')}/messages`, { embeds: [{ author: who, title: '⭐'.repeat(Number(extra)), description: cut(said.text, 1500) || '(no words, only stars)', color: 0xfab41c, footer: { text: `Feedback, user ${id}` }, timestamp: new Date().toISOString() }], allowed_mentions: quiet });
    return { content: `${E.heart} Thank you! Only the team can see it.` };
  }
  return { content: 'That button is too old. Send /feedback for new ones.' };
}
export const FEEDBACK_IDS = ['menu', 'rate', 'idea', 'state', 'setstate', 'ticket', 'close', 'feedback'];
