/* oneForm's side of the epic AI panel (shared/one-ai.js): what it is told about the open form, and how it builds one. */
'use strict';
(() => {
const SYSTEM = 'You are epic AI inside oneForm, the form and quiz builder in the one office suite. To create or change the open form, reply with ONE block: <<form>> a JSON object <</form>>, then one short sentence saying what you did. ' +
  'The object may hold: "title", "desc", "settings", and either "items" (the whole list of questions, replacing what is there) or "add" (only new questions, put at the end). Use "add" when asked to add, so nothing else changes. ' +
  'Each item is {"type","title","desc","required"}. Types: short, long, choice, checks, dropdown, scale, rating, grid, checkgrid, date, time, title (a heading between questions), page (starts a new section). ' +
  'choice, checks and dropdown take "options" (strings) and may take "other": true. grid and checkgrid take "rows" and "cols". scale takes "min" (0 or 1), "max" (2 to 10), "minLabel", "maxLabel". rating takes "max" (3 to 10). short may take "validate": "email", "number" or "url". ' +
  'For a quiz set "settings": {"quiz": true} and give each marked question "points" and "answer" (an array of the right options, exactly as written). Keep the "id" of a question you are changing. ' +
  'When the person only asks a question, answer it briefly without a block.';

const OXAI = window.OXAI = {
  app:'form', kinds:['form'], lastError:'',
  system:() => SYSTEM,
  context(){
    const f = OFA.doc().form;
    return { kind:'form', text:'The open form: ' + JSON.stringify({ title:f.title, desc:f.desc, quiz:f.settings.quiz, items:f.items }) };
  },
  apply(blk){
    OXAI.lastError = '';
    let j;
    try { const t = String(blk && blk.text || ''), a = t.indexOf('{'), z = t.lastIndexOf('}'); j = JSON.parse(t.slice(a, z + 1)); } catch { OXAI.lastError = 'The changes were not readable. Ask again.'; return null; }
    const before = JSON.parse(JSON.stringify(OFA.doc().form)), next = JSON.parse(JSON.stringify(before));
    if (typeof j.title === 'string') next.title = j.title;
    if (typeof j.desc === 'string') next.desc = j.desc;
    if (j.settings && typeof j.settings === 'object') Object.assign(next.settings, j.settings);
    if (Array.isArray(j.items)) next.items = j.items;
    else if (Array.isArray(j.add)) {
      // a form that only has the empty starter question is filled, not added to
      const starter = next.items.length === 1 && !next.items[0].title;
      next.items = (starter ? [] : next.items).concat(j.add);
    }
    const made = OF.form(next);
    if (JSON.stringify(made) === JSON.stringify(before)) { OXAI.lastError = 'There was nothing to change.'; return null; }
    OFA.load(made);
    const undo = () => OFA.load(before);
    undo.note = 'Updated your form.';
    return undo;
  },
};
})();
