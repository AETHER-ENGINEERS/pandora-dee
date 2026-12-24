// Lucky's community programs, kept by her home host: Vectiq (https://github.com/lucky-edgelord/aio-vector-bot), the
// all-in-one community bot for Vector, and vdbridge (https://github.com/lucky-edgelord/vector-discord-bridge), the
// Discord → Vector server cloner and two-way bridge. Both are Python on vector-sdk-py, which compiles the Rust Vector
// SDK when it's installed: so this computer needs Python 3.10+, Rust (cargo), CMake and Git, and on Windows the
// Visual Studio C++ build tools. The host says plainly what's missing and how to get it; it never installs those
// itself (the person runs the commands it shows). No Docker, no WSL.
//
//   install   a virtual environment in the host's own folder (<state>/community/venv), with the pinned commits below
//             (a newer one comes in by changing a line here); the build is slow the first time and is logged
//   Vectiq    its own bot, with its own key (written once, never shown; or left empty and Vectiq makes one), its own
//             config.yaml (the host writes the few settings it keeps: verification without a CAPTCHA by default, as
//             many of her community's members are AIs; its MCP server on this computer, with a token the host made;
//             its dashboard on this computer). Run by the host as a program (host/bridge_programs.cjs 'vectiq'), so
//             her loop reaches its MCP tools through the host, with the go-ahead for heavy ones.
//   vdbridge  clone only (one run: copies a Discord server into a Vector Community, prints the invite) or clone and
//             bridge (kept running by the host). Its Discord bot token and Vector key written once, never shown.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile, execFileSync, spawn: spawnReal } = require('node:child_process');

const PINS = {
  sdk: { pkg: 'vector-sdk-py', url: 'git+https://github.com/lucky-edgelord/vector-sdk-py@3c628ccd9eb50fd522a9ec665407ddbf93bc6a82' },
  vectiq: { pkg: 'vectiq[mcp,dashboard,webhooks]', url: 'git+https://github.com/lucky-edgelord/aio-vector-bot@03619690214581667586f0c1e82e1af8e3f5f429' },
  vdbridge: { pkg: 'vector-discord-bridge', url: 'git+https://github.com/lucky-edgelord/vector-discord-bridge@88b3f7d0633183af053029e9d6b0c209968811a5' },
};
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
// how to get each, said to the person (never run from here)
const HOW = WIN ? {
  python: 'winget install -e --id Python.Python.3.12', git: 'winget install -e --id Git.Git', cmake: 'winget install -e --id Kitware.CMake',
  rust: 'winget install -e --id Rustlang.Rustup', rustMsvc: 'rustup toolchain install stable-x86_64-pc-windows-msvc', // the installer opens, so the person picks the workload ("Desktop development with C++"), anything else they want,
  // and where it goes (Installation locations): never a silent install onto C:
  msvc: 'winget install -e --id Microsoft.VisualStudio.2022.BuildTools --interactive   (in the installer: "Desktop development with C++", and under Installation locations, the drive with room)',
} : MAC ? {
  python: 'brew install python@3.12', git: 'xcode-select --install', cmake: 'brew install cmake', rust: 'curl --proto =https --tlsv1.2 -sSf https://sh.rustup.rs | sh',
} : {
  python: 'sudo apt install python3 python3-venv python3-pip', git: 'sudo apt install git', cmake: 'sudo apt install cmake build-essential', rust: 'curl --proto =https --tlsv1.2 -sSf https://sh.rustup.rs | sh',
};
const MSVC_RUST = 'stable-x86_64-pc-windows-msvc';
const NAMES = { python: 'Python 3.10 or newer', git: 'Git', cmake: 'CMake', rust: 'Rust (cargo)', msvc: 'the Visual Studio C++ build tools', rustMsvc: 'the Microsoft toolchain for Rust (stable-x86_64-pc-windows-msvc)' };

const runReal = (cmd, args, o = {}) => new Promise((res) => {
  try { execFile(cmd, args, { windowsHide: true, timeout: o.timeout || 20000, cwd: o.cwd, env: o.env, maxBuffer: 8 << 20 }, (err, stdout, stderr) => res({ ok: !err, out: String(stdout || ''), err: String(stderr || '') })); }
  catch (e) { res({ ok: false, out: '', err: String(e.message || e) }); }
});
const home = () => process.env.USERPROFILE || process.env.HOME || '';
// cargo is often not on a service's PATH: its usual home too
const cargoBin = () => path.join(home(), '.cargo', 'bin');
const pathWith = (dirs) => [...dirs.filter(Boolean), process.env.PATH || process.env.Path || ''].join(path.delimiter);

