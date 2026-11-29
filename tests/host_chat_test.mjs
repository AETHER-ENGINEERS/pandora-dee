// Her chats from any client (the client API, host/API.md): a client sends a message, her loop on the host answers with
// her tools, each step is written into the chat in her Atelier's own shape as it happens (so every device, the browser
// Atelier too, sees it live), an old device follows the turn by asking, and any client can stop it. Stand-in model;
// synthetic homes only.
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-chat-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
fs.writeFileSync(path.join(HOME, 'Inbox.md'), '- water the ferns\n');

// ---------- a stand-in model: reads her inbox when asked, says what it was told, takes its time, or fails ----------
const seen = []; let mode = 'ok';
const model = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => { body += d; }); req.on('end', async () => {
    if (req.url.endsWith('/models')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] })); }
    const j = JSON.parse(body || '{}'); seen.push(j); const msgs = j.messages || []; const last = msgs.at(-1) || {};
    if (mode === 'broken') { res.writeHead(429, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'made-up provider text: quota for org-77' } })); }
    if (mode === 'slow' || mode === 'slowfinal') await sleep(1500);
    const say = (content, tc) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] })); };
    if (mode === 'slow') return say('', [{ id: 'c2', type: 'function', function: { name: 'think', arguments: JSON.stringify({ thought: 'hmm' }) } }]);
    if (last.role === 'tool') return say(`Your inbox says: ${String(last.content).trim()}`);
    if (/inbox/i.test(String(last.content))) return say('Let me look.', [{ id: 'c1', type: 'function', function: { name: 'read', arguments: JSON.stringify({ path: '/Inbox.md' }) } }]);

    return say(`You said: ${String(last.content)}`);
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { standin: { kind: 'openai', label: 'Stand-in', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 'standin', model: 'stand-in' } } }, 'test');
const release = fae.nap.connect({ device: 'test', page: 'test' });
const call = async (p, o = {}) => { const r = await fetch(BASE + p, { ...o, headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const until = async (tid, token) => { let n = 0; for (let i = 0; i < 60; i++) { const r = await call(`/host/chat/turn/${tid}?wait=5000&steps=${n}`, { token }); if (r.json.state !== 'running') return r.json; n = r.json.steps; } return null; };
const changes = []; fae.state.onChange((e) => changes.push(e));
try {
  const T = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'Windows (test)' } })).json.token;
  ok((await call('/host/chat', { method: 'POST', body: { text: 'hi' } })).status === 401, 'nothing is said to her without a paired device');

  // ---------- her loop must be on the host ----------
  fae.startRuntime({ brain: 'client', schedulesMs: 3600000 });
  let r = await call('/host/chat', { method: 'POST', token: T, body: { text: 'hi' } });
  ok(r.status === 409 && /runs in her Atelier/.test(r.json.error), 'with her loop in her Atelier, a client is told plainly where she is');
  fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });

  // ---------- a message, her tools, her reply, in her Atelier's own shape ----------
  changes.length = 0;
  r = await call('/host/chat', { method: 'POST', token: T, body: { text: 'What is in my inbox?' } });
  ok(r.status === 202 && r.json.chat && r.json.turn && r.json.state === 'running', 'a client sends a message, and is given its chat and the turn to follow');
  const chat = r.json.chat;
  const done = await until(r.json.turn, T);
  ok(done && done.state === 'done' && done.reply === 'Your inbox says: - water the ferns' && done.steps === 3, 'her loop on the host answers, with her tools, and the turn says how many steps it took');
  const sess = fae.state.dbGet('session:' + chat).value;
  const shape = sess.messages.map((m) => m.role + (m.tool_calls ? '+calls' : '') + (m.tool_name ? ':' + m.tool_name : '')).join(' ');
  ok(shape === 'user assistant+calls tool:read assistant' && sess.messages[0].via === 'Windows (test)' && sess.messages[1].tool_calls[0].function.arguments.path === '/Inbox.md' && sess.messages[2]._for === sess.messages[1].tool_calls[0]._id, 'every step is in the chat in her Atelier\'s own shape: her words, her tool call, its result, her reply');
  ok((fae.state.dbGet('sessions').value || []).some((x) => x.id === chat && x.title === 'What is in my inbox?'), 'a new chat is in her list, every device\'s, named by its first words');
  ok(changes.filter((e) => e.kind === 'db' && e.key === 'session:' + chat).length >= 4, 'each step goes out on the live stream as it happens, so every device watches it arrive');

  // ---------- the same chat again: what was said before is hers ----------
  seen.length = 0;
  r = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'Thank you' } });
  await until(r.json.turn, T);
  const sent = seen.at(-1).messages.map((m) => m.role + ':' + String(m.content).slice(0, 80));
  ok(r.json.chat === chat && sent.includes('user:What is in my inbox?') && sent.includes('assistant:Your inbox says: - water the ferns') && sent.at(-1) === 'user:Thank you', 'in the same chat she has what was said before');
  ok((await call('/host/chat', { method: 'POST', token: T, body: { chat: 'abcdef1234', text: 'hello' } })).status === 404, 'a chat that isn\'t hers is said so');

  // ---------- an old device asks; a turn can be stopped; one turn at a time in a chat ----------
  mode = 'slow';
  r = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'Take your time' } });
  const tid = r.json.turn;
  const busy = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'And another thing' } });
  ok(busy.status === 409 && /still answering/.test(busy.json.error), 'one turn at a time in a chat: the next waits until she\'s done, or the turn is stopped');
  const step1 = await call(`/host/chat/turn/${tid}?wait=10000&steps=0`, { token: T });
  ok(step1.json.state === 'running' && step1.json.steps >= 1, 'an old device asks for the turn and is answered when something changes (a long poll)');
  r = await call(`/host/chat/turn/${tid}/stop`, { method: 'POST', token: T });
  const stopped = await until(tid, T);
  const lastMsg = fae.state.dbGet('session:' + chat).value.messages.at(-1);
  ok(stopped.state === 'stopped' && lastMsg._error === 'Stopped.', 'any client can stop a turn: she stops between steps, and the chat says so');
  mode = 'slowfinal';
  r = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'One more' } });
  await sleep(300); await call(`/host/chat/turn/${r.json.turn}/stop`, { method: 'POST', token: T });
  const late = await until(r.json.turn, T);
  ok(late.state === 'done' && late.reply === 'You said: One more' && fae.state.dbGet('session:' + chat).value.messages.at(-1).content === 'You said: One more', 'a stop that comes as she finishes keeps the answer she gave');
  mode = 'ok';

  // ---------- resting, and a provider's words never going out ----------
  fae.settings.set({ switches: { loop: false } }, 'test');
  r = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'Are you there?' } });
  let f = await until(r.json.turn, T);
  ok(f.state === 'failed' && /resting/.test(f.error), 'with her loop switched off, the client hears plainly that she\'s resting');
  fae.settings.set({ switches: { loop: true } }, 'test');
  mode = 'broken';
  r = await call('/host/chat', { method: 'POST', token: T, body: { chat, text: 'Hello?' } });
  f = await until(r.json.turn, T);
  const all = JSON.stringify(f) + JSON.stringify(fae.state.dbGet('session:' + chat).value);
  ok(f.state === 'failed' && /can.t answer right now/.test(f.error) && !all.includes('quota') && !all.includes('org-77'), 'when her model fails, the client and the chat hear only that she can\'t answer now: never what the provider said');
  mode = 'ok';

  // ---------- a device forgets itself ----------
  const bye = await call('/host/pair', { method: 'DELETE', token: T });
  ok(bye.status === 200 && (await call('/host/state/db/sessions', { token: T })).status === 401 && !fae.tend.view().devices.some((d) => d.name === 'Windows (test)'), 'a device can unpair itself: its key stops working, and it is gone from her devices');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  model.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
