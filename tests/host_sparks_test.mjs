// Her sparks on the host (app/modules/curiosity.js, run by host/engines.cjs): curiosity wake-ups on one subject are
// clustered into one thread and a third in a row halts it, on the host as in her Atelier; the halt still fires when the
// cluster entry can't be written; and her person can say "same" / "new" thread and "go on" (GET/POST /host/sparks).
// A stand-in model that reports a subject each wake-up; a synthetic home and a test device; nothing real.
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-sparks-'));
const HOME = path.join(tmp, 'home');
const at = (vp) => path.join(HOME, ...vp.split('/').filter(Boolean));
const read = (vp) => { try { return fs.readFileSync(at(vp), 'utf8'); } catch { return null; } };
fs.mkdirSync(at('/Pandora'), { recursive: true });
fs.writeFileSync(at('/Pandora/SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');

// a stand-in model: at a curiosity wake-up it reports the subject it's given, then says a line
let SUBJ = '', prompts = [];
const model = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const b = JSON.parse(body || '{}'), msgs = b.messages || [], last = msgs.at(-1) || {};
    const text = msgs.map((m) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n');
    if (last.role !== 'tool' && SUBJ && /Curiosity wake-up/.test(text)) {
      prompts.push(text);
      return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c' + prompts.length, type: 'function', function: { name: 'curiosity', arguments: JSON.stringify({ action: 'report', summary: 'Looked at it again.', subject: SUBJ }) } }] } }] }));
    }
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Done for now.' } }] }));
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { standin: { kind: 'openai', label: 'Stand-in', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 'standin', model: 'stand-in' }, sparks: { provider: 'standin', model: 'stand-in' } } }, 'test');
const release = fae.nap.connect({ device: 'test', page: 'test' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000, ritualsMs: 3600000, curiosityMs: 3600000, backupMs: 3600000, autonomyMs: 3600000 });
const wake = async (subject) => { SUBJ = subject; return fae.herCuriosity({ manual: true }); };
const logOf = () => (fae.state.lsAll().values.curiosity || { log: [] }).log;

try {
  fae.state.lsSet('settings', { curiosityOn: true, cuMin: 1, cuMax: 2, cuFrom: '00:00', cuTo: '23:59', cuCap: 20, cuActsOff: ['rest'] }, 'test', 'test');
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;

  ok(fae.loop().allToolDefs().some((t) => t.function.name === 'curiosity' && t.function.parameters.properties.subject), 'her curiosity tool on the host asks for a subject, as in her Atelier');

  // ---------- one thread: clustered, and the halt fires even when the cluster can't be written ----------
  await wake('Lunar Forge pre-brief');
  ok(logOf().at(-1).subject === 'Lunar Forge pre-brief', 'a wake-up keeps its subject');
  let r = await call('/host/sparks', { token: tok });
  ok(r.status === 200 && r.thread && r.thread.inARow === 1 && r.resting.length === 0, 'the person sees the thread she is on: ' + JSON.stringify(r.thread));
  // the cluster entry's place is taken by a folder: writing it fails from here on
  const day = new Date(logOf().at(-1).at).toISOString().slice(0, 10);
  fs.mkdirSync(at(`/Pandora/Sparks/clusters/${day} lunar forge pre brief.md`), { recursive: true });
  await wake('Lunar Forge decision pre-brief');
  ok(/Your last wake-up .* was about "Lunar Forge pre-brief"/.test(prompts.at(-1)), 'at the next wake-up she is told about the thread, so she adds to it rather than writing another note');
  r = await call('/host/sparks', { token: tok });
  ok(r.thread && r.thread.inARow === 2, 'two in a row on one subject, worded differently, are one thread');
  await wake('Lunar Forge pre-brief readiness');
  ok(/would be the third in a row and halt the thread/.test(prompts.at(-1)), 'before the third she is warned it would halt the thread');
  const halts = fs.existsSync(at('/Pandora/Sparks/loop-halts')) ? fs.readdirSync(at('/Pandora/Sparks/loop-halts')) : [];
  ok(halts.length === 1 && /3 curiosity wake-ups in a row/.test(read('/Pandora/Sparks/loop-halts/' + halts[0]) || ''), 'the third in a row halts the chain, though the cluster entry could not be written');
  ok(/I've woken to "Lunar Forge pre-brief" 3 times in a row/.test(read('/Pandora/Curiosity/Questions.md') || ''), 'and she leaves one question for her person');
  r = await call('/host/sparks', { token: tok });
  ok(r.resting.length === 1 && r.resting[0].subject === 'Lunar Forge pre-brief', 'the subject rests, and the person sees it');

  // ---------- with the cluster writable: one entry, each wake-up a sub-item ----------
  fs.rmSync(at('/Pandora/Sparks/clusters'), { recursive: true, force: true });
  await wake('Lunar Forge pre-brief');
  const cl = fs.existsSync(at('/Pandora/Sparks/clusters')) ? fs.readdirSync(at('/Pandora/Sparks/clusters')) : [];
  const entry = cl.length === 1 ? read('/Pandora/Sparks/clusters/' + cl[0]) : '';
  ok(cl.length === 1 && (entry.match(/^- .*Looked at it again/gm) || []).length === 4 && /#spark-cluster/.test(entry), 'one cluster entry for the thread, each wake-up a sub-item: ' + cl.join(', '));

  // ---------- the person's say ----------
  r = await call('/host/sparks', { method: 'POST', token: tok, body: { action: 'go_on', subject: 'Lunar Forge pre-brief' } });
  ok(r.status === 200 && /Going on with "Lunar Forge pre-brief"/.test(r.said) && r.resting.length === 0, 'the person says go on, and the subject no longer rests');
  await wake('Moonlit soup recipe');
  r = await call('/host/sparks', { token: tok });
  ok(r.thread && r.thread.inARow === 1 && r.thread.subject === 'Moonlit soup recipe', 'a different subject starts a new thread');
  r = await call('/host/sparks', { method: 'POST', token: tok, body: { action: 'same' } });
  ok(r.status === 200 && /Learned/.test(r.said) && r.thread.inARow > 1, 'the person says it was the same thread, and the engine joins them: ' + r.said);
  const learned = fae.state.lsAll().values.spThreads;
  ok(learned && learned.same.some((p) => p.includes('moonlit soup recipe')), 'and remembers it for next time');
  r = await call('/host/sparks', { method: 'POST', token: tok, body: { action: 'new' } });
  ok(r.thread.inARow === 1 && !fae.state.lsAll().values.spThreads.same.some((p) => p.includes('moonlit soup recipe')) && fae.state.lsAll().values.spThreads.apart.some((p) => p.includes('moonlit soup recipe')), 'changing its mind to "new" thread splits them again');
  r = await call('/host/sparks', { method: 'POST', token: tok, body: { action: 'delete everything' } });
  ok(r.status === 400, 'anything else is refused');
  ok((await call('/host/sparks')).status === 401, 'only her devices see or change it');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  try { release(); } catch { /* gone */ }
  await host.close(); model.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
