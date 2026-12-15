/* =====================================================================
   UI WIRING
   ===================================================================== */
function setTab(name) {
  if (name !== 'file') flushSave();
  const navFor = { file: 'files', graph: 'files' }[name] || name;
  for (const t of $$('.tab')) t.setAttribute('aria-selected', String(t.dataset.tab === navFor));
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== name;
  document.body.dataset.screen = name; if (typeof layoutPanes === 'function') layoutPanes();
  if (name === 'term') setTimeout(() => term.fit(), 30);
  if (name !== 'graph') cancelAnimationFrame(Graph.raf);
  if (name === 'files') renderTree();
  if (name === 'apps') xdcRefresh().catch(() => {});
  if (name === 'flows') flowsRender();
  if (name === 'playbooks') { pbMigrate(); pbRender(); }
  const ticker = Jade.state.app?.ticker; if (ticker) (name === 'chat' && S.jadeShow) ? ticker.start() : ticker.stop();
}
$$('.tab').forEach(t => t.onclick = () => setTab(t.dataset.tab));
function flashTab(name) { const t = $(`.tab[data-tab="${name}"]`); t.animate([{ background: 'rgba(31,229,165,.25)' }, { background: 'transparent' }], { duration: 900 }); }
function setView(v) { if (v === 'chat') { setTab('chat'); closeDrawer(); } else if (v === 'side') setTab('files'); }
const openDrawer = () => { document.body.classList.add('drawer-open'); };
const closeDrawer = () => { document.body.classList.remove('drawer-open'); };
$('#btnDrawer').onclick = openDrawer; $('#btnBrand').onclick = openDrawer; $('#drawerBg').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
// swipe the drawer closed
(() => { let x0 = null; const d = $('#drawer'); d.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); d.addEventListener('touchend', e => { if (x0 != null && x0 - e.changedTouches[0].clientX > 60) closeDrawer(); x0 = null; }, { passive: true }); })();

const input = $('#input');
$('#queueNote').addEventListener('click', e => { const b = e.target.closest('[data-qact]'); if (!b) return; const i = +b.closest('[data-q]').dataset.q; if (b.dataset.qact === 'edit') editQueued(i); else dropQueued(i); });
// Up arrow in an empty box takes back the last queued message
input.addEventListener('keydown', e => { if (e.key === 'ArrowUp' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !input.value && queue.length) { e.preventDefault(); editQueued(queue.length - 1); } });
function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; sendLabel(); }
input.addEventListener('input', () => { autosize(); ls.set('draft', input.value); });
const coarse = matchMedia('(pointer: coarse)').matches;
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse) { e.preventDefault(); const v = input.value; if (!v.trim() && !ATT.pending.length) return; input.value = ''; autosize(); ls.set('draft', ''); send(v); } if (e.key === 'Escape' && running) abort(); });
$('#btnAbort').onclick = () => { if (running) abort(); };
$('#btnSend').onclick = () => { const v = input.value; if (!v.trim() && !ATT.pending.length) return; input.value = ''; autosize(); ls.set('draft', ''); send(v); };
$('#btnNew').onclick = () => { if (running) return toast('The agent is still working. Abort it first.', 'err'); newSession(); setView('chat'); };
$('#btnNewTop').onclick = () => $('#btnNew').click();
$('#btnClearTasks').onclick = () => { tasks.items = []; renderTasks(); persistTasks(); };
$('#modelSel').onchange = e => { S.model = e.target.value; saveSettings(); fillModelSelects(); };
$('#provSel').value = S.provider || 'local';
$('#provSel').onchange = async e => { const p = e.target.value; const miss = providerMissing(p); if (miss) { toast(esc(miss.replace(/ \(.*\)$/, '')) + '. Add it in Config.', 'err'); e.target.value = S.provider || 'local'; openSettings(); showSettingsSection('#sProvider'); $('#sProvider').value = p; showProvFields(); return; } S.provider = p; saveSettings(); await connect(); };

function updateShellChip() {
  const on = !!bb.module && !!bb.applets.size && S.engine !== 'js';
  $('#dotShell').className = 'dot ' + (on ? 'ok' : 'busy'); $('#txtShell').textContent = on ? `BUSYBOX.WASM ${bb.applets.size}${bb.host === 'main' ? ' · MAIN' : ''}` : 'JS APPLETS';
  $('#chipShell').title = on ? `BusyBox WASM running in ${bb.host === 'main' ? 'the main thread' : 'a worker'}` : 'Using built-in JS applets';
  const st = $('#bbStatus'); st.innerHTML = bb.module && bb.applets.size ? `<span class="dot ok"></span>${esc(bb.name)} · ${bb.applets.size} applets · ${bb.host === 'main' ? 'main thread' : 'worker'}` : '<span class="dot"></span>Not running';
}

