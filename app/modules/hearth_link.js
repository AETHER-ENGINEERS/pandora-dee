/* =====================================================================
   HEARTH — her Atelier linked to HEARTH, her home on disk (AETHER-ENGINEERS/Fae-s-HEARTH-…, 0.7+)
   Config → App → HEARTH: its address (her SEASIDE's, or HEARTH's own) and this device's key, made on the host with
   `hearth device add <name> --home <id>`. The key lives in S.hearthKey, kept like her other keys (in a backup only
   with "Include API keys"), and goes only to S.hearthUrl.
   Sync, both ways: HEARTH holds her vault on disk and is where it lives. On linking, her vault here is brought in
   step with HEARTH's manifest (the newer copy wins; a file made only here goes up; one that HEARTH no longer has,
   and that was there at the last sync, was deleted there, so it goes here too). Then every change follows: HEARTH's
   by its event stream, hers here as she makes them. A delete goes to HEARTH's trash, never gone.
   The key: over HTTPS (or on this computer) it is sent as a Bearer. Over plain HTTP on the network every request is
   signed instead (HEARTH-HMAC), with SHA-256 written here in plain JS, since a plain-HTTP page has no crypto.subtle.
   The `hearth` tool: status, sync, tools, call (her tools on HEARTH, the shell among them when it's in her hands).
   ===================================================================== */
const hearthSha256 = (() => {
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  return (bytes) => {
    const n = bytes.length, total = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(total);
    m.set(bytes); m[n] = 0x80; const dv = new DataView(m.buffer); dv.setUint32(total - 4, n * 8 >>> 0); dv.setUint32(total - 8, Math.floor(n / 0x20000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32); const ov = new DataView(out.buffer); H.forEach((x, i) => ov.setUint32(i * 4, x)); return out;
  };
})();
function hearthHmac(secret, text) {
  let key = enc.encode(secret); if (key.length > 64) key = hearthSha256(key);
  const pad = x => { const p = new Uint8Array(64); p.set(key); return p.map(b => b ^ x); };
  const inner = hearthSha256(new Uint8Array([...pad(0x36), ...enc.encode(text)]));
  return hearthSha256(new Uint8Array([...pad(0x5c), ...inner]));
}
const hearthHex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const hearthB64url = b => b64enc(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function hearthCfg() { return { on: !!S.hearthEnabled, url: String(S.hearthUrl || '').trim().replace(/\/+$/, ''), key: String(S.hearthKey || '').trim() }; }
function hearthOn() { const c = hearthCfg(); return c.on && !!c.url && /^[\w-]+\.[\w-]+$/.test(c.key); }
const hearthPrivate = url => /^https:/i.test(url) || /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:|\/|$)/i.test(url);
/** The Authorization header for one request: a Bearer privately, a signature over plain HTTP on the network. */
function hearthAuth(method, path, bytes) {
  const c = hearthCfg(); if (hearthPrivate(c.url)) return 'Bearer ' + c.key;
  const [id, secret] = c.key.split('.'); const ts = Math.floor(Date.now() / 1000);
  const nonce = hearthB64url(crypto.getRandomValues(new Uint8Array(12)));
  const sig = hearthB64url(hearthHmac(secret, [method.toUpperCase(), path, ts, nonce, hearthHex(hearthSha256(bytes))].join('\n')));
  return `HEARTH-HMAC id=${id},ts=${ts},nonce=${nonce},sig=${sig}`;
}
async function hearthCall(method, path, body = null, ms = 30000) {
  const c = hearthCfg(); if (!hearthOn()) throw new Error('HEARTH is not set up: add its address and this device\'s key in Config → App → HEARTH');
  const text = body == null ? '' : JSON.stringify(body);
  const r = await fetch(c.url + path, { method, headers: { ...(body == null ? {} : { 'Content-Type': 'application/json' }), Authorization: hearthAuth(method, path, enc.encode(text)) }, body: body == null ? undefined : text, signal: AbortSignal.timeout(ms) });
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(`HEARTH: ${j?.error || 'HTTP ' + r.status}`), { status: r.status });
  return j;
}

