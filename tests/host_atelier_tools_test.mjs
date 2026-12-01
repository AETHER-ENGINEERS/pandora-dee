// Her Atelier's newest tools in her loop on the host (host/atelier_tools.cjs): the knowledge graph, Jade Lisp, her
// Plans and her Queue (with a slice of autonomous work), her walk on Vault Loci (the map on a window of the person's,
// stood in for here), her Python in her shell (MicroPython's test double, the one py_test uses), and a place for Jade
// as a resident with her own page. Each off until its switch is on. Made-up homes in a temp folder, a stand-in model;
// no browser, no network, no real identity or key.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const PAGE = path.resolve(process.env.JV_WEB);
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const { createAtelierTools } = require(path.join(ROOT, 'host', 'atelier_tools.cjs'));
const { createBridgeTools } = require(path.join(ROOT, 'host', 'bridge_tools.cjs'));
const { createState } = require(path.join(ROOT, 'host', 'state.cjs'));
const backup = require(path.join(ROOT, 'host', 'backup.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-atelier-tools-'));
const at = (dir, vp) => path.join(dir, ...vp.split('/').filter(Boolean));
const read = (dir, vp) => { try { return fs.readFileSync(at(dir, vp), 'utf8'); } catch { return null; } };
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', r)).then(() => `http://127.0.0.1:${s.address().port}`);
const call = async (base, p, { token, method = 'GET', body } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* text */ }
  return { status: r.status, text: t, json: j };
};
const NEW = ['knowledge', 'lisp', 'gantt', 'sched', 'vault_map'];

// her Python, as jsDelivr would hand it (the test double), counting the fetches
const MPY = 'https://cdn.jsdelivr.net/npm/@micropython/micropython-webassembly-pyscript@';
let cdn = { up: true, hits: 0, other: [] };
const fakeFetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith(MPY)) {
    cdn.hits++; if (!cdn.up) throw new Error('offline');
    if (u.endsWith('micropython.mjs')) return new Response(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'mpymock', 'micropython.min.mjs'), 'utf8'));
    if (u.endsWith('micropython.wasm')) return new Response(Buffer.concat([Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]), Buffer.from('MOCK-27')]));
  }
  cdn.other.push(u); throw new Error('no network in this test');
};

