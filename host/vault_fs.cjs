// Her vault as her Atelier's code sees it (the page's vfs: class VFS in app/base/pi-netrunner-mobile.html), over the real files in her
// home on the host. The same calls and the same error words, so her Atelier's own code (her shell) runs on it as it
// is. Never a path outside her home, never one of her own key files (they aren't there, as far as this vault knows),
// never a symbolic link (it could lead outside), and every change asks the host first (mayWrite).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const MAX_PATHS = 20000;
// what one BusyBox command may be handed of her vault at once (her Atelier hands it all; a home can hold far more)
const BB_BUDGET = 512 * 1024 * 1024;

/** opts: { root, isHers(vp), mayWrite() → reason | null, log(kind, fields) } */
function createVaultFs(opts) {
  const root = path.resolve(opts.root);
  const log = opts.log || (() => {});
  const hidden = (vp) => !!(opts.isHers && opts.isHers(vp));
  const norm = (p, base = '/') => {
    const parts = (String(p).startsWith('/') ? '' : base + '/') + String(p); const out = [];
    for (const s of parts.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
    return '/' + out.join('/');
  };
  const full = (vp) => { const f = path.resolve(root, '.' + norm(vp)); if (f !== root && !f.startsWith(root + path.sep)) throw new Error(`${vp}: leaves the vault`); return f; };
  /** what is at a vault path: 'dir', 'file' or null (nothing, a link, or one of her keys) */
  function kind(vp) {
    const v = norm(vp); if (v !== '/' && hidden(v)) return null;
    let st; try { st = fs.lstatSync(full(v)); } catch { return null; }
    return st.isSymbolicLink() ? null : st.isDirectory() ? 'dir' : st.isFile() ? 'file' : null;
  }
  const writable = (p) => {
    const why = opts.mayWrite && opts.mayWrite(); if (why) throw new Error(why);
    if (hidden(norm(p))) throw new Error(`${p}: one of your own keys: the host never writes it`);
  };
  /** whether a folder holds one of her keys anywhere inside (her keys are left out of nodes, so this looks itself) */
  function holdsHers(vp) {
    if (!opts.isHers) return false; let n = 0;
    return (function walk(dir, vdir) {
      let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
      for (const e of list) {
        if (++n > MAX_PATHS) return true; // too many to be sure: say so, rather than guess
        const v = (vdir === '/' ? '' : vdir) + '/' + e.name; if (hidden(v)) return true;
        if (e.isDirectory() && !e.isSymbolicLink() && walk(path.join(dir, e.name), v)) return true;
      }
      return false;
    })(full(vp), norm(vp));
  }
  let cache = null;
  const kept = new Map(); // vp → node, kept while the file is as it was, so her Atelier's code can tell what changed
  const vfs = {
    norm, listeners: new Set(),
    parent: (p) => (p === '/' ? '/' : p.slice(0, p.lastIndexOf('/')) || '/'),
    base: (p) => p.split('/').pop(),
    exists: (p) => kind(p) !== null,
    isDir: (p) => kind(p) === 'dir',
    isFile: (p) => kind(p) === 'file',
    stat(p) {
      const k = kind(p); if (!k) throw new Error(`${p}: No such file or directory`);
      const st = fs.statSync(full(p)); return { dir: k === 'dir', size: k === 'dir' ? 4096 : st.size, mtime: st.mtimeMs };
    },
    readBytes(p) {
      if (hidden(norm(p))) throw new Error(`${p}: one of your own keys: the host never reads it`);
      const k = kind(p); if (!k) throw new Error(`${p}: No such file or directory`); if (k === 'dir') throw new Error(`${p}: Is a directory`);
      return new Uint8Array(fs.readFileSync(full(p)));
    },
    read: (p) => Buffer.from(vfs.readBytes(p)).toString('utf8'),
    write(p, data, { mkdirs = false } = {}) {
      if (p === '/') throw new Error('/: Is a directory');
      writable(p);
      const par = vfs.parent(p);
      if (mkdirs) vfs.mkdirp(par); else if (!vfs.isDir(par)) throw new Error(`${par}: No such file or directory`);
      if (vfs.isDir(p)) throw new Error(`${p}: Is a directory`);
      fs.writeFileSync(full(p), typeof data === 'string' ? data : Buffer.from(data)); vfs.changed(); log('her.shell.write', { path: norm(p) });
    },
    append(p, data) {
      writable(p);
      if (!vfs.isDir(vfs.parent(p))) throw new Error(`${vfs.parent(p)}: No such file or directory`);
      if (vfs.isDir(p)) throw new Error(`${p}: Is a directory`);
      fs.appendFileSync(full(p), typeof data === 'string' ? data : Buffer.from(data)); vfs.changed();
    },
    mkdirp(p) {
      if (p === '/') return; if (vfs.isFile(p)) throw new Error(`${p}: Not a directory`); if (vfs.isDir(p)) return;
      writable(p); vfs.mkdirp(vfs.parent(p)); fs.mkdirSync(full(p)); vfs.changed();
    },
    mkdir(p) {
      if (vfs.exists(p)) throw new Error(`${p}: File exists`); if (!vfs.isDir(vfs.parent(p))) throw new Error(`${vfs.parent(p)}: No such file or directory`);
      writable(p); fs.mkdirSync(full(p)); vfs.changed();
    },
    list(p) {
      if (!vfs.exists(p)) throw new Error(`${p}: No such file or directory`);
      if (!vfs.isDir(p)) throw new Error(`${p}: Not a directory`);
      const pre = p === '/' ? '/' : p + '/';
      return fs.readdirSync(full(p)).filter((n) => kind(pre + n)).sort();
    },
    *walk(p) { const pre = p === '/' ? '/' : p + '/'; for (const k of [...vfs.nodes.keys()].sort()) if (k === p || k.startsWith(pre)) yield k; },
    rm(p, recursive = false) {
      if (p === '/') throw new Error("refusing to remove '/'");
      if (!vfs.exists(p)) throw new Error(`${p}: No such file or directory`);
      writable(p);
      if (vfs.isDir(p)) {
        if (vfs.list(p).length && !recursive) throw new Error(`${p}: Directory not empty`);
        if (holdsHers(p)) throw new Error(`${p}: holds one of your own keys: the host never removes it`);
        fs.rmSync(full(p), { recursive: true, force: true });
      } else fs.rmSync(full(p), { force: true });
      vfs.changed(); log('her.shell.rm', { path: norm(p) });
    },
    move(a, b) {
      if (!vfs.exists(a)) throw new Error(`${a}: No such file or directory`);
      if (vfs.isDir(b)) b = (b === '/' ? '' : b) + '/' + vfs.base(a);
      if (b === a) return; if (b.startsWith(a + '/')) throw new Error(`cannot move '${a}' into itself`);
      if (!vfs.isDir(vfs.parent(b))) throw new Error(`${vfs.parent(b)}: No such file or directory`);
      writable(a); writable(b);
      if (vfs.isDir(a) && holdsHers(a)) throw new Error(`${a}: holds one of your own keys: the host never moves it`);
      if (vfs.isDir(b) && holdsHers(b)) throw new Error(`${b}: holds one of your own keys: the host never replaces it`);
      if (vfs.exists(b)) fs.rmSync(full(b), { recursive: true, force: true });
      fs.renameSync(full(a), full(b)); vfs.changed();
    },
    copy(a, b, recursive = false) {
      if (!vfs.exists(a)) throw new Error(`${a}: No such file or directory`);
      if (vfs.isDir(b)) b = (b === '/' ? '' : b) + '/' + vfs.base(a);
      if (vfs.isDir(a)) {
        if (!recursive) throw new Error(`-r not specified; omitting directory '${a}'`);
        for (const k of [...vfs.walk(a)]) { const t = b + k.slice(a.length); if (vfs.isDir(k)) vfs.mkdirp(t); else vfs.write(t, vfs.readBytes(k), { mkdirs: true }); }
      } else vfs.write(b, vfs.readBytes(a));
    },
    /** the vault on real storage: files bigger than her Atelier's shell copies stay where they are */
    diskOn: true,
    rescan() { vfs.changed(); },
    /** touch: the file's time, now */
    touch(p) { const n = vfs.nodes.get(norm(p)); if (!n || n.dir) throw new Error(`${p}: No such file or directory`); n.mtime = Date.now(); vfs.changed(); },
    /** every path and its node, for a BusyBox command (her Atelier's vfs.entries): past what one command may be handed,
     *  a file is marked unreadable for this command, which keeps it out of the command and safe from it */
    entries() {
      const list = [...vfs.nodes.entries()]; let total = 0; const skipped = [];
      for (const [, n] of list) { if (n.dir) continue; const sz = n.size || 0; if (sz > 16e6) continue; total += sz; if (total > BB_BUDGET) { n._skip = true; skipped.push(n); } }
      if (skipped.length) { log('her.shell.budget', { files: skipped.length }); queueMicrotask(() => { for (const n of skipped) n._skip = false; }); }
      return list[Symbol.iterator]();
    },
    replace() { throw new Error('the host changes her vault one file at a time'); },
    changed() { cache = null; for (const f of vfs.listeners) { try { f(); } catch { /* a listener never stops a write */ } } },
    /** every path in her vault, as her Atelier's vfs.nodes: { dir, mtime (setting it touches the file), data (read when asked) } */
    get nodes() {
      if (cache) return cache;
      const m = new Map(); let n = 0;
      const node = (vp, dir, mtime, size) => {
        const sig = `${dir ? 'd' : 'f'}:${mtime}:${size}`; const was = kept.get(vp);
        if (was && was._sig === sig) return was;
        const o = { dir }; Object.defineProperty(o, '_sig', { value: sig }); if (!dir) o.size = size;
        Object.defineProperty(o, 'mtime', { enumerable: true, get: () => mtime, set: (t) => { mtime = t; try { writable(vp); const d = new Date(t); fs.utimesSync(full(vp), d, d); } catch { /* left as it was */ } } });
        if (!dir) Object.defineProperty(o, 'data', { enumerable: true, get: () => { if (o._skip) throw new Error('left out of this command (too much of the vault at once)'); try { return vfs.readBytes(vp); } catch { return new Uint8Array(); } } });
        kept.set(vp, o); return o;
      };
      m.set('/', node('/', true, 0, 0));
      (function walk(dir, vdir) {
        let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of list) {
          if (++n > MAX_PATHS || e.isSymbolicLink()) continue;
          const vp = (vdir === '/' ? '' : vdir) + '/' + e.name; if (hidden(vp)) continue;
          let st; try { st = fs.statSync(path.join(dir, e.name)); } catch { continue; }
          m.set(vp, node(vp, e.isDirectory(), st.mtimeMs, e.isDirectory() ? 0 : st.size));
          if (e.isDirectory()) walk(path.join(dir, e.name), vp);
        }
      })(root, '/');
      for (const k of kept.keys()) if (!m.has(k)) kept.delete(k);
      cache = m; return m;
    },
  };
  return vfs;
}

module.exports = { createVaultFs };
