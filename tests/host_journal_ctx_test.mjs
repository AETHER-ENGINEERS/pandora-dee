// Her journal, her Storybook and her context guard on the host (host/journal.cjs, host/ctxguard.cjs): her Atelier's
// own (app/modules/memory.js journalSession, storybook.js, ctxguard.js), for the chats her loop on the host has.
// A synthetic home, a stand-in model, made-up keys; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const { createCtxGuard } = require(path.join(ROOT, 'host', 'ctxguard.cjs'));
const { createLoop } = require(path.join(ROOT, 'host', 'loop.cjs'));
const { JOURNAL_SYS } = require(path.join(ROOT, 'host', 'journal.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-journal-'));
const HOME = path.join(tmp, 'home'), STATE = path.join(tmp, 'state');
const w = (vp, t) => { const f = path.join(HOME, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const rd = (vp) => { try { return fs.readFileSync(path.join(HOME, ...vp.split('/').filter(Boolean)), 'utf8'); } catch { return null; } };
w('/Pandora/SOUL.md', '# SOUL\n\nI am a made-up stand-in.\n');
w('/Pandora/Memory.md', '# Memory\n\n## Notes to self\n- Water the ferns on Sundays (2026-11-01)\n');

const seen = []; let storyReply = null;
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const j = JSON.parse(b || '{}'); seen.push(j); const sys = String((j.messages[0] || {}).content || '');
    let content = 'Hello.';
    if (/quest log/.test(sys)) content = 'SUMMARY:\n- They asked about the lilacs and we made [[Lilacs]].\n- The trellis is still open.\n\nREMEMBER:\n- Grows lilacs by the south wall\n- none';
    else if (/Storybook/.test(sys)) content = storyReply || 'IN THE ROOM:\nWe talked about lilacs by the south wall and made a note for them.\n\nINSIDE:\nI liked how sure they were about the colour.\n\nREMEMBER:\n- Prefers white lilacs';
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));
const host = createHomeHost({ root: HOME, state: STATE, id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { standin: { kind: 'openai', label: 'Stand-in', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 'standin', model: 'stand-in' }, compaction: { provider: 'standin', model: 'stand-in-journal' } } }, 'test');
const release = fae.nap.connect({ device: 'test', page: 'test' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
fs.writeFileSync(path.join(STATE, 'atelier-secrets.json'), JSON.stringify({ secrets: { GARDEN_TOKEN: 'made-up-garden-secret' } }));
const setS = (o) => fae.state.lsSet('settings', { ...(fae.state.lsAll().values.settings || {}), ...o }, 'test', 'test');
const chat = (id, title, n = 1) => {
  const messages = [];
  for (let i = 0; i < n; i++) messages.push({ role: 'user', content: `Tell me about the lilacs (${i}). The garden token is made-up-garden-secret.`, t: Date.now() }, { role: 'assistant', content: 'They want sun.', t: Date.now() });
  const s = { id, title, messages, tasks: [], taskSeq: 0, updated: Date.now() };
  fae.state.dbSet('session:' + id, s, undefined, 'test', 'test'); return s;
};
const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

try {
  // ---------- off unless her settings say so ----------
  const J = fae.journal();
  let s = chat('c1', 'Lilacs');
  seen.length = 0;
  let r = await J.session(s);
  ok(!r.journal && !r.story && seen.length === 0 && rd(`/Pandora/Journal/Journal ${day}.md`) === null, 'with her journal and Storybook off (as they start), nothing is written and no model is asked');

  // ---------- her journal ----------
  setS({ journalOn: true });
  r = await J.session(s);
  const jr = seen.find((x) => /quest log/.test(String(x.messages[0].content)));
  const jText = rd(`/Pandora/Journal/Journal ${day}.md`) || '';
  ok(jr && jr.model === 'stand-in-journal' && String(jr.messages[0].content).startsWith(JOURNAL_SYS.split('{{')[0]), 'her journal is written by her Compaction and journal job\'s model, with her Atelier\'s own instructions');
  ok(jText.startsWith(`# Journal ${day}\n\n#journal · [[Journal]]\n`) && /\n## \d\d:\d\d · Lilacs\n- They asked about the lilacs and we made \[\[Lilacs\]\]\.\n- The trellis is still open\./.test(jText), 'today\'s quest log, in her Atelier\'s shape: a heading with the time and the chat, and the bullets');
  const mem = rd('/Pandora/Memory.md');
  ok(/## Learned from chats\n- Grows lilacs by the south wall \(\d{4}-\d\d-\d\d\)/.test(mem) && !/- none/.test(mem), 'what it taught her is remembered, under "Learned from chats" ("none" is left out)');
  ok(!JSON.stringify(jr).includes('made-up-garden-secret') && JSON.stringify(jr).includes('{{GARDEN_TOKEN}}'), 'her keys\' values become {{NAME}} before the model sees the chat');
  ok((fae.state.lsAll().values.journaled || {}).c1 === 2, 'the chat is marked written, with the same mark her Atelier keeps');
  seen.length = 0;
  r = await J.journal(s);
  ok(r === null && seen.length === 0, 'and isn\'t written again until there\'s more to it');
  s.messages.push({ role: 'user', content: 'And the trellis?' }, { role: 'assistant', content: 'Cedar.' }); fae.state.dbSet('session:c1', s, undefined, 'test', 'test');
  r = await J.journal(s);
  const jr2 = seen.find((x) => /quest log/.test(String(x.messages[0].content))) || { messages: [{}, {}] };
  ok(r && /trellis\?/.test(jr2.messages[1].content) && !/lilacs \(0\)/.test(jr2.messages[1].content), 'more of the chat later: only what\'s new is read');

  // ---------- her Storybook ----------
  setS({ storyOn: true });
  s = chat('c2', 'Lilac Walk'); seen.length = 0;
  r = await J.session(s);
  const book = (fae.state.lsAll().values.storyBooks || {}).c2;
  const bText = rd(book || '/nowhere') || '';
  ok(book === '/Pandora/Storybook/Lilac Walk.md' && bText.startsWith('# Lilac Walk\n\n#storybook · [[Storybook]] · Atelier (private)\n'), 'a chat\'s book, made the first time, tagged with its room, as her Atelier makes it');
  ok(/\n## \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n\n### In the room\nWe talked about lilacs[^\n]*\n\n### Inside\nI liked how sure/.test(bText), 'its next scene: stamped in UTC to the second, "In the room" and "Inside"');
  ok(/^# Storybook\n\nMy memory as a story/.test(rd('/Pandora/Storybook.md') || ''), 'and the Storybook\'s own note, the first time');
  ok(/- Prefers white lilacs/.test(rd('/Pandora/Memory.md')) && r.journal && r.story, 'what the scene taught her is remembered too, and the journal is written as well');
  const sr = seen.find((x) => /Storybook/.test(String(x.messages[0].content)));
  ok(sr && /set in the Atelier, my own workshop/.test(sr.messages[0].content) && /The book so far:\n\n# Lilac Walk/.test(sr.messages[1].content) && !JSON.stringify(sr).includes('made-up-garden-secret'), 'her model reads the chat (keys hidden) and the book so far');
  s.messages.push({ role: 'user', content: 'Thanks.' }, { role: 'assistant', content: 'Any time.' }); storyReply = 'NOTHING NEW';
  const before = rd(book);
  r = await J.story(s);
  ok(rd(book) === before && (fae.state.lsAll().values.storied || {}).c2 === 4, 'NOTHING NEW: the book stays as it was, and the chat is marked');
  storyReply = null;
  const s3 = chat('c3', 'Lilac Walk'); await J.story(s3);
  ok((fae.state.lsAll().values.storyBooks || {}).c3 === '/Pandora/Storybook/Lilac Walk (2).md', 'another chat with the same name gets a book of its own');
  const vs = { ...chat('c4', '💬 Mira'), vec: { npub: 'npub1madeup', is_group: false } }; await J.story(vs);
  ok(/· Vector DM \(private\)/.test(rd((fae.state.lsAll().values.storyBooks || {}).c4) || ''), 'a chat from her bridges is tagged with its room');

  // ---------- when a chat goes quiet ----------
  chat('c5', 'Quiet one');
  J.quiet('c5', 50); await sleep(400);
  ok((fae.state.lsAll().values.journaled || {}).c5 === 2, 'a chat that goes quiet is written up by itself');
  const logs = fs.readFileSync(path.join(STATE, 'events.jsonl'), 'utf8');
  ok(/her\.journal/.test(logs) && !logs.includes('made-up-garden-secret') && !rd(`/Pandora/Journal/Journal ${day}.md`).includes('made-up-garden-secret'), 'the log says it was written, and no key is in the log or the journal');

  // ---------- her context guard ----------
  const mem2 = {}; const st = { lsAll: () => ({ values: mem2 }), lsSet: (k, v) => { mem2[k] = v; } };
  const g = createCtxGuard({ state: st, base: () => 16384, pct: () => 85, key: () => 'standin:stand-in' });
  const toolDefs = [{ type: 'function', function: { name: 'read', description: 'x'.repeat(3300), parameters: {} } }];
  ok(g.estimate([{ role: 'user', content: 'hi' }], toolDefs) - g.estimate([{ role: 'user', content: 'hi' }], []) >= 1000, 'the whole request is counted: her tools too');
  ok(g.estimate([{ role: 'user', content: '', images: ['a', 'b'] }], []) >= 1600, 'about 800 tokens a picture');
  ok(g.target(16384) === Math.floor(16384 * 0.85) - 2458, 'room is kept for the reply (15%, 4096 at most), under her compaction setting');
  g.learn('HTTP 400: This model\'s maximum context length is 8192 tokens.', 12000);
  ok(g.limit() === 8192 && mem2.ctxLimits['standin:stand-in'] === 8192, 'a server that says its limit: learned, per provider and model, in her small things');
  g.learn('prompt has 20000 tokens', 10000);
  ok(Math.abs(mem2.ctxRatio['standin:stand-in'] - 3.3 * 0.5 * 0.97) < 0.01, 'and how it counts, when it says how many tokens there really were');
  mem2.ctxLimits = {}; g.learn('exceeded max context length by 2000 tokens', 10000);
  ok(g.limit() === Math.floor((10000 - 2000) * 0.9), '"over by N tokens" (as Ollama Cloud says it): the limit is about the estimate less that');
  mem2.ctxLimits = {}; mem2.ctxRatio = {};
  const big = [{ role: 'system', content: 'who I am' }, ...Array.from({ length: 6 }, (_, i) => [{ role: 'user', content: `step ${i}` }, { role: 'assistant', content: '', tool_calls: [{ id: 't' + i, function: { name: 'read', arguments: '{}' } }] }, { role: 'tool', content: 'y'.repeat(9000) }]).flat()];
  let f = g.fit(big, [], 'chat');
  ok(f.trimmed && f.msgs.length === big.length && f.msgs[0].content === 'who I am' && /characters left out to fit the context window/.test(f.msgs[3].content) && f.est <= g.target(g.limit()), 'too long: old tool results are cut down first, who she is kept whole');
  const huge = [{ role: 'system', content: 'who I am' }, ...Array.from({ length: 40 }, (_, i) => [{ role: 'user', content: `turn ${i} ` + 'z'.repeat(3000) }, { role: 'assistant', content: 'ok ' + 'z'.repeat(3000) }]).flat()];
  f = g.fit(huge, [], 'chat');
  ok(f.msgs[0].content === 'who I am' && /earlier messages were left out to fit the model's context window/.test(f.msgs[1].content) && /turn 39/.test(f.msgs.at(-2).content) && f.est <= g.target(g.limit()), 'then the earliest turns are left out, saying so, and the latest kept');

  // ---------- in her loop: a server that says it's too long ----------
  const lsMem = {};
  const fake = { lsAll: () => ({ values: lsMem }), lsSet: (k, v) => { lsMem[k] = v; }, dbGet: () => ({ value: null }) };
  const sent = [];
  const loop = createLoop({
    root: HOME, state: fake, context: () => ({ numCtx: 32768, compactAuto: false }), ctxKey: () => 'standin:stand-in',
    chat: async (role, req) => {
      sent.push(req); const est = Math.ceil(JSON.stringify(req.messages).length / 3.3);
      if (est > 6000) { const e = new Error(`Stand-in: HTTP 400: This model's maximum context length is 8192 tokens. However, your messages resulted in ${est * 2} tokens. made-up-provider-words`); e.all = [e.message]; throw e; }
      return { content: 'Fitted.' };
    },
  });
  const longChat = Array.from({ length: 12 }, (_, i) => [{ role: 'user', content: `turn ${i} ` + 'q'.repeat(4000) }, { role: 'assistant', content: 'noted' }]).flat();
  r = await loop.turn({ messages: [...longChat, { role: 'user', content: 'And now?' }], why: 'test:ctx' });
  ok(r.content === 'Fitted.' && sent.length === 2 && JSON.stringify(sent[1].messages).length < JSON.stringify(sent[0].messages).length / 2, 'a server that says it\'s too long: the request is trimmed and tried again, and she answers');
  ok(lsMem.ctxLimits && lsMem.ctxLimits['standin:stand-in'] === 8192, 'its real limit is learned for next time');
  ok(!/made-up-provider-words/.test(r.content) && /And now\?/.test(JSON.stringify(sent[1].messages.at(-1))), 'what it said never reaches her answer, and the latest message is kept');
  sent.length = 0;
  await loop.turn({ messages: [...longChat, { role: 'user', content: 'Again?' }], why: 'test:ctx' });
  ok(sent.length === 1, 'and the next request fits the first time');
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
