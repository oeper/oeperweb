// Files pane: the open chat's project folder as a tree; a file opens in a small editor (text) or viewer (pictures, PDFs).
// Ctrl+S saves. "Mention" puts the file's path into the message box so epic AI reads it.
import { D, el, esc, on, host, curProject, relTo, join, baseName, sizeText, pickProjectFolder, confirmBox } from './desk.js';
import { register } from './layout.js';
import { showMenu, askText } from './shelf.js';

const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;
const LANG = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', jsx: 'javascript', py: 'python', rs: 'rust', json: 'json', css: 'css', html: 'html', htm: 'html', md: 'markdown', sh: 'bash', ps1: 'powershell', java: 'java', kt: 'kotlin', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', go: 'go', rb: 'ruby', php: 'php', lua: 'lua', luau: 'lua', toml: 'toml', yml: 'yaml', yaml: 'yaml', xml: 'xml', sql: 'sql', swift: 'swift' };

register({
  id: 'files', icon: 'folder_open', title: 'Files', toolbar: true,
  create(box) {
    box.classList.add('files-pane');
    box.innerHTML = `<div class="pane-tools"><span class="crumb" title=""></span><span class="grow"></span>
      <button class="icon-btn sm" data-a="new" title="New file"><span class="ms">note_add</span></button>
      <button class="icon-btn sm" data-a="refresh" title="Refresh"><span class="ms">refresh</span></button>
      <button class="icon-btn sm" data-a="folder" title="Open another folder"><span class="ms">drive_folder_upload</span></button></div>
      <div class="tree"></div><div class="fviewer" hidden></div>`;
    const tree = box.querySelector('.tree'), viewer = box.querySelector('.fviewer'), crumb = box.querySelector('.crumb');
    const expanded = new Set();
    let root = null, file = null;   // file: { path, text, dirty, mtime }

    async function listInto(dir, ul, depth) {
      let r; try { r = await D.fs.list(dir); } catch (e) { ul.appendChild(el('div', 'tree-msg', esc(String(e)))); return; }
      for (const it of r.items) {
        if (it.name === '.git' || it.name === 'node_modules' || it.name === '.DS_Store') continue;
        const p = join(r.path, it.name);
        const row = el('div', 'tree-row' + (it.dir ? ' dir' : '') + (file && file.path === p ? ' on' : ''), `<span class="ms">${it.dir ? (expanded.has(p) ? 'expand_more' : 'chevron_right') : 'draft'}</span><span class="nm">${esc(it.name)}</span>`);
        row.style.paddingLeft = 6 + depth * 14 + 'px'; row.title = p;
        const kids = el('div', 'tree-kids');
        row.addEventListener('click', async () => {
          if (!it.dir) { openFile(p); return; }
          if (expanded.has(p)) { expanded.delete(p); kids.innerHTML = ''; row.firstChild.textContent = 'chevron_right'; }
          else { expanded.add(p); row.firstChild.textContent = 'expand_more'; await listInto(p, kids, depth + 1); }
        });
        row.addEventListener('contextmenu', e => { e.preventDefault(); rowMenu(p, it, { x: e.clientX, y: e.clientY }); });
        ul.append(row, kids);
        if (it.dir && expanded.has(p)) await listInto(p, kids, depth + 1);
      }
      if (!r.items.length) ul.appendChild(el('div', 'tree-msg', 'Empty folder'));
    }
    function rowMenu(p, it, at) {
      showMenu(at, it.name, [
        ...(it.dir ? [] : [{ icon: 'alternate_email', label: 'Mention in the message', fn: () => host.insertText('`' + relTo(root, p) + '` ') }]),
        { icon: 'content_copy', label: 'Copy path', fn: () => navigator.clipboard.writeText(p) },
        { icon: 'drive_file_rename_outline', label: 'Rename', fn: async () => { const n = await askText('Rename', { defaultValue: it.name, maxLength: 200, ok: 'Rename' }); if (n && n !== it.name) { try { await D.fs.rename(p, join(p.slice(0, p.length - it.name.length - 1), n)); refresh(); } catch (e) { host.toast(String(e)); } } } },
        ...(it.dir ? [] : [{ icon: 'delete', label: 'Delete file', danger: true, fn: async () => { if (await confirmBox(`Delete ${it.name}?`, "It is deleted from the disk and can't be undone.", 'Delete', true)) { try { await D.fs.remove(p); if (file && file.path === p) closeFile(true); refresh(); } catch (e) { host.toast(String(e)); } } } }]),
      ]);
    }
    let gen = 0;
    async function refresh() {
      const g = ++gen;
      const pr = curProject();
      root = pr && pr.folder || null;
      crumb.textContent = root ? (pr.name || baseName(root)) : 'No folder'; crumb.title = root || '';
      tree.innerHTML = '';
      if (!root) {
        const empty = el('div', 'pane-empty', `<span class="ms">folder_open</span><div>Open a folder to let epic AI read and edit its files in this chat.</div><button class="btn">Open a folder</button>`);
        empty.querySelector('button').addEventListener('click', chooseFolder);
        tree.appendChild(empty); return;
      }
      // built off-screen and swapped in, so two refreshes at once can't both add rows
      const fresh = el('div');
      await listInto(root, fresh, 0);
      if (g === gen) tree.replaceChildren(...fresh.childNodes);
    }
    async function chooseFolder() {
      const p = await pickProjectFolder(); if (!p) return;
      host.attachProject(p.id);
    }
    async function openFile(p, line) {
      if (file && file.dirty && file.path !== p && !(await confirmBox('Discard your changes?', 'Your edits to ' + baseName(file.path) + ' are not saved.', 'Discard', true))) return;
      tree.querySelectorAll('.tree-row.on').forEach(r => r.classList.remove('on'));
      tree.querySelectorAll('.tree-row').forEach(r => { if (r.title === p) r.classList.add('on'); });
      viewer.hidden = false; box.classList.add('has-file');
      viewer.innerHTML = `<div class="file-head"><span class="ms">draft</span><span class="nm"></span><span class="sub"></span><span class="grow"></span>
        <button class="icon-btn sm" data-f="mention" title="Mention in the message"><span class="ms">alternate_email</span></button>
        <button class="icon-btn sm" data-f="save" title="Save (Ctrl+S)" hidden><span class="ms">save</span></button>
        <button class="icon-btn sm" data-f="close" title="Close file"><span class="ms">close</span></button></div><div class="file-body"></div>`;
      viewer.querySelector('.nm').textContent = root ? relTo(root, p) : baseName(p);
      const fb = viewer.querySelector('.file-body');
      viewer.querySelector('[data-f=close]').onclick = () => closeFile();
      viewer.querySelector('[data-f=mention]').onclick = () => host.insertText('`' + (root ? relTo(root, p) : p) + '` ');
      if (IMG.test(p) || /\.pdf$/i.test(p)) {
        file = { path: p };
        try { const url = await D.fs.readData(p); fb.innerHTML = /\.pdf$/i.test(p) ? `<iframe class="file-pdf" src="${esc(url)}"></iframe>` : `<div class="file-img"><img src="${esc(url)}"></div>`; }
        catch (e) { fb.textContent = String(e); }
        return;
      }
      let r; try { r = await D.fs.read(p, 2000000); } catch (e) { fb.textContent = String(e); return; }
      viewer.querySelector('.sub').textContent = sizeText(r.size) + (r.truncated ? ' (only the start is shown)' : '');
      if (r.binary) { file = { path: p }; fb.innerHTML = '<div class="pane-empty"><span class="ms">block</span><div>This file isn\'t text.</div></div>'; return; }
      file = { path: p, text: r.text, dirty: false, mtime: r.mtime, readOnly: r.truncated };
      const ed = el('textarea', 'code-edit'); ed.spellcheck = false; ed.value = r.text; ed.readOnly = r.truncated;
      const gut = el('div', 'gutter');
      const lines = () => { const n = ed.value.split('\n').length; gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); };
      const wrap = el('div', 'code-wrap'); wrap.append(gut, ed); fb.appendChild(wrap); lines();
      ed.addEventListener('scroll', () => { gut.scrollTop = ed.scrollTop; });
      const saveBtn = viewer.querySelector('[data-f=save]');
      ed.addEventListener('input', () => { file.dirty = ed.value !== file.text; saveBtn.hidden = !file.dirty; lines(); });
      ed.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
        else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); }
      });
      saveBtn.onclick = save;
      async function save() {
        if (!file.dirty || file.readOnly) return;
        try { await D.fs.write(p, ed.value); file.text = ed.value; file.dirty = false; saveBtn.hidden = true; host.toast('Saved'); } catch (e) { host.toast(String(e)); }
      }
      if (line) { const at = ed.value.split('\n').slice(0, line - 1).join('\n').length; ed.focus(); ed.setSelectionRange(at, at); ed.scrollTop = Math.max(0, (line - 5) * 19); }
    }
    async function closeFile(force) {
      if (force !== true && file && file.dirty && !(await confirmBox('Discard your changes?', 'Your edits are not saved.', 'Discard', true))) return;
      file = null; viewer.hidden = true; viewer.innerHTML = ''; box.classList.remove('has-file');
      tree.querySelectorAll('.tree-row.on').forEach(r => r.classList.remove('on'));
    }
    box.querySelector('[data-a=refresh]').onclick = refresh;
    box.querySelector('[data-a=folder]').onclick = chooseFolder;
    box.querySelector('[data-a=new]').onclick = async () => {
      if (!root) { chooseFolder(); return; }
      const n = await askText('New file', { placeholder: 'notes.md or src/notes.md', maxLength: 300, ok: 'Create' }); if (!n) return;
      const p = join(root, n);
      try { await D.fs.write(p, ''); await refresh(); openFile(p); } catch (e) { host.toast(String(e)); }
    };
    const offs = [on('chat', () => { closeFile(true); refresh(); }), on('projects', refresh), on('fileChanged', p => { if (file && file.path === p && !file.dirty) openFile(p); refresh(); })];
    refresh();
    return {
      focus: o => { if (o && o.path) openFile(o.path, o.line); },
      destroy: () => offs.forEach(f => f()),
    };
  },
});
