"""Builds UI_Voyager_finetune_v5.py (the Colab notebook source for the NEXT training run) from UI_Voyager_finetune.py.
What changes compared with the first notebook (the first one scored on a random split of all zips, which leaks near-identical screens):
  - held-out = the two October explore zips, the SAME 148 screens eval_taps.py uses, so the numbers compare with
    original 76.4% / ft 79.7% / ft2 88.5% (LM Studio, Q4 GGUF);
  - new screens that look like a held-out one are dropped before training (24x48 grey thumbnail, mean difference < 6/255);
  - training CONTINUES from the ft2 adapter (out/lora-local-2026-12-06) at a lower learning rate, and mixes in 200 synthetic rehearsal examples;
  - the result goes to out/lora-colab-v5 (nothing in out/lora* is overwritten) and RESULT-v5.txt; no GGUF step here (run the make_gguf notebook,
    or `merge_local.py` + `finish_local.sh` on the PC, pointing at the new folder).
Run: python make_v5.py && python make_notebook.py"""
import os, re

here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'UI_Voyager_finetune.py'), encoding='utf-8').read()


def swap(old_start, old_end, new):
    global src
    a = src.index(old_start)
    b = src.index(old_end, a) + len(old_end)
    src = src[:a] + new + src[b:]


# ---- title cell
swap('# # Fine-tune UI-Voyager', '# Honest limits: this notebook was written without being run on a Colab GPU. If a cell fails, send me the error text.',
'''# # UI-Voyager v5: continue training from ft2 (LoRA, Colab free T4)
#
# **Before you run:** put every `epicai-training-*.zip` you want used in Google Drive > `epicai-training` (the two October explore zips stay as the
# held-out test and are never trained on). Runtime > Change runtime type > **T4 GPU**, then Runtime > Run all. Google will ask you to allow Drive access:
# that permission is yours to give.
#
# It continues from the ft2 adapter (`out/lora-local-2026-12-06`), trains on the newer screens plus 200 synthetic rehearsal examples, then scores the
# SAME 148 held-out screens as `eval_taps.py` (original 76.4%, ft 79.7%, ft2 88.5%). The result is saved to `out/lora-colab-v5` and `out/RESULT-v5.txt`.
# Honest limit: scoring here uses bitsandbytes 4-bit, the PC score uses a Q4 GGUF, so compare the two only roughly.''')

# ---- config
src = src.replace("EPOCHS = 2", "EPOCHS = 2\nLR = 5e-5          # lower than the first run: this continues from an adapter that is already good\nNEW_LORA = OUT_DIR + '/lora-colab-v5'\nPREV_LORA = OUT_DIR + '/lora-local-2026-12-06'     # ft2\nHELD_OUT = ['epicai-training-explore-1792500011.zip', 'epicai-training-explore-1792502356.zip']\nSYNTH = 200", 1)

# ---- data cell
swap("DATA = '/content/data'", "print('train', len(train_rows), 'eval', len(eval_rows))",
'''DATA = '/content/data'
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
print('train', len(train_rows), '(dropped', dropped, 'that look like held-out screens)', 'eval', len(eval_rows))''')

# ---- baseline cell: ft2's own score is the starting point (scoring it here would need the adapter loaded first)
swap("BASE_FILE = OUT_DIR + '/baseline.json'", "    json.dump({'hit': before}, open(BASE_FILE, 'w'))",
"before = 0.885   # ft2 on the same held-out screens, measured on the PC (LM Studio, Q4 GGUF) on 2026-12-06")

# ---- training cell: continue from ft2
swap("model = get_peft_model(model, LoraConfig(", "model.print_trainable_parameters()",
'''from peft import PeftModel
assert os.path.isdir(PREV_LORA), 'ft2 adapter not found in Drive: ' + PREV_LORA
model = PeftModel.from_pretrained(model, PREV_LORA, is_trainable=True)
print('continuing from', PREV_LORA)
model.print_trainable_parameters()''')
src = src.replace("learning_rate=1e-4", "learning_rate=LR", 1)
src = src.replace("model.save_pretrained(OUT_DIR + '/lora')\nprint('LoRA saved to', OUT_DIR + '/lora')", "model.save_pretrained(NEW_LORA)\nprint('LoRA saved to', NEW_LORA)", 1)
src = src.replace("score(eval_rows)\nsummary", "score(eval_rows, n=len(eval_rows))\nsummary", 1)
src = src.replace("open(OUT_DIR + '/RESULT.txt', 'w').write('TRAINING FINISHED\\n' + summary + '\\n')", "open(OUT_DIR + '/RESULT-v5.txt', 'w').write('V5 TRAINING FINISHED\\n' + summary + '\\n')", 1)

src = src.replace('## 3. Score the ORIGINAL model first', '## 3. Starting point (ft2)', 1)
src = src.replace('# "Hit" = the click it asks for lands inside the real button. Run this before training and again after.', '# "Hit" = the click it asks for lands inside the real button. ft2 starts at 88.5% (measured on the PC); the score after training uses the same screens.', 1)

# ---- drop the GGUF part (everything from the merge cell on)
cut = src.find('# ## 5')
if cut < 0:
    m = re.search(r'\n# %% \[markdown\]\n# ##[^\n]*(merge|GGUF|Merge)', src)
    cut = m.start() if m else -1
if cut > 0:
    src = src[:cut].rstrip() + '\n'
open(os.path.join(here, 'UI_Voyager_finetune_v5.py'), 'w', encoding='utf-8').write(src)
print('wrote UI_Voyager_finetune_v5.py', len(src.splitlines()), 'lines')
