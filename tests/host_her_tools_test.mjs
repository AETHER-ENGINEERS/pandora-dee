// More of her Atelier's tools on the host (host/her_tools.cjs): searching the web through her search setting, her
// schedules, and her task list, kept in her shared things in her Atelier's own shapes; and her loop on a synthetic host
// using them from a chat. Stand-in web, stand-in model; synthetic homes only.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHerTools } = require(path.join(ROOT, 'host', 'her_tools.cjs'));
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-her-tools-'));

// ---------- a stand-in state (the host's shape: revisions on db keys, small things in ls) ----------
function fakeState() {
  const db = new Map(), ls = {}; let n = 0;
  return {
    dbGet: (k) => (db.has(k) ? { value: db.get(k).value, rev: db.get(k).rev } : { value: undefined, rev: 0 }),
    dbSet: (k, v) => { db.set(k, { value: JSON.parse(JSON.stringify(v)), rev: ++n }); },
    lsAll: () => ({ values: ls }), lsSet: (k, v) => { ls[k] = JSON.parse(JSON.stringify(v)); },
    db,
  };
}
// ---------- a stand-in web: which search was asked, and with which key ----------
const asked = [];
let down = new Set();
const web = async (url, init = {}) => {
  const u = String(url); asked.push({ u, auth: (init.headers || {}).Authorization || '' });
  const json = (status, j) => ({ ok: status === 200, status, json: async () => j });
  if (u.startsWith('https://ollama.com/api/web_search')) return down.has('ollama') ? json(401, { error: 'made-up provider text: key org-77 is out of credit' }) : json(200, { results: [{ title: 'Ferns', url: 'https://example.org/ferns', content: 'How often to water ferns.' }] });
  if (u.startsWith('https://searx.example/search')) return json(200, { results: [{ title: 'Searx ferns', url: 'https://example.org/s', content: 'from searx' }] });
  if (u.startsWith('https://api.duckduckgo.com/')) return down.has('ddg') ? json(500, {}) : json(200, { AbstractText: 'Ferns are plants.', Heading: 'Fern', AbstractURL: 'https://example.org/fern', RelatedTopics: [] });
  if (u.startsWith('https://en.wikipedia.org/')) return json(200, { query: { search: [{ title: 'Fern', snippet: 'A <b>fern</b> is…' }] } });
  return json(404, {});
};

