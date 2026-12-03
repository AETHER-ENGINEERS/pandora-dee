// vdbridge's names fitted to Vector's caps (host/vdbridge_fit.py): applied to the installed cloner.py once, recognized
// after that, and cutting a name at the last whole character within 64 UTF-8 bytes (topics 1024). A made-up cloner.py
// with the same spots as the pinned vdbridge; Python from PATH.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-vdfit-'));
const PY = [['python3', []], ['py', ['-3']], ['python', []]].find(([c, a]) => { try { return spawnSync(c, [...a, '--version']).status === 0; } catch { return false; } });
const py = (args, env = {}) => spawnSync(PY[0], [...PY[1], ...args], { cwd: tmp, encoding: 'utf8', env: { ...process.env, PYTHONPATH: tmp, ...env } });

try {
  if (!PY) throw new Error('no Python on PATH');
  const pkg = path.join(tmp, 'vector_discord_bridge'); fs.mkdirSync(pkg);
  fs.writeFileSync(path.join(pkg, '__init__.py'), '');
  // the made-up file carries some of the pinned file's spots: the guild name, the first channel, a role name, and a topic
  fs.writeFileSync(path.join(pkg, 'cloner.py'), [
    'from .store import Store', '',
    'def names(guild, first, ch, role):',
    '    a = call(guild.name, description=guild.description, first_channel=first.name if first else None)',
    '    kw = dict(name=role.name, x=1)',
    '    topic = getattr(ch, "topic", None)',
    '    return a, kw, topic', '',
  ].join('\n'));
  fs.writeFileSync(path.join(pkg, 'store.py'), 'class Store: pass\n');

  const first = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  const after = fs.readFileSync(path.join(pkg, 'cloner.py'), 'utf8');
  ok(/vdbridge-fit: applied/.test(first.stdout) && /def _fit\(text, cap=64\)/.test(after), 'applied to the installed cloner.py: ' + first.stdout.trim());
  ok(/call\(_fit\(guild\.name\), description=guild\.description, first_channel=_fit\(first\.name\)/.test(after) && /dict\(name=_fit\(role\.name\)/.test(after) && /_fit\(getattr\(ch, "topic", None\), 1024\)/.test(after), 'the guild, first channel and role names are fitted, and the topic to 1024');
  const second = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  ok(/already applied/.test(second.stdout) && fs.readFileSync(path.join(pkg, 'cloner.py'), 'utf8') === after, 'a second run changes nothing');

  const r = py(['-c', [
    'from vector_discord_bridge.cloner import _fit',
    'long = "\\U0001F31F" * 20 + "x"',            // 20 four-byte stars and an x: 81 bytes
    'f = _fit(long)',
    'print(len(f.encode("utf-8")), f == "\\U0001F31F" * 16, _fit("short"), _fit(None), len(_fit("a" * 2000, 1024)))',
  ].join('\n')]);
  ok(r.stdout.trim() === '64 True short None 1024', 'a long name is cut at the last whole character within 64 bytes; short ones and None pass: ' + (r.stdout.trim() || r.stderr.slice(0, 200)));

  fs.rmSync(pkg, { recursive: true, force: true });
  const none = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  ok(/not installed here/.test(none.stdout) && none.status === 0, 'with no vdbridge installed, it says so and stops nothing');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
