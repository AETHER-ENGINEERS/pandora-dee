/* =====================================================================
   WEBXDC APPS — https://webxdc.org
   An .xdc is a zip with index.html (+ manifest.toml, icon.png). Apps run offline in a sandboxed
   frame (no network, no access to the vault) and talk through window.webxdc: they send updates
   and receive every update in order. Here the chat is you + Jade: you use the app, Jade reads its
   updates and can send her own (apps tool), so she can play, track, coordinate and build apps.
   ===================================================================== */
const XDC_USER = () => ({ addr: 'you@jade.vault', name: (S.userName || 'You') });
const XDC_JADE = { addr: 'jade@jade.vault', name: 'Pandora Dee' };   // the address is the apps' protocol; the name is hers
const XDC = { session: null, apps: [], listeners: new Set() };
const XdcDB = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((res, rej) => { try { const r = indexedDB.open('jade-xdc', 1); r.onupgradeneeded = () => { r.result.createObjectStore('apps', { keyPath: 'id' }); r.result.createObjectStore('updates', { keyPath: ['app', 'serial'] }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
  const tx = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode); let out; const q = fn(t.objectStore(store)); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {
    apps: () => tx('apps', 'readonly', st => st.getAll()),
    app: id => tx('apps', 'readonly', st => st.get(id)),
    putApp: a => tx('apps', 'readwrite', st => st.put(a)),
    // read, change and write an app in one transaction, so two changes at once (its storage saved while an update
    // is sent, two updates sent together) cannot undo each other. fn changes the app in place (it may also put
    // updates) and must not await; its result is returned, or null when the app is not installed
    edit: async (id, fn) => { const db = await open(); return new Promise((res, rej) => {
      const t = db.transaction(['apps', 'updates'], 'readwrite'); let out = null, err = null;
      const q = t.objectStore('apps').get(id);
      q.onsuccess = () => { const a = q.result; if (!a) return; try { out = fn(a, t.objectStore('updates')); t.objectStore('apps').put(a); } catch (e) { err = e; t.abort(); } };
      t.oncomplete = () => res(out); t.onerror = () => rej(err || t.error); t.onabort = () => rej(err || t.error);
    }); },
    delApp: async id => { await tx('apps', 'readwrite', st => st.delete(id)); await tx('updates', 'readwrite', st => st.delete(IDBKeyRange.bound([id, 0], [id, Infinity]))); },
    clearUpdates: id => tx('updates', 'readwrite', st => st.delete(IDBKeyRange.bound([id, 0], [id, Infinity]))),
    updates: (id, after = 0, limit = 100000) => tx('updates', 'readonly', st => st.getAll(IDBKeyRange.bound([id, after + 1], [id, Infinity]), limit)),
    putUpdate: u => tx('updates', 'readwrite', st => st.put(u)),
  };
})();
// ---- zip (stored + deflate; no zip64) ----
async function unzip(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file (.xdc files are zip archives)');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = {}; const td = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('broken zip directory');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true); const raw = u8.subarray(ds, ds + csize);
    let data; if (method === 0) data = raw.slice(); else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); else throw new Error(`unsupported zip compression (${method}) for ${name}`);
    out[name.replace(/^\.?\//, '')] = data;
  }
  return out;
}
function parseToml(t) { const o = {}; for (const line of String(t || '').split(/\r?\n/)) { const m = /^\s*([\w.-]+)\s*=\s*(?:"((?:\\.|[^"])*)"|'([^']*)'|([\w.+-]+))\s*(?:#.*)?$/.exec(line); if (m) o[m[1]] = m[2] != null ? m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\') : m[3] != null ? m[3] : (/^-?\d+(\.\d+)?$/.test(m[4]) ? +m[4] : m[4] === 'true' ? true : m[4] === 'false' ? false : m[4]); else if (/^\s*\[/.test(line)) break; } return o; }
const XMIME = { html: 'text/html', htm: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', txt: 'text/plain', md: 'text/markdown', xml: 'application/xml', csv: 'text/csv', toml: 'text/plain' };
const xmime = p => XMIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
// ---- install ----
async function xdcInstall(files, { origin = 'file', name: fallbackName = 'App' } = {}) {
  // a zip whose files sit in one top folder: use that folder as the root
  if (!files['index.html']) { const roots = new Set(Object.keys(files).map(k => k.split('/')[0])); if (roots.size === 1) { const r = [...roots][0] + '/'; if (files[r + 'index.html']) files = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.slice(r.length), v])); } }
  if (!files['index.html']) throw new Error('this is not a webxdc app: index.html is missing');
  const manifest = files['manifest.toml'] ? parseToml(dec.decode(files['manifest.toml'])) : {};
  let name = String(manifest.name || '').trim();
  if (!name) { const m = /<title>([^<]{1,60})<\/title>/i.exec(dec.decode(files['index.html'])); name = (m && m[1].trim()) || fallbackName; }
  const iconP = ['icon.png', 'icon.jpg', 'icon.jpeg', 'icon.svg', 'icon.webp'].find(k => files[k]);
  const icon = iconP ? `data:${xmime(iconP)};base64,${b64enc(files[iconP])}` : null;
  const size = Object.values(files).reduce((a, b) => a + b.length, 0);
  if (size > 40 * 1048576) throw new Error(`the app is ${fmtKB(size)}; the limit here is 40 MB`);
  const apps = await XdcDB.apps(); const same = apps.find(a => a.name === name && a.origin === origin);
  const id = same?.id || ('xdc-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + uid().slice(0, 5));
  const app = { ...(same || { serial: 0, ls: {}, installed: Date.now() }), id, name, manifest, icon, files, size, origin, updated: Date.now() };
  await XdcDB.putApp(app); await xdcRefresh(); return app;
}
async function xdcInstallBytes(bytes, opts) { return xdcInstall(await unzip(bytes), opts); }
async function xdcInstallFromVault(path) {
  if (vfs.isDir(path)) { const files = {}; const pre = path.replace(/\/$/, '') + '/'; for (const [p, n] of vfs.nodes) if (!n.dir && p.startsWith(pre)) files[p.slice(pre.length)] = n.data; return xdcInstall(files, { origin: 'vault:' + path, name: vfs.base(path) }); }
  if (!vfs.isFile(path)) throw new Error(`${path} does not exist`);
  return xdcInstall(await unzip(vfs.readBytes(path)), { origin: 'vault:' + path, name: vfs.base(path).replace(/\.xdc$/i, '') });
}
async function xdcRefresh() { XDC.apps = (await XdcDB.apps()).sort((a, b) => (b.opened || b.installed) - (a.opened || a.installed)); renderApps(); return XDC.apps; }
const xdcFind = (q) => { const s = String(q || '').toLowerCase().trim(); return XDC.apps.find(a => a.id === q) || XDC.apps.find(a => a.name.toLowerCase() === s) || XDC.apps.find(a => a.name.toLowerCase().includes(s)) || null; };
// ---- updates ----
async function xdcSendUpdate(app, update, who) {
  if (!update || typeof update !== 'object' || !('payload' in update)) throw new Error('an update needs a payload');
  const json = JSON.stringify(update.payload); if (json === undefined) throw new Error('payload must be JSON');
  if (json.length > 128000) throw new Error('update payload is over 128 KB');
  const sent = await XdcDB.edit(app.id, (full, updates) => {
    const u = { app: app.id, serial: (full.serial || 0) + 1, payload: JSON.parse(json), sender: who.addr, senderName: who.name, ts: Date.now() };
    for (const k of ['info', 'document', 'summary', 'href', 'notify']) if (update[k] != null) u[k] = update[k];
    updates.put(u);
    full.serial = u.serial; full.lastActive = u.ts; if (u.summary != null) full.summary = String(u.summary); if (u.document != null) full.document = String(u.document); if (u.info) full.lastInfo = String(u.info);
    return { u, full };
  });
  if (!sent) throw new Error(`${app.name} is not installed any more`);
  const { u, full } = sent, serial = u.serial;
  const lite = XDC.apps.find(a => a.id === app.id); if (lite) Object.assign(lite, { serial, summary: full.summary, document: full.document, lastInfo: full.lastInfo, lastActive: u.ts });
  if (XDC.session?.app.id === app.id) xdcDeliver(XDC.session, [u]);
  if (u.info && who.addr !== XDC_USER().addr) toast(`${esc(app.name)}: ${esc(u.info)}`);
  for (const f of XDC.listeners) try { f(app, u); } catch {}
  renderApps(); return u;
}
const xdcPublic = (u, max) => { const o = { payload: u.payload, serial: u.serial, max_serial: max, sender: u.sender, timestamp: u.ts }; for (const k of ['info', 'document', 'summary', 'href']) if (u[k] != null) o[k] = u[k]; return o; };
function xdcDeliver(sess, ups) { if (!sess.listening) return; const max = sess.app.serial = Math.max(sess.app.serial || 0, ...ups.map(u => u.serial)); for (const u of ups) if (u.serial > sess.lastSent) { sess.post({ t: 'update', update: xdcPublic(u, max) }); sess.lastSent = u.serial; } }
