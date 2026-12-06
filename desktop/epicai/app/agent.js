// epic AI's tools on this computer, like Claude's: files in the chat's project folder, commands, the Browser pane, a to-do list, plugin
// skills and plugin (MCP) servers. The worker hands calls to these back to the app (clientCalls); app.js runs them through run() and
// continues the chat with the results. Edits and commands ask first (cards in the chat) unless the project allows them.
import { D, el, esc, host, emit, changes, addRun, runs, lineDiff, diffHtml, join, relTo, isAbs, curProject, projects, MODES, baseName } from './desk.js';
import { open as openPane, api as paneApi } from './layout.js';
import { browserState } from './pane-browser.js';
import * as plugins from './plugins.js';

const MAX_OUT = 20000;
const cut = (s, n = MAX_OUT) => (s.length > n ? s.slice(0, n) + `\n…(${s.length - n} more characters cut)` : s);
const obj = (props, req) => ({ type: 'object', properties: props, required: req || [] });
const str = d => ({ type: 'string', description: d });

const FILE_TOOLS = [
  { name: 'list_files', description: 'List a folder in the project (names, sizes; folders end with /). Path is relative to the project folder; omit it for the top.', parameters: obj({ path: str('folder, relative to the project') }) },
  { name: 'read_file', description: 'Read a text file with line numbers. Use offset/limit (lines) for long files. Always read a file before editing it.', parameters: obj({ path: str('file path, relative to the project (or absolute inside it)'), offset: { type: 'integer', description: 'first line, from 1' }, limit: { type: 'integer', description: 'how many lines (default 800)' } }, ['path']) },
  { name: 'write_file', description: 'Create a file or replace a whole file with new content. For changes to an existing file prefer edit_file.', parameters: obj({ path: str('file path, relative to the project'), content: str('the complete new file content') }, ['path', 'content']) },
  { name: 'edit_file', description: 'Replace an exact piece of text in a file (old_text must match the file exactly, including spaces, and be unique unless replace_all is true). Read the file first.', parameters: obj({ path: str('file path, relative to the project'), old_text: str('the exact text to replace'), new_text: str('the replacement'), replace_all: { type: 'boolean', description: 'replace every occurrence' } }, ['path', 'old_text', 'new_text']) },
  { name: 'search_files', description: 'Search the text files in the project for a word or phrase (case-insensitive). Returns file:line: text.', parameters: obj({ query: str('text to look for'), path: str('folder to search in, relative to the project (default: all)') }, ['query']) },
  { name: 'find_files', description: 'Find files by name or path pattern in the project; * matches anything (e.g. "*.test.js", "src/*config").', parameters: obj({ pattern: str('part of the path, * as wildcard') }, ['pattern']) },
  { name: 'run_command', description: 'Run a shell command in the project folder (PowerShell on Windows, the login shell on macOS) and get its output. For builds, tests, git, package managers, scripts. Not for long-running servers (use a short timeout) or anything interactive.', parameters: obj({ command: str('the command line'), timeout_seconds: { type: 'integer', description: 'kill it after this long (default 120, max 600)' } }, ['command']) },
];
const BROWSER_TOOLS = [
  { name: 'browser_open', description: "Open a web page (or search words) in the Browser pane beside the chat, which the person can see. Returns what's on the page.", parameters: obj({ url: str('address or search words') }, ['url']) },
  { name: 'browser_read', description: 'Look at the page in the Browser pane: its address, the elements you can use, each with a [number], and the visible text. Use query to find elements by text.', parameters: obj({ query: str('only elements containing this text') }) },
  { name: 'browser_click', description: 'Click an element of the Browser pane page by its [number] from browser_read.', parameters: obj({ ref: { type: 'integer' } }, ['ref']) },
  { name: 'browser_type', description: 'Type into a field of the Browser pane page by its [number]; submit presses Enter after. Never type passwords, card numbers or other secrets.', parameters: obj({ ref: { type: 'integer' }, text: str('what to type'), submit: { type: 'boolean' } }, ['ref', 'text']) },
  { name: 'browser_press', description: 'Press a key in the Browser pane page (Enter, Escape, Tab, ArrowDown, PageDown, ...).', parameters: obj({ key: str('key name') }, ['key']) },
  { name: 'browser_scroll', description: 'Scroll the Browser pane page.', parameters: obj({ direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] } }, ['direction']) },
  { name: 'browser_back', description: 'Go back one page in the Browser pane.', parameters: obj({}) },
];
const TASK_TOOL = { name: 'update_tasks', description: "Keep your to-do list for a multi-step job (shown in the person's Tasks pane). Send the whole list each time with each item's status; mark items done as you finish them. Use it for work with 3 or more steps.", parameters: obj({ tasks: { type: 'array', items: obj({ text: str('the step'), status: { type: 'string', enum: ['pending', 'in_progress', 'done'] } }, ['text', 'status']) } }, ['tasks']) };
const PC_TOOL = { name: 'pc_check', description: "Check this computer's health and find out why it is slow, full or misbehaving: memory (what really uses RAM, standby cache, hardware-reserved RAM, RAM speed vs what the sticks are rated for), CPU (busiest programs), disks, programs that start with the computer, errors and crashes in the system logs, network. Read-only and safe: no approval needed. Start with overview, then the topic that matters.", parameters: obj({ topic: { type: 'string', enum: ['overview', 'memory', 'cpu', 'disk', 'startup', 'events', 'network', 'system', 'all'] } }) };
const SKILL_TOOL = { name: 'use_skill', description: "Load one of the person's plugin skills (instructions, sometimes with scripts) by name.", parameters: obj({ name: str('the skill name') }, ['name']) };

