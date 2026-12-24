/* =====================================================================
   HER MEMORY ON DISK: the Fae-library.
   A browser's storage can be cleared, and with it everything she remembers. When an MCP server with the Fae-library
   tools is connected (pandora-mcp's fae_write_text_file and friends), every text file the Atelier writes under
   /Pandora (her books, journal, Memory.md, the Chronicle, letters to her Partner, logs, her core files) is written to
   disk too, in a folder of the library set aside for it (S.libraryDir, "Atelier"). Writes are gathered for a few
   seconds and sent one file at a time; whatever can't be sent yet waits and is tried again. When the library connects,
   any of her files the browser is missing are brought back from it. Files are never deleted from the library.
   On (S.libraryOn) unless switched off in Config → Long-term memory; with no such server connected it waits quietly.
   ===================================================================== */
const LIB = { q: new Set(), timer: 0, busy: false, restoring: false, restored: false, sent: 0, last: 0, error: '', server: '' };
const libDir = () => String(S.libraryDir || 'Atelier').trim().replace(/^[\\/]+|[\\/]+$/g, '').replace(/\.\.+/g, '') || 'Atelier';
const libWanted = p => S.libraryOn !== false && /^\/Pandora\//.test(p) && /\.(md|markdown|json|jsonl|log|txt|toml|yaml|yml)$/i.test(p) && !/^\/Pandora\/\.index\//.test(p);
/** The connected server that has this Fae-library tool (pandora-mcp's fae_* tools), whether or not the tool is shown
 *  to the model. */
function libTool(name) {
  try { for (const srv of MCP.servers.values()) if (srv.state === 'connected' && (srv.tools || []).some(t => t.name === name)) return srv; } catch {}
  return null;
}
async function libCall(name, args) {
  const srv = libTool(name); if (!srv) throw new Error('no Fae-library connected');
  LIB.server = srv.name;
  const r = await srv.client.request('tools/call', { name, arguments: args || {} });
  const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  if (r?.isError) throw new Error(text.slice(0, 200) || 'the library said no');
  try { return JSON.parse(text); } catch { return { text }; }
}
/* Names Windows (and some shares) can't hold: < > : " | ? * and a trailing dot or space. They go to disk as their
   full-width look-alikes (？ for ?), the same way SEASIDE names its shelves, and come back as themselves on a restore. */
