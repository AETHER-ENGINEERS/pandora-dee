// HEARTH link (app/modules/hearth_link.js). No browser needed: the module runs in a vm with a small vault and a fake
// HEARTH that checks every request's signature with Node's own crypto, so the plain-JS SHA-256 and HMAC are proven
// against it. Covered: the first sync both ways, her changes going up, HEARTH's coming down, deletes made on HEARTH
// while away, no echo of changes that came from HEARTH, Bearer over HTTPS and signatures over plain HTTP.
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(fileURLToPath(new URL('../app/modules/hearth_link.js', import.meta.url)), 'utf8');
const enc = new TextEncoder(), dec = new TextDecoder();
const SECRET = 'c2VjcmV0LWZvci10ZXN0cw', ID = 'dev1';

class Vault {   // the parts of the page's vfs the link uses
  constructor() { this.nodes = new Map([['/', { dir: true, mtime: 0 }]]); }
  parent(p) { return p.slice(0, p.lastIndexOf('/')) || '/'; } base(p) { return p.slice(p.lastIndexOf('/') + 1); }
  exists(p) { return this.nodes.has(p); } isDir(p) { return !!this.nodes.get(p)?.dir; } isFile(p) { const n = this.nodes.get(p); return !!n && !n.dir; }
  readBytes(p) { return this.nodes.get(p).data; }
  mkdirp(p) { if (p === '/' || this.isDir(p)) return; this.mkdirp(this.parent(p)); this.nodes.set(p, { dir: true, mtime: Date.now() }); }
  mkdir(p) { this.nodes.set(p, { dir: true, mtime: Date.now() }); }
  write(p, data, { mkdirs = false } = {}) { if (mkdirs) this.mkdirp(this.parent(p)); const b = typeof data === 'string' ? enc.encode(data) : data; this.nodes.set(p, { data: b, size: b.length, mtime: Date.now() }); }
  rm(p) { for (const k of [...this.nodes.keys()]) if (k === p || k.startsWith(p + '/')) this.nodes.delete(k); }
  move(a, b) { for (const [k, v] of [...this.nodes]) if (k === a || k.startsWith(a + '/')) { this.nodes.delete(k); this.nodes.set(b + k.slice(a.length), v); } }
}

// a fake HEARTH: files by vault path, and every request's key checked as HEARTH checks it
function fakeHearth() {
  const files = new Map(), calls = [];
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const verify = (method, path, body, auth) => {
    if (auth === `Bearer ${ID}.${SECRET}`) return true;
    const f = Object.fromEntries(auth.replace(/^HEARTH-HMAC /, '').split(',').map(x => x.split('=')));
    const want = crypto.createHmac('sha256', SECRET).update([method, path, f.ts, f.nonce, sha(body)].join('\n')).digest('base64url');
    return f.id === ID && want === f.sig;
  };
  const fetch = async (url, opts = {}) => {
    const u = new URL(url), path = u.pathname + u.search, method = opts.method || 'GET', body = opts.body || '';
    const auth = opts.headers.Authorization; calls.push({ method, path: u.pathname, auth });
    const reply = (status, j) => ({ ok: status < 300, status, json: async () => j });
    if (!verify(method, path, Buffer.from(body), auth)) return reply(401, { error: 'bad signature' });
    const b = body ? JSON.parse(body) : {};
    if (u.pathname === '/hearth/vault/manifest') return reply(200, { seq: 7, dirs: ['/Pandora'], files: [...files].map(([p, f]) => ({ path: p, size: f.bytes.length, mtime: f.mtime })) });
    if (u.pathname === '/hearth/vault/read') { const f = files.get(b.path); return f ? reply(200, { path: b.path, base64: f.bytes.toString('base64') }) : reply(404, { error: 'no' }); }
    if (u.pathname === '/hearth/vault/write') { files.set(b.path, { bytes: Buffer.from(b.base64, 'base64'), mtime: Date.now() }); return reply(200, {}); }
    if (u.pathname === '/hearth/vault/delete') return files.delete(b.path) ? reply(200, { trashed: true }) : reply(404, { error: 'no' });
    if (u.pathname === '/hearth/vault/move') { files.set(b.to, files.get(b.from)); files.delete(b.from); return reply(200, {}); }
    if (u.pathname === '/hearth/vault/mkdir') return reply(200, {});
    return reply(404, { error: 'no route' });
  };
  return { files, calls, fetch };
}

function load(url) {
  const vault = new Vault(), hearth = fakeHearth(), store = new Map();
  const ctx = {
    S: { hearthEnabled: true, hearthUrl: url, hearthKey: `${ID}.${SECRET}` }, vfs: vault, enc, dec, console, clearTimeout, setInterval: () => 0,
    setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref(); return t; },   // the link's own retries don't hold the test open
    crypto: crypto.webcrypto, fetch: hearth.fetch, AbortSignal, TextDecoderStream, Uint8Array, window: {}, WORLD_TOOL_DEFS: [],
    document: { addEventListener() {}, getElementById: () => null },
    ls: { get: k => store.get(k), set: (k, v) => store.set(k, v) },
    b64enc: u8 => Buffer.from(u8).toString('base64'), b64dec: s => new Uint8Array(Buffer.from(s, 'base64')),
  };
  vm.createContext(ctx); vm.runInContext(src, ctx, { filename: 'hearth_link.js' });
  return { ctx, vault, hearth };
}
const text = (v, p) => dec.decode(v.readBytes(p));

