#!/usr/bin/env python3
"""Make the Android app's page: dist/pandora-dee.html with Tailwind compiled in, so the phone needs no CDN for
the basics (build.py already inlines marked, DOMPurify and KaTeX with its fonts). Writes android/proj/assets/index.html."""
import re, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
s = open(os.path.join(ROOT, 'dist', 'pandora-dee.html'), encoding='utf-8').read()
css = open(os.path.join(ROOT, 'dist', 'tw.css'), encoding='utf-8').read()
a = s.index('<script src="https://cdn.tailwindcss.com/3.4.17"></script>'); b = s.index('</script>', s.index('<script>', a)) + len('</script>')
s = s[:a] + '<style id="tw-compiled">\n' + css + '\n</style>' + s[b:]
for a_, b_ in [('<script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"', '<script async src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"'),
               ('<script src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"', '<script defer src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"'),
               ('<script src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js"', '<script defer src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js"')]:
    assert s.count(a_) == 1; s = s.replace(a_, b_)
m = re.search(r'<link rel="stylesheet" href="https://fonts.googleapis.com[^"]*">', s); s = s.replace(m.group(0), m.group(0)[:-1] + ' media="print" onload="this.media=\'all\'">')

# KaTeX is already in the page (build.py inlines it); from Jade Vault 2.22: the terminal and ONNX Runtime
# the terminal (xterm.js) is in the page too, so it works offline (2.22)
V = os.path.join(ROOT, 'app', 'vendor')
for tag, f in [('<script defer src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"></script>', 'xterm/xterm.js'),
               ('<script defer src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js"></script>', 'xterm/addon-fit.js')]:
    js = open(os.path.join(V, f)).read().replace('//# sourceMappingURL=', '//# sourceMappingURL_removed=')
    assert s.count(tag) == 1 and '</script' not in js.lower(), f
    s = s.replace(tag, '<script>' + js + '</script>')
# ONNX Runtime ships as the app's own files (too big to inline): assets/ort/
import shutil
os.makedirs(os.path.join(ROOT, 'android', 'proj', 'assets', 'ort'), exist_ok=True)
for f in os.listdir(os.path.join(V, 'ort')):
    shutil.copyfile(os.path.join(V, 'ort', f), os.path.join(ROOT, 'android', 'proj', 'assets', 'ort', f))
# LiteRT the same way: assets/litert/ (its WebAssembly runtime and the bundle the litert tool loads)
os.makedirs(os.path.join(ROOT, 'android', 'proj', 'assets', 'litert'), exist_ok=True)
for f in os.listdir(os.path.join(V, 'litert')):
    if f.endswith('.md'):
        continue
    shutil.copyfile(os.path.join(V, 'litert', f), os.path.join(ROOT, 'android', 'proj', 'assets', 'litert', f))

if not s.lstrip().lower().startswith('<!doctype'):   # the web page has its own doctype since 2.10.9
    s = '<!doctype html>\n<html lang="en">\n' + s + '\n</html>\n'
os.makedirs(os.path.join(ROOT, 'android', 'proj', 'assets'), exist_ok=True)
open(os.path.join(ROOT, 'android', 'proj', 'assets', 'index.html'), 'w', encoding='utf-8').write(s); print('index.html', len(s))
