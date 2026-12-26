"""Inline every oneX app into one self-contained .html, then build one.html (the mother page holding all of them)."""
import re, json, pathlib
D = pathlib.Path(__file__).resolve().parent
OUT = D / 'dist'; OUT.mkdir(exist_ok=True)
APPS = {'word': 'oneword', 'sheet': 'onesheet', 'slide': 'oneslide', 'idea': 'oneidea', 'site': 'onesite', 'draw': 'onedraw', 'band': 'oneband', 'lang': 'onelang', 'qr': 'oneqr', 'invoice': 'oneinvoice', 'form': 'oneform'}

def inline(app_dir):
    base = D / app_dir
    html = (base / 'index.html').read_text(encoding='utf-8')
    def css(m):
        return '<style>\n' + (base / m.group(1)).read_text(encoding='utf-8') + '\n</style>'
    def js(m):
        src = (base / m.group(1)).read_text(encoding='utf-8').replace('</script', '<\\/script')
        return '<script>\n' + src + '\n</script>'
    html = re.sub(r'<link rel="stylesheet" href="((?!https?:)[^"?]+)(?:\?[^"]*)?">', css, html)
    html = re.sub(r'<script src="((?!https?:)[^"?]+)(?:\?[^"]*)?"></script>', js, html)
    assert not re.search(r'(href|src)="(?!https?:|#|data:)[^"]+\.(css|js)', html), app_dir + ': unresolved local asset'
    head = '<!doctype html>\n<html lang="en">\n'
    if 'name="viewport"' not in html:
        html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">', 1)
    return head + html + '\n</html>\n'

src = {}
for app_id, d in APPS.items():
    h = inline(d); src[app_id] = h
    (OUT / f'{d}.html').write_text(h, encoding='utf-8')
# oneBand is also used on its own (recording from disk, the claude.ai Artifact): keep a single-file copy in its folder
(D / 'oneband' / 'dist').mkdir(exist_ok=True)
(D / 'oneband' / 'dist' / 'oneBand.html').write_text(src['band'], encoding='utf-8')
import subprocess, sys
subprocess.run([sys.executable, str(D / 'onepdf' / 'build.py')], check=True, stdout=subprocess.DEVNULL)
pdf = (D / 'onepdf' / 'index.html').read_text(encoding='utf-8'); src['pdf'] = pdf
(OUT / 'onepdf.html').write_text(pdf, encoding='utf-8')

shell = (D / 'shell' / 'shell.html').read_text(encoding='utf-8')
blob = json.dumps(src, ensure_ascii=False).replace('</', '<\\/').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
shell = shell.replace('/*M3_CSS*/', (D / 'shared' / 'm3.css').read_text(encoding='utf-8'))
core_js = (D / 'shared' / 'core.js').read_text(encoding='utf-8') + '\n' + (D / 'oneform' / 'js' / 'index.js').read_text(encoding='utf-8')  # the home screen lists forms too
shell = shell.replace('/*CORE_JS*/', core_js.replace('</script', '<\\/script'))
shell = shell.replace('/*APP_SRC*/', blob)
(OUT / 'one.html').write_text(shell.replace('<!--CLOUD-->', ''), encoding='utf-8')
# oeper.dev build: same page plus cloud saving (needs /shared/account.js from the site)
cloud = (D / 'shell' / 'cloud.js').read_text(encoding='utf-8')
# epic AI assistant (optional, off unless enabled in oeper.dev/settings) — shared/one-ai.js on the site
# The site's colour themes (id -> light/dark + accent), so one can follow the theme chosen on oeper.dev. Read from theme-boot.js.
tb = (D.parent / 'shared' / 'theme-boot.js').read_text(encoding='utf-8')
themes = {m.group(1): {'dark': m.group(3) == 'true', 'swatch': m.group(2)} for m in re.finditer(r"'([a-z-]+)': \{\s*name: '[^']*',\s*swatch: '(#[0-9a-fA-F]{6})',\s*dark: (true|false)", tb)}
assert len(themes) > 10 and 'material-dark' in themes, 'could not read the site themes from theme-boot.js'
themes_js = '<script>window.ONE_SITE_THEMES = ' + json.dumps(themes) + ';</script>\n'
# installable web app: manifest, icons and a service worker (one/manifest.json, one/sw.js, one/icons/) so the page can be installed on Windows, Mac, Android and iOS and opens offline
pwa_head = '<link rel="manifest" href="/one/manifest.json">\n<meta name="theme-color" content="#3f5aa8">\n<link rel="apple-touch-icon" href="/one/icons/apple-touch-icon.png">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="one">\n'
pwa_js = '<script>if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/one/sw.js", { scope:"/one/" }).catch(() => {}));</script>\n'
site = shell.replace('<head>', '<head>' + themes_js + pwa_head, 1).replace('<!--CLOUD-->', pwa_js + '<script type="module">\n' + cloud.replace('</script', '<\\/script') + '\n</script>\n<script type="module" src="/shared/one-ai.js?v=58"></script>\n<script type="module">import "/shared/settings-sync.js?v=3";</script>')
(OUT / 'one-oeper.html').write_text(site, encoding='utf-8')
# published copy: oeper.dev/one
(D.parent / 'one' / 'index.html').write_text(site, encoding='utf-8')
for f in sorted(OUT.iterdir()): print(f'{f.name:16} {f.stat().st_size/1024:8.0f} KB')
