#!/usr/bin/env node
// Her Vector bridge on Lucky's vector-sdk-js (npm vector-sdk-js 0.1.0, MIT): the Vector Rust SDK in a prebuilt Node
// addon (Windows x64, Linux, macOS), so it runs wherever her home host runs, with nothing to build.
//
// It serves the same MCP tools over HTTP, with a bearer token, as pandora-vector/jade_vector_bridge.py did with
// Vector's vector-agent (host/vector_sdk_tools.cjs), so the host and her Atelier use it unchanged. Her home host
// starts it and keeps it running (host/bridge_programs.cjs); it can be run by hand too:
//
//   node host/vector_bridge.cjs --home <folder> [--port 8787] [--host 127.0.0.1] [--nsec-file <her key file>]
//                               [--sdk <folder holding node_modules/vector-sdk-js>]
//
// <home> keeps: token (the bridge token the host sends), data/ (the SDK's account store: chats, keys, history),
// dm-chats.json, and nsec, made on the first run if no key is given (VECTOR_NSEC, or --nsec-file: her own key file).
// The key is read here and handed to the SDK; it's never printed, logged or served.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { createVectorTools } = require('./vector_sdk_tools.cjs');

const PROTOCOL = '2025-06-18';
const MAX_BODY = 48 * 1048576;
const SDK_PACKAGE = 'vector-sdk-js';

/** The SDK's native module: from vector-sdk-js (found in --sdk, then beside the host), or a stand-in for tests. */
function loadNative(sdkDir) {
  if (process.env.PANDORA_VECTOR_NATIVE) return require(path.resolve(process.env.PANDORA_VECTOR_NATIVE)); // tests only
  const at = require.resolve(SDK_PACKAGE, { paths: [sdkDir, __dirname].filter(Boolean) });
  return require(at).nativeModule();
}

function readOrMake(file, make) {
  try { const t = fs.readFileSync(file, 'utf8').trim(); if (t) return t; } catch { /* made below */ }
  const v = make();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, v + '\n', { mode: 0o600 });
  return v;
}

/**
 * Serve a logged-in bot: { server, tools, close() }. opts: { bot, port, host, token, home, log, origin }
 */
function serve(opts) {
  const log = opts.log || (() => {});
  const tools = createVectorTools(opts.bot, { home: opts.home, log });
  const token = Buffer.from(String(opts.token));
  const authed = (req) => {
    const h = String(req.headers.authorization || '');
    if (!h.startsWith('Bearer ')) return false;
    const got = Buffer.from(h.slice(7).trim());
    return got.length === token.length && crypto.timingSafeEqual(got, token);
  };
  const cors = { 'Access-Control-Allow-Origin': opts.origin || '*', 'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-session-id, mcp-protocol-version', 'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'mcp-session-id' };
  const send = (res, code, obj, extra = {}) => {
    const body = obj === undefined ? '' : JSON.stringify(obj);
    res.writeHead(code, { ...cors, ...(obj === undefined ? {} : { 'Content-Type': 'application/json' }), ...extra });
    res.end(body);
  };
  const refuse = (res) => setTimeout(() => send(res, 401, { error: 'missing or wrong bridge token' }), 500); // slows guessing

  async function one(m) {
    if (!m || typeof m !== 'object') return null;
    const { id, method, params } = m;
    if (id === undefined || id === null) return null; // notifications
    const reply = (result) => ({ jsonrpc: '2.0', id, result });
    if (method === 'initialize') return reply({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'pandora-vector (vector-sdk-js)', version: '1' }, instructions: 'Her Vector bridge, on vector-sdk-js.' });
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools: tools.tools });
    if (method === 'tools/call') return reply(await tools.call(String(params?.name || ''), params?.arguments || {}));
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `${method}: not offered` } };
  }

  const server = http.createServer(async (req, res) => {
    const p = String(req.url || '').split('?')[0];
    if (req.method === 'OPTIONS') return send(res, 204);
    if (req.method === 'GET' && (p === '/' || p === '/health')) {
      if (!authed(req)) return refuse(res);
      return send(res, 200, { ok: true, npub: String(opts.bot.npub || ''), sdk: opts.sdkVersion || null, waiting: tools.pending() });
    }
    if (p !== '/mcp') return send(res, 404, { error: 'not found' });
    if (req.method === 'GET') return send(res, 405, { error: 'use POST' }, { Allow: 'POST, DELETE' });
    const chunks = []; let size = 0, big = false;
    for await (const c of req) { size += c.length; if (size > MAX_BODY) { big = true; break; } chunks.push(c); }
    if (big) return send(res, 413, { error: 'request too large' }, { Connection: 'close' });
    if (!authed(req)) return refuse(res);
    if (req.method === 'DELETE') return send(res, 200, {});
    if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
    let msg; try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    const out = (await Promise.all((Array.isArray(msg) ? msg : [msg]).map(one))).filter(Boolean);
    if (!out.length) { res.writeHead(202, cors); return res.end(); }
    return send(res, 200, Array.isArray(msg) ? out : out[0], { 'Mcp-Session-Id': 'pandora-vector' });
  });
  server.listen(opts.port, opts.host);
  return { server, tools, close() { tools.close(); server.close(); } };
}

