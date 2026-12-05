// Browser pane: a real web view (the native side lays it over this pane's area) with back/forward/reload and an address bar.
// epic AI can drive it with its browser tools (agent.js). It's hidden whenever something has to show on top of it (dialogs, menus),
// because a native view always draws above the page.
import { D, el, esc, on } from './desk.js';
import { register, isShowing } from './layout.js';

export const browserState = { url: '', title: '', loading: false, opened: false };

register({
  id: 'browser', icon: 'language', title: 'Browser', toolbar: true,
  create(box) {
    box.classList.add('browser-pane');
    box.innerHTML = `<div class="pane-tools addr">
        <button class="icon-btn sm" data-a="back" title="Back"><span class="ms">arrow_back</span></button>
        <button class="icon-btn sm" data-a="forward" title="Forward"><span class="ms">arrow_forward</span></button>
        <button class="icon-btn sm" data-a="reload" title="Reload"><span class="ms">refresh</span></button>
        <form class="urlbar"><input type="text" spellcheck="false" autocomplete="off" placeholder="Search or type a web address"></form>
        <button class="icon-btn sm" data-a="external" title="Open in your browser"><span class="ms">open_in_new</span></button></div>
      <div class="bview"><div class="pane-empty"><span class="ms">language</span><div>Type an address above, or ask epic AI to look something up here.</div></div></div>`;
    const view = box.querySelector('.bview'), input = box.querySelector('input'), reload = box.querySelector('[data-a=reload] .ms');
    const rect = () => { const r = view.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const blocked = () => document.getElementById('overlay').classList.contains('open') || !!document.querySelector('.oe-menu, .viewer, .pic-lightbox, .ai-activity-overlay, .search-dlg') || document.body.classList.contains('resizing');
    let lastSent = '';
    function sync() {
      if (!browserState.opened) return;
      const show = isShowing('browser') && !box.hidden && !blocked();
      const r = rect(), key = show + ':' + [r.x, r.y, r.w, r.h].map(Math.round).join(',');
      if (key === lastSent) return; lastSent = key;
      D.browser.bounds(r, show && r.w > 2 && r.h > 2);
    }
    async function go(url) {
      try {
        view.querySelector('.pane-empty')?.remove();
        browserState.url = await D.browser.open(url, rect()); browserState.opened = true; lastSent = ''; input.value = browserState.url; sync();
      } catch (e) { input.value = url; view.innerHTML = `<div class="pane-empty"><span class="ms">error</span><div>${esc(String(e))}</div></div>`; }
    }
    box.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = input.value.trim(); if (v) { go(v); input.blur(); } });
    input.addEventListener('focus', () => input.select());
    box.querySelector('[data-a=back]').onclick = () => D.browser.go('back');
    box.querySelector('[data-a=forward]').onclick = () => D.browser.go('forward');
    box.querySelector('[data-a=reload]').onclick = () => D.browser.go(browserState.loading ? 'stop' : 'reload');
    box.querySelector('[data-a=external]').onclick = () => { if (browserState.url) D.openExternal(browserState.url); };
    const offs = [
      D.browser.onChange(i => {
        if (i.url != null) { browserState.url = i.url; if (document.activeElement !== input) input.value = i.url; }
        if (i.loading != null) { browserState.loading = i.loading; reload.textContent = i.loading ? 'close' : 'refresh'; }
        if (i.title != null) browserState.title = i.title;
      }),
      on('layout', sync),
    ];
    // dialogs, menus and overlays come and go without a layout change
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true }); mo.observe(document.getElementById('overlay'), { attributes: true, attributeFilter: ['class'] });
    new ResizeObserver(sync).observe(view);
    return {
      show: () => { lastSent = ''; sync(); },
      hide: () => { if (browserState.opened) { D.browser.bounds(rect(), false); lastSent = ''; } },
      focus: o => { if (o && o.url) go(o.url); },
      open: go,
      destroy: () => { offs.forEach(f => f()); mo.disconnect(); if (browserState.opened) D.browser.close(); browserState.opened = false; browserState.url = ''; },
    };
  },
});
