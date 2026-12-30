// Reports from a PC. Instead of a message for everything that happens there is one card per run, which is edited: what it's
// doing, the counts, the iron. Only things the person wants a ping for are messages of their own (an edit can't ping).
import { E, dressed } from './icons.js';
import { sellButtons, underReport } from './panel.js';

const cut = (v, n) => String(v ?? '').slice(0, n), GREEN = 0x3fb950, GREY = 0x8a9099, AGAIN = 3 * 60e3, OLD = 12 * 3600e3;
const num = v => Number(String(v).replace(/\D/g, ''));
const colour = got => Number.isInteger(got.colour) ? got.colour & 0xffffff : GREY;
const fieldsOf = got => (Array.isArray(got.fields) ? got.fields : []).slice(0, 12).filter(Array.isArray).map(([n, v]) => [cut(n, 90) || '-', cut(v, 1000) || '-']);
const base = got => ({ ...(got.name ? { author: { name: cut(got.name, 30) } } : {}), footer: { text: 'AutoIslands' }, timestamp: new Date().toISOString() });

/** Only these parts of what a PC sends are used, so a changed macro can't post just anything. */
export function shape(got, user, place) {
  const e = { title: dressed(cut(got.title, 200) || 'AutoIslands'), color: colour(got), ...base(got) };
  if (got.text) e.description = cut(got.text, 2000);
  const fields = fieldsOf(got); if (fields.length) e.fields = fields.map(([n, value]) => ({ name: dressed(n), value, inline: true }));
  const m = { embeds: [e], allowed_mentions: { parse: [] } };
  if (!got.ping) m.flags = 4096;                                   // arrives without a sound
  else if (place !== 'dm') { m.content = `<@${user}>`; m.allowed_mentions.users = [user]; }
  return m;
}

const DOING = { ores: 'Mining ores', trees: 'Chopping trees', slimes: 'Fighting slimes' };
/** The card after this report. */
export function merge(card, got, now) {
  const title = cut(got.title, 200), found = title.match(/^(.+) obtained! \+([\d,]+)/), running = got.running !== false, start = title.match(/^Started(?: on (\w+)|: (.+)| (.+))?/);
  const fresh = !card || now - card.at > OLD || (!card.running && running && now - card.at > AGAIN);
  const c = fresh ? { began: now, title: 'Running', fields: {}, iron: null } : { ...card, fields: { ...card.fields } };
  const iron = () => c.iron = { have: '', before: 0, now: 0, rate: '', last: 0, ...c.iron };
  const f = Object.fromEntries(fieldsOf(got)), run = f['This run'];                 // sent since 1.0.6; before that the finds are added up here
  if (found && found[1] !== 'Crystallized iron') c.fields[found[1] + 's'] = [f['You have'], run && (f['You have'] ? `(${run})` : run)].filter(Boolean).join(' ') || '+' + found[2];
  else if (found) { const i = iron(); i.now = run ? num(run) : i.now + num(found[2]); i.have = f['You have'] || i.have; i.rate = f['An hour'] || i.rate; i.last = now; }
  else {
    for (const [n, v] of fieldsOf(got)) {
      if (n !== 'Crystallized iron') { delete c.fields[n]; c.fields[n] = v; continue; }
      const i = iron(), m = v.match(/^([\d,]+)(?: \(\+([\d,]+)\))?(?:, (about .+) an hour)?/); if (!m) continue;
      i.have = m[1]; i.rate = m[3] || i.rate;
      if (m[2]) i.now = Number(m[2].replace(/,/g, '')); else if (start) { i.before += i.now; i.now = 0; }      // the macro counts from 0 again
    }
    if (start) c.title = DOING[start[1]] || (start[2] ? 'Running: ' + start[2] : start[3] ? start[3][0].toUpperCase() + start[3].slice(1) : 'Running');
    else if (/^Stopped/.test(title) && running) c.title = 'Going to the next step';
    else if (!/^Still running/.test(title)) c.title = title || 'Running';
    c.text = cut(got.text, 1500); c.colour = running && colour(got) === GREY ? GREEN : colour(got);
  }
  if (!running) delete c.fields['Next round'];
  if (got.name) c.name = cut(got.name, 30);
  return { ...c, running, at: now };
}