/** the tools to offer this turn */
export function toolsFor(chat) {
  const pr = chat && chat.projectId ? projects.get(chat.projectId) : null;
  // without a project folder run_command still works (in the home folder, always asked first): fixing things on the computer
  const list = [...(pr && pr.folder ? FILE_TOOLS : D && D.pcCheck ? FILE_TOOLS.filter(t => t.name === 'run_command') : []), ...BROWSER_TOOLS, TASK_TOOL];
  if (D && D.pcCheck) list.push(PC_TOOL);
  if (plugins.skillList().length) list.push(SKILL_TOOL);
  return [...list, ...plugins.mcpTools()].slice(0, 80);
}

/** instructions for the system message when tools are on */
export function agentPrompt(chat) {
  const pr = chat && chat.projectId ? projects.get(chat.projectId) : null;
  let s = '[Working on the computer: you have tools that act on the person\'s computer through this app.';
  if (pr && pr.folder) {
    s += ` This chat is in the project "${pr.name}", folder ${pr.folder} (${D.platform === 'darwin' ? 'macOS' : 'Windows'}). Use list_files / find_files / search_files / read_file to look around before answering questions about it, read a file before you change it, use edit_file for changes (write_file for new files), and run_command for builds, tests and git. Keep changes small and focused; never delete or overwrite things the person didn't ask about. The person sees each edit and command and may have to approve it; if one is declined, don't retry it, ask what they want instead. When done, say briefly what you changed.`;
    if (pr.instructions) s += `\nProject instructions from the person (follow them):\n${String(pr.instructions).slice(0, 2500)}`;
  } else s += ' No folder is open in this chat, so you can\'t read or change files; if the person wants that, tell them to open a folder (the folder button under the message box, or the Files pane).';
  s += ' The Browser pane (browser_* tools) is a real browser beside the chat that the person can see: use it when they ask you to do something on a website or check a page interactively (for plain facts, search_web and read_webpage are quicker). Never enter passwords, payment details or personal data into web pages, and never buy, post or send anything without the person saying so in this chat.';
  if (D && D.pcCheck) s += ` You can also look after this computer itself (${D.platform === 'darwin' ? 'macOS' : 'Windows'}): when the person asks why it is slow, why memory/CPU/disk is high, why something crashes or the internet is bad, run pc_check (read-only, no approval; overview first, then the topic) and explain in plain words what you found, with numbers, what is normal (standby/cached memory counts as available; Task Manager's Processes tab hides most background processes) and what is worth changing, ordered by how much it helps. Name the programs. For a fix you can do with a command (closing or uninstalling a program, a startup entry, clearing temp files, resetting the network) explain it, then use run_command, which asks the person first; never delete their files or change security settings. For BIOS settings (XMP/EXPO, iGPU frame buffer), hardware or anything you can't do, give short step-by-step instructions instead.`;
  s += ' For a job with several steps keep a to-do list with update_tasks.]';
  const sk = plugins.skillsPrompt(); if (sk) s += '\n' + sk;
  return s;
}

