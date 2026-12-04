// Scheduled tasks for epic AI: a daily brief ("every morning give me the weather and top news") and watchers ("check this page every day and tell me
// if the price drops"). The model creates them with the tools below while chatting; the hourly cron (runDueTasks) runs the ones that are due, with the
// same web tools, and the answer lands in the person's inbox (GET /api/inbox) which the web page and the Android app show (the app also notifies).
// Limits: 2 tasks per person (oeper+ and owners: 10), a task runs at most once every 3 hours, and every run is counted against the person's daily tokens
// and the shared pool like a chat, so nothing runs for someone who is out of allowance.

export const TASK_LIMITS = { free: 2, plus: 10 };
const MIN_EVERY_H = 3;

export const TASK_TOOLS = [
  {
    name: 'schedule_task',
    description: "Set up something epic AI does on its own later and puts in the user's inbox. Use it when they ask for something recurring or for you to watch/check something over time: a morning/daily brief, 'tell me when X changes', 'check this page every day', 'remind me with the news every evening'. kind 'brief' = once a day at a local time (time_local like '07:30'); kind 'watch' = every N hours (every_hours, at least 3). instruction = a complete, self-contained instruction for your future self (what to look up, which URL, what counts as worth telling them, which city/currency); for a watch end it with: if nothing worth reporting has changed, answer exactly NOCHANGE. Confirm to the user what you set up, when, and that results appear in their inbox (the bell in the app / on the page).",
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['brief', 'watch'] },
        title: { type: 'string', description: 'A short name, e.g. "Morning brief" or "Price of the X laptop"' },
        instruction: { type: 'string', description: 'Everything your future self needs, self-contained' },
        time_local: { type: 'string', description: "For kind 'brief': the local time of day, HH:MM (24h)" },
        every_hours: { type: 'number', description: "For kind 'watch': how many hours between checks (3 to 168)" },
      },
      required: ['kind', 'title', 'instruction'],
    },
  },
  { name: 'list_tasks', description: "List the user's scheduled tasks (id, title, when). Use it before cancelling, or when they ask what you are doing for them.", parameters: { type: 'object', properties: {} } },
  { name: 'cancel_task', description: 'Stop one of the user\'s scheduled tasks by its id (from list_tasks).', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
];

/** Hours (0-23) the given time zone is ahead of UTC at this moment, e.g. Asia/Kuala_Lumpur = 8. Unknown zone = 0. */
function tzOffsetHours(tz) {
  try {
    const now = new Date();
    const local = new Date(now.toLocaleString('en-US', { timeZone: tz }));
    const utc = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
    return Math.round((local - utc) / 3600_000);
  } catch { return 0; }
}
const DAY = 86400_000;
/** The next UTC moment (ms) at which a daily task fires: the next time the clock reads atHour (UTC) on the hour. */
function nextDaily(atHour, now) {
  const d = new Date(now); d.setUTCMinutes(0, 0, 0); d.setUTCHours(atHour);
  let t = d.getTime(); if (t <= now) t += DAY;
  return t;
}

/** Runs one of the three tools for a signed-in person. `plan` 'plus' also covers owners. Always returns a JSON string for the model. */
export async function runTaskTool(name, args, ledger, who, plan, region) {
  if (!who || !who.email) return JSON.stringify({ error: 'The user must be signed in to use scheduled tasks.' });
  try {
    if (name === 'list_tasks') {
      const rows = await ledger.taskList(who.email);
      return JSON.stringify({ tasks: rows.map(r => ({ id: r.id, title: r.title, kind: r.kind, instruction: String(r.instruction).slice(0, 200), when: r.kind === 'brief' ? `daily at ${String(r.at_hour).padStart(2, '0')}:00 UTC` : `every ${r.every_h} hours`, runs: r.runs })) });
    }
    if (name === 'cancel_task') {
      const ok = await ledger.taskDelete(who.email, String(args.id || ''));
      return JSON.stringify(ok ? { ok: true } : { error: 'No task with that id.' });
    }
    if (name === 'schedule_task') {
      const kind = args.kind === 'watch' ? 'watch' : 'brief';
      const instruction = String(args.instruction || '').trim().slice(0, 1200);
      if (instruction.length < 8) return JSON.stringify({ error: 'Give a complete instruction.' });
      const now = Date.now();
      let everyH = 24, atHour = null, nextRun;
      if (kind === 'brief') {
        const m = String(args.time_local || '07:00').match(/^(\d{1,2})/);
        const localH = Math.min(23, Math.max(0, m ? Number(m[1]) : 7));
        atHour = ((localH - tzOffsetHours(region && region.tz)) % 24 + 24) % 24;
        nextRun = nextDaily(atHour, now);
      } else {
        everyH = Math.min(168, Math.max(MIN_EVERY_H, Math.round(Number(args.every_hours) || 24)));
        nextRun = now;   // first check at the next hourly run
      }
      const r = await ledger.taskCreate(who.email, { kind, title: String(args.title || 'Task').slice(0, 80), instruction, everyH, atHour, nextRun }, plan === 'plus' ? TASK_LIMITS.plus : TASK_LIMITS.free);
      if (!r.ok) return JSON.stringify({ error: `The user already has ${r.max} tasks, the most their plan allows. Offer to cancel one first (list_tasks).` });
      return JSON.stringify({ ok: true, id: r.id, note: kind === 'brief' ? `Will run every day around ${String(args.time_local || '07:00')} their local time (±1 hour).` : `Will check every ${everyH} hours, first check within the hour.` });
    }
  } catch (err) { return JSON.stringify({ error: 'Could not do that: ' + (err && err.message) }); }
  return JSON.stringify({ error: 'unknown tool' });
}

