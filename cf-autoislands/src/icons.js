// The bot's own emojis (pictures: emoji/make.py). /ready uploads them and shows these ids as "ownEmojis".
const IDS = {
  logo: '1587805645099245723', pickaxe: '1587805647158771853', tree: '1587805649167843408', ore: '1587805651202080939', crystal: '1587805653148246021', potato: '1587805655199121620',
  slime: '1587805657212653568', chest: '1587805659309674516', portal: '1587805661679587408', island: '1587805663600447600', yes: '1587805665618042991', no: '1587805667505217679',
  heart: '1587805669501833376', gg: '1587805671187947685', redclay: '1587805675487109251', yellowclay: '1587805677752025118', aquamarine: '1587805679735804015' };
/** For text: `${E.ore} Ores`. Works in messages, embed titles, descriptions and fields, not in footers or placeholders. */
export const E = Object.fromEntries(Object.entries(IDS).map(([name, id]) => [name, `<:ai_${name}:${id}>`]));
/** A button's label or a dropdown's option that starts with an emoji shows it as its icon. */
export function icon(text) {
  const own = text.match(/^<:(\w+):(\d+)> (.*)$/s); if (own) return { label: own[3], emoji: { name: own[1], id: own[2] } };
  const m = text.match(/^(\p{Extended_Pictographic}\uFE0F?) (.*)$/su); return m ? { label: m[2], emoji: { name: m[1] } } : { label: text };
}
const SUBJECTS = [[/^(the )?baker/i, '🍞'], [/^green sticky gear/i, '🟢'], [/^blue sticky gear/i, '🔵'], [/^pink sticky gear/i, '🌸'], [/crystal/i, E.crystal], [/slime/i, E.slime], [/chest|collect/i, E.chest], [/\bores?\b|mining/i, E.ore], [/\btrees?\b|wood|chopping/i, E.tree], [/server|reconnected/i, E.portal], [/problem|couldn't|lost/i, E.no]];
/** Puts the fitting emoji in front, when there is one. */
export const dressed = text => { const s = SUBJECTS.find(([what]) => what.test(text)); return s ? `${s[1]} ${text}` : text; };
