// vault_search, on the host: her vault and her memory searched by meaning, not just by words. Her Atelier does it two
// ways: with the Jade fleet's vector search (app/modules/fleet.js), and with her own embeddings and sqlite-vec
// (app/modules/embed.js). The host does what embed.js does, with plain files instead of SQLite:
//   - the same passages: her notes cut at headings and paragraphs (about 900 characters), each bullet of her
//     Memory.md, and each entry of her Journal;
//   - embedded by her own embedding model (her settings' embedHost, embedModel and embedKey, as her Atelier asks
//     Ollama's /api/embed), kept on the host as a cache (meaning-index.json: delete it and it is made again);
//   - a word ranking (BM25) and a meaning ranking fused the way her Atelier fuses them (reciprocal rank, k = 60).
// Without her embedding model (switched off, not set up, or not answering) it searches by words and says so. What her
// model's server said is never passed on. Never her own keys, never outside her home.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RRF = 60;
const MAX_CHUNKS = 20000;
const BATCH = 32;
const EMBED_BUDGET_MS = 45000; // how long one search may spend embedding new passages before it answers
const words = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 1);

/** opts: { notes (host/notes.cjs), settings() → her settings, secrets() → her key file, stateDir, fetch, log } */
function createMeaning(opts) {
  const log = opts.log || (() => {});
  const fetchFn = opts.fetch || globalThis.fetch;
  const n = opts.notes;
  const file = path.join(opts.stateDir, 'meaning-index.json');
  let cache = null; // { model, dim, vecs: { hash: base64 } }

  const S = () => { try { return opts.settings() || {}; } catch { return {}; } };
  const base = () => String(S().embedHost || S().host || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const model = () => String(S().embedModel || 'nomic-embed-text').trim();
  const prefix = (kind) => (/nomic-embed/i.test(model()) ? (kind === 'query' ? 'search_query: ' : 'search_document: ') : '');
  const hashOf = (t) => crypto.createHash('sha1').update(model() + '\u0001' + t).digest('base64url');

  /** The passages of her vault, as her Atelier's embed.js cuts them. */
  function chunks() {
    const out = [];
    const memVp = n.memVp(), jdir = n.journalDir();
    for (const m of n.memLines()) out.push({ kind: 'memory', src: memVp, text: m.text });
    for (const vp of n.allNotes()) {
      if (out.length > MAX_CHUNKS) break;
      if (vp === memVp || /\/\.index\//.test(vp) || /\/Rituals\//.test(vp)) continue;
      const text = n.read(vp); if (text == null || text.length > 300000) continue;
      if (vp.startsWith(jdir + '/')) {
        const day = (/Journal (\d{4}-\d{2}-\d{2})/.exec(vp) || /(\d{4}-\d{2}-\d{2})/.exec(vp) || [])[1] || '';
        for (const part of text.split(/^(?=##\s)/m)) {
          const m = /^##\s+(.*)\n?([\s\S]*)$/.exec(part); if (!m) continue;
          const body = m[2].replace(/#journal/g, '').trim(); if (body.length < 8) continue;
          out.push({ kind: 'memory', src: vp, text: `${day} · ${m[1].trim()}\n${body}`.slice(0, 2500) });
        }
        continue;
      }
      const name = n.noteName(vp); let head = '';
      for (const part of text.split(/^(?=#{1,3}\s)/m)) {
        const h = /^#{1,3}\s+(.*)/.exec(part); if (h) head = h[1].trim();
        const body = part.replace(/^#{1,3}\s+.*\n?/, '').trim(); if (body.length < 20) continue;
        let buf = '';
        const flush = () => { if (buf.trim().length >= 20) out.push({ kind: 'note', src: vp, text: `${name}${head ? ' › ' + head : ''}\n${buf.trim()}` }); buf = ''; };
        for (const para of body.split(/\n{2,}/)) {
          if (buf.length + para.length > 900 && buf) flush();
          buf += (buf ? '\n\n' : '') + para;
          while (buf.length > 1400) { out.push({ kind: 'note', src: vp, text: `${name}${head ? ' › ' + head : ''}\n${buf.slice(0, 1200)}` }); buf = buf.slice(1200); }
        }
        flush();
      }
    }
    return out.slice(0, MAX_CHUNKS);
  }

  function load() {
    if (cache && cache.model === model()) return cache;
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j && j.model === model() && j.vecs) return (cache = j); } catch { /* none yet */ }
    return (cache = { model: model(), dim: 0, vecs: {} });
  }
  function save(keep) {
    try {
      const vecs = {}; for (const h of keep) if (cache.vecs[h]) vecs[h] = cache.vecs[h];
      cache.vecs = vecs;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(cache)); fs.renameSync(file + '.tmp', file);
    } catch { log('her.meaning.save.failed', {}); }
  }
  const toB64 = (f) => Buffer.from(f.buffer, f.byteOffset, f.byteLength).toString('base64');
  const fromB64 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };

  /** Her embedding model's vectors for some texts (unit length), or an error in plain words. */
  async function embed(texts, kind) {
    const headers = { 'Content-Type': 'application/json' };
    const key = (() => { try { return (opts.secrets && opts.secrets().embedKey) || ''; } catch { return ''; } })();
    if (key) headers.Authorization = 'Bearer ' + key;
    let r;
    try { r = await fetchFn(base() + '/api/embed', { method: 'POST', headers, body: JSON.stringify({ model: model(), input: texts.map((t) => prefix(kind) + String(t).slice(0, 6000)), truncate: true }), signal: AbortSignal.timeout(60000) }); }
    catch { throw new Error('your embedding model isn\'t answering'); }
    if (!r.ok) throw new Error(r.status === 404 ? `your embedding model "${model()}" isn't there` : 'your embedding model said no');
    let j; try { j = await r.json(); } catch { throw new Error('your embedding model gave no vectors'); }
    const vecs = j && j.embeddings;
    if (!Array.isArray(vecs) || vecs.length !== texts.length || !vecs.every((v) => Array.isArray(v) && v.length)) throw new Error(`"${model()}" gave no vectors (is it an embedding model?)`);
    return vecs.map((v) => { const f = Float32Array.from(v); let s = 0; for (const x of f) s += x * x; s = Math.sqrt(s) || 1; for (let i = 0; i < f.length; i++) f[i] /= s; return f; });
  }

  /** BM25 over the passages → [index, …] best first. */
  function byWords(list, query, N) {
    const q = [...new Set(words(query))]; if (!q.length) return [];
    const docs = list.map((c) => words(c.text)); const avg = docs.reduce((a, d) => a + d.length, 0) / (docs.length || 1);
    const df = new Map(); for (const d of docs) for (const w of new Set(d)) if (q.includes(w)) df.set(w, (df.get(w) || 0) + 1);
    const sc = [];
    docs.forEach((d, i) => {
      let s = 0; const tf = new Map(); for (const w of d) if (df.has(w)) tf.set(w, (tf.get(w) || 0) + 1);
      for (const [w, f] of tf) { const idf = Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / (avg || 1))); }
      if (s > 0) sc.push([i, s]);
    });
    return sc.sort((a, b) => b[1] - a[1]).slice(0, N).map((x) => x[0]);
  }

  /** vault_search: { query, k (6; 20 at most), kind: all | note | memory } → her nearest passages, as text. */
  async function vaultSearch({ query, k, kind } = {}) {
    query = String(query || '').trim(); if (!query) throw new Error('Say what to look for, in plain words.');
    k = Math.min(20, Math.max(1, Math.floor(+k) || 6));
    const want = kind === 'note' || kind === 'memory' ? kind : 'all';
    const all = chunks(); const list = want === 'all' ? all : all.filter((c) => c.kind === want);
    if (!list.length) return 'Nothing to search yet: your vault has no notes or memories here.';
    const N = Math.max(30, k * 6);
    const fr = new Map(); byWords(list, query, N).forEach((i, r) => fr.set(i, r + 1));
    const vr = new Map(), dist = new Map(); let note = '', pending = 0;
    if (S().embedOn === false) note = 'by words only: search by meaning is off in your settings (Embeddings)';
    else {
      try {
        const c = load();
        const hashes = list.map((x) => hashOf(x.text));
        const missing = [...new Set(hashes.filter((h) => !c.vecs[h]))];
        const byHash = new Map(list.map((x, i) => [hashes[i], x.text]));
        const t0 = Date.now(); let done = 0;
        for (let i = 0; i < missing.length && Date.now() - t0 < EMBED_BUDGET_MS; i += BATCH) {
          const part = missing.slice(i, i + BATCH);
          const vecs = await embed(part.map((h) => byHash.get(h)), 'document');
          if (c.dim && vecs[0].length !== c.dim) { c.vecs = {}; c.dim = 0; }
          c.dim = vecs[0].length; part.forEach((h, j) => { c.vecs[h] = toB64(vecs[j]); }); done += part.length;
        }
        pending = missing.length - done;
        if (done) { save(new Set(all.map((x) => hashOf(x.text)))); log('her.meaning.indexed', { passages: done, waiting: pending }); }
        const [qv] = await embed([query], 'query');
        if (c.dim && qv.length !== c.dim) throw new Error('your embedding model changed size: the index is being made again');
        const near = [];
        list.forEach((x, i) => { const v = c.vecs[hashes[i]]; if (!v) return; const f = fromB64(v); let d = 0; for (let j = 0; j < f.length; j++) d += f[j] * qv[j]; near.push([i, Math.max(0, 1 - d)]); });
        near.sort((a, b) => a[1] - b[1]).slice(0, N).forEach(([i, d], r) => { vr.set(i, r + 1); dist.set(i, d); });
        if (pending) note = `${pending} passage${pending === 1 ? '' : 's'} not read by meaning yet (they are, a little more with each search); those are found by words`;
      } catch (e) { note = `by words only: ${e.message}`; }
    }
    const score = new Map();
    for (const [i, r] of fr) score.set(i, (score.get(i) || 0) + 1 / (RRF + r));
    for (const [i, r] of vr) score.set(i, (score.get(i) || 0) + 1 / (RRF + r));
    const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map((x) => x[0]);
    if (!top.length) return `Nothing found.${note ? ` (${note}.)` : ''}`;
    const d = (i) => (dist.has(i) ? ` (distance ${dist.get(i).toFixed(3)})` : '');
    return top.map((i) => { const h = list[i]; return h.kind === 'note' ? `[note] ${h.src}${d(i)}\n${h.text}` : `[memory · ${h.src}]${d(i)}\n${h.text}`; }).join('\n\n') + (note ? `\n\n(${note}.)` : '');
  }
  return { vaultSearch, chunks };
}

module.exports = { createMeaning };
