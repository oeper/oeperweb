"""Merge the LoRA into the base one tensor at a time (W += alpha/r * B @ A), writing ~1 GB shards, so it never needs much memory."""
import json, os, shutil
import torch
from safetensors import safe_open
from safetensors.torch import save_file

import sys
# usage: python merge_local.py [lora_dir] [base_dir] [out_dir]
BASE, OUT = 'base', 'merged'
LORA = sys.argv[1] if len(sys.argv) > 1 else r'G:\My Drive\epicai-training\out\lora'
if len(sys.argv) > 2: BASE = sys.argv[2]
if len(sys.argv) > 3: OUT = sys.argv[3]
CONSUME = '--consume' in sys.argv     # delete each base shard once read (the disk can't hold base + merged at once)
cfg = json.load(open(os.path.join(LORA, 'adapter_config.json')))
scale = cfg['lora_alpha'] / cfg['r']
lora = {}
with safe_open(os.path.join(LORA, 'adapter_model.safetensors'), 'pt') as f:
    for k in f.keys():
        base_key = k.replace('base_model.model.', '', 1).replace('.lora_A.weight', '.weight').replace('.lora_B.weight', '.weight')
        lora.setdefault(base_key, {})['A' if '.lora_A.' in k else 'B'] = f.get_tensor(k)
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
wmap = json.load(open(os.path.join(BASE, 'model.safetensors.index.json')))['weight_map']
missing = set(lora) - set(wmap)
assert not missing, f'LoRA keys not in the base: {list(missing)[:3]}'
new_map, shard, size, n, merged = {}, {}, 0, 0, 0
DT = {'BF16': torch.bfloat16, 'F16': torch.float16, 'F32': torch.float32}
def read_tensors(path):
    """safetensors without mmap (Windows charges a mapped file against the commit limit)"""
    with open(path, 'rb') as fh:
        n_ = int.from_bytes(fh.read(8), 'little'); head = json.loads(fh.read(n_)); start = 8 + n_
        for k, v in head.items():
            if k == '__metadata__': continue
            a, b = v['data_offsets']; fh.seek(start + a)
            yield k, torch.frombuffer(bytearray(fh.read(b - a)), dtype=DT[v['dtype']]).reshape(v['shape'])
def flush():
    global shard, size, n
    if not shard: return
    name = f'model-{n:05d}.safetensors'; save_file(shard, os.path.join(OUT, name), metadata={'format': 'pt'})
    for k in shard: new_map[k] = name
    shard, size, n = {}, 0, n + 1
for file in sorted(set(wmap.values())):
    if True:
        for k, t in read_tensors(os.path.join(BASE, file)):
            if k in lora:
                ab = lora[k]
                t = (t.float() + scale * (ab['B'].float() @ ab['A'].float())).to(t.dtype)
                merged += 1
            shard[k] = t.contiguous(); size += t.numel() * t.element_size()
            if size > 1_000_000_000: flush()
        if CONSUME: os.remove(os.path.join(BASE, file))
flush()
# rename to the usual model-0000i-of-0000N pattern
total = n; final = {}
for i in range(total):
    old = f'model-{i:05d}.safetensors'; new = f'model-{i + 1:05d}-of-{total:05d}.safetensors'
    os.replace(os.path.join(OUT, old), os.path.join(OUT, new)); final[old] = new
json.dump({'metadata': {}, 'weight_map': {k: final[v] for k, v in new_map.items()}}, open(os.path.join(OUT, 'model.safetensors.index.json'), 'w'), indent=1)
for x in os.listdir(BASE):
    if not x.endswith('.safetensors') and x != 'model.safetensors.index.json' and os.path.isfile(os.path.join(BASE, x)):
        shutil.copy(os.path.join(BASE, x), OUT)
print('merged tensors', merged, 'of', len(lora), '; shards', total)
