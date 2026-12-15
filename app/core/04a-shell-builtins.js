/* ---------- builtins (always JS) ---------- */
const JS_ONLY = new Set(['node', 'js', 'preview', 'clear', 'help', 'sh', 'bash', 'xargs', 'open', 'links', 'backlinks', 'tags', 'search', 'today', 'mcp', 'python', 'python3', 'micropython', 'pip', 'pip3', 'sqlite3', 'sqlite', 'pandora', 'jade', 'ritual', 'flow', 'crontab']);
const BUILTINS = {
  cd(c) { const t = c.P(c.argv[0] ?? '/'); if (!vfs.isDir(t)) { c.e(`cd: ${c.argv[0]}: No such directory\n`); return 1; } c.sh.cwd = t; return 0; },
  pwd(c) { c.o(c.sh.cwd + '\n'); return 0; },
  export(c) { for (const a of c.argv) { const i = a.indexOf('='); if (i > 0) c.sh.env[a.slice(0, i)] = a.slice(i + 1); } return 0; },
  unset(c) { for (const a of c.argv) delete c.sh.env[a]; return 0; },
  exit(c) { throw { __exit: parseInt(c.argv[0] ?? '0') || 0 }; },
  true: () => 0, false: () => 1, ':': () => 0,
  async sh(c) {
    const { f, rest } = opts(c.argv, 'c:');
    const sub = new Shell({ cwd: c.sh.cwd, env: { ...c.sh.env } }); sub.timeoutMs = c.sh.timeoutMs;
    let src = f.c; if (src == null) { if (!rest.length) { src = c.stdin; } else src = vfs.read(c.P(rest[0])); }
    const r = await sub.run(src);
    for (const ch of r.chunks) ch.err ? c.e(ch.s) : c.o(ch.s);
    return r.code;
  },
  get bash() { return this.sh; },
  source(c) { return BUILTINS.sh(c); },
  which(c) { let code = 0; for (const a of c.argv) { if (BUILTINS[a] || APPLETS[a] || bb.applets.has(a)) c.o(`/bin/${a}\n`); else code = 1; } return code; },
  type(c) { for (const a of c.argv) c.o(BUILTINS[a] ? `${a} is a shell builtin\n` : (bb.applets.has(a) && S.engine !== 'js') ? `${a} is /bin/${a} (busybox.wasm)\n` : APPLETS[a] ? `${a} is /bin/${a} (js applet)\n` : `${a}: not found\n`); return 0; },
  clear() { term.clear(); return 0; },
  help(c) {
    const names = new Set([...Object.keys(BUILTINS), ...Object.keys(APPLETS), ...bb.applets]);
    c.o(`Pandora Dee shell — ${bb.module ? `BusyBox WASM (${bb.applets.size} applets) + JS` : 'JS applets'}\n` +
        `Supports: pipes |, redirects > >> < 2> 2>&1 &>, && || ;, $VAR, $(cmd), globs * ? [..]\n` +
        `No loops/if blocks: use node or python for scripting. Extra: node, python (MicroPython), sqlite3, xargs.\nAtelier: open <leaf>, links [leaf] (its threads), backlinks <leaf>, tags [sigil], search <words|#sigil>, today (the chronicle).\nMCP: mcp list | add <name> <url> | remove | reconnect | tools [server] | call <tool> '<json>'.\nPandora: pandora tool <name> '<json>' | decide | ask | agent | notify | kv  (pandora help; in node: pandora.tool(), pandora.decide() …; jade works too).\nRituals: ritual list | run <name> [json] | show | runs  (ritual help; flow works too).  Cron: crontab -l | add '<when>' '<command>' | <file>  (crontab -h).\n\n` +
        [...names].sort().join('  ') + '\n'); return 0;
  },
  async xargs(c) {
    const { f, rest } = opts(c.argv, 'n:I:');
    const items = c.stdin.split(/\s+/).filter(Boolean); const cmd = rest.length ? rest : ['echo'];
    const runOne = async argv => { const r = await c.sh.exec([...argv], ''); c.o(r.out); c.e(r.err); return r.code; };
    let code = 0;
    if (f.I) { for (const it of c.stdin.split('\n').filter(Boolean)) code = (await runOne(cmd.map(a => a.replaceAll(f.I, it)))) || code; }
    else { const n = parseInt(f.n) || items.length || 1; for (let i = 0; i < Math.max(items.length, 1); i += n) code = (await runOne([...cmd, ...items.slice(i, i + n)])) || code; }
    return code;
  },
  async node(c) { return runNode(c); },
  get js() { return this.node; },
  open(c) {
    const a = c.argv.find(x => !x.startsWith('-')); if (!a) { c.e('usage: open <leaf name or path> [-e|-r]\n'); return 1; }
    const p = vfs.isFile(c.P(a)) ? c.P(a) : resolveNote(a, null);
    if (!p) { c.e(`open: ${a}: no such leaf (create it with: touch "${a}.md")\n`); return 1; }
    openFile(p, { mode: c.argv.includes('-e') ? 'edit' : c.argv.includes('-r') ? 'read' : undefined }); c.o(`Opened ${p}\n`); return 0;
  },
  get preview() { return this.open; },
  links(c) {
    const a = c.argv[0]; const p = a ? (vfs.isFile(c.P(a)) ? c.P(a) : resolveNote(a, null)) : null;
    const idx = vaultIndex();
    if (!a) { let n = 0; for (const [q, set] of idx.out) for (const t of set) { c.o(`${q} -> ${t}\n`); n++; } for (const [q, set] of idx.missing) for (const m of set) c.o(`${q} -> [[${m}]] (missing)\n`); if (!n) c.o('no threads yet\n'); return 0; }
    if (!p) { c.e(`links: ${a}: no such leaf\n`); return 1; }
    for (const t of idx.out.get(p) || []) c.o(`-> ${t}\n`); for (const m of idx.missing.get(p) || []) c.o(`-> [[${m}]] (missing)\n`);
    for (const t of idx.back.get(p) || []) c.o(`<- ${t}\n`); return 0;
  },
  backlinks(c) {
    const a = c.argv[0]; if (!a) { c.e('usage: backlinks <leaf>\n'); return 1; }
    const p = vfs.isFile(c.P(a)) ? c.P(a) : resolveNote(a, null); if (!p) { c.e(`backlinks: ${a}: no such leaf\n`); return 1; }
    for (const t of vaultIndex().back.get(p) || []) c.o(t + '\n'); return 0;
  },
  tags(c) {
    const idx = vaultIndex(); const a = (c.argv[0] || '').replace(/^#/, '').toLowerCase();
    if (a) { for (const p of [...(idx.tags.get(a) || [])].sort()) c.o(p + '\n'); return idx.tags.has(a) ? 0 : 1; }
    for (const [t, set] of [...idx.tags].sort((x, y) => y[1].size - x[1].size || x[0].localeCompare(y[0]))) c.o(`#${t}\t${set.size}\n`); return 0;
  },
  search(c) {
    const q = c.argv.join(' '); if (!q) { c.e('usage: search <words | #sigil>\n'); return 1; }
    const r = searchNotes(q, 30); for (const h of r) c.o(`${h.path}\n  ${h.snippet}\n`); if (!r.length) c.o('no matches\n'); return r.length ? 0 : 1;
  },
  today(c) { openToday(); c.o(`Opened /daily/${todayStr()}.md\n`); return 0; },
  async sqlite3(c) { return runSqliteCli(c); },
  get sqlite() { return this.sqlite3; },
  async python(c) { return runPython(c); },
  get python3() { return this.python; },
  get micropython() { return this.python; },
  pip(c) { c.e('pip is not available: MicroPython runs in the browser and has no package installer. Use its standard library (json, re, math, random, collections, os, time, hashlib, struct, binascii, heapq, io).\n'); return 1; },
  get pip3() { return this.pip; },
  async pandora(c) { return jadeShell(c); },
  async jade(c) { return jadeShell(c); },
  async ritual(c) { return flowShell(c); },
  async flow(c) { return flowShell(c); },
  async crontab(c) { return crontabShell(c); },
  async mcp(c) { try { return await mcpShell(c); } catch (e) { c.e(`mcp: ${e.message}\n`); return 1; } },
};

