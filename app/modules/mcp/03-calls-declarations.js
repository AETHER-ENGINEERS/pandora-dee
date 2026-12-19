/* ---------- calling MCP tools ---------- */
async function mcpCallRaw(name, args, onProgress) {
  const t = mcpFind(name); if (!t) throw new Error(`Unknown MCP tool ${name}. Connected servers: ${mcpConnected().map(s => s.name).join(', ') || 'none'}.`);
  const srv = MCP.servers.get(t.server);
  return await srv.client.request('tools/call', { name: t.tool, arguments: args || {}, _meta: { progressToken: 'jv' + Date.now() } }, { onProgress });
}
async function mcpSaveBlob(b64, mime, hint) {
  const ext = (mime || '').split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'bin';
  const base = `/attachments/mcp/${todayStr()}-${mcpSafe(hint).slice(0, 40)}`; let p = `${base}.${ext}`, i = 2; while (vfs.exists(p)) p = `${base}-${i++}.${ext}`;
  vfs.write(p, b64dec(b64 || ''), { mkdirs: true }); return p;
}
async function mcpResultText(res, hint) {   // CallToolResult → text for the model
  const parts = [];
  for (const c of res?.content || []) {
    if (c.type === 'text') parts.push(c.text);
    else if (c.type === 'image' || c.type === 'audio') parts.push(`[${c.type} saved to ${await mcpSaveBlob(c.data, c.mimeType, hint)}]`);
    else if (c.type === 'resource') parts.push(c.resource?.text != null ? `[resource ${c.resource.uri}]\n${c.resource.text}` : `[resource ${c.resource?.uri}${c.resource?.blob ? ' saved to ' + await mcpSaveBlob(c.resource.blob, c.resource.mimeType, hint) : ''}]`);
    else if (c.type === 'resource_link') parts.push(`[resource link ${c.uri}${c.name ? ' (' + c.name + ')' : ''}]`);
  }
  if (!parts.length && res?.structuredContent !== undefined) parts.push(JSON.stringify(res.structuredContent, null, 1));
  return parts.join('\n') || '(no content)';
}
async function mcpRunTool(name, args, ui) {
  if (name === 'codemode') return await runCodemode(String(args.code ?? args.script ?? ''), ui);
  if (name === 'tool_search') return toolSearch(args);
  if (name === 'list_mcp_resources' || name === 'list_mcp_resource_templates') {
    const tmpl = name.endsWith('templates'); const servers = mcpConnected().filter(s => s.hasResources && (!args.server || s.name === args.server));
    if (!servers.length) throw new Error(args.server ? `${args.server} is not connected or has no resources` : 'no connected server offers resources');
    const out = {};
    for (const s of servers) { const r = await s.client.request(tmpl ? 'resources/templates/list' : 'resources/list', args.cursor ? { cursor: args.cursor } : {}); out[s.name] = { [tmpl ? 'resourceTemplates' : 'resources']: (tmpl ? r?.resourceTemplates : r?.resources) || [], ...(r?.nextCursor ? { nextCursor: r.nextCursor } : {}) }; }
    return JSON.stringify(out, null, 1);
  }
  if (name === 'read_mcp_resource') {
    const s = MCP.servers.get(args.server); if (!s || s.state !== 'connected') throw new Error(`server ${args.server} is not connected`);
    const r = await s.client.request('resources/read', { uri: args.uri }); const parts = [];
    for (const c of r?.contents || []) parts.push(c.text != null ? c.text : `[${c.mimeType || 'binary'} saved to ${await mcpSaveBlob(c.blob, c.mimeType, 'resource')}]`);
    return parts.join('\n\n') || '(empty resource)';
  }
  if (args && 'full' in args) { args = { ...args }; delete args.full; }   // the Atelier's own: the server never sees it
  const res = await mcpCallRaw(name, args, p => ui?.meta?.(`progress ${p.progress ?? ''}${p.total ? '/' + p.total : ''} ${p.message || ''}`));
  const text = await mcpResultText(res, name.split('__').pop());
  if (res?.isError) throw new Error(text);
  return truncateHead(text);
}

