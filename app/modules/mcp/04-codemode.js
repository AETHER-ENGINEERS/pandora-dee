/* ---------- codemode sandbox (Web Worker, no network) ---------- */
const CODEMODE_PRELUDE = `
const __out = []; const __images = []; let __seq = 0; const __pending = new Map(); let __catalog = []; let __ns = {}; let __store = {};
const __fmt = a => a.map(x => typeof x === 'string' ? x : (() => { try { return JSON.stringify(x, null, 1); } catch { return String(x); } })()).join(' ');
const console = { log: (...a) => __out.push(__fmt(a)), info: (...a) => __out.push(__fmt(a)), warn: (...a) => __out.push('[warn] ' + __fmt(a)), error: (...a) => __out.push('[error] ' + __fmt(a)), table: x => __out.push(__fmt([x])) };
const text = (...a) => { __out.push(__fmt(a)); };
const __call = (name, args) => new Promise((res, rej) => { const id = ++__seq; __pending.set(id, { res, rej }); postMessage({ t: 'call', id, name, args: args ?? {} }); });
const tools = new Proxy({}, { get: (_, name) => typeof name === 'string' && name !== 'then' ? (args) => __call(name, args) : undefined, has: (_, n) => __catalog.some(t => t.name === n) });
let ALL_TOOLS = [];
const __tok = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);
function searchTools(query, limit = 10) { const q = __tok(query); return __catalog.map(t => { const d = __tok(t.name + ' ' + t.description); let s = 0; for (const w of q) s += d.filter(x => x === w || x.startsWith(w)).length; return { t, s }; }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map(x => ({ name: x.t.name, description: x.t.description })); }
function describeTool(name) { const t = __catalog.find(x => x.name === name); if (!t) throw new Error('no tool ' + name + '. Try searchTools().'); return { name: t.name, description: t.description, inputSchema: t.inputSchema }; }
function describeNamespace(ns) { const k = String(ns).replace(/__$/, ''); const n = __ns[k]; if (!n) throw new Error('no namespace ' + ns + '. Known: ' + Object.keys(__ns).join(', ')); return n; }
function image(block) { if (!block || !block.data) throw new Error('image() needs an image content block {type:"image", data, mimeType}'); __images.push({ data: block.data, mimeType: block.mimeType || 'image/png' }); return '[image attached]'; }
function store(key, value) { __store[key] = JSON.parse(JSON.stringify(value)); postMessage({ t: 'store', key, value: __store[key] }); return value; }
function load(key) { return __store[key]; }
self.fetch = undefined; self.XMLHttpRequest = undefined; self.WebSocket = undefined; self.EventSource = undefined; self.importScripts = undefined;
self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.t === 'ret') { const p = __pending.get(m.id); if (!p) return; __pending.delete(m.id); m.ok ? p.res(m.value) : p.rej(new Error(m.error)); return; }
  if (m.t !== 'init') return;
  __catalog = m.catalog; ALL_TOOLS = __catalog.map(t => t.name); __ns = m.ns; __store = m.store || {};
  let ret, err = null;
  try { ret = await __main(); } catch (e) { err = (e && e.stack) || String(e); }
  postMessage({ t: 'done', out: __out, images: __images, ret: ret === undefined ? undefined : (() => { try { return JSON.parse(JSON.stringify(ret)); } catch { return String(ret); } })(), err });
};
`;
async function runCodemode(code, ui) {
  if (!code.trim()) throw new Error('codemode needs JavaScript in "code"');
  let timeout = 60; const om = /^\s*\/\/\s*@options\s+(\{.*\})\s*$/m.exec(code.split('\n')[0] || ''); if (om) { try { timeout = Math.min(600, Math.max(1, +JSON.parse(om[1]).timeout || 60)); } catch {} }
  const all = mcpAllTools().filter(t => t.exposure === 'codemode' || t.exposure === 'direct');
  const builtins = activeTools().map(t => t.function).filter(f => !mcpHandles(f.name) && !/^mcp__/.test(f.name));
  const catalog = [...all.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, mcp: true })), ...builtins.map(f => ({ name: f.name, description: f.description, inputSchema: f.parameters }))];
  const ns = {}; for (const s of mcpConnected()) ns['mcp__' + mcpSafe(s.name)] = { name: s.name, description: s.cfg.description || s.client?.serverInfo?.title || '', instructions: s.client?.instructions || '', tools: all.filter(t => t.server === s.name).map(t => t.name) };
  const src = CODEMODE_PRELUDE + `\nasync function __main() {\n${code}\n}\n`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  let calls = 0;
  const r = await new Promise(resolve => {
    let w; try { w = new Worker(url); } catch (e) { resolve({ err: 'could not start the sandbox: ' + e.message, out: [], images: [] }); return; }
    const kill = setTimeout(() => { w.terminate(); resolve({ err: `codemode: script stopped after ${timeout}s (raise it with // @options {"timeout": N})`, out: [], images: [] }); }, timeout * 1000);
    const stop = () => { if (abortReq) { clearTimeout(kill); w.terminate(); resolve({ err: 'aborted', out: [], images: [] }); } }; const abortPoll = setInterval(stop, 300);
    w.onerror = e => { e.preventDefault?.(); clearTimeout(kill); clearInterval(abortPoll); w.terminate(); resolve({ err: `${e.message || 'SyntaxError'}${e.lineno ? ` (line ${Math.max(1, e.lineno - CODEMODE_PRELUDE.split('\n').length - 1)})` : ''}`, out: [], images: [] }); };
    w.onmessage = async e => {
      const m = e.data;
      if (m.t === 'done') { clearTimeout(kill); clearInterval(abortPoll); w.terminate(); resolve(m); return; }
      if (m.t === 'store') { (cur.codemodeStore ||= {})[m.key] = m.value; saveSession(); return; }
      if (m.t === 'call') {
        calls++; ui?.meta?.(`${calls} call${calls > 1 ? 's' : ''} · ${m.name}`);
        try {
          let value;
          if (/^mcp__/.test(m.name)) {
            if (!catalog.some(t => t.name === m.name)) {
              const pre = String(m.name).split('__').slice(0, 2).join('__') + '__'; const near = catalog.map(t => t.name).filter(n => n.startsWith(pre)).slice(0, 8);
              const hiddenOrDeferred = mcpAllTools().some(t => t.name === m.name);
              throw new Error(hiddenOrDeferred ? `${m.name} is a deferred tool: load it with tool_search instead of codemode` : `no tool named ${m.name}${near.length ? '. Tools on that server: ' + near.join(', ') : '. Use searchTools("…")'}`);
            }
            value = await mcpCallRaw(m.name, m.args);
          }
          else if (builtins.some(f => f.name === m.name)) value = await runTool(m.name, m.args, null);
          else { const near = catalog.map(t => t.name).filter(n => n.includes(String(m.name).split('__').pop())).slice(0, 5); throw new Error(`no tool named ${m.name}${near.length ? '. Did you mean ' + near.join(', ') + '?' : '. Use searchTools("…").'}`); }
          w.postMessage({ t: 'ret', id: m.id, ok: true, value });
        } catch (err) { w.postMessage({ t: 'ret', id: m.id, ok: false, error: String(err.message || err) }); }
      }
    };
    w.postMessage({ t: 'init', catalog, ns, store: cur?.codemodeStore || {} });
  });
  URL.revokeObjectURL(url);
  const notes = [];
  for (const [i, im] of (r.images || []).entries()) notes.push(`[image ${i + 1} saved to ${await mcpSaveBlob(im.data, im.mimeType, 'codemode')}]`);
  let out = [...(r.out || [])].join('\n');
  if (r.ret !== undefined) out += (out ? '\n' : '') + (typeof r.ret === 'string' ? r.ret : JSON.stringify(r.ret, null, 1));
  if (notes.length) out += '\n' + notes.join('\n');
  if (r.err) throw new Error((out ? out + '\n' : '') + 'Error: ' + String(r.err).replace(/^(Error:\s*)+/, '').replace(/\n\s+at [\s\S]*$/, ''));
  out = out || '(the script returned nothing: return a value or console.log what you need)';
  if (out.length > 20000) { const p = `/tmp/codemode-${Date.now().toString(36)}.txt`; vfs.write(p, out, { mkdirs: true }); out = out.slice(0, 12000) + `\n\n…[${out.length - 18000} characters cut; full output in ${p}]…\n\n` + out.slice(-6000); }
  ui?.meta?.(`${calls} tool call${calls === 1 ? '' : 's'}`);
  return out;
}

