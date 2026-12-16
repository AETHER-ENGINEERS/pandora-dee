// bash, on the host: her Atelier's own shell, loaded unchanged into a Node sandbox over her real files
// (host/vault_fs.cjs: never outside her home, never one of her own keys, every change asking the host first). The same
// commands give the same answers as in her Atelier.
//
// Her shell comes from her Atelier's built page (dist/pandora-dee.html, the page the host serves her residents), as
// her Atelier runs it, taken from the page between its own headings:
//   BUSYBOX WASM          the BusyBox 1.37 applets (embedded in the page), each command run over a copy of her vault
//   SHELL                 the parser, the Shell, its builtins, JS applets and vault commands, and her node prelude
//   SQLite                sqlite3 and SQLite for her node scripts (SQLite 3.53, embedded in the page)
//   SCRIPT BRIDGE         node, and pandora: her tools, models and rituals, from the shell and from her node scripts
// Without the built page (a checkout that hasn't been built), it falls back to the shell in host/shell_fallback.js (her
// Atelier's 2.5.0 shell: JS applets, vault commands and node) and says which in `help`.
//
// Each of the page's Web Workers (BusyBox, SQLite, node) runs in a process of its own with Node's permission system
// on (host/shell_node_child.cjs), messages going both ways. What it hands back goes through her vault's checks.
//   her vault (vfs)                  her home's files (host/vault_fs.cjs)
//   search, tags, links, backlinks   her notes' index (host/notes.cjs)
//   pandora tool / pandora.tool()    her tools on the host, as in a chat with her person
//   pandora ask / decide             her chat model; decide answers as JSON
//   pandora ritual / pandora.ritual  her rituals, through the host's ritual tool
//   python (PYTHON)                  her Atelier's MicroPython, in a worker sandbox of its own like her others: fetched
//                                    from jsDelivr the first time she runs it (as her Atelier does) and kept in the
//                                    host's cache (cacheDir), so it then works offline
//   crontab                          her schedule tool: it says so plainly
//   open, today                      need a window of hers: they say so
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { createVaultFs } = require('./vault_fs.cjs');

const FALLBACK = path.join(__dirname, 'shell_fallback.js');
const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const CHILD = path.join(__dirname, 'shell_node_child.cjs');
const MAX_LINES = 2000, MAX_BYTES = 50 * 1024;
const H = (title) => '/* =====================================================================\n   ' + title;

const between = (text, a, b) => {
  const i = text.indexOf(a); const j = i < 0 ? -1 : text.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error(`her shell was not found in her Atelier's page (${a.split('\n').pop().trim()})`);
  return text.slice(i, j);
};
/** Her Atelier's 2.5.0 shell (host/shell_fallback.js, from its SHELL heading on): the fallback. */
function shellSource() {
  const src = fs.readFileSync(FALLBACK, 'utf8').replace(/\r\n/g, '\n');
  const i = src.indexOf(H('SHELL'));
  if (i < 0) throw new Error('her fallback shell (host/shell_fallback.js) has no SHELL heading');
  return src.slice(i);
}
let pageCache = null;
/** Her Atelier's built page, read once (again when it changes). */
function pageText(file) {
  let st; try { st = fs.statSync(file); } catch { return null; }
  if (pageCache && pageCache.file === file && pageCache.mtime === st.mtimeMs) return pageCache.text;
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  pageCache = { file, mtime: st.mtimeMs, text, assets: new Map() }; return text;
}
/** Her shell's code as her Atelier's page has it. */
function pageShellSource(text) {
  return [
    between(text, H('BUSYBOX WASM'), H('SHELL')),
    between(text, H('SHELL'), H('TERMINAL')),
    between(text, '/* SQLite 3.53 compiled to WebAssembly', H('CONTEXT GUARD')),
    between(text, H('SCRIPT BRIDGE'), H('SCHEDULES THAT RUN SHELL')),
    pagePythonSource(text),
  ].join('\n;\n');
}
/** Her Atelier's Python (the page's PYTHON section), without its early download in the background: on the host the
 *  runtime comes the first time she runs python. An older page without it: the shell's own words say so. */