// ── approvals: a card in the chat with Allow / Always / Deny ──
const allowed = new Map();   // chatId -> Set('edit' | 'run')
function needsAsk(chat, kind) {
  const pr = chat && chat.projectId ? projects.get(chat.projectId) : null;
  const mode = (pr && pr.mode) || 'ask';
  if (mode === 'all') return false;
  if (mode === 'edits' && kind === 'edit') return false;
  return !(allowed.get(chat.id) || new Set()).has(kind);
}
function ask(ui, kind, title, bodyHtml, signal) {
  return new Promise(res => {
    const card = el('div', 'approve', `<div class="ap-title"><span class="ms">${kind === 'run' ? 'terminal' : 'edit_document'}</span><span>${title}</span></div>${bodyHtml || ''}<div class="ap-actions"><button class="btn sm" data-v="yes">Allow</button><button class="btn ghost sm" data-v="always">${kind === 'run' ? 'Allow commands in this chat' : 'Allow edits in this chat'}</button><button class="btn danger sm" data-v="no">Deny</button></div>`);
    ui.place(card);
    const done = v => { card.querySelectorAll('button').forEach(b => { b.disabled = true; }); card.classList.add('answered', v === 'no' ? 'denied' : 'ok'); card.querySelector('.ap-actions').innerHTML = `<span class="muted">${v === 'no' ? 'Denied' : 'Allowed'}</span>`; res(v); };
    card.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => done(b.dataset.v)));
    if (signal) signal.addEventListener('abort', () => done('no'), { once: true });
    host.attention && host.attention();
  });
}
async function approve(ui, chat, kind, title, bodyHtml, signal) {
  if (!needsAsk(chat, kind)) return true;
  const v = await ask(ui, kind, title, bodyHtml, signal);
  if (v === 'always') { const s = allowed.get(chat.id) || new Set(); s.add(kind); allowed.set(chat.id, s); }
  return v !== 'no';
}