try {
  // ---------- web_search ----------
  const st = fakeState(); let settings = { search: 'auto' }; let key = 'made-up-key';
  const tools = createHerTools({ state: st, settings: () => settings, searchKey: () => key, fetch: web });
  const T = Object.fromEntries(tools.map((t) => [t.def.function.name, t.run]));
  ok(['web_search', 'schedule', 'tasks'].every((n) => T[n]), 'her web search, schedules and task list are tools on the host');
  let r = await T.web_search({ query: 'water ferns' });
  ok(/^Results from ollama/.test(r) && /example\.org\/ferns/.test(r) && asked.at(-1).auth === 'Bearer made-up-key', 'with her search on auto and her Ollama key hung up, she searches with it');
  key = ''; r = await T.web_search({ query: 'water ferns' });
  ok(/^Results from ddg/.test(r), 'without a key, auto goes on to the free searches');
  settings = { search: 'searxng', searx: 'https://searx.example/' }; r = await T.web_search({ query: 'ferns' });
  ok(/^Results from searxng/.test(r) && /Searx ferns/.test(r), 'her own SearXNG, when that is her setting');
  settings = { search: 'auto' }; key = 'made-up-key'; down = new Set(['ollama']);
  r = await T.web_search({ query: 'ferns' });
  ok(/^Results from ddg/.test(r), 'a search that fails passes to the next');
  down = new Set(['ollama', 'ddg']); settings = { search: 'ollama' };
  let err = ''; try { await T.web_search({ query: 'ferns' }); } catch (e) { err = e.message; }
  ok(/web search failed/.test(err) && !/org-77|credit/.test(err), 'when every search fails she is told so in plain words, never with what the provider said');
  down = new Set();

  // ---------- schedule ----------
  r = T.schedule({ action: 'add', name: 'Ferns', when: 'every day at 9am', prompt: 'Remind me to water the ferns' });
  const list = st.dbGet('schedules').value || [];
  ok(/Created schedule/.test(r) && list.length === 1 && list[0].cron === '0 9 * * *' && list[0].enabled && list[0].nextRun > Date.now() && list[0].prompt === 'Remind me to water the ferns' && list[0].chat === 'new', 'a schedule from plain English, kept in her shared schedules in her Atelier\'s own shape');
  r = T.schedule({ action: 'add', when: 'in 20 minutes', prompt: 'Check the oven' });
  const once = (st.dbGet('schedules').value || [])[1];
  ok(once && once.once && once.runAt > Date.now() + 19 * 60000 && once.nextRun === once.runAt, 'a one-time one, "in 20 minutes"');
  err = ''; try { T.schedule({ action: 'add', when: 'whenever you like', prompt: 'x' }); } catch (e) { err = e.message; }
  ok(/could not understand/.test(err), 'a time it can\'t read is said plainly, with examples');
  r = T.schedule({ action: 'disable', id: '#' + list[0].id });
  ok(/off/.test(r) && (st.dbGet('schedules').value || [])[0].enabled === false, 'paused');
  T.schedule({ action: 'enable', id: list[0].id });
  ok((st.dbGet('schedules').value || [])[0].enabled === true && /Ferns/.test(T.schedule({ action: 'list' })), 'turned on again, and listed');
  T.schedule({ action: 'remove', id: once.id });
  ok((st.dbGet('schedules').value || []).length === 1, 'and removed');

  // ---------- tasks: with the chat she's in ----------
  st.dbSet('session:abcd1234', { id: 'abcd1234', messages: [] });
  r = T.tasks({ action: 'add', titles: ['Read the inbox', 'Water the ferns'] }, { why: 'turn:chat:abcd1234' });
  T.tasks({ action: 'update', id: 1, status: 'done' }, { why: 'turn:chat:abcd1234' });
  const sess = st.dbGet('session:abcd1234').value;
  ok(sess.tasks.length === 2 && sess.tasks[0].status === 'done' && sess.taskSeq === 2 && Array.isArray(sess.messages), 'her task list is kept with her chat, as her Atelier keeps it');
  r = T.tasks({ action: 'list' }, { why: 'schedules:xyz' });
  ok(r === 'Task list is empty.', 'another turn has its own list');
  T.tasks({ action: 'add', titles: ['Tidy notes'] }, { why: 'schedules:xyz' });
  ok((st.lsAll().values.hostTasks || {})['schedules:xyz'].items.length === 1 && st.dbGet('session:abcd1234').value.tasks.length === 2, 'a turn outside her chats keeps its own, apart');

  // ---------- her loop on a synthetic host, using them from a chat ----------
  const HOME = path.join(tmp, 'home'); fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
  fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\nI am a made-up stand-in.\n');
  const model = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    s.writeHead(200, { 'Content-Type': 'application/json' });
    if (q.url.endsWith('/models')) return s.end('{"data":[{"id":"s"}]}');
    const j = JSON.parse(b); const last = j.messages.at(-1); const names = (j.tools || []).map((t) => t.function.name);
    const say = (content, tc) => s.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] }));
    if (last.role === 'tool') return say(`Done: ${String(last.content).split('\n')[0]}`);
    if (/plan/.test(last.content)) return say('', [{ id: 'c1', type: 'function', function: { name: 'tasks', arguments: JSON.stringify({ action: 'add', titles: ['First step'] }) } }]);
    if (/remind/.test(last.content)) return say('', [{ id: 'c2', type: 'function', function: { name: 'schedule', arguments: JSON.stringify({ action: 'add', when: 'weekdays at 8:30', prompt: 'Good morning' }) } }]);
    return say(`I have: ${['web_search', 'schedule', 'tasks'].filter((n) => names.includes(n)).join(',')}`);
  }); });
  await new Promise((res) => model.listen(0, '127.0.0.1', res));
  const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
  await new Promise((res) => host.server.listen(0, '127.0.0.1', res));
  const BASE = `http://127.0.0.1:${host.server.address().port}`;
  const fae = host.resident('fae');
  fae.models.set({ brain: 'host', providers: { s: { kind: 'openai', label: 'S', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 's', model: 's' } } }, 't');
  const release = fae.nap.connect({ device: 't', page: 't' });
  fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
  const call = async (p, o = {}) => { const x = await fetch(BASE + p, { ...o, headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return x.json().catch(() => ({})); };
  const until = async (tid, token) => { for (let i = 0; i < 60; i++) { const x = await call(`/host/chat/turn/${tid}?wait=5000`, { token }); if (x.state !== 'running') return x; } return null; };
  try {
    const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'test' } })).token;
    let t = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'what tools? (and can you schedule things?)' } });
    let d = await until(t.turn, tok);
    ok(d && d.reply === 'I have: web_search,schedule,tasks', 'her loop on the host is offered all three (schedule when the message points at it, as her Atelier\'s tool router sends it)');
    t = await call('/host/chat', { method: 'POST', token: tok, body: { chat: t.chat, text: 'make a plan' } });
    d = await until(t.turn, tok);
    const s2 = fae.state.dbGet('session:' + t.chat).value;
    ok(d && d.state === 'done' && s2.tasks && s2.tasks[0].title === 'First step', 'her task list from a chat is kept with that chat, for every device');
    t = await call('/host/chat', { method: 'POST', token: tok, body: { chat: t.chat, text: 'remind me each morning' } });
    d = await until(t.turn, tok);
    const sc = fae.state.dbGet('schedules').value || [];
    ok(d && /Created schedule/.test(d.reply) && sc.some((x) => x.cron === '30 8 * * 1-5' && x.prompt === 'Good morning'), 'and a schedule she makes is one the host runs, and every device sees');
  } finally { release(); await host.close(); model.close(); }
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  await sleep(50);
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
