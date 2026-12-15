/* =====================================================================
   SHELL — small POSIX-ish shell; applets from BusyBox WASM or JS
   ===================================================================== */
function tokenize(s) {
  const toks = []; let i = 0, w = null;
  const lit = (v, q) => { w ??= []; const l = w[w.length - 1]; if (l && l.t === 'lit' && l.q === q) l.v += v; else w.push({ t: 'lit', v, q }); };
  const end = () => { if (w) { toks.push({ t: 'w', segs: w }); w = null; } };
  const readVar = (q) => {
    const n = s[i + 1]; w ??= [];
    if (n === '(') { let d = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) break; } } if (j >= s.length) throw new Error('unterminated $('); w.push({ t: 'sub', v: s.slice(i + 2, j), q }); i = j + 1; return; }
    if (n === '{') { const j = s.indexOf('}', i); if (j < 0) throw new Error('bad substitution'); w.push({ t: 'var', v: s.slice(i + 2, j), q }); i = j + 1; return; }
    const m = /^([A-Za-z_]\w*|[?$#0-9])/.exec(s.slice(i + 1));
    if (m) { w.push({ t: 'var', v: m[1], q }); i += 1 + m[1].length; return; }
    lit('$', q); i++;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') { if (s[i + 1] === '\n') { i += 2; continue; } lit(s[i + 1] ?? '', true); i += 2; continue; }
    if (c === "'") { const j = s.indexOf("'", i + 1); if (j < 0) throw new Error('unterminated quote'); w ??= []; lit(s.slice(i + 1, j), true); i = j + 1; continue; }
    if (c === '"') {
      i++; w ??= []; lit('', true);
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && '"\\$`'.includes(s[i + 1])) { lit(s[i + 1], true); i += 2; }
        else if (s[i] === '$') readVar(true); else { lit(s[i], true); i++; }
      }
      if (s[i] !== '"') throw new Error('unterminated quote'); i++; continue;
    }
    if (c === '$') { readVar(false); continue; }
    if (c === ' ' || c === '\t' || c === '\r') { end(); i++; continue; }
    if (c === '\n') { end(); toks.push({ t: 'op', v: ';' }); i++; continue; }
    if (c === '#' && !w) { while (i < s.length && s[i] !== '\n') i++; continue; }
    const m = /^(2>&1|&>|2>>|2>|>>|>&2|1>|>|<|&&|\|\||\||;|&)/.exec(s.slice(i));
    if (m && !(w && m[1].startsWith('2'))) { end(); toks.push({ t: 'op', v: m[1] }); i += m[1].length; continue; }
    lit(c, false); i++;
  }
  end(); return toks;
}
function parse(toks) {
  const list = []; let pipeline = [], cmd = { words: [], redirs: [] };
  const endCmd = () => { if (cmd.words.length || cmd.redirs.length) pipeline.push(cmd); cmd = { words: [], redirs: [] }; };
  const endPipe = op => { endCmd(); if (pipeline.length) list.push({ pipeline, op }); else if (op === '&&' || op === '||') throw new Error(`syntax error near '${op}'`); pipeline = []; };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t === 'w') { cmd.words.push(t.segs); continue; }
    switch (t.v) {
      case '|': endCmd(); break;
      case '&&': case '||': case ';': case '&': endPipe(t.v === '&' ? ';' : t.v); break;
      case '2>&1': case '>&2': cmd.redirs.push({ op: t.v }); break;
      default: { const tgt = toks[++k]; if (!tgt || tgt.t !== 'w') throw new Error(`syntax error near '${t.v}'`); cmd.redirs.push({ op: t.v === '1>' ? '>' : t.v, target: tgt.segs }); }
    }
  }
  endPipe(';'); return list;
}
const GLOB_ESC = '\u0001';
function globToRe(pat, { anchored = true } = {}) {
  let r = '';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === GLOB_ESC) { r += pat[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); continue; }
    if (c === '*') r += '[^/]*'; else if (c === '?') r += '[^/]';
    else if (c === '[') { const j = pat.indexOf(']', i + 1); if (j > i) { let cls = pat.slice(i + 1, j); if (cls[0] === '!') cls = '^' + cls.slice(1); r += '[' + cls.replace(/\\/g, '\\\\') + ']'; i = j; } else r += '\\['; }
    else r += c.replace(/[.+^${}()|\\/\]]/g, '\\$&');
  }
  return new RegExp(anchored ? '^' + r + '$' : r);
}

