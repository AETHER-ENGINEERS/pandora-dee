// Big vaults open smoothly (app/big_vaults.py). On a vault on disk, a BusyBox run copied every file into the shell
// first, one blocking read per file, and the startup check (busybox --list) did it too, so a workspace with tens of
// thousands of files (node_modules, .git) froze the page for minutes on opening. A run that needs no files gets none.
// A real home host on a made-up big vault: the page loads it, the shell starts, and the host reads almost nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NM = process.env.JV_NM || path.join(ROOT, 'node_modules');
const { chromium } = require(path.join(NM, 'playwright'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-bigvault-'));
const HOME = path.join(tmp, 'home');

// a workspace shaped like a real one: many small library files, a git folder, a few notes
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
for (let i = 0; i < 60; i++) for (let j = 0; j < 40; j++) w(path.join(HOME, 'node_modules', 'pkg' + i, 'lib', 'f' + j + '.js'), 'module.exports = ' + j + ';\n');
for (let i = 0; i < 300; i++) w(path.join(HOME, 'proj', '.git', 'objects', String(i % 20), 'o' + i), 'x'.repeat(100));
for (let i = 0; i < 40; i++) w(path.join(HOME, 'notes', 'n' + i + '.md'), '# Note ' + i + '\n');

// count the host's file reads (its disk module, wrapped)
const DH = require(path.join(ROOT, 'desktop', 'disk_host.cjs'));
let gets = 0; const make = DH.createDiskHost;
DH.createDiskHost = (...a) => { const d = make(...a); const call = d.call.bind(d); d.call = (name, args = []) => { if (name === 'get') gets++; return call(name, args); }; return d; };
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'big', name: 'Big (test)', page: process.env.JV_WEB });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const pr = await fetch(BASE + '/host/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: host.newPin(), name: 'test' }) });
  const { token } = await pr.json();
  await page.addInitScript((t) => { try { localStorage.setItem('pdhost:token', t); } catch {} }, token);
  await page.goto(BASE + '/');
  await page.waitForFunction(() => /BUSYBOX/i.test(document.querySelector('#chipShell')?.textContent || ''), null, { timeout: 60000 });
  const n = await page.evaluate(() => vfs.nodes.size);
  ok(n > 2700, `the page holds the whole vault from disk (${n} entries)`);
  ok(gets < 50, `the shell started without copying the vault: the host read ${gets} files of about 2,740`);
  const t0 = Date.now(); await page.evaluate(() => 1 + 1);
  ok(Date.now() - t0 < 2000, 'and the page answers at once');

  // her shell commands: node_modules and .git contents stay out unless a command names them or runs in them
  const before = gets;
  const plain = await page.evaluate(async () => { const r = await runShellLine('wc -l notes/n1.md'); return { out: String(r.out ?? r.stdout ?? ''), err: String(r.err ?? r.stderr ?? ''), r: JSON.stringify(r).slice(0, 300) }; });
  ok(/notes\/n1\.md/.test(plain.out) || /\b2\b/.test(plain.out), 'a plain command works: ' + plain.r);
  ok(gets - before < 200, `and copies only what it can touch (${gets - before} reads, not about 2,700)`);
  ok(/left out the contents of node_modules and \.git/.test(plain.err), 'it says what it left out');
  const named = await page.evaluate(async () => { const r = await runShellLine('ls node_modules/pkg3/lib'); return String(r.out ?? r.stdout ?? ''); });
  ok(/f0\.js/.test(named) && /f39\.js/.test(named), 'a command that names node_modules sees all of it');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { await browser.close(); await host.close?.(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
