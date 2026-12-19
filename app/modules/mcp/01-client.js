/* =====================================================================
   MCP — modelled on pi's built-in MCP (pi ≥ 0.99, "Codemode and MCP")
   Config: /Pandora/mcp.json  { "mcpServers": { "<name>": { url, headers, type, timeout, enabled,
           exposure, toolExposure, description } } }
   Tools are named mcp__<server>__<tool>. Per-server `exposure` (and per-tool `toolExposure`, keys are
   exact names or * patterns; exact names win):
     codemode (default)  callable only from codemode scripts: await tools.mcp__s__t(args)
     deferred            hidden until tool_search loads it for the next model call
     direct              declared to the model like a built-in tool (and callable from codemode)
     hidden              registered but unreachable
   Resources: list_mcp_resources / list_mcp_resource_templates / read_mcp_resource.
   Transport: streamable HTTP only (a browser cannot spawn stdio servers; legacy SSE is rejected like pi).
   Servers connect in the background at startup and stay connected; edits to mcp.json apply live.
   ===================================================================== */
const MCP_PATH = '/Pandora/mcp.json';
const MCP_PROTOCOL = '2025-06-18';
const MCP_EXPOSURES = ['codemode', 'deferred', 'direct', 'hidden'];
const MCP = { servers: new Map(), loadedKey: '', cfgText: '', reloadT: 0 };
const mcpSafe = s => String(s).replace(/[^A-Za-z0-9_-]/g, '_');
const mcpToolName = (server, tool) => `mcp__${mcpSafe(server)}__${mcpSafe(tool)}`;

