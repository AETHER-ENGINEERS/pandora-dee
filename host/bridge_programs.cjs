// Her bridges as programs the host runs itself, on Windows as on Linux and macOS: set up a bridge with
// { program: 'vector' } or { program: 'discord' } (the settings page, or the Harbor's campfire) and the host finds
// what it needs, starts it as its child on a free local port, and keeps it running (host/bridges.cjs).
//
//   vector   her Vector bridge on Lucky's vector-sdk-js (host/vector_bridge.cjs): Node only. The SDK is installed by
//            the host the first time (npm, the exact version pinned below), into her bridge's own folder.
//            The old way (pandora-vector/: Vector's Rust vector-agent behind jade_vector_bridge.py) stays for anyone
//            using it: a bridge given its own command or address is run or reached as before.
//   discord  her Discord bridge (pandora-discord/jade_discord_bridge.py, discord.py): Python found on PATH
//            (py -3 or python on Windows, python3 elsewhere; or the bridge's `python`). Its packages are installed once,
//            by hand: python -m pip install -r pandora-discord/requirements.txt (host/README.md). Until then the host
//            says so in its log and doesn't start it.
//
// Keys: the bridge's key (her Vector nsec, her Discord bot token) is the write-only key of the settings page and the
// Harbor, handed to the child in its environment; or her own key file (`keyFile`: where she keeps her nsec, or her
// bot token); or, for Vector, a key the bridge makes on its first run in its own folder. The token between the host and the child is made here, in that folder.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { execFile, spawn } = require('node:child_process');

const VECTOR_SDK = { name: 'vector-sdk-js', version: '0.1.0' }; // pinned: a newer SDK comes in by changing this line
const REPO = path.join(__dirname, '..');
const PROGRAMS = ['vector', 'discord', 'vectiq'];

function freePort(prefer) {
  const tryPort = (p) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(null)); s.listen(p, '127.0.0.1', () => { const got = s.address().port; s.close(() => res(got)); }); });
  return (prefer ? tryPort(prefer) : Promise.resolve(null)).then((p) => p || tryPort(0));
}
function tokenIn(dir) {
  const f = path.join(dir, 'token');
  try { const t = fs.readFileSync(f, 'utf8').trim(); if (t) return t; } catch { /* made below */ }
  fs.mkdirSync(dir, { recursive: true });
  const t = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(f, t + '\n', { mode: 0o600 });
  return t;
}
const run = (cmd, args, o = {}) => new Promise((res) => execFile(cmd, args, { windowsHide: true, timeout: o.timeout || 20000, cwd: o.cwd, env: o.env }, (err, stdout, stderr) => res({ ok: !err, code: err ? err.code : 0, out: String(stdout || ''), err: String(stderr || '') })));

/** npm, run with the very Node running the host (no .cmd shims, no shell). */
function npmCommand() {
  const dir = path.dirname(process.execPath);
  for (const c of [path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]) if (fs.existsSync(c)) return { cmd: process.execPath, pre: [c] };
  return { cmd: process.platform === 'win32' ? 'npm.cmd' : 'npm', pre: [], shell: process.platform === 'win32' };
}

/** vector-sdk-js, installed once into <dir>/node_modules at the pinned version. */
async function ensureSdk(dir, log) {
  const pkg = path.join(dir, 'node_modules', VECTOR_SDK.name, 'package.json');
  try { if (JSON.parse(fs.readFileSync(pkg, 'utf8')).version === VECTOR_SDK.version) return { ok: true }; } catch { /* install below */ }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'her-vector-bridge-sdk', private: true, description: 'vector-sdk-js for her Vector bridge, installed by her home host', dependencies: { [VECTOR_SDK.name]: VECTOR_SDK.version } }, null, 1));
  log('bridge.sdk.installing', { bridge: 'vector', sdk: `${VECTOR_SDK.name}@${VECTOR_SDK.version}` });
  const npm = npmCommand();
  const r = await new Promise((res) => {
    const c = spawn(npm.cmd, [...npm.pre, 'install', '--omit=dev', '--no-audit', '--no-fund', '--save-exact'], { cwd: dir, windowsHide: true, shell: !!npm.shell, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; c.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    c.on('error', (e) => res({ ok: false, err: e.message })); c.on('exit', (code) => res({ ok: code === 0, err }));
  });
  log(r.ok ? 'bridge.sdk.installed' : 'bridge.sdk.failed', { bridge: 'vector', sdk: `${VECTOR_SDK.name}@${VECTOR_SDK.version}`, ...(r.ok ? {} : { why: String(r.err).split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) }) });
  return r;
}