function pagePythonSource(text) {
  const i = text.indexOf(H('PYTHON')); if (i < 0) return '';
  const j = text.indexOf(H('SQLITE'), i); if (j < 0) return '';
  const s = text.slice(i, j); const k = s.indexOf('// fetch the runtime in the background once');
  return k < 0 ? s : s.slice(0, k);
}
// where her Python comes from, the first time (her Atelier's own address for it); the host's shell reaches nothing else
const MPY_CDN = 'https://cdn.jsdelivr.net/npm/@micropython/micropython-webassembly-pyscript@';
/** One of the page's embedded files (gzip + base64 in a <script id=…> tag), as bytes. */
function pageAsset(text, id) {
  if (pageCache && pageCache.text === text && pageCache.assets.has(id)) return pageCache.assets.get(id);
  const m = new RegExp(`<script type="application/octet-stream" id="${id}">([\\s\\S]*?)</script>`).exec(text);
  if (!m) throw new Error(`${id} is not in her Atelier's page`);
  const b = new Uint8Array(zlib.gunzipSync(Buffer.from(m[1].replace(/\s+/g, ''), 'base64')));
  if (pageCache && pageCache.text === text) pageCache.assets.set(id, b);
  return b;
}
function truncateTail(text) {
  const L = text.split('\n'); let s = text, note = '';
  if (L.length > MAX_LINES) { s = L.slice(-MAX_LINES).join('\n'); note = `[output truncated: showing last ${MAX_LINES} of ${L.length} lines]\n`; }
  if (s.length > MAX_BYTES) { s = s.slice(-MAX_BYTES); note = `[output truncated to last ${MAX_BYTES / 1024}KB]\n`; }
  return note + s;
}

/**
 * opts: { root, isHers(vp), mayWrite() → reason | null, notes (host/notes.cjs), log, page (her built page),
 *         settings() → her settings, tools() → her tools' definitions, runTool(name, args) → text,
 *         chat(role, req) → { content }, kv { get(), set(v) }, notify(title, body),
 *         cacheDir (where her MicroPython is kept once fetched), fetch (for that first fetch) }
 */
