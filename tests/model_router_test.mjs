// Her model router on the host (host/model_router.cjs): her Atelier's own MODEL ROUTER code, run in a sandbox, picks
// which of her models answers a turn in a chat with her person; unsure, failed, off or unreachable, her usual model
// answers. The host's models take the pick first (host/models.cjs `prefer`), her loop asks once per turn
// (host/loop.cjs), her switches are settings a window can change (/host/her/settings), and /host/her/router tests a
// pick. Stand-in Ollaya and model servers (fetch stand-ins), synthetic settings, a made-up key; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createModelRouter, routerSource } = require(path.join(ROOT, 'host', 'model_router.cjs'));
const { createModels } = require(path.join(ROOT, 'host', 'models.cjs'));
const { createLoop } = require(path.join(ROOT, 'host', 'loop.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-model-router-'));
const KEY = 'made-up-ollaya-key';

try {
  // ---- her Atelier's code ----
  const got = routerSource(path.join(tmp, 'no-page.html'));
  ok(got && got.from === 'module' && /async function routeTurn/.test(got.src), 'without a built page, her Atelier’s own module is used');
  const page = path.join(tmp, 'page.html');
  fs.writeFileSync(page, '<script>\n' + got.src.replace('ROUTER_Q = "', 'ROUTER_Q = "PAGE: ') + '\n/* =====================================================================\n   VAULT MAP\n*/\n</script>');
  ok(routerSource(page).from === 'page' && /PAGE: /.test(routerSource(page).src), 'with a built page, the page’s own section is used');

  // ---- a stand-in Ollaya ----
  let settings = {
    routerOn: true, ollayaModel: 'laya', ollayaHost: 'http://ollaya.test:11435', routerMin: 0.5,
    routerModels: [{ prov: '', model: 'small-1', note: 'quick chat and small questions' }, { prov: 'groq', model: 'big-2', note: 'long code and careful reasoning' }, { prov: 'Spare Box', model: 'spare-3', note: 'anything about gardens' }],
  };
  let answer = { choice: 1, confidence: 0.9 }; let ollayaUp = true; const seen = [];
  const providers = { local: { label: 'Ollama', enabled: true, base: 'http://localhost:11434' }, groq: { label: 'Groq', enabled: true, base: 'https://groq.test/v1' }, spare: { label: 'Spare Box', enabled: false, base: 'http://spare.test' } };
  const traced = [];
  const fetchStand = async (url, init) => {
    seen.push({ url, init });
    if (!ollayaUp) throw new Error('ECONNREFUSED ollaya.test with secret words');
    if (init.headers.Authorization !== 'Bearer ' + KEY) return new Response('{"error":"bad key from-the-server"}', { status: 401 });
    return new Response(JSON.stringify({ answers: { q: answer } }), { status: 200 });
  };
  const R = createModelRouter({
    page: path.join(tmp, 'no-page.html'), settings: () => settings, providers: () => providers,
    main: () => ({ provider: 'local', model: 'small-1' }), ollayaKey: () => KEY, fetch: fetchStand,
    trace: (k, f) => traced.push([k, f]),
  });
  const msgs = [{ role: 'user', content: 'Write me a Rust parser with tests, please.' }];
  ok(R.ready(), 'ready: on, a decision model, two models or more');
  let pick = await R.route({ messages: msgs, why: 'chat' });
  ok(pick.provider === 'groq' && pick.model === 'big-2' && pick.conf === 0.9 && !pick.main, 'her decision model’s pick: the stronger model, from another provider');
  const body = JSON.parse(seen[0].init.body);
  ok(seen[0].url === 'http://ollaya.test:11435/v1/systemone' && body.model === 'laya' && body.questions.q.criteria.length === 3 && /Rust parser/.test(body.state), 'Ollaya is asked as her Atelier asks it: her model, her notes as the choices, the message as the state');
  answer = { choice: 0, confidence: 0.8 };
  pick = await R.route({ messages: msgs, why: 'chat' });
  ok(pick.main === true && pick.model === 'small-1', 'her usual model picked: marked as her usual one');
  answer = { choice: 1, confidence: 0.3 };
  ok((await R.route({ messages: msgs })).fallback === 'unsure', 'unsure (under her routerMin): her usual model answers');
  answer = { choice: 2, confidence: 0.95 };
  ok((await R.route({ messages: msgs })).fallback === 'failed', 'a provider switched off on the host: her usual model answers');
  ok(R.options()[2].prov === 'spare', 'a provider in her list may be named by its label');
  ollayaUp = false;
  const f = await R.route({ messages: msgs });
  ok(f.fallback === 'failed' && !JSON.stringify(f).includes('secret words'), 'Ollaya unreachable: her usual model answers, and what failed stays out of the pick');
  ok(traced.some(([k, x]) => k === 'her.router' && x.fallback === 'failed'), 'the trace keeps why, for the person');
  ollayaUp = true;
  const t = await R.test('How tall do ferns grow?');
  ok(t.model === 'spare-3' && t.conf === 0.95, 'Test routing names the model it would pick');
  settings = { ...settings, routerOn: false };
  ok(!R.ready() && (await R.route({ messages: msgs })) === null, 'off: no pick, no call');
  settings = { ...settings, routerOn: true, routerModels: settings.routerModels.slice(0, 1) };
  ok(!R.ready() && (await R.test('x')).error, 'with one model listed it isn’t ready, and Test routing says what’s missing');
  ok(R.format(R.parse('local | small-1 | quick\nbig-2 | careful')).includes('big-2 | careful'), 'her list reads and writes as in her Atelier');

  // ---- the host's models take the pick first ----
  const secretsFile = path.join(tmp, 'model-secrets.json');
  let mcfg = { roles: { chat: { provider: 'local', model: 'small-1', fallbacks: [] } }, providers: { local: { kind: 'ollama', label: 'Ollama', base: 'http://local.test', enabled: true }, groq: { kind: 'ollama', label: 'Groq', base: 'http://groq.test', enabled: true } } };
  const calls = []; let groqDown = false;
  const M = createModels({ settings: { get: () => ({ models: mcfg }) }, secretsFile, fetchImpl: async (url, init) => {
    const b = JSON.parse(init.body); calls.push(url.split('/')[2] + ' ' + b.model);
    if (groqDown && url.includes('groq.test')) return new Response('{"error":"down from-the-server"}', { status: 503 });
    return new Response(JSON.stringify({ message: { content: 'from ' + b.model } }), { status: 200 });
  } });
  let r = await M.chat('chat', { messages: msgs, prefer: { provider: 'groq', model: 'big-2' } });
  ok(r.model === 'big-2' && r.provider === 'groq' && calls[0] === 'groq.test big-2', 'the picked model is asked first');
  groqDown = true; calls.length = 0;
  r = await M.chat('chat', { messages: msgs, prefer: { provider: 'groq', model: 'big-2' } });
  ok(r.model === 'small-1' && calls.join() === 'groq.test big-2,local.test small-1', 'a picked model that fails hands the turn to her usual one');
  calls.length = 0;
  r = await M.chat('chat', { messages: msgs, prefer: { provider: 'nowhere', model: 'x' } });
  ok(r.model === 'small-1' && calls.length === 1, 'a pick the host has no provider for is passed over');

  // ---- her loop asks once per turn, in her person's chat only ----
  const home = path.join(tmp, 'home'); fs.mkdirSync(home);
  const asked = []; let routes = 0;
  const loop = createLoop({
    root: home, fetch: async () => { throw new Error('offline'); },
    chat: async (role, req) => { asked.push({ role, prefer: req.prefer }); return { content: 'hello', provider: req.prefer ? req.prefer.provider : 'local', model: req.prefer ? req.prefer.model : 'small-1' }; },
    modelRouter: { route: async () => { routes++; return { provider: 'groq', model: 'big-2', note: 'careful', conf: 0.9 }; } },
  });
  let out = await loop.turn({ messages: msgs, why: 'chat:1', scope: { role: 'owner' } });
  ok(routes === 1 && asked[0].prefer && asked[0].prefer.model === 'big-2' && out.routed.model === 'big-2', 'in a chat with her person: the pick goes with the turn, and the turn says which model answered');
  asked.length = 0;
  out = await loop.turn({ messages: msgs, why: 'vector:1', scope: { role: 'member' } });
  ok(routes === 1 && !asked[0].prefer && !out.routed, 'someone else’s chat (Vector, Discord): her usual model, no routing');
  out = await loop.turn({ messages: msgs, role: 'heartbeat', why: 'heartbeat' });
  ok(routes === 1 && !out.routed, 'her other jobs (heartbeat and the rest) keep their own models');

  // ---- her settings ----
  const hh = fs.readFileSync(path.join(ROOT, 'host', 'home_host.cjs'), 'utf8');
  ok(['routerOn', 'routerModels', 'routerDecider', 'routerMin', 'ollayaModel', 'ollayaHost'].every((k) => new RegExp(`\\n  ${k}: \\{`).test(hh)) && hh.includes("p === '/host/her/router'"), 'her router’s switches are settings her windows can change, and the host tests a pick');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