/** Python that can run her Discord bridge: its own `python`, else what's on PATH. */
async function findPython(want) {
  const tries = want ? [[want, []]] : process.platform === 'win32' ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of tries) {
    const r = await run(cmd, [...pre, '-c', 'import sys; print(sys.version_info[0], sys.version_info[1])']);
    const v = r.ok && /^(\d+) (\d+)/.exec(r.out.trim());
    if (v && Number(v[1]) === 3 && Number(v[2]) >= 9) return { cmd, pre };
  }
  return null;
}

/**
 * A bridge config with `program` → the same config, ready for createBridgeLink: `prepare()` fills in command, args,
 * url and token before each start (a free port, the SDK, Python), or says why it can't start yet.
 *   cfg: { name, program, key?, keyFile?, python?, port?, args?, env? }; ctx: { dir (her bridges' folder), log }
 */
function programBridge(cfg, ctx) {
  const log = ctx.log || (() => {});
  const dir = path.join(ctx.dir, cfg.name);
  const out = { ...cfg, url: null, command: null, args: [], env: { ...(cfg.env || {}) }, token: null, program: cfg.program, listens: cfg.program !== 'vectiq' };
  let port = Number(cfg.port) || null;
  out.prepare = async () => {
    fs.mkdirSync(dir, { recursive: true });
    out.token = tokenIn(dir);
    port = await freePort(port);
    out.url = `http://127.0.0.1:${port}/mcp`;
    if (cfg.program === 'vector') {
      const sdk = path.join(dir, 'sdk');
      if (!(await ensureSdk(sdk, log)).ok) return { wait: 'vector-sdk-js could not be installed (npm; the host\'s log says why)', retryMs: 10 * 60000 };
      out.command = process.execPath;
      out.args = [path.join(__dirname, 'vector_bridge.cjs'), '--home', dir, '--port', String(port), '--host', '127.0.0.1', '--sdk', sdk, ...(cfg.keyFile ? ['--nsec-file', String(cfg.keyFile)] : []), ...(cfg.args || [])];
      out.env = { ...(cfg.env || {}), ...(cfg.key ? { VECTOR_NSEC: cfg.key } : {}) };
      return { ok: true };
    }
    if (cfg.program === 'discord') {
      const py = await findPython(cfg.python);
      if (!py) return { wait: 'no Python 3.9 or newer on PATH (python.org; or set the bridge\'s python)', retryMs: 10 * 60000 };
      const script = path.join(REPO, 'pandora-discord', 'jade_discord_bridge.py');
      if (!fs.existsSync(script)) return { wait: 'pandora-discord/jade_discord_bridge.py isn\'t beside the host', retryMs: 60 * 60000 };
      const has = await run(py.cmd, [...py.pre, '-c', 'import discord']);
      if (!has.ok) return { wait: `discord.py isn't installed for that Python: ${[py.cmd, ...py.pre].join(' ')} -m pip install -r "${path.join(REPO, 'pandora-discord', 'requirements.txt')}"`, retryMs: 5 * 60000 };
      out.command = py.cmd;
      out.args = [...py.pre, script, '--host', '127.0.0.1', '--port', String(port), ...(cfg.keyFile ? ['--bot-token-file', String(cfg.keyFile)] : []), ...(cfg.args || [])];
      out.env = { ...(cfg.env || {}), JADE_DISCORD_HOME: dir, PYTHONUTF8: '1', PYTHONUNBUFFERED: '1', ...(cfg.key ? { DISCORD_BOT_TOKEN: cfg.key } : {}) };
      return { ok: true };
    }
    if (cfg.program === 'vectiq') {
      // Lucky's community bot (host/community.cjs): its MCP server on this port, its dashboard on another; it has no
      // messages for her (it answers in its communities itself), so the host never reads any from it
      if (!ctx.community) return { wait: 'Vectiq is kept by the community programs of the host, which are not here', retryMs: 60 * 60000 };
      const dash = await freePort(Number(cfg.dashboardPort) || 8090);
      const r = await ctx.community.vectiqStart({ mcpPort: port, dashboardPort: dash });
      if (r.wait) return { wait: r.wait, retryMs: 5 * 60000 };
      Object.assign(out, { command: r.command, args: r.args, env: r.env, cwd: r.cwd, url: r.url, token: r.token, dashboard: r.dashboard });
      return { ok: true };
    }
    return { wait: `no program called ${cfg.program} (one of: ${PROGRAMS.join(', ')})`, retryMs: 60 * 60000 };
  };
  return out;
}

module.exports = { programBridge, ensureSdk, findPython, freePort, VECTOR_SDK, PROGRAMS };
