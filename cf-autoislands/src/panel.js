// The control panel: what the buttons and dropdowns look like. index.js does what they ask for.
// Every id is "<how>:<what>:<pc>". how: p = change the panel it sits on, r = answer with a new panel, m = open a small form.
import { E, icon } from './icons.js';

export const row = (...components) => ({ type: 1, components });
const LOOK = { blue: 1, grey: 2, green: 3, red: 4 };
export const button = (id, label, look = 'grey', disabled = false) => ({ type: 2, custom_id: id, ...icon(label), style: LOOK[look], disabled });
export const select = (id, placeholder, options, more = {}) => row({ type: 3, custom_id: id, placeholder, options: options.slice(0, 25).map(([label, value, description, chosen]) => ({ ...icon(label), value, ...(description ? { description } : {}), ...(chosen ? { default: true } : {}) })), ...more });

export const NONE = 'No PC is linked to you yet. In AutoIslands press **F2**, then **Discord settings** and **Link Discord**, and enter the code it shows here.';
export const linkButton = () => button('m:link:', '🔗 Enter the code', 'green');
export const openButton = (label = `${E.logo} Open my controls`, pc = '') => button(`r:open:${pc}`, label, 'blue');
export const BOARD = { embeds: [{ title: `${E.logo} Your controls`, color: 0x23b14d, thumbnail: { url: 'https://oeper.dev/autoislands-media/logo.png' }, description: 'Start, stop and check AutoIslands with buttons. Only you see your panel, and it only reaches your own PC.\n\nFirst time? In AutoIslands press **F2**, then **Discord settings** and **Link Discord**. Then press **Enter the code** here.' }],
  components: [row(openButton(), linkButton(), { type: 2, style: 5, ...icon(`${E.island} Get AutoIslands`), url: 'https://oeper.dev/autoislands' })] };

export const form = () => ({ type: 9, data: { custom_id: 'm:code:', title: 'Link AutoIslands', components: [row({ type: 4, custom_id: 'code', style: 1, label: 'The code AutoIslands shows', placeholder: 'ABCD-EFGH', min_length: 8, max_length: 12, required: true })] } });

/** Discord's own page for adding the bot: to a server, or to your account, which works in every server. */
export const ADD = 'https://discord.com/oauth2/authorize?client_id=882957622683271199';

/** What can ping: the same kinds as pings.py in the macro. */
export const PINGS = { problem: '⚠️ Something goes wrong', baker: '🍞 The baker pays my price', round: `${E.chest} A round of chests is done`, back: `${E.portal} Running again after a disconnect`, died: '💀 My character dies',
  iron: `${E.crystal} Crystallized iron`, pink: '🌸 Pink sticky gear', blue: '🔵 Blue sticky gear', green: '🟢 Green sticky gear' };
/** Under a report: straight to stopping it, or to the panel. */
export const underReport = (pc, running) => [row(...(running ? [button(`r:stop:${pc}`, '🛑 Stop', 'red')] : []), button(`r:open:${pc}`, running ? `${E.logo} Controls` : `${E.pickaxe} Start again or change something`))];

/** "Sell it?" under a report. ask = { item, price } from the macro. */
export function sellButtons(pc, ask) {
  if (!ask || typeof ask.item !== 'string' || !ask.item || !Number.isInteger(ask.price) || ask.price < 1) return [];
  const tail = `${pc}:${ask.price}:${ask.item.replace(/:/g, ' ').slice(0, 40)}`;
  return [row(button(`p:sellyes:${tail}`, `${E.yes} Sell all`, 'green'), button(`p:sellno:${tail}`, `${E.no} No, keep it`))];
}

/** The form for a price. Without an item it asks for its name too. */
export const priceForm = (pc, item) => ({ type: 9, data: { custom_id: `m:price:${pc}:${item || ''}`, title: item ? cutTo(item, 45) : 'Add an item', components: [
  ...(item ? [] : [row({ type: 4, custom_id: 'item', style: 1, label: 'Its name, as the baker writes it', placeholder: 'Honey Toast', min_length: 2, max_length: 40, required: true })]),
  row({ type: 4, custom_id: 'price', style: 1, label: 'Tell me from how many coins each', placeholder: '120', min_length: 1, max_length: 9, required: true })] } });
const cutTo = (text, n) => text.slice(0, n), coins = n => n.toLocaleString('en-US');

