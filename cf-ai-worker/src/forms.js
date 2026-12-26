// oneForm (one-src/oneform + oeper.dev/form): every form its owner makes, and the answers people send.
// Forms live here, not in the browser: the editor saves its draft as you work, and once published the public copy follows it.
// Anyone with the link can fill a published form in. Answer keys never leave the worker (except to the form's owner).
// Storage is the Ledger's SQL tables `forms` and `formres` (ledger.js).

export const FORM_LIMITS = { forms: 200, draftChars: 360000, items: 100, options: 100, defChars: 120000, answerChars: 30000, responses: 5000, bytes: 10 * 1024 * 1024 };

export const TYPES = ['short', 'long', 'choice', 'checks', 'dropdown', 'scale', 'rating', 'grid', 'checkgrid', 'date', 'time', 'title', 'page'];
const ASKS = t => t !== 'title' && t !== 'page';
const ID = /^[A-Za-z0-9_-]{1,24}$/;
export const FORM_ID = /^[A-Za-z0-9_-]{8,24}$/;

const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const list = (v, max, len) => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, len).trim()).filter(Boolean))].slice(0, max);

/** A form as sent by the app, kept to what oneForm knows. null when there is nothing to publish or it is too big. */
export function cleanForm(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  const s = raw.settings || {};
  const seen = new Set();
  const items = [];
  for (const it of raw.items.slice(0, FORM_LIMITS.items)) {
    if (!it || !TYPES.includes(it.type) || typeof it.id !== 'string' || !ID.test(it.id) || seen.has(it.id)) continue;
    seen.add(it.id);
    const out = { id: it.id, type: it.type, title: str(it.title, 500), desc: str(it.desc, 2000) };
    if (ASKS(it.type)) out.required = !!it.required;
    if (['choice', 'checks', 'dropdown'].includes(it.type)) {
      out.options = list(it.options, FORM_LIMITS.options, 300);
      if (!out.options.length) out.options = ['Option 1'];
      out.other = !!it.other && it.type !== 'dropdown';
      out.shuffle = !!it.shuffle;
    }
    if (it.type === 'grid' || it.type === 'checkgrid') {
      out.rows = list(it.rows, 30, 200);
      out.cols = list(it.cols, 15, 100);
      if (!out.rows.length) out.rows = ['Row 1'];
      if (!out.cols.length) out.cols = ['Column 1'];
    }
    if (it.type === 'scale') Object.assign(out, { min: int(it.min, 0, 1, 1), max: int(it.max, 2, 10, 5), minLabel: str(it.minLabel, 100), maxLabel: str(it.maxLabel, 100) });
    if (it.type === 'rating') out.max = int(it.max, 3, 10, 5);
    if (it.type === 'short') out.validate = ['email', 'number', 'url'].includes(it.validate) ? it.validate : '';
    if (['choice', 'checks', 'dropdown', 'short'].includes(it.type)) {
      out.points = int(it.points, 0, 100, 0);
      out.answer = list(it.answer, FORM_LIMITS.options, 300);
    }
    items.push(out);
  }
  const def = {
    v: 1,
    title: str(raw.title, 200).trim() || 'Untitled form',
    desc: str(raw.desc, 4000),
    accent: /^#[0-9a-f]{6}$/i.test(raw.accent) ? raw.accent : '#673ab7',
    items,
    settings: {
      collectEmail: !!s.collectEmail, oneResponse: !!s.oneResponse, progress: !!s.progress, shuffle: !!s.shuffle,
      another: s.another !== false, quiz: !!s.quiz, showScore: s.showScore !== false, showAnswers: !!s.showAnswers,
      confirm: str(s.confirm, 1000).trim() || 'Your response has been recorded.',
    },
  };
  if (!items.some(i => ASKS(i.type))) return null;
  return JSON.stringify(def).length > FORM_LIMITS.defChars ? null : def;
}