class Shell {
  constructor({ cwd = '/', env = {}, onOutput = null } = {}) { this.cwd = cwd; this.env = { HOME: '/', USER: 'pi', SHELL: '/bin/sh', PATH: '/bin', ...env }; this.lastCode = 0; this.onOutput = onOutput; this.aborted = false; this.timeoutMs = 60000; }
  getVar(n) { if (n === '?') return String(this.lastCode); if (n === '$') return '1337'; if (n === '#') return '0'; if (n === '0') return 'sh'; if (n === 'PWD') return this.cwd; return this.env[n] ?? ''; }
  async expandWord(segs) {
    let s = '', glob = false;
    const escG = v => v.replace(/[*?[\]]/g, m => GLOB_ESC + m);
    for (const g of segs) {
      if (g.t === 'lit') { if (g.q) s += escG(g.v); else { s += g.v; if (/[*?[]/.test(g.v)) glob = true; } }
      else if (g.t === 'var') s += escG(this.getVar(g.v));
      else if (g.t === 'sub') { const r = await this.capture(g.v); s += escG(r.replace(/\n+$/, '')); }
    }
    if (glob) { const m = this.glob(s); if (m.length) return m; }
    return [s.replaceAll(GLOB_ESC, '')];
  }
  glob(pat) {
    const abs = pat.startsWith('/'); const absPat = vfs.norm(pat.replaceAll(GLOB_ESC, '\u0002'), this.cwd).replaceAll('\u0002', GLOB_ESC);
    const re = globToRe(absPat); const showDot = /(^|\/)\./.test(pat.replaceAll(GLOB_ESC, ''));
    const out = [];
    for (const p of vfs.nodes.keys()) { if (p === '/' || !re.test(p)) continue; if (!showDot && /\/\.[^/]*$/.test(p)) continue; out.push(p); }
    out.sort();
    if (abs) return out;
    const pre = this.cwd === '/' ? '/' : this.cwd + '/';
    return out.map(p => p.startsWith(pre) ? p.slice(pre.length) : p);
  }
  async capture(src) { const sub = new Shell({ cwd: this.cwd, env: { ...this.env } }); sub.timeoutMs = this.timeoutMs; const r = await sub.run(src); return r.chunks.filter(c => !c.err).map(c => c.s).join(''); }
  /** run a script; returns {chunks:[{s,err}], code} */
  async run(src, { stdin = '' } = {}) {
    const chunks = []; const emit = (s, err = false) => { if (!s) return; chunks.push({ s, err }); this.onOutput?.(s, err); };
    let list;
    try { list = parse(tokenize(src)); } catch (e) { emit(`sh: ${e.message}\n`, true); this.lastCode = 2; return { chunks, code: 2 }; }
    let prevOp = ';';
    for (const item of list) {
      if (this.aborted) { emit('^C\n', true); this.lastCode = 130; break; }
      if ((prevOp === '&&' && this.lastCode !== 0) || (prevOp === '||' && this.lastCode === 0)) { prevOp = item.op; continue; }
      try { this.lastCode = await this.runPipeline(item.pipeline, stdin, emit); }
      catch (e) { if (e && e.__exit !== undefined) { this.lastCode = e.__exit; break; } emit(`sh: ${e.message}\n`, true); this.lastCode = 1; }
      prevOp = item.op;
    }
    return { chunks, code: this.lastCode };
  }
  async runPipeline(pipeline, stdin, emit) {
    let input = stdin, code = 0;
    for (let k = 0; k < pipeline.length; k++) {
      const cmd = pipeline[k]; const last = k === pipeline.length - 1;
      const argv = []; for (const w of cmd.words) argv.push(...await this.expandWord(w));
      let inp = k === 0 ? input : input;
      let outTo = null, errTo = null, mergeErr = false, outToErr = false;
      for (const r of cmd.redirs) {
        if (r.op === '2>&1') { mergeErr = true; continue; }
        if (r.op === '>&2') { outToErr = true; continue; }
        const t = (await this.expandWord(r.target))[0];
        const p = t === '/dev/null' ? null : vfs.norm(t, this.cwd);
        if (r.op === '<') { if (t === '/dev/null') inp = ''; else inp = vfs.read(p); }
        else if (r.op === '>' || r.op === '>>') outTo = { p, append: r.op === '>>', dn: t === '/dev/null' };
        else if (r.op === '2>' || r.op === '2>>') errTo = { p, append: r.op === '2>>', dn: t === '/dev/null' };
        else if (r.op === '&>') { outTo = { p, append: false, dn: t === '/dev/null' }; mergeErr = true; }
      }
      if (outTo && !outTo.dn) { if (outTo.append) { if (!vfs.exists(outTo.p)) vfs.write(outTo.p, ''); } else vfs.write(outTo.p, ''); }
      const r = await this.exec(argv, inp ?? '');
      let out = r.out || '', err = r.err || '';
      if (mergeErr) { out += err; err = ''; }
      if (outToErr) { err += out; out = ''; }
      if (errTo) { if (!errTo.dn) (errTo.append ? vfs.append(errTo.p, err) : vfs.write(errTo.p, err)); err = ''; }
      if (outTo) { if (!outTo.dn) vfs.append(outTo.p, out); out = ''; }
      if (err) emit(err, true);
      if (last) emit(out); else input = out;
      code = r.code;
    }
    return code;
  }
  async exec(argv, stdin) {
    // VAR=value prefixes
    while (argv.length && /^[A-Za-z_]\w*=/.test(argv[0])) { const a = argv.shift(); const i = a.indexOf('='); this.env[a.slice(0, i)] = a.slice(i + 1); }
    if (!argv.length) return { out: '', err: '', code: 0 };
    let [name, ...args] = argv;
    if (name === 'busybox' && args.length && !args[0].startsWith('-')) { name = args.shift(); }
    const ctx = { argv: args, stdin, sh: this, outS: '', errS: '', o(s) { this.outS += s; }, e(s) { this.errS += s; }, P: p => vfs.norm(p, this.cwd), name };
    const fin = code => ({ out: ctx.outS, err: ctx.errS, code: code ?? 0 });
    try {
      if (BUILTINS[name]) return fin(await BUILTINS[name](ctx));
      const engine = S.engine;
      const useWasm = bb.module && bb.applets.has(name) && engine !== 'js' && !JS_ONLY.has(name);
      if (useWasm) {
        const r = await this.execWasm(name, args, stdin);
        // this BusyBox build trims some options (e.g. find -type): retry with the JS applet in auto mode
        if (r.code !== 0 && engine === 'auto' && APPLETS[name] && /unrecognized|invalid option|unknown option|not implemented/i.test(r.err)) return fin(await APPLETS[name](ctx));
        return r;
      }
      if (engine === 'wasm' && !JS_ONLY.has(name)) {
        if (!bb.module) return { out: '', err: `sh: ${name}: BusyBox WASM is not loaded (Config → BusyBox WASM)\n`, code: 127 };
        return { out: '', err: `sh: ${name}: applet not found in this BusyBox build\n`, code: 127 };
      }
      if (APPLETS[name]) return fin(await APPLETS[name](ctx));
      if (bb.module && bb.applets.has(name)) return await this.execWasm(name, args, stdin);
      if (vfs.isFile(vfs.norm(name, this.cwd)) && /\.(sh)$/.test(name)) return fin(await BUILTINS.sh({ ...ctx, argv: [name, ...args] }));
      return { out: '', err: `sh: ${name}: not found\n`, code: 127 };
    } catch (e) {
      if (e && e.__exit !== undefined) throw e;
      return { out: ctx.outS, err: ctx.errS + `${name}: ${e.message}\n`, code: 1 };
    }
  }
  async execWasm(name, args, stdin) {
    const base = new Map(vfs.nodes); const r = await bbRun([name, ...args], stdin, this.timeoutMs, this.cwd);
    if (!r.ok) return { out: '', err: `busybox ${name}: ${r.error}
`, code: r.timeout ? 124 : 126 };
    applyBbEntries(r.entries, base);
    return { out: dec.decode(r.out), err: dec.decode(r.err), code: r.code };
  }
}

/* ---------- helpers for applets ---------- */
function opts(args, spec = '') {
  const takes = new Set([...spec.matchAll(/(\w):/g)].map(m => m[1])); const f = {}; const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    if (/^-\d+$/.test(a) && takes.has('n')) { f.n = a.slice(1); continue; }
    if (a.startsWith('--') && a.length > 2) { const [k, v] = a.slice(2).split('='); f[k] = v ?? true; continue; }
    if (a.startsWith('-') && a.length > 1) { for (let j = 1; j < a.length; j++) { const ch = a[j]; if (takes.has(ch)) { f[ch] = a.slice(j + 1) || args[++i]; break; } f[ch] = true; } continue; }
    rest.push(a);
  }
  return { f, rest };
}
function inputs(c, files) {
  if (!files.length) return [{ name: '-', text: c.stdin }];
  return files.map(fn => { if (fn === '-') return { name: '-', text: c.stdin }; try { return { name: fn, text: vfs.read(c.P(fn)) }; } catch (e) { c.e(`${c.name}: ${e.message}\n`); return null; } }).filter(Boolean);
}
const splitLines = t => { if (!t) return []; const l = t.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
function breToJs(p) { // POSIX basic regex → JS
  let r = ''; for (let i = 0; i < p.length; i++) { const c = p[i];
    if (c === '\\' && i + 1 < p.length) { const n = p[++i]; if ('(){}|+?'.includes(n)) r += n; else r += '\\' + n; }
    else if ('(){}|+?'.includes(c)) r += '\\' + c; else r += c; }
  return r;
}
const fmtSize = n => n < 1024 ? n + '' : n < 1048576 ? (n / 1024).toFixed(1) + 'K' : (n / 1048576).toFixed(1) + 'M';
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const fmtDate = t => { const d = new Date(t); return `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