// ── running one call ──
function rootOf(chat) { const pr = chat && chat.projectId ? projects.get(chat.projectId) : null; return pr && pr.folder ? pr.folder : null; }
function pathFor(root, p) {
  if (!p) return root;
  const s = String(p).trim().replace(/^["']|["']$/g, '');
  return isAbs(s) ? s : join(root, s);
}
const shortPath = (root, p) => (root ? relTo(root, p) : p);
async function ensureBrowser() {
  if (!browserState.opened) return false;
  return true;
}

/**
 * Runs one tool call. ui: { place(node) } puts approval cards in the chat. Returns { content, card } where content goes to the model
 * and card = { icon, label, detail, ok, open } is how it shows in the chat.
 */
export async function run(call, chat, ui, signal) {
  let args = {}; try { args = JSON.parse(call.arguments || '{}') || {}; } catch { return { content: 'Error: the arguments were not valid JSON.', card: { icon: 'error', label: call.name, ok: false } }; }
  const root = rootOf(chat);
  const needRoot = () => { if (!root) throw new Error('No folder is open in this chat. Ask the person to open one.'); };
  try {
    switch (call.name) {
      case 'list_files': {
        needRoot(); const p = pathFor(root, args.path); const r = await D.fs.list(p);
        const lines = r.items.slice(0, 500).map(i => i.dir ? i.name + '/' : `${i.name} (${i.size} B)`);
        return { content: `${shortPath(root, r.path)}:\n` + (lines.join('\n') || '(empty)') + (r.items.length > 500 ? `\n…${r.items.length - 500} more` : ''), card: { icon: 'folder', label: 'Listed ' + (shortPath(root, r.path) === '.' ? 'the project folder' : shortPath(root, r.path)), ok: true, open: { pane: 'files' } } };
      }
      case 'read_file': {
        needRoot(); const p = pathFor(root, args.path); const r = await D.fs.read(p, 4000000);
        if (r.binary) return { content: 'That file is not text.', card: { icon: 'draft', label: 'Read ' + shortPath(root, p), ok: false } };
        const all = r.text.split('\n'); const from = Math.max(1, args.offset | 0 || 1), n = Math.min(2000, Math.max(1, args.limit | 0 || 800));
        const part = all.slice(from - 1, from - 1 + n).map((l, i) => String(from + i).padStart(5) + '\t' + l).join('\n');
        const more = from - 1 + n < all.length ? `\n…(${all.length - (from - 1 + n)} more lines; read on with offset ${from + n})` : '';
        return { content: cut(part + more), card: { icon: 'draft', label: 'Read ' + shortPath(root, p), detail: `${all.length} lines`, ok: true, open: { pane: 'files', path: p } } };
      }
      case 'write_file': case 'edit_file': {
        needRoot(); const p = pathFor(root, args.path);
        let before = null; try { const r = await D.fs.read(p, 4000000); before = r.binary ? null : r.text; } catch { before = null; }
        let after;
        if (call.name === 'write_file') after = String(args.content ?? '');
        else {
          if (before == null) return { content: `Error: ${args.path} does not exist (use write_file to create it).`, card: { icon: 'edit_document', label: 'Edit ' + shortPath(root, p), ok: false } };
          const oldT = String(args.old_text ?? ''), newT = String(args.new_text ?? '');
          if (!oldT) return { content: 'Error: old_text is empty.', card: { icon: 'edit_document', label: 'Edit ' + shortPath(root, p), ok: false } };
          let src = before, o = oldT;
          // tolerate CRLF files when the model wrote LF
          if (!src.includes(o) && src.includes('\r\n') && o.includes('\n')) o = o.replace(/\r?\n/g, '\r\n');
          const count = src.split(o).length - 1;
          if (!count) return { content: `Error: old_text was not found in ${args.path}. Read the file again and copy the text exactly.`, card: { icon: 'edit_document', label: 'Edit ' + shortPath(root, p), ok: false } };
          if (count > 1 && !args.replace_all) return { content: `Error: old_text appears ${count} times in ${args.path}. Include more surrounding text to make it unique, or set replace_all.`, card: { icon: 'edit_document', label: 'Edit ' + shortPath(root, p), ok: false } };
          const n = o !== oldT ? newT.replace(/\r?\n/g, '\r\n') : newT;
          after = args.replace_all ? src.split(o).join(n) : src.replace(o, () => n);
        }
        const d = lineDiff(before || '', after);
        const label = (before == null ? 'Create ' : 'Edit ') + shortPath(root, p);
        if (!(await approve(ui, chat, 'edit', esc(label) + ` <span class="plus">+${d.adds}</span> <span class="minus">-${d.dels}</span>`, diffHtml(d, 160), signal)))
          return { content: 'The person declined this change. Do not retry it; ask what they would like instead.', card: { icon: 'block', label: label + ' (declined)', ok: false } };
        await D.fs.write(p, after);
        changes.add(chat.id, { path: p, before, after, tool: call.name });
        emit('fileChanged', p);
        return { content: `${before == null ? 'Created' : 'Updated'} ${shortPath(root, p)} (+${d.adds} -${d.dels} lines).`, card: { icon: before == null ? 'note_add' : 'edit_document', label: (before == null ? 'Created ' : 'Edited ') + shortPath(root, p), detail: `+${d.adds} -${d.dels}`, ok: true, open: { pane: 'changes' } } };
      }
      case 'search_files': {
        needRoot(); const p = pathFor(root, args.path); const r = await D.fs.search(p, String(args.query || ''), 150);
        const lines = r.hits.map(h => `${shortPath(root, h.path)}:${h.line}: ${h.text}`);
        return { content: cut(lines.join('\n') || 'No matches.') + (r.more ? '\n…(more matches; narrow the search)' : ''), card: { icon: 'search', label: `Searched for "${String(args.query).slice(0, 40)}"`, detail: `${r.hits.length}${r.more ? '+' : ''} matches`, ok: true } };
      }
      case 'find_files': {
        needRoot(); const r = await D.fs.find(root, String(args.pattern || ''), 300);
        return { content: (r.files.join('\n') || 'No files match.') + (r.more ? '\n…(more; narrow the pattern)' : ''), card: { icon: 'manage_search', label: `Found files "${String(args.pattern).slice(0, 40)}"`, detail: `${r.files.length}${r.more ? '+' : ''}`, ok: true } };
      }
      case 'pc_check': {
        const topic = String(args.topic || 'overview');
        const r = await D.pcCheck(topic);
        return { content: cut((r.output || '(no output)').trim()), card: { icon: 'monitor_heart', label: 'Checked this computer' + (topic === 'overview' ? '' : ': ' + topic), ok: !r.timedOut, output: r.output } };
      }
      case 'run_command': {
        if (!root && !(D && D.pcCheck)) needRoot();
        const cmd = String(args.command || '').trim();
        if (!cmd) return { content: 'Error: empty command.', card: { icon: 'terminal', label: 'Command', ok: false } };
        const rec = addRun({ chatId: chat.id, command: cmd, status: 'pending', at: Date.now(), output: '' });
        if (!(await approve(ui, chat, 'run', 'Run a command', `<pre class="ap-cmd">${esc(cmd)}</pre><div class="muted">in ${esc(root || 'your home folder')}</div>`, signal))) {
          rec.status = 'denied'; emit('runs');
          return { content: 'The person declined to run this command. Do not retry it; ask what they would like instead.', card: { icon: 'block', label: 'Declined: ' + cmd.slice(0, 60), ok: false } };
        }
        rec.status = 'running'; emit('runs');
        const r = await D.run(root || '', cmd, Math.min(600, Math.max(1, args.timeout_seconds | 0 || 120)) * 1000);
        rec.status = r.code === 0 ? 'ok' : 'failed'; rec.code = r.code; rec.output = r.output; rec.at = Date.now(); emit('runs');
        const head = r.timedOut ? `Timed out after ${Math.round(r.ms / 1000)} s (killed).` : `Exit code ${r.code ?? '?'} (${(r.ms / 1000).toFixed(1)} s).`;
        return { content: cut(head + (r.cutChars ? ` The first ${r.cutChars} characters of output were cut.` : '') + '\n' + (r.output || '(no output)')), card: { icon: 'terminal', label: cmd.length > 70 ? cmd.slice(0, 70) + '…' : cmd, detail: r.timedOut ? 'timed out' : 'exit ' + (r.code ?? '?'), ok: r.code === 0, output: r.output, open: { pane: 'tasks' } } };
      }
      case 'browser_open': {
        openPane('browser');
        const b = paneApi('browser');
        await b.open(String(args.url || ''));
        await new Promise(r => setTimeout(r, 1800));
        const snap = await D.browser.act('snapshot', [{ textLimit: 3500 }]).catch(e => String(e));
        return { content: cut(snap, 12000), card: { icon: 'language', label: 'Opened ' + (browserState.url || args.url).replace(/^https?:\/\//, '').slice(0, 60), ok: true, open: { pane: 'browser' } } };
      }
      case 'browser_read': case 'browser_click': case 'browser_type': case 'browser_press': case 'browser_scroll': case 'browser_back': {
        if (!(await ensureBrowser())) return { content: 'The Browser pane has no page open. Use browser_open first.', card: { icon: 'language', label: call.name.replace('browser_', 'Browser: '), ok: false } };
        openPane('browser');
        let out, label;
        if (call.name === 'browser_read') { out = await D.browser.act('snapshot', [{ query: args.query || undefined, textLimit: 4500 }]); label = 'Looked at the page'; }
        else if (call.name === 'browser_back') { D.browser.go('back'); await new Promise(r => setTimeout(r, 1500)); out = await D.browser.act('snapshot', [{ textLimit: 2500 }]); label = 'Went back'; }
        else {
          const r = call.name === 'browser_click' ? await D.browser.act('click', [args.ref | 0])
            : call.name === 'browser_type' ? await D.browser.act('type', [args.ref | 0, String(args.text ?? ''), !!args.submit, false])
            : call.name === 'browser_press' ? await D.browser.act('press', [String(args.key || 'Enter')])
            : await D.browser.act('scroll', [args.direction || 'down']);
          label = call.name === 'browser_click' ? `Clicked [${args.ref}]` : call.name === 'browser_type' ? `Typed into [${args.ref}]` : call.name === 'browser_press' ? 'Pressed ' + args.key : 'Scrolled ' + (args.direction || 'down');
          await new Promise(res => setTimeout(res, 1200));
          const snap = await D.browser.act('snapshot', [{ textLimit: 2500 }]).catch(() => '');
          out = (typeof r === 'string' ? r : JSON.stringify(r)) + '\n\nNow:\n' + snap;
        }
        return { content: cut(String(out), 12000), card: { icon: 'language', label, ok: true, open: { pane: 'browser' } } };
      }
      case 'update_tasks': {
        const list = (Array.isArray(args.tasks) ? args.tasks : []).slice(0, 40).map(t => ({ text: String(t.text || '').slice(0, 200), status: ['pending', 'in_progress', 'done'].includes(t.status) ? t.status : 'pending' }));
        chat.todo = list; host.save(); emit('tasks');
        const done = list.filter(t => t.status === 'done').length;
        return { content: 'To-do list updated.', card: { icon: 'checklist', label: 'Updated the to-do list', detail: `${done}/${list.length} done`, ok: true, open: { pane: 'tasks' } } };
      }
      case 'use_skill': {
        const t = await plugins.loadSkill(String(args.name || ''));
        return { content: cut(t, 22000), card: { icon: 'auto_awesome', label: 'Used the skill ' + String(args.name).slice(0, 40), ok: !t.startsWith('No skill') } };
      }
      default:
        if (plugins.isMcpTool(call.name)) {
          const t = await plugins.callMcp(call.name, args);
          return { content: cut(t, 22000), card: { icon: 'extension', label: call.name.replace(/^mcp__/, '').replace(/__/, ': '), ok: !t.startsWith('The tool reported an error'), detail: '' } };
        }
        return { content: 'Error: unknown tool ' + call.name, card: { icon: 'error', label: call.name, ok: false } };
    }
  } catch (e) {
    const msg = String((e && e.message) || e);
    return { content: 'Error: ' + msg, card: { icon: 'error', label: (call.name || 'tool') + ' failed', detail: msg.slice(0, 120), ok: false } };
  }
}

/** a tool step as it shows in the chat (also used to draw saved chats) */
export function cardEl(card) {
  const c = el('div', 'tool-step' + (card.ok === false ? ' bad' : ''), `<span class="ms">${esc(card.icon || 'build')}</span><span class="lbl"></span>${card.detail ? `<span class="det"></span>` : ''}${card.output != null ? '<span class="ms caret">expand_more</span>' : ''}`);
  c.querySelector('.lbl').textContent = card.label || '';
  if (card.detail) c.querySelector('.det').textContent = card.detail;
  if (card.output != null) {
    const pre = el('pre', 'tool-out'); pre.textContent = String(card.output).slice(-6000) || '(no output)';
    c.addEventListener('click', e => { if (!e.target.closest('a')) { c.classList.toggle('open'); if (c.classList.contains('open')) c.after(pre); else pre.remove(); } });
  } else if (card.open) {
    c.classList.add('link'); c.title = 'Open';
    c.addEventListener('click', () => openPane(card.open.pane, card.open.path ? { path: card.open.path } : null));
  }
  return c;
}

export { MODES, runs, baseName, curProject };

/** what a step says while it runs */
export function pendingLabel(call) {
  let a = {}; try { a = JSON.parse(call.arguments || '{}') || {}; } catch {}
  const f = v => String(v || '').slice(0, 60);
  switch (call.name) {
    case 'list_files': return 'Listing ' + (f(a.path) || 'the folder');
    case 'read_file': return 'Reading ' + f(a.path);
    case 'write_file': return 'Writing ' + f(a.path);
    case 'edit_file': return 'Editing ' + f(a.path);
    case 'search_files': return `Searching for "${f(a.query)}"`;
    case 'find_files': return `Finding "${f(a.pattern)}"`;
    case 'run_command': return 'Running ' + f(a.command);
    case 'pc_check': return 'Checking this computer' + (a.topic && a.topic !== 'overview' ? ': ' + f(a.topic) : '');
    case 'browser_open': return 'Opening ' + f(a.url);
    case 'update_tasks': return 'Updating the to-do list';
    case 'use_skill': return 'Loading the skill ' + f(a.name);
    default: return call.name.startsWith('browser_') ? 'Using the browser' : call.name.startsWith('mcp__') ? 'Using ' + call.name.replace(/^mcp__/, '').replace(/__/, ': ') : 'Working…';
  }
}
/** the small copy of a card kept in the chat (chats sync to the account, so outputs are cut short) */
export function storedCard(c) {
  const o = { icon: c.icon, label: String(c.label || '').slice(0, 160), ok: c.ok !== false };
  if (c.detail) o.detail = String(c.detail).slice(0, 120);
  if (c.open) o.open = c.open;
  if (c.output != null) o.output = String(c.output).slice(-2000);
  return o;
}
