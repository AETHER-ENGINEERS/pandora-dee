/* ---------- note screen ---------- */
function openFile(p, opts = {}) {
  if (!vfs.isFile(p)) { toast(`${esc(p)} does not exist`, 'err'); return; }
  flushSave();
  if (editing && editing !== p && !opts.noHist) { noteHist.push(editing); if (noteHist.length > 50) noteHist.shift(); }
  selPath = p; editing = p;
  let text; try { text = vfs.read(p); } catch (e) { toast(esc(e.message), 'err'); return; }
  const bin = /[\x00-\x08\x0e-\x1f]/.test(text.slice(0, 2000));
  $('#fileEd').value = bin ? `[binary file, ${vfs.stat(p).size} bytes]` : text; $('#fileEd').readOnly = bin;
  $('#filePath').textContent = isNote(p) ? noteName(p) : vfs.base(p); $('#filePath').title = p; $('#fileDir').textContent = vfs.parent(p);
  delArmed = false; $('#btnFileDel').textContent = 'Delete'; $('#btnFileDel').style.color = '';
  $('#linksPanel').hidden = true; $('#linkSuggest').hidden = true;
  setSaveState(''); findRefresh();
  setNoteMode(isNote(p) ? (opts.mode || noteMode) : 'edit', true);
  if (isImagePath(p)) showImageFile(p);
  renderNoteLinks();
  if (!opts.stay) setTab('file');
  if (opts.heading) setTimeout(() => scrollToHeading(opts.heading), 60); else { $('#notePrev').scrollTop = 0; $('#fileEd').scrollTop = 0; }
  renderTreeSoon();
}
function setNoteMode(m, quiet) {
  const note = editing && isNote(editing); if (!note) m = 'edit';
  const body = $('#noteBody'); body.dataset.mode = m;
  for (const b of $$('#modeSeg button')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  $('#modeSeg').hidden = !note; $('#mdTools').hidden = m === 'read' || !note;
  if (m !== 'edit') renderNotePreview();
  if (note && !quiet) { noteMode = m; ls.set('noteMode', m); }
  if (note && quiet && m !== noteMode) {}
  if (m === 'read') $('#linkSuggest').hidden = true;
}
$('#modeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setNoteMode(b.dataset.mode); if (b.dataset.mode !== 'read') setTimeout(() => $('#fileEd').focus({ preventScroll: true }), 30); } });
const slug = s => String(s).toLowerCase().trim().replace(/<[^>]+>/g, '').replace(/[^\wÀ-￿\s-]/g, '').replace(/\s+/g, '-');
function splitFrontmatter(text) { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); return m ? { fm: m[1], body: text.slice(m[0].length) } : { fm: '', body: text }; }
function renderNotePreview() {
  if (!editing) return;
  if (isImagePath(editing)) { showImageFile(editing); return; }
  const { fm, body } = splitFrontmatter($('#fileEd').value);
  Vault.renderFrom = editing; const el = md(body); Vault.renderFrom = null;
  el.classList.add('note-md');
  for (const h of el.querySelectorAll('h1,h2,h3,h4,h5,h6')) h.id = 'h-' + slug(h.textContent);
  el.querySelectorAll('input[type=checkbox]').forEach((c, i) => { c.disabled = false; c.dataset.ti = i; const li = c.closest('li'); if (li) { li.classList.add('md-task'); if (c.checked) li.classList.add('done'); } });
  if (fm.trim()) {
    const props = document.createElement('div'); props.className = 'note-props';
    props.innerHTML = fm.split(/\r?\n/).filter(l => /^\s*[\w-]+\s*:/.test(l)).map(l => { const i = l.indexOf(':'); return `<div><span>${esc(l.slice(0, i).trim())}</span><b>${esc(l.slice(i + 1).trim())}</b></div>`; }).join('');
    el.prepend(props);
  }
  const tags = noteTags(editing);
  const pv = $('#notePrev'); const st = pv.scrollTop; pv.replaceChildren(el); pv.scrollTop = st;
  try { tplHydrate(el, editing); } catch (e) { console.warn('note scripts', e); }
  const words = (body.match(/\S+/g) || []).length;
  $('#noteStats').textContent = `${words} words · ${Math.max(1, Math.round(words / 220))} min${tags.length ? ' · ' + tags.length + ' sigils' : ''}`;
}
function scrollToHeading(h) {
  const t = $('#notePrev').querySelector('#h-' + CSS.escape(slug(h)));
  if (t && $('#noteBody').dataset.mode !== 'edit') { t.scrollIntoView({ block: 'start' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); return; }
  const ta = $('#fileEd'); const re = new RegExp('^#{1,6}\\s+' + h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'mi'); const m = re.exec(ta.value);
  if (m) { ta.focus({ preventScroll: true }); ta.setSelectionRange(m.index, m.index); ta.scrollTop = ta.value.slice(0, m.index).split('\n').length * 19 - 40; }
}
function toggleTask(i) {
  const lines = $('#fileEd').value.split('\n'); let n = -1, fence = false;
  for (let k = 0; k < lines.length; k++) {
    if (/^\s*(```|~~~)/.test(lines[k])) { fence = !fence; continue; } if (fence) continue;
    const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)( |x|X)(\].*)$/.exec(lines[k]);
    if (m && ++n === i) { lines[k] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3]; break; }
  }
  $('#fileEd').value = lines.join('\n'); saveNote(); renderNotePreview();
}
$('#notePrev').addEventListener('change', e => { const c = e.target.closest('input[type=checkbox][data-ti]'); if (c) toggleTask(+c.dataset.ti); });

/* ---------- autosave ---------- */
let saveT = null;
function setSaveState(s) { const el = $('#saveState'); el.textContent = s; el.dataset.s = s; }
function saveNote() { clearTimeout(saveT); saveT = null; if (!editing || $('#fileEd').readOnly) return; const v = $('#fileEd').value; let cur = null; try { cur = vfs.read(editing); } catch {} if (cur !== v) { vfs.write(editing, v, { mkdirs: true }); } setSaveState('saved'); }
const flushSave = () => { if (saveT) saveNote(); };
let pvT2;
$('#fileEd').addEventListener('input', () => {
  setSaveState('editing…'); clearTimeout(saveT); saveT = setTimeout(saveNote, 700);
  if ($('#noteBody').dataset.mode === 'split') { clearTimeout(pvT2); pvT2 = setTimeout(renderNotePreview, 250); }
  updateLinkSuggest();
});
$('#fileEd').addEventListener('click', updateLinkSuggest);
$('#fileEd').addEventListener('keyup', e => { if (/Arrow|Home|End/.test(e.key)) updateLinkSuggest(); });
$('#fileEd').addEventListener('blur', () => { flushSave(); setTimeout(() => { if (document.activeElement !== $('#fileEd')) $('#linkSuggest').hidden = true; }, 200); });
$('#fileEd').addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); saveNote(); toast(`Saved ${esc(editing)}`, 'ok'); }
  if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input')); }
  if (e.key === 'Enter' && !$('#linkSuggest').hidden) { const f = $('#linkSuggest button'); if (f) { e.preventDefault(); f.click(); } }
});
addEventListener('pagehide', flushSave); document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
$('#btnFileCopy').onclick = e => copyText($('#fileEd').value, e.currentTarget);
let delArmed = false;
$('#btnFileDel').onclick = () => {
  if (!editing) return;
  if (!delArmed) { delArmed = true; $('#btnFileDel').textContent = 'Confirm delete'; $('#btnFileDel').style.color = 'var(--rd)'; return; }
  clearTimeout(saveT); saveT = null; vfs.rm(editing, true); toast(`Deleted ${esc(editing)}`);
  editing = selPath = null; $('#fileEd').value = ''; delArmed = false; $('#btnFileDel').textContent = 'Delete'; $('#btnFileDel').style.color = '';
  noteBack();
};
vfs.listeners.add(() => {
  renderTreeSoon();
  if (!editing) return;
  if (!vfs.isFile(editing)) { if (!$('[data-panel="file"]').hidden) { toast(`${esc(editing)} was removed`); editing = null; noteBack(); } return; }
  if (document.activeElement !== $('#fileEd') && !saveT) { const t = vfs.read(editing); if (t !== $('#fileEd').value) { $('#fileEd').value = t; if ($('#noteBody').dataset.mode !== 'edit') renderNotePreview(); } }
  clearTimeout(linksT); linksT = setTimeout(renderNoteLinks, 200);
});
let linksT;
function noteBack() {
  flushSave();
  while (noteHist.length) { const p = noteHist.pop(); if (vfs.isFile(p)) return openFile(p, { noHist: true }); }
  setTab('files');
}

/* ---------- links panel ---------- */
function linkContext(src, target) {
  let text = ''; try { text = vfs.read(src); } catch { return ''; }
  text = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '');
  for (const raw of text.split('\n')) {
    const line = raw.replace(/`[^`\n]*`/g, '');
    for (const m of line.matchAll(WIKI_RE)) if (resolveNote(m[1], src) === target) return line.trim();
    if (line.toLowerCase().includes(vfs.base(target).toLowerCase()) && /\]\(/.test(line)) return line.trim();
  }
  return '';
}
function renderNoteLinks() {
  if (!editing || !isNote(editing)) { $('#btnLinks').hidden = true; return; }
  const idx = vaultIndex(); const back = [...(idx.back.get(editing) || [])].sort(), out = [...(idx.out.get(editing) || [])].sort(), miss = [...(idx.missing.get(editing) || [])].sort();
  $('#btnLinks').hidden = false; $('#btnLinks').innerHTML = `Threads <span class="lk-badge">↙${back.length}</span> <span class="lk-badge out">↗${out.length}</span>`;
  const item = (p, ctx) => `<button class="link-item" data-p="${esc(p)}"><span class="text-yl">${esc(noteName(p))}</span>${ctx ? `<span class="text-[12px] text-dim leading-snug" style="display:block;margin-top:2px">${esc(ctx.slice(0, 160))}</span>` : ''}</button>`;
  $('#linksPanel').innerHTML =
    `<div class="lbl">Backlinks · ${back.length}</div>${back.map(p => item(p, linkContext(p, editing))).join('') || '<div class="text-xs text-dim py-1">No threads lead here yet.</div>'}` +
    `<div class="lbl mt-3">Outgoing · ${out.length}</div>${out.map(p => item(p)).join('') || '<div class="text-xs text-dim py-1">No threads. Type [[ in the editor to add one.</div>'}` +
    (miss.length ? `<div class="lbl mt-3" style="color:var(--rd)">Unresolved · ${miss.length}</div>${miss.map(m => `<button class="link-item" data-create="${esc(m)}"><span style="color:var(--rd)">${esc(m)}</span> <span class="text-[11px] text-dim">tap to create</span></button>`).join('')}` : '') +
    (noteTags(editing).length ? `<div class="lbl mt-3">Sigils</div><div class="flex flex-wrap gap-1 py-1">${noteTags(editing).map(t => `<a href="#" class="tag-chip" data-tag="${esc(t)}">#${esc(t)}</a>`).join('')}</div>` : '');
}
$('#btnLinks').onclick = () => { const p = $('#linksPanel'); p.hidden = !p.hidden; if (!p.hidden) renderNoteLinks(); };
$('#linksPanel').addEventListener('click', e => {
  const i = e.target.closest('[data-p]'); if (i) return openFile(i.dataset.p);
  const c = e.target.closest('[data-create]'); if (c) createNoteFromLink(c.dataset.create, editing);
});

