/* =====================================================================
   BUSYBOX WASM (runs in a module worker via @bjorn3/browser_wasi_shim)
   ===================================================================== */
/* BusyBox 1.37 (Emscripten build) is embedded in this page as gzip+base64.
   Every command gets a fresh BusyBox instance (≈ms) seeded from the VFS; the FS is copied back after.
   Host: a classic blob worker (preferred: real timeouts), else the main thread. */
const BB_CORE = `
async function __bbExec(BusyBoxModule, MOD, d) {
  const { args, stdin, entries, cwd } = d;
  const SYS = new Set(['/dev', '/proc']);
  const inp = new TextEncoder().encode(stdin || ''); let ip = 0; const out = [], err = [];
  const M = await BusyBoxModule({
    noInitialRun: true, thisProgram: 'busybox',
    instantiateWasm(imports, cb) { WebAssembly.instantiate(MOD, imports).then(i => cb(i, MOD)); return {}; },
    stdin: () => ip < inp.length ? inp[ip++] : null,
    stdout: c => { if (c != null) out.push(c); }, stderr: c => { if (c != null) err.push(c); },
    print: () => {}, printErr: () => {},
  });
  const FS = M.FS; const defaults = new Set();
  // stdio is already open, so Emscripten's /dev, /proc and /home can go: they would leak into
  // the agent's filesystem and make grep -r / find hang on /dev/urandom
  const nuke = (q) => { let st; try { st = FS.lstat(q); } catch { return; } if (FS.isDir(st.mode)) { let kids = []; try { kids = FS.readdir(q); } catch {} for (const n of kids) if (n !== '.' && n !== '..') nuke(q + '/' + n); try { FS.rmdir(q); } catch {} } else { try { FS.unlink(q); } catch {} } };
  if (!entries.some(([p]) => p === '/home' || p.startsWith('/home/'))) nuke('/home');
  for (const q of ['/proc/self/fd', '/proc/self', '/proc']) { try { FS.rmdir(q); } catch {} }
  nuke('/dev');
  if (!entries.some(([p]) => p === '/tmp' || p.startsWith('/tmp/'))) { try { FS.rmdir('/tmp'); } catch {} }
  const scan = (dir) => { for (const n of FS.readdir(dir)) { if (n === '.' || n === '..') continue; const q = (dir === '/' ? '' : dir) + '/' + n; if (SYS.has(q)) continue; defaults.add(q); if (FS.isDir(FS.stat(q).mode)) scan(q); } };
  scan('/');
  const orig = new Set();
  for (const [p, n] of entries) { if (p === '/') continue; orig.add(p); if (n.dir) { try { FS.mkdirTree(p); } catch {} } else { try { FS.mkdirTree(p.slice(0, p.lastIndexOf('/')) || '/'); } catch {} FS.writeFile(p, n.data); } }
  const alias = [];
  if (entries.some(([p]) => p === '/Pandora') && !entries.some(([p]) => p === '/Jade' || p.startsWith('/Jade/'))) {
    try { FS.mkdir('/Jade'); for (const n of FS.readdir('/Pandora')) if (n !== '.' && n !== '..') { FS.symlink('/Pandora/' + n, '/Jade/' + n); alias.push('/Jade/' + n); if (n === 'Rituals') { FS.symlink('/Pandora/Rituals', '/Jade/Flows'); alias.push('/Jade/Flows'); } } } catch {}
  }
  try { FS.mkdirTree(cwd); } catch {} FS.chdir(cwd);
  let code = 0;
  try { code = M.callMain(args) ?? 0; } catch (x) { code = typeof x?.status === 'number' ? x.status : 134; if (typeof x?.status !== 'number') err.push(...new TextEncoder().encode(String(x?.message || x) + '\\n')); }
  for (const q of alias) { try { FS.unlink(q); } catch {} }
  if (alias.length) { try { FS.chdir('/'); FS.rmdir('/Jade'); } catch {} }
  const res = [['/', { dir: true }]];
  const walk = (dir) => { for (const n of FS.readdir(dir)) { if (n === '.' || n === '..') continue; const q = (dir === '/' ? '' : dir) + '/' + n; if (SYS.has(q)) continue; let st; try { st = FS.lstat(q); } catch { continue; } if (FS.isDir(st.mode)) { res.push([q, { dir: true }]); walk(q); } else if (FS.isFile(st.mode)) res.push([q, { data: FS.readFile(q) }]); } };
  walk('/');
  // drop Emscripten's own empty default dirs unless the VFS had them or something was written inside
  const keep = res.filter(([p, n]) => !(n.dir && defaults.has(p) && !orig.has(p) && !res.some(([q]) => q.startsWith(p + '/') && !(defaults.has(q) && !orig.has(q)))));
  return { ok: true, out: new Uint8Array(out), err: new Uint8Array(err), code, entries: keep };
}`;
const BB_WORKER_TAIL = `
let __MOD = null;
self.onmessage = async (e) => {
  const d = e.data;
  if (d.type === 'init') {
    try { __MOD = await WebAssembly.compile(d.wasm); self.postMessage({ type: 'ready' }); }
    catch (x) { self.postMessage({ type: 'fail', error: 'WebAssembly compile in worker: ' + (x?.message || x) }); }
    return;
  }
  try { const r = await __bbExec(BusyBoxModule, __MOD, d); r.id = d.id; self.postMessage(r); }
  catch (x) { self.postMessage({ id: d.id, ok: false, error: String(x?.message || x) }); }
};`;
const bb = { module: null, applets: new Set(), name: '', glue: '', wasm: null, host: '', mainFns: null };
let bbWorker = null, bbWorkerUrl = null, bbSeq = 0; const bbPending = new Map();
async function gunzipB64(id) {
  const b64 = document.getElementById(id).textContent.replace(/\s+/g, '');
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// Emscripten glue as a classic script: no ES export, no import.meta (blob/opaque origins can't resolve it anyway)
const classicGlue = () => bb.glue.replace(/export\s+default\s+BusyBoxModule\s*;?\s*$/, '').replace(/import\.meta\.url/g, '"about:blank"');
function bbSpawn() {
  bbWorkerUrl ??= URL.createObjectURL(new Blob([classicGlue() + '\n' + BB_CORE + '\n' + BB_WORKER_TAIL], { type: 'text/javascript' }));
  let w;
  const ready = new Promise((res, rej) => {
    try { w = new Worker(bbWorkerUrl); } catch (e) { return rej(new Error(`new Worker() refused: ${e.message}`)); }
    const t = setTimeout(() => rej(new Error('worker did not answer within 10s')), 10000);
    w.onmessage = e => { if (e.data.type === 'ready') { clearTimeout(t); w.onmessage = bbOnMessage; res(); } else if (e.data.type === 'fail') { clearTimeout(t); rej(new Error(e.data.error)); } };
    w.onerror = e => { clearTimeout(t); e.preventDefault?.(); rej(new Error(e.message ? `${e.message}${e.lineno ? ` (line ${e.lineno})` : ''}` : 'worker script was blocked or failed to load')); };
    w.onmessageerror = () => { clearTimeout(t); rej(new Error('worker message could not be cloned')); };
    w.postMessage({ type: 'init', wasm: bb.wasm });
  });
  bbWorker = { get w() { return w; }, ready };
}
function bbOnMessage(e) { const p = bbPending.get(e.data.id); if (p) { bbPending.delete(e.data.id); p(e.data); } }
async function loadMainThreadHost() {
  // 1) Function constructor (needs eval permission)  2) blob <script> tag (needs blob: in script-src)
  const src = classicGlue() + '\n' + BB_CORE;
  try { const f = new Function(src + '\nreturn { BusyBoxModule, __bbExec };'); return f(); } catch (e1) {
    const url = URL.createObjectURL(new Blob([src + '\nwindow.__bbHost = { BusyBoxModule, __bbExec };'], { type: 'text/javascript' }));
    await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = url; sc.onload = res; sc.onerror = () => rej(new Error(`eval blocked (${e1.message}) and blob scripts blocked`)); document.head.appendChild(sc); });
    if (!window.__bbHost) throw new Error('glue loaded but did not define BusyBoxModule');
    return window.__bbHost;
  }
}
const BB_MAX = 16e6;   // bigger files stay on disk and are not copied into the shell
// A file the vault lists but storage cannot read (removed or renamed by another app, a case-only rename) is left out
// of the run and marked, so the run cannot delete it and the command still works; a rescan then drops it if it is gone.
const entriesForBb = () => {
  const out = []; let bad = 0;
  for (const [p, n] of vfs.entries()) {
    if (n.dir) { out.push([p, { dir: true }]); continue; }
    if (vfs.diskOn && fsize(n) > BB_MAX) continue;
    let d; try { d = n.data; if (n._unread) n._unread = false; } catch (e) { n._unread = true; bad++; console.warn('shell: skipped unreadable file', p, e.message); continue; }
    out.push([p, { data: d }]);
  }
  if (bad) setTimeout(() => { try { vfs.rescan?.(true); } catch {} }, 0);
  return out;
};
async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/') {
  if (bb.host === 'main') {
    try { return await Promise.race([bb.mainFns.__bbExec(bb.mainFns.BusyBoxModule, bb.module, { args, stdin, entries: entriesForBb(), cwd }), sleep(timeoutMs).then(() => ({ ok: false, timeout: true, error: `timed out after ${timeoutMs / 1000}s` }))]); }
    catch (e) { return { ok: false, error: String(e?.message || e) }; }
  }
  if (!bbWorker) bbSpawn();
  try { await bbWorker.ready; } catch (e) { bbWorker = null; return { ok: false, error: e.message }; }
  const id = ++bbSeq; const w = bbWorker.w;
  return new Promise(resolve => {
    const t = setTimeout(() => { bbPending.delete(id); w.terminate(); if (bbWorker?.w === w) bbWorker = null; for (const [, r] of bbPending) r({ ok: false, error: 'worker restarted' }); bbPending.clear(); resolve({ ok: false, timeout: true, error: `timed out after ${timeoutMs / 1000}s` }); }, timeoutMs);
    bbPending.set(id, r => { clearTimeout(t); resolve(r); });
    w.postMessage({ id, args, stdin, entries: entriesForBb(), cwd });
  });
}
function applyBbEntries(entries, base) {
  const same = (a, b) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
  if (!base) {
    const next = new Map(); let changed = false;
    for (const [p, n] of entries) {
      const old = vfs.nodes.get(p);
      if (n.dir) next.set(p, old?.dir ? old : (changed = true, { dir: true, mtime: Date.now() }));
      else { const s = old && !old.dir && fsize(old) === n.data.length && same(old.data, n.data); if (!s) changed = true; next.set(p, s ? old : { data: n.data, mtime: Date.now() }); }
    }
    for (const [p, o] of vfs.nodes) if (!o.dir && (o._unread || (vfs.diskOn && fsize(o) > BB_MAX)) && !next.has(p)) next.set(p, o);
    if (changed || next.size !== vfs.nodes.size) vfs.replace([...next.entries()]);
    return;
  }
  const seen = new Set(); let changed = false;
  for (let [p, n] of entries) {
    p = pandoraPath(p); seen.add(p); const b = base.get(p), cur = vfs.nodes.get(p);
    if (n.dir) { if (!cur) { vfs.mkdirp(p); changed = true; } continue; }
    if (b && !b.dir && fsize(b) === n.data.length && same(b.data, n.data)) continue;               // the command did not touch it: keep what is there now
    if (cur && !cur.dir && fsize(cur) === n.data.length && same(cur.data, n.data)) continue;
    vfs.write(p, n.data, { mkdirs: true }); changed = true;
  }
  for (const [p, b] of base) if (p !== '/' && !seen.has(p) && vfs.nodes.get(p) === b && !b._unread && !(vfs.diskOn && !b.dir && fsize(b) > BB_MAX)) { if (vfs.exists(p)) vfs.rm(p, true); changed = true; }   // the command removed it (and nobody changed it since)
  if (changed) vfs.changed();
}
async function loadEmbeddedBusybox() {
  const fail = [];
  try {
    const [wasm, glue] = await Promise.all([gunzipB64('bb-wasm'), gunzipB64('bb-glue')]);
    bb.wasm = wasm; bb.glue = dec.decode(glue); bb.module = await WebAssembly.compile(wasm); bb.name = 'BusyBox 1.37 (embedded)';
  } catch (e) { bb.module = null; updateShellChip(); toast(`BusyBox WASM could not be unpacked: ${esc(e.message)}. Using JS applets.`, 'err'); return; }
  const tryList = async () => { const r = await bbRun(['--list'], '', 20000); if (!r.ok) throw new Error(r.error); bb.applets = new Set(dec.decode(r.out).split(/\s+/).filter(Boolean)); if (!bb.applets.size) throw new Error('busybox --list returned nothing'); };
  try { bb.host = 'worker'; await tryList(); }
  catch (e) {
    fail.push('worker: ' + e.message); console.warn('BusyBox worker host failed', e);
    try { bb.mainFns = await loadMainThreadHost(); bb.host = 'main'; await tryList(); toast('BusyBox WASM is running on the main thread (workers are blocked here), so long commands can briefly freeze the page.'); }
    catch (e2) { fail.push('main thread: ' + e2.message); console.warn('BusyBox main-thread host failed', e2); bb.module = null; bb.host = ''; toast(`BusyBox WASM failed to start. ${esc(fail.join(' · '))}. Using JS applets.`, 'err'); }
  }
  updateShellChip();
}
function concat(chunks) { const n = chunks.reduce((a, c) => a + c.length, 0); const m = new Uint8Array(n); let o = 0; for (const c of chunks) { m.set(c, o); o += c.length; } return m; }

