// Pairing an Atelier the host doesn't serve (host/pair_device.cjs): with the host's PIN, its device key lands in a file
// (never on screen) and works for the host's tool server; a wrong PIN pairs nothing. A real home host on a made-up home.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-pairdev-'));
fs.mkdirSync(path.join(tmp, 'home'), { recursive: true });
const host = createHomeHost({ root: path.join(tmp, 'home'), state: path.join(tmp, 'state'), id: 'pd', name: 'Pair (test)' });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const run = (args) => new Promise((resolve) => {
  const { execFile } = require('node:child_process');
  execFile(process.execPath, [path.join(ROOT, 'host', 'pair_device.cjs'), ...args], { cwd: tmp }, (e, out) => resolve({ code: e ? e.code : 0, out: String(out) }));
});
try {
  const keyFile = path.join(tmp, 'key.txt');
  const good = await run([host.newPin(), '--host', BASE, '--file', keyFile, '--name', 'test-atelier']);
  const key = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '';
  ok(good.code === 0 && key.length > 20 && /Paired as "test-atelier"/.test(good.out), 'with the PIN, it pairs and keeps the key in the file');
  ok(!good.out.includes(key), 'the key is never printed');
  const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  const names = ((await r.json()).result?.tools || []).map((t) => t.name);
  ok(names.includes('wallet') && names.includes('host_fetch') && names.includes('host_info'), 'and that key opens the host\'s tool server: ' + names.join(', '));
  const bad = await run(['000000', '--host', BASE, '--file', path.join(tmp, 'bad.txt')]);
  ok(bad.code !== 0 && !fs.existsSync(path.join(tmp, 'bad.txt')) && /Not paired/.test(bad.out), 'a wrong PIN pairs nothing and writes no file');
  const none = await run(['123456', '--host', 'http://127.0.0.1:9', '--file', path.join(tmp, 'none.txt')]);
  ok(none.code !== 0 && /didn't answer/.test(none.out), 'with no host there, it says so');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { await host.close?.(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