// 1. the plain-JS SHA-256 and HMAC match Node's
{
  const { ctx } = load('http://hearth.test');
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), crypto.randomBytes(100003).toString('latin1')]) {
    assert.strictEqual(Buffer.from(ctx.window.hearthSha256(Buffer.from(s, 'latin1'))).toString('hex'), crypto.createHash('sha256').update(Buffer.from(s, 'latin1')).digest('hex'));
  }
  assert.strictEqual(Buffer.from(ctx.window.hearthHmac('k'.repeat(100), 'msg')).toString('hex'), crypto.createHmac('sha256', 'k'.repeat(100)).update('msg').digest('hex'));
  console.log('PASS SHA-256 and HMAC in plain JS match Node\'s');
}

// 2. the first sync, both ways, signed over plain HTTP
const { ctx, vault, hearth } = load('http://hearth.test:8750');
hearth.files.set('/Pandora/SOUL.md', { bytes: Buffer.from('soul from HEARTH'), mtime: Date.now() });
hearth.files.set('/Pandora/remote.md', { bytes: Buffer.from('only on HEARTH'), mtime: Date.now() });
vault.mkdirp('/Pandora');
vault.nodes.set('/Pandora/SOUL.md', { data: enc.encode('an old soul'), size: 11, mtime: Date.now() - 60000 });
vault.nodes.set('/Pandora/here.md', { data: enc.encode('only here'), size: 9, mtime: Date.now() });
ctx.window.hearthHook();
const r = await ctx.window.hearthPull();
assert.deepEqual({ ...r }, { got: 2, sent: 1, gone: 0 });
assert.strictEqual(text(vault, '/Pandora/SOUL.md'), 'soul from HEARTH');
assert.strictEqual(text(vault, '/Pandora/remote.md'), 'only on HEARTH');
assert.strictEqual(ctx.window.hearthState().ops.length, 1, 'changes that came from HEARTH are not sent back');
await ctx.window.hearthFlush();
assert.strictEqual(hearth.files.get('/Pandora/here.md').bytes.toString(), 'only here');
assert.ok(hearth.calls.every(c => c.auth.startsWith('HEARTH-HMAC ')), 'over plain HTTP every request is signed');
console.log('PASS the first sync brings HEARTH\'s newer files here and sends hers up, signed');

// 3. her changes go up as she makes them: write, move, delete
vault.write('/Pandora/new.md', 'written here');
vault.move('/Pandora/here.md', '/Pandora/moved.md');
vault.rm('/Pandora/remote.md');
await ctx.window.hearthFlush();
assert.strictEqual(hearth.files.get('/Pandora/new.md').bytes.toString(), 'written here');
assert.ok(hearth.files.has('/Pandora/moved.md') && !hearth.files.has('/Pandora/here.md'));
assert.ok(!hearth.files.has('/Pandora/remote.md'));
console.log('PASS her writes, moves and deletes go up');

// 4. HEARTH's changes come down from its event stream; none goes back up
hearth.files.set('/Pandora/from-shell.txt', { bytes: Buffer.from('made on the host'), mtime: Date.now() });
await vm.runInContext('hearthEvent', ctx)('id: 8\nevent: vault\ndata: ' + JSON.stringify({ seq: 8, type: 'vault', path: '/Pandora/from-shell.txt', kind: 'write' }));
assert.strictEqual(text(vault, '/Pandora/from-shell.txt'), 'made on the host');
await vm.runInContext('hearthEvent', ctx)('data: ' + JSON.stringify({ seq: 9, type: 'vault', path: '/Pandora/new.md', kind: 'delete' }));
assert.ok(!vault.exists('/Pandora/new.md'));
assert.strictEqual(ctx.window.hearthState().ops.length, 0, 'nothing echoed back');
assert.strictEqual(ctx.window.hearthState().seq, 9);
console.log('PASS HEARTH\'s changes come down, and none goes back up');

// 5. a file deleted on HEARTH while away goes here too; one made here while away goes up
hearth.files.delete('/Pandora/SOUL.md');
vault.write('/Pandora/while-away.md', 'new here');
await ctx.window.hearthFlush();
const again = await ctx.window.hearthPull();
assert.strictEqual(again.gone, 1);
assert.ok(!vault.exists('/Pandora/SOUL.md'));
assert.ok(hearth.files.has('/Pandora/while-away.md'));
console.log('PASS a delete on HEARTH while away goes here too; her new files stay and go up');

// 6. over HTTPS the key travels as a Bearer
{
  const b = load('https://pc.example.ts.net');
  await b.ctx.window.hearthPull();
  assert.ok(b.hearth.calls.every(c => c.auth === `Bearer ${ID}.${SECRET}`));
  console.log('PASS over HTTPS the key travels as a Bearer');
}
console.log('ALL PASS hearth_link_test');
