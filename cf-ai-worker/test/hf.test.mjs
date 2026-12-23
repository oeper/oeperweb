import { hfTarget } from '../src/hf.js';
import assert from 'node:assert/strict';
assert.equal(hfTarget('api/models', '?search=qwen&limit=999&author=evil'), 'https://huggingface.co/api/models?author=litert-community&limit=40&sort=downloads&direction=-1&search=qwen');
assert.equal(hfTarget('api/models/litert-community/Qwen3.5-0.8B/tree/main', ''), 'https://huggingface.co/api/models/litert-community/Qwen3.5-0.8B/tree/main');
assert.equal(hfTarget('litert-community/Qwen3.5-0.8B/resolve/main/Qwen3.5-0.8B_mixed48_h1024.litertlm', ''), 'https://huggingface.co/litert-community/Qwen3.5-0.8B/resolve/main/Qwen3.5-0.8B_mixed48_h1024.litertlm');
for (const bad of ['api/models/other/x/tree/main', 'other/x/resolve/main/a.litertlm', 'litert-community/x/resolve/main/a.bin', 'litert-community/x/resolve/main/../../a.litertlm', 'litert-community/x/resolve/dev/a.litertlm', 'api/whoami', 'litert-community/..%2fx/resolve/main/a.litertlm', '']) assert.equal(hfTarget(bad, ''), null, bad);
console.log('hf ok');
