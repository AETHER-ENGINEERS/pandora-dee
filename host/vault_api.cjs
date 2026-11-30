// Her vault for her windows (host/API.md, "Her vault"): a client (the Windows window, a phone) can look through her
// notes, read one, change it and search them, the way her Atelier's own notes view does. It's her home's real files,
// with the same rules as her tools on the host: never a path outside her home, never one of her own key files (they
// aren't listed, read or written), never a symbolic link, and nothing hidden (a name starting with a dot).
//   GET /host/vault/list?path=/folder     → { path, items: [{ name, path, dir, size, mtime }] }, folders first
//   GET /host/vault/file?path=/a/note.md  → { path, text, mtime, size }   (text files, up to 2 MB)
//   PUT /host/vault/file { path, text, mtime? }  → { path, mtime, size }
//        mtime: the file's time when it was read. If it has changed since (someone else wrote it), 409 with the file's
//        time now, and nothing is written. Without mtime, the file must not be there yet (a new note).
//   GET /host/vault/search?q=words&limit=20 → { results: [{ path, link, snippet }] }  (her notes' own ranking; #tags too)
// Writes wait while her things are being brought in or an Atelier window is writing her vault (mayWrite).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const TEXT_MAX = 2 * 1024 * 1024;
const LIST_MAX = 2000;

/** opts: { root, isHers(vp), mayWrite() → reason | null, notes (host/notes.cjs), log } */
function createVaultApi(opts) {
  const root = path.resolve(opts.root);
  const log = opts.log || (() => {});
  const fail = (status, error, more = {}) => Object.assign(new Error(error), { status, more });
  /** A vault path → the real path in her home, or a refusal in plain words. */
  function at(vp) {
    const s = String(vp ?? '/').replace(/\\/g, '/');
    if (s.includes('\0')) throw fail(400, 'That isn’t a path in her vault.');
    const parts = s.split('/').filter((x) => x && x !== '.');
    if (parts.includes('..')) throw fail(400, 'That path leaves her vault.');
    if (parts.some((x) => x.startsWith('.'))) throw fail(404, 'Nothing there.');
    const clean = '/' + parts.join('/');
    if (clean !== '/' && opts.isHers && opts.isHers(clean)) throw fail(404, 'Nothing there.'); // her keys aren't there, as far as any window knows
    const full = path.resolve(root, '.' + clean);
    if (full !== root && !full.startsWith(root + path.sep)) throw fail(400, 'That path leaves her vault.');
    // never through a link: every part of the way must be a real folder or file of hers
    let cur = root;
    for (const x of parts) { cur = path.join(cur, x); let st; try { st = fs.lstatSync(cur); } catch { break; } if (st.isSymbolicLink()) throw fail(404, 'Nothing there.'); }
    return { vp: clean, full };
  }
  const stat = (f) => { try { return fs.statSync(f.full); } catch { return null; } };

  function list(q) {
    const f = at(q.get('path') || '/'); const st = stat(f);
    if (!st) throw fail(404, 'Nothing there.');
    if (!st.isDirectory()) throw fail(400, 'That’s a note, not a folder.');
    const items = [];
    for (const e of fs.readdirSync(f.full, { withFileTypes: true })) {
      if (items.length >= LIST_MAX) break;
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const vp = (f.vp === '/' ? '' : f.vp) + '/' + e.name;
      if (opts.isHers && opts.isHers(vp)) continue;
      let s; try { s = fs.statSync(path.join(f.full, e.name)); } catch { continue; }
      items.push({ name: e.name, path: vp, dir: s.isDirectory(), size: s.isDirectory() ? 0 : s.size, mtime: Math.round(s.mtimeMs) });
    }
    items.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : a.dir ? -1 : 1));
    return { path: f.vp, items };
  }
  function read(q) {
    const f = at(q.get('path')); const st = stat(f);
    if (!st) throw fail(404, 'Nothing there.');
    if (st.isDirectory()) throw fail(400, 'That’s a folder.');
    if (st.size > TEXT_MAX) throw fail(413, `That file is ${Math.round(st.size / 1048576)} MB: a window shows text files up to 2 MB.`);
    const b = fs.readFileSync(f.full);
    if (b.includes(0)) throw fail(415, 'That file isn’t text.');
    return { path: f.vp, text: b.toString('utf8'), mtime: Math.round(st.mtimeMs), size: st.size };
  }
  function write(b, by) {
    if (!b || typeof b !== 'object') throw fail(400, 'Send { path, text }.');
    const why = opts.mayWrite && opts.mayWrite(); if (why) throw fail(409, why);
    const f = at(b.path);
    if (f.vp === '/') throw fail(400, 'Give the note’s path.');
    if (typeof b.text !== 'string') throw fail(400, 'Send the note’s text.');
    if (Buffer.byteLength(b.text) > TEXT_MAX) throw fail(413, 'A note is 2 MB at most.');
    const st = stat(f);
    if (st && st.isDirectory()) throw fail(400, 'That’s a folder.');
    if (b.mtime == null && st) throw fail(409, 'There’s already a note there.', { mtime: Math.round(st.mtimeMs) });
    if (b.mtime != null && !st) throw fail(409, 'That note isn’t there any more.', { mtime: null });
    if (b.mtime != null && Math.round(st.mtimeMs) !== Math.round(+b.mtime)) throw fail(409, 'Someone changed this note since you opened it.', { mtime: Math.round(st.mtimeMs) });
    fs.mkdirSync(path.dirname(f.full), { recursive: true });
    fs.writeFileSync(f.full, b.text);
    const now = fs.statSync(f.full);
    log('vault.write', { path: f.vp, by: String(by || '').slice(0, 60) });
    return { path: f.vp, mtime: Math.round(now.mtimeMs), size: now.size };
  }
  function search(q) {
    const words = String(q.get('q') || '').trim(); if (!words) return { results: [] };
    const limit = Math.min(50, Math.max(1, Math.floor(+q.get('limit')) || 20));
    return { results: opts.notes.search(words, limit).filter((r) => !(opts.isHers && opts.isHers(r.path))).map(({ path: p, link, snippet }) => ({ path: p, link, snippet })) };
  }

  /** One call: → { status, body }, or null when it isn't a vault call. */
  async function handle(p, method, query, readJson, by) {
    if (!p.startsWith('/host/vault/')) return null;
    try {
      if (p === '/host/vault/list' && method === 'GET') return { status: 200, body: list(query) };
      if (p === '/host/vault/file' && method === 'GET') return { status: 200, body: read(query) };
      if (p === '/host/vault/file' && method === 'PUT') { let b; try { b = await readJson(); } catch (e) { throw fail(e.status || 400, e.status === 413 ? 'A note is 2 MB at most.' : 'Send { path, text } as JSON.'); } return { status: 200, body: write(b, by) }; }
      if (p === '/host/vault/search' && method === 'GET') return { status: 200, body: search(query) };
      return { status: 405, body: { error: 'Not that way.' } };
    } catch (e) {
      if (!e.status) { log('vault.failed', {}); return { status: 500, body: { error: 'The host couldn’t do that with her vault.' } }; }
      return { status: e.status, body: { error: e.message, ...(e.more || {}) } };
    }
  }
  return { handle, list, read, write, search };
}

module.exports = { createVaultApi, TEXT_MAX };
