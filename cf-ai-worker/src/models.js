// The models epic AI can answer with. Everyone gets Gemma 4 26B (free, also does pictures/tools for the apps); oeper+ members and owners may also pick Claude Haiku 5.5 (the other Workers AI models, gpt-oss 120B, Qwen 3.8 27B and GLM 4.7 Flash, were removed 2026-12-17 at the owner's request; they are in git history).
// `rates` = Workers AI neurons per million tokens (Cloudflare's price list), used by the ledger so the shared daily pool counts what a bigger model really costs.
// If a model refuses the call (for example a paid-only model while the account is on the free plan), the chat silently falls back to Gemma.
export const DEFAULT_MODEL = 'gemma';

export const MODELS = {
  gemma: { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', note: 'Fast. Free for everyone.', plus: false, gemma: true, rates: { inPerM: 9091, outPerM: 27273 } },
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

/** What a client may show in its picker. */
export function modelList(canPlus, canPaid) {
  return Object.entries(MODELS).filter(([, m]) => !m.paid || canPaid).map(([key, m]) => ({ key, label: m.label, note: m.note, locked: !!(m.plus && !canPlus) }));
}
