// Her current shell on the host (host/shell.cjs, host/shell_node_child.cjs): her Atelier's own, from her built page
// (dist/pandora-dee.html), with its BusyBox applets and its SQLite (both embedded in the page), node with SQLite, and
// pandora: her tools and her model from the shell and from her node scripts. Each of the page's workers in a sandboxed
// process of its own. A synthetic home and a stand-in model; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createLoop } = require(path.join(ROOT, 'host', 'loop.cjs'));
const { createShell } = require(path.join(ROOT, 'host', 'shell.cjs'));
const { createNotes } = require(path.join(ROOT, 'host', 'notes.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-shell-'));
const home = path.join(tmp, 'home'); fs.mkdirSync(home);
const put = (vp, t) => { const f = path.join(home, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const get = (vp) => { try { return fs.readFileSync(path.join(home, ...vp.split('/').filter(Boolean))); } catch { return null; } };
const has = (vp) => fs.existsSync(path.join(home, ...vp.split('/').filter(Boolean)));

try {
  put('/Pandora/SOUL.md', '# SOUL\nA made-up stand-in.\n');
  put('/Garden/Ferns.md', '# Ferns\nFerns like shade. #garden\n');
  put('/Garden/Old.md', 'an old note\n');
  put('/Inbox.md', 'one\ntwo\nthree\n');
  put('/Pandora/keys/nsec.md', 'a made-up secret');
  const small = {}; const state = { lsAll: () => ({ values: small }), lsSet: (k, v) => { small[k] = v; }, dbGet: () => ({ value: null }) };
  const asked = [];
  const loop = createLoop({
    fetch: async () => { throw new Error('no network in this test'); }, // her Python's first fetch, offline here
    root: home, state, page: process.env.JV_WEB, isHers: (vp) => /^\/Pandora\/keys(\/|$)/i.test(vp), mayWrite: () => null,
    chat: async (role, req) => { asked.push(req); const q = String(req.messages.at(-1).content); return { content: /JSON/.test(JSON.stringify(req.messages)) ? '{"choice": "shade", "confidence": 0.9, "reason": "ferns"}' : `You asked: ${q}` }; },
  });
  const B = (command, timeout) => loop.callTool('bash', { command, ...(timeout ? { timeout } : {}) }, { scope: { role: 'owner' } });

  // ---------- her shell, from her page ----------
  let r = await B('help');
  ok(/^Pandora Dee shell — BusyBox WASM \(\d+ applets\) \+ JS/.test(r) && /sqlite3/.test(r), 'her shell is her Atelier\'s current one, from her built page: BusyBox and her JS applets, and sqlite3');
  const page = fs.readFileSync(process.env.JV_WEB, 'utf8').replace(/\r\n/g, '\n');
  ok(page.includes('class Shell {') && page.includes('const JS_ONLY = new Set([') && /'sqlite3', 'sqlite', 'pandora'/.test(page), 'the page has the shell it says it has');
  r = await B('type grep; type search');
  ok(/grep is \/bin\/grep \(busybox\.wasm\)/.test(r) && /search is a shell builtin/.test(r), 'BusyBox\'s own applets, and her vault commands built in, as in her Atelier');

  // ---------- BusyBox over her vault ----------
  r = await B('sed -i s/two/TWO/ /Inbox.md && grep -c "" /Inbox.md && awk \'NR==2\' /Inbox.md');
  ok(r.trim() === '3\nTWO' && String(get('/Inbox.md')) === 'one\nTWO\nthree\n', 'a BusyBox command changes the real file (sed -i), and awk reads it');
  r = await B('rm /Garden/Old.md && ls /Garden');
  ok(!has('/Garden/Old.md') && r.trim() === 'Ferns.md', 'what a command removes is removed');
  r = await B('mkdir -p /Seeds/2027 && echo pea > /Seeds/2027/list.txt && find /Seeds -type f');
  ok(r.trim() === '/Seeds/2027/list.txt' && String(get('/Seeds/2027/list.txt')) === 'pea\n', 'new folders and files');
  r = await B('find / -name "nsec*"; grep -rl "made-up secret" /; cat /Pandora/keys/nsec.md');
  ok(!/made-up secret/.test(r) && !/keys\/nsec/.test(r.replace(/cat: can't open '\/Pandora\/keys\/nsec\.md'/, '')) && /No such file/.test(r), 'her key files aren\'t in her shell\'s world at all');
  r = await B('rm -rf /Pandora');
  ok(/holds one of your own keys: the host never removes it/.test(r) && String(get('/Pandora/keys/nsec.md')) === 'a made-up secret' && has('/Pandora/SOUL.md'), 'and a command that would remove them is refused');
  const t0 = Date.now(); r = await B('sleep 30', 2);
  ok(/timed out after 2s/.test(r) && /code 124/.test(r) && Date.now() - t0 < 8000, 'a command that runs too long is stopped at its time');

  // ---------- SQLite ----------
  r = await B('sqlite3 /garden.db "create table beds(name, plant); insert into beds values (\'north\', \'fern\'), (\'south\', \'lilac\'); select plant from beds order by name;"');
  ok(r.trim() === 'fern\nlilac' && get('/garden.db').subarray(0, 15).toString() === 'SQLite format 3', 'sqlite3: a real SQLite file in her vault');
  r = await B('echo "select count(*) from beds;" | sqlite3 /garden.db');
  ok(r.trim() === '2', 'SQL on stdin');
  r = await B('sqlite3 :memory: "with recursive c(x) as (select 1 union all select x+1 from c) select count(*) from c;"', 2);
  ok(/interrupted after 2s timeout/.test(r) && /code 124/.test(r), 'a query that never ends is interrupted at its time');

  // ---------- node, with SQLite ----------
  put('/scripts/beds.js', 'const { DatabaseSync } = require("node:sqlite");\nconst db = new DatabaseSync("/garden.db");\ndb.prepare("insert into beds values (?, ?)").run("east", "moss");\nconsole.log(db.prepare("select group_concat(plant) p from beds").get().p);\n');
  r = await B('node /scripts/beds.js');
  ok(r.trim() === 'fern,lilac,moss', 'node: require("node:sqlite") reads and writes her database');
  r = await B('sqlite3 /garden.db "select plant from beds where name = \'east\'"');
  ok(r.trim() === 'moss', 'and what the script wrote is in the real file');
  r = await B('node -e "const D = require(\'better-sqlite3\'); const d = new D(\':memory:\'); console.log(d.prepare(\'select 6*7 a\').get().a)"');
  ok(r.trim() === '42', 'better-sqlite3 too, as in her Atelier');
  r = await B('node -e "let a = \'none\'; try { a = typeof this.constructor.constructor(\'return process\')(); } catch (e) { a = \'refused\'; } console.log(a, typeof fetch, typeof process.env.PATH)"');
  ok(/^refused undefined undefined/.test(r.trim()), 'a script still can\'t reach the host\'s Node, the network, or its environment');

  // ---------- pandora: her tools and her model ----------
  r = await B('pandora tool notes_search query=ferns');
  ok(/\/Garden\/Ferns\.md/.test(r), 'pandora tool: one of her tools, from the shell');
  r = await B('node -e "const t = await pandora.tool(\'read\', { path: \'/Garden/Ferns.md\' }); console.log(t.split(\'\\n\')[1])"');
  ok(r.trim() === 'Ferns like shade. #garden', 'pandora.tool() from a node script, the answer waited for');
  r = await B('node -e "await pandora.tool(\'write\', { path: \'/from-script.md\', content: \'hello\' }); console.log(require(\'fs\').readFileSync(\'/from-script.md\', \'utf8\'))"');
  ok(r.trim() === 'hello' && String(get('/from-script.md')) === 'hello', 'a tool that writes, and the script sees what it wrote');
  r = await B('pandora tool read path=/Pandora/keys/nsec.md');
  ok(/own keys/.test(r) && !/made-up secret/.test(r), 'her tools keep their own checks');
  r = await B('pandora ask "what do ferns like?"');
  ok(r.trim() === 'You asked: what do ferns like?', 'pandora ask: one answer from her chat model');
  r = await B('pandora decide \'{"state": "a shady bed", "question": "what to plant", "options": ["shade", "sun"]}\'');
  ok(/"choice": "shade"/.test(r), 'pandora decide: a decision, as data');
  await B('pandora kv set bed \'"north"\'');
  r = await B('node -e "console.log(await pandora.kv.get(\'bed\'))"');
  ok(r.trim() === 'north' && small.jadekv && small.jadekv.bed === 'north', 'pandora kv keeps small things for her scripts, with her small things on the host');
  r = await B('crontab -l');
  ok(/your schedule tool/.test(r) && /code 1/.test(r), 'crontab says where her schedules are on the host');
  r = await B('python -c "print(1)"');
  ok(/python: could not download MicroPython 1\.27\.0/.test(r) && /needs internet once/.test(r) && /code 1\b/.test(r), 'python is there (her Atelier\'s MicroPython): offline before its first fetch, it says so plainly (host_atelier_tools_test runs it)');

  // ---------- without her built page ----------
  const old = createShell({ root: home, notes: createNotes({ root: home, herDir: () => 'Pandora' }), page: false, isHers: (vp) => /^\/Pandora\/keys(\/|$)/i.test(vp) });
  r = await old.bash({ command: 'help' });
  ok(old.from === 'snapshot' && /JS applets/.test(r) && !/BusyBox WASM \(/.test(r), 'without her built page, the shell in host/shell_fallback.js answers, with her JS applets');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