/** What someone filling the form is sent: everything but the answer key. */
export function publicForm(def) {
  return { ...def, items: def.items.map(i => { const { answer, points, ...rest } = i; return def.settings.quiz && points ? { ...rest, points } : rest; }) };
}

const blankValue = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

/** Checks what someone sent against the form. { ok, answers } or { ok:false, error, item }. */
export function checkAnswers(def, raw) {
  const answers = {};
  const given = raw && typeof raw === 'object' ? raw : {};
  for (const it of def.items) {
    if (!ASKS(it.type)) continue;
    const bad = what => ({ ok: false, item: it.id, error: `“${(it.title || 'A question').slice(0, 80)}” ${what}` });
    const v = Object.prototype.hasOwnProperty.call(given, it.id) ? given[it.id] : undefined;
    if (blankValue(v)) { if (it.required) return bad('needs an answer.'); continue; }
    if (it.type === 'short' || it.type === 'long') {
      if (typeof v !== 'string') return bad('has an answer that is not text.');
      const t = v.slice(0, it.type === 'long' ? 5000 : 1000).trim();
      if (!t) { if (it.required) return bad('needs an answer.'); continue; }
      if (it.validate === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return bad('needs an email address.');
      if (it.validate === 'number' && !Number.isFinite(Number(t))) return bad('needs a number.');
      if (it.validate === 'url' && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(t)) return bad('needs a web address starting with http.');
      answers[it.id] = t;
    } else if (it.type === 'choice' || it.type === 'dropdown') {
      if (typeof v !== 'string' || (!it.options.includes(v) && !it.other)) return bad('has a choice that is not on the list.');
      answers[it.id] = v.slice(0, 500);
    } else if (it.type === 'checks') {
      if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) return bad('has choices that are not on the list.');
      const picked = [...new Set(v.map(x => x.slice(0, 500)))].filter(Boolean);
      const own = picked.filter(x => !it.options.includes(x));
      if (own.length > (it.other ? 1 : 0)) return bad('has choices that are not on the list.');
      if (!picked.length) { if (it.required) return bad('needs an answer.'); continue; }
      answers[it.id] = picked;
    } else if (it.type === 'scale' || it.type === 'rating') {
      const n = Number(v), lo = it.type === 'scale' ? it.min : 1;
      if (!Number.isInteger(n) || n < lo || n > it.max) return bad('has a value outside its scale.');
      answers[it.id] = n;
    } else if (it.type === 'grid' || it.type === 'checkgrid') {
      if (typeof v !== 'object' || Array.isArray(v)) return bad('has an answer that does not fit the grid.');
      const out = {};
      for (let r = 0; r < it.rows.length; r++) {
        const x = v[r];
        if (blankValue(x)) { if (it.required) return bad('needs an answer in every row.'); continue; }
        if (it.type === 'grid') { if (!it.cols.includes(x)) return bad('has an answer that does not fit the grid.'); out[r] = x; }
        else { if (!Array.isArray(x) || x.some(c => !it.cols.includes(c))) return bad('has an answer that does not fit the grid.'); out[r] = [...new Set(x)]; }
      }
      if (Object.keys(out).length) answers[it.id] = out;
    } else if (it.type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad('needs a date.');
      answers[it.id] = v;
    } else if (it.type === 'time') {
      if (!/^\d{2}:\d{2}$/.test(v)) return bad('needs a time.');
      answers[it.id] = v;
    }
  }
  if (!Object.keys(answers).length) return { ok: false, error: 'Answer at least one question first.' };
  return { ok: true, answers };
}

/** Marks a quiz. Only questions with points and a key count. { score, max, marks:[{id, ok, points}] } */
export function grade(def, answers) {
  const marks = [];
  let score = 0, max = 0;
  const norm = s => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
  for (const it of def.items) {
    if (!it.points || !it.answer || !it.answer.length) continue;
    max += it.points;
    const v = answers[it.id];
    let ok = false;
    if (v !== undefined) {
      if (it.type === 'checks') ok = v.length === it.answer.length && v.every(x => it.answer.includes(x));
      else if (it.type === 'short') ok = it.answer.some(a => norm(a) === norm(v));
      else ok = it.answer.includes(v);
    }
    if (ok) score += it.points;
    marks.push({ id: it.id, ok, points: it.points });
  }
  return { score, max, marks };
}