function ensureMcpFile() {
  if (vfs.exists(MCP_PATH) || ls.get('mcpSeeded', false)) return;
  vfs.write(MCP_PATH, JSON.stringify({ mcpServers: {} }, null, 2) + '\n', { mkdirs: true }); ls.set('mcpSeeded', true);
}
function readMcpConfig() {
  if (!vfs.isFile(MCP_PATH)) return { servers: {}, error: null };
  const raw = vfs.read(MCP_PATH);
  try {
    const j = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''));
    return { servers: j.mcpServers || j.servers || {}, autoEnableCodemode: j.autoEnableCodemode !== false, error: null };
  } catch (e) { return { servers: {}, error: 'mcp.json is not valid JSON: ' + e.message }; }
}
function writeMcpConfig(mutate) {
  let j = { mcpServers: {} };
  if (vfs.isFile(MCP_PATH)) { try { j = JSON.parse(vfs.read(MCP_PATH).replace(/^\s*\/\/.*$/gm, '')); } catch { throw new Error('fix the JSON in /Pandora/mcp.json first'); } }
  j.mcpServers ||= {}; mutate(j.mcpServers, j);
  vfs.write(MCP_PATH, JSON.stringify(j, null, 2) + '\n', { mkdirs: true });
}
// ${NAME} → MCP secret (Config → MCP), "!command" → output of a shell command (like pi)
async function mcpResolveValue(v) {
  v = String(v ?? '');
  if (/^!/.test(v)) { try { return String(await new Shell({}).capture(v.slice(1))).trim(); } catch (e) { throw new Error(`header command failed: ${e.message}`); } }
  return v.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k) => (S.mcpSecrets || {})[k] ?? '');
}
function mcpExposureFor(srv, toolName) {
  const te = srv.cfg.toolExposure || {};
  if (Object.prototype.hasOwnProperty.call(te, toolName)) return te[toolName];
  for (const [pat, ex] of Object.entries(te)) if (pat.includes('*') && new RegExp('^' + pat.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(toolName)) return ex;
  const e = srv.cfg.exposure === 'codemode-deferred' ? 'codemode' : srv.cfg.exposure;
  return MCP_EXPOSURES.includes(e) ? e : 'codemode';
}

/* ---------- streamable HTTP JSON-RPC client ---------- */
class McpHttpClient {
  constructor(name, cfg) { this.name = name; this.cfg = cfg; this.seq = 0; this.sessionId = null; this.protocol = MCP_PROTOCOL; this.ctrls = new Set(); }
  async headers(extra = {}) {
    const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...extra };
    for (const [k, v] of Object.entries(this.cfg.headers || {})) h[k] = await mcpResolveValue(v);
    if (this.sessionId) h['Mcp-Session-Id'] = this.sessionId;
    if (this.initialized) h['MCP-Protocol-Version'] = this.protocol;
    return h;
  }
  close() { for (const c of this.ctrls) c.abort(); this.ctrls.clear(); if (this.sessionId) { this.headers().then(h => fetch(this.cfg.url, { method: 'DELETE', headers: h }).catch(() => {})); } this.sessionId = null; this.initialized = false; }
  async post(body, { notify = false, timeoutMs, onProgress, retry = 2 } = {}) {
    const ms = timeoutMs || (Math.max(1, +this.cfg.timeout || 60) * 1000);
    for (let attempt = 0; ; attempt++) {
      const ctrl = new AbortController(); this.ctrls.add(ctrl);
      let timer = setTimeout(() => ctrl.abort(new Error('timeout')), ms);
      const bump = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new Error('timeout')), ms); };   // progress resets the timeout
      try {
        let r;
        try { r = await fetch(this.cfg.url, { method: 'POST', headers: await this.headers(), body: JSON.stringify(body), signal: ctrl.signal }); }
        catch (e) { if (attempt < retry && !ctrl.signal.reason) { await new Promise(res => setTimeout(res, 400 * (attempt + 1))); continue; } throw new Error(ctrl.signal.aborted ? `${this.name}: request timed out after ${ms / 1000}s` : `${this.name}: could not reach ${this.cfg.url} (${e.message}). If this is a browser tab, the server must allow CORS.`); }
        const sid = r.headers.get('mcp-session-id'); if (sid) this.sessionId = sid;
        if ([408, 429, 500, 502, 503, 504].includes(r.status) && attempt < retry) { await new Promise(res => setTimeout(res, 500 * (attempt + 1))); continue; }
        if (r.status === 404 && this.sessionId && body.method !== 'initialize') { const e = new Error('session expired'); e.code = 'SESSION'; throw e; }
        if (!r.ok && r.status !== 202) { let m = `HTTP ${r.status}`; try { const t = await r.text(); const j = JSON.parse(t); m = j.error?.message || j.message || m; } catch {} if (r.status === 401 || r.status === 403) m += ' (check the headers / token for this server)'; if (r.status === 405 && body.method === 'initialize') m += ' (this looks like a legacy SSE endpoint; use the streamable HTTP URL, usually ending in /mcp)'; throw new Error(`${this.name}: ${m}`); }
        if (notify || r.status === 202) return null;
        const ct = r.headers.get('content-type') || '';
        if (ct.includes('text/event-stream')) return await this.readSSE(r, body.id, bump, onProgress);
        const txt = await r.text(); if (!txt.trim()) return null;
        const j = JSON.parse(txt); const msg = Array.isArray(j) ? j.find(x => x.id === body.id) : j;
        if (msg?.error) throw new Error(`${this.name}: ${msg.error.message || JSON.stringify(msg.error)}`);
        return msg?.result;
      } finally { clearTimeout(timer); this.ctrls.delete(ctrl); }
    }
  }
  async readSSE(r, id, bump, onProgress) {
    const reader = r.body.getReader(); let buf = '', data = [];
    const handle = async (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      for (const x of Array.isArray(m) ? m : [m]) {
        if (x.id === id && (x.result !== undefined || x.error)) { if (x.error) throw new Error(`${this.name}: ${x.error.message || JSON.stringify(x.error)}`); return { done: true, result: x.result }; }
        if (x.method === 'notifications/progress') { bump(); onProgress?.(x.params); }
        else if (x.method === 'ping' && x.id != null) this.post({ jsonrpc: '2.0', id: x.id, result: {} }, { notify: true }).catch(() => {});
        else if (x.method && x.id != null) this.post({ jsonrpc: '2.0', id: x.id, error: { code: -32601, message: 'not supported by this client' } }, { notify: true }).catch(() => {});
      }
    };
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.search(/\r?\n/)) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1));
        if (line === '') { if (data.length) { const out = await handle(data.join('\n')); data = []; if (out?.done) { try { reader.cancel(); } catch {} return out.result; } } continue; }
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    if (data.length) { const out = await handle(data.join('\n')); if (out?.done) return out.result; }
    throw new Error(`${this.name}: the stream ended without a response`);
  }
  async request(method, params, opts) {
    const send = () => this.post({ jsonrpc: '2.0', id: ++this.seq, method, ...(params ? { params } : {}) }, opts);
    try { return await send(); }
    catch (e) { if (e.code === 'SESSION') { this.sessionId = null; this.initialized = false; await this.initialize(); return await send(); } throw e; }
  }
  async initialize() {
    const r = await this.post({ jsonrpc: '2.0', id: ++this.seq, method: 'initialize', params: { protocolVersion: MCP_PROTOCOL, capabilities: {}, clientInfo: { name: 'jade-vault', title: 'Jade Vault', version: '1.5' } } }, { timeoutMs: 20000, retry: 1 });
    if (!r) throw new Error(`${this.name}: no answer to initialize`);
    this.protocol = r.protocolVersion || MCP_PROTOCOL; this.serverInfo = r.serverInfo || {}; this.capabilities = r.capabilities || {}; this.instructions = r.instructions || '';
    this.initialized = true;
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { notify: true }).catch(() => {});
    return r;
  }
  async listAll(method, key) { const out = []; let cursor; for (let n = 0; n < 50; n++) { const r = await this.request(method, cursor ? { cursor } : {}); out.push(...(r?.[key] || [])); cursor = r?.nextCursor; if (!cursor) break; } return out; }
}