/** The form for somebody who may build. */
export const permsForm = pc => ({ type: 9, data: { custom_id: `m:perms:${pc}`, title: 'Who may build?', components: [
  row({ type: 4, custom_id: 'name', style: 1, label: 'Roblox username, the one after the @', placeholder: 'builderman', min_length: 3, max_length: 21, required: true })] } });

function permsView(id, { on: active, all: everyone, who }, on) {
  const all = [], description = `${active ? '🟢 On' : '⚪ Off'}. When somebody on the list joins, AutoIslands opens the people window in the game and turns Build on for them.\n\n`
    + (everyone ? '⚠️ **Everyone** who joins may build now. They can also break things.' : who.length ? '**May build:** ' + who.map(n => '`' + n + '`').join(', ') : 'Nobody is on the list yet.');
  if (who.length) all.push(select(`p:permsgone:${id}`, 'Take somebody off the list', who.map(n => [n, n]), { disabled: !on }));
  all.push(row(button(`p:permson:${id}:${active ? 0 : 1}`, active ? 'Turn off' : 'Turn on', active ? 'red' : 'green', !on), button(`m:perms:${id}`, '➕ Add a person', 'grey', !on),
    button(`p:permsall:${id}:${everyone ? 0 : 1}`, everyone ? 'Only my list' : 'Everyone who joins', 'grey', !on), button(`p:open:${id}`, 'Back', 'blue')));
  return { description, all };
}

function bakerView(id, s, on, item) {
  const list = s.baker || [], now = list.find(b => b.name === item), all = [];
  const does = b => !b.price ? 'no price set' : `from **${coins(b.price)}**: ` + ([b.tell && 'tells you', { ask: 'asks before selling', auto: 'sells by itself' }[b.sell]].filter(Boolean).join(', ') || 'nothing');
  const say = b => `${b.today ? '🍞' : '▫️'} **${b.name}** ${b.last ? (b.today ? 'pays ' : 'paid ') + coins(b.last) : ''} · ${does(b)}`;
  const description = !list.length ? "Nothing yet. Add the step **Baker** to your sequence and its items show up here after the first visit. Or add one yourself." :
    list.map(say).join('\n').slice(0, 3500) + (s.until && s.until * 1000 > Date.now() ? `\n\nNew offers <t:${s.until}:R>. 🍞 = what it wants today.` : '');
  if (list.length) all.push(select(`p:bitem:${id}`, 'Choose an item to change', list.map(b => [b.name, b.name, b.last ? `${b.today ? 'Pays' : 'Paid'} ${coins(b.last)}` : '', b.name === item]), { disabled: !on }));
  if (now) {
    all.push(select(`p:bsell:${id}:${item}`, 'Sell it?', [["🚫 Don't sell it", 'off', '', !now.sell], ['❓ Ask me before selling', 'ask', 'I send you a message with a Sell button', now.sell === 'ask'], ['💰 Sell all by itself', 'auto', 'Whenever it pays your price or more', now.sell === 'auto']], { disabled: !on }));
    all.push(row(button(`m:price:${id}:${item}`, now.price ? `My price: ${coins(now.price)}` : 'Set my price', now.price ? 'grey' : 'green', !on), button(`p:btell:${id}:${now.tell ? 0 : 1}:${item}`, now.tell ? '🔔 Tells me' : '🔕 Silent', 'grey', !on), button(`p:bgone:${id}:${item}`, 'Remove', 'red', !on)));
  }
  all.push(row(button(`m:price:${id}:`, '➕ Add an item', 'grey', !on), button(`p:baker:${id}`, '🔄 Refresh', 'grey'), button(`p:open:${id}`, 'Back', 'blue')));
  return { description, all };
}

export const unlinked = () => ({ content: NONE, components: [row(linkButton())] });