async function sha(text) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...b].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Runs up to `max` due tasks. deps = { model:{id,rates}, tools:[{name,description,parameters}], fns:{name: async (args, env) => string},
 * ownerEmails:[...], today: string } — passed in by index.js so this file has no import cycle.
 */
// Cost caps: one run may use at most RUN_TOKEN_CAP tokens (after that the model must answer without more tool calls), and tasks
// stop for the day once the person has used TASK_SHARE of their daily tokens, so scheduled work never eats the allowance they chat with.
const RUN_TOKEN_CAP = 24000;
const TASK_SHARE = 0.75;

export async function runDueTasks(env, ledger, deps, max = 8) {
  const now = Date.now();
  const due = await ledger.taskDue(now, max);
  for (const t of due) {
    // always move the task on first, so a failing task can never run every hour
    const next = t.kind === 'brief' ? nextDaily(t.at_hour, now) : now + t.every_h * 3600_000;
    try {
      const owner = deps.ownerEmails.includes(t.email);
      if (!owner) {
        const c = await ledger.check(t.email, 'task', false);
        const nearlyOut = c.ok && c.limit > 0 && (c.bonus || 0) <= 0 && c.used >= c.limit * TASK_SHARE;
        if (!c.ok || nearlyOut) {
          // a daily brief that silently never arrives is confusing: say once why it was skipped
          if (t.kind === 'brief') await ledger.inboxAdd(t.email, t.id, t.title, "Skipped today's run: you've used most of today's epic AI allowance, so the rest is kept for your chats. It runs again tomorrow.");
          await ledger.taskDone(t.id, next, t.last_hash); continue;
        }
      }
      const sys = `You are epic AI running a scheduled task for the user while they are away. Today is ${deps.today} (UTC). Do the task now with your tools (search_web, read_webpage) when you need facts; never guess. Write the result as a short, friendly message the user will read in their inbox: plain text or light markdown, no questions back. ` +
        (t.kind === 'watch' ? 'If nothing worth reporting has changed or been found, answer exactly NOCHANGE and nothing else.' : 'Keep it to what they asked for.');
      let messages = [{ role: 'system', content: sys }, { role: 'user', content: t.instruction }];
      let tokensIn = 0, tokensOut = 0, answer = '';
      for (let round = 0; round < 4; round++) {
        const last = round === 3 || tokensIn + tokensOut > RUN_TOKEN_CAP;
        const out = await env.AI.run(deps.model.id, last ? { messages, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false } } : { messages, tools: deps.tools, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false } });
        const msg = out && (out.choices ? out.choices[0].message : null);
        if (out && out.usage) { tokensIn += out.usage.prompt_tokens || 0; tokensOut += out.usage.completion_tokens || 0; }
        const calls = msg && msg.tool_calls;
        if (calls && calls.length && !last) {
          messages = [...messages, { role: 'assistant', content: msg.content || '', tool_calls: calls }];
          for (const c of calls) {
            let a = {}; try { a = typeof c.function.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : (c.function.arguments || {}); } catch {}
            const fn = deps.fns[c.function.name]; let res;
            try { res = fn ? await fn(a, env, {}) : JSON.stringify({ error: 'unknown tool' }); } catch (e) { res = JSON.stringify({ error: String(e && e.message) }); }
            messages.push({ role: 'tool', tool_call_id: c.id, name: c.function.name, content: String(res).slice(0, 12000) });
          }
          continue;
        }
        answer = String((msg && msg.content) || (out && out.response) || '').trim();
        break;
      }
      if (!owner && (tokensIn || tokensOut)) await ledger.record(t.email, 'task', tokensIn, tokensOut, deps.model.rates);
      const h = await sha(answer);
      const quiet = !answer || /^NOCHANGE\b/i.test(answer) || (t.kind === 'watch' && h === t.last_hash);
      if (!quiet) await ledger.inboxAdd(t.email, t.id, t.title, answer);
      await ledger.taskDone(t.id, next, quiet && /^NOCHANGE\b/i.test(answer) ? t.last_hash : h);
    } catch (err) {
      console.log('task failed', t.id, err && err.message);
      try { await ledger.taskDone(t.id, next, t.last_hash); } catch {}
    }
  }
  return due.length;
}