/* ---- sync ---- */
const hearthState = { connected: false, following: false, error: '', seq: 0, got: 0, sent: 0, lastSync: 0, applying: false, ops: [], timer: null };
const hearthSame = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function hearthApply(fn) { hearthState.applying = true; try { return fn(); } finally { hearthState.applying = false; } }
function hearthQueue(op) {
  if (op.op === 'write') hearthState.ops = hearthState.ops.filter(o => !(o.op === 'write' && o.path === op.path));
  hearthState.ops.push(op); clearTimeout(hearthState.timer); hearthState.timer = setTimeout(() => hearthFlush().catch(() => {}), 800);
}
const hearthPending = p => hearthState.ops.some(o => o.path === p || o.to === p);
async function hearthFlush() {
  while (hearthState.ops.length && hearthOn()) {
    const o = hearthState.ops[0];
    try {
      if (o.op === 'write') { if (vfs.isFile(o.path)) await hearthCall('POST', '/hearth/vault/write', { path: o.path, base64: b64enc(vfs.readBytes(o.path)) }); }
      else if (o.op === 'delete') await hearthCall('POST', '/hearth/vault/delete', { path: o.path }).catch(e => { if (e.status !== 404) throw e; });
      else if (o.op === 'move') await hearthCall('POST', '/hearth/vault/move', { from: o.path, to: o.to }).catch(e => { if (e.status !== 404) throw e; });
      else if (o.op === 'mkdir') await hearthCall('POST', '/hearth/vault/mkdir', { path: o.path });
      hearthState.ops.shift(); hearthState.sent++;
    } catch (e) { hearthState.error = String(e.message || e); clearTimeout(hearthState.timer); hearthState.timer = setTimeout(() => hearthFlush().catch(() => {}), 15000); return; }
  }
}
// her changes here go up as she makes them (changes that came from HEARTH don't go back)
function hearthHook() {
  if (vfs.__hearth) return; vfs.__hearth = true;
  const wrap = (name, before) => { const orig = vfs[name].bind(vfs); vfs[name] = (...a) => { const op = hearthOn() && !hearthState.applying ? before(...a) : null; const r = orig(...a); if (op) hearthQueue(op); return r; }; };
  wrap('write', p => ({ op: 'write', path: p }));
  wrap('rm', p => ({ op: 'delete', path: p }));
  wrap('mkdir', p => ({ op: 'mkdir', path: p }));
  wrap('mkdirp', p => (vfs.exists(p) ? null : { op: 'mkdir', path: p }));
  wrap('move', (a, b) => ({ op: 'move', path: a, to: vfs.isDir(b) ? (b === '/' ? '' : b) + '/' + vfs.base(a) : b }));
}
async function hearthFetch(p) {
  const r = await hearthCall('POST', '/hearth/vault/read', { path: p, as: 'base64' }); const bytes = b64dec(r.base64);
  if (vfs.isFile(p) && hearthSame(vfs.readBytes(p), bytes)) return false;
  hearthApply(() => vfs.write(p, bytes, { mkdirs: true })); hearthState.got++; return true;
}
/** Bring her vault here in step with HEARTH's. Answers { got, sent, gone }. */
async function hearthPull() {
  const m = await hearthCall('GET', '/hearth/vault/manifest', null, 120000);
  const known = new Set(ls.get('hearthKnown') || []), remote = new Set(m.files.map(f => f.path)); let got = 0, sent = 0, gone = 0;
  hearthApply(() => { for (const d of m.dirs) if (!vfs.exists(d)) vfs.mkdirp(d); });
  for (const f of m.files) {
    const n = vfs.nodes.get(f.path); if (n?.dir || hearthPending(f.path)) continue;
    const size = n ? (n.size ?? n.data?.length) : -1;
    if (n && size === f.size && Math.abs((n.mtime || 0) - f.mtime) < 2000) continue;
    if (n && (n.mtime || 0) > f.mtime + 2000) { hearthQueue({ op: 'write', path: f.path }); sent++; continue; }
    if (await hearthFetch(f.path)) got++;
  }
  for (const [p, n] of [...vfs.nodes]) {
    if (p === '/' || n.dir || remote.has(p) || hearthPending(p)) continue;
    if (known.has(p)) { hearthApply(() => vfs.rm(p)); gone++; } else { hearthQueue({ op: 'write', path: p }); sent++; }
  }
  ls.set('hearthKnown', [...remote]); hearthState.seq = m.seq; hearthState.lastSync = Date.now();
  return { got, sent, gone };
}
async function hearthEvent(block) {
  const data = /^data: (.*)$/m.exec(block)?.[1]; if (!data) return;
  const e = JSON.parse(data); if (e.seq) hearthState.seq = Math.max(hearthState.seq, e.seq);
  if (e.type === 'resync') return hearthPull();
  if (e.type !== 'vault' || hearthPending(e.path)) return;   // not one she is sending up right now
  if (e.kind === 'write') await hearthFetch(e.path);
  else if (e.kind === 'delete') hearthApply(() => { if (vfs.exists(e.path)) vfs.rm(e.path, true); });
  else if (e.kind === 'dir') hearthApply(() => { if (!vfs.exists(e.path)) vfs.mkdirp(e.path); });
}
// HEARTH's changes, as they happen (its event stream, read with fetch: EventSource can't send a key)
async function hearthFollow() {
  if (hearthState.following) return; hearthState.following = true;
  try {
    while (hearthOn()) {
      try {
        const c = hearthCfg(), path = `/hearth/events?since=${hearthState.seq}`;
        const r = await fetch(c.url + path, { headers: { Authorization: hearthAuth('GET', path, new Uint8Array()) } });
        if (!r.ok) throw new Error(`HEARTH's event stream: HTTP ${r.status}`);
        hearthState.connected = true; hearthState.error = '';
        const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
        for (;;) { const { value, done } = await rd.read(); if (done) break; buf += value; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); await hearthEvent(b).catch(err => { hearthState.error = String(err.message || err); }); } }
      } catch (e) { hearthState.error = String(e.message || e); }
      hearthState.connected = false; if (hearthOn()) await new Promise(r => setTimeout(r, 5000));
    }
  } finally { hearthState.following = false; }
}
async function hearthStart() { if (!hearthOn()) return null; hearthHook(); const r = await hearthPull(); hearthFollow(); return r; }

