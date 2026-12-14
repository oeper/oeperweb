/* oneQR's side of the epic AI panel (shared/one-ai.js): what it is told about the open code, and how it fills one in. */
'use strict';
(() => {
const spec = Object.entries(QR.TYPES).map(([k, t]) => `${k} (${t.fields.map(f => f[0]).join(', ')})`).join('; ');
const SYSTEM = 'You are epic AI inside oneQR, the QR code maker in the one office suite. You can fill in and restyle the open code. To change it, reply with ONE block: <<qrcode>> a JSON object <</qrcode>>, then one short sentence saying what you did. ' +
  'The object holds only what you change: "type", "fields" (for that type) and "style". Types and their fields: ' + spec + '. For wifi, "sec" is WPA, WEP or nopass and "hidden" is true or false. For event, "start" and "end" look like 2026-12-31T19:30. For place, "lat" and "lng" are decimal numbers. ' +
  'Style keys: fg, bg, eyeColor (six digit hex colours; eyeColor "" means the same as fg), dots (square, rounded, dots), eyes (square, rounded, circle), ec (L, M, Q, H), margin (0 to 8), caption (short text under the code), clear (true = no background). Keep dark dots on a light background with strong contrast, or it will not scan. ' +
  'Never invent details such as a password, phone number, address or web address that the person did not give: ask for it instead. You are not shown a Wi-Fi password; leave "pass" out unless the person types a new one. When the person only asks a question, answer it briefly without a block.';

const OXAI = window.OXAI = {
  app:'qr', kinds:['qrcode'], lastError:'',
  system:() => SYSTEM,
  context(){
    const d = OQ.doc(), f = Object.assign({}, d.data[d.type] || {});
    if (f.pass) f.pass = '(a password is set, not shown)';
    const style = Object.assign({}, d.style); style.logo = style.logo ? 'yes' : 'no'; delete style.size;
    return { kind:'qr', text:'The open code: ' + JSON.stringify({ type:d.type, fields:f, style }) };
  },
  apply(blk){
    OXAI.lastError = '';
    let j;
    try { const t = String(blk && blk.text || ''), a = t.indexOf('{'), z = t.lastIndexOf('}'); j = JSON.parse(t.slice(a, z + 1)); } catch { OXAI.lastError = 'The changes were not readable. Ask again.'; return null; }
    const d = OQ.doc(), before = JSON.stringify(d);
    const type = QR.TYPES[j.type] ? j.type : d.type;
    let changed = type !== d.type;
    const next = Object.assign(type === 'wifi' ? { sec:'WPA' } : {}, d.data[type]);
    QR.TYPES[type].fields.forEach(([k, , kind]) => {
      const v = j.fields && j.fields[k];
      if (v === undefined || v === null || (k === 'pass' && /not shown/i.test(v))) return;
      next[k] = kind === 'check' ? !!v && v !== 'false' : String(v).slice(0, 3000); changed = true;
    });
    const style = {};
    if (j.style && typeof j.style === 'object') Object.keys(QR.STYLE).forEach(k => { if (k !== 'logo' && k !== 'size' && k !== 'logoSize' && j.style[k] !== undefined) style[k] = j.style[k]; });
    if (j.caption !== undefined) style.caption = j.caption;
    if (Object.keys(style).length) changed = true;
    if (!changed) { OXAI.lastError = 'There was nothing to change.'; return null; }
    OQ.load(Object.assign(JSON.parse(before), { type, data:Object.assign({}, d.data, { [type]:next }), style:Object.assign({}, d.style, style) }));
    const undo = () => OQ.load(JSON.parse(before));
    undo.note = 'Updated your code.';
    return undo;
  },
};
})();
