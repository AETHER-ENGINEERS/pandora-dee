// Setup on Linux and macOS (clients/desktop/setup.sh), end to end in a sandbox: her home host and her window for one
// resident (the window paired by Setup itself, from the PIN in the new host's log), a second resident's window beside
// it that replaces nothing, and each part taken away again, leaving her home. Synthetic names; no services registered.
//
//   node tests/desktop_setup_test.mjs <her window's published folder>
//   node tests/desktop_setup_test.mjs --bundle <a release bundle: setup.sh, window/, host-files/ (scripts/bundle.sh)>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = process.argv[2] === '--bundle' ? path.resolve(process.argv[3] || '') : null;
const WINDOW = BUNDLE ? path.join(BUNDLE, 'window') : path.resolve(process.argv[2] || '');
// from a bundle, Setup finds its window and the host's files beside itself, as it does once downloaded
const files = (...a) => BUNDLE ? [] : a;
if (!fs.existsSync(path.join(WINDOW, 'pandora-dee'))) { console.error('Usage: node tests/desktop_setup_test.mjs <the window\'s published folder>'); process.exit(2); }
const mac = process.platform === 'darwin';
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const box = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-setup-'));
const port = 20000 + Math.floor(Math.random() * 20000);
const setup = (...a) => spawnSync('sh', [BUNDLE ? path.join(BUNDLE, 'setup.sh') : path.join(ROOT, 'clients', 'desktop', 'setup.sh'), '--sandbox', box, ...a], { encoding: 'utf8', timeout: 120000 });
const env = { ...process.env, PANDORA_DEE_CONFIG: path.join(box, '.config', 'pandora-dee'), PANDORA_DEE_KEYSTORE: 'file' };
const hello = async () => { try { return await (await fetch(`http://127.0.0.1:${port}/host/hello`)).json(); } catch { return null; } };
const home = path.join(box, 'Pandora Dee', 'her home');

// her things, from her Atelier: a config backup (made up), brought in by Setup
const backup = path.join(box, 'her-config-backup.json');
fs.writeFileSync(backup, JSON.stringify({ app: 'jade-vault', format: 1, kind: 'config', exportedAt: '2026-11-21T10:00:00.000Z', includesKeys: false, settings: { personName: 'Tide Keeper' }, storage: {}, vault: { files: { '/Pandora/SOUL.md': '# SOUL\n\nbrought in by Setup\n' } } }));