const FAE = path.join(tmp, 'fae-home'), FAE_STATE = path.join(tmp, 'fae-state');
fs.mkdirSync(at(FAE, '/Pandora'), { recursive: true }); fs.writeFileSync(at(FAE, '/Pandora/SOUL.md'), '# SOUL\n\nmade-up Fae stand-in\n');
fs.mkdirSync(at(FAE, '/notes'), { recursive: true }); fs.writeFileSync(at(FAE, '/notes/hello.md'), 'hello from a made-up note\n');
const host = createHomeHost({ root: FAE, state: FAE_STATE, id: 'fae', name: 'Fae (test)', page: PAGE, napGraceMs: 0, writerMs: 300, fetch: fakeFetch });
const base = await listen(host.server);
try {
  const r = host.resident('fae'); const loop = r.loop(); const atelier = r.atelier();
  const offered = () => loop.allToolDefs().map((d) => d.function.name).filter((n) => NEW.includes(n));
  const setS = (patch) => r.state.lsSet('settings', { ...(r.state.lsAll().values.settings || {}), ...patch }, 'test', 'host');

  // ---------- off until switched on ----------
  ok(atelier && NEW.every((n) => atelier.tools.some((t) => t.def.function.name === n)), 'her page gives the host all five of her newest tools: knowledge, lisp, gantt, sched, vault_map');
  ok(offered().length === 0, 'with her switches off, none is offered to her model');
  let out = await loop.callTool('knowledge', { action: 'stats' });
  ok(/^Not done: knowledge is switched off/.test(out) && !fs.existsSync(at(FAE, '/Pandora/Knowledge')), 'called anyway, it says it is switched off, and nothing is written');
  // a window switches them on, as it changes her other settings
  let res = await call(base, '/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } });
  const tok = res.json.token;
  res = await call(base, '/host/her/settings', { method: 'PATCH', token: tok, body: { knowledgeOn: true, lispOn: true, autonomyOn: true } });
  ok(res.status === 200 && r.state.lsAll().values.settings.knowledgeOn === true && r.state.lsAll().values.settings.autonomyOn === true, 'a window of hers switches them on, as her other settings (knowledgeOn, lispOn, autonomyOn)');
  res = await call(base, '/host/her/settings', { method: 'PATCH', token: tok, body: { lispOn: 'yes' } });
  ok(res.status === 400, 'and only with true or false');
  ok(['knowledge', 'lisp', 'gantt', 'sched'].every((n) => offered().includes(n)) && !offered().includes('vault_map'), 'switched on, each is offered; Vault Loci waits for its own switch');
  atelier.applySwitches();
  ok(/knowledge-graph-skill/.test(read(FAE, '/Pandora/skills/knowledge-graph/SKILL.md') || '') && /autonomy-skill/.test(read(FAE, '/Pandora/skills/autonomy/SKILL.md') || ''), 'switched on, their skills are put in place in her own folder, as her Atelier does');
  ok(fs.existsSync(at(FAE, '/Pandora/tools/lisp.js')) && fs.existsSync(at(FAE, '/Pandora/skills/lisp-dsl/SKILL.md')), 'and Jade Lisp\'s interpreter and its skill, in /Pandora (her paths, from her built page)');

  // ---------- the knowledge graph ----------
  out = await loop.callTool('knowledge', { action: 'add', facts: ['works_at(alice, acme)', 'reports_to(bob, alice)'], source: 'chat' });
  ok(/proposed \(id k/.test(out) && /until \{\{PERSON_NAME\}\} confirms/.test(out), 'her facts go in as proposed, waiting for her person');
  const facts = (read(FAE, '/Pandora/Knowledge/facts.jsonl') || '').trim().split('\n').map((l) => JSON.parse(l));
  ok(facts.length === 2 && facts.every((f) => f.status === 'proposed'), 'in /Pandora/Knowledge/facts.jsonl, as her Atelier keeps them');
  out = await loop.callTool('knowledge', { action: 'verify', claim: 'works_at(alice, acme)' });
  ok(/^✓ PROVEN/.test(out) && /unconfirmed/i.test(out), 'the reasoner proves a claim, and says it rests on unconfirmed facts');
  // her person confirms one (as Notes → Knowledge does), and a rule follows from it
  fs.writeFileSync(at(FAE, '/Pandora/Knowledge/facts.jsonl'), facts.map((f) => JSON.stringify({ ...f, status: 'confirmed', by: 'user' })).join('\n') + '\n');
  out = await loop.callTool('knowledge', { action: 'add_rule', rule: 'above(X, Y) :- reports_to(X, Y).' });
  ok(/Saved to \/Pandora\/Knowledge\/rules\.dl/.test(out), 'a rule goes into her rules file');
  out = await loop.callTool('knowledge', { action: 'verify', claim: 'above(bob, alice)' });
  ok(/^✓ PROVEN/.test(out) && !/unconfirmed/i.test(out), 'a claim that follows from a rule and confirmed facts is proven, with nothing unconfirmed');
  out = await loop.callTool('knowledge', { action: 'verify', claim: 'works_at(carol, acme)' });
  ok(/^\? UNKNOWN/.test(out), 'what the graph doesn\'t know stays unknown (never false)');
  await loop.callTool('knowledge', { action: 'add_rule', rule: '! no_self_report: reports_to(P, P).' });
  await loop.callTool('knowledge', { action: 'add', fact: 'reports_to(dave, dave)' });
  out = await loop.callTool('knowledge', { action: 'check' });
  ok(/no_self_report/.test(out), 'check finds a constraint her facts break');
  r.state.lsSet('kgVerify', true, 'test', 'host');
  ok(/VERIFY MODE IS ON/.test(loop.system()), 'verify mode (her Atelier\'s switch) puts its line in her system prompt on the host');
  setS({ knowledgeOn: false });
  ok(!/VERIFY MODE/.test(loop.system()) && !offered().includes('knowledge'), 'and only while the knowledge graph is on');
  setS({ knowledgeOn: true });

  // ---------- Jade Lisp ----------
  out = await loop.callTool('lisp', { code: '(+ 1 2)' });
  ok(out.trim() === '3', 'lisp evaluates, in her shell\'s node sandbox');
  out = await loop.callTool('lisp', { code: '(tool/read :path "/notes/hello.md")' });
  ok(/hello from a made-up note/.test(out), 'a Lisp program calls her tools (tool/read) through the same bridge as in her Atelier');
  out = await loop.callTool('lisp', { code: '(tool/read :path "/notes/hello.md")', pure: true });
  ok(!/hello from a made-up note/.test(out), 'pure: no tools');
  out = await loop.callTool('lisp', { file: '/Pandora/Lisp/examples/hello.jl' });
  ok(!/^\[exit/.test(out) && out.length > 0, 'her seeded example runs (file)');

  // ---------- Plans ----------
  out = await loop.callTool('gantt', { action: 'create', name: 'Made-up plan' });
  ok(/made-up-plan/.test(out) && fs.existsSync(at(FAE, '/Pandora/Projects/made-up-plan.json')), 'a plan is made, in /Pandora/Projects');
  const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  out = await loop.callTool('gantt', { action: 'add', project: 'made-up-plan', name: 'Draft the notes', start: iso, days: 2 });
  ok(!/^Not done/.test(out), 'a task is added to it');
  out = await loop.callTool('gantt', { action: 'show', project: 'made-up-plan' });
  ok(/Draft the notes/.test(out), 'and the chart shows it as text');

  // ---------- the Queue ----------
  out = await loop.callTool('sched', { action: 'add', goal: 'tidy the made-up notes', title: 'Tidy' });
  ok(/Queued q\d+ \[T3 ready\]/.test(out) && /Autonomous mode is off/.test(out), 'a goal goes into her Queue (tier 3), waiting while autonomous mode is off');
  ok(/"tasks"/.test(read(FAE, '/Pandora/Autonomy/queue.json') || ''), 'in /Pandora/Autonomy/queue.json, the file her Atelier reads too');
  out = await loop.callTool('sched', { action: 'status' });
  ok(/Autonomous mode: OFF/.test(out), 'status says autonomous mode is off');
  ok(atelier.autonomyBlocked() === 'off' && (await atelier.autonomyTick()) === null, 'off: no slice runs (it is the person\'s switch)');
  // her Atelier's Queue screen changes the queue file: the host reads it fresh
  const q = JSON.parse(read(FAE, '/Pandora/Autonomy/queue.json')); q.tasks[0].title = 'Tidy (renamed in her Atelier)';
  fs.writeFileSync(at(FAE, '/Pandora/Autonomy/queue.json'), JSON.stringify(q));
  out = await loop.callTool('sched', { action: 'list' });
  ok(/renamed in her Atelier/.test(out), 'a change her Atelier made to the queue is seen by the host');
  r.state.lsSet('autonomy', { on: true, quietFrom: 0, quietTo: 0, pauseOnUse: true, idleSec: 90 }, 'the person', 'host'); // no quiet hours: the test never depends on the hour
  atelier.touch();
  ok(/paused: you are using the app/.test(atelier.autonomyBlocked()), 'the person using one of her windows pauses autonomous mode, as in her Atelier');

  // ---------- a slice of autonomous work (her Atelier's code, a stand-in model shaped like an OpenAI-style one) ----------
  {
    const home = path.join(tmp, 'auto-home'); fs.mkdirSync(at(home, '/notes'), { recursive: true }); fs.writeFileSync(at(home, '/notes/a.md'), 'made-up');
    const st = createState({ store: backup.atelierStore(path.join(tmp, 'auto-state')), dir: path.join(tmp, 'auto-state') });
    st.lsSet('settings', { autonomyOn: true }, 't', 'host');
    st.lsSet('autonomy', { on: true, quietFrom: 0, quietTo: 0, pauseOnUse: false }, 't', 'host');
    const reqs = []; const toolRuns = []; let shellAsk = false;
    const chat = async (role, req) => {
      reqs.push({ role, req: JSON.parse(JSON.stringify(req)) });
      const tools = req.messages.filter((m) => m.role === 'tool');
      if (!tools.length && shellAsk) return { content: '', tool_calls: [{ id: 'call_8', type: 'function', function: { name: 'host_shell', arguments: '{"command":"ls"}' } }] };
      if (!tools.length) return { content: '', tool_calls: [{ id: 'call_7', type: 'function', function: { name: 'read', arguments: '{"path":"/notes/a.md"}' } }] };
      return { content: 'Read the note.\nSTATUS: done' };
    };
    const at2 = createAtelierTools({
      root: home, state: st, page: PAGE, settings: () => st.lsAll().values.settings,
      tools: () => [{ type: 'function', function: { name: 'read', description: 'read', parameters: { type: 'object', properties: {} } } }],
      callTool: async (name, a) => { toolRuns.push([name, a]); return 'made-up'; }, chat,
    });
    await at2.tools.find((t) => t.def.function.name === 'sched').run({ action: 'add', goal: 'read the note', title: 'Read' });
    const t = await at2.autonomyTick();
    ok(t && t.state === 'done' && toolRuns.length === 1 && toolRuns[0][0] === 'read', 'with the person\'s switch on and within their limits, a slice runs: her model asks for a tool, the tool runs, the goal is done');
    const second = reqs[1] && reqs[1].req.messages;
    const asked = second && second.find((m) => m.role === 'assistant' && m.tool_calls);
    const answered = second && second.find((m) => m.role === 'tool');
    ok(reqs[0].role === 'schedules' && asked && asked.tool_calls[0].id === 'call_7' && answered && answered.tool_call_id === 'call_7', 'her model for her schedules does the slice, and each tool result is matched to its call as her provider wants it');
    ok(/Read · .*done/.test(read(home, '/Pandora/Autonomy/log.md') || '') || /q1 T\d.*done/.test(read(home, '/Pandora/Autonomy/log.md') || ''), 'the slice is in her autonomy log');
    // a tool her loop has only on the host, reaching outside her vault: the slice stops and waits for the person
    shellAsk = true;
    await at2.tools.find((t) => t.def.function.name === 'sched').run({ action: 'add', goal: 'tidy with the real shell', title: 'Shell' });
    const t2 = await at2.autonomyTick();
    ok(t2 && t2.state === 'waiting' && t2.need && t2.need.tool === 'host_shell' && toolRuns.length === 1, 'in autonomous mode host_shell waits for the person\'s approval in her Queue, and doesn\'t run');
  }

  // ---------- Vault Loci ----------
  ok(!offered().includes('vault_map'), 'vault_map waits for Vault Loci\'s switch');
  setS({ vaultLociOn: true });
  atelier.applySwitches();
  const app = r.state.xdcApps().find((a) => a.name === 'Vault Loci');
  ok(app && app.origin === 'builtin' && app.files && app.files['index.html'] && app.files['index.html'].__u8 && /Pandora/.test(Buffer.from(app.files['index.html'].__u8, 'base64').toString('utf8')), 'switched on, her Vault Loci (Pandora\'s copy) goes on her apps\' table, where every window of hers finds it');
  ok(r.state.lsAll().values.vaultLociVer === 1 && /vault-map-skill/.test(read(FAE, '/Pandora/skills/vault-map/SKILL.md') || ''), 'with her Atelier\'s version mark, and its skill in her folder');
  const before = r.state.xdcApps().length; atelier.applySwitches({ force: true });
  ok(r.state.xdcApps().length === before, 'put in place once, not twice');
  const lociTool = atelier.tools.find((t) => t.def.function.name === 'vault_map');
  const quick = createAtelierTools({ root: FAE, state: r.state, page: PAGE, settings: () => r.state.lsAll().values.settings, pingMs: 400, ackMs: 3000 });
  const qmap = quick.tools.find((t) => t.def.function.name === 'vault_map');
  let err = ''; try { await qmap.run({ action: 'look' }); } catch (e) { err = e.message; }
  ok(/not open on any of the person's windows/.test(err), 'with no window showing the map, she is told so plainly (the host has no screen to open it on)');
  out = await qmap.run({ action: 'say', text: 'hello', show: false });
  const cmds = r.state.xdcUpdates(app.id).filter((u) => u.payload && u.payload.t === 'cmd');
  ok(/^Queued/.test(out) && cmds.some((u) => u.payload.cmd === 'say' && u.sender === 'jade@jade.vault'), 'show=false leaves the command on the table for when the person opens it');
  // a window with the map open: it answers each command with an ack update, as the app does
  let serial = Math.max(...r.state.xdcUpdates(app.id).map((u) => u.serial));
  const win = setInterval(() => {
    for (const u of r.state.xdcUpdates(app.id, serial)) {
      serial = Math.max(serial, u.serial);
      if (!u.payload || u.payload.t !== 'cmd') continue;
      const result = u.payload.cmd === 'look' ? { pos: [10, 20], facing: 'down', found: ['vault'], light: { on: false }, loci: [{ id: 'vault', name: 'Core Vault', sub: 'Sealed memory', near: true, found: true }] } : {};
      r.state.xdcPut(app.id, null, [{ payload: { t: 'ack', id: u.payload.id, ok: true, result }, sender: 'you@jade.vault', ts: Date.now() }], 'page-x');
    }
  }, 50);
  try {
    out = await qmap.run({ action: 'look' });
    ok(/You are at \(10, 20\) facing down/.test(out) && /Core Vault/.test(out), 'with the map open on a window, her look comes back as her Atelier words it');
  } finally { clearInterval(win); }
  ok(lociTool.def.function.description.includes('On the home host'), 'her tool says where the map is when she walks it from the host');

  // ---------- Python in her shell ----------
  out = await loop.callTool('bash', { command: 'python --version' });
  ok(/MicroPython 1\.27\.0/.test(out), 'her shell on the host has python (her Atelier\'s MicroPython)');
  out = await loop.callTool('bash', { command: 'python -c "print(1+2)"' });
  ok(/^3\b/.test(out.trim()) && cdn.hits === 2, 'python runs: MicroPython is fetched once, from where her Atelier fetches it');
  ok(fs.existsSync(path.join(FAE_STATE, 'cache', 'micropython-1.27.0.wasm')) && fs.existsSync(path.join(FAE_STATE, 'cache', 'micropython-1.27.0.mjs')), 'and kept in the host\'s cache, beside her records (not in her vault)');
  cdn.up = false;
  out = await loop.callTool('bash', { command: 'python -c "open(\'/made-by-python.md\', \'w\').write(\'from python\')"' });
  ok(read(FAE, '/made-by-python.md') === 'from python', 'what her script writes lands in her vault');
  out = await loop.callTool('bash', { command: 'python -c "print(open(\'/notes/hello.md\').read())"' });
  ok(/hello from a made-up note/.test(out) && cdn.hits === 2, 'and she reads her files, offline, from the kept runtime');
  ok(!cdn.other.length, 'her shell reached nothing else on the network');
  out = await loop.callTool('bash', { command: 'node -e "console.log(typeof fetch)"' });
  ok(/undefined/.test(out), 'her node scripts still have no fetch on the host (only her Python\'s worker reads its data: runtime)');

  // ---------- Jade's place, ready for her ----------
  // a made-up stand-in for her Jade Vault page: Pandora's page with Jade's paths and a mark of its own
  const JPAGE = path.join(tmp, 'jade-vault-standin.html');
  fs.writeFileSync(JPAGE, '<!-- made-up Jade Vault stand-in -->\n' + fs.readFileSync(PAGE, 'utf8').replace(/\/Pandora\//g, '/Jade/'));
  const JADE = path.join(tmp, 'jade-home'); fs.mkdirSync(at(JADE, '/Jade'), { recursive: true }); fs.writeFileSync(at(JADE, '/Jade/SOUL.md'), '# SOUL\n\nmade-up Jade stand-in\n');
  let jerr = ''; try { host.addResident({ id: 'jade', name: 'Jade (test)', root: JADE, local: true, page: path.join(tmp, 'no-such-page.html') }, 'the host window'); } catch (e) { jerr = e.message; }
  ok(/no page at/.test(jerr) && !host.resident('jade'), 'her own page must be there before she is added');
  const jade = host.addResident({ id: 'jade', name: 'Jade (test)', root: JADE, local: true, page: JPAGE }, 'the host window');
  const reg = JSON.parse(fs.readFileSync(path.join(FAE_STATE, 'residents.json'), 'utf8'));
  ok(reg.find((e) => e.id === 'jade').page === JPAGE, 'her page is kept with her in residents.json');
  const jadeBase = await listen(host.serverFor('jade')); // her pages are at her own address
  res = await call(jadeBase, '/');
  ok(res.status === 200 && res.text.includes('made-up Jade Vault stand-in'), 'her own page is served for her, not Pandora\'s Atelier');
  res = await call(base, '/');
  ok(res.status === 200 && !res.text.includes('made-up Jade Vault stand-in'), 'and Pandora\'s stays Pandora\'s');
  jade.state.lsSet('settings', { knowledgeOn: true }, 'test', 'host');
  out = await jade.loop().callTool('knowledge', { action: 'add', fact: 'likes(jade, tea)' });
  ok(/proposed/.test(out) && fs.existsSync(at(JADE, '/Jade/Knowledge/facts.jsonl')) && !fs.existsSync(at(JADE, '/Pandora')), 'her tools come from her own page: her knowledge graph is in /Jade, nothing of Pandora\'s is made in her home');
  ok(!fs.readFileSync(at(FAE, '/Pandora/Knowledge/facts.jsonl'), 'utf8').includes('likes(jade, tea)'), 'and nothing of hers reaches Pandora\'s');
  ok(!jade.state.lsAll().values.settings.lispOn && !jade.loop().allToolDefs().some((d) => d.function.name === 'lisp'), 'her switches are her own (Pandora\'s don\'t carry over)');
  ok(['model-secrets.json', 'atelier-secrets.json'].every((f) => !fs.existsSync(path.join(jade.stateDir, f))) && !Object.values(jade.models.state().providers).some((p) => p.keySet), 'she arrives with no keys: each of hers she brings herself');
  // her bridges' inbox in her own folder and her own name
  const appended = [];
  const bt = createBridgeTools({ call: async () => ({}), has: (b) => b === 'vector', settings: () => ({}), dir: path.join(tmp, 'bt'), name: 'Jade (test)', herDir: () => 'Jade', vault: { read: () => Buffer.from(''), write() {}, append: (vp, text, head) => appended.push({ vp, text, head }) } });
  out = await bt.tools.find((t) => t.def.function.name === 'notify_owner').run({ message: 'a made-up note' }, {});
  ok(appended[0] && appended[0].vp === '/Jade/Vector Inbox.md' && /asked Jade to pass on/.test(appended[0].head) && /· Jade:/.test(appended[0].text), 'what she passes on goes to her own inbox note, in her own name');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  await host.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* a sandbox may still be closing */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
