/* ---------- server manager ---------- */
function mcpServerValidate(name, cfg) {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return 'server names may only use letters, digits, _ and -';
  // a "command" next to a "url" is fine (a desktop client's entry with its HTTP bridge added): the url is used
  if (cfg.command && !cfg.url) return 'stdio servers ("command") cannot run in a browser. Expose it over streamable HTTP (for example: npx -y supergateway --stdio "<command>" --outputTransport streamableHttp) and use its url';
  const t = cfg.type; if (t && !['http', 'streamable-http'].includes(t)) return t === 'sse' ? 'legacy SSE servers are not supported (pi rejects them too); use the streamable HTTP endpoint' : `unknown type "${t}"`;
  if (!/^https?:\/\//.test(cfg.url || '')) return 'needs a "url" starting with http:// or https://';
  if (cfg.exposure && !MCP_EXPOSURES.includes(cfg.exposure) && cfg.exposure !== 'codemode-deferred') return `exposure must be one of ${MCP_EXPOSURES.join(', ')}`;
  return '';
}
async function mcpConnect(srv) {
  // Reconnect (the button, /mcp reconnect <name>) checks the entry first: one that can't work says why, instead of
  // trying to reach "undefined" and blaming the network or CORS
  const bad = mcpServerValidate(srv.name, srv.cfg || {});
  if (bad) { srv.client?.close(); srv.client = null; srv.state = 'invalid'; srv.error = bad; renderMcpPanel(); return; }
  srv.client?.close(); srv.state = 'connecting'; srv.error = ''; renderMcpPanel();
  const c = srv.client = new McpHttpClient(srv.name, srv.cfg);
  try {
    await c.initialize();
    srv.tools = await c.listAll('tools/list', 'tools').catch(e => { if (c.capabilities.tools) throw e; return []; });
    srv.hasResources = !!c.capabilities.resources;
    srv.state = 'connected'; srv.connectedAt = Date.now();
  } catch (e) { srv.state = 'error'; srv.error = String(e.message || e); }
  renderMcpPanel();
}
async function mcpReload({ force = false } = {}) {
  const { servers, error } = readMcpConfig(); MCP.configError = error;
  const seen = new Set();
  for (const [name, cfg0] of Object.entries(servers)) {
    const cfg = { ...cfg0 }; seen.add(name);
    // other clients' names for the address (Windsurf's serverUrl, Gemini CLI's httpUrl) work too
    if (!cfg.url && typeof (cfg.serverUrl || cfg.httpUrl) === 'string') cfg.url = cfg.serverUrl || cfg.httpUrl;
    const key = JSON.stringify(cfg); let srv = MCP.servers.get(name);
    if (srv && srv.key === key && !force) continue;
    const onlyExposure = srv && JSON.stringify({ ...srv.cfg, exposure: 0, toolExposure: 0, description: 0 }) === JSON.stringify({ ...cfg, exposure: 0, toolExposure: 0, description: 0 });
    if (!srv) { srv = { name, tools: [], state: 'idle' }; MCP.servers.set(name, srv); }
    srv.cfg = cfg; srv.key = key;
    const bad = mcpServerValidate(name, cfg);
    if (bad) { srv.client?.close(); srv.state = 'invalid'; srv.error = bad; continue; }
    if (cfg.enabled === false) { srv.client?.close(); srv.state = 'disabled'; srv.error = ''; continue; }
    if (onlyExposure && srv.state === 'connected' && !force) continue;          // exposure changes apply without reconnecting
    mcpConnect(srv);                                                             // background, like pi
  }
  for (const [name, srv] of MCP.servers) if (!seen.has(name)) { srv.client?.close(); MCP.servers.delete(name); }
  renderMcpPanel();
}
vfs.listeners.add(() => {
  const t = vfs.isFile(MCP_PATH) ? vfs.read(MCP_PATH) : '';
  if (t !== MCP.cfgText) { MCP.cfgText = t; clearTimeout(MCP.reloadT); MCP.reloadT = setTimeout(() => mcpReload(), 400); }
});
function mcpAllTools() {   // [{name, server, tool, description, inputSchema, exposure, annotations}]
  const out = [];
  for (const srv of MCP.servers.values()) if (srv.state === 'connected') for (const t of srv.tools) {
    const ex = mcpExposureFor(srv, t.name); if (ex === 'hidden') continue;
    out.push({ name: mcpToolName(srv.name, t.name), server: srv.name, tool: t.name, description: t.description || t.title || '', inputSchema: t.inputSchema || { type: 'object', properties: {} }, exposure: ex, annotations: t.annotations });
  }
  // direct tools are sent with every request: past ~24k characters of schemas, the rest load on demand via tool_search
  let room = 24000; for (const t of out) if (t.exposure === 'direct') { const c = JSON.stringify(t.inputSchema).length + Math.min(1024, t.description.length) + 80; if (c > room) { t.exposure = 'deferred'; t.overflow = true; } else room -= c; }
  return out;
}
const mcpFind = name => mcpAllTools().find(t => t.name === name);
const mcpHasResources = () => [...MCP.servers.values()].some(s => s.state === 'connected' && s.hasResources);
const mcpConnected = () => [...MCP.servers.values()].filter(s => s.state === 'connected');

/* ---------- tool_search (BM25 over deferred tools) ---------- */
const mcpTok = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);
function bm25(docs, query, k1 = 1.2, b = 0.75) {
  const q = mcpTok(query); if (!q.length) return docs.map(d => ({ d, s: 0 }));
  const toks = docs.map(d => mcpTok(d.text)); const avg = toks.reduce((a, t) => a + t.length, 0) / (toks.length || 1);
  const df = {}; for (const t of toks) for (const w of new Set(t)) df[w] = (df[w] || 0) + 1;
  return docs.map((d, i) => { let s = 0; const tf = {}; for (const w of toks[i]) tf[w] = (tf[w] || 0) + 1;
    for (const w of q) { const f = tf[w] || 0; if (!f) continue; const idf = Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5)); s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * toks[i].length / avg)); }
    if (d.name.toLowerCase().includes(String(query).toLowerCase().replace(/\s+/g, '_'))) s += 2;
    return { d, s }; }).filter(x => x.s > 0).sort((a, b2) => b2.s - a.s);
}
const schemaHint = s => { const p = s?.properties || {}; const req = new Set(s?.required || []); return Object.entries(p).map(([k, v]) => `${k}${req.has(k) ? '' : '?'}: ${v.type || (v.enum ? 'enum' : 'any')}`).join(', '); };
function toolSearch(args) {
  const pool = mcpAllTools().filter(t => t.exposure === 'deferred');
  if (!pool.length) return 'No deferred MCP tools are available.';
  const limit = Math.min(Math.max(1, +args.limit || 5), 20);
  const ranked = bm25(pool.map(t => ({ ...t, text: `${t.name} ${t.tool} ${t.server} ${t.description} ${MCP.servers.get(t.server)?.cfg.description || ''}` })), args.query || '');
  const hits = ranked.filter(x => x.s >= ranked[0]?.s * 0.5).slice(0, limit).map(x => x.d);   // only strong matches, so the prompt stays lean
  if (!hits.length) return `No deferred tools match "${args.query}". Servers: ${[...new Set(pool.map(t => t.server))].join(', ')}.`;
  cur.mcpLoaded = [...new Set([...(cur.mcpLoaded || []), ...hits.map(h => h.name)])]; saveSession();
  return `Loaded ${hits.length} tool${hits.length > 1 ? 's' : ''}; you can call ${hits.length > 1 ? 'them' : 'it'} directly from your next step:\n` + hits.map(h => `- ${h.name}(${schemaHint(h.inputSchema)}): ${h.description.slice(0, 200)}`).join('\n');
}

