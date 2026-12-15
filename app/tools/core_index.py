#!/usr/bin/env python3
"""Write app/core/INDEX.md: which file holds which function, in the order the page runs them.

    python3 app/tools/core_index.py        (run after adding, moving or renaming functions)

For finding things without grepping a 5 MB page: every top-level function and const-arrow in the core leaves and the
modules, and the leaf each module is put into. tests/core_index_check.py fails when the index is out of date."""
import os, re, sys
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEF = re.compile(r'^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|^(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|^class\s+([A-Za-z_$][\w$]*)', re.M)
INC = re.compile(r'/\*@@(?:include|json) modules/([\w.]+)@@\*/')

def names(text):
    return [next(g for g in m.groups() if g) for m in DEF.finditer(text)]

def build():
    page = open(os.path.join(D, 'page', 'page.html'), encoding='utf-8').read()
    leaves = re.findall(r'^/\*@@leaf core/([\w.-]+)@@\*/$', page, re.M)
    out = ['# The core, file by file', '',
           'Made by `app/tools/core_index.py`; run it again after moving or renaming functions.', '',
           'The page is `app/page/page.html`. Its script is these leaves, in this order; each module is put in where its leaf marks it. '
           'What you read here is what ships: `app/build.py` only stitches the files together.', '']
    for leaf in leaves:
        t = open(os.path.join(D, 'core', leaf), encoding='utf-8').read()
        mods = INC.findall(t)
        out += [f'## core/{leaf}', '', f'{t.count(chr(10))} lines. ' + ('Functions: ' + ', '.join(f'`{n}`' for n in names(t)) if names(t) else 'No top-level functions.'), '']
        if mods: out += ['Modules put in here, in order:', ''] + [f'- `modules/{m}`: ' + (', '.join(f'`{n}`' for n in names(open(os.path.join(D, 'modules', m), encoding='utf-8').read())[:40]) or 'no top-level functions') for m in mods] + ['']
    return '\n'.join(out).rstrip() + '\n'

if __name__ == '__main__':
    p = os.path.join(D, 'core', 'INDEX.md'); t = build()
    if '--check' in sys.argv:
        ok = os.path.isfile(p) and open(p, encoding='utf-8').read() == t
        print('core index up to date' if ok else 'core index out of date: run python3 app/tools/core_index.py'); sys.exit(0 if ok else 1)
    open(p, 'w', encoding='utf-8', newline='\n').write(t); print('wrote', p)
