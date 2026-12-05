"""Train the UI-Voyager tap LoRA on THIS PC's GPU (GTX 1070, 8 GB, Pascal) instead of Colab.

Same recipe as UI_Voyager_finetune.py (4-bit base, LoRA r16 on the language model, only the answer is trained on), with the
changes a Pascal card and this PC need:
- compute in float32 (Pascal runs fp16 at 1/64 speed), no fp16/bf16 mixed precision, plain AdamW (no paged 8-bit optimizer);
- the base is re-saved into ~0.5 GB shards first, read without mmap (Windows charges a copy-on-write mapping of a 5 GB shard
  against the commit limit, and the page file here is small);
- it starts from the previous LoRA (out/lora) when there is one, and mixes in a share of the synthetic rehearsal set;
- held-out screens (the two October explore zips, used by eval_taps.py) are kept out, and so is any new screen that looks
  like one of them (tiny greyscale thumbnail compared), so the score after training stays honest.

usage:  python train_local.py [--max N] [--epochs E] [--fresh]
  work folder: --work (base/, data/, ckpt/, lora/). Resumes from the newest checkpoint after a crash.
"""
import argparse, glob, json, os, random, re, shutil, sys, time, zipfile
os.environ.setdefault('USE_HUB_KERNELS', '0')   # transformers would fetch Triton kernels (liger), which Windows/Pascal lack

ap = argparse.ArgumentParser()
ap.add_argument('--work', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'local-train'))
ap.add_argument('--drive', default=r'G:\My Drive\epicai-training')
ap.add_argument('--max', type=int, default=1500, help='training examples at most')
ap.add_argument('--epochs', type=float, default=1)
ap.add_argument('--synthetic', type=int, default=200, help='synthetic rehearsal examples mixed in')
ap.add_argument('--fresh', action='store_true', help="don't start from the previous LoRA")
ap.add_argument('--dry', action='store_true', help='build the data set and stop')
ap.add_argument('--reshard-only', action='store_true', help='only re-save the base into small shards')
args = ap.parse_args()

HELD_OUT = ('epicai-training-explore-1792500011.zip', 'epicai-training-explore-1792502356.zip')
W = args.work
BASE, DATA, CK, LORA_OUT = (os.path.join(W, d) for d in ('base', 'data', 'ckpt', 'lora'))
PREV_LORA = os.path.join(args.drive, 'out', 'lora')
os.makedirs(W, exist_ok=True)
log_f = open(os.path.join(W, 'train-log.txt'), 'a', encoding='utf-8')
def log(*a):
    s = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    print(s, flush=True); log_f.write(s + '\n'); log_f.flush()

from PIL import Image

# ---------- data ----------
def thumb(im):
    return list(im.convert('L').resize((24, 48)).getdata())

def similar(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a) < 6      # mean abs grey difference out of 255

rows, held_thumbs = [], []
shutil.rmtree(DATA, ignore_errors=True)
for z in sorted(glob.glob(os.path.join(args.drive, 'epicai-training-*.zip'))):
    name = os.path.basename(z)
    zf = zipfile.ZipFile(z)
    if name in HELD_OUT:
        for img in {json.loads(l)['images'][0] for l in zf.read('train.jsonl').decode('utf-8').splitlines()}:
            import io
            held_thumbs.append(thumb(Image.open(io.BytesIO(zf.read(img)))))
        continue
    d = os.path.join(DATA, os.path.splitext(name)[0]); zf.extractall(d)
    part = []
    for line in open(os.path.join(d, 'train.jsonl'), encoding='utf-8'):
        r = json.loads(line); r['image_path'] = os.path.join(d, r['images'][0]); r['zip'] = name; part.append(r)
    if 'synthetic' in name:
        random.Random(3).shuffle(part); part = part[:args.synthetic]
    rows += part
log('held-out screens:', len(held_thumbs))

keep, dropped, cache = [], 0, {}
for r in rows:
    p = r['image_path']
    if p not in cache:
        t = thumb(Image.open(p)); cache[p] = any(similar(t, h) for h in held_thumbs)
    if cache[p]: dropped += 1
    else: keep.append(r)
random.Random(1).shuffle(keep)
train_rows = keep[:args.max]
by = {}
for r in train_rows: by[r['zip']] = by.get(r['zip'], 0) + 1
log(f'train {len(train_rows)} examples (dropped {dropped} that look like held-out screens):', by)
if args.dry or (not train_rows and not args.reshard_only):
    sys.exit(0)

# ---------- base, re-sharded ----------
import torch
from safetensors.torch import save_file

DT = {'BF16': torch.bfloat16, 'F16': torch.float16, 'F32': torch.float32}
def read_tensors(path):
    with open(path, 'rb') as fh:
        n_ = int.from_bytes(fh.read(8), 'little'); head = json.loads(fh.read(n_)); start = 8 + n_
        for k, v in head.items():
            if k == '__metadata__': continue
            a, b = v['data_offsets']; fh.seek(start + a)
            yield k, torch.frombuffer(bytearray(fh.read(b - a)), dtype=DT[v['dtype']]).reshape(v['shape'])

idx_path = os.path.join(BASE, 'model.safetensors.index.json')
idx = json.load(open(idx_path))
if not idx.get('metadata', {}).get('resharded'):
    log('re-sharding the base into ~0.5 GB files')
    new_map, shard, size, n = {}, {}, 0, 0
    def flush():
        global shard, size, n
        if not shard: return
        nm = f'small-{n:05d}.safetensors'; save_file(shard, os.path.join(BASE, nm), metadata={'format': 'pt'})
        for k in shard: new_map[k] = nm
        shard, size, n = {}, 0, n + 1
    for f in sorted(set(idx['weight_map'].values())):
        for k, t in read_tensors(os.path.join(BASE, f)):
            shard[k] = t; size += t.numel() * t.element_size()
            if size > 1 << 29: flush()
        flush()
        os.remove(os.path.join(BASE, f))        # the disk is small: drop each original once copied
    json.dump({'metadata': {'resharded': True}, 'weight_map': new_map}, open(idx_path, 'w'))
    log('re-sharded into', n, 'files')
