// The sidecar: Pandora's tool for a jade-py server (`jade serve`). Off until it's switched on with an address and a
// token; then the sidecar tool reaches jade-py's /v1 API with the token as Bearer, and only there.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);

// a small jade-py: status, tools, chat and the vault routes the module uses
const BASE = 'http://127.0.0.1:8760';
const TOKEN = 'jv_' + 'a1'.repeat(18);
const seen = [];
const files = { '/Notes/idea.md': 'a first idea' };
await page.route(BASE + '/**', async route => {
  const req = route.request(), u = new URL(req.url()), auth = req.headers().authorization || '';
  const json = (body, status = 200) => route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  seen.push({ method: req.method(), path: u.pathname, query: u.search, auth, body });
  if (auth !== 'Bearer ' + TOKEN) return json({ detail: { ok: false, error: { code: 'unauthorized', message: 'send the API token: Authorization: Bearer <token>' } } }, 401);
  const p = u.searchParams.get('path');
  if (u.pathname === '/v1/status') return json({ ok: true, api: 1, app: 'jade-py', version: '0.12.0', model: 'qwen3:8b' });
  if (u.pathname === '/v1/tools' && req.method() === 'GET') return json({ ok: true, tools: [{ name: 'bash', description: 'run a shell command' }, { name: 'web_search', description: 'search the web' }] });
  if (u.pathname === '/v1/tools/bash') return json({ ok: true, api: 1, result: 'hello from the sidecar', ms: 12 });
  if (u.pathname.startsWith('/v1/tools/')) return json({ ok: false, api: 1, error: { code: 'unknown_tool', message: 'no tool named ' + u.pathname.slice(10) } }, 404);
  if (u.pathname === '/v1/chat') return json({ ok: true, api: 1, session: { id: 's1' }, reply: 'Sidecar Jade here: ' + body.message });
  if (u.pathname === '/v1/vault/list') return json({ ok: true, path: p, items: Object.keys(files).map(f => ({ name: f.split('/').pop(), path: f, dir: false })) });
  if (u.pathname === '/v1/vault/file' && req.method() === 'GET') return files[p] != null ? json({ ok: true, path: p, content: files[p] }) : json({ ok: false, error: { code: 'not_found', message: `${p} is not a file in the vault` } }, 404);
  if (u.pathname === '/v1/vault/file' && req.method() === 'PUT') { files[body.path] = body.content; return json({ ok: true, path: body.path, mtime: 1 }); }
  if (u.pathname === '/v1/vault/file' && req.method() === 'DELETE') { delete files[p]; return json({ ok: true }); }
  if (u.pathname === '/v1/vault/move') { files[body.to] = files[body.from]; delete files[body.from]; return json({ ok: true, path: body.to }); }
  if (u.pathname === '/v1/vault/mkdir') return json({ ok: true, path: body.path });
  if (u.pathname === '/v1/vault/search') return json({ ok: true, results: Object.keys(files).filter(f => files[f].includes(u.searchParams.get('q'))).map(f => ({ path: f })) });
  return json({ ok: false }, 404);
});

const has = () => E(() => activeTools().some(t => t.function.name === 'sidecar'));

// off by default, and off without an address and a token
ok(await E(() => S.sidecarEnabled === false && !sidecarOn()), 'the sidecar starts switched off');
ok(!(await has()), 'switched off: no sidecar tool reaches the model');
await E(() => { S.sidecarEnabled = true; S.sidecarUrl = ''; S.sidecarToken = ''; });
ok(!(await has()), 'switched on without an address and a token: still no tool');

// settings: the form fills from S and reads back
await E(([u, t]) => { S.sidecarEnabled = true; S.sidecarUrl = u + '/'; S.sidecarToken = t; sidecarFillSettings(); }, [BASE, TOKEN]);
ok(await E(([u, t]) => { const r = sidecarReadSettings(); return r.sidecarEnabled === true && r.sidecarUrl === u && r.sidecarToken === t && document.getElementById('sSidecarToken').type === 'password'; }, [BASE, TOKEN]), 'Settings: the form shows the sidecar and reads it back (address without a trailing /, token hidden)');
await E(([u, t]) => { S.sidecarUrl = u; S.sidecarToken = t; }, [BASE, TOKEN]);
ok(await has(), 'switched on with an address and a token: the sidecar tool is offered');

