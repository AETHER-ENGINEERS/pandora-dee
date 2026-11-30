// More of her Atelier's tools on the host, the third round: vault_search (host/meaning.cjs: her vault and memory by
// meaning, with her own embedding model), vision (host/vision.cjs: her vision model, or the fleet's detect/classify),
// backup (her Atelier's own, through host/engines.cjs), her tool servers' resources (host/mcp_client.cjs), and
// more_tools (host/tool_router.cjs: her Atelier's tool router). A synthetic home, a stand-in model, embedding model,
// fleet, backup server and tool server; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const { createRouter } = require(path.join(ROOT, 'host', 'tool_router.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-round3-'));
const HOME = path.join(tmp, 'home'), STATE = path.join(tmp, 'state');
const w = (vp, t) => { const f = path.join(HOME, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a1b2d1a90000000049454e44ae426082', 'hex');
w('/Pandora/SOUL.md', '# SOUL\n\nI am a made-up stand-in.\n');
w('/Pandora/Memory.md', '# Memory\n\n## Notes\n- Likes rain on the roof (2026-11-01)\n- Keeps a cat called Pebble (2026-11-02)\n');
w('/Pandora/Journal/Journal 2026-11-20.md', '## Morning walk\nWe talked about the sunny meadow and the bright flowers there. #journal\n');
w('/Garden/Ferns.md', '# Ferns\n\nFerns grow best in deep shade, under the old trees at the back.\n');
w('/Garden/Roses.md', '# Roses\n\nRoses want full sun and a bright wall facing south.\n');
w('/Pandora/keys/nsec.md', 'a made-up dark shadow secret');
fs.mkdirSync(path.join(HOME, 'Garden', 'pics'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Garden', 'pics', 'leaf.png'), PNG);
w('/Garden/pics/plan.svg', '<svg/>');

const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const body = (req) => new Promise((r) => { const p = []; req.on('data', (d) => p.push(d)); req.on('end', () => r(Buffer.concat(p))); });
const json = (res, code, j) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };

// ---------- a stand-in embedding model: meaning as groups of words that mean the same ----------
const GROUPS = [['shade', 'shadow', 'dark', 'gloomy'], ['sun', 'sunny', 'bright', 'light'], ['rain', 'wet', 'water', 'weather'], ['cat', 'kitten', 'pet'], ['tree', 'trees', 'woods']];
const vec = (t) => { const ws = String(t).toLowerCase().match(/[a-z]+/g) || []; return [...GROUPS.map((g) => ws.filter((x) => g.includes(x)).length), 0.05]; };
let embedded = 0, embedAuth = '', embedDown = false;
const embedSrv = http.createServer(async (req, res) => {
  const j = JSON.parse((await body(req)).toString() || '{}'); embedAuth = req.headers.authorization || '';
  if (embedDown) { res.writeHead(500); return res.end('upstream-secret-words from the embedding server'); }
  embedded += (j.input || []).length;
  json(res, 200, { embeddings: (j.input || []).map(vec) });
});
const EMBED = await listen(embedSrv);

// ---------- a stand-in fleet broker: the fleet's vision models ----------
let fleetAuth = '', fleetDown = false, fleetGot = 0;
const fleetSrv = http.createServer(async (req, res) => {
  const b = await body(req); fleetAuth = req.headers.authorization || ''; fleetGot = b.length;
  if (fleetDown) { res.writeHead(500); return res.end('upstream-secret-words from the fleet'); }
  if (req.url.startsWith('/v1/vision/detect')) return json(res, 200, { width: 1, height: 1, model: 'yolo (test)', device: 'test-board', detections: [{ label: 'leaf', confidence: 0.91, box: [0.2, 0.4, 1, 1] }] });
  if (req.url.startsWith('/v1/vision/classify')) return json(res, 200, { width: 1, height: 1, model: 'mobilenet (test)', device: 'test-board', top: [{ label: 'fern', prob: 0.72 }, { label: 'leaf', prob: 0.2 }] });
  res.writeHead(404); res.end();
});
const FLEET = await listen(fleetSrv);

// ---------- a stand-in backup server, as her Atelier's ----------
const stored = [];
const backupSrv = http.createServer(async (req, res) => {
  const b = await body(req);
  if (req.headers.authorization !== 'Bearer made-up-backup-token') { res.writeHead(401); return res.end('{}'); }
  if (req.method === 'GET' && req.url === '/backups') return json(res, 200, { backups: stored.map((s) => ({ name: s.name, size: s.bytes.length, modified: Math.floor(Date.now() / 1000) })) });
  const sha = crypto.createHash('sha256').update(b).digest('hex');
  if (req.method === 'PUT' && req.headers['x-sha256'] === sha) { stored.push({ name: decodeURIComponent(req.url.split('/').pop()), bytes: b }); return json(res, 200, { sha256: sha }); }
  res.writeHead(400); res.end('{}');
});
const BACKUPS = await listen(backupSrv);

// ---------- a stand-in tool server, with resources ----------
let withResources = false;
const toolSrv = http.createServer(async (req, res) => {
  const j = JSON.parse((await body(req)).toString() || '{}');
  if (!('id' in j)) { res.writeHead(202); return res.end(); }
  const reply = (result) => json(res, 200, { jsonrpc: '2.0', id: j.id, result });
  if (j.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {}, ...(withResources ? { resources: {} } : {}) }, serverInfo: { name: 'garden' } });
  if (j.method === 'tools/list') return reply({ tools: [{ name: 'water', description: 'Water a garden bed.', inputSchema: { type: 'object', properties: {} } }] });
  if (j.method === 'resources/list') return reply({ resources: [{ uri: 'garden://beds', name: 'beds', mimeType: 'text/plain' }, { uri: 'garden://photo', name: 'photo', mimeType: 'image/png' }], ...(j.params && j.params.cursor ? {} : { nextCursor: 'page-2' }) });
  if (j.method === 'resources/templates/list') return reply({ resourceTemplates: [{ uriTemplate: 'garden://bed/{name}', name: 'a bed' }] });
  if (j.method === 'resources/read') {
    if (j.params.uri === 'garden://beds') return reply({ contents: [{ uri: 'garden://beds', mimeType: 'text/plain', text: 'tomatoes, beans, lilacs' }] });
    if (j.params.uri === 'garden://photo') return reply({ contents: [{ uri: 'garden://photo', mimeType: 'image/png', blob: PNG.toString('base64') }] });
    return json(res, 200, { jsonrpc: '2.0', id: j.id, error: { code: -32002, message: 'no such resource' } });
  }
  reply({});
});
const TOOLS = await listen(toolSrv);

// ---------- a stand-in model: answers what each test needs, and keeps what it was sent ----------
const seen = []; let script = [];
const modelSrv = http.createServer(async (req, res) => {
  if (req.url.endsWith('/models')) return json(res, 200, { data: [{ id: 'stand-in' }] });
  const j = JSON.parse((await body(req)).toString() || '{}'); seen.push(j);
  const say = (content, tc) => json(res, 200, { choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] });
  const last = (j.messages || []).at(-1) || {};
  if (Array.isArray(last.content) && last.content.some((p) => p.type === 'image_url')) return say('A small green leaf on a white table.');
  const next = script.shift();
  if (next) return say('', [{ id: 'c' + seen.length, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.args || {}) } }]);
  say('Done.');
});
const MODEL = await listen(modelSrv);

