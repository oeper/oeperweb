#!/usr/bin/env bash
# After train_local.py: merge the new LoRA, make a GGUF and install it in LM Studio as epicai/UI-Voyager-ft2.
# Disk-light order (this PC has <10 GB free): merge, deleting each base shard once read -> convert straight to q8_0 -> requantize to Q4_K_S.
# usage: bash finish_local.sh <work dir with base/ lora/ and venv python> <llama.cpp dir> <llama bin dir>
set -euo pipefail
W="$1"; L="$2"; B="$3"
PY="${PY:-$W/venv/Scripts/python.exe}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/.lmstudio/models/epicai/UI-Voyager-ft2"
cd "$W"
# merge_local.py copies the tokenizer/config files itself (never the base's index: it names the base's own shards)
"$PY" "$HERE/merge_local.py" "$W/lora" "$W/base" "$W/merged" --consume
rm -rf "$W/base"
"$PY" "$L/convert_hf_to_gguf.py" "$W/merged" --outfile "$W/ft2-q8_0.gguf" --outtype q8_0
rm -rf "$W/merged"
mkdir -p "$DEST"
"$B/llama-quantize.exe" --allow-requantize "$W/ft2-q8_0.gguf" "$DEST/ui-voyager-ft2-Q4_K_S.gguf" Q4_K_S
rm -f "$W/ft2-q8_0.gguf"
# the LoRA only touches the language model: the vision projector is unchanged
cp "$HOME/.lmstudio/models/epicai/UI-Voyager-ft/mmproj-ui-voyager-ft-f16.gguf" "$DEST/mmproj-ui-voyager-ft2-f16.gguf"
ls -la "$DEST"
echo FINISHED
