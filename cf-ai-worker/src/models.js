// The models epic AI can answer with. Everyone gets Gemma 4 26B (free, also does pictures/tools for the apps); oeper+ members and owners may pick a bigger one.
// `rates` = Workers AI neurons per million tokens (Cloudflare's price list), used by the ledger so the shared daily pool counts what a bigger model really costs.
// If a model refuses the call (for example a paid-only model while the account is on the free plan), the chat silently falls back to Gemma.
export const DEFAULT_MODEL = 'gemma';

export const MODELS = {
  gemma: { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', note: 'Fast. Free for everyone.', plus: false, gemma: true, rates: { inPerM: 9091, outPerM: 27273 } },
  'gpt-oss': { id: '@cf/openai/gpt-oss-120b', label: 'gpt-oss 120B', note: 'Strong reasoning, quick.', plus: true, rates: { inPerM: 31818, outPerM: 68182 } },
  qwen: { id: '@cf/qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', note: 'Careful, good at writing.', plus: true, rates: { inPerM: 40909, outPerM: 290909 } },
  'glm-flash': { id: '@cf/zai-org/glm-4.7-flash', label: 'GLM 4.7 Flash', note: 'Quick and light.', plus: true, rates: { inPerM: 5500, outPerM: 36400 } },
  // A third-party model through Cloudflare's AI Gateway: real money from prepaid AI Gateway credits (USD per million tokens in `usd`), no neurons (`noPool`).
  // `paid` = only people the ledger gives a dollar allowance (owners, and members who redeemed a product key; see hydroReserve in ledger.js).
  // `vision` = may also answer chats that carry pictures (Gemma otherwise): for a paid model that is still only for people the allowance lets in.
  // (Gemini 4 Hydrogen, 'google/gemini-4-hydrogen' at $1.50 / $7.50 per 1M, was here until 2026-12-16; the owner chose to drop it as too dear next to Haiku. It is in git history.)
  // Anthropic's small model through the AI Gateway credits ($0.10 / $0.50 per 1M for prompts up to 100k tokens, 5x above that; epic AI prompts stay far below).
  // Gateway name with a dot (anthropic/claude-haiku-5.5) confirmed live 2026-12-16 through env.AI.run (the dashed name is "not found"). `compat`: the call must use
  // `max_completion_tokens` and OpenAI-wrapped tools (see modelArgs in index.js), else the gateway answers in Anthropic's own format or fails with 7003.
  haiku: { id: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5', note: "Anthropic's fast model, good with pictures. Has a monthly allowance.", plus: true, paid: true, vision: true, compat: true, rates: { inPerM: 0, outPerM: 0, noPool: true }, usd: { inPerM: 0.1, outPerM: 0.5 } },
  // Checked 2026-12-04 and left out: GLM 5.3 and DeepSeek V4.1 Flash need the Workers Paid plan (the chat would fall back to Gemma); Kimi K2.x, GLM 5.2 / 5.3 Flash,
  // DeepSeek V4 (Flash/Pro) and Nemotron 3 were deprecated on 2026-11-20. Add GLM 5.3 (@cf/zai-org/glm-5.3, 127273 / 400000 neurons per M) here after upgrading.
};

/** The model entry to use for a request: the one asked for if this person may use it, otherwise Gemma. */
export function pickModel(key, canPlus, canPaid) {
  const m = typeof key === 'string' && Object.prototype.hasOwnProperty.call(MODELS, key) ? MODELS[key] : null;
  if (!m || (m.plus && !canPlus) || (m.paid && !canPaid)) return { key: DEFAULT_MODEL, ...MODELS[DEFAULT_MODEL] };
  return { key, ...m };
}

/** The model that commits to an answer when asked for a view (Gemma, the default, keeps hedging). Cheapest of the ones that did in a 2026-12-07 test. */
export const STRAIGHT_MODEL = 'glm-flash';

/** True when the newest user message asks for a verdict, a yes/no, an opinion or a "short answer". */
export function wantsStraightAnswer(messages) {
  const last = Array.isArray(messages) ? [...messages].reverse().find(m => m && m.role === 'user') : null;
  if (!last || typeof last.content !== 'string') return false;
  const t = last.content.slice(0, 600).toLowerCase();
  return /\b(yes\s*(or|\/)\s*no|your (opinion|view|take|stance|position)|what do you (think|reckon)|do you (think|agree|believe)|are you (for|against)|which (one )?is (better|worse|right|wrong)|who is (better|worse|right|wrong)|short answer|be honest|just tell me|pick (one|a side)|take a side|(is|was|are|were) (it|that|this|he|she|they|[a-z' -]{1,40}) (wrong|right|evil|immoral|moral|ethical|unethical|good|bad|racist|sexist|a (terrorist|genocide|crime|sin|cult)))\b/.test(t);
}

/** What a client may show in its picker. */
export function modelList(canPlus, canPaid) {
  return Object.entries(MODELS).filter(([, m]) => !m.paid || canPaid).map(([key, m]) => ({ key, label: m.label, note: m.note, locked: !!(m.plus && !canPlus) }));
}
