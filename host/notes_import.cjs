// Notes from other apps into her vault, from her windows (host/PARITY.md, "Around her tools"): the very importer her
// Atelier runs (app/modules/notes_import.js: Google Keep's Takeout, Samsung Notes' Word and text files, Apple Notes'
// iCloud copy, and .md, .txt, .html and .docx from anywhere), taken from her built page (its IMPORT FROM NOTES APPS
// section) and loaded unchanged into a Node sandbox over her real files (host/vault_fs.cjs: never outside her home,
// never one of her keys, every change asking the host first). The host has no browser, so the page's DOMParser is the
// host's own small one (host/mini_dom.cjs), and a .zip is opened here.
//
//   POST /host/vault/import { files: [{ name, data }] }   data: the file's bytes, base64; 32 MB in all at most
//        → { leaves, trashed, skipped: [why…], into: [folders], apps: [names], report }   report: the report note's path
//
// Everything lands in /Imported/<where it came from>/, beside a short report, as in her Atelier. PDFs are read in her
// Atelier for now (it has a PDF reader; the host doesn't yet): on the host a .pdf is left out, and the report says so.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { createVaultFs } = require('./vault_fs.cjs');
const { DOMParser } = require('./mini_dom.cjs');

const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const H = (title) => '/* =====================================================================\n   ' + title;
const MAX_ALL = 32 * 1024 * 1024;
const MAX_ENTRIES = 5000;

/** The importer's code, as her built page has it (null: an older page, or none built). */
function pageSource(file) {
  let t; try { t = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { return null; }
  const i = t.indexOf(H('IMPORT FROM NOTES APPS')); if (i < 0) return null;
  const j = t.indexOf('/* =====================================================================\n', i + 10); if (j < 0) return null;
  return t.slice(i, j);
}

/** A .zip's files, by name, as her Atelier's unzip gives them (stored or deflated; no more than one import's worth). */
function unzip(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16); const out = {}; let total = 0;
  if (n > MAX_ENTRIES) throw new Error(`more than ${MAX_ENTRIES} files in one zip`);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('broken zip directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8'); p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    total += usize; if (total > 4 * MAX_ALL) throw new Error('the zip unpacks to more than one import can take');
    const ds = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28); const raw = buf.subarray(ds, ds + csize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) + 1024 }) : null;
    if (!data) throw new Error('a compression this importer doesn\'t know');
    out[name.replace(/^\.?\//, '')] = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return out;
}

/** opts: { root, isHers(vp), mayWrite() → reason | null, page (her built page), log } → null without her page's importer */
function createNotesImport(opts) {
  const log = opts.log || (() => {});
  const src = pageSource(opts.page || PAGE);
  if (!src) return null;
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const noop = () => {};
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    Promise, Date, Math, JSON, Map, Set, Array, Object, String, Number, RegExp, Error, Uint8Array, TextDecoder, TextEncoder,
    atob, btoa, encodeURI, encodeURIComponent, decodeURIComponent,
    vfs, DOMParser,
    unzip: async (bytes) => unzip(bytes),
    pdfText: async () => { throw new Error('PDFs are read in her Atelier for now (the host has no PDF reader yet): import it there'); },
    // her Atelier's embedRef (img.js): the file's name when it's the only one by that name, else its path
    embedRef: (p) => { const b = vfs.base(p); let n = 0; for (const [q, x] of vfs.nodes) if (!x.dir && vfs.base(q) === b) n++; return n > 1 ? p : b; },
    openDirs: new Set(), ls: { get: (k, d) => d, set: noop }, renderTree: noop, toast: noop, esc: (s) => String(s),
    uploadFiles: async () => { throw new Error('on the host, every file goes through the importer'); },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${src}\n;globalThis.__IMP = { importNotes, IMPORT_ROOT };`, ctx, { filename: 'her-notes-import.js' });
  const I = ctx.__IMP;
  const fail = (status, error) => Object.assign(new Error(error), { status });
  let busy = false;

  /** files: [{ name, bytes (Uint8Array | Buffer) }] → what came in */
  async function importFiles(files) {
    if (!Array.isArray(files) || !files.length) throw fail(400, 'Send the files to bring in.');
    const why = opts.mayWrite && opts.mayWrite(); if (why) throw fail(409, why);
    if (busy) throw fail(409, 'Another import is going on: try again when it\'s done.');
    busy = true;
    try {
      vfs.changed();
      const list = files.map((f) => {
        const name = String(f.name || '').replace(/[\\/]+/g, '/').split('/').pop().replace(/[\x00-\x1f]/g, '').slice(0, 180) || 'file';
        const b = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(0);
        return { name, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
      });
      const before = new Set([...vfs.nodes.keys()].filter((p) => p.startsWith(I.IMPORT_ROOT + '/')));
      const r = await I.importNotes(list);
      vfs.changed();
      const report = [...vfs.nodes.keys()].filter((p) => p.startsWith(I.IMPORT_ROOT + '/Import report') && !before.has(p)).sort().pop() || null;
      log('her.notes.import', { files: list.length, leaves: r.leaves, skipped: r.skipped.length });
      return { leaves: r.leaves, trashed: r.trashed, skipped: r.skipped, into: [...r.dirs].sort(), apps: [...r.apps], report };
    } finally { busy = false; }
  }

  /** One call: → { status, body }, or null when it isn't this one. readRaw(max) → the body's bytes. */
  async function handle(p, method, readJson) {
    if (p !== '/host/vault/import') return null;
    if (method !== 'POST') return { status: 405, body: { error: 'Not that way.' } };
    try {
      let b; try { b = await readJson(); } catch (e) { throw fail(e.status || 400, e.status === 413 ? 'That\'s more than one import can take (32 MB in all).' : 'Send { files: [{ name, data }] } as JSON.'); }
      const files = (Array.isArray(b && b.files) ? b.files : []).map((f) => ({ name: f && f.name, bytes: Buffer.from(String((f && f.data) || ''), 'base64') }));
      if (files.reduce((n, f) => n + f.bytes.length, 0) > MAX_ALL) throw fail(413, 'That\'s more than one import can take (32 MB in all).');
      return { status: 200, body: await importFiles(files) };
    } catch (e) {
      if (!e.status) { log('her.notes.import.failed', {}); return { status: 500, body: { error: 'The host couldn’t bring those in.' } }; }
      return { status: e.status, body: { error: e.message } };
    }
  }
  return { handle, importFiles };
}

module.exports = { createNotesImport, pageSource, unzip, MAX_ALL };
