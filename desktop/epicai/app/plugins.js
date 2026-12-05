// Plugins in Claude's own format, so the same plugins work here:
//   a marketplace is a GitHub repo with .claude-plugin/marketplace.json listing plugins (a folder in the repo, another repo, or a sub-folder of one);
//   a plugin folder can have .claude-plugin/plugin.json, commands/*.md (slash commands, $ARGUMENTS), skills/*/SKILL.md (loaded on demand with the
//   use_skill tool), agents/*.md (offered as skills too) and .mcp.json (stdio MCP servers, whose tools epic AI can call). Hooks and LSP servers
//   are not run. Installing downloads the plugin's text files from GitHub into the app's plugins folder (native fs); the list lives in localStorage.
import { D, el, esc, host, emit, on, join, confirmBox } from './desk.js';

const KEY = 'epic-plugins';
const OFFICIAL = 'anthropics/claude-plugins-official';
const BIN = /\.(png|jpe?g|gif|webp|ico|icns|bmp|tiff?|woff2?|ttf|otf|eot|zip|gz|tgz|bz2|xz|7z|rar|jar|exe|dll|so|dylib|bin|pdf|wasm|mp3|mp4|mov|wav|ogg|webm|psd|sqlite|db|pyc|class|o|a|lib)$/i;
export const state = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.installed) return s; } catch {} return { markets: [{ repo: OFFICIAL }], installed: {} }; })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} emit('plugins'); };
let dirCache = null;
export const pluginsDir = async () => dirCache || (dirCache = (await D.fs.folders()).plugins);
const safeName = n => String(n || '').toLowerCase().replace(/[^a-z0-9._@-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 64) || 'plugin';

// ── GitHub ──
async function gh(path) {
  const r = await fetch('https://api.github.com' + path, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 403 || r.status === 429) throw new Error('GitHub is limiting requests from this computer for a while. Try again in an hour.');
  if (!r.ok) throw new Error('GitHub answered ' + r.status + ' for ' + path);
  return r.json();
}
const rawUrl = (repo, ref, path) => `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(ref)}/${String(path).split('/').map(encodeURIComponent).join('/')}`;
export function parseRepo(s) {
  const t = String(s || '').trim();
  const m = t.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?].*)?$/i) || t.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? m[1] + '/' + m[2] : null;
}

