// Her `embeddings` tool on the host (host/PARITY.md): her own collections, searched by meaning, in sqlite-vec, as in her
// Atelier. The very code her Atelier runs, its VECTOR MEMORY section (her built page, from its VECTOR MEMORY heading to
// the next, or app/modules/embed.js without a built page), loaded unchanged into a Node sandbox over her real files
// (host/vault_fs.cjs), with her Atelier's own SQLite (app/modules/sqlite_glue.js + app/vendor/sqlite3.min.wasm: SQLite
// 3.53 with sqlite-vec linked in) in this process instead of a Web Worker.
//
// So the index is the same file her Atelier keeps, in her vault (/Pandora/.index/vectors.db): "memory" and "journal"
// kept in step with her files, "notes" after the index action, and any collection she fills herself. Her Atelier and
// the host read and write the one file; when it changes under the host (a window wrote it), the host opens it again.
//
// Beside vault_search (host/meaning.cjs), which stays as it is: that one ranks her notes and memories for a question;
// this one is her own store, with her collections, the add/index/remove/compare actions and her status.
//
// Her embedding model is her settings' (embedOn, embedModel, embedHost) with her embedKey from her key file (never
// shown, never logged). What her model's server says when it refuses stays on the host: her tool learns only the HTTP
// status, or that the model isn't installed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createVaultFs } = require('./vault_fs.cjs');

const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const MODULES = path.join(__dirname, '..', 'app', 'modules');
const SQ_WASM = path.join(__dirname, '..', 'app', 'vendor', 'sqlite3.min.wasm');
const HEAD = '/* =====================================================================\n   ';

/** Her Atelier's VECTOR MEMORY code: from her built page when it has it, else app/modules/embed.js. → { src, from } */
function embedSource(page) {
  let text = null; try { text = fs.readFileSync(page || PAGE, 'utf8').replace(/\r\n/g, '\n'); } catch { text = null; }
  if (text) {
    const i = text.indexOf(HEAD + 'VECTOR MEMORY'), j = i < 0 ? -1 : text.indexOf(HEAD, i + HEAD.length);
    if (i >= 0 && j > i) return { src: text.slice(i, j), from: 'page' };
  }
  try { return { src: fs.readFileSync(path.join(MODULES, 'embed.js'), 'utf8').replace(/\r\n/g, '\n'), from: 'module' }; } catch { return null; }
}
/** her Atelier's word ranking pieces the code uses (bm25Tokens and its stop words), from her memory module */
function bm25Source() {
  const m = fs.readFileSync(path.join(MODULES, 'memory.js'), 'utf8').replace(/\r\n/g, '\n');
  const stop = /^const BM25_STOP = .*$/m.exec(m), fn = /^function bm25Tokens\([\s\S]*?\n\}\n/m.exec(m);
  if (!stop || !fn) throw new Error('her memory module has no word ranking');
  return stop[0] + '\n' + fn[0];
}

/** The embeddings tool's definition, as her Atelier gives it to her model. */
const DEF = {
  type: 'function',
  function: {
    name: 'embeddings',
    description: 'Semantic search and storage on sqlite-vec, with embeddings from Ollama. Collections: "memory" and "journal" (kept in step automatically), "notes" (the vault, after the index action) and any collection name you choose for your own text. search: the closest texts to a query; mode hybrid (default: meaning + keywords, fused), semantic or keyword; collection limits it (default: all). add: store text (or texts) in a collection of your own so you can find it by meaning later. index: embed the vault\'s notes (optional path = a folder). remove: delete by id, source or whole collection. compare: cosine similarity of two texts (a, b). status: model, sizes, problems. For facts about the user use the memory tool; use this for research, snippets, documents and anything you want to search by meaning.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['search', 'add', 'index', 'remove', 'compare', 'status'] },
        query: { type: 'string' }, collection: { type: 'string' }, mode: { type: 'string', enum: ['hybrid', 'semantic', 'keyword'] },
        k: { type: 'number' }, text: { type: 'string' }, texts: { type: 'array', items: { type: 'string' } },
        source: { type: 'string' }, head: { type: 'string' }, path: { type: 'string' }, id: { type: 'number' },
        a: { type: 'string' }, b: { type: 'string' },
      },
      required: ['action'],
    },
  },
};

/**
 * opts: { root, notes (host/notes.cjs), settings() → her settings, secrets() → her key file, isHers(vp),
 *         mayWrite() → reason | null, page, fetch, log }
 * → null when neither her page nor her Atelier's module has the code; else { def, run(args), status(), from }
 */