/* ---------- tool declarations for the agent loop ---------- */
function mcpToolDefs() {
  const all = mcpAllTools(); const defs = []; const { autoEnableCodemode } = readMcpConfig();
  const cm = all.filter(t => t.exposure === 'codemode' || t.exposure === 'direct');
  if (all.some(t => t.exposure === 'codemode') && autoEnableCodemode !== false) {
    const ns = mcpConnected().filter(s => all.some(t => t.server === s.name && (t.exposure === 'codemode' || t.exposure === 'direct')))
      .map(s => `- mcp__${mcpSafe(s.name)} (${all.filter(t => t.server === s.name && (t.exposure === 'codemode' || t.exposure === 'direct')).length} tools)${s.cfg.description || s.client?.serverInfo?.title ? ': ' + (s.cfg.description || s.client.serverInfo.title) : ''}`).join('\n');
    defs.push({ name: 'codemode', description: `Run JavaScript in a sandbox that can call tools, to use MCP servers. Call a tool with \`await tools.<name>(args)\`: MCP tools are named mcp__<server>__<tool> and resolve to {content, structuredContent, isError}; your built-in tools work too and resolve to their text (e.g. await tools.read({path: "Inbox.md"})). Run independent calls together with Promise.all. Find tools with searchTools("words"), describeTool(name) (gives the inputSchema), describeNamespace("mcp__<server>") and ALL_TOOLS. Only console.log output, text(...), the return value and image(block) reach you, so filter and summarise inside the script. store(key, value) / load(key) keep JSON between scripts in this chat. Optional first line: // @options {"timeout": 120}\nMCP servers:\n${ns}`,
      parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript (the body of an async function; use await and return)' } }, required: ['code'] } });
  }
  if (all.some(t => t.exposure === 'deferred')) defs.push({ name: 'tool_search', description: `Find MCP tools that are not loaded yet and load them so you can call them directly on your next step. Servers with loadable tools: ${[...new Set(all.filter(t => t.exposure === 'deferred').map(t => t.server))].join(', ')}.`, parameters: { type: 'object', properties: { query: { type: 'string', description: 'What you want to do, in a few words' }, limit: { type: 'number', description: 'Max tools to load (default 5)' } }, required: ['query'] } });
  if (mcpHasResources()) {
    const srvs = mcpConnected().filter(s => s.hasResources).map(s => s.name);
    defs.push({ name: 'list_mcp_resources', description: `List resources (files, records, documents) offered by MCP servers: ${srvs.join(', ')}. Returns JSON.`, parameters: { type: 'object', properties: { server: { type: 'string' }, cursor: { type: 'string' } } } },
      { name: 'list_mcp_resource_templates', description: 'List MCP resource URI templates.', parameters: { type: 'object', properties: { server: { type: 'string' }, cursor: { type: 'string' } } } },
      { name: 'read_mcp_resource', description: 'Read one MCP resource by server and uri.', parameters: { type: 'object', properties: { server: { type: 'string' }, uri: { type: 'string' } }, required: ['server', 'uri'] } });
  }
  const loaded = new Set(cur?.mcpLoaded || []);
  for (const t of all) if (t.exposure === 'direct' || (t.exposure === 'deferred' && loaded.has(t.name)))
    defs.push({ name: t.name, description: (t.description || t.tool).slice(0, 1024), parameters: t.inputSchema?.type ? t.inputSchema : { type: 'object', properties: {} } });
  return defs.map(d => ({ type: 'function', function: d }));
}
const mcpHandles = name => ['codemode', 'tool_search', 'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource'].includes(name) || /^mcp__/.test(name);
function mcpPromptBlock() {
  const srvs = mcpConnected(); if (!srvs.length) return '';
  const all = mcpAllTools();
  const lines = srvs.map(s => { const ts = all.filter(t => t.server === s.name); const ex = [...new Set(ts.map(t => t.exposure))].join('/') || 'no tools'; const ins = (s.client?.instructions || '').replace(/\s+/g, ' ').slice(0, 300);
    return `- ${s.name} (${ts.length} tools, ${ex})${s.cfg.description ? ': ' + s.cfg.description : ''}${ins ? `\n  Server instructions: ${ins}` : ''}`; }).join('\n');
  return `\n\nMCP servers (connected):\n${lines}\nUse codemode for codemode servers (await tools.mcp__<server>__<tool>(args) inside the script; searchTools/describeTool to discover), tool_search to load deferred tools, and call direct tools like any other tool.`;
}

