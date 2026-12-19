/* ---------- what to index ---------- */
function vmemMemoryChunks() { return memoryLines().map(m => ({ coll: 'memory', src: MEM_PATH, head: m.sec || '', text: m.text })); }
function vmemJournalChunks() {
  const out = [];
  for (const f of [...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort()) {
    const day = (/Journal (\d{4}-\d{2}-\d{2})/.exec(f) || [])[1] || '';
    for (const part of vfs.read(f).split(/^(?=##\s)/m)) {
      const m = /^##\s+(.*)\n?([\s\S]*)$/.exec(part); if (!m) continue;
      const body = m[2].replace(/#journal/g, '').trim(); if (body.length < 8) continue;
      out.push({ coll: 'journal', src: f, head: `${day} ${m[1].trim()}`.trim(), text: `${day} · ${m[1].trim()}\n${body}`.slice(0, 2500) });
    }
  }
  return out;
}
function vmemNoteChunks(prefix) {
  const out = [];
  for (const p of [...vfs.nodes.keys()].sort()) {
    if (!isNote(p) || !vfs.isFile(p)) continue;
    if (prefix && !(p === prefix || p.startsWith(prefix.replace(/\/+$/, '') + '/'))) continue;
    if (p.startsWith(JOURNAL_DIR + '/') || p === MEM_PATH || p.startsWith('/Pandora/Rituals/') || p.startsWith('/Pandora/.index/')) continue;
    const text = vfs.read(p); if (text.length > 300000) continue;
    const name = noteName(p); let head = '';
    for (const part of text.split(/^(?=#{1,3}\s)/m)) {
      const h = /^#{1,3}\s+(.*)/.exec(part); if (h) head = h[1].trim();
      const body = part.replace(/^#{1,3}\s+.*\n?/, '').trim(); if (body.length < 20) continue;
      let buf = '';
      const flush = () => { if (buf.trim().length >= 20) out.push({ coll: 'notes', src: p, head, text: `${name}${head ? ' › ' + head : ''}\n${buf.trim()}` }); buf = ''; };
      for (const para of body.split(/\n{2,}/)) { if (buf.length + para.length > 900 && buf) flush(); buf += (buf ? '\n\n' : '') + para; while (buf.length > 1400) { out.push({ coll: 'notes', src: p, head, text: `${name}${head ? ' › ' + head : ''}\n${buf.slice(0, 1200)}` }); buf = buf.slice(1200); } }
      flush();
    }
    if (out.length > 4000) break;
  }
  return out;
}
// make the index match the notes for the given collections; returns { added, removed }
async function vmemReconcile(colls, want, srcPrefix) {
  const have = (await vmemCall('sql', { sql: `SELECT id, coll, src, hash FROM chunks WHERE coll IN (${colls.map(() => '?').join(',')})`, params: colls }))[0]?.values || [];
  const keyOf = (c, s, h) => c + '\u0001' + s + '\u0001' + h;
  const wantRows = want.map(w => ({ ...w, hash: vmemHash(w.head + '\u0001' + w.text) }));
  const wantKeys = new Map(); for (const w of wantRows) { const k = keyOf(w.coll, w.src, w.hash); wantKeys.set(k, (wantKeys.get(k) || 0) + 1); }
  const haveKeys = new Map(); for (const [id, c, s, h] of have) { const k = keyOf(c, s, h); (haveKeys.get(k) || haveKeys.set(k, []).get(k)).push(id); }
  const stmts = []; let removed = 0, added = 0;
  for (const [id, c, s, h] of have) {
    const k = keyOf(c, s, h);
    if (srcPrefix && !(s === srcPrefix || s.startsWith(srcPrefix.replace(/\/+$/, '') + '/'))) continue;
    if (!wantKeys.has(k)) { stmts.push(['DELETE FROM fts WHERE rowid = ?', [id]], ['DELETE FROM chunks WHERE id = ?', [id]]); if (vmemS.dim) stmts.push(['DELETE FROM vec WHERE rowid = ?', [id]]); removed++; }
  }
  for (const w of wantRows) {
    const k = keyOf(w.coll, w.src, w.hash); if (haveKeys.has(k)) continue;
    stmts.push(['INSERT INTO chunks(coll, src, head, text, hash, ts) VALUES (?, ?, ?, ?, ?, ?)', [w.coll, w.src, w.head, w.text, w.hash, Date.now()]], ['INSERT INTO fts(rowid, text) VALUES (last_insert_rowid(), ?)', [w.text]]);
    haveKeys.set(k, [0]); added++;
  }
  for (let i = 0; i < stmts.length; i += 400) await vmemCall('tx', { stmts: stmts.slice(i, i + 400) });
  if (stmts.length) vmemS.dirty = true;
  return { added, removed };
}
// keep memory + journal (and the notes, when switched on) in step with the files, then embed what is new
async function vmemSync({ notes = false, notesPath = '', progress } = {}) {
  if (vmemS.busy) return vmemS.busy;
  vmemS.busy = (async () => {
    await vmemOpen(); vmemS.error = '';
    const r1 = await vmemReconcile(['memory'], vmemMemoryChunks());
    const r2 = await vmemReconcile(['journal'], vmemJournalChunks());
    const rSk = await vmemReconcile(['skills'], typeof vmemSkillChunks === 'function' ? vmemSkillChunks() : []);
    let r3 = { added: 0, removed: 0 };
    if (notes || S.embedNotes) r3 = await vmemReconcile(['notes'], vmemNoteChunks(notes === true ? notesPath : ''), notes === true ? notesPath : '');
    let embedded = 0;
    try { embedded = await vmemEmbedPending(progress); } catch (e) { vmemS.error = e.message; }
    await vmemPersist();
    return { added: r1.added + r2.added + r3.added + rSk.added, removed: r1.removed + r2.removed + r3.removed + rSk.removed, embedded, error: vmemS.error };
  })().finally(() => { vmemS.busy = null; });
  return vmemS.busy;
}
function vmemSyncSoon() {
  vmemCtx = { q: '', hits: null };       // what was ranked for the prompt may be out of date now
  if (!S.memoryOn || S.embedOn === false) return;
  clearTimeout(vmemS.syncT);
  vmemS.syncT = setTimeout(() => { vmemSync().catch(e => { vmemS.error = e.message; console.warn('vector sync failed', e); }); }, 3000);
}
async function vmemStatus() {
  await vmemOpen();
  const rows = (await vmemCall('sql', { sql: 'SELECT coll, count(*), sum(emb) FROM chunks GROUP BY coll ORDER BY coll' }))[0]?.values || [];
  const ver = (await vmemCall('sql', { sql: 'select vec_version(), sqlite_version()' }))[0].values[0];
  return { sqlite: ver[1], vec: ver[0], model: vmemS.model || embedModel(), dim: vmemS.dim, host: embedBase(), collections: rows.map(r => ({ name: r[0], chunks: r[1], embedded: r[2] || 0 })), error: vmemS.error };
}

