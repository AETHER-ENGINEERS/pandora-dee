/* ---------- [[ autocomplete + markdown toolbar ---------- */
function linkQuery() {
  const ta = $('#fileEd'); const at = ta.selectionStart; if (at !== ta.selectionEnd) return null;
  const before = ta.value.slice(Math.max(0, at - 120), at); const i = before.lastIndexOf('[[');
  if (i < 0) return null; const q = before.slice(i + 2); if (/[\]\n]/.test(q)) return null;
  return { q, start: at - (before.length - i), at };
}
function updateLinkSuggest() {
  const box = $('#linkSuggest'); const lq = editing && isNote(editing) && $('#noteBody').dataset.mode !== 'read' ? linkQuery() : null;
  if (!lq) { box.hidden = true; return; }
  const q = lq.q.split('|')[0].split('#')[0].trim().toLowerCase(); const notes = vaultIndex().notes.filter(p => p !== editing);
  const scored = notes.map(p => { const n = noteName(p).toLowerCase(); return [p, !q ? 1 : n.startsWith(q) ? 3 : n.includes(q) ? 2 : p.toLowerCase().includes(q) ? 1 : 0]; }).filter(x => x[1]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  const exact = notes.some(p => noteName(p).toLowerCase() === q);
  box.innerHTML = scored.map(([p]) => `<button data-link="${esc(linkName(p))}"><span>${esc(noteName(p))}</span><small>${esc(vfs.parent(p))}</small></button>`).join('') +
    (q && !exact ? `<button data-link="${esc(lq.q.trim())}" class="new"><span>+ ${esc(lq.q.trim())}</span><small>new leaf</small></button>` : '');
  box.hidden = !box.innerHTML;
}
$('#linkSuggest').addEventListener('mousedown', e => e.preventDefault());
$('#linkSuggest').addEventListener('click', e => {
  const b = e.target.closest('button[data-link]'); if (!b) return; const lq = linkQuery(); if (!lq) return;
  const ta = $('#fileEd'); const after = ta.value.slice(lq.at, lq.at + 2) === ']]' ? 2 : 0;
  ta.setRangeText(`[[${b.dataset.link}]]`, lq.start, lq.at + after, 'end');
  ta.dispatchEvent(new Event('input')); $('#linkSuggest').hidden = true; ta.focus({ preventScroll: true });
});
function mdWrap(l, r = l, ph = 'text') {
  const ta = $('#fileEd'); const s = ta.selectionStart, e = ta.selectionEnd; const sel = ta.value.slice(s, e) || ph;
  ta.setRangeText(l + sel + r, s, e, 'select'); ta.setSelectionRange(s + l.length, s + l.length + sel.length);
}
function mdLine(prefix) {
  const ta = $('#fileEd'); const s = ta.selectionStart; const ls0 = ta.value.lastIndexOf('\n', s - 1) + 1;
  const line = ta.value.slice(ls0, (ta.value.indexOf('\n', s) + 1 || ta.value.length + 1) - 1);
  if (line.startsWith(prefix)) ta.setRangeText('', ls0, ls0 + prefix.length, 'end');
  else { const clean = line.match(/^(#{1,6} |- \[[ xX]\] |[-*+] |> |\d+\. )/); ta.setRangeText(prefix, ls0, ls0 + (clean ? clean[0].length : 0), 'end'); }
}
$('#mdTools').addEventListener('mousedown', e => e.preventDefault());
$('#mdTools').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const ta = $('#fileEd'); ta.focus({ preventScroll: true });
  const k = b.dataset.md;
  if (k === 'link') { const s = ta.selectionStart, en = ta.selectionEnd; const sel = ta.value.slice(s, en); ta.setRangeText(`[[${sel}]]`, s, en, 'end'); ta.setSelectionRange(s + 2 + sel.length, s + 2 + sel.length); }
  else if (k === 'b') mdWrap('**'); else if (k === 'i') mdWrap('_'); else if (k === 'code') mdWrap('`', '`', 'code'); else if (k === 's') mdWrap('~~');
  else if (k === 'h') { const s = ta.selectionStart; const ls0 = ta.value.lastIndexOf('\n', s - 1) + 1; const m = /^(#{1,6}) /.exec(ta.value.slice(ls0)); const lvl = m ? m[1].length : 0; const next = lvl >= 3 ? '' : '#'.repeat(lvl + 1 || 1) + ' '; ta.setRangeText(next, ls0, ls0 + (m ? m[0].length : 0), 'end'); }
  else if (k === 'task') mdLine('- [ ] '); else if (k === 'ul') mdLine('- '); else if (k === 'quote') mdLine('> ');
  else if (k === 'tag') ta.setRangeText(/\S$/.test(ta.value.slice(0, ta.selectionStart)) ? ' #' : '#', ta.selectionStart, ta.selectionEnd, 'end');
  else if (k === 'date') ta.setRangeText(todayStr(), ta.selectionStart, ta.selectionEnd, 'end');
  ta.dispatchEvent(new Event('input'));
});

/* ---------- creating notes ---------- */
function createNoteFromLink(target, fromPath) {
  let t = String(target).trim().replace(/^\/+/, ''); if (!t) return;
  if (!isNote(t)) t += '.md';
  const p = vfs.norm(t, fromPath ? vfs.parent(fromPath) : '/');
  if (!vfs.exists(p)) { vfs.write(p, `# ${noteName(p)}\n\n${fromPath ? `Linked from [[${linkName(fromPath)}]].\n\n` : ''}`, { mkdirs: true }); toast(`Created ${esc(p)}`, 'ok'); }
  openFile(p, { mode: 'edit' });
  setTimeout(() => { const ta = $('#fileEd'); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }, 80);
  return p;
}
function openToday() {
  const d = todayStr(); const p = `/daily/${d}.md`;
  if (!vfs.exists(p)) {
    const y = new Date(Date.now() - 864e5); const yd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    vfs.write(p, `# ${d}\n\n#daily · ${vfs.isFile(`/daily/${yd}.md`) ? `previous: [[${yd}]] · ` : ''}[[Inbox]]\n\n## Notes\n\n\n## Tasks\n- [ ] \n`, { mkdirs: true });
  }
  openFile(p, { mode: 'edit' });
}
let newKind = null;
const startNew = k => { newKind = k; $('#newEntry').hidden = false; const i = $('#newEntryInput'); i.value = ''; i.placeholder = k === 'dir' ? 'workshop name, e.g. projects' : 'leaf name, e.g. projects/Big Idea'; i.focus(); };
$('#btnNewFile').onclick = () => startNew('file'); $('#btnNewDir').onclick = () => startNew('dir');
$('#btnToday').onclick = openToday;
$('#newEntryInput').addEventListener('keydown', e => {
  if (e.key === 'Escape') { $('#newEntry').hidden = true; return; }
  if (e.key !== 'Enter') return; const v = e.target.value.trim(); $('#newEntry').hidden = true; if (!v) return;
  try {
    if (newKind === 'dir') { const p = vfs.norm(v); vfs.mkdirp(p); openDirs.add(p); openDirs.add(vfs.parent(p)); ls.set('openDirs', [...openDirs]); renderTree(); }
    else { const p = vfs.norm(KNOWN_EXT.test(v) ? v : v + '.md'); const twin = isNote(p) && !vfs.exists(p) && vaultIndex().notes.find(q => nameKey(q) === nameKey(p)); if (twin) { toast(`“${esc(noteName(twin))}” already exists, opening it`); openFile(twin); return; } if (!vfs.exists(p)) vfs.write(p, isNote(p) ? `# ${noteName(p)}\n\n` : '', { mkdirs: true }); openDirs.add(vfs.parent(p)); setTimeout(() => openFile(p, { mode: 'edit' }), 60); }
  } catch (err) { toast(esc(err.message), 'err'); }
});
async function uploadFiles(fileList, dir = '/') { for (const f of fileList) { const buf = new Uint8Array(await f.arrayBuffer()); vfs.write(vfs.norm(f.webkitRelativePath || f.name, dir), buf, { mkdirs: true }); } toast(`Imported ${fileList.length} file${fileList.length > 1 ? 's' : ''}`, 'ok'); }
$('#upload').onchange = e => { importAny(e.target.files); e.target.value = ''; };
const side = $('#tree');
side.addEventListener('dragover', e => { e.preventDefault(); side.style.borderColor = 'var(--cy)'; });
side.addEventListener('dragleave', () => side.style.borderColor = '');
side.addEventListener('drop', e => { e.preventDefault(); side.style.borderColor = ''; if (e.dataTransfer.files.length) importAny(e.dataTransfer.files); });

/* ---------- wiki links + tags anywhere (notes, chat, links panel) ---------- */
document.addEventListener('click', e => {
  const w = e.target.closest('a.wiki-link'); const t = e.target.closest('.tag-chip');
  if (!w && !t) return; e.preventDefault();
  if (t) return searchTag(t.dataset.tag);
  const from = w.closest('#notePrev') ? editing : null; const target = w.dataset.wiki; const r = resolveNote(target, from);
  if (r) openFile(r, { heading: w.dataset.heading, mode: noteMode === 'edit' ? 'read' : undefined });
  else if (!target && w.dataset.heading) scrollToHeading(w.dataset.heading);
  else createNoteFromLink(target, from);
});

