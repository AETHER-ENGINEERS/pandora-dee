/* =====================================================================
   NOTES: vault tree / search / editor + reader / links / graph
   ===================================================================== */
const openDirs = new Set(ls.get('openDirs', ['/']));
let selPath = null, editing = null, noteMode = ls.get('noteMode', 'read');
const noteHist = [];
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const linkName = (p) => { const n = noteName(p); const hits = vaultIndex().notes.filter(q => noteName(q).toLowerCase() === n.toLowerCase()); return hits.length > 1 ? p.slice(1).replace(/\.(md|markdown)$/i, '') : n; };

/* ---------- tree ---------- */
function renderTree() {
  const idx = vaultIndex(); const rows = [];
  const rec = (p, depth) => {
    const names = vfs.list(p);
    const dirs = names.filter(n => vfs.isDir(vfs.norm(n, p))), files = names.filter(n => !vfs.isDir(vfs.norm(n, p)));
    for (const n of [...dirs, ...files]) {
      const q = vfs.norm(n, p); const dir = vfs.isDir(q); const open = openDirs.has(q); const note = !dir && isNote(q);
      let right = '';
      if (note) { const b = idx.back.get(q)?.size || 0, o = idx.out.get(q)?.size || 0; right = `<span class="ml-auto flex gap-1 flex-none">${b ? `<span class="lk-badge" title="${b} backlinks">↙${b}</span>` : ''}${o ? `<span class="lk-badge out" title="${o} outgoing threads">↗${o}</span>` : ''}</span>`; }
      else if (!dir) right = `<span class="ml-auto text-[10px] text-dim">${fmtSize(vfs.stat(q).size)}</span>`;
      rows.push(`<div class="tree-row ${selPath === q ? 'sel' : ''}" tabindex="0" role="button" data-p="${esc(q)}" style="padding-left:${10 + depth * 14}px"><span class="ic">${dir ? (open ? '▾' : '▸') : note ? '◆' : '·'}</span><span class="${dir ? 'text-yl' : note ? '' : 'text-dim'} truncate">${esc(note ? noteName(q) : n)}${dir ? '/' : ''}</span>${right}<button type="button" class="tree-more" data-more="${esc(q)}" aria-label="More for ${esc(note ? noteName(q) : n)}" title="Rename, delete">⋯</button></div>`);
      if (dir && open) rec(q, depth + 1);
    }
  };
  rec('/', 0);
  $('#tree').innerHTML = rows.join('') || '<div class="px-3 text-xs text-dim">Empty Atelier. Tap + Leaf.</div>';
  let links = 0, miss = 0; for (const s of idx.out.values()) links += s.size; for (const s of idx.missing.values()) miss += s.size;
  $('#fsStats').innerHTML = `<b>${idx.notes.length}</b> leaves · <b>${links}</b> threads${miss ? ` · <span class="text-rd">${miss} unresolved</span>` : ''} · <b>${idx.words.toLocaleString()}</b> words`;
  renderTagBar();
}
let treeT; const renderTreeSoon = () => { clearTimeout(treeT); treeT = setTimeout(() => { renderTree(); if ($('#noteSearch').value.trim()) runVaultSearch(); }, 120); };
$('#tree').addEventListener('click', e => { const more = e.target.closest('.tree-more'); if (more) { e.stopPropagation(); return treeMenu(more.dataset.more); } const r = e.target.closest('.tree-row'); if (!r) return; const p = r.dataset.p; if (vfs.isDir(p)) { openDirs.has(p) ? openDirs.delete(p) : openDirs.add(p); ls.set('openDirs', [...openDirs]); renderTree(); } else openFile(p); });
$('#tree').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.closest('.tree-row')?.click(); });

/* ---------- tags + search ---------- */
function renderTagBar() {
  const tags = [...vaultIndex().tags.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0])).slice(0, 30);
  const q = $('#noteSearch').value.trim().toLowerCase();
  $('#tagBar').hidden = !tags.length;
  $('#tagBar').innerHTML = tags.map(([t, s]) => `<button class="tag-chip${q === '#' + t ? ' on' : ''}" data-tag="${esc(t)}">#${esc(t)} <span class="text-dim">${s.size}</span></button>`).join('');
}
function hl(text, terms) {
  let h = esc(text);
  for (const t of terms) { if (!t) continue; const re = new RegExp('(' + esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'); h = h.replace(re, '<mark>$1</mark>'); }
  return h;
}
function runVaultSearch() {
  const q = $('#noteSearch').value.trim(); const box = $('#searchRes');
  $('#btnSearchClear').hidden = !q;
  if (!q) { box.hidden = true; $('#tree').hidden = false; renderTagBar(); return; }
  const res = searchNotes(q, 40); const terms = q.startsWith('#') ? [q] : q.split(/\s+/);
  box.hidden = false; $('#tree').hidden = true; renderTagBar();
  box.innerHTML = `<div class="hud px-3 py-2">${res.length} match${res.length === 1 ? '' : 'es'} for <span class="text-cy">${esc(q)}</span></div>` +
    (res.map(r => `<button class="search-hit" data-p="${esc(r.path)}"><div class="disp text-yl font-bold text-[14px] truncate">${hl(noteName(r.path), terms)}</div><div class="mono text-[10.5px] text-dim truncate">${esc(r.path)}</div><div class="text-[12.5px] text-[#c2d6ce] leading-snug mt-1">${hl(r.snippet, terms)}</div></button>`).join('') ||
    `<div class="px-3 py-4 text-sm text-dim">Nothing found. <button class="btn btn-ghost mt-2" data-newnote="${esc(q.replace(/^#/, ''))}">+ Create “${esc(q.replace(/^#/, ''))}”</button></div>`);
}
let searchT; $('#noteSearch').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(runVaultSearch, 120); });
$('#noteSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { const h = $('#searchRes .search-hit'); if (h) { e.preventDefault(); openFile(h.dataset.p); } } if (e.key === 'Escape') { e.target.value = ''; runVaultSearch(); } });
$('#btnSearchClear').onclick = () => { $('#noteSearch').value = ''; runVaultSearch(); };
$('#searchRes').addEventListener('click', e => {
  const h = e.target.closest('.search-hit'); if (h) return openFile(h.dataset.p);
  const n = e.target.closest('[data-newnote]'); if (n) createNoteFromLink(n.dataset.newnote, null);
});
function searchTag(tag) { const on = $('#noteSearch').value.trim().toLowerCase() === '#' + tag && document.body.dataset.screen === 'files'; setTab('files'); $('#noteSearch').value = on ? '' : '#' + tag; runVaultSearch(); }

