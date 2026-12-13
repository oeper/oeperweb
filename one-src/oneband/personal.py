"""Make a personal copy of oneBand with your own SoundFont inside, so it is the starting sound with nothing to load.

    python personal.py <soundfont.sf2> [output.html]

Run `python ../bundle.py` first. The copy is for your own computer: game SoundFonts are copyrighted, so never
publish it or commit it. Default output: dist/oneBand-personal.html (git ignores dist/).
"""
import base64
import html
import pathlib
import sys

here = pathlib.Path(__file__).resolve().parent
if len(sys.argv) < 2:
    sys.exit(__doc__)
font = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else here / 'dist' / 'oneBand-personal.html'
page = (here / 'dist' / 'oneBand.html').read_text(encoding='utf-8')
block = ('<script type="application/octet-stream" id="starterFont" data-name="%s">%s</script>\n'
         % (html.escape(font.name), base64.b64encode(font.read_bytes()).decode('ascii')))
# before the first script, so the font is in the page by the time the studio starts
at = page.index('<script')
out.write_text(page[:at] + block + page[at:], encoding='utf-8')
print(out, '%.1f MB' % (out.stat().st_size / 1e6))