// ── marketplaces ──
const marketCache = new Map();
export async function fetchMarket(repo, fresh) {
  if (!fresh && marketCache.has(repo)) return marketCache.get(repo);
  const r = await fetch(rawUrl(repo, 'HEAD', '.claude-plugin/marketplace.json'), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${repo} has no .claude-plugin/marketplace.json (${r.status})`);
  const j = await r.json();
  if (!j || !Array.isArray(j.plugins)) throw new Error(repo + "'s marketplace.json has no plugins list");
  const m = { repo, name: j.name || repo, description: j.description || '', plugins: j.plugins.filter(p => p && p.name) };
  marketCache.set(repo, m);
  const rec = state.markets.find(x => x.repo === repo); if (rec && rec.name !== m.name) { rec.name = m.name; save(); }
  return m;
}
export async function addMarket(input) {
  const repo = parseRepo(input); if (!repo) throw new Error('Give a GitHub repo as owner/repo or its URL.');
  if (state.markets.some(m => m.repo.toLowerCase() === repo.toLowerCase())) return repo;
  await fetchMarket(repo, true);
  state.markets.push({ repo }); save(); return repo;
}
export function removeMarket(repo) { state.markets = state.markets.filter(m => m.repo !== repo); marketCache.delete(repo); save(); }

function sourceOf(entry, marketRepo) {
  const s = entry.source;
  const clean = p => String(p || '').replace(/^\.\/?/, '').replace(/^\/+|\/+$/g, '');
  if (typeof s === 'string') return { repo: marketRepo, ref: 'HEAD', path: clean(s) };
  if (s && s.source === 'github' && s.repo) return { repo: s.repo, ref: s.sha || s.ref || 'HEAD', path: clean(s.path) };
  if (s && (s.source === 'url' || s.source === 'git-subdir') && parseRepo(s.url)) return { repo: parseRepo(s.url), ref: s.sha || s.ref || 'HEAD', path: clean(s.path) };
  throw new Error(s && s.url && !parseRepo(s.url) ? 'This plugin is not on GitHub, which is the only place epic AI installs from.' : "This plugin installs in a way epic AI doesn't support (" + esc((s && s.source) || typeof s) + ').');
}

// ── reading a plugin's parts ──
function frontmatter(text) {
  const m = String(text).match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/); if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, '').trim(); }
  return { meta, body: m ? String(text).slice(m[0].length) : String(text) };
}
const asList = v => (v == null ? [] : Array.isArray(v) ? v : [v]).map(p => String(p).replace(/^\.\/?/, '').replace(/\/+$/, '')).filter(Boolean);

/** what a downloaded plugin offers, from its files ({ relPath: text }) and its marketplace entry */
function manifestOf(files, entry) {
  let pj = {}; try { pj = JSON.parse(files['.claude-plugin/plugin.json'] || '{}'); } catch {}
  const meta = { ...(entry || {}), ...pj };
  const paths = Object.keys(files);
  const under = (dir, test) => paths.filter(p => (dir ? p.startsWith(dir + '/') : true) && test(p));
  const out = { name: meta.name || entry.name, version: meta.version || '', description: meta.description || entry.description || '', commands: [], skills: [], mcp: {}, hooks: false, lsp: !!(meta.lspServers) };
  // slash commands: commands/**/*.md (+ extra paths from plugin.json / the marketplace entry)
  for (const dir of new Set(['commands', ...asList(pj.commands), ...asList(entry.commands)])) {
    const list = dir.endsWith('.md') ? (files[dir] != null ? [dir] : []) : under(dir, p => p.endsWith('.md'));
    for (const p of list) { const { meta: fm } = frontmatter(files[p]); const name = p.split('/').pop().replace(/\.md$/, ''); if (!out.commands.some(c => c.name === name)) out.commands.push({ name, description: (fm.description || '').slice(0, 200), argHint: fm['argument-hint'] || '', path: p }); }
  }
  // skills: a folder with SKILL.md (default skills/, plus extra paths, each a skill folder or a folder of skill folders)
  for (const dir of new Set(['skills', ...asList(pj.skills), ...asList(entry.skills)])) {
    for (const p of under(dir === '.' ? '' : dir, q => /(^|\/)SKILL\.md$/i.test(q))) {
      const { meta: fm } = frontmatter(files[p]); const folder = p.replace(/\/?SKILL\.md$/i, '');
      const name = (fm.name || folder.split('/').pop() || out.name).slice(0, 64);
      if (!out.skills.some(s => s.path === p)) out.skills.push({ name, description: (fm.description || '').slice(0, 300), path: p, kind: 'skill' });
    }
  }
  if (files['SKILL.md'] && !out.skills.some(s => s.path === 'SKILL.md')) { const { meta: fm } = frontmatter(files['SKILL.md']); out.skills.push({ name: fm.name || out.name, description: (fm.description || '').slice(0, 300), path: 'SKILL.md', kind: 'skill' }); }
  for (const dir of new Set(['agents', ...asList(pj.agents), ...asList(entry.agents)])) {
    for (const p of under(dir, q => q.endsWith('.md'))) { const { meta: fm } = frontmatter(files[p]); out.skills.push({ name: (fm.name || p.split('/').pop().replace(/\.md$/, '')).slice(0, 64), description: (fm.description || '').slice(0, 300), path: p, kind: 'agent' }); }
  }
  // MCP servers: plugin.json mcpServers (object or a path to a JSON file), the entry's, or .mcp.json
  let mcp = meta.mcpServers;
  if (typeof mcp === 'string') { try { mcp = JSON.parse(files[mcp.replace(/^\.\//, '')] || '{}'); } catch { mcp = null; } }
  if (!mcp && files['.mcp.json']) { try { mcp = JSON.parse(files['.mcp.json']); } catch { mcp = null; } }
  if (mcp && mcp.mcpServers) mcp = mcp.mcpServers;
  if (mcp && typeof mcp === 'object') for (const [k, v] of Object.entries(mcp)) if (v && typeof v === 'object') out.mcp[k] = { command: v.command || '', args: Array.isArray(v.args) ? v.args.map(String) : [], env: v.env && typeof v.env === 'object' ? v.env : {}, url: v.url || '', type: v.type || (v.url ? 'http' : 'stdio') };
  out.hooks = !!(meta.hooks || files['hooks/hooks.json']);
  return out;
}

/** downloads a marketplace entry's plugin into the plugins folder and turns it on */
export async function install(entry, marketRepo, onProgress) {
  const src = sourceOf(entry, marketRepo);
  onProgress && onProgress('Listing files…');
  const tree = await gh(`/repos/${src.repo}/git/trees/${encodeURIComponent(src.ref)}?recursive=1`);
  const prefix = src.path ? src.path + '/' : '';
  let blobs = (tree.tree || []).filter(t => t.type === 'blob' && t.path.startsWith(prefix) && t.size <= 1000000 && !BIN.test(t.path) && !/(^|\/)(node_modules|\.git|\.github)\//.test(t.path));
  if (blobs.length > 600) {   // a whole big repo: only the plugin's own parts
    const keep = /^(\.claude-plugin\/|commands\/|skills\/|agents\/|hooks\/|\.mcp\.json$|SKILL\.md$|servers?\/|scripts?\/|bin\/|dist\/|src\/)/;
    blobs = blobs.filter(t => keep.test(t.path.slice(prefix.length))).slice(0, 600);
  }
  if (blobs.reduce((n, t) => n + t.size, 0) > 25e6) throw new Error('This plugin is too big to install here.');
  const name = safeName(entry.name), root = join(await pluginsDir(), name);
  await D.fs.removePlugin(name).catch(() => {});
  const files = {};
  let done = 0;
  const queue = [...blobs];
  async function worker() {
    for (let t; (t = queue.shift());) {
      const rel = t.path.slice(prefix.length);
      const r = await fetch(rawUrl(src.repo, src.ref, t.path));
      if (!r.ok) throw new Error('Could not download ' + rel + ' (' + r.status + ')');
      const text = await r.text();
      if (!text.includes('\u0000')) { files[rel] = text; await D.fs.write(join(root, rel), text); }
      done++; if (onProgress && done % 5 === 0) onProgress(`Downloading ${done} of ${blobs.length}…`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  const m = manifestOf(files, entry);
  state.installed[name] = { ...m, id: name, dir: root, market: marketRepo, enabled: true, installedAt: Date.now(), source: src };
  save(); startServers();
  return state.installed[name];
}
export async function uninstall(id) {
  stopServers(id);
  await D.fs.removePlugin(id).catch(() => {});
  delete state.installed[id]; save();
}
export function setEnabled(id, on) { const p = state.installed[id]; if (!p) return; p.enabled = !!on; save(); if (on) startServers(); else stopServers(id); }
const enabled = () => Object.values(state.installed).filter(p => p.enabled);

// ── slash commands ──
export function commandList() {
  const out = [];
  for (const p of enabled()) for (const c of p.commands) out.push({ name: c.name, desc: (c.argHint ? c.argHint + ' · ' : '') + (c.description || p.name), plugin: p.id });
  return out;
}
/** "/name args" or "/plugin:name args" for an installed command: the prompt to send, or null */
export async function expandCommand(text, cwd) {
  const m = String(text || '').trim().match(/^\/([\w.-]+)(?::([\w.-]+))?\s*([\s\S]*)$/);
  if (!m) return null;
  const [pName, cName] = m[2] ? [m[1], m[2]] : [null, m[1]];
  const p = enabled().find(x => (!pName || x.id === pName || x.name === pName) && x.commands.some(c => c.name === cName));
  if (!p) return null;
  const c = p.commands.find(x => x.name === cName);
  const r = await D.fs.read(join(p.dir, c.path));
  const args = m[3].trim(), parts = args.split(/\s+/).filter(Boolean);
  const fm = frontmatter(r.text);
  let body = fm.body.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, p.dir);
  // like Claude Code: !`command` lines run first (in the chat's folder) and their output goes in, when the command allows Bash
  if (cwd && /\bBash\b/.test(fm.meta['allowed-tools'] || '')) {
    const cmds = [...new Set([...body.matchAll(/!`([^`\n]+)`/g)].map(x => x[1]))].slice(0, 12);
    for (const c of cmds) {
      let out; try { const r2 = await D.run(cwd, c, 30000); out = (r2.output || '').trim().slice(-6000) || '(no output)'; } catch (e) { out = 'could not run: ' + e; }
      body = body.split('!`' + c + '`').join('\n```\n' + out + '\n```\n');
    }
  }
  body = body.replace(/\$ARGUMENTS/g, args).replace(/\$(\d)/g, (_, i) => parts[+i - 1] || '');
  if (!/\$ARGUMENTS/.test(r.text) && args) body += '\n\n' + args;
  return `[Running the /${c.name} command from the ${p.name} plugin]\n\n` + body.trim();
}

