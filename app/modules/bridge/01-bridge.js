/* =====================================================================
   SCRIPT BRIDGE — JavaScript (the shell's node, flow steps, note scripts) can call Jade:
   jade.tool(), jade.decide(), jade.ask(), jade.agent(), jade.flow(), jade.shell(), jade.notify(), jade.kv.
   The script runs in a Web Worker (node_prelude.js); each call is a postMessage round trip answered here.
   Files the script wrote are applied to the vault before a call, and files the call changed are sent
   back, so fs and the tools see the same vault.
   ===================================================================== */
const FLOW_MAX_DEPTH = 5;

// what changed in the vault while a tool ran
function vfsStamp() { const m = new Map(); for (const [p, n] of vfs.nodes) m.set(p, n.dir ? 'd' : n); return m; }
function nodeBytes(n) { try { return n.data; } catch (e) { console.warn('vault: unreadable file', n && n.p, e.message); return null; } }
function vfsChangesSince(before) {
  const files = {}, big = {}, deleted = [], dirs = [], rmdirs = [];
  for (const [p, n] of vfs.nodes) {
    const b = before.get(p);
    if (n.dir) { if (b !== 'd') dirs.push(p); continue; }
    if (b === n) continue;
    if (fsize(n) >= 2e6 && !(fsize(n) < 4e7 && /\.(db|sqlite3?)$/i.test(p))) { big[p] = fsize(n); continue; }
    if (isSqliteBytes(n.data)) files[p] = n.data; else if (fsize(n) < 2e6) files[p] = dec.decode(n.data); else big[p] = fsize(n);
  }
  for (const [p, b] of before) if (!vfs.nodes.has(p)) (b === 'd' ? rmdirs : deleted).push(p);
  return Object.keys(files).length || Object.keys(big).length || deleted.length || dirs.length || rmdirs.length ? { files, big, deleted, dirs, rmdirs } : null;
}
function applyNodeWrites(r, onErr) {
  if (!r) return;
  const W = Object.entries(r.writes || {});
  for (const [p, d] of W) if (d === null && vfs.isFile(p)) vfs.rm(p);
  for (const p of r.rmdirs || []) if (vfs.isDir(p) && p !== '/') vfs.rm(p, true);
  for (const p of r.mkdirs || []) { try { vfs.mkdirp(p); } catch {} }
  for (const [p, d] of W) if (d !== null) { try { vfs.write(p, d, { mkdirs: true }); } catch (e) { onErr?.(`node: could not save ${p}: ${e.message}\n`); } }
}
const cloneSafe = v => { if (v === undefined) return null; try { return JSON.parse(JSON.stringify(v)); } catch { return String(v); } };

/* Run JavaScript in the node sandbox. Used by the shell's `node`, flow JavaScript steps and note scripts.
   globals: names made available to the code ($json, …). readOnly: file writes are not saved.
   bridge: allow jade.* calls; allow: only these jade ops; ui: jade.prompt/suggest may ask {{PARTNER_NAME}}.
   Returns { out: [[kind, text]], code, ret }. */
