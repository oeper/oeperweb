// The models epic AI can answer with. Everyone gets Gemma 4 26B (free, also does pictures/tools for the apps); oeper+ members and owners may pick a bigger one.
// `rates` = Workers AI neurons per million tokens (Cloudflare's price list), used by the ledger so the shared daily pool counts what a bigger model really costs.
// If a model refuses the call (for example a paid-only model while the account is on the free plan), the chat silently falls back to Gemma.
export const DEFAULT_MODEL = 'gemma';

export const MODELS = {
  gemma: { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', note: 'Fast. Free for everyone.', plus: false, gemma: true, rates: { inPerM: 9091, outPerM: 27273 } },
  'gpt-oss': { id: '@cf/openai/gpt-oss-120b', label: 'gpt-oss 120B', note: 'Strong reasoning, quick.', plus: true, rates: { inPerM: 31818, outPerM: 68182 } },
  qwen: { id: '@cf/qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', note: 'Careful, good at writing.', plus: true, rates: { inPerM: 40909, outPerM: 290909 } },
  'glm-flash': { id: '@cf/zai-org/glm-4.7-flash', label: 'GLM 4.7 Flash', note: 'Quick and light.', plus: true, rates: { inPerM: 5500, outPerM: 36400 } },
  // Checked 2026-12-04 and left out: GLM 5.3 and DeepSeek V4.1 Flash need the Workers Paid plan (the chat would fall back to Gemma); Kimi K2.x, GLM 5.2 / 5.3 Flash,
  // DeepSeek V4 (Flash/Pro) and Nemotron 3 were deprecated on 2026-11-20. Add GLM 5.3 (@cf/zai-org/glm-5.3, 127273 / 400000 neurons per M) here after upgrading.
};

/** The model entry to use for a request: the one asked for if this person may use it, otherwise Gemma. */
export function pickModel(key, canPlus) {
  const m = typeof key === 'string' && Object.prototype.hasOwnProperty.call(MODELS, key) ? MODELS[key] : null;
  if (!m || (m.plus && !canPlus)) return { key: DEFAULT_MODEL, ...MODELS[DEFAULT_MODEL] };
  return { key, ...m };
}

/** What a client may show in its picker. */
export function modelList(canPlus) {
  return Object.entries(MODELS).map(([key, m]) => ({ key, label: m.label, note: m.note, locked: !!(m.plus && !canPlus) }));
}