// ── skills ──
export function skillList() { const out = []; for (const p of enabled()) for (const s of p.skills) out.push({ ...s, plugin: p.id, dir: p.dir }); return out; }
export function skillsPrompt(max = 2200) {
  const list = skillList(); if (!list.length) return '';
  let s = 'Skills from the person\'s plugins. When one fits the task, call use_skill with its name FIRST and follow what it says:\n';
  for (const k of list) { const line = `- ${k.name}${k.kind === 'agent' ? ' (agent)' : ''}: ${k.description.replace(/\s+/g, ' ').slice(0, 160)}\n`; if (s.length + line.length > max) { s += '- …more: call use_skill with a name you expect\n'; break; } s += line; }
  return s;
}
export async function loadSkill(name) {
  const k = skillList().find(s => s.name === name) || skillList().find(s => s.name.toLowerCase() === String(name).toLowerCase());
  if (!k) return 'No skill named "' + name + '". Skills: ' + skillList().map(s => s.name).join(', ');
  const r = await D.fs.read(join(k.dir, k.path));
  const folder = join(k.dir, k.path.replace(/\/?[^/]+$/, '') || '.');
  return `Skill "${k.name}" (folder: ${folder}; read its other files with read_file using full paths, scripts can be run with run_command):\n\n` + frontmatter(r.text).body.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, k.dir).slice(0, 22000);
}

