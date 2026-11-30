// Her vault for her windows (host/vault_api.cjs, host/API.md "Her vault"), and open_note: a note she shows, sent to
// every window of hers that's watching (the state stream's "show"). A synthetic home, a paired test device and a
// stand-in model; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-vault-'));
const HOME = path.join(tmp, 'home');
const w = (vp, t) => { const f = path.join(HOME, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const rd = (vp) => { try { return fs.readFileSync(path.join(HOME, ...vp.split('/').filter(Boolean)), 'utf8'); } catch { return null; } };
w('/Pandora/SOUL.md', '# SOUL\n\nI am a made-up stand-in.\n');
w('/Garden/Ferns.md', '# Ferns\n\nFerns like shade. #garden\n');
w('/Garden/Lilacs.md', '# Lilacs\n\nLilacs like sun. #garden\n');
w('/Garden/zinnia.txt', 'zinnias\n');
w('/Garden/.secret-draft.md', 'hidden draft');
w('/Pandora/keys/nsec.md', 'a made-up secret');
fs.writeFileSync(path.join(HOME, 'Garden', 'seed.bin'), Buffer.from([1, 0, 2, 0]));

let next = null;
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const j = JSON.parse(b || '{}'); const last = j.messages.at(-1) || {};
    const say = (content, tc) => res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] }));
    if (last.role === 'tool') return say(`Done: ${String(last.content)}`);
    if (next) { const n = next; next = null; return say('', [{ id: 'c1', type: 'function', function: { name: n.name, arguments: JSON.stringify(n.args) } }]); }
    say('Hello.');
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));
const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { s: { kind: 'openai', label: 'S', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 's', model: 's' } } }, 't');
const release = fae.nap.connect({ device: 't', page: 't' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };
const q = encodeURIComponent;

try {
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;
  // ---------- only for her devices ----------
  ok((await call('/host/vault/list?path=/')).status === 401, 'her vault is only for her paired devices');

  // ---------- list ----------
  let r = await call('/host/vault/list?path=/', { token: tok });
  ok(r.status === 200 && r.path === '/' && r.items.map((x) => x.name).join() === 'Garden,Pandora' && r.items.every((x) => x.dir), 'a folder: its folders first');
  r = await call('/host/vault/list?path=' + q('/Garden'), { token: tok });
  ok(r.items.map((x) => x.name).join() === 'Ferns.md,Lilacs.md,seed.bin,zinnia.txt' && r.items[0].path === '/Garden/Ferns.md' && r.items[0].size > 0 && r.items[0].mtime > 0, 'its notes and files, with their paths, sizes and times; nothing hidden (dot names) is listed');
  r = await call('/host/vault/list?path=' + q('/Pandora'), { token: tok });
  ok(r.items.map((x) => x.name).join() === 'SOUL.md', 'her keys aren\'t listed');
  ok((await call('/host/vault/list?path=' + q('/Pandora/keys'), { token: tok })).status === 404, 'nor is their folder there to look in');
  ok((await call('/host/vault/list?path=' + q('/../'), { token: tok })).status === 400 && (await call('/host/vault/list?path=' + q('/Nowhere'), { token: tok })).status === 404, 'a path out of her home is refused, one that isn\'t there says so');

  // ---------- read ----------
  r = await call('/host/vault/file?path=' + q('/Garden/Ferns.md'), { token: tok });
  ok(r.status === 200 && r.text === '# Ferns\n\nFerns like shade. #garden\n' && r.mtime > 0, 'a note: its text and its time');
  ok((await call('/host/vault/file?path=' + q('/Pandora/keys/nsec.md'), { token: tok })).status === 404, 'her key files are never read');
  ok((await call('/host/vault/file?path=' + q('/Garden/.secret-draft.md'), { token: tok })).status === 404, 'nor hidden ones');
  ok((await call('/host/vault/file?path=' + q('/Garden/seed.bin'), { token: tok })).status === 415, 'a file that isn\'t text says so');
  ok((await call('/host/vault/file?path=' + q('/Garden'), { token: tok })).status === 400, 'a folder isn\'t a note');

  // ---------- write ----------
  const ferns = await call('/host/vault/file?path=' + q('/Garden/Ferns.md'), { token: tok });
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/Garden/Ferns.md', text: '# Ferns\n\nFerns like deep shade.\n', mtime: ferns.mtime } });
  ok(r.status === 200 && rd('/Garden/Ferns.md') === '# Ferns\n\nFerns like deep shade.\n' && r.mtime >= ferns.mtime, 'a change, with the time it was read: written');
  const t1 = r.mtime;
  await sleep(30); w('/Garden/Ferns.md', '# Ferns\n\nShe changed it meanwhile.\n');
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/Garden/Ferns.md', text: 'mine', mtime: t1 } });
  ok(r.status === 409 && /changed this note since you opened it/.test(r.error) && r.mtime > t1 && /meanwhile/.test(rd('/Garden/Ferns.md')), 'if someone changed it since it was read, nothing is written, and the host says so');
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/Seeds/2027.md', text: '# Seeds\n' } });
  ok(r.status === 200 && rd('/Seeds/2027.md') === '# Seeds\n', 'a new note, in a new folder');
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/Seeds/2027.md', text: 'again' } });
  ok(r.status === 409 && /already a note there/.test(r.error) && rd('/Seeds/2027.md') === '# Seeds\n', 'a new note never writes over one that\'s there');
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/Pandora/keys/nsec.md', text: 'x' } });
  ok(r.status === 404 && rd('/Pandora/keys/nsec.md') === 'a made-up secret', 'her key files are never written');
  r = await call('/host/vault/file', { method: 'PUT', token: tok, body: { path: '/../outside.md', text: 'x' } });
  ok(r.status === 400 && !fs.existsSync(path.join(tmp, 'outside.md')), 'nor anything outside her home');

  // ---------- search ----------
  r = await call('/host/vault/search?q=' + q('lilacs sun'), { token: tok });
  ok(r.status === 200 && r.results[0].path === '/Garden/Lilacs.md' && r.results[0].link === 'Lilacs' && /Lilacs like sun/.test(r.results[0].snippet), 'search: her notes, ranked, with the words around what matched');
  r = await call('/host/vault/search?q=' + q('#garden'), { token: tok });
  // (Ferns lost its tag when it was changed meanwhile, above)
  ok(r.results.map((x) => x.path).join() === '/Garden/Lilacs.md', 'a #tag finds its notes');
  r = await call('/host/vault/search?q=secret', { token: tok });
  ok(!r.results.some((x) => /keys|secret-draft/.test(x.path)), 'never her keys, never hidden notes');

  // ---------- open_note: her windows that watch ----------
  const defs = fae.loop().allToolDefs().map((d) => d.function.name);
  ok(defs.includes('open_note'), 'open_note is one of her tools on the host');
  r = await fae.loop().callTool('open_note', { note: 'Lilacs' }, { scope: { role: 'owner' } });
  ok(/^No window of theirs is open right now, so nothing was shown\. The note is at \/Garden\/Lilacs\.md\.$/.test(r), 'with no window watching, she\'s told so');
  const ctl = new AbortController(); const got = [];
  const stream = fetch(BASE + '/host/state/stream', { headers: { Authorization: 'Bearer ' + tok, 'X-Page': 'w1' }, signal: ctl.signal }).then(async (x) => {
    const rdr = x.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rdr.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { got.push(JSON.parse(l)); } catch { /* */ } } }
  }).catch(() => {});
  await sleep(300);
  next = { name: 'open_note', args: { note: 'Lilacs', mode: 'edit' } };
  const t = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'show me the lilacs note' } });
  let d; for (let i = 0; i < 40; i++) { d = await call(`/host/chat/turn/${t.turn}?wait=3000`, { token: tok }); if (d.state !== 'running') break; }
  await sleep(200);
  const shown = got.find((e) => e.kind === 'show');
  ok(shown && shown.path === '/Garden/Lilacs.md' && shown.mode === 'edit', 'from a chat, the note she shows goes to every window watching (kind "show", its path and mode)');
  ok(d && /Done: Opened \/Garden\/Lilacs\.md on the user's screen\./.test(d.reply), 'and she\'s told it was opened, in her Atelier\'s words');
  r = await fae.loop().callTool('open_note', { note: '/Pandora/keys/nsec.md' }, { scope: { role: 'owner' } });
  ok(/^Not done: No note named/.test(r), 'never one of her keys');
  r = await fae.loop().callTool('open_note', { note: 'Tulips' }, { scope: { role: 'owner' } });
  ok(/^Not done: No note named "Tulips"\. Write it first, then open it\.$/.test(r), 'a note that isn\'t there says so, as in her Atelier');
  r = await fae.loop().callTool('open_note', { note: 'Lilacs' }, { scope: { role: 'member' } });
  ok(/^Not in this chat/.test(r), 'and it\'s only for her person and her own chats');
  ctl.abort(); await stream;
  const logs = fs.readFileSync(path.join(tmp, 'state', 'events.jsonl'), 'utf8');
  ok(/vault\.write/.test(logs) && !/made-up secret/.test(logs), 'a window\'s write is in the host\'s log (where, and which device); never a key');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  model.close();
  await sleep(50);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