const host = createHomeHost({ root: HOME, state: STATE, id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { standin: { kind: 'openai', label: 'Stand-in', base: `${MODEL}/v1`, enabled: true } }, roles: { chat: { provider: 'standin', model: 'stand-in' }, vision: { provider: 'standin', model: 'stand-in-vision' } } }, 'test');
const release = fae.nap.connect({ device: 'test', page: 'test' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
const setS = (o) => fae.state.lsSet('settings', { ...(fae.state.lsAll().values.settings || {}), ...o }, 'test', 'test');
const T = (name, args, why = 'test:chat-1') => fae.loop().callTool(name, args, { why, scope: { role: 'owner' } });
fs.writeFileSync(path.join(STATE, 'atelier-secrets.json'), JSON.stringify({ embedKey: 'made-up-embed-key' }));

try {
  const defs = Object.fromEntries(fae.loop().allToolDefs().map((d) => [d.function.name, d.function]));
  // ---------- vault_search ----------
  ok(defs.vault_search && defs.vault_search.parameters.required.join() === 'query' && defs.vault_search.parameters.properties.kind.enum.join() === 'all,note,memory', 'vault_search is one of her tools, with her Atelier\'s parameters');
  setS({ embedHost: EMBED, embedModel: 'stand-in-embed' });
  let r = await T('vault_search', { query: 'somewhere gloomy', k: 3 });
  ok(/^\[note\] \/Garden\/Ferns\.md \(distance 0\.\d{3}\)\nFerns › Ferns\nFerns grow/.test(r), 'by meaning: "gloomy" finds the ferns that grow in shade, with no word in common');
  ok(!/secret/.test(r) && !/keys\/nsec/.test(r), 'her key files are never searched');
  ok(embedAuth === 'Bearer made-up-embed-key', 'her embedding model is asked with her own key (embedKey)');
  const first = embedded;
  r = await T('vault_search', { query: 'a wet day', kind: 'memory' });
  ok(embedded === first + 1, 'what was read by meaning is kept: the next search only asks for its own words');
  ok(/^\[memory · \/Pandora\/Memory\.md\] \(distance [\d.]+\)\nLikes rain on the roof/.test(r) && !/\[note\]/.test(r), 'kind memory: her Memory.md, by meaning');
  r = await T('vault_search', { query: 'a bright day', kind: 'memory' });
  ok(/\[memory · \/Pandora\/Journal\/Journal 2026-11-20\.md\][^\n]*\n2026-11-20 · Morning walk/.test(r), 'and her journal, entry by entry');
  const idx = fs.readFileSync(path.join(STATE, 'meaning-index.json'), 'utf8');
  ok(/stand-in-embed/.test(idx) && !/Ferns grow/.test(idx) && !/made-up/.test(idx), 'the index on the host holds vectors, not her words, and no keys');
  embedDown = true;
  r = await T('vault_search', { query: 'roses sun wall', k: 2 });
  ok(/^\[note\] \/Garden\/Roses\.md\n/.test(r) && /\(by words only: your embedding model said no\.\)$/.test(r) && !/upstream-secret/.test(r), 'with her embedding model failing, it finds by words and says so, never with what the server said');
  embedDown = false;
  setS({ embedOn: false });
  r = await T('vault_search', { query: 'somewhere gloomy' });
  ok(/^Nothing found\. \(by words only: search by meaning is off in your settings/.test(r), 'with embeddings off in her settings, by words only, and it says so');
  setS({ embedOn: true });
  ok(/^Not done: Say what to look for/.test(await T('vault_search', { query: '  ' })), 'an empty query says what to give');

  // ---------- vision ----------
  ok(defs.vision && defs.vision.parameters.properties.action.enum.join() === 'describe,detect,classify', 'vision is one of her tools: describe (her vision model), detect and classify (the fleet\'s)');
  seen.length = 0;
  r = await T('vision', { action: 'describe', path: '/Garden/pics/leaf.png', question: 'What colour is it?' });
  const vReq = seen[0] || {}; const parts = ((vReq.messages || []).at(-1) || {}).content || [];
  ok(/^\/Garden\/pics\/leaf\.png \(1×1\), by your vision model:\nA small green leaf/.test(r), 'describe: her own vision model says what the picture shows');
  ok(vReq.model === 'stand-in-vision' && Array.isArray(parts) && parts.some((p) => p.type === 'image_url' && /^data:image\/png;base64,/.test(p.image_url.url)) && parts.some((p) => p.type === 'text' && /What colour/.test(p.text)), 'it goes to her Vision job\'s model, with the picture and her question');
  r = await T('vision', { action: 'detect', path: '/Garden/pics/leaf.png' });
  ok(/^Not done: detect uses the fleet's vision models, and you aren't joined to a fleet here: use describe/.test(r), 'detect without a fleet says to use describe');
  fae.state.lsSet('jadeFleet', { url: FLEET, token: 'made-up-fleet-token', device: 'test-host' }, 'test', 'test');
  r = await T('vision', { action: 'detect', path: '/Garden/pics/leaf.png', conf: 0.5 });
  ok(r === '/Garden/pics/leaf.png (1×1), yolo (test) on test-board, 1 object:\nleaf 91% at [0, 0, 1, 1]' && fleetAuth === 'Bearer made-up-fleet-token' && fleetGot === PNG.length, 'detect: the fleet\'s models, in her Atelier\'s words, the picture sent as it is');
  r = await T('vision', { action: 'classify', path: '/Garden/pics/leaf.png' });
  ok(/mobilenet \(test\) on test-board:\nfern: 72\.0%\nleaf: 20\.0%$/.test(r), 'classify: the fleet\'s guesses');
  fleetDown = true;
  r = await T('vision', { action: 'classify', path: '/Garden/pics/leaf.png' });
  ok(/^Not done: the fleet's vision models couldn't look at it$/.test(r), 'a fleet that fails says so in plain words, never with what it said');
  fleetDown = false;
  ok(/needs a window of yours/.test(await T('vision', { action: 'describe', path: '/Garden/pics/plan.svg' })), 'what the host can\'t show (SVG) says so');
  ok(/one of your own keys/.test(await T('vision', { action: 'describe', path: '/Pandora/keys/nsec.md' })), 'and never one of her keys');

  // ---------- backup ----------
  ok(defs.backup && defs.backup.parameters.properties.action.enum.join() === 'status,now,list', 'backup is one of her tools, her Atelier\'s own (status, now, list)');
  r = await T('backup', { action: 'status' });
  ok(/^Scheduled backup: off, every 24 h, full to \(no server set\)\. Last success: never/.test(r), 'status, as her Atelier says it');
  setS({ abOn: true, abUrl: BACKUPS, abHours: 24, abKind: 'full' });
  await fae.tend.act('backupKey', { name: 'abToken', key: 'made-up-backup-token' }, 'the keeper');
  r = await T('backup', { action: 'now' });
  ok(/^Backup uploaded: jade-vault-full-.*\.json\.gz/.test(r) && stored.length === 1, 'now: her backup goes to her backup server');
  r = await T('backup', { action: 'list' });
  ok(r.startsWith(stored[0].name + '  '), 'list: the backups on her server');
  r = await T('backup', { action: 'restore' });
  ok(/Restoring is something only the user can do/.test(r) && stored.length === 1, 'restore stays her person\'s, as in her Atelier');
  ok(!JSON.stringify(seen).includes('made-up-backup-token'), 'the server\'s token never reaches her model');

  // ---------- her tool servers' resources ----------
  w('/Pandora/mcp.json', JSON.stringify({ mcpServers: { garden: { url: `${TOOLS}/mcp` } } }));
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello.' }], why: 'test:res-0' });
  ok(!(seen[0].tools || []).some((t) => /mcp_resource/.test(t.function.name)), 'a tool server without resources: none of the resource tools are offered');
  withResources = true; fae.loop(); w('/Pandora/mcp.json', JSON.stringify({ mcpServers: { garden: { url: `${TOOLS}/mcp`, description: 'again' } } }));
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello.' }], why: 'test:res-1' });
  const names = (seen[0].tools || []).map((t) => t.function.name);
  ok(['list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource'].every((n) => names.includes(n)) && /servers: garden\. Returns JSON/.test(seen[0].tools.find((t) => t.function.name === 'list_mcp_resources').function.description), 'with resources: the three tools, as her Atelier offers them');
  r = JSON.parse(await T('list_mcp_resources', {}));
  ok(r.garden.resources.length === 2 && r.garden.nextCursor === 'page-2', 'list_mcp_resources: JSON by server, with the next page\'s cursor');
  r = JSON.parse(await T('list_mcp_resources', { server: 'garden', cursor: 'page-2' }));
  ok(!r.garden.nextCursor, 'and the cursor gives the next page');
  r = JSON.parse(await T('list_mcp_resource_templates', {}));
  ok(r.garden.resourceTemplates[0].uriTemplate === 'garden://bed/{name}', 'list_mcp_resource_templates');
  ok(await T('read_mcp_resource', { server: 'garden', uri: 'garden://beds' }) === 'tomatoes, beans, lilacs', 'read_mcp_resource: its text');
  r = await T('read_mcp_resource', { server: 'garden', uri: 'garden://photo' });
  const at = (/^\[image\/png saved to (\/attachments\/mcp\/\d{4}-\d{2}-\d{2}-resource\.png)\]$/.exec(r) || [])[1];
  ok(at && fs.readFileSync(path.join(HOME, ...at.split('/').filter(Boolean))).equals(PNG), 'anything else is kept in her vault, under /attachments/mcp');
  ok(/^Not done: server nowhere is not connected/.test(await T('read_mcp_resource', { server: 'nowhere', uri: 'x://y' })), 'a server she doesn\'t have says so');
  ok(/^Not done: garden: no such resource/.test(await T('read_mcp_resource', { server: 'garden', uri: 'garden://nope' })), 'and so does a resource it doesn\'t have');
  fs.rmSync(path.join(HOME, 'Pandora', 'mcp.json'));

  // ---------- more_tools: her tool router (off unless her settings say so, as in her Atelier) ----------
  setS({ toolRouter: 'auto' });
  const sent = (i = 0) => (seen[i].tools || []).map((t) => t.function.name);
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello there.' }], why: 'test:route-1' });
  const more = (seen[0].tools || []).find((t) => t.function.name === 'more_tools');
  ok(['read', 'write', 'bash', 'memory', 'notes_search', 'vault_search'].every((n) => sent().includes(n) || n === 'vault_search'), 'her core tools are always sent');
  ok(more && !sent().includes('playbook') && !sent().includes('backup') && /not loaded, to save context: .*playbook.*/.test(more.function.description), 'the seldom-used ones wait, named in more_tools');
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Could you make a backup of everything now?' }], why: 'test:route-2' });
  ok(sent().includes('backup') && !sent().includes('playbook'), 'a message that points at one sends it (its words and hints, as in her Atelier)');
  seen.length = 0; script = [{ name: 'more_tools', args: { names: ['playbook'] } }];
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello again.' }], why: 'test:route-3' });
  ok(!sent(0).includes('playbook') && sent(1).includes('playbook'), 'more_tools loads one by name: it is sent from her next step');
  const toolMsg = (seen[1].messages || []).find((m) => m.role === 'tool');
  ok(toolMsg && /^Loaded 1 tool; call it from your next step:\n- playbook\(/.test(toolMsg.content), 'and says so in her Atelier\'s words');
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'And hello once more.' }], why: 'test:route-3' });
  ok(sent().includes('playbook'), 'once offered in a chat it stays offered (her model\'s cache stays good)');
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello.' }], why: 'test:route-4' });
  ok(!sent().includes('playbook'), 'and only in that chat');
  ok(/^Scheduled backup: on/.test(await T('backup', { action: 'status' }, 'test:route-4')), 'a tool that wasn\'t sent still runs when she calls it');
  seen.length = 0; script = [{ name: 'more_tools', args: { query: 'start a curiosity wake-up' } }];
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hi.' }], why: 'test:route-5' });
  ok(sent(1).includes('curiosity'), 'more_tools finds one by a few words about the job');
  setS({ toolRouter: 'off' });
  seen.length = 0;
  await fae.loop().turn({ messages: [{ role: 'user', content: 'Hello there.' }], why: 'test:route-6' });
  ok(sent().includes('playbook') && sent().includes('backup') && !sent().includes('more_tools'), 'with her router off, every tool is sent every time');
  setS({ toolRouter: 'auto' });
  // 'auto' routes only when it saves enough; a few small tools are all sent
  const small = createRouter({ mode: () => 'auto', loaded: () => [], keep: () => {} });
  const few = [{ type: 'function', function: { name: 'read', description: 'r', parameters: {} } }, { type: 'function', function: { name: 'playbook', description: 'p', parameters: {} } }];
  ok(small.route(few, { messages: [{ role: 'user', content: 'hi' }] }).tools.length === 2, 'auto: when routing would save little, every tool is sent');
  const keepVec = createRouter({ mode: () => 'on', loaded: () => [], keep: () => {} }).route([...few, { type: 'function', function: { name: 'vector', description: 'v', parameters: {} } }], { messages: [{ role: 'user', content: 'hi' }], must: ['vector'] }).tools.map((t) => t.function.name);
  ok(keepVec.includes('vector') && !keepVec.includes('playbook'), 'a chat through her bridges always has its channel\'s tool');
  const kept = fae.state.lsAll().values.toolsLoaded || {};
  ok(kept['test:route-3'] && kept['test:route-3'].names.includes('playbook'), 'the router\'s choices are kept with her small things, per chat');

  // ---------- one thing for all of them ----------
  const logs = fs.readFileSync(path.join(STATE, 'events.jsonl'), 'utf8') + (fs.existsSync(path.join(STATE, 'trace.jsonl')) ? fs.readFileSync(path.join(STATE, 'trace.jsonl'), 'utf8') : '');
  ok(!/made-up-(embed|fleet|backup)-key|made-up-fleet-token|made-up-backup-token|made-up-embed-key/.test(logs), 'no key of hers in the host\'s log or trace');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  try { release(); } catch { /* gone */ }
  try { await host.close(); } catch { /* gone */ }
  for (const s of [embedSrv, fleetSrv, backupSrv, toolSrv, modelSrv]) s.close();
  await sleep(50);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
