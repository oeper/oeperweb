// Changes pane: every file epic AI wrote or edited in the open chat, newest first, with the diff and an undo for each.
// Undo puts back what was there before (or deletes a file it created), and refuses if the file changed again since.
import { D, el, esc, on, host, changes, lineDiff, diffHtml, relTo, curProject, ago, confirmBox, emit } from './desk.js';
import { register, open as openPane } from './layout.js';

export async function undoChange(chatId, r) {
  if (r.big || r.undone) return false;
  let now = null;
  try { now = (await D.fs.read(r.path, 4000000)).text; } catch { now = null; }
  if (now !== null && now !== r.after && !(await confirmBox('The file changed since', `${r.path} was changed after epic AI's edit. Undo anyway and lose those changes?`, 'Undo anyway', true))) return false;
  try {
    if (r.before == null) await D.fs.remove(r.path); else await D.fs.write(r.path, r.before);
    changes.update(chatId, r.id, { undone: true }); emit('fileChanged', r.path); return true;
  } catch (e) { host.toast(String(e)); return false; }
}

register({
  id: 'changes', icon: 'difference', title: 'Changes', toolbar: true,
  create(box) {
    box.classList.add('changes-pane');
    box.innerHTML = '<div class="pane-tools"><span class="crumb">Changes in this chat</span><span class="grow"></span><button class="btn ghost sm" data-a="undoall" hidden>Undo all</button></div><div class="clist"></div>';
    const list = box.querySelector('.clist'), undoAll = box.querySelector('[data-a=undoall]');
    const openSet = new Set();
    function render() {
      const c = host.cur && host.cur(); const pr = curProject();
      const recs = c ? [...changes.forChat(c.id)].reverse() : [];
      list.innerHTML = '';
      undoAll.hidden = !recs.some(r => !r.undone && !r.big);
      if (!recs.length) { list.innerHTML = '<div class="pane-empty"><span class="ms">difference</span><div>When epic AI edits files in this chat, the changes show up here, ready to review or undo.</div></div>'; return; }
      // per file, newest first; a file's total +/- across its edits
      for (const r of recs) {
        const d = r.big ? null : lineDiff(r.before || '', r.after || '');
        const name = pr ? relTo(pr.folder, r.path) : r.path;
        const card = el('div', 'chg' + (r.undone ? ' undone' : '') + (openSet.has(r.id) ? ' open' : ''), `<div class="chg-head"><span class="ms caret">chevron_right</span><span class="ms">${r.before == null ? 'note_add' : 'edit_document'}</span><span class="nm" title="${esc(r.path)}">${esc(name)}</span>${d ? `<span class="plus">+${d.adds}</span><span class="minus">-${d.dels}</span>` : ''}<span class="when">${r.undone ? 'undone' : ago(r.at)}</span>
          <button class="icon-btn sm" data-a="file" title="Open the file"><span class="ms">open_in_new</span></button>${r.undone || r.big ? '' : '<button class="icon-btn sm" data-a="undo" title="Undo this change"><span class="ms">undo</span></button>'}</div>`);
        const bodyEl = el('div', 'chg-body');
        card.appendChild(bodyEl);
        const fill = () => { bodyEl.innerHTML = d ? diffHtml(d) : '<div class="tree-msg">Too big to keep a copy of, so it can\'t be shown or undone here.</div>'; };
        if (openSet.has(r.id)) fill();
        card.querySelector('.chg-head').addEventListener('click', async e => {
          const a = e.target.closest('[data-a]');
          if (a && a.dataset.a === 'file') { openPane('files', { path: r.path }); return; }
          if (a && a.dataset.a === 'undo') { if (await undoChange(c.id, r)) render(); return; }
          if (openSet.has(r.id)) { openSet.delete(r.id); card.classList.remove('open'); } else { openSet.add(r.id); card.classList.add('open'); fill(); }
        });
        list.appendChild(card);
      }
    }
    undoAll.onclick = async () => {
      const c = host.cur(); if (!c) return;
      if (!(await confirmBox('Undo all of epic AI\'s changes?', 'Every file it edited in this chat goes back to how it was; files it created are deleted.', 'Undo all', true))) return;
      for (const r of [...changes.forChat(c.id)].reverse()) if (!r.undone && !r.big) await undoChange(c.id, r);
      render();
    };
    const offs = [on('changes', render), on('chat', render), on('projects', render)];
    render();
    return { show: render, destroy: () => offs.forEach(f => f()) };
  },
});
