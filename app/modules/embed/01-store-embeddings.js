/* =====================================================================
   VECTOR MEMORY — embeddings from Ollama, stored with sqlite-vec, searched together with SQLite FTS5.
   - Pandora's embedded SQLite (see sqlite_glue.js) has sqlite-vec 0.1.9 linked in: vec0 tables, vec_distance_*, vec_f32 …
     (also available in the sqlite3 shell, Python and node scripts).
   - /Pandora/.index/vectors.db is an ordinary SQLite file: chunks (text + source), an FTS5 index and a vec0 table.
     It is a cache: delete it and it is rebuilt from the notes.
   - Collections: "memory" (the bullets of /Pandora/Memory.md) and "journal" (one entry per chat) stay in sync by themselves,
     "notes" is the vault (Config → Embeddings → index my notes, or the embeddings tool's index action), and any other
     name is a collection Pandora fills herself with the embeddings tool.
   - Hybrid search = reciprocal rank fusion (k = 60) of the FTS5 keyword ranking and the vec0 nearest neighbours.
     Without embeddings (no model, Ollama off) it quietly falls back to keyword-only, then to the old BM25.
   - SQLite lives in a Web Worker (the browser will not instantiate a 900 KB WebAssembly module on the main thread).
   ===================================================================== */
const VMEM_DB = '/Pandora/.index/vectors.db';
const VMEM_AUTO = ['memory', 'journal'];                 // collections rebuilt from the notes (everything else is Pandora's own)
const VMEM_RRF = 60;
const vmemWorkerSrc = () => `
let S = null, db = null;
self.onmessage = (ev) => {
  const { id, op, a } = ev.data;
  try {
    let out = true;
    if (op === 'init') { S = __jvSqlite(a.module); db = new S.Database(a.bytes || undefined); out = db.exec('select vec_version(), sqlite_version()')[0].values[0]; }
    else if (op === 'sql') out = db.exec(a.sql, a.params);
    else if (op === 'tx') { db.exec('BEGIN'); try { for (const [sql, p] of a.stmts) db.exec(sql, p); db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; } }
    else if (op === 'export') { const b = db.export(); self.postMessage({ id, ok: true, out: b }, [b.buffer]); return; }
    self.postMessage({ id, ok: true, out });
  } catch (e) { self.postMessage({ id, ok: false, err: String((e && e.message) || e) }); }
};`;
const vmemS = { worker: null, ready: null, calls: new Map(), seq: 0, dim: 0, model: '', dirty: false, busy: null, last: '', syncT: null, error: '', counts: null };
function vmemCall(op, a, transfer) {
  return new Promise((ok, no) => {
    const id = ++vmemS.seq; vmemS.calls.set(id, { ok, no });
    vmemS.worker.postMessage({ id, op, a }, transfer || []);
  });
}
async function vmemOpen() {
  if (vmemS.ready) return vmemS.ready;
  vmemS.ready = (async () => {
    const module = await sqliteModule();
    const url = URL.createObjectURL(new Blob([__jvSqlite.toString(), '\n', vmemWorkerSrc()], { type: 'text/javascript' }));
    vmemS.worker = new Worker(url);
    vmemS.worker.onmessage = e => { const c = vmemS.calls.get(e.data.id); if (!c) return; vmemS.calls.delete(e.data.id); e.data.ok ? c.ok(e.data.out) : c.no(new Error(e.data.err)); };
    vmemS.worker.onerror = e => { e.preventDefault?.(); for (const c of vmemS.calls.values()) c.no(new Error(e.message || 'worker error')); vmemS.calls.clear(); vmemS.ready = null; };
    let bytes = null; try { if (vfs.isFile(VMEM_DB)) { bytes = vfs.readBytes(VMEM_DB); if (!isSqliteBytes(bytes)) bytes = null; } } catch { bytes = null; }
    try { await vmemCall('init', { module, bytes }); } catch (e) { if (!bytes) throw e; await vmemCall('init', { module, bytes: null }); }   // a damaged cache is simply rebuilt
    await vmemCall('tx', { stmts: [
      ['CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)'],
      ['CREATE TABLE IF NOT EXISTS chunks(id INTEGER PRIMARY KEY, coll TEXT NOT NULL, src TEXT NOT NULL DEFAULT \'\', head TEXT NOT NULL DEFAULT \'\', text TEXT NOT NULL, hash TEXT NOT NULL, ts INTEGER NOT NULL DEFAULT 0, emb INTEGER NOT NULL DEFAULT 0)'],
      ['CREATE INDEX IF NOT EXISTS chunks_src ON chunks(coll, src)'],
      ['CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(text, tokenize=\'porter unicode61\')'],
    ] });
    const m = Object.fromEntries((await vmemCall('sql', { sql: 'SELECT k, v FROM meta' }))[0]?.values || []);
    vmemS.dim = +m.dim || 0; vmemS.model = m.model || '';
  })().catch(e => { vmemS.ready = null; throw e; });
  return vmemS.ready;
}
async function vmemPersist() {
  if (!vmemS.dirty) return; vmemS.dirty = false;
  try { const b = await vmemCall('export'); vfs.write(VMEM_DB, b, { mkdirs: true }); } catch (e) { vmemS.dirty = true; console.warn('vector index not saved', e); }
}
const vmemHash = s => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + s.length.toString(36); };
const vmemBlob = f => new Uint8Array(f.buffer, f.byteOffset, f.byteLength);

