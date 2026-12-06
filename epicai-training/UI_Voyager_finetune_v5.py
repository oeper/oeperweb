# %% [markdown]
# # UI-Voyager v5: continue training from ft2 (LoRA, Colab free T4)
#
# **Before you run:** put every `epicai-training-*.zip` you want used in Google Drive > `epicai-training` (the two October explore zips stay as the
# held-out test and are never trained on). Runtime > Change runtime type > **T4 GPU**, then Runtime > Run all. Google will ask you to allow Drive access:
# that permission is yours to give.
#
# It continues from the ft2 adapter (`out/lora-local-2026-12-06`), trains on the newer screens plus 200 synthetic rehearsal examples, then scores the
# SAME 148 held-out screens as `eval_taps.py` (original 76.4%, ft 79.7%, ft2 88.5%). The result is saved to `out/lora-colab-v5` and `out/RESULT-v5.txt`.
# Honest limit: scoring here uses bitsandbytes 4-bit, the PC score uses a Q4 GGUF, so compare the two only roughly.

# %%
from google.colab import drive
drive.mount('/content/drive')

DRIVE_DIR = '/content/drive/MyDrive/epicai-training'    # put epicai-training-*.zip files here
OUT_DIR = '/content/drive/MyDrive/epicai-training/out'  # the LoRA and the merged model are saved here
BASE = 'MarsXL/UI-Voyager'
MAX_TRAIN = 3000     # examples used for training at most
EPOCHS = 2
LR = 5e-5          # lower than the first run: this continues from an adapter that is already good
NEW_LORA = OUT_DIR + '/lora-colab-v5'
PREV_LORA = OUT_DIR + '/lora-local-2026-12-06'     # ft2
HELD_OUT = ['epicai-training-explore-1792500011.zip', 'epicai-training-explore-1792502356.zip']
SYNTH = 200
import os, glob
# Hugging Face downloads stalled for over an hour on the new 'xet' downloader: use the plain one, and give up on a silent connection after 60 s so it retries
os.environ['HF_HUB_DISABLE_XET'] = '1'
os.environ['HF_HUB_DOWNLOAD_TIMEOUT'] = '60'
CK = OUT_DIR + '/checkpoints'   # training saves here every 40 steps and picks up from the newest one after a disconnect
os.makedirs(OUT_DIR, exist_ok=True)
print(glob.glob(DRIVE_DIR + '/*.zip'))

# %%
!pip -q install -U "transformers>=4.57" peft accelerate bitsandbytes datasets pillow
import transformers, torch
print(transformers.__version__, torch.cuda.get_device_name(0))

# %% [markdown]
# ## 1. Load the examples
# Every zip is unpacked on its own; images are named by timestamp so they never collide.

# %%
import json, random, zipfile, shutil
from PIL import Image

DATA = '/content/data'
shutil.rmtree(DATA, ignore_errors=True)

def thumb(im):
    return list(im.convert('L').resize((24, 48)).getdata())

def similar(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a) < 6      # mean abs grey difference out of 255

rows, eval_rows, held_thumbs = [], [], []
for z in sorted(glob.glob(DRIVE_DIR + '/*.zip')):
    name = os.path.basename(z)
    d = os.path.join(DATA, os.path.splitext(name)[0])
    zipfile.ZipFile(z).extractall(d)
    part = []
    for line in open(os.path.join(d, 'train.jsonl'), encoding='utf-8'):
        r = json.loads(line)
        r['image_path'] = os.path.join(d, r['images'][0]); r['zip'] = name
        part.append(r)
    if name in HELD_OUT:
        eval_rows += part
        held_thumbs += [thumb(Image.open(r['image_path'])) for r in part]
        continue
    if 'synthetic' in name:
        random.Random(3).shuffle(part); part = part[:SYNTH]
    rows += part
print('held-out examples:', len(eval_rows), '| candidate training examples:', len(rows))
assert eval_rows, 'the two October explore zips must be in the Drive folder (they are the held-out test)'

keep, dropped, cache = [], 0, {}
for r in rows:
    p = r['image_path']
    if p not in cache:
        t = thumb(Image.open(p)); cache[p] = any(similar(t, h) for h in held_thumbs)
    if cache[p]: dropped += 1
    else: keep.append(r)
random.Random(1).shuffle(keep)
train_rows = keep[:MAX_TRAIN]
print('train', len(train_rows), '(dropped', dropped, 'that look like held-out screens)', 'eval', len(eval_rows))

# %%
# Sanity check: the red dot must sit on the named button.
from PIL import ImageDraw
import re
def centre(r):
    m = re.search(r'"coordinate":\s*\[\s*(\d+)\s*,\s*(\d+)', r['messages'][1]['content'])
    return int(m.group(1)), int(m.group(2))