async function runNodeScript({ code, argv = ['[eval]'], cwd = '/', globals = null, timeoutMs = 60000, readOnly = false, bridge = true, bridgeWhy = '', allow = null, ui = false, noNet = false, signal = null, depth = 0, via = 'script', lineShift = 0, onErr = null } = {}) {
  code = String(code ?? '').replace(/^#!.*\n/, '');
  if (/^\s*(import|export)\s/m.test(code)) code = code.replace(/^\s*import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?/gm, 'const $1 = require("$2");').replace(/^\s*import\s+(\w+)\s+from\s+['"]([^'"]+)['"];?/gm, 'const $1 = require("$2");').replace(/^\s*import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/gm, (x, a, b) => 'const {' + a.replace(/\s+as\s+/g, ': ') + '} = require("' + b + '");').replace(/^\s*import\s+['"]([^'"]+)['"];?/gm, 'require("$1");').replace(/^\s*export\s+(default\s+)?/gm, '');
  const useSq = !noNet && (/sqlite/i.test(code) || [...vfs.nodes].some(([p, n]) => !n.dir && /\.[cm]?js$/.test(p) && fsize(n) < 2e6 && /sqlite/i.test(dec.decode(nodeBytes(n) || new Uint8Array()))));
  // files under 2 MB go to every script; a bigger one (a backup, say) only when the script names it, by path or file name, in its code or arguments
  const named = s => code.includes(s) || argv.some(a => String(a).includes(s)); let room = 64e6;
  const files = {}, dirs = [], bins = {}, big = {}; for (const [p, n] of vfs.nodes) { if (n.dir) dirs.push(p); else if (fsize(n) >= 2e6 && !(fsize(n) < 4e7 && /\.(db|sqlite3?)$/i.test(p)) && !(fsize(n) <= room && (named(p) || named(vfs.base(p))))) big[p] = fsize(n); else { const d = nodeBytes(n); if (!d) continue; if (isSqliteBytes(d)) { bins[p] = d; files[p] = d; } else if (fsize(n) < 2e6) files[p] = dec.decode(d); else if (fsize(n) <= room && (named(p) || named(vfs.base(p)))) { files[p] = dec.decode(d); room -= fsize(n); } else big[p] = fsize(n); } }
  let sqMod = null; if (useSq) { try { sqMod = await sqliteModule(); } catch (e) { onErr?.(`node: could not load SQLite (${e.message})\n`); } }
  // TensorFlow.js 4.22 (embedded): loaded when the script (or a local .js it may require) uses tf; not in note scripts
  const useTf = !noNet && tfUsed(code, argv[0] && String(argv[0]).startsWith('/') ? vfs.parent(argv[0]) : cwd);
  let tfSrc = ''; if (useTf) { try { tfSrc = await tfjsSource(); } catch (e) { onErr?.(`node: could not load TensorFlow.js (${e.message})\n`); } }
  const names = globals ? Object.keys(globals).filter(k => /^[$A-Za-z_][\w$]*$/.test(k)) : [];
  const head = names.length ? `const { ${names.join(', ')} } = __globals;\n` : '';
  const src = NODE_PRELUDE + `\nasync function __main() {\n${head}${code}\n}\n` + (sqMod ? '\n' + SQLITE_GLUE_SRC + '\n' : '') + (tfSrc ? `\n(function () { var exports, module, define;\n${tfSrc}\n}).call(self);\nself.__tfPrefer = ${JSON.stringify(S.tfBackend || 'auto')};\nself.jvGpuShim = ${jvGpuShim.toString()};\nself.__tfInit = ${tfInitWorker.toString()};\n` : '');
  const off = NODE_PRELUDE.split('\n').length + 1 + (head ? 1 : 0) + lineShift;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const ctx = { depth, via, ui, allow };
  const r = await new Promise(resolve => {
    let w; try { w = new Worker(url); } catch (e) { resolve({ out: [['e', `node: could not start a worker (${e.message})\n`]], writes: {}, code: 1 }); return; }
    let done = false;
    const finish = v => { if (done) return; done = true; clearTimeout(t); clearInterval(ab); w.terminate(); resolve(v); };
    const t = setTimeout(() => finish({ out: [['e', `node: killed after ${timeoutMs / 1000}s timeout\n`]], writes: {}, code: 124 }), timeoutMs);
    const ab = setInterval(() => { if (signal?.aborted) finish({ out: [['e', 'node: stopped\n']], writes: {}, code: 130 }); }, 250);
    w.onmessage = async e => {
      const m = e.data;
      if (m && m.t === 'jade') {
        let reply;
        try {
          if (m.sync && !readOnly) applyNodeWrites(m.sync, onErr);
          const before = vfsStamp();
          const value = await jadeBridge(m.op, m.a || {}, ctx);
          reply = { t: 'jret', id: m.id, ok: true, value: cloneSafe(value), sync: readOnly ? null : vfsChangesSince(before) };
        } catch (err) { reply = { t: 'jret', id: m.id, ok: false, error: String(err?.message || err) }; }
        if (!done) { try { w.postMessage(reply); } catch (err) { w.postMessage({ t: 'jret', id: m.id, ok: false, error: 'could not send the result back: ' + err.message }); } }
        return;
      }
      finish(m);
    };
    w.onerror = e => { e.preventDefault?.(); finish({ out: [['e', `${e.message || 'SyntaxError'}${e.lineno ? ` (line ${Math.max(1, e.lineno - off)})` : ''}\n`]], writes: {}, code: 1 }); };
    if (!bridge) ctx.off = bridgeWhy || 'turned off';
    w.postMessage({ files, dirs, bins, big, sqliteModule: sqMod, env: noNet ? {} : scriptSecrets(), cwd, argv, globals: globals ? cloneSafe(globals) : {}, bridge, bridgeWhy, noNet });
  });
  URL.revokeObjectURL(url);
  if (!readOnly) applyNodeWrites(r, onErr);
  r.out ||= []; return r;
}
const TF_USE = /\btf\s*\.\s*[A-Za-z_$]|@tensorflow\/tfjs/;
// WebGPU on phones: Android's WebView gives a GPU adapter for "compatibility" requests where a plain request can come
// back empty. Every requestAdapter() here (TensorFlow.js, ONNX Runtime, LiteRT, scripts) tries plain first, then
// compatibility, and on an adapter that can do full WebGPU asks for it, so shaders written for full WebGPU still run.
function jvGpuShim(g) {
  if (!g || g.__jv || typeof g.requestAdapter !== 'function') return;
  const req = g.requestAdapter.bind(g);
  const lift = a => {
    if (a && !a.__jv && a.features && a.features.has('core-features-and-limits')) {
      const rd = a.requestDevice.bind(a);
      a.requestDevice = (d = {}) => rd({ ...d, requiredFeatures: [...new Set([...(d.requiredFeatures || []), 'core-features-and-limits'])] });
      a.__jv = true;
    }
    return a;
  };
  g.requestAdapter = async (o) => {
    let a = null; try { a = await req(o); } catch (e) {}
    if (!a && !(o && o.featureLevel)) { try { a = await req({ ...(o || {}), featureLevel: 'compatibility' }); } catch (e) {} }
    return lift(a);
  };
  g.__jv = true;
}
window.jvGpuShim = jvGpuShim;
try { jvGpuShim(navigator.gpu); } catch (e) {}   // the page too: LiteRT and ONNX Runtime ask for adapters here
// runs in the worker before the script: the fastest backend that really works there, WebGPU, then WebGL, then the
// CPU, so a phone or browser without a GPU in workers still computes instead of failing. tf.getBackend() says which.
async function tfInitWorker() {
  const tf = self.tf; if (!tf) return;
  try { tf.env().set('IS_NODE', false); } catch (e) {}   // the sandbox has a `process` object, but this is a browser: no "install tfjs-node" banner
  try { jvGpuShim(self.navigator && self.navigator.gpu); } catch (e) {}
  const keep = { log: console.log, info: console.info, warn: console.warn, error: console.error }; console.log = console.info = console.warn = console.error = () => {};   // TensorFlow logs its probing
  const works = async (name) => {
    try { if (!tf.findBackendFactory(name)) return false; if (!(await tf.setBackend(name))) return false; await tf.ready(); const v = await tf.tensor([1, 2]).add(1).data(); return v[0] === 2 && v[1] === 3; }
    catch (e) { return false; }
  };
  try {
    let ok = false;
    if (self.navigator && self.navigator.gpu && self.__tfPrefer !== 'webgl' && self.__tfPrefer !== 'cpu') ok = await works('webgpu');
    if (!ok && self.__tfPrefer !== 'cpu') {
      let gl = false;
      try { if (typeof OffscreenCanvas !== 'undefined') { const c = new OffscreenCanvas(2, 2); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } } catch (e) { gl = false; }
      ok = gl && await works('webgl');
    }
    if (!ok) { for (const b of ['webgpu', 'webgl']) { try { tf.removeBackend(b); } catch (e) {} } await tf.setBackend('cpu'); }
    await tf.ready();
  } finally { Object.assign(console, keep); }
}
// does the script (or a local file it requires, followed a few levels) use tf?
function tfUsed(code, dir, depth = 0, seen = new Set()) {
  if (TF_USE.test(code)) return true;
  if (depth > 4) return false;
  for (const m of String(code).matchAll(/(?:require\(\s*|from\s+|import\s+)['"](\.{0,2}\/[^'"]+)['"]/g)) {
    const base = vfs.norm(m[1], dir); const p = [base, base + '.js', base + '.mjs', base + '.cjs', base + '/index.js'].find(x => vfs.isFile(x));
    if (!p || seen.has(p)) continue; seen.add(p);
    let src = ''; try { src = vfs.read(p); } catch {}
    if (tfUsed(src, vfs.parent(p), depth + 1, seen)) return true;
  }
  return false;
}
let tfjsP = null;
const tfjsSource = () => (tfjsP ||= gunzipB64('tfjs-src').then(b => dec.decode(b)).catch(e => { tfjsP = null; throw e; }));
async function runNode(c) {
  const { f, rest } = opts(c.argv, 'e:p:'); let code, argv;
  if (f.e != null || f.p != null) { code = f.p != null ? `console.log(${f.p})` : f.e; argv = rest; }
  else if (rest.length) { const p = c.P(rest[0]); code = vfs.read(p); argv = [p, ...rest.slice(1)]; }
  else { code = c.stdin; argv = ['[stdin]']; }
  if (!String(code || '').trim()) { c.e('node: no script given. Use node file.js or node -e "code"\n'); return 1; }
  const r = await runNodeScript({ code, argv, cwd: c.sh.cwd, timeoutMs: c.sh.timeoutMs, signal: { get aborted() { return !!c.sh.aborted; } }, onErr: m => c.e(m), via: 'script' });
  for (const [k, v] of r.out) k === 'o' ? c.o(redactSecrets(v)) : c.e(redactSecrets(v));
  return r.code;
}