function createShell(opts) {
  const log = opts.log || (() => {});
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const enc = new TextEncoder(), dec = new TextDecoder();
  const window = () => { throw new Error('that needs a window of yours: the host has no screen to open it on'); };
  const settings = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const text = opts.page === false ? null : pageText(opts.page || PAGE);
  const from = text ? 'page' : 'snapshot';
  // a page's Worker: a process of its own (host/shell_node_child.cjs); a WebAssembly module goes over as its bytes
  const blobs = new Map(); let blobSeq = 0;
  const wasmBytes = new WeakMap();
  class Blob { constructor(parts) { this._t = (parts || []).map(String).join(''); } }
  const URL_ = { createObjectURL: (b) => { const u = `blob:host/${++blobSeq}`; blobs.set(u, b._t); return u; }, revokeObjectURL: (u) => { blobs.delete(u); } };
  // a script's error trace, with only its own lines: never the host's files or Node's insides
  const ownTrace = (t) => String(t).split('\n').filter((l) => !/^\s+at /.test(l) || (/node-sandbox\.js/.test(l) && !/[A-Za-z]:\\|\/host\//.test(l))).join('\n');
  const isModule = (v) => Object.prototype.toString.call(v) === '[object WebAssembly.Module]';
  const out = (v) => {
    if (isModule(v)) { const b = wasmBytes.get(v); if (!b) throw new Error('a WebAssembly module the host did not compile'); return { __wasmModule: b }; }
    if (v && typeof v === 'object' && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && Object.getPrototypeOf(v) && Object.getPrototypeOf(Object.getPrototypeOf(v)) === null) { const o = {}; for (const k of Object.keys(v)) o[k] = out(v[k]); return o; }
    return v;
  };
  class Worker {
    constructor(url) {
      this.onmessage = null; this.onerror = null; this.onmessageerror = null; this._src = blobs.get(url) || ''; this._first = true;
      // her Python's worker (python.js) reads its runtime from a data: URL: it alone gets the sandbox's data:-only fetch
      if (/const __mpyFactory = async/.test(this._src)) this._src = 'self.fetch = self.__dataFetch;\n' + this._src;
      try { this._c = spawn(process.execPath, ['--permission', '--disallow-code-generation-from-strings', '--max-old-space-size=1024', CHILD], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced', windowsHide: true, env: {} }); }
      catch { this._c = null; }
      if (!this._c) { setTimeout(() => this.onerror && this.onerror({ message: 'the sandbox could not start' }), 0); return; }
      this._c.on('message', (m) => {
        if (m && typeof m === 'object' && '__error' in m) { if (this.onerror) this.onerror({ message: ownTrace(m.__error), lineno: m.lineno || 0, preventDefault() {} }); return; }
        if (m && Array.isArray(m.out)) m.out = m.out.map(([k, v]) => [k, ownTrace(v)]);
        if (this.onmessage) this.onmessage({ data: m });
      });
      this._c.on('error', () => { if (this.onerror) this.onerror({ message: 'the sandbox could not start', preventDefault() {} }); });
      this._c.on('exit', (code, sig) => { if (!this._ended && (code || sig) && this.onerror) this.onerror({ message: 'the sandbox stopped before it finished', preventDefault() {} }); });
    }
    postMessage(data) {
      if (!this._c) return;
      try { const m = this._first ? { src: this._src, data: out(data) } : { data: out(data) }; this._first = false; this._c.send(m); }
      catch (e) { if (this.onerror) this.onerror({ message: `the sandbox could not be handed that (${e.message})`, preventDefault() {} }); }
    }
    terminate() { this._ended = true; try { if (this._c && this._c.exitCode === null) this._c.kill(); } catch { /* gone */ } }
  }
  const n = opts.notes;
  const S = () => ({ engine: 'auto', ...settings() });
  // her MicroPython, kept as her Atelier keeps it (mpy:<version>), in two files in the host's cache
  const mpyFiles = (k) => { const v = String(k).slice(4).replace(/[^0-9A-Za-z._-]/g, ''); return opts.cacheDir && v ? [path.join(opts.cacheDir, `micropython-${v}.mjs`), path.join(opts.cacheDir, `micropython-${v}.wasm`)] : null; };
  const mpyGet = (k) => { const f = mpyFiles(k); if (!f) return null; try { return { mjs: fs.readFileSync(f[0], 'utf8'), wasm: new Uint8Array(fs.readFileSync(f[1])) }; } catch { return null; } };
  const mpySet = (k, v) => { const f = mpyFiles(k); if (!f || !v) return; fs.mkdirSync(opts.cacheDir, { recursive: true }); fs.writeFileSync(f[0], String(v.mjs || '')); fs.writeFileSync(f[1], Buffer.from(v.wasm || [])); log('her.python.kept', {}); };
  const mpyDel = (k) => { const f = mpyFiles(k); if (f) for (const x of f) fs.rmSync(x, { force: true }); };
  const kvStore = {
    get: async (k) => (k === 'jadekv' ? (opts.kv ? opts.kv.get() : null) : /^mpy:/.test(k) ? mpyGet(k) : null),
    set: async (k, v) => { if (k === 'jadekv' && opts.kv) opts.kv.set(v); else if (/^mpy:/.test(k)) mpySet(k, v); },
    del: async (k) => { if (/^mpy:/.test(k)) mpyDel(k); },
  };
  // her shell reaches no network on the host, but for her Python's first fetch, from where her Atelier fetches it
  const fetchMpy = async (url, init) => {
    if (!String(url).startsWith(MPY_CDN)) throw new Error('her shell reaches no network on the host');
    const r = await (opts.fetch || globalThis.fetch)(String(url), { ...(init || {}), signal: AbortSignal.timeout(60000) });
    const buf = Buffer.from(await r.arrayBuffer());
    return { ok: r.ok, status: r.status, text: async () => buf.toString('utf8'), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
  };
  const base = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise, Date, Math, JSON, RegExp, Map, Set, WeakMap, Array, Object, String, Number, Boolean, Error, Symbol, Uint8Array, ArrayBuffer, DataView, BigInt, Intl,
    TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, btoa, encodeURIComponent, decodeURIComponent, escape, unescape, isFinite, isNaN, parseInt, parseFloat,
    enc, dec, vfs, Blob, Worker, URL: URL_,
    navigator: { platform: 'host', userAgent: 'pandora-dee-host', onLine: true },
    document: { getElementById: () => null, createElement: window, head: null, body: null, hidden: true },
    window: {},
    term: { clear() {}, write() {} }, termPrint() {}, termState: { busy: false }, redraw() {},
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    toast() {}, esc: (s) => String(s), updateShellChip() {}, pandoraPath: (p) => p, fmtSize: (b) => `${b} B`,
    fsize: (x) => (x.dir ? 0 : (x.size != null ? x.size : x.data.length)),
    vaultIndex: () => n.index(), resolveNote: (t, fromP) => n.resolve(t, fromP), searchNotes: (q, k) => n.search(q, k),
    noteTags: (p) => [...n.index().tags].filter(([, s]) => s.has(p)).map(([t]) => t).sort(),
    openFile: window, openToday: window,
    todayStr: () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
    // her Atelier's Python replaces this when her page has it (the PYTHON section); the 2.5.0 shell has none
    runPython: async (c) => { c.e('python: not in this shell: write it in JavaScript and run it with node\n'); return 127; },
    fetch: fetchMpy, b64enc: (u8) => Buffer.from(u8).toString('base64'),
    mcpShell: async () => { throw new Error('on the host, your tool servers are reached with tool_search and codemode'); },
    crontabShell: async (c) => { c.e('crontab: on the host, your schedules are kept with your schedule tool (pandora tool schedule action=list)\n'); return 1; },
    // her Atelier's script bridge, answered by the host
    idb: kvStore, ls: { get: (k, d) => d, set() {} },
    activeTools: () => { try { return (opts.tools && opts.tools()) || []; } catch { return []; } },
    // her tools write her files themselves: her shell looks again after each, so a script sees what the tool did
    runTool: async (name, args) => { if (!opts.runTool) throw new Error('no tools here'); let r; try { r = await opts.runTool(name, args || {}); } finally { vfs.changed(); } if (/^Not done: /.test(r)) throw new Error(String(r).replace(/^Not done: /, '')); return r; },
    vecGuard() {}, dcGuard() {},
    schedNotify: (t, b) => { if (opts.notify) opts.notify(t, b); },
    scriptSecrets: () => ({}), // her keys stay with the host: scripts don't get them
    redactSecrets: (s) => String(s),
    flowRunByName: async (name, input) => { const r = await base.runTool('ritual', { action: 'run', name, input }); return { status: 'ok', flow: name, output: r }; },
    flowList: () => [], flowTriggerText: () => '',
  };
  Object.defineProperty(base, 'S', { get: S, enumerable: true });
  // the 2.5.0 shell has no BusyBox of its own on the host: its JS applets answer
  if (!text) Object.assign(base, { bb: { module: null, applets: new Set(), name: '', host: '' }, bbRun: async () => { throw new Error('BusyBox WASM is not on the host yet'); }, applyBbEntries: () => {} });
  const ctx = vm.createContext(base);
  // every WebAssembly module her shell compiles is remembered as its bytes, so a worker can be handed it
  vm.runInContext('(function (keep) { const c = WebAssembly.compile; WebAssembly.compile = async (b) => { const m = await c(b); keep(m, b); return m; }; })', ctx)((m, b) => { wasmBytes.set(m, new Uint8Array(b)); });
  let bbReady = Promise.resolve();
  if (from === 'page') {
    vm.runInContext(pageShellSource(text) + '\n;globalThis.__Shell = Shell; globalThis.__bb = bb;', ctx, { filename: 'her-shell.js' });
    // the page's own files come from the page; BusyBox runs in its worker or not at all (never in the host itself)
    ctx.gunzipB64 = async (id) => pageAsset(text, id);
    ctx.loadMainThreadHost = async () => { throw new Error('BusyBox runs in a sandbox of its own on the host'); };
    // the bridge's model calls, answered by her chat model on the host
    const ask = async (prompt, o = {}) => {
      if (!opts.chat) throw new Error('no model is set up on the host');
      prompt = String(prompt ?? '').trim(); if (!prompt) throw new Error('ask needs a prompt');
      const sys = [String(o.system || '').trim(), o.json ? 'Reply with valid JSON only: no prose, no code fences.' : ''].filter(Boolean).join('\n');
      let r; try { r = await opts.chat('chat', { messages: [...(sys ? [{ role: 'system', content: sys }] : []), { role: 'user', content: prompt }] }); } catch { throw new Error('your model isn\'t answering right now'); }
      const t = String((r && r.content) || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (!o.json) return t;
      const s = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
      try { return JSON.parse(s); } catch { /* look inside */ }
      const m = /[[{][\s\S]*[\]}]/.exec(s); if (m) { try { return JSON.parse(m[0]); } catch { /* no */ } }
      throw new Error('the model did not reply with valid JSON');
    };
    ctx.askOnce = ask;
    ctx.decideData = async ({ state, question, type = 'choice', options } = {}) => {
      const opt = (Array.isArray(options) ? options : typeof options === 'string' ? options.split('\n') : []).map(String).map((x) => x.trim()).filter(Boolean);
      const r = await ask(`${question}\n\nWhat there is to go on:\n${typeof state === 'string' ? state : JSON.stringify(state ?? '')}${opt.length ? `\n\nChoose exactly one of: ${opt.join(' | ')}` : ''}\n\nAnswer as JSON: {"choice": "…", "confidence": 0..1, "reason": "…"}`, { json: true });
      if (opt.length && !opt.includes(r.choice)) throw new Error(`the decision was not one of the options (${opt.join(', ')})`);
      return { type, ...r, result: r.choice, model: 'her chat model' };
    };
    ctx.runAgentPrompt = async () => { throw new Error('a full chat turn can\'t start from inside one of her own turns on the host'); };
    ctx.flowShell = async (c) => {
      const a = c.argv;
      try {
        if (a[0] === 'run' && a[1]) { let input = ctx.shArgs(a.slice(2), c.stdin); if (typeof input !== 'object' || input === null) input = { text: String(input) }; const r = await base.runTool('ritual', { action: 'run', name: a[1], input }); c.o(r.endsWith('\n') ? r : r + '\n'); return 0; }
        const r = await base.runTool('ritual', { action: 'list' }); c.o(r.endsWith('\n') ? r : r + '\n'); return 0;
      } catch (e) { c.e(`ritual: ${e.message}\n`); return 1; }
    };
    // BusyBox from the page, in its sandbox: until it's ready (or if it can't start), her JS applets answer
    bbReady = ctx.loadEmbeddedBusybox().catch(() => { log('her.shell.busybox.failed', {}); });
  } else {
    vm.runInContext(shellSource() + '\n;globalThis.__Shell = Shell;', ctx, { filename: 'her-shell.js' });
  }

  /** One bash call, as her Atelier's: starts at /, returns what it printed (the end of it), and its exit code. */
  async function bash({ command, timeout } = {}) {
    await bbReady;
    vfs.changed(); // her files may have changed since the last command
    const sh = new ctx.__Shell({}); sh.timeoutMs = Math.min(Math.max(1, +timeout || 60), 600) * 1000;
    const cmd = String(command ?? '');
    const r = await Promise.race([sh.run(cmd), new Promise((ok) => setTimeout(() => { sh.aborted = true; ok({ chunks: [{ s: `timed out after ${sh.timeoutMs / 1000}s\n`, err: true }], code: 124 }); }, sh.timeoutMs + 2000))]);
    let o = r.chunks.map((c) => c.s).join(''); o = truncateTail(o.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''));
    if (!o.trim()) o = '(no output)';
    if (r.code !== 0) o += `\n\nCommand exited with code ${r.code}`;
    log('her.bash', { code: r.code });
    return o;
  }
  /** A node script in her shell's sandbox, as her Atelier's runNodeScript (her Lisp runs this way). */
  async function runNode(o) {
    if (typeof ctx.runNodeScript !== 'function') throw new Error('her node sandbox is not in this shell (her built page has it)');
    await bbReady; vfs.changed();
    try { return await ctx.runNodeScript(o); } finally { vfs.changed(); }
  }
  return { bash, runNode, vfs, from, busybox: () => { const b = ctx.__bb || ctx.bb || {}; return { name: b.name || '', applets: b.applets ? b.applets.size : 0, ready: bbReady }; } };
}

module.exports = { createShell, shellSource, pageShellSource };