const LIB_ODD = { '<': '＜', '>': '＞', ':': '：', '"': '＂', '|': '｜', '?': '？', '*': '＊' };
const LIB_BACK = Object.fromEntries(Object.entries(LIB_ODD).map(([k, v]) => [v, k]));
const libSafeName = n => n.replace(/[<>:"|?*]/g, c => LIB_ODD[c]).replace(/[\x00-\x1f]/g, '').replace(/\.$/, '．').replace(/ $/, '\u00a0');
const libOwnName = n => n.replace(/[＜＞：＂｜？＊]/g, c => LIB_BACK[c]).replace(/．$/, '.').replace(/\u00a0$/, ' ');
const libPath = p => `${libDir()}${p.split('/').map(libSafeName).join('/')}`;
function libNote(p) {
  if (LIB.restoring || !libWanted(p)) return;
  LIB.q.add(p);
  clearTimeout(LIB.timer); LIB.timer = setTimeout(libFlush, 4000);
}
/** Send what's waiting, one file at a time (its current content, so several writes to one file are one send). */
async function libFlush() {
  if (LIB.busy || !LIB.q.size) return;
  if (!libTool('fae_write_text_file')) { LIB.timer = setTimeout(libFlush, 60e3); return; }
  LIB.busy = true;
  try {
    for (const p of [...LIB.q]) {
      LIB.q.delete(p);
      let content; try { if (!vfs.isFile(p)) continue; content = vfs.read(p); } catch { continue; }
      try { await libCall('fae_write_text_file', { path: libPath(p), content }); LIB.sent++; LIB.last = Date.now(); LIB.error = ''; delete LIB.stuck?.[p]; }
      catch (e) {
        // one file the library won't take waits for the next round; the others still go now
        LIB.q.add(p); LIB.error = `${p}: ${String(e.message || e).slice(0, 160)}`; (LIB.stuck ||= {})[p] = LIB.error;
        if (!libTool('fae_write_text_file')) break;
      }
    }
  } finally { LIB.busy = false; libStatus(); if (LIB.q.size) LIB.timer = setTimeout(libFlush, LIB.error ? 60e3 : 1000); }
}
/** Every file of hers the library doesn't have yet, or that changed since it was last sent (first connection). */
function libQueueAll() {
  const sent = ls.get('libSent', {}), now = {};
  for (const p of vfs.nodes.keys()) {
    if (!libWanted(p) || !vfs.isFile(p)) continue;
    let sig = ''; try { const st = vfs.stat(p); sig = `${st.size}:${st.mtime}`; } catch { continue; }
    now[p] = sig; if (sent[p] !== sig) LIB.q.add(p);
  }
  LIB.pendingSigs = now;
}
/** Bring back any of her files the browser is missing, from the library. */
async function libRestore() {
  let tree; try { tree = await libCall('fae_directory_tree', { dir: libPath('/Pandora') }); } catch { return 0; }
  const files = [];
  const walk = (node, at) => { for (const c of (Array.isArray(node) ? node : node?.children || node?.tree || [])) { const p = `${at}/${libOwnName(c.name)}`; if (c.type === 'directory') walk(c, p); else files.push(p); } };
  walk(tree, '/Pandora');
  const missing = files.filter(p => libWanted(p) && !vfs.isFile(p));
  if (!missing.length) return 0;
  LIB.restoring = true; let n = 0;
  try {
    for (const p of missing) {
      try { const r = await libCall('fae_read_text_file', { path: libPath(p) }); if (typeof r.content === 'string') { vfs.write(p, r.content, { mkdirs: true }); n++; } } catch {}
    }
  } finally { LIB.restoring = false; }
  if (n) toast(`Brought back ${n} of her memory file${n === 1 ? '' : 's'} from the Fae-library`, 'ok');
  if (missing.some(p => p.startsWith('/Pandora/Sisters/')) && typeof sisLoad === 'function') sisLoad();
  return n;
}
/** Once a library is connected: bring back what's missing, then send what it doesn't have. */
async function libConnect() {
  if (S.libraryOn === false || LIB.restored || !libTool('fae_write_text_file')) return;
  LIB.restored = true;
  try { await libRestore(); } catch (e) { console.warn('library restore', e); }
  libQueueAll(); libFlush();
}
// remember what was sent, so the next start sends only what changed
setInterval(() => { if (!LIB.q.size && LIB.pendingSigs) { ls.set('libSent', LIB.pendingSigs); LIB.pendingSigs = null; } }, 30e3);
function libStatus() {
  const el = document.getElementById('libStatus'); if (!el) return;
  el.textContent = S.libraryOn === false ? 'Off: her memory is kept in this browser only.'
    : !libTool('fae_write_text_file') ? 'Waiting for a Fae-library: connect an MCP server with the fae_ tools (pandora-mcp) in Config → MCP.'
    : `Writing her memory to ${LIB.server} → ${libDir()}/Pandora${LIB.last ? ` · last write ${new Date(LIB.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}${LIB.q.size ? ` · ${LIB.q.size} waiting` : ''}${LIB.error ? ` · ${LIB.error}` : ''}`;
}
// every write and append under /Pandora is noted for the library
(() => {
  const w0 = vfs.write.bind(vfs), a0 = vfs.append.bind(vfs);
  vfs.write = (p, ...a) => { const r = w0(p, ...a); try { libNote(vfs.norm ? vfs.norm(p) : p); } catch {} return r; };
  vfs.append = (p, ...a) => { const r = a0(p, ...a); try { libNote(vfs.norm ? vfs.norm(p) : p); } catch {} return r; };
})();
setInterval(() => { libConnect(); libStatus(); }, 15e3);
setTimeout(() => libConnect(), 6000);