try {
  let r = setup('--unattended', '--mode', 'both', '--id', 'tidepool', '--name', 'Tidepool (test)', '--port', String(port), ...files('--window-files', WINDOW, '--host-files', ROOT), '--device', 'Setup (test)', '--backup', backup);
  ok(r.status === 0, 'Setup installs her home host and her window, with no one answering: ' + (r.stderr || r.stdout).trim().slice(-400));
  const soul = path.join(home, 'Pandora', 'SOUL.md');
  ok(fs.existsSync(soul) && fs.readFileSync(soul, 'utf8').includes('brought in by Setup') && /Her things are in/.test(r.stdout), 'and brings her things in from a backup of her Atelier');
  const h = await hello();
  ok(h && h.app === 'pandora-dee-host' && h.resident.id === 'tidepool' && h.resident.name === 'Tidepool (test)', 'her new host answers, with her as its first resident');
  ok(fs.existsSync(path.join(home)) && fs.existsSync(path.join(box, 'Pandora Dee', 'her home (host)', 'host.log')), 'her home, and the host\'s records beside it (never inside)');
  const harborAt = mac ? path.join(box, 'Applications', 'The Harbor (Pandora Dee).app', 'Contents', 'MacOS', 'harbor') : path.join(box, '.local', 'share', 'applications', 'pandora-dee-harbor.desktop');
  ok(fs.existsSync(harborAt) && fs.readFileSync(harborAt, 'utf8').includes(`http://127.0.0.1:${port}/host/harbor`), mac ? 'the Harbor is an app in Applications' : 'the Harbor has a menu entry');
  const prog = mac ? path.join(box, 'Applications', 'Tidepool (test).app', 'Contents', 'MacOS', 'pandora-dee') : path.join(box, '.local', 'share', 'pandora-dee', 'windows', 'tidepool', 'pandora-dee');
  if (mac) {
    const plist = fs.readFileSync(path.join(box, 'Applications', 'Tidepool (test).app', 'Contents', 'Info.plist'), 'utf8');
    ok(plist.includes('<string>ae.pandoradee.window.tidepool</string>') && plist.includes('<string>Tidepool (test)</string>'), 'on macOS her window is an app of its own, named after her, with its own bundle id');
  } else {
    const entry = fs.readFileSync(path.join(box, '.local', 'share', 'applications', 'pandora-dee-tidepool.desktop'), 'utf8');
    const launch = fs.readFileSync(path.join(box, '.local', 'bin', 'pandora-dee-tidepool'), 'utf8');
    ok(/^Name=Tidepool \(test\)$/m.test(entry) && launch.includes("--profile 'tidepool'"), 'on Linux her window has its own program folder, launcher and menu entry, named after her');
  }
  r = spawnSync(prog, ['--profile', 'tidepool', '--check'], { env, encoding: 'utf8', timeout: 60000 });
  let j = null; try { j = JSON.parse(r.stdout.trim()); } catch { }
  ok(r.status === 0 && j && j.resident === 'tidepool', 'Setup paired her window itself, from the PIN in her new host\'s log: ' + (r.stderr || r.stdout).trim().slice(0, 300));

  r = setup('--unattended', '--mode', 'client', '--host', `http://127.0.0.1:${port}`, '--resident', 'reef', '--name', 'Reef (test)', ...files('--window-files', WINDOW));
  const second = mac ? path.join(box, 'Applications', 'Reef (test).app') : path.join(box, '.local', 'share', 'pandora-dee', 'windows', 'reef');
  ok(r.status === 0 && fs.existsSync(second) && fs.existsSync(prog), 'a second resident\'s window installs beside the first, replacing nothing');
  const reef = JSON.parse(fs.readFileSync(path.join(box, '.config', 'pandora-dee', 'reef', 'profile.json'), 'utf8'));
  ok(reef.host === `http://127.0.0.1:${port}` && reef.resident === 'reef' && !reef.keyIn, 'with no PIN, her window remembers her host and asks for a PIN when it opens');

  r = setup('--list');
  ok(/window-tidepool/.test(r.stdout) && /window-reef/.test(r.stdout) && /host/.test(r.stdout), 'Setup lists what it installed');
  r = setup('--uninstall', 'reef', '--forget');
  ok(r.status === 0 && !fs.existsSync(second) && fs.existsSync(prog) && !fs.existsSync(path.join(box, '.config', 'pandora-dee', 'reef')), 'one resident\'s window is taken away alone (and, asked to, its profile)');
  r = setup('--uninstall', 'tidepool');
  ok(r.status === 0 && !fs.existsSync(prog) && fs.existsSync(path.join(box, '.config', 'pandora-dee', 'tidepool', 'profile.json')), 'her window is taken away, and its profile kept for a window installed again');
  r = setup('--uninstall-host');
  const harbor = mac ? path.join(box, 'Applications', 'The Harbor (Pandora Dee).app') : path.join(box, '.local', 'share', 'applications', 'pandora-dee-harbor.desktop');
  ok(!fs.existsSync(harbor), 'taking the host away takes the Harbor\'s shortcut too');
  await new Promise((res) => setTimeout(res, 1500));
  ok(r.status === 0 && !(await hello()) && fs.existsSync(home) && fs.existsSync(path.join(box, 'Pandora Dee', 'her home (host)')), 'her home host is stopped and taken away; her home and its records stay');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  spawnSync('sh', [path.join(ROOT, 'clients', 'desktop', 'setup.sh'), '--sandbox', box, '--uninstall-host']);
  try { fs.rmSync(box, { recursive: true, force: true }); } catch { }
}
console.log(log.concat(fail).join('\n'));
console.log(`\n${log.length} passed, ${fail.length} failed`);
process.exit(fail.length ? 1 : 0);
