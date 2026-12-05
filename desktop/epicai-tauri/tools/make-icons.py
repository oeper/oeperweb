"""Makes the Tauri app's icons from the 1024 px master (../../epicai/assets/icon.png, drawn by desktop/epicai/tools/make-icons.js).

Windows: the face on a rounded square (a sharp full-bleed square looked wrong on the taskbar next to other apps).
macOS:   Apple's icon grid: an 824 px rounded square centred on a 1024 canvas with a soft shadow, written as icon.icns.
Also copies the black-and-clear menu-bar picture (trayTemplate@2x.png) for the macOS tray.

usage:  python tools/make-icons.py      (from desktop/epicai-tauri; needs Pillow)
"""
import os
import shutil
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, '..', 'epicai', 'assets')
OUT = os.path.join(ROOT, 'src-tauri', 'icons')
SS = 4  # supersampling for smooth corners


def rounded_mask(size, box, radius):
    """an anti-aliased rounded-rectangle mask, drawn big and scaled down"""
    m = Image.new('L', (size * SS, size * SS), 0)
    l, t, r, b = (v * SS for v in box)
    ImageDraw.Draw(m).rounded_rectangle((l, t, r - 1, b - 1), radius=radius * SS, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def windows_icon(master, size):
    """the whole square with rounded corners (radius 20%) and a 2% clear edge, like other Windows 11 app icons"""
    pad = round(size * 0.02)
    art = master.resize((size - 2 * pad, size - 2 * pad), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(art, (pad, pad))
    out.putalpha(rounded_mask(size, (pad, pad, size - pad, size - pad), max(2, (size - 2 * pad) * 0.2)))
    return out


def mac_icon(master):
    """Apple's macOS icon grid: 824 px body at (100, 100) on 1024, corner radius ~185, shadow below"""
    size, body, off, radius = 1024, 824, 100, 185
    art = master.resize((body, body), Image.LANCZOS).convert('RGBA')
    art.putalpha(rounded_mask(body, (0, 0, body, body), radius))
    shadow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    sm = rounded_mask(size, (off, off + 12, off + body, off + body + 12), radius).point(lambda a: int(a * 0.35))
    shadow.putalpha(sm)
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.alpha_composite(shadow)
    out.alpha_composite(art, (off, off))
    return out


def main():
    master = Image.open(os.path.join(ASSETS, 'icon.png')).convert('RGBA')
    os.makedirs(OUT, exist_ok=True)
    for name, s in (('32x32.png', 32), ('64x64.png', 64), ('128x128.png', 128), ('128x128@2x.png', 256), ('icon.png', 512)):
        windows_icon(master, s).save(os.path.join(OUT, name))
    # each size drawn on its own (not one image scaled by Pillow), so the corners stay crisp at 16-48 px
    sizes = [16, 24, 32, 48, 64, 256]
    imgs = [windows_icon(master, s) for s in sizes]
    imgs[-1].save(os.path.join(OUT, 'icon.ico'), format='ICO', sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
    mac_icon(master).save(os.path.join(OUT, 'icon.icns'), format='ICNS')
    shutil.copy(os.path.join(ASSETS, 'trayTemplate@2x.png'), os.path.join(OUT, 'tray-template.png'))
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