function createEmbeddings(opts) {
  const got = embedSource(opts.page);
  if (!got) return null;
  const log = opts.log || (() => {});
  const fetchFn = opts.fetch || globalThis.fetch;
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const n = opts.notes;
  const S = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const embedKey = () => { try { return (opts.secrets && opts.secrets().embedKey) || ''; } catch { return ''; } };

  // her SQLite, as her Atelier builds it into its worker: the glue's own source, so the "worker" runs what hers does
  const glueSrc = fs.readFileSync(path.join(MODULES, 'sqlite_glue.js'), 'utf8');
  const glue = new Function(glueSrc + '\n;return __jvSqlite;')();
  let wasm = null; const sqliteModule = async () => (wasm ||= new WebAssembly.Module(fs.readFileSync(SQ_WASM)));

  // a Worker stand-in: the worker's own source, run here in this process (the page wants SQLite off its main thread;
  // the host has no screen to keep smooth), answering each message on the next turn of the loop as a worker does
  class Blob { constructor(parts) { this.text = (parts || []).join(''); } }
  const URLs = { createObjectURL: (b) => b.text, revokeObjectURL: () => {} };
  class Worker {
    constructor(src) {
      const scope = { postMessage: (data) => setImmediate(() => { if (this.onmessage) this.onmessage({ data }); }) };
      new Function('self', String(src))(scope);
      this.scope = scope; this.onmessage = null; this.onerror = null;
    }
    postMessage(data) { setImmediate(() => { try { this.scope.onmessage({ data }); } catch (e) { if (this.onerror) this.onerror({ message: String((e && e.message) || e), preventDefault() {} }); } }); }
    terminate() {}
  }
  // Ollama's /api/embed for her code: her key added here, and what the server says when it refuses kept here
  const herFetch = async (url, init = {}) => {
    const headers = { ...(init.headers || {}) }; delete headers.Authorization; const key = embedKey(); if (key) headers.Authorization = 'Bearer ' + key;
    const r = await fetchFn(url, { ...init, headers, signal: AbortSignal.timeout(120000) });
    if (r.ok) return r;
    let said = ''; try { said = await r.text(); } catch { said = ''; }
    const kept = /model/i.test(said) && /not found/i.test(said) ? JSON.stringify({ error: 'model not found' }) : '{}';
    log('her.embeddings.refused', { status: r.status });
    return new Response(kept, { status: r.status, headers: { 'Content-Type': 'application/json' } });
  };

  const noop = () => {};
  const QUIET = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : QUIET), apply: () => QUIET, set: () => true, construct: () => QUIET });
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    setTimeout, clearTimeout, Promise, Date, Math, JSON, Map, Set, Array, Object, String, Number, Error,
    // the host's own typed arrays, so what her code makes is what her SQLite takes
    Uint8Array, Float32Array, ArrayBuffer, DataView, WebAssembly, TextEncoder, TextDecoder,
    performance: globalThis.performance, Response,
    fetch: herFetch, Blob, URL: URLs, Worker, sqliteModule,
    __jvSqlite: glue,
    isSqliteBytes: (b) => !!(b && b.length >= 16 && Buffer.from(b.subarray(0, 15)).toString('latin1') === 'SQLite format 3'),
    vfs, document: QUIET, innerWidth: 0, toast: noop,
    isNote: (p) => /\.(md|markdown)$/i.test(p), noteName: (p) => vfs.base(p).replace(/\.(md|markdown)$/i, ''),
    memoryLines: () => (n ? n.memLines() : []),
    get MEM_PATH() { return n ? vfs.norm(n.memVp()) : '/Pandora/Memory.md'; },
    get JOURNAL_DIR() { return n ? vfs.norm(n.journalDir()) : '/Pandora/Journal'; },
    DEFAULTS: { host: 'http://127.0.0.1:11434' },
  };
  ctx.globalThis = ctx;
  // her settings as her code reads them (her embedKey stays out: the fetch above adds it)
  Object.defineProperty(ctx, 'S', { get: () => ({ memoryOn: true, ...S(), embedKey: '' }), enumerable: true });
  vm.createContext(ctx);
  vm.runInContext(`${bm25Source()}\n${got.src}\n;globalThis.__EM = { embeddingsTool, vmemStatus, vmemS, VMEM_DB };`, ctx, { filename: 'her-embeddings.js' });
  const E = ctx.__EM;

  // the index file changed under the host (her Atelier wrote it) while the host has nothing unsaved: open it again
  let seen = null;
  const mtime = () => { try { return vfs.stat(E.VMEM_DB).mtime; } catch { return 0; } };
  function freshen() {
    vfs.changed();
    const m = mtime();
    if (seen !== null && m !== seen && !E.vmemS.dirty && !E.vmemS.busy && !E.vmemS.embedding) {
      E.vmemS.ready = null; E.vmemS.worker = null; E.vmemS.dim = 0; E.vmemS.model = '';
      log('her.embeddings.reopened', {});
    }
  }

  /** The tool: her Atelier's embeddingsTool, its words as they are. */
  async function run(args) {
    freshen();
    try { return await E.embeddingsTool(args || {}); }
    finally { seen = mtime(); }
  }
  return { def: DEF, run, status: async () => { freshen(); try { return await E.vmemStatus(); } finally { seen = mtime(); } }, from: got.from, file: E.VMEM_DB };
}

module.exports = { createEmbeddings, embedSource, DEF };
