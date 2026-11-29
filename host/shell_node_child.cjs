// `node` in her shell, on the host: her Atelier's own node sandbox (the NODE_PRELUDE in app/modules/main.js, made for
// a Web Worker), in a Node process of its own that the host starts with the permission system on (no files, no child
// processes, no workers, no addons). Her script sees her vault's files as her Atelier's node does: a copy of them,
// handed in as JSON; what it writes comes back as JSON, and the host writes it through her vault's own checks
// (host/shell.cjs). The prelude runs in a fresh vm context; the only things of this process's in it are a timer pair
// and a way to send its answer back, both taking and giving plain values.
'use strict';
const vm = require('node:vm');

process.once('message', (m) => {
  let done = false;
  const reply = (json) => { if (done) return; done = true; process.send(String(json), () => process.exit(0)); };
  try {
    const ctx = vm.createContext({}, { codeGeneration: { strings: true, wasm: false } });
    // the Worker's own names, made inside the context so nothing of this realm is reachable through them
    vm.runInContext(`globalThis.self = globalThis;
      const __listeners = {};
      self.addEventListener = (t, f) => { (__listeners[t] ||= []).push(f); };
      self.__fire = (t, e) => { for (const f of __listeners[t] || []) { try { f(e); } catch {} } };`, ctx);
    // timers and the reply: functions of this realm, wrapped so the script only ever hands them numbers and text
    const timers = new Map(); let seq = 0;
    const hostSet = (ms, cbId) => { const id = ++seq; timers.set(id, setTimeout(() => { timers.delete(id); fire(cbId); }, Math.max(0, Math.min(2 ** 31 - 1, +ms || 0)))); return id; };
    const hostClear = (id) => { const t = timers.get(+id); if (t) { clearTimeout(t); timers.delete(+id); } };
    const send = (s) => reply(String(s));
    const install = vm.runInContext(`(function (hostSet, hostClear, send) {
      const cbs = new Map(); let n = 0;
      self.setTimeout = (f, ms, ...a) => { const k = ++n; cbs.set(k, () => f(...a)); return hostSet(+ms || 0, k); };
      self.clearTimeout = (id) => hostClear(+id);
      self.__runTimer = (k) => { const f = cbs.get(k); cbs.delete(k); if (f) f(); };
      self.postMessage = (msg) => send(JSON.stringify(msg));
    })`, ctx);
    install((ms, k) => hostSet(ms, k), (id) => hostClear(id), (s) => send(s));
    const fire = (k) => { try { ctx.__runTimer(+k); } catch { /* the script's own error */ } };
    // a small TextEncoder/TextDecoder and performance.now, inside the context
    vm.runInContext(`self.TextEncoder = class { encode(s) { s = unescape(encodeURIComponent(String(s))); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; } };
      self.TextDecoder = class { decode(u) { if (!u) return ''; let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); try { return decodeURIComponent(escape(s)); } catch { return s; } } };
      const __t0 = Date.now(); self.performance = { now: () => Date.now() - __t0 };
      self.queueMicrotask = (f) => Promise.resolve().then(f);`, ctx);
    process.on('unhandledRejection', (r) => { try { ctx.__fire('unhandledrejection', { reason: r }); } catch { /* the script's own */ } });
    const { src, data } = JSON.parse(String(m));
    vm.runInContext(src, ctx, { filename: 'node-sandbox.js' });
    vm.runInContext(`self.onmessage({ data: JSON.parse(${JSON.stringify(JSON.stringify(data))}) })`, ctx);
  } catch (e) {
    reply(JSON.stringify({ out: [['e', `${e && e.message ? e.message : e}\n`]], writes: {}, code: 1 }));
  }
});
