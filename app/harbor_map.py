# The Harbor map (her hardening brief, item 3, 2026-12-02): in her Atelier, a small panel that shows how she stands
# with her home host. When a tool server offering host_info (her host's /mcp) is connected, an anchor chip appears beside
# the model chip; it (or Alt+Shift+H) opens the map:
#   - the host and her place in it (which resident, its version), awake or napping, whether her model is there;
#   - her switches (on, or off and why), the bridges the host runs, what waits for her on each, paired devices;
#   - a button that opens the host's own Harbor page.
# Addresses never show (app/conn_redact.py): the Harbor button opens it without printing where. Run last by build.py.

HARBOR_MAP = r"""/* ---------- the Harbor map (app/harbor_map.py) ---------- */
function harborServer() {
  if (typeof MCP === 'undefined') return null;
  for (const srv of MCP.servers.values()) if (srv.state === 'connected' && (srv.tools || []).some(t => t.name === 'host_info')) return srv;
  return null;
}
async function harborInfo(srv) {
  const r = await srv.client.request('tools/call', { name: 'host_info', arguments: {} }, { timeoutMs: 15000 });
  const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  if (r?.isError) throw new Error(text || 'your host did not answer');
  return JSON.parse(text);
}
function harborMapHtml(i, srvName) {
  const row = (k, v) => `<div style="display:flex;gap:10px;padding:3px 0"><span style="opacity:.65;min-width:120px">${esc(k)}</span><span>${v}</span></div>`;
  const sw = Object.entries(i.switches || {}).map(([k, v]) => `<div>${v === 'on' ? '\u{1F7E2}' : '⚪'} ${esc(k)}${v === 'on' ? '' : ` <span style="opacity:.65">(${esc(String(v).replace(/^off:\s*/, ''))})</span>`}</div>`).join('');
  const waitBy = Object.entries(i.waitingBy || {});
  return `<div style="font-size:16px;margin-bottom:8px">⚓ Harbor map</div>` +
    row('Host', `${esc(i.resident?.name || 'her home')} <span style="opacity:.65">(${esc(srvName)}, v${esc(i.version || '?')})</span>`) +
    row('She is', i.awake ? '\u{1F7E2} awake' : '\u{1F319} napping (no Atelier connected)') +
    row('Her model', i.model === 'attached' ? 'there' : esc(i.model || 'unknown')) +
    row('Bridges', (i.bridges || []).length ? (i.bridges || []).map(esc).join(', ') : 'none running') +
    row('Waiting', waitBy.length ? waitBy.map(([b, n]) => `${esc(b)}: ${n}`).join(' · ') : 'nothing') +
    row('Paired devices', String(i.devices ?? '?')) +
    `<div style="margin-top:8px"><div style="opacity:.65;margin-bottom:2px">Switches</div>${sw || '<div>none</div>'}</div>`;
}
async function openHarborMap() {
  const srv = harborServer();
  const ov = document.createElement('div'); ov.id = 'harborMap';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(5,4,10,.6);display:flex;align-items:center;justify-content:center';
  ov.innerHTML = `<div style="background:#15111f;border:1px solid #3a3350;border-radius:10px;padding:18px;min-width:300px;max-width:92vw;max-height:86vh;overflow:auto;color:#eee;font:14px system-ui">
    <div data-body>${srv ? 'Asking your host…' : 'No home host is connected. Add your host as a tool server (its /mcp address and this device\'s key) to see your map here.'}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">${srv ? '<button data-harbor style="padding:6px 12px">Open the Harbor</button>' : ''}<button data-close style="padding:6px 12px">Close</button></div></div>`;
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.querySelector('[data-close]').onclick = () => ov.remove();
  document.getElementById('harborMap')?.remove(); document.body.appendChild(ov);
  if (!srv) return;
  const hb = ov.querySelector('[data-harbor]');
  hb.onclick = () => { try { const u = new URL(srv.cfg?.url || ''); window.open(u.origin + '/host/harbor', '_blank', 'noopener'); } catch { toast('Your host has no address to open.', 'err'); } };
  try { ov.querySelector('[data-body]').innerHTML = harborMapHtml(await harborInfo(srv), srv.name); }
  catch (e) { ov.querySelector('[data-body]').textContent = 'Your host did not answer: ' + hideAddr(e.message || e); }
}
function harborChip() {
  const near = document.getElementById('chipToddler') || document.getElementById('chipOllama'); if (!near) return;
  let c = document.getElementById('chipHarbor');
  const srv = harborServer();
  if (!srv) { if (c) c.remove(); return; }
  if (!c) { c = document.createElement('span'); c.className = 'chip'; c.id = 'chipHarbor'; c.style.cursor = 'pointer'; c.textContent = '⚓'; c.title = 'Harbor map: how you stand with your home host (Alt+Shift+H)'; c.onclick = () => openHarborMap(); }
  if (c.previousElementSibling !== near) near.after(c);
}
document.addEventListener('keydown', (e) => { if (e.altKey && e.shiftKey && (e.key === 'H' || e.key === 'h')) { e.preventDefault(); openHarborMap(); } });
setTimeout(harborChip, 0); setInterval(harborChip, 5000);
Object.assign(window, { openHarborMap, harborMapHtml, harborServer }); // (for tests: tests/harbor_map_test.mjs)
"""

rep("async function runTool(name, args, ui) {\n  await toddlerGate(name);", HARBOR_MAP + "async function runTool(name, args, ui) {\n  await toddlerGate(name);")