if args.reshard_only:
    sys.exit(0)

# ---------- model ----------
from transformers import AutoProcessor, Qwen3VLForConditionalGeneration, BitsAndBytesConfig, Trainer, TrainingArguments, TrainerCallback
from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training

SRC = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'UI_Voyager_finetune.py'), encoding='utf-8').read()
SYSTEM = re.search(r'SYSTEM = r"""(.*?)"""', SRC, re.S).group(1)

processor = AutoProcessor.from_pretrained(BASE)
model = Qwen3VLForConditionalGeneration.from_pretrained(
    BASE, dtype=torch.float32, device_map={'': 0}, low_cpu_mem_usage=True, use_kernels=False,
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float32,
                                           bnb_4bit_use_double_quant=True))
log('loaded, GPU GB', round(torch.cuda.memory_allocated() / 1e9, 2))
model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True, gradient_checkpointing_kwargs={'use_reentrant': False})
if os.path.isdir(PREV_LORA) and not args.fresh:
    model = PeftModel.from_pretrained(model, PREV_LORA, is_trainable=True)
    log('continuing from', PREV_LORA)
else:
    model = get_peft_model(model, LoraConfig(
        r=16, lora_alpha=32, lora_dropout=0.05, task_type='CAUSAL_LM',
        target_modules=r'.*language_model.*\.(q_proj|k_proj|v_proj|o_proj|gate_proj|up_proj|down_proj)'))
model.print_trainable_parameters()
log('GPU GB after LoRA', round(torch.cuda.memory_allocated() / 1e9, 2))

def load_image(path):
    im = Image.open(path).convert('RGB'); s = 1000 / max(im.size)
    return im.resize((int(im.width * s), int(im.height * s))) if s < 1 else im

def build(r, with_answer):
    msgs = [{'role': 'system', 'content': [{'type': 'text', 'text': SYSTEM}]},
            {'role': 'user', 'content': [{'type': 'image'}, {'type': 'text', 'text': r['messages'][0]['content']}]}]
    if with_answer:
        msgs.append({'role': 'assistant', 'content': [{'type': 'text', 'text': r['messages'][1]['content']}]})
    return processor.apply_chat_template(msgs, tokenize=False, add_generation_prompt=not with_answer)

class Ds(torch.utils.data.Dataset):
    def __init__(self, rows_): self.rows = rows_
    def __len__(self): return len(self.rows)
    def __getitem__(self, i): return self.rows[i]

def collate(batch):
    r = batch[0]; img = load_image(r['image_path'])
    full = processor(text=[build(r, True)], images=[img], return_tensors='pt')
    prompt = processor(text=[build(r, False)], images=[img], return_tensors='pt')
    labels = full['input_ids'].clone(); labels[:, :prompt['input_ids'].shape[1]] = -100
    full['labels'] = labels
    return full

class Progress(TrainerCallback):
    def on_log(self, a, state, control, logs=None, **kw):
        log(f'step {state.global_step}/{state.max_steps}', json.dumps(logs or {}))

targs = TrainingArguments(
    output_dir=CK, per_device_train_batch_size=1, gradient_accumulation_steps=8, num_train_epochs=args.epochs,
    learning_rate=5e-5 if not args.fresh else 1e-4, lr_scheduler_type='cosine', warmup_steps=10,
    fp16=False, bf16=False, logging_steps=5, save_strategy='steps', save_steps=20, save_total_limit=2,
    report_to='none', remove_unused_columns=False, gradient_checkpointing=True,
    gradient_checkpointing_kwargs={'use_reentrant': False}, optim='adamw_torch', dataloader_num_workers=0)
class AnswerOnlyTrainer(Trainer):
    """Only the answer (the last tokens) is trained on, so only those positions get logits: the full-vocabulary float32
    logits over the whole ~1.4k-token prompt are ~0.85 GB and did not fit next to the model on an 8 GB card."""
    def compute_loss(self, model, inputs, return_outputs=False, num_items_in_batch=None):
        labels = inputs.pop('labels')
        start = int((labels[0] != -100).nonzero()[0])          # first answer token
        keep = labels.shape[1] - start + 1                    # logits at start-1 .. end predict start .. end+1
        out = model(**inputs, logits_to_keep=keep)
        logits = out.logits[:, :-1, :].float()
        target = labels[:, start:].to(logits.device)
        loss = torch.nn.functional.cross_entropy(logits.reshape(-1, logits.size(-1)), target.reshape(-1),
                                                 ignore_index=-100, reduction='sum')
        loss = loss / (num_items_in_batch if num_items_in_batch is not None else (target != -100).sum())
        return (loss, out) if return_outputs else loss

trainer = AnswerOnlyTrainer(model=model, args=targs, train_dataset=Ds(train_rows), data_collator=collate, callbacks=[Progress()])
trainer.model_accepts_loss_kwargs = True      # the loss above is already divided by the tokens of the whole accumulated batch
ck = sorted(glob.glob(CK + '/checkpoint-*'), key=lambda p: int(p.rsplit('-', 1)[1]))
if ck: log('resuming from', ck[-1])
t0 = time.time()
trainer.train(resume_from_checkpoint=ck[-1] if ck else None)
model.save_pretrained(LORA_OUT)
log(f'TRAINING FINISHED in {(time.time() - t0) / 3600:.1f} h, LoRA saved to', LORA_OUT)