for r in train_rows[:3]:
    im = Image.open(r['image_path']).convert('RGB'); w, h = im.size
    x, y = centre(r)
    ImageDraw.Draw(im).ellipse([x / 999 * w - 12, y / 999 * h - 12, x / 999 * w + 12, y / 999 * h + 12], outline='red', width=5)
    print(r['messages'][0]['content'].split('The user query: ')[1].split('\n')[0])
    display(im.resize((w // 3, h // 3)))

# %% [markdown]
# ## 2. The model and UI-Voyager's own system prompt

# %%
import torch
from transformers import AutoProcessor, Qwen3VLForConditionalGeneration, BitsAndBytesConfig

SYSTEM = r"""# Tools

You may call one or more functions to assist with the user query.

You are provided with function signatures within <tools></tools> XML tags:
<tools>
{"type": "function", "function": {"name": "mobile_use", "description": "Use a touchscreen to interact with a mobile device, and take screenshots.\\n* This is an interface to a mobile device with touchscreen. You can perform actions like clicking, typing, swiping, etc.\\n* Some applications may take time to start or process actions, so you may need to wait and take successive screenshots to see the results of your actions.\\n* The screen's resolution is 999x999.\\n* Make sure to click any buttons, links, icons, etc with the cursor tip in the center of the element. Don't click boxes on their edges unless asked.", "parameters": {"properties": {"action": {"description": "The action to perform. The available actions are:\\n* `click`: Click the point on the screen with coordinate (x, y).\\n* `long_press`: Press the point on the screen with coordinate (x, y) for specified seconds.\\n* `swipe`: Swipe from the starting point with coordinate (x, y) to the end point with coordinates2 (x2, y2).\\n* `type`: Input the specified text into the activated input box.\\n* `answer`: Output the answer.\\n* `system_button`: Press the system button.\\n* `wait`: Wait specified seconds for the change to happen.\\n* `terminate`: Terminate the current task and report its completion status.", "enum": ["click", "long_press", "swipe", "type", "answer", "system_button", "wait", "terminate"], "type": "string"}, "coordinate": {"description": "(x, y): The x (pixels from the left edge) and y (pixels from the top edge) coordinates to move the mouse to. Required only by `action=click`, `action=long_press`, and `action=swipe`.", "type": "array"}, "coordinate2": {"description": "(x, y): The x (pixels from the left edge) and y (pixels from the top edge) coordinates to move the mouse to. Required only by `action=swipe`.", "type": "array"}, "text": {"description": "Required only by `action=type` and `action=answer`.", "type": "string"}, "time": {"description": "The seconds to wait. Required only by `action=long_press` and `action=wait`.", "type": "number"}, "button": {"description": "Back means returning to the previous interface, Home means returning to the desktop, Menu means opening the application background menu, and Enter means pressing the enter. Required only by `action=system_button`", "enum": ["Back", "Home", "Menu", "Enter"], "type": "string"}, "status": {"description": "The status of the task. Required only by `action=terminate`.", "type": "string", "enum": ["success", "failure"]}}, "required": ["action"], "type": "object"}}}
</tools>

For each function call, return a json object with function name and arguments within <tool_call></tool_call> XML tags:
<tool_call>
{"name": <function-name>, "arguments": <args-json-object>}
</tool_call>

# Response format

Response format for every step:
1) Thought: one concise sentence explaining the next move (no multi-step reasoning).
2) Action: a short imperative describing what to do in the UI.
3) A single <tool_call>...</tool_call> block containing only the JSON: {"name": <function-name>, "arguments": <args-json-object>}.

Rules:
- Output exactly in the order: Thought, Action, <tool_call>.
- Be brief: one sentence for Thought, one for Action.
- Do not output anything else outside those three parts.
- If finishing, use action=terminate in the tool call.
- If the user query is to find an answer to a specific question and you have determined, provided or confirmed the answer, use action=terminate and status=success in the tool call to end the task."""

from huggingface_hub import snapshot_download
for attempt in range(1, 6):
    try:
        snapshot_download(BASE, max_workers=4)
        break
    except Exception as e:
        print('download attempt', attempt, 'failed:', repr(e)[:200], '- retrying')
processor = AutoProcessor.from_pretrained(BASE)
model = Qwen3VLForConditionalGeneration.from_pretrained(
    BASE, torch_dtype=torch.float16, device_map='auto',
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16, bnb_4bit_use_double_quant=True))
print(torch.cuda.memory_allocated() / 1e9, 'GB')

def load_image(path):
    im = Image.open(path).convert('RGB')
    s = 1000 / max(im.size)          # about 450 image tokens for a phone screen
    return im.resize((int(im.width * s), int(im.height * s))) if s < 1 else im

def build(r, with_answer):
    msgs = [{'role': 'system', 'content': [{'type': 'text', 'text': SYSTEM}]},
            {'role': 'user', 'content': [{'type': 'image'}, {'type': 'text', 'text': r['messages'][0]['content']}]}]
    if with_answer:
        msgs.append({'role': 'assistant', 'content': [{'type': 'text', 'text': r['messages'][1]['content']}]})
    return processor.apply_chat_template(msgs, tokenize=False, add_generation_prompt=not with_answer)

# %% [markdown]
# ## 3. Starting point (ft2)
# "Hit" = the click it asks for lands inside the real button. ft2 starts at 88.5% (measured on the PC); the score after training uses the same screens.

# %%
@torch.no_grad()
def score(rows_, n=60):
    model.eval()
    hits = fmt_bad = 0
    rows_ = rows_[:n]
    for r in rows_:
        inp = processor(text=[build(r, False)], images=[load_image(r['image_path'])], return_tensors='pt').to(model.device)
        out = model.generate(**inp, max_new_tokens=160, do_sample=False)
        text = processor.batch_decode(out[:, inp['input_ids'].shape[1]:], skip_special_tokens=True)[0]
        m = re.search(r'"coordinate":\s*\[\s*(\d+)[^\d]+(\d+)', text)
        if not m:
            fmt_bad += 1
            continue
        x, y = int(m.group(1)), int(m.group(2)); l, t, rr, b = r['box']
        hits += int(l <= x <= rr and t <= y <= b)
    print(f'hit rate {hits}/{len(rows_)} = {100 * hits / len(rows_):.0f}%   (unreadable answers: {fmt_bad})')
    return hits / len(rows_)

before = 0.885   # ft2 on the same held-out screens, measured on the PC (LM Studio, Q4 GGUF) on 2026-12-06

# %% [markdown]
# ## 4. Train the LoRA (language model only, the vision part stays frozen)

# %%
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from transformers import Trainer, TrainingArguments

if hasattr(model, 'peft_config'):      # this cell was run before (it failed half-way): start again from the plain model
    model = model.unload()
model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)
from peft import PeftModel
assert os.path.isdir(PREV_LORA), 'ft2 adapter not found in Drive: ' + PREV_LORA
model = PeftModel.from_pretrained(model, PREV_LORA, is_trainable=True)
print('continuing from', PREV_LORA)
model.print_trainable_parameters()

class Ds(torch.utils.data.Dataset):
    def __init__(self, rows_): self.rows = rows_
    def __len__(self): return len(self.rows)
    def __getitem__(self, i): return self.rows[i]

def collate(batch):            # batch size is 1: gradient accumulation does the rest
    r = batch[0]
    img = load_image(r['image_path'])
    full = processor(text=[build(r, True)], images=[img], return_tensors='pt')
    prompt = processor(text=[build(r, False)], images=[img], return_tensors='pt')
    labels = full['input_ids'].clone()
    labels[:, :prompt['input_ids'].shape[1]] = -100      # only the answer is trained on
    full['labels'] = labels
    return full

args = TrainingArguments(
    output_dir=CK, per_device_train_batch_size=1, gradient_accumulation_steps=8,
    num_train_epochs=EPOCHS, learning_rate=LR, lr_scheduler_type='cosine', warmup_steps=20,
    fp16=True, logging_steps=10, save_strategy='steps', save_steps=40, save_total_limit=2,   # a checkpoint on Drive every 40 steps
    report_to='none', remove_unused_columns=False, gradient_checkpointing=True, optim='paged_adamw_8bit')
trainer = Trainer(model=model, args=args, train_dataset=Ds(train_rows), data_collator=collate)
ckpts = sorted(glob.glob(CK + '/checkpoint-*'), key=lambda p: int(p.rsplit('-', 1)[1]))
if ckpts: print('resuming from', ckpts[-1])
trainer.train(resume_from_checkpoint=ckpts[-1] if ckpts else None)
model.save_pretrained(NEW_LORA)
print('LoRA saved to', NEW_LORA)

# %%
after = score(eval_rows, n=len(eval_rows))
summary = f'before {100 * before:.0f}%  ->  after {100 * after:.0f}%   ({len(train_rows)} train examples, {EPOCHS} epochs)'
print(summary)
open(OUT_DIR + '/RESULT-v5.txt', 'w').write('V5 TRAINING FINISHED\n' + summary + '\n')   # look for this file in Drive, even from your phone

# %% [markdown]
