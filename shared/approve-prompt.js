// "Is this you?" prompts (2026-12-20). When someone starts a sign-in on another device (account.js approveSignInStart), every device that is
// already signed in as that email shows a card with three numbers: tap the one shown on the new device to let it in. Anything else says no.
// Loaded by account.js on every auth change; watchApprovals(null) stops, watchApprovals({base, token}) starts (one watcher per tab).
// The worker only answers a signed-in person's own requests; polling is every 10 s while the tab is visible, nothing while it is hidden.

let timer = null, cfg = null, shown = new Set(), card = null, closeTimer = null, busyFetch = false, listening = false;
const POLL_MS = 10000;

export function watchApprovals(c) {
  cfg = c;
  if (timer) { clearInterval(timer); timer = null; }
  removeCard();
  shown = new Set();
  if (!c) return;
  timer = setInterval(check, POLL_MS);
  if (!listening) { listening = true; document.addEventListener('visibilitychange', onVisible); }
  setTimeout(check, 1500);
}
function onVisible() { if (!document.hidden) check(); }

async function check() {
  if (!cfg || document.hidden || busyFetch || card) return;
  busyFetch = true;
  try {
    const r = await fetch(cfg.base + 'pending', { headers: { Authorization: 'Bearer ' + await cfg.token() } });
    if (!r.ok) return;
    const j = await r.json();
    const next = (j.requests || []).find(q => !shown.has(q.id) && q.exp > Date.now());
    if (next) { shown.add(next.id); show(next); }
  } catch { /* offline: try again next time */ }
  finally { busyFetch = false; }
}

function removeCard() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  if (card) { card.remove(); card = null; }
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function show(q) {
  const cfgNow = cfg;
  const muted = 'color:var(--md-sys-color-on-surface-variant,#c4c7c5);';
  const num = "flex:1;font:inherit;font-size:28px;font-weight:500;padding:16px 0;border-radius:16px;cursor:pointer;background:var(--md-sys-color-surface-container-high,#2b2d33);color:var(--md-sys-color-on-surface,#e2e2e6);border:1px solid var(--md-sys-color-outline-variant,#44474e);";
  const back = document.createElement('div');
  back.setAttribute('style', 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:20px;');
  const where = q.label ? esc(q.label) + (q.place ? ' near ' + esc(q.place) : '') : 'a new device';
  back.innerHTML = `
    <div role="alertdialog" aria-modal="true" aria-labelledby="oeApT" style="background:var(--md-sys-color-surface,#1a1c22);color:var(--md-sys-color-on-surface,#e2e2e6);border-radius:24px;padding:24px;max-width:360px;width:100%;font-family:var(--oe-font-override,'Google Sans','Product Sans',sans-serif);box-shadow:0 8px 32px rgba(0,0,0,0.5);">
      <div id="oeApT" style="font-size:20px;margin-bottom:10px;">is this you signing in?</div>
      <div style="font-size:14px;line-height:1.5;margin-bottom:16px;${muted}">someone is trying to sign in to your oeper.dev account from <b style="color:var(--md-sys-color-on-surface,#e2e2e6);">${where}</b>. if that's you, tap the number shown on that screen.</div>
      <div style="display:flex;gap:10px;margin-bottom:12px;">${q.choices.map(n => `<button type="button" data-n="${n}" style="${num}">${n}</button>`).join('')}</div>
      <div id="oeApMsg" role="status" style="font-size:13px;min-height:18px;margin-bottom:6px;${muted}"></div>
      <button type="button" id="oeApNo" style="width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:12px 16px;border-radius:100px;cursor:pointer;background:transparent;color:var(--md-sys-color-error,#f2b8b5);border:1px solid var(--md-sys-color-outline-variant,#44474e);">no, it's not me</button>
    </div>`;
  document.body.appendChild(back);
  card = back;
  const msg = (t, bad) => { const m = back.querySelector('#oeApMsg'); m.textContent = t; m.style.color = bad ? 'var(--md-sys-color-error,#f2b8b5)' : ''; };
  const decide = async (yes, pick) => {
    back.querySelectorAll('button').forEach(b => b.disabled = true);
    msg('one moment…');
    try {
      const r = await fetch(cfgNow.base + 'decide', {
        method: 'POST', headers: { Authorization: 'Bearer ' + await cfgNow.token(), 'content-type': 'application/json' },
        body: JSON.stringify({ id: q.id, yes, pick }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { msg(j.error || 'that did not work', true); setTimeout(removeCard, 2600); return; }
      msg(yes ? 'done. the other device is signing in.' : 'ok, that request was turned down.');
      setTimeout(removeCard, 1400);
    } catch { msg('no connection. try again.', true); back.querySelectorAll('button').forEach(b => b.disabled = false); }
  };
  back.querySelectorAll('[data-n]').forEach(b => b.onclick = () => decide(true, Number(b.dataset.n)));
  back.querySelector('#oeApNo').onclick = () => decide(false, 0);
  closeTimer = setTimeout(removeCard, Math.max(1000, q.exp - Date.now()));
  (back.querySelector('[data-n]') || back).focus();
}
