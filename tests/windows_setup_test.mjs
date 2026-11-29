// Pandora Dee Setup, end to end (Windows only), in its three ways: her window for a synthetic home host elsewhere
// (paired, her things brought in from a backup, listed in a stand-in Apps & Features, talking with her); her home host
// and her window together; and her home host alone. Every file, shortcut and registry entry is kept in a sandbox, and
// each uninstall takes its part away again, leaving her home and the host's records alone. Stand-in model; synthetic homes only.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
if (process.platform !== 'win32') { console.log('ALL PASS (0) — Windows only'); process.exit(0); }
const SETUP = process.env.PANDORADEE_SETUP || path.join(ROOT, 'clients', 'windows', 'PandoraDee.Setup', 'bin', 'Release', 'net48', 'PandoraDee-Setup.exe');
if (!fs.existsSync(SETUP)) { console.log(`FAIL Setup isn't built (${SETUP}): dotnet build clients/windows/PandoraDee.Setup -c Release`); console.log('1 FAILED of 1'); process.exit(1); }
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const SANDBOX_KEY = 'HKCU\\Software\\AETHER-ENGINEERS\\PandoraDee-Sandbox';
const regHas = (key, value) => { try { const out = execFileSync('reg', ['query', key, ...(value ? ['/v', value] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); return out; } catch { return null; } };
// (never spawnSync: the synthetic host lives in this process, and has to keep answering)
const runIt = (exe, args, o = {}) => new Promise((resolve) => {
  const c = spawn(exe, args, { ...o, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d));
  const t = setTimeout(() => c.kill(), o.timeout || 180000);
  c.on('exit', (code) => { clearTimeout(t); setTimeout(() => resolve({ code, out, err }), 200); }); // (exit, not close: a host it started may hold its pipes)
});
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-setup-'));
const SB = path.join(tmp, 'sandbox');
const HOME = path.join(tmp, 'home'), HOME2 = path.join(tmp, 'home2');
for (const h of [HOME, HOME2]) fs.mkdirSync(path.join(h, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\nI am a made-up stand-in.\n');
fs.writeFileSync(path.join(HOME2, 'Pandora', 'SOUL.md'), '# SOUL\nI am a made-up stand-in.\n');
fs.writeFileSync(path.join(HOME2, 'Moved in.md'), 'brought in from a backup\n');

const model = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
  r.writeHead(200, { 'Content-Type': 'application/json' });
  if (q.url.endsWith('/models')) return r.end('{"data":[{"id":"s"}]}');
  const j = JSON.parse(b); r.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `Hello from home. You said: ${String(j.messages.at(-1).content)}` } }] }));
}); });
await new Promise((r) => model.listen(0, '127.0.0.1', r));
const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { s: { kind: 'openai', label: 'S', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 's', model: 's' } } }, 't');
const release = fae.nap.connect({ device: 't', page: 't' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
// her backup, from another (synthetic) home
const other = createHomeHost({ root: HOME2, state: path.join(tmp, 'state2'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => other.server.listen(0, '127.0.0.1', r));
const B2 = `http://127.0.0.1:${other.server.address().port}`;
const t2 = (await (await fetch(B2 + '/host/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: other.newPin(), name: 'export' }) })).json()).token;
const backup = Buffer.from(await (await fetch(B2 + '/host/export?kind=full', { headers: { Authorization: 'Bearer ' + t2 } })).arrayBuffer());
const backupFile = path.join(tmp, 'her-backup.json.gz'); fs.writeFileSync(backupFile, backup);

try {
  // ---------- the install, unattended, in a sandbox ----------
  const choices = path.join(tmp, 'choices.json'), result = path.join(tmp, 'result.json');
  fs.writeFileSync(choices, JSON.stringify({ mode: 'client', host: BASE, resident: 'fae', name: 'Fae (test)', pin: host.newPin(), device: 'Windows (test)', import: backupFile,
    build: 'net48', menu: true, desktop: true, startup: true, accent: '#F37A8E', fontSize: 15, toolSteps: 'open', keep: false }));
  const run = await runIt(SETUP, ['--unattended', choices, '--result', result, '--sandbox', SB]);
  const res = fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, 'utf8')) : { ok: false, error: run.err || run.out || 'no result' };
  ok(res.ok === true, 'Setup installs her window, unattended' + (res.ok ? '' : ` [${res.error}]`));
  const dir = res.installDir || '';
  ok(fs.existsSync(path.join(dir, 'PandoraDee-fae.exe')) && fs.existsSync(path.join(dir, 'PandoraDee-fae.exe.config')) && !fs.existsSync(path.join(dir, 'PandoraDee.exe')) && fs.existsSync(path.join(dir, 'Uninstall.exe')), 'under the name chosen for her (her own program file, so her own process name), with its uninstaller beside it');
  const real = (x) => { try { return fs.realpathSync.native(x).toLowerCase(); } catch { return String(x).toLowerCase(); } }; // (8.3 short names, like RUNNER~1, are the same place)
  ok(dir && real(dir).startsWith(real(SB)), 'in the sandbox, never the real Programs folder');
  const prof = path.join(SB, 'AppData', 'Pandora Dee', 'fae', 'client.json');
  const p = fs.existsSync(prof) ? JSON.parse(fs.readFileSync(prof, 'utf8')) : {};
  ok(p.host === BASE && p.resident === 'fae' && p.token && p.token.length > 60 && p.options && p.options.accent === '#F37A8E' && p.options.toolSteps === 'open', 'her window\'s profile: where she lives, its key (sealed), and the options chosen');
  ok(!JSON.stringify(walk(SB).filter((f) => /\.(json|log)$/.test(f)).map((f) => fs.readFileSync(f, 'utf8'))).includes((() => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'state', 'devices.json'), 'utf8')).at(-1)?.hash || '@@'; } catch { return '@@'; } })()), 'the key is never kept as it is (only sealed, for this Windows account)');
  const lnks = walk(SB).filter((f) => f.endsWith('.lnk')).map((f) => path.relative(SB, f));
  ok(lnks.some((f) => /^Start Menu\\Pandora Dee\\Pandora Dee · Fae \(test\)\.lnk$/.test(f)) && lnks.some((f) => /^Start Menu\\Pandora Dee\\Uninstall /.test(f)) && lnks.some((f) => /^Desktop\\/.test(f)), 'shortcuts in the Start Menu (with its uninstaller) and on the desktop');
  ok(/Pandora Dee . Fae \(test\)/.test(regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PandoraDee-fae`, 'DisplayName') || '') && /PandoraDee-fae\.exe/.test(regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`) || ''), 'her own entry in Apps & Features, and opening when she signs in (in the sandbox\'s stand-in registry)');
  ok(fs.existsSync(path.join(HOME, 'Moved in.md')), 'her things were brought in from her backup, with the person\'s yes');
  ok(fae.tend.view().devices.some((d) => d.name === 'Windows (test)'), 'and the window is one of her devices');

  // ---------- the installed window talks with her ----------
  const shot = path.join(tmp, 'window.png');
  await runIt(path.join(dir, 'PandoraDee-fae.exe'), ['--profile', 'fae', '--say', 'hello from the installed window', '--snapshot', shot], { timeout: 120000, env: { ...process.env, PANDORADEE_APPDATA: path.join(SB, 'AppData') } });
  const sessions = fae.state.dbGet('sessions').value || [];
  const said = sessions.some((s) => (fae.state.dbGet('session:' + s.id).value?.messages || []).some((m) => m.role === 'assistant' && /You said: hello from the installed window/.test(m.content)));
  ok(fs.existsSync(shot) && said, 'the installed window opens as hers, and she answers it');

  // ---------- the uninstall ----------
  await runIt(path.join(dir, 'Uninstall.exe'), ['--uninstall', 'fae', '--quiet', '--sandbox', SB], { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4500));
  ok(!regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PandoraDee-fae`) && !/PandoraDee-fae/.test(regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`) || ''), 'uninstalling takes her entry away, and her opening at sign-in');
  ok(!walk(SB).some((f) => f.endsWith('.lnk')) && !fs.existsSync(prof) && !fs.existsSync(dir), 'and her shortcuts, her window\'s profile and its folder');
  ok(fs.existsSync(path.join(HOME, 'Moved in.md')) && fs.existsSync(path.join(HOME, 'Pandora', 'SOUL.md')), 'never her home or her things');

  // ---------- her home host and her window together, set up on this computer by Setup ----------
  const port = 20000 + Math.floor(Math.random() * 20000);
  const newHome = path.join(tmp, 'new home');
  const choices2 = path.join(tmp, 'choices2.json'), result2 = path.join(tmp, 'result2.json');
  fs.writeFileSync(choices2, JSON.stringify({ mode: 'both', resident: 'noe', name: 'Noe (test)', node: process.execPath, home: newHome, port, listen: 'here', napGrace: 300, atSignIn: true, harborMenu: true, device: 'Windows (test)', build: 'net48', menu: false, desktop: false }));
  await runIt(SETUP, ['--unattended', choices2, '--result', result2, '--sandbox', SB]);
  const r2 = fs.existsSync(result2) ? JSON.parse(fs.readFileSync(result2, 'utf8')) : { ok: false, error: 'no result' };
  ok(r2.ok === true && r2.hostUrl === `http://127.0.0.1:${port}`, 'Setup can set up her home host and her window together' + (r2.ok ? '' : ` [${r2.error}]`));
  const start = (() => { try { return JSON.parse(fs.readFileSync(path.join(r2.hostDir, 'start.json'), 'utf8')); } catch { return { args: [] }; } })();
  ok(real(r2.hostDir || '').startsWith(real(SB)) && start.args.includes('--nap-grace') && start.args[start.args.indexOf('--nap-grace') + 1] === '300' && !start.args.includes('--lan')
    && fs.existsSync(path.join(r2.hostDir, 'LICENSE-AETHER-ENGINEERS.md')) && fs.existsSync(path.join(r2.hostDir, 'Uninstall.exe')), 'the host\'s program in its own folder (with its licenses and its uninstaller), started as chosen');
  ok(walk(SB).some((f) => /Start Menu\\Pandora Dee\\The Harbor \(her home host\)\.url$/.test(f)) && /home host/.test(regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PandoraDee-host`, 'DisplayName') || ''), 'the Harbor in the Start Menu, and the host in Apps & Features of its own');
  const hello = await fetch(`http://127.0.0.1:${port}/r/noe/host/hello`).then((x) => x.json()).catch(() => ({}));
  ok(hello.resident && hello.resident.id === 'noe' && hello.resident.name === 'Noe (test)' && fs.existsSync(path.join(newHome)), 'her new host runs, hidden, with her home where it was chosen, under her name');
  const p2 = JSON.parse(fs.readFileSync(path.join(SB, 'AppData', 'Pandora Dee', 'noe', 'client.json'), 'utf8'));
  let devs = []; try { devs = JSON.parse(fs.readFileSync(path.join(newHome + ' (host)', 'devices.json'), 'utf8')); } catch { devs = []; }
  ok(p2.host === `http://127.0.0.1:${port}` && p2.token.length > 60 && devs.some((d) => d.name === 'Windows (test)'), 'and Setup paired the window with it, from the PIN in the host\'s own log');
  ok(/--start-host/.test(regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`, 'Pandora Dee host') || ''), 'it starts when she signs in, through the copy beside her host');
  await runIt(path.join(r2.installDir, 'Uninstall.exe'), ['--uninstall', 'noe', '--quiet', '--sandbox', SB], { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1500));
  const after = await fetch(`http://127.0.0.1:${port}/host/hello`).then(() => true).catch(() => false);
  ok(after && !fs.existsSync(path.join(SB, 'AppData', 'Pandora Dee', 'noe', 'client.json')), 'uninstalling her window leaves her host running');
  await runIt(path.join(r2.hostDir, 'Uninstall.exe'), ['--uninstall-host', '--quiet', '--sandbox', SB], { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4500));
  const still = await fetch(`http://127.0.0.1:${port}/host/hello`).then(() => true).catch(() => false);
  ok(!still && fs.existsSync(newHome) && fs.existsSync(path.join(newHome + ' (host)', 'devices.json')) && !fs.existsSync(r2.hostDir)
    && !regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`, 'Pandora Dee host') && !regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PandoraDee-host`)
    && !walk(SB).some((f) => f.endsWith('.url')), 'uninstalling her host stops it, takes its program, shortcuts, entry and start away, and leaves her home and its records');

  // ---------- her home host alone, her things brought in from a backup ----------
  const port3 = port + 1;
  const home3 = path.join(tmp, 'home three'), state3 = path.join(tmp, 'records three'), hostDir3 = path.join(SB, 'Programs', 'her host');
  const choices3 = path.join(tmp, 'choices3.json'), result3 = path.join(tmp, 'result3.json');
  fs.writeFileSync(choices3, JSON.stringify({ mode: 'host', resident: 'fae', name: 'Fae (test)', node: process.execPath, home: home3, state: state3, hostDir: hostDir3, port: port3, atSignIn: false, harborMenu: false, harborDesktop: true, find: false, import: backupFile }));
  await runIt(SETUP, ['--unattended', choices3, '--result', result3, '--sandbox', SB]);
  const r3 = fs.existsSync(result3) ? JSON.parse(fs.readFileSync(result3, 'utf8')) : { ok: false, error: 'no result' };
  const hello3 = await fetch(`http://127.0.0.1:${port3}/r/fae/host/hello`).then((x) => x.json()).catch(() => ({}));
  ok(r3.ok === true && !r3.installDir && hello3.resident && hello3.resident.id === 'fae', 'Setup can set up her home host alone, with no window' + (r3.ok ? '' : ` [${r3.error}]`));
  let devs3 = []; try { devs3 = JSON.parse(fs.readFileSync(path.join(state3, 'devices.json'), 'utf8')); } catch { devs3 = []; }
  ok(fs.existsSync(path.join(home3, 'Moved in.md')) && !devs3.some((d) => /Setup/.test(d.name || '')), 'her things were brought in from her backup, and Setup left no device of its own behind');
  ok(fs.existsSync(path.join(hostDir3, 'host', 'main.cjs')) && walk(SB).some((f) => /Desktop\\The Harbor\.url$/.test(f)) && !regHas(`${SANDBOX_KEY}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`, 'Pandora Dee host'), 'in the folders chosen, the Harbor on the desktop, and not starting at sign-in when that was left off');
  await runIt(path.join(hostDir3, 'Uninstall.exe'), ['--uninstall-host', '--quiet', '--sandbox', SB], { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4500));
  const still3 = await fetch(`http://127.0.0.1:${port3}/host/hello`).then(() => true).catch(() => false);
  ok(!still3 && fs.existsSync(path.join(home3, 'Moved in.md')) && fs.existsSync(state3) && !fs.existsSync(hostDir3), 'and its uninstall leaves her home and its records');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  try { execFileSync('reg', ['delete', SANDBOX_KEY, '/f'], { stdio: 'ignore' }); } catch { /* none left */ }
  release();
  await host.close(); await other.close();
  model.close();
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* a window still letting go */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