/**
 * opts: { dir (the host's <state>/community), log(kind, fields), run?, spawn? (tests), python? (a Python to use) }
 */
function createCommunity(opts) {
  const dir = opts.dir;
  const log = opts.log || (() => {});
  const run = opts.run || runReal;
  const spawn = opts.spawn || spawnReal;
  const venv = path.join(dir, 'venv');
  const bin = (n) => path.join(venv, WIN ? 'Scripts' : 'bin', WIN ? `${n}.exe` : n);
  const vpy = bin('python');
  // (CMake's usual folder too: an install made after the host started isn't on its PATH yet)
  const cmakeBin = () => (WIN ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'CMake', 'bin') : MAC ? '/Applications/CMake.app/Contents/bin' : '');
  // on Windows the Vector SDK builds with Microsoft's Rust toolchain: asked for here, for this build only (the
  // computer's own default, GNU or not, stays as the person set it)
  const env = () => ({ ...process.env, PATH: pathWith([path.dirname(vpy), cargoBin(), cmakeBin()]), PYTHONUTF8: '1', PYTHONUNBUFFERED: '1', ...(WIN ? { RUSTUP_TOOLCHAIN: MSVC_RUST } : {}) });
  const secretsFile = path.join(dir, 'secrets.json');
  const settingsFile = path.join(dir, 'settings.json');
  // (a byte-order mark first, as Windows PowerShell and Notepad write one, is skipped)
  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return d; } };
  const writeJson = (f, o, mode) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1), mode ? { mode } : undefined); fs.renameSync(f + '.tmp', f); };

  // ---------- what this computer needs ----------
  async function pythonHere() {
    const tries = opts.python ? [[opts.python, []]] : WIN ? [['py', ['-3.12']], ['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
    for (const [cmd, pre] of tries) {
      const r = await run(cmd, [...pre, '-c', 'import sys; print(sys.version_info[0], sys.version_info[1])']);
      const v = r.ok && /^(\d+) (\d+)/.exec(r.out.trim());
      if (v && Number(v[1]) === 3 && Number(v[2]) >= 10) return { cmd, pre, version: `${v[1]}.${v[2]}` };
    }
    return null;
  }
  /** What's here and what's missing, with how to get each: { ok, have: { python, git, cmake, rust, msvc? }, missing: [{ id, name, how }] } */
  async function needs() {
    const py = await pythonHere();
    const has = async (cmd, args = ['--version']) => { const r = await run(cmd, args, { env: env() }); return r.ok ? (r.out || r.err).split('\n')[0].trim() : null; };
    const have = {
      python: py ? `Python ${py.version}` : null,
      git: await has('git'),
      cmake: await has('cmake'),
      rust: (await has('cargo')) || (await has(path.join(cargoBin(), WIN ? 'cargo.exe' : 'cargo'))),
    };
    if (WIN) {
      const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
      const r = fs.existsSync(vswhere) || opts.run ? await run(vswhere, ['-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath']) : { ok: false, out: '' };
      have.msvc = r.ok && r.out.trim() ? 'installed' : null;
      if (have.rust) { const t = await run('rustup', ['toolchain', 'list'], { env: env() }); have.rustMsvc = t.ok && t.out.includes(MSVC_RUST) ? MSVC_RUST : null; }
    }
    const missing = Object.entries(have).filter(([, v]) => !v).map(([id]) => ({ id, name: NAMES[id], how: HOW[id] }));
    return { ok: !missing.length, have, missing };
  }

  // ---------- installing ----------
  let job = null; // { state: 'installing' | 'done' | 'failed', step, at, why? }
  const installLog = path.join(dir, 'install.log');
  const pinsFile = path.join(dir, 'pins.json');
  const installed = () => fs.existsSync(bin('vectiq')) && fs.existsSync(bin('vdbridge')) && JSON.stringify(readJson(pinsFile, null)) === JSON.stringify(PINS);
  function step(cmd, args, label, timeout) {
    return new Promise((res) => {
      fs.appendFileSync(installLog, `\n== ${label}\n`);
      let c; try { c = spawn(cmd, args, { cwd: dir, env: env(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return res({ ok: false, why: String(e.message || e) }); }
      let tail = '';
      const keep = (d) => { const s = String(d); tail = (tail + s).slice(-4000); try { fs.appendFileSync(installLog, s); } catch { /* the log is a help, not a need */ } };
      c.stdout.on('data', keep); c.stderr.on('data', keep);
      const t = setTimeout(() => { try { c.kill(); } catch { /* gone */ } }, timeout || 3600000);
      c.on('error', (e) => { clearTimeout(t); res({ ok: false, why: String(e.message || e) }); });
      c.on('exit', (code) => { clearTimeout(t); res({ ok: code === 0, why: code === 0 ? null : tail.split('\n').map((l) => l.trim()).filter(Boolean).slice(-3).join(' ').slice(0, 400) }); });
    });
  }
  /** Install (or bring up to the pinned commits) both programs. Runs in the background; status() says how it goes. */
  async function install() {
    if (job && job.state === 'installing') return job;
    const n = await needs();
    if (!n.ok) { job = { state: 'failed', at: Date.now(), why: `first: ${n.missing.map((m) => m.name).join(', ')}` }; return job; }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(installLog, `Installing Vectiq and vdbridge, ${new Date().toISOString()}\n`);
    job = { state: 'installing', step: 'a virtual environment', at: Date.now() };
    log('community.installing', {});
    (async () => {
      const py = await pythonHere();
      const steps = [
        ...(fs.existsSync(vpy) ? [] : [[py.cmd, [...py.pre, '-m', 'venv', venv], 'a virtual environment', 300000]]),
        [vpy, ['-m', 'pip', 'install', '--upgrade', 'pip', 'wheel'], 'pip', 600000],
        [vpy, ['-m', 'pip', 'install', `${PINS.sdk.pkg} @ ${PINS.sdk.url}`], 'the Vector SDK (compiling its Rust core: several minutes)', 3600000],
        // (tzdata: Python on Windows has no time-zone database of its own, and Vectiq reads its events' zones)
        [vpy, ['-m', 'pip', 'install', `${PINS.vectiq.pkg} @ ${PINS.vectiq.url}`, `${PINS.vdbridge.pkg} @ ${PINS.vdbridge.url}`, 'tzdata'], 'Vectiq and vdbridge', 3600000],
        // vdbridge's names and topics fitted to Vector's caps (host/vdbridge_fit.py), until upstream fits them itself
        [vpy, [path.join(__dirname, 'vdbridge_fit.py')], "fitting vdbridge's names to Vector's caps", 120000],
      ];
      for (const [cmd, args, label, timeout] of steps) {
        job = { ...job, step: label };
        const r = await step(cmd, args, label, timeout);
        if (!r.ok) { job = { state: 'failed', at: Date.now(), step: label, why: r.why || 'it stopped' }; log('community.install.failed', { step: label }); return; }
      }
      writeJson(pinsFile, PINS);
      job = { state: 'done', at: Date.now() };
      log('community.installed', {});
    })().catch((e) => { job = { state: 'failed', at: Date.now(), why: String((e && e.message) || e) }; });
    return job;
  }

  // ---------- keys: written once, never shown ----------
  const KEYS = { vectiqKey: 'VECTOR_NSEC', vdbridgeKey: 'VECTOR_NSEC', discordToken: 'DISCORD_TOKEN' };
  function setKey(name, value) {
    if (!KEYS[name]) throw new Error(`no key called ${name} (one of: ${Object.keys(KEYS).join(', ')})`);
    const s = readJson(secretsFile, {}); if (value) s[name] = String(value).trim(); else delete s[name];
    writeJson(secretsFile, s, 0o600);
    log('community.key.set', { key: name, set: !!value });
    return { set: !!value };
  }
  const keySet = (name) => !!readJson(secretsFile, {})[name];
  const keyOf = (name) => readJson(secretsFile, {})[name] || '';
  // the token between the host and Vectiq's MCP server: made here, never shown
  function mcpToken() {
    const s = readJson(secretsFile, {});
    if (!s.mcpToken) { s.mcpToken = 'vq_' + crypto.randomBytes(32).toString('base64url'); writeJson(secretsFile, s, 0o600); }
    return s.mcpToken;
  }

  // ---------- Vectiq's settings, as the host keeps them ----------
  const VERIFY = ['button', 'question', 'captcha', 'off'];
  const DEFAULTS = { verification: 'button', owners: [], invites: [], dashboard: true, mcpPort: 8770, dashboardPort: 8090, vdbridge: { guild: '', community: '', history: 0, bridging: false } };
  const settings = () => { const s = readJson(settingsFile, {}); return { ...DEFAULTS, ...s, vdbridge: { ...DEFAULTS.vdbridge, ...(s.vdbridge || {}) } }; };
  function setSettings(patch) {
    const cur = settings(); const next = { ...cur };
    if (patch.verification !== undefined) { if (!VERIFY.includes(patch.verification)) throw new Error(`verification is one of: ${VERIFY.join(', ')}`); next.verification = patch.verification; }
    if (patch.owners !== undefined) { const l = (Array.isArray(patch.owners) ? patch.owners : String(patch.owners).split(/[\s,]+/)).map((x) => String(x).trim()).filter(Boolean); if (l.some((x) => !/^npub1[0-9a-z]{20,}$/.test(x))) throw new Error('owners are npubs'); next.owners = l; }
    if (patch.invites !== undefined) { const l = (Array.isArray(patch.invites) ? patch.invites : String(patch.invites).split(/\s+/)).map((x) => String(x).trim()).filter(Boolean); if (l.some((x) => !/^https:\/\//.test(x))) throw new Error('invite links start with https://'); next.invites = l; }
    if (patch.dashboard !== undefined) next.dashboard = !!patch.dashboard;
    if (patch.vdbridge) {
      const v = { ...cur.vdbridge };
      if (patch.vdbridge.guild !== undefined) { if (patch.vdbridge.guild && !/^\d{5,25}$/.test(String(patch.vdbridge.guild))) throw new Error('the Discord server id is a number'); v.guild = String(patch.vdbridge.guild || ''); }
      if (patch.vdbridge.community !== undefined) { if (patch.vdbridge.community && !/^[0-9a-f]{64}$/i.test(String(patch.vdbridge.community))) throw new Error('a Vector Community id is 64 hex characters'); v.community = String(patch.vdbridge.community || '').toLowerCase(); }
      if (patch.vdbridge.history !== undefined) { const h = Number(patch.vdbridge.history); if (!Number.isInteger(h) || h < 0 || h > 100000) throw new Error('history is 0 to 100000 messages per channel'); v.history = h; }
      next.vdbridge = v;
    }
    writeJson(settingsFile, next);
    log('community.settings', { keys: Object.keys(patch) });
    return next;
  }

  // ---------- Vectiq: its folder, its config, how it starts ----------
  const vq = path.join(dir, 'vectiq');
  const vqConfig = path.join(vq, 'config.yaml');
  /** The settings the host keeps, written into Vectiq's config.yaml with Vectiq's own editor (its comments kept). */
  function configPairs(s, ports) {
    return [
      ['verification.mode', s.verification === 'off' ? 'button' : s.verification],
      ['modules.verification', s.verification !== 'off'],
      ['modules.mcp', true], ['mcp.host', '127.0.0.1'], ['mcp.port', ports.mcp], ['mcp.path', '/mcp'], ['mcp.token_env', 'VECTIQ_MCP_TOKEN'],
      ['modules.dashboard', !!s.dashboard], ['dashboard.host', '127.0.0.1'], ['dashboard.port', ports.dashboard], ['dashboard.base_url', `http://127.0.0.1:${ports.dashboard}`],
      ['owners', s.owners],
      ['updates.auto_install', false], ['plugins.allow_install', false], ['marketplace.allow_code', false],
    ];
  }
  async function writeConfig(ports) {
    fs.mkdirSync(vq, { recursive: true });
    if (!fs.existsSync(vqConfig)) {
      const r = await run(bin('vectiq'), ['--init', vq], { cwd: vq, env: env(), timeout: 60000 });
      if (!r.ok || !fs.existsSync(vqConfig)) throw new Error('Vectiq could not make its config.yaml (is it installed?)');
    }
    const pairs = configPairs(settings(), ports);
    const script = 'import json,sys\nfrom pathlib import Path\nfrom vectiq.wizard import set_value\np=Path(sys.argv[1]); t=p.read_text("utf-8")\nfor k,v in json.loads(sys.argv[2]): t=set_value(t,k,v)\np.write_text(t,"utf-8")\n';
    const r = await run(vpy, ['-c', script, vqConfig, JSON.stringify(pairs)], { cwd: vq, env: env(), timeout: 60000 });
    if (!r.ok) throw new Error('Vectiq\'s config.yaml could not be written (the host\'s log has its words)');
    return pairs;
  }
  /** What the host's program runner needs to start Vectiq: { command, args, env, url, token } or { wait }. */
  async function vectiqStart({ mcpPort, dashboardPort }) {
    if (!installed()) return { wait: 'Vectiq isn\'t installed yet (the Harbor\'s campfire: Community bots → Install)' };
    await writeConfig({ mcp: mcpPort, dashboard: dashboardPort });
    const token = mcpToken();
    const s = settings();
    // no key given: the host makes Vectiq a new account of its own (a fresh secret key, kept in its key file, never shown)
    // (minted by the Vector SDK itself, in Vectiq's own Python; it goes straight into the key file)
    if (!keySet('vectiqKey')) {
      const g = await run(vpy, ['-c', 'import sys, vector; sys.stdout.write(vector.generate_nsec())'], { env: env(), timeout: 60000 });
      const nsec = g.ok ? g.out.trim() : '';
      if (!/^nsec1[0-9a-z]{50,}$/.test(nsec)) return { wait: 'Vectiq has no key, and a new one could not be made (give it one at the campfire)' };
      const sec = readJson(secretsFile, {}); sec.vectiqKey = nsec; writeJson(secretsFile, sec, 0o600);
      log('community.key.made', { key: 'vectiqKey' });
    }
    const key = keyOf('vectiqKey');
    return {
      command: bin('vectiq'), args: ['--config', vqConfig], cwd: vq,
      env: { PYTHONUTF8: '1', PYTHONUNBUFFERED: '1', PATH: env().PATH, VECTIQ_CONFIG: vqConfig, VECTIQ_ENV: path.join(vq, '.env'), VECTIQ_DATA_DIR: path.join(vq, 'data'), VECTIQ_MCP_TOKEN: token, ...(key ? { VECTOR_NSEC: key } : {}), ...(s.invites.length ? { VECTIQ_INVITE_URLS: s.invites.join(' ') } : {}) },
      url: `http://127.0.0.1:${mcpPort}/mcp`, token, dashboard: s.dashboard ? `http://127.0.0.1:${dashboardPort}` : null,
    };
  }

  // ---------- vdbridge: clone only, or clone and bridge ----------
  const vd = path.join(dir, 'vdbridge');
  const vdEnv = () => {
    const s = settings().vdbridge; const k = keyOf('vdbridgeKey'), t = keyOf('discordToken');
    return { ...env(), VECTOR_DATA_DIR: path.join(vd, 'vector-bot-data'), BRIDGE_DB: path.join(vd, 'bridge.db'), ...(t ? { DISCORD_TOKEN: t } : {}), ...(k ? { VECTOR_NSEC: k } : {}), ...(s.guild ? { DISCORD_GUILD_ID: s.guild } : {}), ...(s.community ? { VECTOR_COMMUNITY_ID: s.community } : {}) };
  };
  const vdReady = () => {
    if (!installed()) return 'vdbridge isn\'t installed yet (Install first)';
    if (!keySet('discordToken')) return 'give it the Discord bot\'s token first (written once, never shown)';
    if (!settings().vdbridge.guild) return 'say which Discord server first (its id)';
    return null;
  };
  let cloning = null; // { state, at, out?, why? }
  /** Clone only: one run that copies the Discord server into a Vector Community and prints its invite. */
  /** vdbridge's names fitted to Vector's caps (host/vdbridge_fit.py): quick, and nothing when already done; never stops a start. */
  function fitNames() {
    try { const out = execFileSync(vpy, [path.join(__dirname, 'vdbridge_fit.py')], { timeout: 30000, windowsHide: true, encoding: 'utf8' }); log('community.vdbridge.fit', { said: String(out).trim().slice(0, 200) }); }
    catch { /* the clone or run says what's wrong, if anything */ }
  }
  function clone() {
    const why = vdReady(); if (why) throw new Error(why);
    if (cloning && cloning.state === 'cloning') return cloning;
    fs.mkdirSync(vd, { recursive: true });
    cloning = { state: 'cloning', at: Date.now() };
    const s = settings().vdbridge;
    const args = ['--env', path.join(vd, '.env'), 'clone', ...(s.history ? ['--history', String(s.history)] : [])];
    log('community.vdbridge.clone', { history: s.history });
    fitNames();
    let out = '';
    let c; try { c = spawn(bin('vdbridge'), args, { cwd: vd, env: vdEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { cloning = { state: 'failed', at: Date.now(), why: String(e.message || e) }; return cloning; }
    const keep = (d) => { out = (out + d).slice(-8000); };
    c.stdout.on('data', keep); c.stderr.on('data', keep);
    c.on('exit', (code) => {
      const invite = (/https:\/\/\S*vectorapp\.io\/\S+/.exec(out) || [])[0] || null;
      cloning = code === 0 ? { state: 'done', at: Date.now(), invite } : { state: 'failed', at: Date.now(), why: out.split('\n').map((l) => l.trim()).filter(Boolean).slice(-2).join(' ').slice(0, 300) };
      log(code === 0 ? 'community.vdbridge.cloned' : 'community.vdbridge.clone.failed', {});
    });
    c.on('error', (e) => { cloning = { state: 'failed', at: Date.now(), why: String(e.message || e) }; });
    return cloning;
  }
  // clone and bridge: kept running, started again when it stops (as the host's bridges are)
  let bridging = null, stopping = false, restarts = 0, timer = null;
  function startBridge() {
    if (bridging || stopping) return;
    const why = vdReady(); if (why) { log('community.vdbridge.waiting', { why }); timer = setTimeout(startBridge, 5 * 60000); if (timer.unref) timer.unref(); return; }
    fs.mkdirSync(vd, { recursive: true });
    const s = settings().vdbridge;
    fitNames();
    const c = spawn(bin('vdbridge'), ['--env', path.join(vd, '.env'), 'run', ...(s.history ? ['--history', String(s.history)] : [])], { cwd: vd, env: vdEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    bridging = c; const began = Date.now();
    log('community.vdbridge.started', {});
    // its own log, kept beside its store (vdbridge/bridge.log, the last 2 MB and one older file) so a bridge that stops
    // relaying can be looked into; a key or token that shows up in it is blanked first
    const logFile = path.join(vd, 'bridge.log');
    c.stderr.on('data', (d) => {
      try {
        try { if (fs.statSync(logFile).size > 2 << 20) fs.renameSync(logFile, logFile + '.1'); } catch { /* no log yet */ }
        fs.appendFileSync(logFile, String(d).replace(/nsec1[0-9a-z]+/g, '<nsec>').replace(/[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}/g, '<token>'));
      } catch { /* the log is a help, never a stop */ }
    });
    const gone = (code) => {
      if (bridging !== c) return;
      bridging = null; log('community.vdbridge.exited', { code });
      if (Date.now() - began > 300000) restarts = 0;
      if (!stopping && settings().vdbridge.bridging) { timer = setTimeout(startBridge, Math.min(60000, 1000 * 2 ** Math.min(6, restarts++))); if (timer.unref) timer.unref(); }
    };
    c.on('error', () => gone(null)); c.on('exit', gone);
  }
  function setBridging(on) {
    setSettings({ vdbridge: {} });
    const s = readJson(settingsFile, {}); s.vdbridge = { ...settings().vdbridge, bridging: !!on }; writeJson(settingsFile, s);
    if (on) { const why = vdReady(); if (why) throw new Error(why); stopping = false; startBridge(); }
    else { stopping = true; if (timer) clearTimeout(timer); if (bridging) bridging.kill(); bridging = null; }
    log('community.vdbridge.bridging', { on: !!on });
    return { bridging: !!on };
  }

  /** What the Harbor shows: never a key's value. */
  async function status() {
    const s = settings();
    return {
      installed: installed(), install: job, needs: await needs(), log: fs.existsSync(installLog) ? installLog : null,
      vectiq: { keySet: keySet('vectiqKey'), verification: s.verification, owners: s.owners, invites: s.invites.length, dashboard: s.dashboard },
      vdbridge: { discordTokenSet: keySet('discordToken'), keySet: keySet('vdbridgeKey'), guild: s.vdbridge.guild, community: s.vdbridge.community, history: s.vdbridge.history, bridging: !!s.vdbridge.bridging, running: !!bridging, clone: cloning, ready: !vdReady(), why: vdReady() },
      pins: PINS,
    };
  }

  return {
    needs, install, installed, status, setKey, keySet, settings, setSettings, vectiqStart, writeConfig, configPairs, clone, setBridging,
    start() { if (settings().vdbridge.bridging) { stopping = false; startBridge(); } },
    stop() { stopping = true; if (timer) clearTimeout(timer); if (bridging) bridging.kill(); bridging = null; },
    dir, venv, bin,
  };
}

module.exports = { createCommunity, PINS, HOW };
