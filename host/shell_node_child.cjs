// A Web Worker of her Atelier's, on the host: her shell's `node` (her Atelier's node sandbox, node_prelude.js), her
// SQLite (sqlite_glue.js) and her BusyBox (the page's Emscripten build) each run here, in a Node process of its own
// that the host starts with the permission system on (no files, no child processes, no workers, no addons) and no
// code from strings outside the worker's own context. The worker's code runs in a fresh vm context, with only what a
// Worker has: self, postMessage, onmessage and message listeners, timers, TextEncoder/TextDecoder,
// crypto.getRandomValues, performance.now and WebAssembly (her Python's worker also gets a fetch for data: URLs). It gets a copy of what it's handed (her files, a SQLite
// or BusyBox module), and what it sends back goes through her vault's own checks in the host (host/shell.cjs). Messages
// go both ways, as with a Worker, so her node scripts can call her tools (pandora.*) and wait for the answer.
'use strict';
const vm = require('node:vm');
const crypto = require('node:crypto');

const ctx = vm.createContext({}, { codeGeneration: { strings: true, wasm: true } });
const send = (v) => { try { process.send(v); } catch { /* the host has gone */ } };
// the Worker's own names, made inside the context so nothing of this realm is reachable through them
vm.runInContext(`globalThis.self = globalThis;
  const __listeners = {};
  self.addEventListener = (t, f) => { (__listeners[t] ||= []).push(f); };
  self.removeEventListener = (t, f) => { __listeners[t] = (__listeners[t] || []).filter((x) => x !== f); };
  self.__fire = (t, e) => { for (const f of __listeners[t] || []) { try { f(e); } catch {} } };
  self.location = { href: 'about:blank' }; self.navigator = { userAgent: 'pandora-dee-host' };
  self.console = { log() {}, info() {}, warn() {}, error() {}, debug() {} };
  self.importScripts = () => { throw new Error('importScripts is not available here'); };
  self.close = () => {};
  const __t0 = Date.now(); self.performance = { now: () => Date.now() - __t0 };
  self.queueMicrotask = (f) => Promise.resolve().then(f);`, ctx);
// timers, the text codecs, randomness and the way out: functions of this realm, wrapped so the worker only ever hands
// them numbers, text and bytes, and gets back numbers, text and bytes of its own realm
const timers = new Map(); let seq = 0;
const hostSet = (ms, k, again) => { const id = ++seq; const f = again ? setInterval : setTimeout; timers.set(id, { t: f(() => { if (!again) timers.delete(id); fire(k); }, Math.max(0, Math.min(2 ** 31 - 1, +ms || 0))), again }); return id; };
const hostClear = (id) => { const x = timers.get(+id); if (x) { (x.again ? clearInterval : clearTimeout)(x.t); timers.delete(+id); } };
const enc = new TextEncoder(), dec = new TextDecoder();
vm.runInContext(`(function (hostSet, hostClear, hostSend, hostEncode, hostDecode, hostRandom) {
  const cbs = new Map(); let n = 0;
  const arm = (f, ms, a, again) => { const k = ++n; cbs.set(k, { f: () => f(...a), again }); return hostSet(+ms || 0, k, again); };
  self.setTimeout = (f, ms, ...a) => arm(f, ms, a, false);
  self.setInterval = (f, ms, ...a) => arm(f, ms, a, true);
  self.clearTimeout = self.clearInterval = (id) => hostClear(+id);
  self.__runTimer = (k) => { const x = cbs.get(k); if (!x) return; if (!x.again) cbs.delete(k); x.f(); };
  self.postMessage = (msg) => hostSend(msg);
  self.TextEncoder = class TextEncoder { get encoding() { return 'utf-8'; } encode(s = '') { return new Uint8Array(hostEncode(String(s))); } encodeInto(s, u) { const b = this.encode(s); const n = Math.min(b.length, u.length); u.set(b.subarray(0, n)); return { read: s.length, written: n }; } };
  self.TextDecoder = class TextDecoder { constructor(label = 'utf-8') { this.encoding = String(label).toLowerCase(); } decode(u) { if (!u) return ''; const v = ArrayBuffer.isView(u) ? new Uint8Array(u.buffer, u.byteOffset, u.byteLength) : new Uint8Array(u); return hostDecode(this.encoding === 'latin1' || this.encoding === 'x-user-defined' ? 'latin1' : 'utf8', v.slice()); } };
  self.crypto = { getRandomValues: (u) => { const b = new Uint8Array(hostRandom(u.byteLength)); new Uint8Array(u.buffer, u.byteOffset, u.byteLength).set(b); return u; }, randomUUID: () => { const b = new Uint8Array(hostRandom(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20); } };
})`, ctx)(
  (ms, k, again) => hostSet(ms, k, again), (id) => hostClear(id),
  (msg) => send(msg),
  (s) => [...enc.encode(String(s))], // plain numbers in, so nothing of this realm crosses
  (kind, u) => (kind === 'latin1' ? Buffer.from(u).toString('latin1') : dec.decode(u)),
  (n) => [...crypto.randomBytes(Math.max(0, Math.min(65536, +n || 0)))],
);
// a fetch for data: URLs only (her Python's runtime comes that way, as in her Atelier's worker), kept as __dataFetch: the
// host hands it to her Python's worker as its fetch (host/shell.cjs); her other workers have no fetch, as before
vm.runInContext(`(function (hostData) {
  self.__dataFetch = async (url) => {
    const u = String(url);
    if (!/^data:/i.test(u)) throw new TypeError('fetch: no network in this sandbox');
    const got = hostData(u); if (!got) throw new TypeError('fetch: not a data URL this sandbox reads');
    const bytes = new Uint8Array(got.bytes);
    return { ok: true, status: 200, url: u, headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? got.type : null) },
      arrayBuffer: async () => bytes.buffer.slice(0), text: async () => new TextDecoder().decode(bytes), json: async () => JSON.parse(new TextDecoder().decode(bytes)) };
  };
})`, ctx)((u) => {
  const m = /^data:([^;,]*)((?:;[^;,]*)*),([\s\S]*)$/i.exec(u); if (!m) return null;
  const b = /;base64/i.test(m[2]) ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
  return { type: m[1] || 'text/plain', bytes: [...b] };
});
const fire = (k) => { try { ctx.__runTimer(+k); } catch (e) { fail(e); } };
const fail = (e) => send({ __error: String((e && e.message) || e), lineno: +((/node-sandbox\.js:(\d+)/.exec(String(e && e.stack)) || [])[1] || 0) });
process.on('uncaughtException', fail);
process.on('unhandledRejection', (r) => { try { ctx.__fire('unhandledrejection', { reason: r }); } catch { /* the script's own */ } });

// what the host hands in, made of this context's own objects (a SQLite or BusyBox module compiled here)
const into = vm.runInContext(`(function into(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v.__wasmModule) return new WebAssembly.Module(new Uint8Array(v.__wasmModule));
  if (ArrayBuffer.isView(v)) return new Uint8Array(v);
  if (Array.isArray(v)) return v.map(into);
  const o = {}; for (const k of Object.keys(v)) o[k] = into(v[k]); return o;
})`, ctx);

let started = false;
process.on('message', (m) => {
  try {
    if (!started) { started = true; vm.runInContext(String(m.src || ''), ctx, { filename: 'node-sandbox.js' }); }
    if (!('data' in m)) return;
    const e = { data: into(m.data) };
    if (typeof ctx.onmessage === 'function') ctx.onmessage(e);
    ctx.__fire('message', e);
  } catch (e) { fail(e); }
});
