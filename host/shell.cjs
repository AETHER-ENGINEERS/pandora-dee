// bash, on the host: her Atelier's own shell (app/modules/main.js, from "SHELL" to "TERMINAL": the parser, the Shell,
// its builtins and JS applets, her vault commands, and node), loaded unchanged into a Node sandbox, over her real
// files (host/vault_fs.cjs: never outside her home, never one of her own keys, every change asking the host first).
// The same commands give the same answers as in her Atelier's JS applets. What it reaches for, on the host:
//   her vault (vfs)               her home's files, through host/vault_fs.cjs
//   search, tags, links, backlinks  her notes' index (host/notes.cjs)
//   node                          her Atelier's node sandbox, in a process of its own with Node's permission system on
//                                 (host/shell_node_child.cjs): a copy of her files in, its writes back through the vault
//   python, BusyBox WASM          not on the host yet: they say so plainly
//   open, today                   need a window of hers: they say so
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { createVaultFs } = require('./vault_fs.cjs');

const MAIN = path.join(__dirname, '..', 'app', 'modules', 'main.js');
const CHILD = path.join(__dirname, 'shell_node_child.cjs');
const MAX_LINES = 2000, MAX_BYTES = 50 * 1024;
const START = '/* =====================================================================\n   SHELL';
const END = '/* =====================================================================\n   TERMINAL';

/** Her Atelier's shell code, as it is in main.js (between its SHELL and TERMINAL headings). */
function shellSource() {
  const src = fs.readFileSync(MAIN, 'utf8').replace(/\r\n/g, '\n');
  const a = src.indexOf(START), b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error('her shell was not found in her Atelier\'s code');
  return src.slice(a, b);
}
function truncateTail(text) {
  const L = text.split('\n'); let s = text, note = '';
  if (L.length > MAX_LINES) { s = L.slice(-MAX_LINES).join('\n'); note = `[output truncated: showing last ${MAX_LINES} of ${L.length} lines]\n`; }
  if (s.length > MAX_BYTES) { s = s.slice(-MAX_BYTES); note = `[output truncated to last ${MAX_BYTES / 1024}KB]\n`; }
  return note + s;
}

/** opts: { root, isHers(vp), mayWrite() → reason | null, notes (host/notes.cjs), log } */
function createShell(opts) {
  const log = opts.log || (() => {});
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const enc = new TextEncoder(), dec = new TextDecoder();
  const window = () => { throw new Error('that needs a window of yours: the host has no screen to open it on'); };
  // a Worker, for her shell's node: a process of its own (host/shell_node_child.cjs)
  const blobs = new Map(); let blobSeq = 0;
  class Blob { constructor(parts) { this._t = (parts || []).map(String).join(''); } }
  const URL_ = { createObjectURL: (b) => { const u = `blob:host/${++blobSeq}`; blobs.set(u, b._t); return u; }, revokeObjectURL: (u) => { blobs.delete(u); } };
  // a script's error trace, with only its own lines: never the host's files or Node's insides
  const ownTrace = (t) => String(t).split('\n').filter((l) => !/^\s+at /.test(l) || (/node-sandbox\.js/.test(l) && !/[A-Za-z]:\\|\/host\//.test(l))).join('\n');
  class Worker {
    constructor(url) {
      this.onmessage = null; this.onerror = null; this._src = blobs.get(url) || '';
      try { this._c = spawn(process.execPath, ['--permission', '--disallow-code-generation-from-strings', '--max-old-space-size=256', CHILD], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true, env: {} }); }
      catch { this._c = null; }
      if (this._c) {
        this._c.on('message', (m) => { let data; try { data = JSON.parse(String(m)); data.out = (data.out || []).map(([k, v]) => [k, ownTrace(v)]); } catch { data = { out: [['e', 'node: the sandbox gave no answer\n']], writes: {}, code: 1 }; } if (this.onmessage) this.onmessage({ data }); });
        this._c.on('error', () => { if (this.onerror) this.onerror({ message: 'node: the sandbox could not start' }); });
        this._c.on('exit', (code) => { if (code && this.onerror) this.onerror({ message: 'node: the sandbox stopped before the script finished' }); });
      }
    }
    postMessage(data) {
      if (!this._c) { setTimeout(() => this.onerror && this.onerror({ message: 'node: the sandbox could not start' }), 0); return; }
      try { this._c.send(JSON.stringify({ src: this._src, data })); } catch { if (this.onerror) this.onerror({ message: 'node: the sandbox could not start' }); }
    }
    terminate() { try { if (this._c && this._c.exitCode === null) this._c.kill(); } catch { /* gone */ } }
  }
  const n = opts.notes;
  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise, Date, Math, JSON, RegExp, Map, Set, Array, Object, String, Number, Boolean, Error, Symbol, Uint8Array, ArrayBuffer, DataView, BigInt, Intl,
    TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, btoa, encodeURIComponent, decodeURIComponent, escape, unescape, isFinite, isNaN, parseInt, parseFloat,
    enc, dec, vfs, Blob, Worker, URL: URL_,
    navigator: { platform: 'host' },
    bb: { module: null, applets: new Set(), name: '', host: '' }, S: { engine: 'js' },
    bbRun: async () => { throw new Error('BusyBox WASM is not on the host yet'); }, applyBbEntries: () => {},
    term: { clear() {}, write() {} },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    vaultIndex: () => n.index(), resolveNote: (t, from) => n.resolve(t, from), searchNotes: (q, k) => n.search(q, k),
    noteTags: (p) => [...n.index().tags].filter(([, s]) => s.has(p)).map(([t]) => t).sort(),
    openFile: window, openToday: window,
    todayStr: () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
    runPython: async (c) => { c.e('python: not on the host yet: write it in JavaScript and run it with node\n'); return 127; },
    mcpShell: async () => { throw new Error('on the host, your tool servers are reached with tool_search and codemode'); },
  });
  vm.runInContext(shellSource() + '\n;globalThis.__Shell = Shell;', ctx, { filename: 'her-shell.js' });

  /** One bash call, as her Atelier's: starts at /, returns what it printed (the end of it), and its exit code. */
  async function bash({ command, timeout } = {}) {
    vfs.changed(); // her files may have changed since the last command
    const sh = new ctx.__Shell({}); sh.timeoutMs = Math.min(Math.max(1, +timeout || 60), 600) * 1000;
    const cmd = String(command ?? '');
    const r = await Promise.race([sh.run(cmd), new Promise((ok) => setTimeout(() => { sh.aborted = true; ok({ chunks: [{ s: `timed out after ${sh.timeoutMs / 1000}s\n`, err: true }], code: 124 }); }, sh.timeoutMs + 2000))]);
    let out = r.chunks.map((c) => c.s).join(''); out = truncateTail(out.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''));
    if (!out.trim()) out = '(no output)';
    if (r.code !== 0) out += `\n\nCommand exited with code ${r.code}`;
    log('her.bash', { code: r.code });
    return out;
  }
  return { bash, vfs };
}

module.exports = { createShell, shellSource };