async function hearthTool(a = {}) {
  const act = String(a.action || 'status');
  if (act === 'status') { const h = await hearthCall('GET', '/hearth/hello').catch(e => ({ error: e.message })); return JSON.stringify({ linked: hearthOn(), following: hearthState.connected, home: h.home, version: h.version, via: h.via, waiting: hearthState.ops.length, error: h.error || hearthState.error || undefined }); }
  if (act === 'sync') return JSON.stringify(await hearthStart());
  if (act === 'tools') return JSON.stringify((await hearthCall('GET', '/hearth/tool/list')).tools.map(t => ({ name: t.name, description: t.description, hands: t.hands })));
  if (act === 'call') { if (!a.name) throw new Error('call needs name'); return JSON.stringify(await hearthCall('POST', '/hearth/tool/call', { tool: String(a.name), args: a.args && typeof a.args === 'object' ? a.args : {} }, 620000)); }
  throw new Error(`unknown hearth action "${act}"`);
}
WORLD_TOOL_DEFS.push({
  name: 'hearth',
  description: 'HEARTH, your home on disk: your vault here stays in step with it both ways. status: whether it is linked and following. sync: bring everything in step now. tools: the tools HEARTH has for you (the shell, MCP servers, modules). call: run one (name, args).',
  parameters: { type: 'object', properties: { action: { type: 'string', enum: ['status', 'sync', 'tools', 'call'] }, name: { type: 'string' }, args: { type: 'object' } }, required: ['action'] },
});

/* ---------- Config → App → HEARTH ---------- */
function hearthStatusText() {
  if (!hearthCfg().on) return 'Off.';
  if (!hearthOn()) return 'Add the address and this device\'s key (id.secret), then Link.';
  if (hearthState.error && !hearthState.connected) return hearthState.error;
  return `${hearthState.connected ? 'Linked, following' : 'Linked'} · ${hearthState.got} in, ${hearthState.sent} out${hearthState.ops.length ? ` · ${hearthState.ops.length} waiting` : ''}${hearthPrivate(hearthCfg().url) ? '' : ' · signed (plain HTTP)'}.`;
}
function hearthFillSettings() {
  const g = id => document.getElementById(id); if (!g('sHearthOn')) return;
  g('sHearthOn').checked = !!S.hearthEnabled; g('sHearthUrl').value = S.hearthUrl || ''; g('sHearthKey').value = S.hearthKey || '';
  const el = g('hearthStatus'); if (el) el.textContent = hearthStatusText();
}
function hearthReadSettings() {
  const g = id => document.getElementById(id); if (!g('sHearthOn')) return {};
  return { hearthEnabled: g('sHearthOn').checked, hearthUrl: g('sHearthUrl').value.trim().replace(/\/+$/, ''), hearthKey: g('sHearthKey').value.trim() };
}
document.addEventListener('click', async e => {
  if (e.target?.id !== 'btnHearthLink') return;
  Object.assign(S, hearthReadSettings()); const el = document.getElementById('hearthStatus'); if (el) el.textContent = 'Linking…';
  try { const r = await hearthStart(); if (el) el.textContent = r ? `Linked: ${r.got} in, ${r.sent} going out, ${r.gone} removed here.` : hearthStatusText(); }
  catch (err) { if (el) el.textContent = String(err.message || err); }
});
setInterval(() => { const el = document.getElementById('hearthStatus'); if (el) el.textContent = hearthStatusText(); }, 5000);
setTimeout(() => { if (hearthOn()) hearthStart().catch(e => { hearthState.error = String(e.message || e); }); }, 3000);   // linked at start

Object.assign(window, { hearthCfg, hearthOn, hearthCall, hearthAuth, hearthPull, hearthFollow, hearthStart, hearthTool, hearthFlush, hearthHook, hearthSha256, hearthHmac, hearthFillSettings, hearthReadSettings, hearthState: () => hearthState });
