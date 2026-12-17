// Trajectories and webxdc apps in a full backup (app/modules/extras/02-backup.js, 2.10.14). No browser needed: the
// module runs in a vm with small stand-ins for IndexedDB, the vault, TrajDB and XdcDB. A full backup carries
// "@traj/<id>", "@xdc/app/<id>" and "@xdc/update/<app>/<serial>" inside "db"; the two settings leave them out; the
// file is still one valid backup an older version opens; and an import puts them back in their own databases.
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert';   // deepEqual: objects made in the vm have its own prototypes
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(fileURLToPath(new URL('../app/modules/extras/02-backup.js', import.meta.url)), 'utf8');
const enc = new TextEncoder();

// a tiny IndexedDB: one database ("jade-vault") with one store ("kv")
function fakeIdb(kv) {
  const req = (fn) => { const r = {}; queueMicrotask(() => { r.result = fn(); r.onsuccess?.(); }); return r; };
  const store = { getAllKeys: () => req(() => [...kv.keys()]), get: (k) => req(() => kv.get(k)), put: (v, k) => req(() => kv.set(k, v)), clear: () => req(() => kv.clear()) };
  const db = { transaction: () => { const t = { objectStore: () => store }; setTimeout(() => t.oncomplete?.(), 5); return t; } };
  return { open: () => { const r = {}; queueMicrotask(() => { r.result = db; r.onsuccess?.(); }); return r; } };
}
function load({ settings = {}, traj = [], apps = [], updates = [] } = {}) {
  const kv = new Map([['session:a', { title: 'a' }], ['schedules', [{ id: 1 }]]]);
  const store = { traj: [...traj], apps: [...apps], updates: [...updates] };
  const ctx = {
    S: { model: 'm', ...settings }, console, setTimeout, queueMicrotask, TextDecoder, TextEncoder, Blob, TextDecoderStream, DecompressionStream, btoa, atob,
    dec: new TextDecoder(), enc, window: {}, localStorage: { length: 0, key: () => null, getItem: () => null }, indexedDB: fakeIdb(kv),
    vfs: { nodes: new Map([['/', { dir: true }], ['/Pandora', { dir: true }], ['/Pandora/SOUL.md', { data: enc.encode('# Pandora') }]]) },
    nodeBytes: (n) => n.data, saveSession() {}, saveSettings() {}, toast() {}, esc: (x) => x, $: () => ({}),
    TrajDB: { all: async () => store.traj, put: async (r) => { store.traj = store.traj.filter((x) => x.id !== r.id).concat(r); } },
    XdcDB: {
      apps: async () => store.apps, putApp: async (a) => { store.apps = store.apps.filter((x) => x.id !== a.id).concat(a); },
      updates: async (id) => store.updates.filter((u) => u.app === id), putUpdate: async (u) => { store.updates.push(u); },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: '02-backup.js' });
  return { ctx, store };
}
async function text(gen) { let s = ''; for await (const p of gen) s += p; return s; }

const runs = [{ id: 'r2', started: 2, messages: [], rating: 1 }, { id: 'r1', started: 1, messages: [{ role: 'user', content: 'hi' }] }];
const app = { id: 'xdc-loci-1', name: 'Loci', serial: 2, files: { 'index.html': enc.encode('<p>loci</p>'), 'icon.png': new Uint8Array([137, 80, 0, 255]) } };
const ups = [{ app: 'xdc-loci-1', serial: 1, payload: { a: 1 } }, { app: 'xdc-loci-1', serial: 2, payload: { b: 2 } }];

// 1. a full backup carries them, in order, and is still one valid backup
const a = load({ traj: runs, apps: [app], updates: ups });
const stats = {};
const out = await text(a.ctx.backupStream('full', false, stats));
const whole = JSON.parse(out);
assert.deepEqual(whole.sections, { traj: true, xdc: true });
const keys = Object.keys(whole.db);
assert.deepEqual(keys, ['session:a', 'schedules', '@xdc/app/xdc-loci-1', '@xdc/update/xdc-loci-1/1', '@xdc/update/xdc-loci-1/2', '@traj/r1', '@traj/r2']);
assert.strictEqual(whole.db['@xdc/app/xdc-loci-1'].files['icon.png'].base64, Buffer.from([137, 80, 0, 255]).toString('base64'));
assert.deepEqual([stats.trajectories, stats.apps, stats.chats], [2, 1, 1]);
console.log('PASS a full backup carries trajectories and apps inside db, and is valid JSON');

// 2. the line reader reads it, and an import puts them back in their own databases (not in kv)
const data = await a.ctx.readBackupLines(new Blob([out]));
const b = load();
const n = await b.ctx.restoreExtras(data.db);
assert.deepEqual(n, { traj: 2, xdc: 1 });
assert.ok(!Object.keys(data.db).some((k) => k.startsWith('@')), 'the @ records leave db');
assert.deepEqual(b.store.traj.map((r) => r.id).sort(), ['r1', 'r2']);
assert.strictEqual(b.store.traj.find((r) => r.id === 'r2').rating, 1);
assert.deepEqual([...b.store.apps[0].files['icon.png']], [137, 80, 0, 255]);
assert.strictEqual(new TextDecoder().decode(b.store.apps[0].files['index.html']), '<p>loci</p>');
assert.deepEqual(b.store.updates.map((u) => u.serial), [1, 2]);
console.log('PASS an import puts trajectories and apps back in their own databases');

// 3. the two settings leave them out; a config backup never has them
const c = load({ settings: { backupTraj: false, backupXdc: false }, traj: runs, apps: [app], updates: ups });
const lean = JSON.parse(await text(c.ctx.backupStream('full', false, {})));
assert.deepEqual(lean.sections, { traj: false, xdc: false });
assert.deepEqual(Object.keys(lean.db), ['session:a', 'schedules']);
const cfg = JSON.parse(await text(a.ctx.backupStream('config', false, {})));
assert.strictEqual(cfg.db, undefined); assert.strictEqual(cfg.sections, undefined);
console.log('PASS the settings leave them out, and a config backup never carries them');
console.log('ALL PASS backup_traj_xdc_test');
