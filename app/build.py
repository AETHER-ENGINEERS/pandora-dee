#!/usr/bin/env python3
"""Build Pandora Dee: stitch the page together from readable files and write dist/pandora-dee.html.

    python3 app/build.py            (run from anywhere; paths are relative to the repo)

What ships is what's in these files, nothing more. Until 2.10.13 the page was the pi-netrunner base plus ~2,300
lines of exact-match edits applied at build time, so the source didn't read like the code that ran (Pandora Dee
Fae's modularity brief, 2026-12-10: "files created for an agent ought to be files the agent can easily parse").
Those edits are folded in now; the old layers are in git history (before 2.10.13).

  app/page/page.html     the page's frame: head, payloads, and markers for everything below
  app/page/css, html     the page's styles and markup, in parts
  app/core/NNx-*.js      the app's core script, in order, one leaf per feature (see app/core/INDEX.md)
  app/modules/*.js       features, each put in where the core marks it
  app/modules/NAME/*.js  the parts of a bigger module, listed in order by app/modules/NAME.js
  app/page/assets/*.txt  big one-line payloads from the original page (Live2D model, busybox, PixiJS)

Markers, each replaced by the build:
  /*@@leaf PATH@@*/       (on a line of its own)  the file app/PATH, in place of the whole line: the core's leaves,
                          the page's styles and markup, a module's parts
  /*@@include PATH@@*/    the file app/PATH, as it is (markers inside it are filled too)
  /*@@json PATH@@*/       the file app/PATH as a JSON string (node_prelude.js runs in a worker)
  /*@@gen NAME@@*/        made here from vendor files, node_modules or dist (see GEN below)
"""
import base64, gzip, json, os, re, sys
D = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(D)
NM = os.environ.get('JV_NODE_MODULES', os.path.join(ROOT, 'node_modules')) + '/'
DIST = os.path.join(ROOT, 'dist'); os.makedirs(DIST, exist_ok=True)
K = NM + 'katex/dist/'

def read(rel):
    t = open(os.path.join(D, rel), encoding='utf-8').read()
    if rel == 'modules/rust_core.js':   # the Rust core's JS glue (rust/build-wasm.sh writes it to app/vendor)
        assert t.count('/*JADE_CORE_GLUE*/') == 1
        t = t.replace('/*JADE_CORE_GLUE*/', open(os.path.join(D, 'vendor', 'jade_core.js'), encoding='utf-8').read())
    return t

def b64gz(*paths):
    return base64.b64encode(gzip.compress(b'\n'.join(open(p, 'rb').read() for p in paths), 9, mtime=0)).decode()

def inline_js(path):
    js = open(path, encoding='utf-8').read().replace('//# sourceMappingURL=', '//# sourceMappingURL_removed=')
    assert '</script' not in js.lower(), path
    return js

def katex_css():   # the artifact viewer blocks third-party stylesheets, so KaTeX's CSS goes in with its woff2 fonts
    css = open(K + 'katex.min.css', encoding='utf-8').read()
    css = re.sub(r'src:url\(fonts/([^)]+\.woff2)\) format\("woff2"\)[^;}]*', lambda m: 'src:url(data:font/woff2;base64,' + base64.b64encode(open(K + 'fonts/' + m.group(1), 'rb').read()).decode() + ') format("woff2")', css)
    assert 'url(fonts/' not in css
    return css

V = lambda n: os.path.join(D, 'vendor', n)
GEN = {
    'version':        lambda: json.dumps(open(os.path.join(D, '..', 'VERSION'), encoding='utf-8').read().strip()),   # which Pandora Dee this is, for her and for the API
    'soul':           lambda: json.dumps(open(os.path.join(D, 'Pandora', 'SOUL.md'), encoding='utf-8').read()),   # the persona a fresh install starts with
    'katex-css':      katex_css,
    'katex-js':       lambda: inline_js(K + 'katex.min.js'),
    'marked':         lambda: inline_js(NM + 'marked/lib/marked.umd.js'),          # the versions package.json names, in the web page too
    'dompurify':      lambda: inline_js(NM + 'dompurify/dist/purify.min.js'),
    'sqlite-wasm':    lambda: b64gz(V('sqlite3.min.wasm')),                        # SQLite built to WebAssembly, gzip + base64
    'jade-core-wasm': lambda: b64gz(V('jade_core.wasm')),                          # the Rust core (rust/build-wasm.sh), unpacked after load
    'tfjs':           lambda: b64gz(V('tf.min.js'), V('tf-backend-webgpu.min.js')),  # TensorFlow.js + its WebGPU backend, for her scripts
    'jade-link-xdc':  lambda: base64.b64encode(open(os.path.join(DIST, 'jade-link.xdc'), 'rb').read()).decode(),   # scripts/pack_xdc.py makes it first
}

MARK = re.compile(r'/\*@@(leaf|include|json|gen) ([\w./-]+)@@\*/')
def fill(text, depth=0):
    if depth > 6: sys.exit('markers nested too deep')
    def one(m):
        kind, arg = m.group(1), m.group(2)
        if kind == 'gen':
            if arg not in GEN: sys.exit(f'unknown generated piece: {arg}')
            return GEN[arg]()
        if kind == 'json': return json.dumps(read(arg))
        return fill(read(arg), depth + 1)
    text = re.sub(r'^/\*@@leaf ([\w./-]+)@@\*/\n', lambda m: fill(read(m.group(1)), depth + 1), text, flags=re.M)
    return MARK.sub(one, text)

s = fill(open(os.path.join(D, 'page', 'page.html'), encoding='utf-8').read())
left = MARK.findall(s)
if left: sys.exit(f'markers left unfilled: {left[:5]}')
for bad in ['showPreview', 'schedulePreview', 'prevFrame', 'btnPrevBack', 'btnFilePreview', 'btnFileSave', 'inlineAssets']:
    if bad in s: print('WARN leftover', bad, s.count(bad))
open(os.path.join(DIST, 'pandora-dee.html'), 'w', encoding='utf-8').write(s)
print('ok', len(s))
