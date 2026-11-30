// A chat itself, from her windows (host/home_host.cjs, host/API.md "Her chats"): edit one of the person's messages and
// go on from there, retry her last answer, branch a chat into a new one, rename it, delete it. As her Atelier does
// (resendFrom, renameSession, deleteSession), branching added. A synthetic home, a stand-in model, a test device.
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-chatedit-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
fs.writeFileSync(path.join(HOME, 'Inbox.md'), 'ferns\n');

let slow = 0, n = 0;
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', async () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const j = JSON.parse(b || '{}'); const last = j.messages.at(-1) || {};
    const say = (content, tc) => res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] }));
    if (slow) await sleep(slow);
    if (last.role === 'tool') return say(`I read it: ${String(last.content).trim()}`);
    if (/inbox/i.test(String(last.content))) return say('', [{ id: 'r1', type: 'function', function: { name: 'read', arguments: JSON.stringify({ path: '/Inbox.md' }) } }]);
    n++; say(`You said: ${last.content} (${n})`);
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
const chatOf = (id) => fae.state.dbGet('session:' + id).value;
const msgs = (id) => (chatOf(id) || { messages: [] }).messages;

try {
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;
  const until = async (t) => { let d; for (let i = 0; i < 60; i++) { d = await call(`/host/chat/turn/${t.turn}?wait=3000`, { token: tok }); if (d.state !== 'running') break; } return d; };
  const say = async (text, chat) => until(await call('/host/chat', { method: 'POST', token: tok, body: { text, chat } }));

  let d = await say('first words');
  const chat = d.chat;
  d = await say('second words', chat);
  d = await say('third words', chat);
  ok(msgs(chat).filter((m) => m.role === 'user').length === 3, 'a chat of three messages and her three answers');
  ok((await call(`/host/chat/${chat}/edit`, { method: 'POST', body: { at: 2, text: 'x' } })).status === 401, 'only her devices can change a chat');

  // ---------- edit ----------
  fae.state.lsSet('journaled', { [chat]: 6 }, 'test', 'test');
  const at = msgs(chat).findIndex((m) => m.role === 'user' && m.content === 'second words');
  let t = await call(`/host/chat/${chat}/edit`, { method: 'POST', token: tok, body: { at, text: 'second words, changed' } });
  ok(t.status === 202 && t.chat === chat && t.state === 'running', 'an edit starts her turn in the same chat');
  d = await until(t);
  const m1 = msgs(chat);
  ok(d.state === 'done' && /You said: second words, changed/.test(d.reply), 'she answers the changed words');
  ok(m1.length === 4 && m1[0].content === 'first words' && m1[2].content === 'second words, changed' && !m1.some((m) => /third words/.test(m.content)), 'the chat goes back to that message: what came after it is gone from this chat, what came before stays');
  ok((fae.state.lsAll().values.journaled || {})[chat] === at, 'her journal\'s mark goes back too, so that part is written up again');
  ok((await call(`/host/chat/${chat}/edit`, { method: 'POST', token: tok, body: { at: 1, text: 'x' } })).status === 400, 'only the person\'s own messages can be edited');
  ok((await call(`/host/chat/${chat}/edit`, { method: 'POST', token: tok, body: { at: 99, text: 'x' } })).status === 400 && (await call('/host/chat/nochat/edit', { method: 'POST', token: tok, body: { at: 0, text: 'x' } })).status === 404, 'nor a message that isn\'t there, nor a chat');
  t = await call(`/host/chat/${chat}/edit`, { method: 'POST', token: tok, body: { at: 0, text: 'very first words' } });
  await until(t);
  ok(chatOf(chat).title === 'very first words' && msgs(chat).length === 2, 'editing the first message names the chat after it (unless it was named)');

  // ---------- retry ----------
  const before = msgs(chat).at(-1).content;
  t = await call(`/host/chat/${chat}/retry`, { method: 'POST', token: tok });
  d = await until(t);
  const m2 = msgs(chat);
  ok(t.status === 202 && d.state === 'done' && m2.length === 2 && m2[0].content === 'very first words' && m2[1].content !== before && /You said: very first words/.test(m2[1].content), 'retry: her last answer, said anew to the same words');

  // ---------- one turn at a time ----------
  slow = 1500;
  const busy = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'slowly', chat } });
  await sleep(200);
  const e1 = await call(`/host/chat/${chat}/edit`, { method: 'POST', token: tok, body: { at: 0, text: 'meanwhile' } });
  const e2 = await call(`/host/chat/${chat}`, { method: 'DELETE', token: tok });
  ok(e1.status === 409 && e2.status === 409 && chatOf(chat), 'while she\'s answering in a chat, it can\'t be edited or deleted');
  await until(busy); slow = 0;

  // ---------- branch ----------
  const c2 = (await say('read my inbox please')).chat;
  const full = msgs(c2);
  ok(full.some((m) => m.role === 'tool' && m.tool_name === 'read'), 'a chat with one of her steps in it (a tool and its result)');
  const callAt = full.findIndex((m) => m.role === 'assistant' && (m.tool_calls || []).length);
  let br = await call(`/host/chat/${c2}/branch`, { method: 'POST', token: tok, body: { upto: callAt + 1 } });
  const b1 = msgs(br.chat);
  ok(br.status === 200 && br.chat !== c2 && b1.length === callAt + 2 && b1.at(-1).role === 'tool', 'a branch keeps a step\'s call with its result');
  ok(chatOf(br.chat).title === 'read my inbox please · branch' && chatOf(br.chat).branchOf.chat === c2 && msgs(c2).length === full.length, 'it\'s a new chat, named for the one it came from, which is as it was');
  const list = fae.state.dbGet('sessions').value || [];
  ok(list[0].id === br.chat, 'and it\'s at the top of her chats, for every device');
  d = await say('and then?', br.chat);
  ok(d.state === 'done' && msgs(br.chat).at(-1).content.startsWith('You said: and then?') && msgs(c2).length === full.length, 'the branch goes on by itself');
  br = await call(`/host/chat/${c2}/branch`, { method: 'POST', token: tok, body: { upto: 1 } });
  ok(msgs(br.chat).length === 1 && msgs(br.chat)[0].role === 'user', 'a branch from the first message');
  ok((await call(`/host/chat/${c2}/branch`, { method: 'POST', token: tok, body: { upto: 0 } })).status === 400, 'a branch from nowhere says so');

  // ---------- rename, delete ----------
  let r = await call(`/host/chat/${c2}`, { method: 'PUT', token: tok, body: { title: 'Inbox, read' } });
  ok(r.status === 200 && chatOf(c2).title === 'Inbox, read' && (fae.state.dbGet('sessions').value || []).find((x) => x.id === c2).title === 'Inbox, read', 'rename: the chat and her chat list');
  t = await call(`/host/chat/${c2}/edit`, { method: 'POST', token: tok, body: { at: 0, text: 'read my inbox again' } });
  await until(t);
  ok(chatOf(c2).title === 'Inbox, read', 'a chat that was named keeps its name when its first message changes');
  ok((await call(`/host/chat/${c2}`, { method: 'PUT', token: tok, body: { title: '  ' } })).status === 400, 'an empty name says so');
  r = await call(`/host/chat/${c2}`, { method: 'DELETE', token: tok });
  ok(r.status === 200 && !chatOf(c2) && !(fae.state.dbGet('sessions').value || []).some((x) => x.id === c2), 'delete: gone from every device');
  ok((await call(`/host/chat/${c2}`, { method: 'DELETE', token: tok })).status === 404, 'and a chat that isn\'t there says so');
  ok((await call('/host/chat/turn', { method: 'DELETE', token: tok })).status !== 200, 'a turn\'s address is never taken for a chat');
  const events = fs.readFileSync(path.join(tmp, 'state', 'events.jsonl'), 'utf8');
  ok(/chat\.edited/.test(events) && /chat\.branched/.test(events) && /chat\.deleted/.test(events), 'the host\'s log says what was done to which chat (never the words)');
  ok(!/second words, changed/.test(events), 'never the words');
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
