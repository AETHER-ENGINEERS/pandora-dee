# Big vaults open smoothly (2026-12-02). On a vault on disk (her host's folder, the desktop app's, the phone's), every
# BusyBox run copied the whole vault into the shell first, one blocking read per file. That included the startup check
# (busybox --list), which needs no files at all. With a workspace of tens of thousands of files (node_modules, .git,
# builds), the page froze for minutes as soon as it opened. A run that needs no files now gets none; everything else
# (her files, every folder, .git and builds included) stays exactly as it was. Run last by build.py.

rep("async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/') {",
    "async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/', { noFiles = false, skip = null } = {}) {   // noFiles: a run that reads no vault file; skip: paths whose contents stay out (app/big_vaults.py)")
rep("entries: entriesForBb()", "entries: noFiles ? [] : entriesForBb(skip)", count=2)
rep("await bbRun(['--list'], '', 20000)", "await bbRun(['--list'], '', 20000, '/', { noFiles: true })")

# On a big vault on disk, a shell command also copied every file in (and compared every file after): the contents of
# node_modules and .git (the big generated folders) stay out of a command that doesn't name them or run inside them.
# Their folders still show; a command that names them (or runs in them) gets them all, as before; and the shell says
# when it left contents out. Her real git and build work runs in her host's own shell (host_shell), on the real disk.
rep("const entriesForBb = () => {\n  const out = []; let bad = 0;\n  for (const [p, n] of vfs.entries()) {\n    if (n.dir) { out.push([p, { dir: true }]); continue; }",
    "const entriesForBb = (skip = null) => {\n  const out = []; let bad = 0;\n  for (const [p, n] of vfs.entries()) {\n    if (n.dir) { out.push([p, { dir: true }]); continue; }\n    if (skip && skip(p)) continue;")
rep("    const base = new Map(vfs.nodes); const r = await bbRun([name, ...args], stdin, this.timeoutMs, this.cwd);\n    if (!r.ok) return { out: '', err: `busybox ${name}: ${r.error}\n`, code: r.timeout ? 124 : 126 };\n    applyBbEntries(r.entries, base);\n    return { out: dec.decode(r.out), err: dec.decode(r.err), code: r.code };",
    "    const heavy = /(^|\\/)(node_modules|\\.git)\\//;\n"
    "    const big = vfs.diskOn && vfs.nodes.size > 1000 && ![this.cwd + '/', ...args].some((a) => /(^|\\/)(node_modules|\\.git)(\\/|$)/.test(String(a)));\n"
    "    const skip = big ? (p) => heavy.test(p) : null; let left = 0;\n"
    "    const base = new Map(skip ? [...vfs.nodes].filter(([p, n]) => (skip(p) && !n.dir ? (left++, false) : true)) : vfs.nodes); const r = await bbRun([name, ...args], stdin, this.timeoutMs, this.cwd, { skip });\n"
    "    if (!r.ok) return { out: '', err: `busybox ${name}: ${r.error}\n`, code: r.timeout ? 124 : 126 };\n"
    "    applyBbEntries(r.entries, base);\n"
    "    const note = left ? `(this run left out the contents of node_modules and .git (${left} files): name them, or run inside them, to include them)\\n` : '';\n"
    "    return { out: dec.decode(r.out), err: dec.decode(r.err) + note, code: r.code };")
