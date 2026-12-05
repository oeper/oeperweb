// Bot hosting helpers (dbhosting.html): checks a Discord bot token straight with Discord, and asks epic AI to build a
// no-code bot from a description, explain a crash from the logs, or change a code bot's file.
// Bump ?v= in dbhosting.html when this changes.

const WORKER = 'https://oeper-ai.oeper.workers.dev';

// ── Discord ──
// Application flags: which privileged intents are switched on in the developer portal (the _LIMITED ones count too: they are the
// same switch for bots in fewer than 100 servers).
const FLAGS = { presence: [1 << 12, 1 << 13], members: [1 << 14, 1 << 15], messageContent: [1 << 18, 1 << 19] };
const has = (flags, k) => FLAGS[k].some(b => (flags & b) !== 0);

/** Asks Discord who this token belongs to: straight from the browser, or through the oeper.dev worker when the browser blocks
 *  that (the worker uses it for that one call only). Returns
 *  { ok, appId, appName, botName, avatar, intents: {members, messageContent, presence}, portal } or { ok:false, error }. */
export async function checkDiscordToken(token, user) {
  const t = String(token || '').trim().replace(/^Bot\s+/i, '');
  if (!/^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/.test(t)) return { ok: false, error: "that doesn't look like a bot token. copy it from the Bot page (Reset Token), not the Application ID or the Public Key." };
  let status = 0, a = null;
  try {
    const res = await fetch('https://discord.com/api/v10/applications/@me', { headers: { Authorization: 'Bot ' + t } });
    status = res.status; if (res.ok) a = await res.json();
  } catch {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (user) headers.Authorization = 'Bearer ' + await user.getIdToken();
      const res = await fetch(WORKER + '/api/discord/app', { method: 'POST', headers, body: JSON.stringify({ token: t }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: j.error || "couldn't reach Discord. check your connection and try again." };
      status = j.status; a = j.app || null;
    } catch { return { ok: false, error: "couldn't reach Discord. check your connection and try again." }; }
  }
  if (status === 401 || status === 400) return { ok: false, error: 'Discord says this token is wrong or was reset. press Reset Token on the Bot page and paste the new one.' };
  if (!a) return { ok: false, error: `Discord answered ${status}. try again in a minute.` };
  const flags = Number(a.flags || 0);
  const bot = a.bot || {};
  return {
    ok: true, appId: String(a.id || ''), appName: a.name || '', botName: bot.username || a.name || '',
    avatar: bot.avatar && bot.id ? `https://cdn.discordapp.com/avatars/${bot.id}/${bot.avatar}.png?size=64` : '',
    intents: { members: has(flags, 'members'), messageContent: has(flags, 'messageContent'), presence: has(flags, 'presence') },
    portal: `https://discord.com/developers/applications/${a.id}/bot`,
  };
}

// ── epic AI ──
/** One quiet answer from the oeper.dev model, counted against the signed-in person's daily tokens. */
export async function askEpic(user, messages, { signal } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (user) headers.Authorization = 'Bearer ' + await user.getIdToken();
  const res = await fetch(WORKER + '/api/chat', { method: 'POST', headers, signal, body: JSON.stringify({ app: 'epicai', quiet: true, messages }) });
  if (!res.ok || !res.body) {
    let msg = `epic AI is unavailable right now (${res.status}).`;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const p = t.slice(5).trim();
      if (!p || p === '[DONE]') continue;
      try { const d = JSON.parse(p).choices?.[0]?.delta; if (d && typeof d.content === 'string') text += d.content; } catch {}
    }
  }
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

const firstJson = s => {
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const src = fence ? fence[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  return JSON.parse(src);
};

const MAKER_RULES = `You design no-code Discord bots for oeper.dev's bot maker. Reply with ONE JSON object and nothing else, in this exact shape:
{"summary": "one short sentence saying what you set up",
 "builtins": {"ping":bool,"help":bool,"avatar":bool,"userinfo":bool,"serverinfo":bool,"coinflip":bool,"roll":bool,"eightball":bool,"poll":bool,"say":bool},
 "commands": [{"name":"lowercase-name","description":"max 100 chars","reply":"text, max 1900 chars","ephemeral":false}],
 "autoReplies": [{"match":"contains|word|exact|starts","trigger":"max 100 chars","reply":"text","caseSensitive":false}],
 "welcome": {"enabled":bool,"message":"text","leaveEnabled":bool,"leaveMessage":"text","channelId":""},
 "autoRole": {"enabled":bool,"roleId":""},
 "moderation": {"kick":bool,"ban":bool,"timeout":bool,"purge":bool,"logChannelId":""}}
Rules: at most 25 commands and 50 auto-replies; command names are 1-32 chars of a-z 0-9 _ - and must not repeat a built-in name (ping help avatar userinfo serverinfo coinflip roll 8ball poll say kick ban timeout purge).
Replies may use {user} (mention) {username} {server} {channel} {count} (member count). Use Discord markdown (**bold**, lists, > quotes) to make replies look good.
The bot maker can ONLY do these things: fixed text replies to slash commands, auto-replies to matching messages, welcome/goodbye messages, an auto-role, the moderation commands and the built-ins. It cannot remember data, run timers, call websites, play music, use AI, or do games with state.
If the request needs something it cannot do, build the closest thing it CAN do and say in "summary" what was left out (and that a code bot can do it).
Keep what the person already has unless they ask to change it. Leave channelId/roleId/logChannelId as they are (the person fills those in). Never invent IDs.`;

/** Asks epic AI for a maker config; returns { config, summary } (config = the current one with the changes applied). */
export async function buildMakerConfig(user, description, current) {
  const keep = { builtins: current.builtins, commands: current.commands, autoReplies: current.autoReplies, welcome: current.welcome, autoRole: current.autoRole, moderation: current.moderation };
  const answer = await askEpic(user, [
    { role: 'system', content: MAKER_RULES },
    { role: 'user', content: `The bot has this now:\n${JSON.stringify(keep).slice(0, 3000)}\n\nWhat the person wants:\n${String(description).slice(0, 1500)}` },
  ]);
  let j;
  try { j = firstJson(answer); } catch { throw new Error("epic AI's answer couldn't be read. try saying it a little differently."); }
  const next = JSON.parse(JSON.stringify(current));
  if (j.builtins && typeof j.builtins === 'object') for (const k of Object.keys(next.builtins)) if (typeof j.builtins[k] === 'boolean') next.builtins[k] = j.builtins[k];
  const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  if (Array.isArray(j.commands)) next.commands = j.commands.slice(0, 25).map(c => ({
    name: s(c.name, 32).toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, ''), description: s(c.description, 100), reply: s(c.reply, 1900), ephemeral: !!c.ephemeral,
  })).filter(c => c.name && c.reply);
  if (Array.isArray(j.autoReplies)) next.autoReplies = j.autoReplies.slice(0, 50).map(r => ({
    match: ['contains', 'word', 'exact', 'starts'].includes(r.match) ? r.match : 'contains', trigger: s(r.trigger, 100), reply: s(r.reply, 1900), caseSensitive: !!r.caseSensitive,
  })).filter(r => r.trigger && r.reply);
  for (const part of ['welcome', 'autoRole', 'moderation']) {
    if (!j[part] || typeof j[part] !== 'object') continue;
    for (const k of Object.keys(next[part])) {
      if (/Id$/.test(k)) continue;   // ids stay the person's
      const v = j[part][k];
      if (typeof v === typeof next[part][k]) next[part][k] = typeof v === 'string' ? s(v, 1900) : v;
    }
  }
  return { config: next, summary: s(j.summary || 'Done.', 400) };
}

const redact = t => String(t).replace(/[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}/g, '[token]').replace(/(token|key|secret|password)(\s*[:=]\s*)\S+/gi, '$1$2[hidden]');

/** Plain-words explanation of what went wrong, from the newest log lines. */
export async function explainLogs(user, { name, kind, lines }) {
  return askEpic(user, [
    { role: 'system', content: `You help people who host Discord bots on oeper.dev (bot hosting page: tabs maker, logs, files, env, settings; the token goes in env as DISCORD_TOKEN or in the maker tab). Read the bot's log and explain in plain words what is wrong and exactly how to fix it, as 1-4 short numbered steps. Common causes: a wrong or reset token ("TokenInvalid", 401), a privileged intent not switched on in the Discord developer portal ("Used disallowed intents" -> Bot page > Privileged Gateway Intents), a missing package (press install), a syntax error in the code (say the file and line), missing permissions in the server, out of memory (pick a bigger size in settings). If the log looks healthy, say so in one line. No preamble.` },
    { role: 'user', content: `Bot "${s100(name)}" (${kind === 'maker' ? 'made with the no-code bot maker' : 'own code'}). Newest log lines:\n${redact(lines.slice(-80).join('\n')).slice(-3500)}` },
  ]);
}
const s100 = v => String(v || '').slice(0, 100);

/** A new version of one file of a code bot. Returns the whole new file text. */
export async function editFile(user, { path, content, request, files }) {
  if (String(content).length > 12000) throw new Error('this file is too long for epic AI to change in one go. split it into smaller files (for example one file per command) and ask again.');
  const answer = await askEpic(user, [
    { role: 'system', content: `You edit Discord bot code hosted on oeper.dev. The bot runs with Node.js (discord.js v14 preinstalled-able via package.json and the install button) or Python. The token is in the environment as process.env.DISCORD_TOKEN (Python: os.environ["DISCORD_TOKEN"]); never put a token in code. Reply with the COMPLETE new content of the file in ONE fenced code block, then one short line saying what you changed. Keep everything else in the file as it is.` },
    { role: 'user', content: `Files in the bot: ${(files || []).slice(0, 40).join(', ')}\n\nFile ${path}:\n\`\`\`\n${String(content)}\n\`\`\`\n\nChange wanted: ${String(request).slice(0, 600)}` },
  ]);
  const m = answer.match(/```[\w.+-]*\n([\s\S]*?)```/);
  if (!m) throw new Error("epic AI didn't send back a file. try asking again.");
  return { text: m[1].replace(/\n$/, '') + '\n', note: answer.slice(answer.lastIndexOf('```') + 3).trim().slice(0, 300) };
}
