/* oneSlide — comments: a side pane to discuss slides (post, reply, resolve, delete); stored on each slide as slide.comments */
(() => {
'use strict';
const { $, $$, el, icon } = ONE;
const A = S.act;
const pane = el('aside', { class:'sidepane', id:'cmtPane', hidden:true, 'aria-label':'Comments' });
pane.innerHTML = '<div class="sp-head"><b>Comments</b><button class="icon-btn" id="cmtClose" title="Close"><span class="ms" aria-hidden="true">close</span></button></div><div class="cmt-new"><textarea id="cmtNew" rows="2" placeholder="Comment on this slide…" aria-label="New comment"></textarea><button class="btn filled" id="cmtPost" type="button">Comment</button></div><div id="cmtList" class="cmtlist"></div>';
($('#fmtpane') || $('.work')).after(pane);
S.cmtOpen = false;
const me = () => (ONE.displayName && ONE.displayName()) || 'You';
const uid = () => 'c' + Math.random().toString(36).slice(2, 9);
const ago = t => { const d = Date.now() - t; if (d < 60000) return 'just now'; if (d < 3600000) return Math.floor(d / 60000) + ' min ago'; if (d < 86400000) return Math.floor(d / 3600000) + ' h ago'; return new Date(t).toLocaleDateString(undefined, { month:'short', day:'numeric' }); };
S.commentCount = () => S.deck.slides.reduce((n, s) => n + (s.comments || []).filter(c => !c.resolved).length, 0);

function card(sl, c){
  const d = el('div', { class:'ccard2' + (c.resolved ? ' resolved' : '') });
  d.append(el('div', { class:'chead' }, el('b', { text:c.author }), el('small', { text:ago(c.t) }), el('span', { class:'grow' }),
    el('button', { class:'icon-btn', title:c.resolved ? 'Reopen' : 'Resolve', 'aria-label':c.resolved ? 'Reopen comment' : 'Resolve comment', html:icon(c.resolved ? 'undo' : 'check_circle'), onclick:() => { c.resolved = !c.resolved; S.changed(); } }),
    el('button', { class:'icon-btn', title:'Delete comment', 'aria-label':'Delete comment', html:icon('delete'), onclick:() => { sl.comments = sl.comments.filter(x => x !== c); S.changed(); } })));
  d.append(el('p', { class:'ctext', text:c.text }));
  (c.replies || []).forEach(r => d.append(el('div', { class:'creply' }, el('b', { text:r.author }), el('small', { text:ago(r.t) }), el('p', { text:r.text }))));
  const inp = el('input', { type:'text', class:'crinput', placeholder:'Reply…', 'aria-label':'Reply' });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.value.trim()) { (c.replies = c.replies || []).push({ author:me(), text:inp.value.trim(), t:Date.now() }); S.changed(); } e.stopPropagation(); });
  d.append(inp);
  return d;
}
S.renderComments = () => {
  const list = $('#cmtList'); if (!list || pane.hidden) return;
  const keep = list.scrollTop; list.innerHTML = '';
  let any = false;
  S.deck.slides.forEach((sl, i) => {
    const cs = (sl.comments || []).slice().sort((a, b) => (a.resolved - b.resolved) || a.t - b.t); if (!cs.length) return; any = true;
    list.append(el('button', { class:'cslide' + (i === S.cur ? ' on' : ''), type:'button', html:`${icon('slideshow')}Slide ${i + 1}`, onclick:() => S.goto(i) }));
    cs.forEach(c => list.append(card(sl, c)));
  });
  if (!any) list.append(el('p', { class:'muted', style:{ padding:'12px' }, text:'No comments yet. Write one above to start a conversation on this slide.' }));
  list.scrollTop = keep;
};
function post(){
  const ta = $('#cmtNew'), t = ta.value.trim(); if (!t) return ta.focus();
  const sl = S.slide(); (sl.comments = sl.comments || []).push({ id:uid(), author:me(), text:t, t:Date.now(), resolved:false, replies:[] });
  ta.value = ''; S.changed();
}
$('#cmtPost').onclick = post;
$('#cmtNew').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); post(); } e.stopPropagation(); });
$('#cmtClose').onclick = () => A.comments();
A.comments = () => { pane.hidden = !pane.hidden; S.cmtOpen = !pane.hidden; if (!pane.hidden) { S.renderComments(); setTimeout(() => $('#cmtNew').focus(), 50); } ONE.ribbon.refresh(); S.fit(); };
S.hooks.push(() => {
  S.renderComments();
  $$('#slidesPane .sthumb').forEach(t => {
    const sl = S.deck.slides[+t.dataset.i], n = sl ? (sl.comments || []).filter(c => !c.resolved).length : 0; let b = t.querySelector('.cbadge');
    if (!n) { if (b) b.replaceWith(); return; }
    if (!b) { b = el('span', { class:'cbadge' }); t.append(b); }
    b.innerHTML = `${icon('mode_comment')}${n}`; b.title = n + ' open comment' + (n === 1 ? '' : 's');
  });
});
})();
