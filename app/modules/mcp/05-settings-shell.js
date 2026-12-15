/* ---------- settings panel ("/mcp") ---------- */
function renderMcpPanel() {
  const box = $('#mcpList'); if (!box) return;
  const cfgErr = MCP.configError ? `<div class="text-rd text-sm">${esc(MCP.configError)}</div>` : '';
  const rows = [...MCP.servers.values()].map(s => {
    const dot = { connected: 'ok', connecting: 'busy', error: 'bad', invalid: 'bad', disabled: '' }[s.state] || '';
    const n = s.state === 'connected' ? s.tools.length : 0; const ex = s.cfg.exposure || 'codemode';
    return `<div class="mcp-row" data-srv="${esc(s.name)}">
      <div class="flex items-center gap-2 min-w-0"><span class="dot ${dot}"></span><b class="text-yl">${esc(s.name)}</b><span class="hint truncate">${esc(s.state)}${n ? ` · ${n} tool${n === 1 ? '' : 's'}` : ''}${s.hasResources ? ' · resources' : ''}</span></div>
      <div class="hint truncate mono">${esc(s.cfg.url || s.cfg.command || '')}</div>
      ${s.error ? `<div class="text-rd text-[12px] leading-snug">${esc(s.error)}</div>` : ''}
      <div class="flex flex-wrap gap-2 items-center mt-1">
        <select class="field mcp-ex" aria-label="Exposure for ${esc(s.name)}" style="width:auto;min-height:34px;padding:4px 8px">${MCP_EXPOSURES.map(e => `<option ${e === ex ? 'selected' : ''}>${e}</option>`).join('')}</select>
        <button type="button" class="btn btn-ghost" data-mcp="toggle">${s.cfg.enabled === false ? 'Enable' : 'Disable'}</button>
        <button type="button" class="btn btn-ghost" data-mcp="reconnect">Reconnect</button>
        ${n ? `<button type="button" class="btn btn-ghost" data-mcp="tools">Tools</button>` : ''}
        <button type="button" class="btn btn-ghost" data-mcp="remove">Remove</button>
      </div>
      <div class="mcp-tools" hidden></div>
    </div>`;
  }).join('');
  box.innerHTML = cfgErr + (rows || '<div class="hint">No MCP servers yet. Add one below or edit Pandora/mcp.json.</div>');
  const n = mcpConnected().length; const chip = $('#mcpCount'); if (chip) chip.textContent = MCP.servers.size ? `${n}/${MCP.servers.size} connected` : '';
}
$('#mcpList').addEventListener('change', e => {
  const sel = e.target.closest('.mcp-ex'); if (!sel) return; const name = sel.closest('[data-srv]').dataset.srv;
  try { writeMcpConfig(m => { m[name].exposure = sel.value; }); toast(`${esc(name)}: exposure set to ${sel.value}`, 'ok'); } catch (err) { toast(esc(err.message), 'err'); }
});
$('#mcpList').addEventListener('click', async e => {
  const b = e.target.closest('[data-mcp]'); if (!b) return; const row = b.closest('[data-srv]'); const name = row.dataset.srv; const srv = MCP.servers.get(name);
  try {
    if (b.dataset.mcp === 'reconnect') { if (srv) await mcpConnect(srv); toast(srv?.state === 'connected' ? `${esc(name)} connected` : `${esc(name)}: ${esc(srv?.error || 'failed')}`, srv?.state === 'connected' ? 'ok' : 'err'); }
    else if (b.dataset.mcp === 'toggle') writeMcpConfig(m => { if (m[name].enabled === false) delete m[name].enabled; else m[name].enabled = false; });
    else if (b.dataset.mcp === 'remove') { if (b.dataset.armed) writeMcpConfig(m => { delete m[name]; }); else { b.dataset.armed = 1; b.textContent = 'Confirm remove'; b.style.color = 'var(--rd)'; } }
    else if (b.dataset.mcp === 'tools') {
      const box = row.querySelector('.mcp-tools'); box.hidden = !box.hidden;
      box.innerHTML = srv.tools.map(t => { const ex = mcpExposureFor(srv, t.name); return `<div class="mcp-tool"><span class="mono text-cy">${esc(mcpToolName(name, t.name))}</span> <span class="hint">${ex}</span><div class="text-[12.5px] text-dim leading-snug">${esc((t.description || '').slice(0, 220))}</div></div>`; }).join('');
    }
  } catch (err) { toast(esc(err.message), 'err'); }
});
$('#btnMcpAdd').onclick = () => {
  const name = $('#mcpName').value.trim(), url = $('#mcpUrl').value.trim(), hdr = $('#mcpHeader').value.trim(), ex = $('#mcpExposure').value;
  const cfg = { url }; if (ex !== 'codemode') cfg.exposure = ex;
  if (hdr) { const i = hdr.indexOf(':'); if (i < 1) return toast('Header must look like "Authorization: Bearer ${TOKEN}"', 'err'); cfg.headers = { [hdr.slice(0, i).trim()]: hdr.slice(i + 1).trim() }; }
  const bad = mcpServerValidate(name, cfg); if (bad) return toast(esc(bad), 'err');
  try { writeMcpConfig(m => { m[name] = cfg; }); $('#mcpName').value = $('#mcpUrl').value = $('#mcpHeader').value = ''; toast(`Added ${esc(name)}; connecting…`, 'ok'); } catch (err) { toast(esc(err.message), 'err'); }
};
$('#btnMcpEdit').onclick = () => { closeSettings(); ensureMcpFile(); openFile(MCP_PATH, { mode: 'edit' }); };
function renderMcpSettings() { $('#mcpSecrets').value = Object.entries(S.mcpSecrets || {}).map(([k, v]) => `${k}=${v}`).join('\n'); renderMcpPanel(); }
function readMcpSettings() { const o = {}; for (const l of $('#mcpSecrets').value.split('\n')) { const i = l.indexOf('='); if (i > 0) o[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } const changed = JSON.stringify(o) !== JSON.stringify(S.mcpSecrets || {}); S.mcpSecrets = o; if (changed) setTimeout(() => mcpReload({ force: true }), 100); }

/* ---------- `mcp` shell command (the pi mcp … CLI) ---------- */
async function mcpShell(c) {
  const [sub, ...rest] = c.argv; const o = s => c.o(s + '\n');
  if (!sub || sub === 'list') {
    if (!MCP.servers.size) { o('no MCP servers (add one: mcp add <name> <url> [--header "K: V"] [--exposure codemode|deferred|direct|hidden])'); return 0; }
    let bad = 0; for (const s of MCP.servers.values()) { o(`${s.name.padEnd(16)} ${s.state.padEnd(10)} ${String(s.tools?.length || 0).padStart(3)} tool${(s.tools?.length || 0) === 1 ? ' ' : 's'}  ${(s.cfg.exposure || 'codemode').padEnd(8)} ${s.cfg.url || s.cfg.command || ''}${s.error ? '\n    ' + s.error : ''}`); if (s.cfg.enabled !== false && s.state !== 'connected') bad = 1; } return bad;
  }
  if (sub === 'add') {
    const [name, url] = rest.filter(x => !x.startsWith('--')); if (!name || !url) { c.e('usage: mcp add <name> <url> [--header "K: V"] [--exposure X] [--description "…"]\n'); return 2; }
    const cfg = { url }; for (let i = 0; i < rest.length; i++) { if (rest[i] === '--header') { const h = rest[++i] || ''; const k = h.indexOf(':'); (cfg.headers ||= {})[h.slice(0, k).trim()] = h.slice(k + 1).trim(); } if (rest[i] === '--exposure') cfg.exposure = rest[++i]; if (rest[i] === '--description') cfg.description = rest[++i]; }
    const bad = mcpServerValidate(name, cfg); if (bad) { c.e(`mcp: ${bad}\n`); return 1; }
    writeMcpConfig(m => { m[name] = cfg; }); MCP.cfgText = vfs.read(MCP_PATH); await mcpReload(); const s = MCP.servers.get(name);
    for (let i = 0; i < 100 && s?.state === 'connecting'; i++) await new Promise(r => setTimeout(r, 100));
    o(`${name}: ${s?.state}${s?.state === 'connected' ? ` (${s.tools.length} tool${s.tools.length === 1 ? '' : 's'})` : s?.error ? ' — ' + s.error : ''}`); return s?.state === 'connected' ? 0 : 1;
  }
  if (sub === 'remove') { const n = rest[0]; if (!n) { c.e('usage: mcp remove <name>\n'); return 2; } writeMcpConfig(m => { delete m[n]; }); o(`removed ${n}`); return 0; }
  if (sub === 'reconnect') { const list = rest[0] ? [MCP.servers.get(rest[0])].filter(Boolean) : [...MCP.servers.values()].filter(s => s.cfg.enabled !== false && s.state !== 'invalid'); for (const s of list) { await mcpConnect(s); o(`${s.name}: ${s.state}${s.error ? ' — ' + s.error : ''}`); } return 0; }
  if (sub === 'tools') { const ts = mcpAllTools().filter(t => !rest[0] || t.server === rest[0]); for (const t of ts) o(`${t.name}  [${t.exposure}]  ${t.description.split('\n')[0].slice(0, 100)}`); if (!ts.length) o('no tools'); return 0; }
  if (sub === 'call') { const [name, json] = rest; let args = {}; try { args = json ? JSON.parse(json) : {}; } catch { c.e('mcp call: arguments must be JSON\n'); return 2; } const res = await mcpCallRaw(name, args); o(await mcpResultText(res, String(name).split('__').pop())); return res?.isError ? 1 : 0; }
  c.e('usage: mcp [list|add|remove|reconnect|tools|call]\n'); return 2;
}