// ── MCP servers (stdio): JSON-RPC lines through the native side ──
export const servers = new Map();   // key -> { key, plugin, name, cfg, status, tools, log, pending, next, error }
const sub = (s, v) => String(v).replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, s.dir);
let wired = false;
function wire() {
  if (wired) return; wired = true;
  D.mcp.onLine((id, line) => {
    const s = servers.get(id); if (!s) return;
    let j; try { j = JSON.parse(line); } catch { s.log.push(line.slice(0, 300)); return; }
    if (j.id != null && (j.result !== undefined || j.error) && s.pending.has(j.id)) { const p = s.pending.get(j.id); s.pending.delete(j.id); clearTimeout(p.t); j.error ? p.rej(new Error(j.error.message || 'MCP error')) : p.res(j.result); return; }
    if (j.method && j.id != null) D.mcp.send(id, JSON.stringify(j.method === 'ping' ? { jsonrpc: '2.0', id: j.id, result: {} } : { jsonrpc: '2.0', id: j.id, error: { code: -32601, message: 'not supported by epic AI' } }));
    if (j.method === 'notifications/tools/list_changed') listTools(s).then(() => emit('plugins')).catch(() => {});
  });
  D.mcp.onLog((id, line) => { const s = servers.get(id); if (s) { s.log.push(line); if (s.log.length > 80) s.log.shift(); } });
  D.mcp.onExit((id, code) => {
    const s = servers.get(id); if (!s) return;
    s.status = s.stopping ? 'off' : 'failed'; s.error = s.stopping ? '' : `stopped (exit code ${code ?? '?'})`;
    s.pending.forEach(p => { clearTimeout(p.t); p.rej(new Error('the server stopped')); }); s.pending.clear(); emit('plugins');
  });
}
function rpc(s, method, params, ms = 60000) {
  return new Promise((res, rej) => {
    const id = ++s.next;
    const t = setTimeout(() => { s.pending.delete(id); rej(new Error(method + ' timed out')); }, ms);
    s.pending.set(id, { res, rej, t });
    D.mcp.send(s.key, JSON.stringify({ jsonrpc: '2.0', id, method, params: params || {} })).catch(e => { clearTimeout(t); s.pending.delete(id); rej(new Error(String(e))); });
  });
}
async function listTools(s) {
  let cursor, all = [];
  do { const r = await rpc(s, 'tools/list', cursor ? { cursor } : {}); all = all.concat(r.tools || []); cursor = r.nextCursor; } while (cursor && all.length < 200);
  s.tools = all;
}
async function startOne(p, name, cfg) {
  const key = p.id + '__' + name;
  if (servers.has(key) && ['starting', 'ready'].includes(servers.get(key).status)) return;
  const s = { key, plugin: p.id, dir: p.dir, name, cfg, status: 'starting', tools: [], log: [], pending: new Map(), next: 0, error: '' };
  servers.set(key, s); emit('plugins');
  if (cfg.type !== 'stdio' || !cfg.command) { s.status = 'failed'; s.error = cfg.url ? 'remote (http) MCP servers are not supported yet' : 'no command to start'; emit('plugins'); return; }
  try {
    const env = {}; for (const [k, v] of Object.entries(cfg.env || {})) env[k] = sub(s, v);
    env.CLAUDE_PLUGIN_ROOT = p.dir;
    await D.mcp.start(key, sub(s, cfg.command), cfg.args.map(a => sub(s, a)), env, p.dir);
    await rpc(s, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'epic AI', version: '1' } }, 120000);
    await D.mcp.send(key, JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
    await listTools(s);
    s.status = 'ready';
  } catch (e) { s.status = 'failed'; s.error = e.message || String(e); D.mcp.stop(key); }
  emit('plugins');
}
export function startServers() { if (!D || !D.mcp) return; wire(); for (const p of enabled()) for (const [n, cfg] of Object.entries(p.mcp || {})) startOne(p, n, cfg); }
export function stopServers(pluginId) { for (const s of servers.values()) if (!pluginId || s.plugin === pluginId) { s.stopping = true; D.mcp.stop(s.key); servers.delete(s.key); } emit('plugins'); }
export function restartServer(key) { const s = servers.get(key); if (!s) return; s.stopping = true; D.mcp.stop(key); servers.delete(key); const p = state.installed[s.plugin]; if (p) startOne(p, s.name, s.cfg); }

