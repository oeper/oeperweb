// /compare <question>: asks two (or more) of the models you can use the same question at once and shows the answers side by side, with how long each took.
// Each answer is a normal counted message (it uses your allowance like any chat). Pure DOM, styled inline so it works on ai.html, the desktop app and share-free pages.

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const strip = t => String(t || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

/** The models this person may use right now ({key,label}), Gemma first. Locked (oeper+) ones are left out. */
export async function usableModels(endpoint, getToken) {
  try {
    const tok = getToken ? await getToken() : null;
    const res = await fetch(endpoint + '/api/models', tok ? { headers: { Authorization: 'Bearer ' + tok } } : undefined);
    if (!res.ok) return [];
    const d = await res.json();
    const list = (d.models || []).filter(m => !m.locked).map(m => ({ key: m.key, label: m.label }));
    return list.sort((a, b) => (a.key === 'gemma' ? -1 : 0) - (b.key === 'gemma' ? -1 : 0));
  } catch { return []; }
}

async function streamOne({ endpoint, token, question, key, onText, signal }) {
  const res = await fetch(endpoint + '/api/chat', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ app: 'epicai', model: key, messages: [{ role: 'user', content: question }] }),
  });
  if (!res.ok || !res.body) { let m = 'Server error (' + res.status + ')'; try { m = (await res.json()).error || m; } catch {} throw new Error(m); }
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
      let j; try { j = JSON.parse(p); } catch { continue; }
      const c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
      if (c) { text += c; onText(text); }
    }
  }
  return text;
}

/**
 * Opens the side-by-side overlay and runs every model at once.
 * opts: { endpoint, getToken, question, models:[{key,label}], parse(md)->html }
 */
export function openCompare({ endpoint, getToken, question, models, parse }) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:240;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:12px';
  const card = document.createElement('div');
  card.style.cssText = 'background:var(--md-sys-color-surface,#1e1e1e);color:var(--md-sys-color-on-surface,#eee);border-radius:20px;width:min(1100px,100%);max-height:100%;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 8px 40px rgba(0,0,0,.4);font:inherit';
  card.innerHTML = '<div style="display:flex;align-items:center;gap:8px;padding:14px 16px 8px"><b style="flex:1;font-size:1.1em">Compare models</b><button data-x aria-label="close" style="background:none;border:0;color:inherit;font-size:1.5em;cursor:pointer">×</button></div>' +
    '<div style="padding:0 16px 10px;opacity:.75;font-size:.9em;overflow-wrap:anywhere">' + esc(question) + '</div>' +
    '<div data-cols style="display:grid;grid-template-columns:repeat(' + models.length + ',minmax(0,1fr));gap:10px;padding:0 16px 16px;overflow:auto"></div>';
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  const ctl = new AbortController();
  const close = () => { ctl.abort(); overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  card.querySelector('[data-x]').onclick = close;
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
  const cols = card.querySelector('[data-cols]');
  getToken().then(token => {
    for (const m of models) {
      const col = document.createElement('div');
      col.style.cssText = 'border:1px solid var(--md-sys-color-outline-variant,#444);border-radius:14px;padding:12px;min-width:0;display:flex;flex-direction:column;gap:8px';
      col.innerHTML = '<div style="display:flex;align-items:center;gap:8px"><b style="flex:1">' + esc(m.label) + '</b><span data-t style="opacity:.65;font-size:.85em">waiting…</span></div><div data-a style="overflow-wrap:anywhere;line-height:1.5"></div>';
      cols.appendChild(col);
      const a = col.querySelector('[data-a]'), tm = col.querySelector('[data-t]');
      const t0 = performance.now(); let first = 0;
      streamOne({ endpoint, token, question, key: m.key, signal: ctl.signal, onText: text => {
        if (!first) first = performance.now();
        const clean = strip(text);
        a.innerHTML = parse ? parse(clean) : esc(clean).replace(/\n/g, '<br>');
        tm.textContent = 'writing…';
      } }).then(text => {
        const s = ((performance.now() - t0) / 1000).toFixed(1);
        tm.textContent = s + ' s · ' + strip(text).split(/\s+/).filter(Boolean).length + ' words';
        if (!strip(text)) a.textContent = 'No answer.';
      }).catch(e => { if (ctl.signal.aborted) return; tm.textContent = 'failed'; a.innerHTML = '<span style="color:var(--md-sys-color-error,#f66)">' + esc(e.message || 'Something went wrong.') + '</span>'; });
    }
  });
  return { close };
}
