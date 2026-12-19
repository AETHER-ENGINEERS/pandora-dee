#!/usr/bin/env python3
"""Write app/core/INDEX.md: which file holds which function, in the order the page runs them.

    python3 app/tools/core_index.py        (run after adding, moving or renaming functions)

For finding things without grepping a 5 MB page: every top-level function and const-arrow in the core leaves, the
modules and their parts, the leaf each module is put into, and the page's own parts (styles and markup).
CI runs it with --check, which fails when the index is out of date."""
import os, re, sys
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEF = re.compile(r'^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|^(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|^class\s+([A-Za-z_$][\w$]*)', re.M)
INC = re.compile(r'/\*@@(?:include|json) modules/([\w.]+)@@\*/')
LEAF = re.compile(r'^/\*@@leaf ([\w./-]+)@@\*/$', re.M)

def read(rel): return open(os.path.join(D, rel), encoding='utf-8').read()
def names(text): return [next(g for g in m.groups() if g) for m in DEF.finditer(text)]
def fns(text): return ', '.join(f'`{n}`' for n in names(text)) or 'no top-level functions'
def lines(text): return text.count('\n')

def module_lines(m):
    """A module's entry: its functions, or, for a module made of parts, one line per part."""
    t = read('modules/' + m); parts = LEAF.findall(t)
    if not parts: return [f'- `modules/{m}`: ' + fns(t)]
    return [f'- `modules/{m}`, in {len(parts)} parts:'] + [f'  - `{p}` ({lines(read(p))} lines): ' + fns(read(p)) for p in parts]

def build():
    page = read('page/page.html')
    leaves = re.findall(r'^/\*@@leaf core/([\w.-]+)@@\*/$', page, re.M)
    out = ['# The core, file by file', '',
           'Made by `app/tools/core_index.py`; run it again after moving or renaming functions.', '',
           'The page is `app/page/page.html`. Its script is these leaves, in this order; each module is put in where its leaf marks it. '
           'A module made of parts (`modules/flows.js`, say) lists them, one `/*@@leaf modules/flows/01-….js@@*/` line each, and its parts live in the folder of the same name. '
           'What you read here is what ships: `app/build.py` only stitches the files together.', '']
    for leaf in leaves:
        t = read('core/' + leaf); mods = INC.findall(t)
        out += [f'## core/{leaf}', '', f'{lines(t)} lines. ' + ('Functions: ' + fns(t) if names(t) else 'No top-level functions.'), '']
        if mods: out += ['Modules put in here, in order:', ''] + [l for m in mods for l in module_lines(m)] + ['']
    own = [p for p in LEAF.findall(page) if not p.startswith('core/')]
    out += ['## The page\'s own parts', '', 'Styles and markup, put into `app/page/page.html` in this order:', '']
    out += [f'- `{p}` ({lines(read(p))} lines)' for p in own]
    return '\n'.join(out).rstrip() + '\n'

if __name__ == '__main__':
    p = os.path.join(D, 'core', 'INDEX.md'); t = build()
    if '--check' in sys.argv:
        ok = os.path.isfile(p) and open(p, encoding='utf-8').read() == t
        print('core index up to date' if ok else 'core index out of date: run python3 app/tools/core_index.py'); sys.exit(0 if ok else 1)
    open(p, 'w', encoding='utf-8', newline='\n').write(t); print('wrote', p)
