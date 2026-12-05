"""Tap accuracy of a model served by LM Studio on held-out examples (the explore zips made after training).
usage: python evalvoy.py <model-id> [n]"""
import base64, glob, io, json, os, re, sys, time, urllib.request, zipfile
from PIL import Image

SRC = open(r'C:\Users\Taeji\Downloads\oeperweb\epicai-training\UI_Voyager_finetune.py', encoding='utf-8').read()
SYSTEM = re.search(r'SYSTEM = r"""(.*?)"""', SRC, re.S).group(1)
MODEL = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 1000
URL = 'http://localhost:1234/v1/chat/completions'

rows = []
HELD_OUT = ('epicai-training-explore-1792500011.zip', 'epicai-training-explore-1792502356.zip')   # made after the October run, never trained on
for z in [os.path.join(r'G:\My Drive\epicai-training', n) for n in HELD_OUT]:
    zf = zipfile.ZipFile(z)
    for line in zf.read('train.jsonl').decode('utf-8').splitlines():
        r = json.loads(line); r['zip'] = zf; rows.append(r)
rows = rows[:N]

def img_b64(r):
    im = Image.open(io.BytesIO(r['zip'].read(r['images'][0]))).convert('RGB')
    s = 1000 / max(im.size)
    if s < 1: im = im.resize((int(im.width * s), int(im.height * s)))
    b = io.BytesIO(); im.save(b, 'PNG'); return base64.b64encode(b.getvalue()).decode()

hits = bad = 0; t0 = time.time(); per = []
for i, r in enumerate(rows):
    body = {'model': MODEL, 'temperature': 0, 'max_tokens': 160, 'messages': [
        {'role': 'system', 'content': SYSTEM},
        {'role': 'user', 'content': [{'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + img_b64(r)}},
                                     {'type': 'text', 'text': r['messages'][0]['content']}]}]}
    req = urllib.request.Request(URL, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    text = json.loads(urllib.request.urlopen(req, timeout=300).read())['choices'][0]['message']['content']
    m = re.search(r'"coordinate":\s*\[\s*(\d+)[^\d]+(\d+)', text)
    if not m: bad += 1; per.append(0); continue
    x, y = int(m.group(1)), int(m.group(2)); l, t, rr, b = r['box']
    h = int(l <= x <= rr and t <= y <= b); hits += h; per.append(h)
    if i % 10 == 9: print(f'{i + 1}/{len(rows)} hits {hits} ({time.time() - t0:.0f}s)', flush=True)
print(f'RESULT {MODEL}: {hits}/{len(rows)} = {100 * hits / len(rows):.1f}%  unreadable {bad}  ({time.time() - t0:.0f}s)')
json.dump(per, open(f'per-{re.sub(r"[^a-z0-9]+", "_", MODEL.lower())}.json', 'w'))
