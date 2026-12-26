/* oneForm's list of forms on this device. Forms live in the account (cf-ai-worker/src/forms.js); this is only a cache of it:
     'of-lib'       { current, account, docs:{ id:{ title, updated, created, questions, live, answers, cid, owner, saved, base, unsent, sentAt } } }
     'of-doc-<id>'  a cached copy of one form
   cid is the form's id in the account, base the version the cached copy was made from. Used by oneForm and by one's home screen. */
'use strict';
window.OFLib = (() => {
  const API = 'https://oeper-ai.oeper.workers.dev';
  const json = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v || d; } catch { return d; } };
  const read = () => { const l = json('of-lib', {}); l.docs = l.docs || {}; return l; };
  const write = l => { try { localStorage.setItem('of-lib', JSON.stringify(l)); return true; } catch { return false; } };
  // who is signed in ('' = nobody): the cached forms of any other account stay hidden
  function account(email) { const l = read(); if ((l.account || '') !== (email || '')) { l.account = email || ''; write(l); } }
  const visible = (lib, m) => !m.owner || m.owner === lib.account;
  /* a form published by the first version, before the cache kept its account id */
  const cidOf = (id, m) => m.cid || (((json('of-doc-' + id, {}) || {}).pub) || {}).id || '';
  /* the account's list, merged into the cache. asked = when the list was requested, so a form saved after that is not taken for deleted.
     Returns whether anything changed. */
  function merge(forms, email, asked) {
    const lib = read();
    if (!email || lib.account !== email) return false;
    const before = JSON.stringify(lib.docs), byCid = {}, seen = new Set();
    Object.entries(lib.docs).forEach(([id, m]) => { const c = cidOf(id, m); if (c && visible(lib, m)) byCid[c] = id; });
    for (const f of forms) {
      const id = byCid[f.id] || f.id, m = lib.docs[id];
      seen.add(id);
      if (!m) { lib.docs[id] = { cid:f.id, owner:email, saved:true, base:0, title:f.title, updated:f.updated, created:f.created, questions:f.questions, live:!!f.published, answers:f.count || 0 }; continue; }
      Object.assign(m, { cid:f.id, owner:email, saved:true, answers:f.count || 0 });
      if (m.unsent) continue; // edits made here are still on their way
      m.live = !!f.published;
      if (f.updated > (m.base || 0)) { // changed somewhere else: drop the old copy, it is fetched again when opened
        localStorage.removeItem('of-doc-' + id);
        Object.assign(m, { base:0, title:f.title, updated:f.updated, questions:f.questions || m.questions });
      }
    }
    for (const [id, m] of Object.entries(lib.docs)) {
      if (seen.has(id) || m.owner !== email || !m.saved || (m.sentAt || 0) >= asked) continue;
      delete lib.docs[id]; localStorage.removeItem('of-doc-' + id); if (lib.current === id) lib.current = null; // deleted on another device
    }
    if (JSON.stringify(lib.docs) === before) return false;
    write(lib);
    return true;
  }
  async function refresh(token, email) {
    account(email);
    if (!email || !token) return false;
    const asked = Date.now(), r = await fetch(API + '/api/forms', { headers:{ Authorization:'Bearer ' + token } });
    return r.ok ? merge((await r.json()).forms || [], email, asked) : false;
  }
  return { API, read, write, account, visible, merge, refresh };
})();