const toolNames = new Map();   // model-facing name -> { key, tool }
const clean = s => String(s).replace(/[^A-Za-z0-9_]/g, '_');
export function mcpTools() {
  toolNames.clear();
  const out = [];
  for (const s of servers.values()) {
    if (s.status !== 'ready') continue;
    for (const t of s.tools) {
      const name = ('mcp__' + clean(s.name) + '__' + clean(t.name)).slice(0, 64);
      if (toolNames.has(name)) continue;
      toolNames.set(name, { key: s.key, tool: t.name });
      out.push({ name, description: `[${s.name} plugin server] ` + String(t.description || '').slice(0, 900), parameters: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} } });
    }
  }
  return out;
}
export const isMcpTool = name => toolNames.has(name);
export async function callMcp(name, args) {
  const m = toolNames.get(name); const s = m && servers.get(m.key);
  if (!s || s.status !== 'ready') return 'That plugin server is not running.';
  const r = await rpc(s, 'tools/call', { name: m.tool, arguments: args || {} }, 180000);
  const parts = (r.content || []).map(c => c.type === 'text' ? c.text : c.type === 'resource' && c.resource ? (c.resource.text || `[resource ${c.resource.uri}]`) : `[${c.type}]`);
  if (r.structuredContent && !parts.length) parts.push(JSON.stringify(r.structuredContent));
  return (r.isError ? 'The tool reported an error:\n' : '') + (parts.join('\n') || '(no output)');
}

