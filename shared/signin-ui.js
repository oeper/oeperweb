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
        ${api.code ? `
        <div style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:12px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"><span style="flex:1;height:1px;background:currentColor;opacity:.3"></span>or use a quick code<span style="flex:1;height:1px;background:currentColor;opacity:.3"></span></div>
        <div style="font-size:13px;line-height:1.5;margin-bottom:8px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);">on a device where you're already signed in, open settings &gt; quick sign-in and make a 6-digit code.</div>
        <div style="display:flex;gap:8px;"><input id="oeSiCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="6-digit code" style="${css.input}margin-bottom:0;letter-spacing:.2em;"><button type="button" id="oeSiCodeGo" style="${css.btn}${css.main}width:auto;padding:0 18px;">go</button></div>` : ''}
        ${api.approve ? `
        <div style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:12px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"><span style="flex:1;height:1px;background:currentColor;opacity:.3"></span>or approve on another device<span style="flex:1;height:1px;background:currentColor;opacity:.3"></span></div>
        <div id="oeSiAp1">
          <div style="font-size:13px;line-height:1.5;margin-bottom:8px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);">we'll ask a device where you're already signed in.</div>
          <div style="display:flex;gap:8px;"><input id="oeSiApEmail" type="email" autocomplete="email" placeholder="your email" style="${css.input}margin-bottom:0;"><button type="button" id="oeSiApGo" style="${css.btn}${css.main}width:auto;padding:0 18px;white-space:nowrap;">ask</button></div>
        </div>
        <div id="oeSiAp2" style="display:none;text-align:center;">
          <div style="font-size:13px;line-height:1.5;color:var(--md-sys-color-on-surface-variant,#c4c7c5);">on your other device, tap this number:</div>
          <div id="oeSiApNum" style="font-size:48px;font-weight:500;letter-spacing:.08em;margin:6px 0;"></div>
          <div style="font-size:12px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);">waiting for you to approve it…</div>
          <button type="button" id="oeSiApNo" style="${css.link}">cancel</button>
        </div>` : ''}
        ${api.phoneStart ? `
        <div style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:12px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"><span style="flex:1;height:1px;background:currentColor;opacity:.3"></span>or use your phone number<span style="flex:1;height:1px;background:currentColor;opacity:.3"></span></div>
        <div id="oeSiPh1" style="display:flex;gap:8px;"><input id="oeSiPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+60 12 345 6789" style="${css.input}margin-bottom:0;"><button type="button" id="oeSiPhoneGo" style="${css.btn}${css.main}width:auto;padding:0 18px;white-space:nowrap;">text me</button></div>
        <div id="oeSiPh2" style="display:none;gap:8px;"><input id="oeSiPhCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="6-digit code from the text" style="${css.input}margin-bottom:0;letter-spacing:.2em;"><button type="button" id="oeSiPhCodeGo" style="${css.btn}${css.main}width:auto;padding:0 18px;">go</button></div>
        <div id="oeSiCaptcha"></div>` : ''}
        <div id="oeSiMsg" role="status" style="font-size:13px;line-height:1.5;min-height:18px;margin-top:8px;color:var(--md-sys-color-on-surface-variant,#c4c7c5);"></div>
        <div style="text-align:right;margin-top:6px;"><button type="button" id="oeSiNo" style="${css.link}">cancel</button></div>
      </div>`;
    document.body.appendChild(back);
    const $ = id => back.querySelector('#' + id);
    const msg = (t, bad) => { const m = $('oeSiMsg'); m.textContent = t; m.style.color = bad ? 'var(--md-sys-color-error,#f2b8b5)' : ''; };
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
    let approving = null; // the "approve on another device" request that is waiting, if any
    const cancel = () => { if (approving) approving.cancel(); close(); reject(Object.assign(new Error('sign in cancelled'), { code: 'auth/popup-closed-by-user' })); };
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
    if (api.code) {
      const go = () => { const c = $('oeSiCode').value.replace(/\D/g, ''); if (c.length !== 6) return msg('enter the 6-digit code', true); run(() => api.code(c)); };
      $('oeSiCodeGo').onclick = go;
      $('oeSiCode').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    }
    if (api.approve) {
      const show = (waiting) => { $('oeSiAp1').style.display = waiting ? 'none' : ''; $('oeSiAp2').style.display = waiting ? 'block' : 'none'; };
      const go = async () => {
        const e = $('oeSiApEmail').value.trim();
        if (!/^\S+@\S+\.\S+$/.test(e)) return msg('type the email of your oeper.dev account', true);
        if (busy) return; busy = true; msg('');
        try {
          approving = await api.approve(e);
          $('oeSiApNum').textContent = approving.number;
          show(true);
          const u = await approving.done;
          close(); resolve(u);
        } catch (err) {
          approving = null; show(false);
          if (err && err.code !== 'oe/approve-cancelled') msg(friendly(err), true);
        }
        busy = false;
      };
      $('oeSiApGo').onclick = go;
      $('oeSiApEmail').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      $('oeSiApNo').onclick = () => { if (approving) approving.cancel(); };
    }
    if (api.phoneStart) {
      let pending = null;
      const sendText = async () => {
        const phone = $('oeSiPhone').value.replace(/[\s()-]/g, '');
        if (!/^\+[1-9]\d{6,14}$/.test(phone)) return msg('start with + and your country code, like +60 12 345 6789', true);
        if (busy) return; busy = true; msg('sending…');
        try {
          pending = await api.phoneStart(phone, $('oeSiCaptcha'));
          $('oeSiPh1').style.display = 'none'; $('oeSiPh2').style.display = 'flex'; $('oeSiPhCode').focus();
          msg('code sent. it can take a minute.');
        } catch (e) { msg(friendly(e), true); }
        busy = false;
      };
      const go = () => {
        const c = $('oeSiPhCode').value.replace(/\D/g, '');
        if (c.length !== 6) return msg('enter the 6-digit code', true);
        run(() => pending.confirm(c));
      };
      $('oeSiPhoneGo').onclick = sendText;
      $('oeSiPhone').addEventListener('keydown', e => { if (e.key === 'Enter') sendText(); });
      $('oeSiPhCodeGo').onclick = go;
      $('oeSiPhCode').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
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
  if (c === 'auth/invalid-phone-number') return 'that number does not look right. start with + and your country code.';
  if (c === 'auth/invalid-verification-code') return 'that code is not right. check the text and try again.';
  if (c === 'auth/code-expired') return 'that code expired. go back and ask for a new one.';
  if (c === 'auth/quota-exceeded') return 'too many texts were sent today. try again later.';
  if (c === 'auth/billing-not-enabled') return "signing in with a phone number isn't switched on yet";
  if (c === 'auth/popup-blocked') return 'your browser blocked the sign-in window. allow popups for this site and try again.';
  return (e && e.message) || 'sign in failed';
}