export function draw(c, pc) {
  const at = (ms, how) => `<t:${Math.floor(ms / 1000)}:${how}>`, i = c.iron;
  const e = { title: dressed(c.title), color: c.colour ?? GREEN, ...base({ name: c.name }), footer: { text: 'AutoIslands, last news' },
    description: [c.running ? `Started ${at(c.began, 'R')}` : `Ran from ${at(c.began, 't')} to ${at(c.at, 't')}`, c.text].filter(Boolean).join('\n') };
  const fields = Object.entries(c.fields).slice(-20).map(([n, value]) => ({ name: dressed(n), value, inline: true })), got = i && i.before + i.now;
  if (i) fields.push({ name: `${E.crystal} Crystallized iron`, inline: true, value: [`${i.have || '?'}${got ? ` (+${got.toLocaleString('en-US')} this run)` : ''}`, i.rate && `${i.rate} an hour`, i.last && `last one ${at(i.last, 'R')}`].filter(Boolean).join('\n') });
  if (fields.length) e.fields = fields;
  return { embeds: [e], components: underReport(pc, c.running), allowed_mentions: { parse: [] } };
}

/** Shows a report. D = Discord, to = who and where (channel = its id there), old = the card so far. Returns the card to remember. */
export async function deliver(D, to, got, picture, old, now = Date.now()) {
  const at = `/channels/${to.channel}/messages`, away = id => D('DELETE', `${at}/${id}`).catch(() => { });
  const image = m => { if (picture) m.embeds[0].image = { url: 'attachment://items.png' }; return m; };
  const alone = () => D('POST', at, { ...image(shape(got, to.user, to.place)), components: [...sellButtons(to.pc, got.ask), ...underReport(to.pc, got.running !== false)] }, picture);
  if (/^(Test message|AutoIslands connected|Baker checked|The baker pays )/.test(got.title || '')) { await alone(); return old; }
  if (old && (old.channel !== to.channel || old.user !== to.user)) old = null;

  const c = merge(old, got, now), same = old && c.began === old.began, find = (got.title || '').match(/^(.+) obtained! (\+[\d,]+)/);
  Object.assign(c, { channel: to.channel, user: to.user, id: same ? old.id : null, ping: same ? old.ping : null, finds: same ? { ...old.finds } : {} });
  const m = image(draw(c, to.pc)), stopped = same && old.running && !c.running && !got.ping;
  // an edit doesn't show up as something new, so when a run ends the card moves down. Also when it was deleted or can't be edited any more
  const edited = c.id && !stopped && await D('PATCH', `${at}/${c.id}`, { ...m, attachments: picture ? [{ id: 0, filename: 'items.png' }] : [] }, picture).then(() => true, e => { if (e.status >= 500 || e.status === 429) throw e; return false; });
  if (!edited) { const before = c.id; c.id = (await D('POST', at, { ...m, flags: 4096 }, picture)).id; if (before) await away(before); }
  if (got.ping) try {
    if (!find) await alone();
    else {
      const what = find[1], iron = what === 'Crystallized iron', before = iron ? c.ping : c.finds[what], have = Object.fromEntries(fieldsOf(got))['You have'], dm = to.place === 'dm';
      const id = (await D('POST', at, { content: `${dm ? '' : `<@${to.user}> `}${dressed(what)} **${find[2]}**${have ? `, you have ${have}` : ''}`, allowed_mentions: { parse: [], ...(dm ? {} : { users: [to.user] }) } })).id;
      if (iron) c.ping = id; else c.finds[what] = id;
      if (before) await away(before);                              // only the newest find, not a pile of them
    }
  } catch (e) { c.pingFailed = e.code || e.status || e.message; }
  return c;
}