/** pcs: all of this person's, pc: the one shown, got: { text, state } from it, or text null when it's off. */
export function panel({ pcs, pc, got, note = '', view = 'main', item = '', inServer = false }) {
  const on = got.text !== null, s = got.state || {}, id = pc.id, all = [];
  const place = s.reports === false ? 'off' : pc.place === 'dm' || pc.place === 'off' ? pc.place : 'here';
  const where = { dm: 'your DMs', off: 'nowhere', here: `<#${pc.place}>` }[place];
  const embed = { title: (on ? s.running ? '🟢 ' : '⚪ ' : '🔴 ') + (pc.name || 'AutoIslands'), color: !on ? 0xe5534b : s.running ? 0x3fb950 : 0x8a9099,
    description: on ? got.text : "AutoIslands isn't running on that PC, or it has no internet.",
    fields: [{ name: 'Reports', value: where + (s.every && place !== 'off' ? `, every ${s.every} min` : ''), inline: true }] };
  if (view === 'unlink') {
    embed.description = 'Forget this PC? You can link it again with a new code.';
    all.push(row(button(`p:unlinkyes:${id}`, `${E.yes} Yes, unlink it`, 'red'), button(`p:settings:${id}`, 'Back')));
  } else if (view === 'baker' && s.baker) {
    const b = bakerView(id, s, on, item);
    embed.title = '🍞 What the baker pays'; embed.description = b.description; delete embed.fields; all.push(...b.all);
  } else if (view === 'perms' && s.perms) {
    const b = permsView(id, s.perms, on);
    embed.title = '🔨 Auto perms'; embed.description = b.description; delete embed.fields; all.push(...b.all);
  } else if (view === 'settings') {
    all.push(select(`p:place:${id}`, 'Where reports go', [['✉️ Reports in my DMs', 'dm', '', place === 'dm'], ...(inServer || place === 'here' ? [[inServer ? '📢 Reports in this channel' : '📢 Reports in a server channel', 'here', inServer ? 'You need to manage channels here' : '', place === 'here']] : []), ['🔕 No reports', 'off', '', place === 'off']]));
    all.push(select(`p:every:${id}`, 'How often', [5, 10, 15, 30, 60].map(n => [`A report every ${n} minutes`, String(n), '', s.every === n]), { disabled: !on }));
    if (s.pings) all.push(select(`p:pings:${id}`, 'Nothing pings me', Object.entries(PINGS).map(([k, text]) => [text, k, s.pings[k] > 1 ? `Every ${s.pings[k]}` : 'Pings me when it happens', s.pings[k] > 0]), { min_values: 0, max_values: Object.keys(PINGS).length, disabled: !on }));
    else all.push(select(`p:pings:${id}`, 'No pings', [[`${E.crystal} Ping me for crystallized iron`, 'crystal', '', s.crystal], ['⚠️ Ping me when something goes wrong', 'problem', '', s.problem]], { min_values: 0, max_values: 2, disabled: !on || s.crystal === undefined }));
    all.push(row(button(`p:open:${id}`, 'Back', 'blue'), button(`p:unlink:${id}`, 'Unlink this PC', 'red'), { type: 2, style: 5, ...icon('➕ Add to a server'), url: ADD }));
  } else {
    all.push(select(`p:start:${id}`, s.running ? "It's running, stop it first" : 'Start...', [[`${E.ore} Ores`, 'ores', 'Mine every ore around you'], [`${E.tree} Trees`, 'trees', 'Chop every grown tree around you'], ...(s.spots ? s.spots.map(p => [`${E.slime} ${p}`, 'spot:' + p, 'One of your mob spots']) : [[`${E.slime} Slimes, safe spot`, 'safe', 'Needs AutoIslands 1.0.3 and a recorded spot'], [`${E.slime} Slimes, greedy spot`, 'greedy', 'More slimes, more hits. Put food in its slot']]), [`${E.slime} Slimes around you`, 'slimes', 'Fights where you stand'], [`${E.chest} Empty the chests`, 'collect', 'Round after round'], ...((s.presets || []).length ? s.presets.map(p => [`${E.island} ${p}`, 'preset:' + p, p === s.preset ? 'Chosen in AutoIslands now' : 'One of your presets']) : [[`${E.island} My sequence`, 'sequence', 'Your steps, over and over']])], { disabled: !on || !!s.running }));
    all.push(row(button(`p:stop:${id}`, '🛑 Stop', 'red', !on || s.running === false), button(`p:open:${id}`, '🔄 Refresh', 'blue'), button(`p:rejoin:${id}`, `${E.portal} Rejoin server`, 'grey', !on), button(`p:settings:${id}`, '⚙️ Settings'), ...(s.baker ? [button(`p:baker:${id}`, '🍞 Baker')] : [])));
    all.push(row(button(`r:look:${id}`, '🔴 Watch the screen', 'grey', !on), ...(s.perms ? [button(`p:perms:${id}`, '🔨 Auto perms')] : [])));
    if (pcs.length > 1) all.push(select('p:pc:', 'Which PC', pcs.map((p, n) => [p.name || `PC ${n + 1}`, p.id, '', p.id === id])));
  }
  return { content: note, embeds: [embed], components: all };
}
