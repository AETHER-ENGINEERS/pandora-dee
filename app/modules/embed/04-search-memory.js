/* ---------- search: FTS5 + vec0, fused ---------- */
const vmemFtsQuery = q => { const t = [...new Set(bm25Tokens(q))].slice(0, 24); return t.length ? t.map(x => '"' + x.replace(/"/g, '') + '"*').join(' OR ') : ''; };
async function vmemSearch(query, { colls = ['memory', 'journal'], k = 8, mode = 'hybrid', sync = true } = {}) {
  await vmemOpen();
  if (!colls) colls = ((await vmemCall('sql', { sql: 'SELECT DISTINCT coll FROM chunks' }))[0]?.values || []).map(r => r[0]).filter(c => c !== 'skills' && c !== 'chats');
  if (!colls.length) return { hits: [], note: 'the index is empty' };
  if (sync) { try { await vmemSync(); } catch (e) { vmemS.error = e.message; } }
  query = String(query || '').trim(); if (!query) return { hits: [], note: 'empty query' };
  const N = Math.max(30, k * 6), inList = colls.map(() => '?').join(',');
  let note = '', fr = new Map(), vr = new Map(), dist = new Map();
  if (mode !== 'semantic') {
    const fq = vmemFtsQuery(query);
    if (fq) {
      const rows = (await vmemCall('sql', { sql: `SELECT fts.rowid FROM fts JOIN chunks c ON c.id = fts.rowid WHERE fts MATCH ? AND c.coll IN (${inList}) ORDER BY fts.rank LIMIT ?`, params: [fq, ...colls, N] }))[0]?.values || [];
      rows.forEach((r, i) => fr.set(r[0], i + 1));
    }
  }
  if (mode !== 'keyword' && vmemS.dim) {
    try {
      const [qv] = await ollamaEmbed([query], 'query');
      if (qv.length !== vmemS.dim) throw new Error(`the embedding model now returns ${qv.length} numbers per text, the index has ${vmemS.dim}: rebuild the index`);
      for (const c of colls) {
        const rows = (await vmemCall('sql', { sql: 'SELECT rowid, distance FROM vec WHERE embedding MATCH ? AND k = ? AND coll = ?', params: [vmemBlob(qv), N, c] }))[0]?.values || [];
        rows.forEach(r => dist.set(r[0], r[1]));
      }
      [...dist.entries()].sort((a, b) => a[1] - b[1]).forEach(([id], i) => vr.set(id, i + 1));
    } catch (e) { note = `keyword search only (${e.message})`; if (mode === 'semantic') throw e; }
  } else if (mode !== 'keyword' && !vmemS.dim) note = 'keyword search only (nothing is embedded yet: ' + (vmemS.error || 'run the embeddings status action') + ')';
  const score = new Map();
  for (const [id, r] of fr) score.set(id, (score.get(id) || 0) + 1 / (VMEM_RRF + r));
  for (const [id, r] of vr) score.set(id, (score.get(id) || 0) + 1 / (VMEM_RRF + r));
  const ids = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(e => e[0]); if (!ids.length) return { hits: [], note };
  const rows = (await vmemCall('sql', { sql: `SELECT id, coll, src, head, text FROM chunks WHERE id IN (${ids.map(() => '?').join(',')})`, params: ids }))[0]?.values || [];
  const byId = new Map(rows.map(r => [r[0], { id: r[0], coll: r[1], src: r[2], head: r[3], text: r[4] }]));
  const hits = ids.map(id => { const h = byId.get(id); return h && { ...h, score: score.get(id), distance: dist.has(id) ? dist.get(id) : null, kw: fr.get(id) || 0, sem: vr.get(id) || 0 }; }).filter(Boolean);
  return { hits, note };
}
async function vmemAdd(coll, text, src = '', head = '') {
  await vmemOpen(); text = String(text || '').trim(); if (!text) throw new Error('add needs text');
  const hash = vmemHash(head + '\u0001' + text);
  const dup = (await vmemCall('sql', { sql: 'SELECT id FROM chunks WHERE coll = ? AND hash = ?', params: [coll, hash] }))[0]?.values?.[0];
  if (dup) return { id: dup[0], added: false };
  await vmemCall('tx', { stmts: [['INSERT INTO chunks(coll, src, head, text, hash, ts) VALUES (?, ?, ?, ?, ?, ?)', [coll, src, head, text, hash, Date.now()]], ['INSERT INTO fts(rowid, text) VALUES (last_insert_rowid(), ?)', [text]]] });
  const id = (await vmemCall('sql', { sql: 'SELECT max(id) FROM chunks' }))[0].values[0][0]; vmemS.dirty = true;
  let err = ''; try { await vmemEmbedPending(); } catch (e) { err = e.message; vmemS.error = e.message; }
  await vmemPersist(); return { id, added: true, error: err };
}
async function vmemRemove({ id, coll, src }) {
  await vmemOpen();
  const where = id ? ['id = ?', [id]] : src ? ['src = ?' + (coll ? ' AND coll = ?' : ''), coll ? [src, coll] : [src]] : coll ? ['coll = ?', [coll]] : null;
  if (!where) throw new Error('remove needs an id, a source or a collection');
  const ids = ((await vmemCall('sql', { sql: `SELECT id FROM chunks WHERE ${where[0]}`, params: where[1] }))[0]?.values || []).map(r => r[0]);
  const stmts = []; for (const i of ids) { stmts.push(['DELETE FROM fts WHERE rowid = ?', [i]], ['DELETE FROM chunks WHERE id = ?', [i]]); if (vmemS.dim) stmts.push(['DELETE FROM vec WHERE rowid = ?', [i]]); }
  for (let i = 0; i < stmts.length; i += 400) await vmemCall('tx', { stmts: stmts.slice(i, i + 400) });
  vmemS.dirty = true; await vmemPersist(); return ids.length;
}
// throw the whole index away and build it again (after changing the embedding model)
async function vmemRebuild(progress) {
  await vmemOpen();
  // memory, journal and notes are rebuilt from the files; Pandora's own collections keep their text and are embedded again
  await vmemCall('tx', { stmts: [
    ["DELETE FROM fts WHERE rowid IN (SELECT id FROM chunks WHERE coll IN ('memory','journal','notes'))"],
    ["DELETE FROM chunks WHERE coll IN ('memory','journal','notes')"], ['UPDATE chunks SET emb = 0'], ['DROP TABLE IF EXISTS vec'], ["DELETE FROM meta WHERE k IN ('dim','model')"]] });
  vmemS.dim = 0; vmemS.model = ''; vmemS.dirty = true;
  return vmemSync({ notes: !!S.embedNotes, progress });
}
async function vmemCompare(a, b) {
  const [x, y] = await ollamaEmbed([a, b], 'document'); let d = 0; for (let i = 0; i < x.length; i++) d += x[i] * y[i]; return d;
}

/* ---------- memory that uses it ---------- */
// ranked memory lines for the prompt: computed before each turn (the prompt builder itself is synchronous)
let vmemCtx = { q: '', hits: null };
// Recall from the journal: before each turn, the few journal entries from earlier days closest to what was just said, so
// she remembers without having to think of searching (S.journalRecall, on unless switched off; needs embeddings).
let jRecall = { q: '', hits: [] };
async function journalPrefetch() {
  if (!S.memoryOn || S.journalRecall === false || S.embedOn === false) { jRecall = { q: '', hits: [] }; return; }
  const q = memoryQuery(); if (!q.trim() || jRecall.q === q) return;
  try {
    const recent = new Set([...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort().slice(-2));   // already in the window
    const r = await Promise.race([vmemSearch(q, { colls: ['journal'], k: 6, mode: 'hybrid', sync: false }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]);
    jRecall = { q, hits: r.hits.filter(h => !recent.has(h.src) && (h.kw || (h.distance !== null && h.distance < 0.55))).slice(0, 3) };
  } catch { jRecall = { q, hits: [] }; }
}
async function memoryPrefetch() {
  await journalPrefetch();
  if (!S.memoryOn || !S.memoryRag || S.embedOn === false) { vmemCtx = { q: '', hits: null }; return; }
  const q = memoryQuery(); if (!q.trim() || vmemCtx.q === q) return;
  try {
    const K = Math.max(1, Math.min(30, +S.memoryRagK || 8));
    const r = await Promise.race([vmemSearch(q, { colls: ['memory'], k: K, mode: 'hybrid', sync: true }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
    // keep a hit when it matched keywords, or is close in meaning (cosine distance under 0.6)
    vmemCtx = { q, hits: r.hits.filter(h => h.kw || (h.distance !== null && h.distance < 0.6)), total: memoryLines().length, sem: !r.note };
  } catch (e) { vmemCtx = { q: '', hits: null }; }
}
async function memorySearchHybrid(query, limit = 10) {
  const r = await vmemSearch(query, { colls: ['memory', 'journal'], k: limit, mode: 'hybrid' });
  if (!r.hits.length) return { text: '', note: r.note };
  const text = r.hits.map(h => `${h.coll === 'memory' ? 'memory' : 'journal'}${h.head ? ' · ' + h.head : ''}: ${h.text.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
  return { text, note: r.note };
}