/* ---------- embeddings from Ollama ---------- */
const embedBase = () => String(S.embedHost || S.host || DEFAULTS.host).replace(/\/+$/, '');
const embedModel = () => String(S.embedModel || 'nomic-embed-text').trim();
function embedPrefix(kind) {            // nomic-embed-text was trained with task prefixes
  return /nomic-embed/i.test(embedModel()) ? (kind === 'query' ? 'search_query: ' : 'search_document: ') : '';
}
async function ollamaEmbed(texts, kind = 'document') {
  const model = embedModel(), headers = { 'Content-Type': 'application/json' }; if (S.embedKey) headers.Authorization = 'Bearer ' + S.embedKey;
  const pre = embedPrefix(kind), input = texts.map(t => pre + String(t).slice(0, 6000));
  let r;
  try { r = await fetch(embedBase() + '/api/embed', { method: 'POST', headers, body: JSON.stringify({ model, input, truncate: true }) }); }
  catch (e) { throw new Error(`could not reach Ollama at ${embedBase()} for embeddings (is it running with OLLAMA_ORIGINS="*"?)`); }
  let vecs = null;
  if (r.ok) vecs = (await r.json()).embeddings;
  else if (r.status === 404) {
    let msg = ''; try { msg = (await r.clone().json()).error || ''; } catch {}
    if (/not found/i.test(msg) && /model/i.test(msg)) throw new Error(`the embedding model "${model}" is not installed on ${embedBase()}. Run: ollama pull ${model}`);
    vecs = []; for (const t of input) {   // Ollama older than 0.3: one text per request
      const r2 = await fetch(embedBase() + '/api/embeddings', { method: 'POST', headers, body: JSON.stringify({ model, prompt: t }) });
      if (!r2.ok) throw new Error(`embeddings failed (HTTP ${r2.status})`); vecs.push((await r2.json()).embedding);
    }
  } else { let msg = ''; try { msg = (await r.json()).error || ''; } catch {} throw new Error(`embeddings failed (HTTP ${r.status}${msg ? ': ' + msg : ''})`); }
  if (!Array.isArray(vecs) || vecs.length !== texts.length || !vecs.every(v => Array.isArray(v) && v.length)) throw new Error('Ollama returned no embeddings (is "' + model + '" an embedding model?)');
  return vecs.map(v => { const f = Float32Array.from(v); let n = 0; for (const x of f) n += x * x; n = Math.sqrt(n) || 1; for (let i = 0; i < f.length; i++) f[i] /= n; return f; });   // unit length: cosine = dot
}
async function vmemEnsureDim(dim) {      // (re)create the vec0 table when the model or its size changed
  if (vmemS.dim === dim && vmemS.model === embedModel()) return;
  await vmemCall('tx', { stmts: [
    ['DROP TABLE IF EXISTS vec'],
    [`CREATE VIRTUAL TABLE vec USING vec0(coll text partition key, embedding float[${dim | 0}] distance_metric=cosine)`],
    ['UPDATE chunks SET emb = 0'],
    ["INSERT OR REPLACE INTO meta(k, v) VALUES('dim', ?), ('model', ?)", [String(dim), embedModel()]],
  ] });
  vmemS.dim = dim; vmemS.model = embedModel(); vmemS.dirty = true;
}