/** Read events from the SDK into the tools' buffers until it disconnects. */
async function pump(bot, tools, log) {
  const listening = bot.start().then(() => ({ ok: true }), (e) => ({ ok: false, e }));
  for (;;) {
    const ev = await bot.nextEvent();
    if (ev === null || ev === undefined) break;
    if (ev.type === 'disconnect') { log('disconnected'); break; }
    if (ev.type === 'ready') log('ready');
    try { tools.onEvent(ev); } catch { /* one odd event never stops the rest */ }
  }
  // how the listener ended, when it has said (it may still be winding down)
  return Promise.race([listening, new Promise((res) => setTimeout(() => res({ ok: true }), 2000))]);
}

async function main(argv = process.argv.slice(2)) {
  const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
  const home = path.resolve(opt('home', process.env.PANDORA_VECTOR_HOME || path.join(require('node:os').homedir(), '.pandora-vector')));
  const port = Number(opt('port', process.env.PANDORA_VECTOR_PORT || 8787));
  const host = opt('host', process.env.PANDORA_VECTOR_LISTEN || '127.0.0.1');
  const say = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);
  fs.mkdirSync(path.join(home, 'data'), { recursive: true });
  try { fs.chmodSync(home, 0o700); } catch { /* Windows: the folder's own permissions stand */ }

  let native;
  try { native = loadNative(opt('sdk', process.env.PANDORA_VECTOR_SDK)); } catch (e) {
    say(`vector-sdk-js isn't installed where this bridge looks (${String(e && e.message || e).split('\n')[0]}). Her home host installs it by itself; by hand: npm install vector-sdk-js@0.1.0 --prefix <folder>, then --sdk <folder>.`);
    process.exit(3);
  }
  const token = readOrMake(path.join(home, 'token'), () => crypto.randomBytes(24).toString('base64url'));
  // her key: given in the environment (from the host's write-only field), her own key file, or one made here once
  const nsecFile = opt('nsec-file', process.env.PANDORA_VECTOR_NSEC_FILE);
  const nsec = process.env.VECTOR_NSEC || readOrMake(nsecFile ? path.resolve(nsecFile) : path.join(home, 'nsec'), () => native.generateNsec());
  delete process.env.VECTOR_NSEC;

  let bot;
  try { bot = await native.NativeBot.build({ nsec, data_dir: path.join(home, 'data'), invite_policy: 'manual', catch_up: 'inline' }); }
  catch (e) { say('could not log in to Vector:', String(e && e.message || e).replace(/nsec1[0-9a-z]+/g, 'nsec1…').split('|').pop()); process.exit(1); }
  let sdkVersion = null; try { sdkVersion = native.sdkVersion(); } catch { /* a stand-in may not say */ }
  const s = serve({ bot, port, host, token, home, sdkVersion, log: (k) => { if (k === 'tool.error') return; say(k); } });
  s.server.on('listening', () => say(`her Vector bridge (vector-sdk-js${sdkVersion ? `, SDK ${sdkVersion}` : ''}) on http://${host}:${s.server.address().port}/mcp as ${bot.npub}`));
  s.server.on('error', (e) => { say('could not listen:', e.code || e.message); process.exit(1); });
  const stop = async () => { s.close(); try { await bot.logout(); } catch { /* going anyway */ } process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  const r = await pump(bot, s.tools, say);
  say(r && !r.ok ? 'the SDK stopped listening' : 'the SDK closed its events');
  s.close(); process.exit(1); // the host starts it again
}

if (require.main === module) main();
module.exports = { serve, pump, loadNative, main };