// the tool, action by action
const st = JSON.parse(await E(() => sidecarTool({ action: 'status' })));
ok(st.connected === true && /jade-py 0\.12\.0/.test(st.server) && st.model === 'qwen3:8b', 'status: connected, with the server and its model');
ok(seen.every(s => s.auth === 'Bearer ' + TOKEN), 'every request carries the token as Bearer');

const tools = await E(() => sidecarTool({ action: 'tools' }));
ok(/^\[From the sidecar/.test(tools) && /"bash"/.test(tools) && /"web_search"/.test(tools), 'tools: lists what the sidecar can do, marked as data');

const call = await E(() => sidecarTool({ action: 'call', name: 'bash', args: { command: 'echo hi' } }));
const callReq = seen.find(s => s.path === '/v1/tools/bash');
ok(/hello from the sidecar/.test(call) && callReq.method === 'POST' && callReq.body.command === 'echo hi', 'call: runs one of its tools with the arguments as the body');
ok(await E(async () => { try { await sidecarTool({ action: 'call', name: 'nope' }); return false; } catch (e) { return /404/.test(e.message) && /no tool named/.test(e.message); } }), "call: the sidecar's own error comes back in words");

const chat = await E(() => sidecarTool({ action: 'chat', message: 'what is on your disk?' }));
ok(/Sidecar Jade here: what is on your disk\?/.test(chat) && /"session": "s1"/.test(chat), 'chat: a turn of its own, with its reply and session');

ok(/idea\.md/.test(await E(() => sidecarTool({ action: 'list', path: '/Notes' }))), 'list: the files in a folder of its vault');
ok(/a first idea/.test(await E(() => sidecarTool({ action: 'read', path: '/Notes/idea.md' }))), 'read: a file from its vault');
await E(() => sidecarTool({ action: 'write', path: '/Notes/new.md', content: 'written from the page' }));
ok(files['/Notes/new.md'] === 'written from the page' && seen.some(s => s.method === 'PUT' && s.path === '/v1/vault/file' && s.body.path === '/Notes/new.md'), 'write: PUT /v1/vault/file with {path, content}');
ok(/new\.md/.test(await E(() => sidecarTool({ action: 'search', query: 'from the page' }))), 'search: finds it');
await E(() => sidecarTool({ action: 'move', from: '/Notes/new.md', to: '/Notes/moved.md' }));
ok(files['/Notes/moved.md'] === 'written from the page' && !files['/Notes/new.md'], 'move: {from, to}');
await E(() => sidecarTool({ action: 'mkdir', path: '/Projects' }));
ok(seen.some(s => s.path === '/v1/vault/mkdir' && s.body.path === '/Projects'), 'mkdir: {path}');
await E(() => sidecarTool({ action: 'delete', path: '/Notes/moved.md' }));
ok(!files['/Notes/moved.md'] && seen.some(s => s.method === 'DELETE' && s.query.includes('moved.md')), 'delete: DELETE /v1/vault/file?path=');

// through the agent's own dispatcher
ok(/connected/.test(await E(() => runTool('sidecar', { action: 'status' }))), 'runTool sends sidecar calls to the module');

// a wrong token: the sidecar refuses, and the status says so
await E(() => { S.sidecarToken = 'jv_wrong-token-0000'; });
const bad = JSON.parse(await E(() => sidecarTool({ action: 'status' })));
ok(bad.connected === false && /401/.test(bad.error), 'a wrong token: status says the sidecar refused (401)');
ok(await E(async () => { S.sidecarUrl = 'ftp://nowhere'; try { await sidecarCall('GET', '/v1/status'); return false; } catch (e) { return /must start with http/.test(e.message); } }), 'an address that is not http(s) is explained');

// the token: hidden from bridges, left out of backups made without keys
await E(([u, t]) => { S.sidecarUrl = u; S.sidecarToken = t; }, [BASE, TOKEN]);
ok(await E(t => !bridgeRedact('the key is ' + t).text.includes(t), TOKEN), 'the token is hidden from bridges like every other token');
// leaving it out of backups made without keys: backup_keys_test checks SECRET_KEYS in the built page
ok(await E(() => { const t = sidecarGenToken(); return /^jv_[0-9a-f]{36}$/.test(t); }), 'New token makes a jv_ token like jade-py\'s own');

await done();