// ── the Plugins page ──
export function renderPage(root) {
  root.innerHTML = `<div class="page-head"><h1>Plugins</h1><div class="seg"><button data-t="installed" class="on">Installed</button><button data-t="discover">Discover</button><button data-t="markets">Marketplaces</button></div></div><div class="page-body"></div>`;
  const bodyEl = root.querySelector('.page-body');
  let tab = 'installed', query = '', marketSel = state.markets[0] && state.markets[0].repo;
  const busy = new Map();   // plugin name -> progress text
  root.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; root.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); draw(); }));
  function draw() { if (tab === 'installed') drawInstalled(); else if (tab === 'discover') drawDiscover(); else drawMarkets(); }
  function drawInstalled() {
    const list = Object.values(state.installed);
    bodyEl.innerHTML = '';
    if (!list.length) { bodyEl.innerHTML = '<div class="pane-empty big"><span class="ms">extension</span><div>No plugins yet. Plugins add slash commands, skills and tools (MCP servers) to epic AI, in the same format as Claude\'s.</div><button class="btn">Discover plugins</button></div>'; bodyEl.querySelector('button').onclick = () => root.querySelector('[data-t=discover]').click(); return; }
    for (const p of list) {
      const srv = [...servers.values()].filter(s => s.plugin === p.id);
      const card = el('div', 'plug-card', `<div class="plug-top"><span class="ms plug-ic">extension</span><div class="plug-txt"><div class="plug-name">${esc(p.name)}${p.version ? ` <small>${esc(p.version)}</small>` : ''}</div><div class="plug-desc">${esc(p.description)}</div></div><button class="switch${p.enabled ? ' on' : ''}" role="switch" aria-checked="${p.enabled}" title="On or off"></button></div>
        <div class="plug-chips">${p.commands.length ? `<span>${p.commands.length} command${p.commands.length > 1 ? 's' : ''}</span>` : ''}${p.skills.length ? `<span>${p.skills.length} skill${p.skills.length > 1 ? 's' : ''}</span>` : ''}${srv.map(s => `<span class="srv ${s.status}" title="${esc(s.error || s.status)}">${esc(s.name)}: ${s.status === 'ready' ? s.tools.length + ' tools' : esc(s.status)}</span>`).join('')}${p.hooks ? '<span class="warn" title="epic AI does not run plugin hooks">hooks not run</span>' : ''}${p.lsp ? '<span class="warn">LSP not run</span>' : ''}</div>
        <div class="plug-more"><div class="plug-detail"></div><div class="plug-actions"><button class="btn ghost sm" data-a="details">Details</button><button class="btn danger sm" data-a="remove">Uninstall</button></div></div>`);
      card.querySelector('.switch').onclick = e => { setEnabled(p.id, !p.enabled); e.currentTarget.classList.toggle('on', p.enabled); };
      card.querySelector('[data-a=remove]').onclick = async () => { if (await confirmBox('Uninstall ' + p.name + '?', 'Its files are deleted from this computer.', 'Uninstall', true)) { await uninstall(p.id); draw(); } };
      card.querySelector('[data-a=details]').onclick = () => {
        const d = card.querySelector('.plug-detail');
        if (d.innerHTML) { d.innerHTML = ''; return; }
        d.innerHTML = (p.commands.length ? '<b>Commands</b>' + p.commands.map(c => `<div><code>/${esc(c.name)}</code> ${esc(c.description)}</div>`).join('') : '') +
          (p.skills.length ? '<b>Skills</b>' + p.skills.map(s => `<div><code>${esc(s.name)}</code> ${esc(s.description.slice(0, 140))}</div>`).join('') : '') +
          srv.map(s => `<b>Server ${esc(s.name)}</b><div><code>${esc([s.cfg.command, ...s.cfg.args].join(' '))}</code> <button class="link" data-r="${esc(s.key)}">restart</button></div>${s.error ? `<div class="bad">${esc(s.error)}</div>` : ''}${s.tools.length ? '<div class="muted">' + s.tools.map(t => esc(t.name)).join(', ') + '</div>' : ''}${s.log.length ? `<pre class="srv-log">${esc(s.log.slice(-12).join('\n'))}</pre>` : ''}`).join('') +
          `<div class="muted">Folder: ${esc(p.dir)}</div>`;
        d.querySelectorAll('[data-r]').forEach(b => b.onclick = () => restartServer(b.dataset.r));
      };
      bodyEl.appendChild(card);
    }
  }
  async function drawDiscover() {
    bodyEl.innerHTML = `<div class="disc-bar"><select class="mk">${state.markets.map(m => `<option value="${esc(m.repo)}">${esc(m.name || m.repo)}</option>`).join('')}</select><label class="search slim"><span class="ms">search</span><input type="search" placeholder="Search plugins" value="${esc(query)}"></label></div><div class="disc-list"><div class="tree-msg">Loading…</div></div>`;
    const sel = bodyEl.querySelector('.mk'), q = bodyEl.querySelector('input'), listEl = bodyEl.querySelector('.disc-list');
    if (marketSel) sel.value = marketSel;
    sel.onchange = () => { marketSel = sel.value; drawDiscover(); };
    let mk;
    try { mk = await fetchMarket(sel.value); } catch (e) { listEl.innerHTML = `<div class="tree-msg bad">${esc(e.message)}</div>`; return; }
    const fill = () => {
      const t = q.value.trim().toLowerCase(); query = q.value;
      const items = mk.plugins.filter(p => !t || (p.name + ' ' + (p.description || '') + ' ' + (p.category || '') + ' ' + (p.tags || []).join(' ')).toLowerCase().includes(t));
      listEl.innerHTML = '';
      for (const p of items.slice(0, 80)) {
        const id = safeName(p.name), have = state.installed[id];
        const row = el('div', 'disc-item', `<span class="ms plug-ic">extension</span><div class="plug-txt"><div class="plug-name">${esc(p.displayName || p.name)}${p.category ? ` <small>${esc(p.category)}</small>` : ''}</div><div class="plug-desc">${esc((p.description || '').slice(0, 220))}</div><div class="plug-prog"></div></div><button class="btn ${have ? 'ghost' : ''} sm">${have ? 'Reinstall' : 'Install'}</button>`);
        const btn = row.querySelector('button'), prog = row.querySelector('.plug-prog');
        if (busy.has(id)) { btn.disabled = true; prog.textContent = busy.get(id); }
        btn.onclick = async () => {
          btn.disabled = true; busy.set(id, 'Starting…'); prog.textContent = 'Starting…';
          try { const r = await install(p, mk.repo, t => { busy.set(id, t); prog.textContent = t; }); prog.textContent = `Installed: ${r.commands.length} commands, ${r.skills.length} skills, ${Object.keys(r.mcp).length} servers`; btn.textContent = 'Reinstall'; btn.classList.add('ghost'); host.toast(p.name + ' installed'); }
          catch (e) { prog.innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
          busy.delete(id); btn.disabled = false;
        };
        listEl.appendChild(row);
      }
      if (items.length > 80) listEl.appendChild(el('div', 'tree-msg', `${items.length - 80} more: search to narrow it down.`));
      if (!items.length) listEl.appendChild(el('div', 'tree-msg', 'Nothing matches.'));
    };
    q.addEventListener('input', fill); fill();
  }
  function drawMarkets() {
    bodyEl.innerHTML = `<div class="sub">A marketplace is a GitHub repository with a <code>.claude-plugin/marketplace.json</code> file, the same as for Claude.</div><form class="mk-add"><input type="text" placeholder="owner/repo or https://github.com/owner/repo" spellcheck="false"><button class="btn sm">Add</button></form><div class="msg-line"></div><div class="mk-list"></div>`;
    const list = bodyEl.querySelector('.mk-list'), msg = bodyEl.querySelector('.msg-line');
    for (const m of state.markets) {
      const row = el('div', 'disc-item', `<span class="ms plug-ic">storefront</span><div class="plug-txt"><div class="plug-name">${esc(m.name || m.repo)}</div><div class="plug-desc">${esc(m.repo)}</div></div><button class="btn danger sm">Remove</button>`);
      row.querySelector('button').onclick = () => { removeMarket(m.repo); drawMarkets(); };
      list.appendChild(row);
    }
    bodyEl.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const v = bodyEl.querySelector('input').value; msg.className = 'msg-line'; msg.textContent = 'Checking…';
      try { const r = await addMarket(v); marketSel = r; msg.className = 'msg-line ok'; msg.textContent = 'Added.'; drawMarkets(); } catch (err) { msg.className = 'msg-line bad'; msg.textContent = err.message; }
    };
  }
  const off = on('plugins', () => { if (tab === 'installed' && root.isConnected) drawInstalled(); });
  draw();
  return () => off();
}
