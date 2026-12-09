// The "how do you want to sign in" dialog (2026-12-09). Loaded by account.js's signIn() only when Firebase has more than
// Google switched on. account.js passes its own functions in, so this file imports nothing (no ?v= cycle with account.js).
//
// chooseSignIn({ methods:{federated:[{key,label}], password}, google(), other(key), password(email, pw, create), reset(email) })
//   -> resolves with the signed-in user, rejects with code 'auth/popup-closed-by-user' when the dialog is closed.

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function chooseSignIn(api) {
  return new Promise((resolve, reject) => {
    const css = {
      card: "background:var(--md-sys-color-surface,#1a1c22);color:var(--md-sys-color-on-surface,#e2e2e6);border-radius:24px;padding:24px;max-width:380px;width:100%;font-family:var(--oe-font-override,'Google Sans','Product Sans',sans-serif);box-shadow:0 8px 32px rgba(0,0,0,0.5);max-height:92vh;overflow:auto;",
      btn: "display:flex;align-items:center;justify-content:center;gap:8px;width:100%;box-sizing:border-box;background:var(--md-sys-color-surface-container-high,#2b2d33);color:var(--md-sys-color-on-surface,#e2e2e6);border:1px solid var(--md-sys-color-outline-variant,#44474e);font:inherit;font-size:15px;padding:12px 16px;border-radius:100px;cursor:pointer;margin-bottom:8px;",
      main: "background:var(--md-sys-color-primary,#a8c7fa);color:var(--md-sys-color-on-primary,#062e6f);border:none;font-weight:500;",
      input: "width:100%;box-sizing:border-box;background:transparent;color:inherit;border:1px solid var(--md-sys-color-outline,#8e9099);font:inherit;font-size:15px;padding:12px 14px;border-radius:12px;margin-bottom:8px;",
      link: "background:none;border:none;color:var(--md-sys-color-primary,#a8c7fa);font:inherit;font-size:13px;cursor:pointer;padding:6px 4px;",
    };
    const back = document.createElement('div');
    back.setAttribute('style', 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:20px;');
    const fed = api.methods.federated.map(m => `<button type="button" data-k="${esc(m.key)}" style="${css.btn}">continue with ${esc(m.label)}</button>`).join('');
    back.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="oeSiTitle" style="${css.card}">
        <div id="oeSiTitle" style="font-size:20px;margin-bottom:14px;">sign in to oeper.dev</div>
        <button type="button" data-k="google" style="${css.btn}">continue with Google</button>
        ${fed}
        ${api.methods.password ? `
        <div style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:12px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"><span style="flex:1;height:1px;background:currentColor;opacity:.3"></span>or use an email<span style="flex:1;height:1px;background:currentColor;opacity:.3"></span></div>
        <input id="oeSiEmail" type="email" autocomplete="email" placeholder="email" style="${css.input}">
        <input id="oeSiPw" type="password" autocomplete="current-password" placeholder="password" style="${css.input}">
        <button type="button" id="oeSiGo" style="${css.btn}${css.main}">sign in</button>
        <div style="display:flex;justify-content:space-between;"><button type="button" id="oeSiNew" style="${css.link}">create an account</button><button type="button" id="oeSiForgot" style="${css.link}">forgot password?</button></div>` : ''}
        <div id="oeSiMsg" role="status" style="font-size:13px;line-height:1.5;min-height:18px;margin-top:8px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"></div>
        <div style="text-align:right;margin-top:6px;"><button type="button" id="oeSiNo" style="${css.link}">cancel</button></div>
      </div>`;
    document.body.appendChild(back);
    const $ = id => back.querySelector('#' + id);
    const msg = (t, bad) => { const m = $('oeSiMsg'); m.textContent = t; m.style.color = bad ? 'var(--md-sys-color-error,#f2b8b5)' : ''; };
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
    const cancel = () => { close(); reject(Object.assign(new Error('sign in cancelled'), { code: 'auth/popup-closed-by-user' })); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('click', e => { if (e.target === back) cancel(); });
    $('oeSiNo').onclick = cancel;
    let creating = false, busy = false;
    const run = async fn => {
      if (busy) return; busy = true; msg('');
      try { const u = await fn(); close(); resolve(u); }
      catch (e) {
        if (e && e.code === 'auth/popup-closed-by-user') msg('');
        else msg(friendly(e), e && e.code !== 'oe/verify-email');
      }
      busy = false;
    };
    back.querySelectorAll('[data-k]').forEach(b => b.onclick = () => run(() => b.dataset.k === 'google' ? api.google() : api.other(b.dataset.k)));
    if (api.methods.password) {
      const email = () => $('oeSiEmail').value.trim(), pw = () => $('oeSiPw').value;
      const go = () => {
        if (!email() || !pw()) return msg('enter your email and a password', true);
        if (creating && pw().length < 8) return msg('use at least 8 characters for the password', true);
        run(() => api.password(email(), pw(), creating));
      };
      $('oeSiGo').onclick = go;
      $('oeSiPw').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      $('oeSiNew').onclick = () => {
        creating = !creating;
        $('oeSiGo').textContent = creating ? 'create account' : 'sign in';
        $('oeSiNew').textContent = creating ? 'i already have an account' : 'create an account';
        $('oeSiPw').autocomplete = creating ? 'new-password' : 'current-password';
        msg('');
      };
      $('oeSiForgot').onclick = async () => {
        if (!email()) return msg('type your email above first', true);
        try { await api.reset(email()); msg('if that email has an account, a reset link is on its way.'); } catch (e) { msg(friendly(e), true); }
      };
    }
    (back.querySelector('button') || back).focus();
  });
}

function friendly(e) {
  const c = e && e.code || '';
  if (c === 'oe/verify-email' || c === 'oe/consent-declined') return e.message;
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'wrong email or password';
  if (c === 'auth/email-already-in-use') return 'that email already has an account. sign in instead (or use the way you signed up the first time).';
  if (c === 'auth/weak-password') return 'that password is too weak. use at least 8 characters.';
  if (c === 'auth/invalid-email') return "that doesn't look like an email address";
  if (c === 'auth/too-many-requests') return 'too many tries. wait a few minutes and try again.';
  if (c === 'auth/operation-not-allowed') return "that sign-in method isn't switched on yet";
  if (c === 'auth/popup-blocked') return 'your browser blocked the sign-in window. allow popups for this site and try again.';
  return (e && e.message) || 'sign in failed';
}
