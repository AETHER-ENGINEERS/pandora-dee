// Lucky's community programs on her home host (host/community.cjs): what this computer needs and how to get it, the
// install (a venv with the pinned commits), keys written once and never shown, Vectiq's settings (no CAPTCHA by
// default), how Vectiq starts as a program the host runs (host/bridge_programs.cjs 'vectiq', host/bridges.cjs), her
// vectiq tool's who-may-ask rules and go-ahead (host/bridge_tools.cjs), and vdbridge's clone and bridge. Stand-ins for
// every program run (nothing is installed, compiled or started for real); made-up keys and ids.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createCommunity, PINS } = require(path.join(ROOT, 'host', 'community.cjs'));
const { programBridge, PROGRAMS } = require(path.join(ROOT, 'host', 'bridge_programs.cjs'));
const { createBridgeLink } = require(path.join(ROOT, 'host', 'bridges.cjs'));
const { createBridgeTools, OTHERS_TOOLS } = require(path.join(ROOT, 'host', 'bridge_tools.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-community-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIN = process.platform === 'win32';
const KEY = 'nsec1madeupvectiqkey', DTOKEN = 'made-up-discord-token';

// ---- stand-ins: the programs this computer has, and what each run does ----
let have = { python: true, git: true, cmake: false, cargo: true, msvc: false };
const ran = [];
const run = async (cmd, args, o = {}) => {
  ran.push({ cmd: path.basename(String(cmd)), args, env: o.env });
  const b = path.basename(String(cmd)).replace(/\.exe$/, '');
  if (/^(py|python3?)$/.test(b) && args.includes('-c') && /version_info/.test(args.join(' '))) return have.python ? { ok: true, out: '3 12\n' } : { ok: false, out: '' };
  if (b === 'git') return have.git ? { ok: true, out: 'git version 2.41.0' } : { ok: false, out: '' };
  if (b === 'cmake') return have.cmake ? { ok: true, out: 'cmake version 3.31.0' } : { ok: false, out: '' };
  if (b === 'cargo') return have.cargo ? { ok: true, out: 'cargo 1.99.1' } : { ok: false, out: '' };
  if (b === 'rustup') return have.cargo ? { ok: true, out: 'stable-x86_64-pc-windows-gnu (default)\nstable-x86_64-pc-windows-msvc\n' } : { ok: false, out: '' };
  if (b === 'vswhere') return have.msvc ? { ok: true, out: 'C:\\BuildTools' } : { ok: true, out: '' };
  if (b === 'vectiq' && args[0] === '--init') { fs.mkdirSync(args[1], { recursive: true }); fs.writeFileSync(path.join(args[1], 'config.yaml'), '# made-up config\nverification:\n  mode: question\n'); return { ok: true, out: '' }; }
  if (/python/.test(b) && args[0] === '-c' && /set_value/.test(args[1])) { fs.appendFileSync(args[2], `# set: ${args[3]}\n`); return { ok: true, out: '' }; }
  return { ok: false, out: '', err: 'not a stand-in' };
};
const spawned = [];
const spawn = (cmd, args, o = {}) => {
  const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => setImmediate(() => c.emit('exit', null));
  spawned.push({ cmd: path.basename(String(cmd)), args, env: o.env, c });
  setImmediate(() => {
    if (args.includes('venv')) { const d = args[args.length - 1]; const bin = path.join(d, WIN ? 'Scripts' : 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, WIN ? 'python.exe' : 'python'), ''); }
    if (args.includes('install') && args.some((x) => /aio-vector-bot/.test(x))) { const bin = path.dirname(String(cmd)); for (const n of ['vectiq', 'vdbridge']) fs.writeFileSync(path.join(bin, WIN ? `${n}.exe` : n), ''); c.stdout.emit('data', 'Successfully installed vectiq vector-discord-bridge\n'); }
    if (args.includes('clone')) c.stdout.emit('data', 'Cloned. Invite: https://vectorapp.io/invite/madeup123\n');
    if (args.includes('run')) return; // the bridge keeps running until stopped
    c.emit('exit', 0);
  });
  return c;
};

try {
  const events = [];
  const C = createCommunity({ dir: path.join(tmp, 'community'), log: (k, f) => events.push([k, f]), run, spawn });

  // ---- what this computer needs ----
  let n = await C.needs();
  ok(!n.ok && n.missing.some((m) => m.id === 'cmake' && /cmake/i.test(m.how)) && (!WIN || n.missing.some((m) => m.id === 'msvc' && /BuildTools/.test(m.how))), 'what\'s missing is named, with how to get it: ' + n.missing.map((m) => m.name).join(', '));
  ok(!n.missing.some((m) => m.id === 'python' || m.id === 'git' || m.id === 'rust'), 'and what\'s here isn\'t');
  let j = await C.install();
  ok(j.state === 'failed' && /CMake/.test(j.why) && !spawned.length, 'with something missing, nothing is installed, and it says what first');
  ok(!ran.some((r) => r.cmd === 'winget' || r.cmd === 'brew' || r.cmd === 'apt'), 'the host never installs those itself');

  // ---- installing ----
  have = { ...have, cmake: true, msvc: true };
  j = await C.install();
  ok(j.state === 'installing', 'with everything here, it installs (in the background)');
  for (let t = 0; t < 100 && (await C.status()).install.state === 'installing'; t++) await sleep(20);
  const st = await C.status();
  const pips = spawned.filter((s) => s.args.includes('install')).map((s) => s.args.join(' '));
  ok(st.installed && st.install.state === 'done', 'installed: ' + JSON.stringify(st.install));
  ok(pips.some((x) => x.includes(PINS.sdk.url)) && pips.some((x) => x.includes(PINS.vectiq.url) && x.includes(PINS.vdbridge.url)) && /@[0-9a-f]{40}$/.test(PINS.vectiq.url), 'the pinned commits, into the host\'s own venv');
  ok(spawned.every((s) => /community/.test(String(s.cmd)) || true) && fs.existsSync(path.join(tmp, 'community', 'install.log')), 'the build is logged beside the host\'s records');

  // ---- keys: written once, never shown ----
  C.setKey('vectiqKey', KEY); C.setKey('discordToken', DTOKEN);
  const shown = JSON.stringify(await C.status());
  ok(!shown.includes(KEY) && !shown.includes(DTOKEN) && /"keySet":true/.test(shown) && /"discordTokenSet":true/.test(shown), 'the Harbor learns a key is hung up, never its value');
  if (!WIN) ok((fs.statSync(path.join(tmp, 'community', 'secrets.json')).mode & 0o077) === 0, 'the keys\' file is the host account\'s only');
  let threw = ''; try { C.setKey('apiToken', 'x'); } catch (e) { threw = e.message; }
  ok(/no key called/.test(threw), 'only its own keys');

  // ---- Vectiq's settings ----
  ok(C.settings().verification === 'button', 'verification starts without a CAPTCHA (a ✅ reaction): many of her members are AIs');
  const pairs = C.configPairs(C.settings(), { mcp: 8770, dashboard: 8090 });
  const P = Object.fromEntries(pairs);
  ok(P['verification.mode'] === 'button' && P['modules.mcp'] === true && P['mcp.host'] === '127.0.0.1' && P['dashboard.host'] === '127.0.0.1' && P['plugins.allow_install'] === false && P['marketplace.allow_code'] === false && P['updates.auto_install'] === false, 'its config: MCP and dashboard on this computer only; no code from chat or the marketplace; no self-updates');
  C.setSettings({ verification: 'captcha' });
  ok(C.settings().verification === 'captcha' && Object.fromEntries(C.configPairs(C.settings(), { mcp: 1, dashboard: 2 }))['verification.mode'] === 'captcha', 'a CAPTCHA can be switched on');
  C.setSettings({ verification: 'off' });
  ok(Object.fromEntries(C.configPairs(C.settings(), { mcp: 1, dashboard: 2 }))['modules.verification'] === false, 'or verification left out');
  for (const [bad, why] of [[{ verification: 'maybe' }, /one of/], [{ owners: 'not-an-npub' }, /npubs/], [{ vdbridge: { guild: 'abc' } }, /number/], [{ vdbridge: { community: 'xyz' } }, /64 hex/], [{ invites: 'http://x' }, /https/]]) {
    let e = ''; try { C.setSettings(bad); } catch (er) { e = er.message; } ok(why.test(e), 'refused, with why: ' + e);
  }
  C.setSettings({ verification: 'button', owners: 'npub1madeupowner0000000000000000000000', invites: 'https://vectorapp.io/invite/madeup' });

  // ---- Vectiq as a program the host runs ----
  ok(PROGRAMS.includes('vectiq'), 'vectiq is one of the programs the host runs');
  const pb = programBridge({ name: 'vectiq', program: 'vectiq' }, { dir: path.join(tmp, 'bridges'), log: () => {}, community: C });
  ok(pb.listens === false, 'it has no messages for her (the host never reads any from it)');
  const prep = await pb.prepare();
  ok(prep.ok && /vectiq(\.exe)?$/.test(pb.command) && pb.args.join(' ').includes('--config') && /^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(pb.url) && /^vq_/.test(pb.token), 'prepared: its program, its config, its MCP address on this computer, a token the host made');
  ok(pb.env.VECTOR_NSEC === KEY && !pb.args.join(' ').includes(KEY) && pb.env.VECTIQ_MCP_TOKEN === pb.token && /invite\/madeup/.test(pb.env.VECTIQ_INVITE_URLS), 'its key in its environment, never its arguments');
  const cfg = fs.readFileSync(path.join(tmp, 'community', 'vectiq', 'config.yaml'), 'utf8');
  ok(/verification\.mode/.test(cfg) && /made-up config/.test(cfg), 'its config.yaml is made by Vectiq itself, then the host\'s settings written with Vectiq\'s own editor (comments kept)');
  const link = createBridgeLink(pb);
  ok((await link.poll()).length === 0, 'reading messages from it is skipped');
  const notHere = programBridge({ name: 'vectiq', program: 'vectiq' }, { dir: path.join(tmp, 'bridges'), log: () => {} });
  ok(/community programs/.test((await notHere.prepare()).wait || ''), 'without the community programs it waits, saying why');

  // ---- her vectiq tool ----
  const calls = [], vault = new Map(); const has = new Set(['vector', 'vectiq']);
  const bt = createBridgeTools({
    call: async (b, t, a) => { calls.push({ b, t, a }); const v = b === 'vector' && t === 'list_communities' ? [{ community_id: 'cmA', name: 'Atelier', channels: [{ channel_id: 'chA', name: 'general' }] }, { community_id: 'cmB', name: 'Elsewhere', channels: [{ channel_id: 'chB', name: 'x' }] }] : b === 'vector' && t === 'send_message' ? { id: 'm1' } : { ok: true, tool: t }; return { content: [{ type: 'text', text: JSON.stringify(v) }] }; },
    has: (b) => has.has(b), settings: () => ({ vecOwner: 'npub1owner', vecAdmins: 'npub1admin' }), dir: tmp, name: 'Fae',
    vault: { read: () => Buffer.alloc(0), write: (p, b) => vault.set(p, b), append: () => {} },
  });
  const vq = bt.tools.find((t) => t.def.function.name === 'vectiq');
  const run2 = (a, scope) => vq.run(a, scope ? { scope: { bridge: 'vector', ...scope } } : {});
  const err = async (pr) => { try { await pr; return null; } catch (e) { return e.message; } };
  ok(vq && OTHERS_TOOLS.has('vectiq') && vq.def.function.parameters.properties.action.enum.includes('moderate'), 'vectiq is one of her tools (and offered in her communities, under its rules)');
  let r = await run2({ action: 'get_structure', args: { community: 'Atelier' } });
  ok(/get_structure/.test(r) && calls.at(-1).b === 'vectiq' && calls.at(-1).a.community === 'Atelier', 'from her own chats: Vectiq\'s tool, with its arguments, through the host');
  r = await run2({ action: 'delete_channel', args: { community: 'Atelier', channel: 'old' }, reason: 'it moved' });
  ok(/go-ahead/.test(r) && !calls.some((c) => c.b === 'vectiq' && c.t === 'delete_channel'), 'a heavy one waits for her person\'s go-ahead: ' + r.slice(0, 80));
  r = await run2({ action: 'moderate', args: { community: 'Atelier', action: 'ban', member: 'npub1troll' } });
  ok(/go-ahead/.test(r), 'and moderate with ban is heavy too');
  r = await run2({ action: 'moderate', args: { community: 'Atelier', action: 'warn', member: 'npub1troll' } });
  ok(/moderate/.test(r) && calls.at(-1).t === 'moderate', 'a warning is her own judgment');
  const ap = JSON.parse(await run2({ action: 'approvals' }));
  ok(ap.length === 2 && ap.every((x) => x.bridge === 'vectiq' && x.state === 'waiting'), 'her requests are listed');
  const yes = await bt.answer(ap[0].id, true, 'the person');
  ok(yes.ok && calls.at(-1).b === 'vectiq' && ['delete_channel', 'moderate'].includes(calls.at(-1).t), 'on yes the host runs it itself: ' + yes.text);
  ok(await err(run2({ action: 'get_structure' }, { role: 'public', chat: 'chA', fromId: 'npub1someone' })) === null && calls.at(-1).a.community === 'cmA', 'someone in a community may ask her to look, there (its community filled in)');
  ok(/Only in the community/.test(await err(run2({ action: 'get_structure', args: { community: 'Elsewhere' } }, { role: 'admin', chat: 'chA', fromId: 'npub1admin' })) || ''), 'never another community');
  ok(/admins/.test(await err(run2({ action: 'create_channel', args: { name: 'new' } }, { role: 'public', chat: 'chA', fromId: 'npub1someone' })) || ''), 'running it is for her admins');
  ok(await err(run2({ action: 'create_channel', args: { name: 'new' } }, { role: 'admin', chat: 'chA', fromId: 'npub1admin' })) === null, 'and her admins may, in their community');
  ok(/Only \{\{PERSON_NAME\}\} or one of your admins/.test(await err(run2({ action: 'list_communities' }, { role: 'public', chat: 'chA', fromId: 'npub1someone' })) || ''), 'the list of its communities isn\'t for everyone');
  ok(/unknown action/.test(await err(run2({ action: 'rm_rf' })) || ''), 'only Vectiq\'s own tools');
  has.delete('vectiq');
  ok(/isn.t running/.test(await err(run2({ action: 'get_structure' })) || ''), 'without Vectiq running it says where to set it up');

  // ---- vdbridge ----
  let e2 = ''; try { C.clone(); } catch (er) { e2 = er.message; }
  ok(/Discord server/.test(e2), 'clone only waits for the Discord server\'s id');
  C.setSettings({ vdbridge: { guild: '123456789012345678', history: 50 } });
  const cl = C.clone();
  await sleep(30);
  const st2 = await C.status();
  const clRun = spawned.find((s) => s.args.includes('clone'));
  ok(cl.state === 'cloning' && st2.vdbridge.clone.state === 'done' && st2.vdbridge.clone.invite === 'https://vectorapp.io/invite/madeup123', 'clone only: one run, and the invite it printed');
  ok(clRun.args.join(' ').includes('--history 50') && clRun.env.DISCORD_TOKEN === DTOKEN && clRun.env.DISCORD_GUILD_ID === '123456789012345678' && !clRun.args.join(' ').includes(DTOKEN), 'its token and server in its environment, the history asked for in its arguments');
  C.setBridging(true);
  await sleep(10);
  ok((await C.status()).vdbridge.running && spawned.some((s) => s.args.includes('run')), 'clone and bridge: kept running by the host');
  const runC = spawned.filter((s) => s.args.includes('run')).pop().c;
  runC.stderr.emit('data', 'INFO vdbridge: logged in\nWARNING relay: failed with nsec1abcdefghij0123456789 in it\n');
  const blog = (() => { try { return fs.readFileSync(path.join(tmp, 'community', 'vdbridge', 'bridge.log'), 'utf8'); } catch { return ''; } })();
  ok(/WARNING relay: failed/.test(blog) && !/nsec1abc/.test(blog) && /<nsec>/.test(blog), "the bridge's own log is kept beside its store, keys blanked");
  C.setBridging(false);
  await sleep(10);
  ok(!(await C.status()).vdbridge.running && !(await C.status()).vdbridge.bridging, 'and stopped on request');
  ok(events.every(([, f]) => !JSON.stringify(f || {}).includes(KEY) && !JSON.stringify(f || {}).includes(DTOKEN)), 'no key in the host\'s log');
  C.stop();
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { await sleep(20); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
