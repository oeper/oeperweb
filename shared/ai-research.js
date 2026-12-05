// Deep research for epic AI (oeper+ and owners). The worker answers one short step per request (POST /api/research), this drives them:
// plan -> gather (search + read the top pages, 2 at a time) -> refine (up to 2 follow-up searches) -> write (streamed report).
// The Sources list is added here from the real URLs, so the model can never invent a link.
// Shared by ai.html and the desktop app (desktop/epicai/app/ai-research.js is a copy: keep them identical). Bump ?v= where it is imported.

const MAX_GATHER = 8;

async function step(base, token, body, signal) {
  const res = await fetch(base + '/api/research', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  if (!res.ok) {
    let j = {}; try { j = await res.json(); } catch {}
    const e = new Error(j.error || `Deep research failed (${res.status}).`); e.status = res.status; e.plus = !!j.plus; e.signin = !!j.signin; throw e;
  }
  return res;
}

/** Turns the finished notes into the "## Sources" list: only the sources the report cites (all of them when it cites none). */
export function sourcesBlock(report, sources) {
  const cited = new Set([...String(report).matchAll(/\[(\d{1,2})\]/g)].map(m => Number(m[1])));
  const list = sources.filter(s => cited.has(s.n));
  const use = list.length ? list : sources;
  if (!use.length) return '';
  const esc = t => String(t || '').replace(/[\[\]\r\n]+/g, ' ').trim().slice(0, 140);
  return '\n\n## Sources\n' + use.map(s => `[${s.n}] [${esc(s.title) || s.url}](${s.url})`).join('  \n');
}

/**
 * @param {{ base:string, token:string, question:string, context?:string, model?:string, signal?:AbortSignal,
 *           onPlan?:(plan)=>void, onProgress?:(p:{phase:string, done:number, total:number, sources:number})=>void, onReport?:(text:string)=>void }} o
 * @returns {Promise<{ report:string, sources:object[], title:string }>} report already ends with the Sources list
 */
export async function runResearch(o) {
  const { base, token, question, signal } = o;
  const plan = await (await step(base, token, { step: 'plan', question, context: o.context }, signal)).json();
  o.onPlan && o.onPlan(plan);

  const sources = [], seen = new Set(), found = [];
  const norm = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase(); } catch { return u; } };
  const queue = plan.steps.flatMap(s => s.queries).slice(0, MAX_GATHER);
  let done = 0, total = queue.length;
  const progress = phase => o.onProgress && o.onProgress({ phase, done, total, sources: sources.length });
  const runQueries = async list => {
    for (let i = 0; i < list.length; i += 2) {
      progress('gather');
      await Promise.all(list.slice(i, i + 2).map(async q => {
        try {
          const g = await (await step(base, token, { step: 'gather', query: q, skip: [...seen] }, signal)).json();
          for (const s of g.sources || []) {
            const k = norm(s.url);
            if (seen.has(k)) continue;
            seen.add(k); sources.push({ n: sources.length + 1, title: s.title, url: s.url, text: s.text }); found.push(s.title);
          }
        } catch (e) { if (e.name === 'AbortError' || e.plus || e.signin || e.status === 429) throw e; /* one search failing must not stop the run */ }
        done++; progress('gather');
      }));
    }
  };
  await runQueries(queue);

  if (queue.length < MAX_GATHER && sources.length) {
    progress('refine');
    try {
      const r = await (await step(base, token, { step: 'refine', question, found: found.slice(0, 20) }, signal)).json();
      const extra = (r.queries || []).slice(0, MAX_GATHER - queue.length);
      total += extra.length;
      await runQueries(extra);
    } catch (e) { if (e.name === 'AbortError') throw e; }
  }
  if (!sources.length) throw new Error("I couldn't find any readable sources for that. Try rephrasing the question.");

  progress('write');
  const res = await step(base, token, { step: 'write', question, model: o.model, notes: sources }, signal);
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', report = '';
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const p = t.slice(5).trim();
      if (!p || p === '[DONE]') continue;
      try { const d = JSON.parse(p).choices?.[0]?.delta; if (d && typeof d.content === 'string') { report += d.content; o.onReport && o.onReport(report.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')); } } catch {}
    }
  }
  report = report.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (report.length < 80) throw new Error('The report came back empty. Try again in a moment.');
  report += sourcesBlock(report, sources);
  return { report, sources, title: plan.title };
}