const sha = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

// A whole class can sit behind one address, so the limit is generous; it only stops a script filling a form.
const sent = new Map();
function tooFast(key, now = Date.now()) {
  const recent = (sent.get(key) || []).filter(t => now - t < 600000);
  if (recent.length >= 60) { sent.set(key, recent); return true; }
  recent.push(now);
  sent.set(key, recent);
  if (sent.size > 2000) sent.clear();
  return false;
}

async function body(request, max) {
  const text = await request.text();
  if (text.length > max) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** Routes under /api/forms. d = { userFromRequest, ledger, isOwner, json } */
export async function handleForms(request, env, url, d) {
  const json = (data, status) => d.json(data, status || 200, request);
  const parts = url.pathname.split('/').slice(3); // after /api/forms
  const [id, what, rid] = parts;
  const method = request.method;
  const led = d.ledger(env);
  const user = await d.userFromRequest(request, env);
  if (id !== undefined && !FORM_ID.test(id)) return json({ error: 'There is no such form.' }, 404);

  // ── anyone with the link ──
  if (id && !what && method === 'GET') {
    const row = await led.formGet(id);
    if (!row || !row.published) return json({ error: 'This form does not exist any more.' }, 404);
    const def = JSON.parse(row.def);
    if (!row.open) return json({ id, open: false, title: def.title, accent: def.accent });
    return json({ id, open: true, form: publicForm(def), mine: !!user && user.email === row.owner });
  }
  if (id && what === 'respond' && method === 'POST') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (tooFast(id + ':' + ip)) return json({ error: 'Too many answers from this network. Try again in a few minutes.' }, 429);
    const row = await led.formGet(id);
    if (!row || !row.published) return json({ error: 'This form does not exist any more.' }, 404);
    if (!row.open) return json({ error: 'This form is not accepting responses.' }, 403);
    const def = JSON.parse(row.def);
    const needs = def.settings.collectEmail || def.settings.oneResponse;
    if (needs && !user) return json({ error: 'Sign in to answer this form.', signIn: true }, 401);
    const b = await body(request, FORM_LIMITS.answerChars);
    if (!b) return json({ error: 'That response is too long.' }, 413);
    const checked = checkAnswers(def, b.answers);
    if (!checked.ok) return json({ error: checked.error, item: checked.item }, 400);
    const marked = def.settings.quiz ? grade(def, checked.answers) : null;
    const r = await led.formAnswer(id, {
      // who answered is kept as a fingerprint just to allow one answer each; the address itself only when the form says it collects it
      who: def.settings.oneResponse ? await sha(id + ':' + user.email) : '',
      email: def.settings.collectEmail ? user.email : '',
      body: JSON.stringify(checked.answers),
      score: marked ? marked.score : null, max: marked ? marked.max : null,
    }, def.settings.oneResponse, FORM_LIMITS.responses, FORM_LIMITS.bytes);
    if (!r.ok) {
      const why = { twice: ['You have already answered this form.', 409], full: ['This form cannot take any more responses.', 403], closed: ['This form is not accepting responses.', 403], gone: ['This form does not exist any more.', 404] }[r.reason];
      return json({ error: why[0] }, why[1]);
    }
    const out = { ok: true, message: def.settings.confirm, another: def.settings.another && !def.settings.oneResponse };
    if (marked && def.settings.showScore) {
      out.score = marked.score; out.max = marked.max;
      out.marks = marked.marks.map(m => (def.settings.showAnswers ? { ...m, answer: def.items.find(i => i.id === m.id).answer } : m));
    }
    return json(out);
  }

  // ── the form's owner ──
  if (!user) return json({ error: 'Sign in first.' }, 401);
  if (!id && method === 'GET') return json({ forms: await led.formList(user.email) });
  const any = d.isOwner(user);
  const no = () => json({ error: 'This form does not exist, or it is not yours.' }, 404);

  // saving from the editor. `base` is the version the editor started from, so two devices cannot silently overwrite each other
  if (id && !what && method === 'PUT') {
    const b = await body(request, FORM_LIMITS.draftChars);
    if (!b) return json({ error: 'This form is too big to save. Remove some text or options.' }, 413);
    const doc = b.doc;
    if (!doc || typeof doc !== 'object' || !doc.form || typeof doc.form !== 'object' || !Array.isArray(doc.form.items)) return json({ error: 'That is not a form.' }, 400);
    // `out` = the form as people should see it (the editor numbers empty options there); the draft keeps what was typed
    const def = cleanForm(b.out || doc.form);
    if (b.publish && !def) return json({ error: 'Add at least one question first (and keep the form a reasonable size).' }, 400);
    const title = (doc.named && str(doc.title, 200).trim()) || str(doc.form.title, 200).trim() || 'Untitled form';
    const r = await led.formDraftSave(user.email, id, {
      title,
      draft: JSON.stringify({ title, named: !!doc.named, form: doc.form }),
      def: def ? JSON.stringify(def) : '',
      questions: doc.form.items.filter(i => i && ASKS(i.type)).length,
      publish: !!b.publish,
      base: Number(b.base) || 0,
    }, FORM_LIMITS.forms);
    if (!r.ok) {
      if (r.reason === 'gone') return json({ error: 'This form was deleted on another device.' }, 410);
      if (r.reason === 'conflict') return json({ error: 'This form was changed on another device.', updated: r.updated }, 409);
      if (r.reason === 'limit') return json({ error: `You have ${FORM_LIMITS.forms} forms already. Delete one first.` }, 429);
      return no();
    }
    return json({ id, updated: r.updated, published: r.published, open: r.open, live: r.live, count: r.count, url: r.published ? 'https://oeper.dev/form?f=' + id : undefined });
  }
  if (id && what === 'draft' && method === 'GET') {
    const r = await led.formDraft(user.email, id);
    if (!r) return no();
    const doc = r.draft ? JSON.parse(r.draft) : { title: r.title, named: false, form: JSON.parse(r.def) };
    return json({ id, ...doc, created: r.created, updated: r.updated, published: !!r.published, open: !!r.open, count: r.count, live: !!r.published && !!cleanForm(doc.form) });
  }
  if (id && what === 'unpublish' && method === 'POST') return (await led.formUnpublish(user.email, id)) ? json({ ok: true }) : no();
  if (id && what === 'open' && method === 'POST') {
    const b = await body(request, 200);
    return (await led.formOpen(user.email, id, !!(b && b.open))) ? json({ ok: true, open: !!(b && b.open) }) : no();
  }
  if (id && !what && method === 'DELETE') return (await led.formRemove(user.email, id, any)) ? json({ ok: true }) : no();
  if (id && what === 'responses' && !rid && method === 'GET') {
    const offset = int(url.searchParams.get('offset'), 0, FORM_LIMITS.responses, 0);
    const r = await led.formResponses(user.email, id, offset);
    if (!r) return no();
    if (!r.def) return json({ error: 'This form is not published.' }, 404);
    return json({ form: JSON.parse(r.def), open: r.open, count: r.count, responses: r.rows.map(x => ({ id: x.id, at: x.at, email: x.email || undefined, score: x.score ?? undefined, max: x.max ?? undefined, answers: JSON.parse(x.body) })) });
  }
  if (id && what === 'responses' && method === 'DELETE') return (await led.formResponsesDelete(user.email, id, rid || '')) ? json({ ok: true }) : no();
  return json({ error: 'Not found' }, 404);
}
