/* =====================================================================
   PROVIDER FALLBACK LIST · COMPACTION MODEL · BACKUP (JSON) · BACKGROUND MODE
   ===================================================================== */
// migrate the single fallback from v1.3 to the ordered list
if (!Array.isArray(S.fallbacks)) S.fallbacks = [];
if (S.fallback && !S.fallbacks.length) { S.fallbacks = [S.fallback]; delete S.fallback; }
S.fallbackOrder = [...new Set([...(Array.isArray(S.fallbackOrder) ? S.fallbackOrder : []), ...S.fallbacks, 'local', 'local2', 'llamacpp', 'cloud', 'groq', 'openai', 'aicord'])].filter(p => PROVIDERS[p]);

/* ---------- fallback list editor (Config → Model provider) ---------- */
const fbDraft = { order: [], on: new Set() };
function loadFbDraft() { fbDraft.order = [...S.fallbackOrder]; fbDraft.on = new Set(S.fallbacks); }
function renderFbList() {
  const prim = $('#sProvider').value; const rows = fbDraft.order.filter(p => p !== prim);
  $('#fbList').innerHTML = rows.map((p, i) => {
    const miss = providerMissing(p, formCfg());
    return `<div class="fb-row" data-p="${p}"><label class="flex items-center gap-2 flex-1 min-w-0"><input type="checkbox" class="accent-emerald-400 w-4 h-4" ${fbDraft.on.has(p) ? 'checked' : ''}><span class="text-sm">${fbDraft.on.has(p) ? `<b class="text-yl">${rows.filter(q => fbDraft.on.has(q)).indexOf(p) + 1}.</b> ` : ''}${esc(PROVIDERS[p].label)}${p === 'local' ? ` <span class="text-dim text-[12px]">${esc(S.host || DEFAULTS.host)}</span>` : ''}</span>${fbDraft.on.has(p) && miss && p !== 'local' ? '<span class="text-rd text-[11px]">needs key</span>' : ''}</label><button type="button" class="icon-btn" data-mv="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" class="icon-btn" data-mv="1" aria-label="Move down" ${i === rows.length - 1 ? 'disabled' : ''}>▼</button></div>`;
  }).join('');
}
$('#fbList').addEventListener('change', e => { const r = e.target.closest('.fb-row'); if (!r) return; e.target.checked ? fbDraft.on.add(r.dataset.p) : fbDraft.on.delete(r.dataset.p); renderFbList(); showProvFields(); });
$('#fbList').addEventListener('click', e => {
  const b = e.target.closest('[data-mv]'); if (!b) return; const p = b.closest('.fb-row').dataset.p, prim = $('#sProvider').value;
  const vis = fbDraft.order.filter(q => q !== prim); const i = vis.indexOf(p), j = i + +b.dataset.mv; if (j < 0 || j >= vis.length) return;
  [vis[i], vis[j]] = [vis[j], vis[i]]; fbDraft.order = [prim, ...vis].filter((q, k, a) => a.indexOf(q) === k); renderFbList();
});
for (const id of ['#sCloudKey', '#sGroqKey', '#sOaiHost', '#sLcppHost', '#sAicKey']) $(id).addEventListener('input', () => renderFbList());

/* ---------- compaction / journal model ---------- */
async function fillAuxModels(scan) {
  const p = $('#sAuxProv').value; const sel = $('#sAuxModel'); $('#sAuxModelWrap').hidden = !p;
  if (!p) return;
  let list = p === activeProv ? models : [];
  if (scan || !list.length) {
    sel.innerHTML = '<option value="">scanning…</option>';
    try { list = (await tryProvider(p, formCfg())).models; } catch (e) { sel.innerHTML = `<option value="">${esc(String(e.message || e).slice(0, 60))}</option>`; return; }
  }
  const curM = sel.dataset.want || S.auxModel || S.modelBy?.[p] || '';
  sel.innerHTML = list.map(m => `<option ${m === curM ? 'selected' : ''}>${esc(m)}</option>`).join('') || '<option value="">no models</option>';
  if (!list.includes(curM)) { const small = list.find(m => /8b|7b|mini|small|instant|flash|3b|4b|e2b|e4b/i.test(m)); if (small) sel.value = small; }
}
const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
$('#sAuxProv').onchange = () => { $('#sAuxModel').dataset.want = ''; fillAuxModels(true); };
$('#btnAuxScan').onclick = () => fillAuxModels(true);

