# Training UI-Voyager on your own phone's screens

1. **Collect** (Android app, signed in as an owner): Settings > Phone control > *Save screens to train the tap model* ON. Use phone control as normal. Each screen it reads saves up to 4 examples
   ("Click on: Search" + the screenshot + the real button's centre and box). Banking/wallet/password apps and screens with a password box are never saved. Aim for 500+ examples.
2. **Export:** same screen > *Save zip to Downloads*. Copy the zip(s) into Google Drive, folder `epicai-training` (`MyDrive/epicai-training/`).
3. **Train:** open `UI_Voyager_finetune.ipynb` in Google Colab (File > Upload notebook), Runtime > Change runtime type > **T4 GPU**, run the cells top to bottom.
   It scores the ORIGINAL model first (how often its click lands inside the real button), trains a LoRA, scores again, and only then merges + converts to GGUF.
4. **Use:** put the two `.gguf` files (model + `mmproj`) in one folder under LM Studio's models directory and load it instead of `ui-voyager`.

Files: `UI_Voyager_finetune.py` is the source (cells split by `# %%`), `make_notebook.py` turns it into the `.ipynb`. The notebook has NOT been run on a real Colab GPU yet.
The prompt format is UI-Voyager's own (github.com/ui-voyager/UI-Voyager, MIT); the app and the notebook both use it verbatim.

## The loop: Colab trains, this PC hosts (added 2026-10-20)
- `python pc_sync.py watch` (PC, Google Drive for desktop at `G:\My Drive`): copies new `epicai-training-*.zip` from Downloads into Drive and, when Colab has finished, copies the GGUF + mmproj from Drive `out/` into LM Studio (`~/.lmstudio/models/epicai/UI-Voyager-ft`, the old model is left alone, a replaced file is kept as `.previous`). `status` shows `RESULT.txt` and the end of `gguf-log.txt`; `push` / `install` do one half each.
- The only manual step left is **Run all** in the Colab notebook. Colab cannot be started by a script on the free tier, and this PC's GTX 1070 (8 GB) is too small to train the 4B vision model.
- If the GGUF step of the training notebook fails, run `UI_Voyager_make_gguf.ipynb` (no training; merges `out/lora` into the base, converts, quantizes Q4_K_M with a Q8_0 fallback). Both notebooks write their command output to `out/gguf-log.txt` in Drive, so the log can be read from the PC.
- `make_notebook.py` builds both notebooks from `UI_Voyager_finetune.py` and `make_gguf.py`.

## Free-roam training in an emulator (added 2026-10-20, owner only)
- `python explore.py` roams through apps in an Android emulator (default `Small_Phone`; this PC uses `--avd Pixel_Tablet`, which is already running with a 1080x2280 size override, so add `--no-start`). It reads each screen's accessibility tree over adb, keeps a screenshot, and saves the same "Click on: <button>" examples as the phone app (`train.jsonl` + images, box on the 0-999 grid of the screenshot's own size), then taps around to reach new screens. Writes `epicai-training-explore-<time>.zip` straight into the Drive folder (`G:\My Drive\epicai-training`) for the Colab notebook.
- Safe by construction: only the emulator, only allowed apps (no Chrome, Play Store or Google login apps), never types, skips delete/reset/call/send style buttons. Install extra login-free APKs (`adb install x.apk`) and pass them with `--apps pkg1,pkg2` for variety.
- It teaches accurate tapping, not planning. Run it for hours (`--minutes 120`), then train in Colab as before.

## Training on this PC's GPU instead of Colab (2026-12-06)
`train_local.py` runs the same recipe on the GTX 1070 (8 GB, Pascal) with no Colab click needed: float32 compute (Pascal does fp16 at 1/64 speed),
plain AdamW, the base re-saved into ~0.5 GB shards read without mmap (small page file), continues from Drive `out/lora`, mixes 200 synthetic
rehearsal examples with every non-held-out explore zip, and drops any screen that looks like a held-out one (24x48 grey thumbnail, mean
difference < 6/255; exact repeats score ~0.1-0.4), so `eval_taps.py` on the two October zips stays honest. Needs a venv with
`torch==2.14.1` from the `cu126` index (the newest build that still ships Pascal kernels), `bitsandbytes`, `transformers`, `peft`, and
`MarsXL/UI-Voyager` in `<work>/base`. `python train_local.py --work <dir>`; resumes from `<work>/ckpt` after a crash; log in
`<work>/train-log.txt`. Then `bash finish_local.sh <work> <llama.cpp dir> <llama bin dir>` merges, converts, quantizes and installs it in
LM Studio as `epicai/UI-Voyager-ft2`; score it with `python eval_taps.py <model id>` (LM Studio server on :1234).
Gotchas found on the first run: `torchvision` (same cu126 index) is needed by the Qwen3-VL processor; transformers 5 fetches Triton
"hub kernels" by itself, which Windows lacks (`USE_HUB_KERNELS=0` + `use_kernels=False` in the script); the full float32 logits over the
~1.4k-token prompt (~0.85 GB) don't fit, so `AnswerOnlyTrainer` only computes logits for the answer tokens. Speed: ~84 s per optimizer
step (8 examples), about 10 s an example, at 7.7 GB of the 8 GB card. The emulator (6.4 GB committed) and this script can't run at the same
time on this PC (commit limit): explore first, close the emulator, then train.

## Making the GGUF on this PC instead of Colab (2026-12-05)
The Colab GGUF step kept dying, so it was done locally (the PC has 28 GB RAM now, but the Windows page file is only 4.4 GB, so anything that memory-maps a 5 GB file fails with "paging file is too small"):
1. venv with Python 3.12: `torch` (CPU), `transformers>=4.57`, `peft`, `safetensors`, `huggingface_hub`, `pillow`; `snapshot_download('MarsXL/UI-Voyager', local_dir='base')` (8.9 GB).
2. `python merge_local.py`: merges `G:\My Drive\epicai-training\out\lora` into `base/` ONE TENSOR AT A TIME (W += alpha/r * B @ A), reading the safetensors without mmap and writing 1 GB shards to `merged/`. Checks every LoRA key exists in the base (252/252 merged).
3. `llama.cpp/convert_hf_to_gguf.py merged --outtype f16` (git clone with `-c core.longpaths=true`), then `llama-quantize ... Q4_K_S` from the official Windows CPU release zip. The LoRA only touches the language model, so the vision projector is the original one (`mmproj` copied from `mradermacher/UI-Voyager-GGUF`).
4. Installed as `~/.lmstudio/models/epicai/UI-Voyager-ft/` (`ui-voyager-ft-Q4_K_S.gguf` + `mmproj-ui-voyager-ft-f16.gguf`), the old `ui-voyager` untouched.
5. `python eval_taps.py <lmstudio-model-id>` (LM Studio server on localhost:1234) scores tap hits on the 148 explore-zip examples, which were made AFTER the training run (held out). Result: ui-voyager 113/148 = 76.4% (5 unreadable answers), ui-voyager-ft 118/148 = 79.7% (0 unreadable), about 20% faster. A small gain (20 screens only the new one got, 15 only the old one), not proof; more real-phone data is what would move it.
