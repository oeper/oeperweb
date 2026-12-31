// Talks to Discord as the bot.
export const api = env => env.DISCORD_API || 'https://discord.com/api/v10';

export function discord(env) {
  return async (method, path, body, picture) => {
    const headers = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://oeper.dev/autoislands, 1.0)' };
    let data;
    if (picture) { data = new FormData(); data.append('payload_json', JSON.stringify(body)); data.append('files[0]', new Blob([picture], { type: picture[0] === 0xff ? 'image/jpeg' : 'image/png' }), picture[0] === 0xff ? 'screen.jpg' : 'items.png'); }
    else if (body) { data = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    for (let go = 0; ; go++) {
      const r = await fetch(api(env) + path, { method, headers, body: data });
      if (r.status === 429 && go < 3) { const w = Number((await r.json().catch(() => ({}))).retry_after) || 1; if (w < 8) { await new Promise(d => setTimeout(d, w * 1000 + 100)); continue; } }
      if (!r.ok) { const e = new Error(`Discord said ${r.status}`); e.status = r.status; e.code = (await r.json().catch(() => ({}))).code; throw e; }
      return r.status === 204 ? null : r.json();
    }
  };
}
