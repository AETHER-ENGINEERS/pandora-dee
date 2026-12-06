// Pandora Dee's home host: her vault as a real folder on one computer, reached by her Atelier from any device on the
// home network or the tailnet. A first, synthetic-tested step towards the Atelier as a host plus clients.
//
// What it does:
//   - holds the home folder (`root`), the vault's `/`. It answers the same disk* calls the desktop app's preload and the
//     Android app answer (desktop/disk_host.cjs does the work), so app/modules/vfs_disk.js runs unchanged in a browser
//     opened on the host's address: the page gets them from host/bridge.js, synchronously, over the network;
//   - runs tools on the host itself, in the home folder: a real shell (host_shell), offered to the page as an MCP
//     server at /mcp, which the Atelier already knows how to use;
//   - lets in only paired devices. A device pairs once with a short PIN shown on the host, and gets its own token
//     (kept here only as its SHA-256). Without a token nothing but the hello and pairing answer;
//   - lets one page at a time write the vault (the writer), so two open windows can't overwrite each other's files.
//     Others can still read;
//   - keeps each device's own settings apart, and a log of what was done (pairings, tool calls, refusals).
//
// What it doesn't do yet (see host/README.md): chats, schedules and settings still live in each browser, and turns
// still run in the page. Those move to the host in later steps.

'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createDiskHost } = require('../desktop/disk_host.cjs');
const { createNap } = require('./nap.cjs');
const { createWallet } = require('./wallet.cjs');
const { hostFetch, renderPage, looksLikeShell, tool: hostFetchTool } = require('./host_fetch.cjs');
const { createSettings } = require('./settings.cjs');
const { createQueue } = require('./queue.cjs');
const { createRedactor } = require('./redact.cjs');
const { createRuntime } = require('./runtime.cjs');
const { requestPlace, mayChange } = require('./places.cjs');
const { createModels } = require('./models.cjs');
const separate = require('./separate.cjs');
const { createHarbor } = require('./harbor.cjs');
const { ownAddresses, namedStore, tailnetHere } = require('./addresses.cjs');
const backup = require('./backup.cjs');
const { createState } = require('./state.cjs');
const { createLoop } = require('./loop.cjs');
const { createSteer } = require('./steer.cjs');
const { createMcp } = require('./mcp_client.cjs');
const { createEngines } = require('./engines.cjs');
const { createAtelierTools } = require('./atelier_tools.cjs');
const { createJournal } = require('./journal.cjs');
const { createVaultApi, TEXT_MAX } = require('./vault_api.cjs');
const { createTemplates } = require('./templates.cjs');
const { createNotesImport, MAX_ALL: NOTES_IMPORT_MAX } = require('./notes_import.cjs');
const { createAttach } = require('./attach.cjs');
const { createHerTools } = require('./her_tools.cjs');
const { createModelRouter } = require('./model_router.cjs');
const { createEmbeddings } = require('./embeddings.cjs');
const { createBridgeTools } = require('./bridge_tools.cjs');
const { programBridge } = require('./bridge_programs.cjs');
const { createCommunity } = require('./community.cjs');
const { createPeople } = require('./people.cjs');
const { createDevices } = require('./devices.cjs');
const { createHostBrowser } = require('./browser.cjs');
const { Cron } = require('./cron.cjs');

const VERSION = '0.1.0';
const PIN_MS = 10 * 60 * 1000;       // a PIN lasts ten minutes, and works once
const LOCK_AFTER = 5;                // wrong PINs in a row before pairing rests
const LOCK_MS = 5 * 60 * 1000;
const WRITER_MS = 30 * 1000;         // a writer page silent this long gives up the vault to the next
const DISK_BODY_MAX = 16 * 1048576;  // a disk call's body: a 3 MB piece, base64, with room to spare
const SHELL_OUT_MAX = 1048576;
const IMPORT_MAX = 1024 * 1048576;   // a backup file, whole (a big vault with its chats)
// her Atelier's settings that the host uses, as a window may change them: each with its default (as her Atelier's) and
// its check (→ the value to keep, or undefined)
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
// her router's list: up to 20 entries, each { prov, model, note } of short texts (model needed)
const routerList = (v) => {
  if (!Array.isArray(v) || v.length > 20) return undefined;
  const out = [];
  for (const o of v) {
    if (!o || typeof o !== 'object') return undefined;
    const e = {}; for (const k of ['prov', 'model', 'note']) { const x = o[k] === undefined ? '' : o[k]; if (typeof x !== 'string' || x.length > (k === 'note' ? 300 : 100)) return undefined; e[k] = x.trim(); }
    if (!e.model) return undefined; out.push(e);
  }
  return out;
};
const HER_SETTINGS = {
  journalOn: { dflt: false, check: bool, says: 'true or false' },
  storyOn: { dflt: false, check: bool, says: 'true or false' },
  toolRouter: { dflt: 'off', check: (v) => (['off', 'auto', 'on'].includes(v) ? v : undefined), says: 'off, auto or on' },
  embedOn: { dflt: true, check: bool, says: 'true or false' },
  embedModel: { dflt: 'nomic-embed-text', check: (v) => (typeof v === 'string' && /^[A-Za-z0-9._:/-]{1,100}$/.test(v.trim()) ? v.trim() : undefined), says: 'a model\u2019s name, like nomic-embed-text' },
  embedHost: { dflt: '', check: (v) => { if (v === '') return ''; try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.href.replace(/\/+$/, '') : undefined; } catch { return undefined; } }, says: 'an http or https address, or empty for her usual one' },
  compactAuto: { dflt: true, check: bool, says: 'true or false' },
  compactPct: { dflt: 85, check: (v) => (Number.isInteger(v) && v >= 50 && v <= 95 ? v : undefined), says: 'a whole number from 50 to 95' },
  engine: { dflt: 'auto', check: (v) => (['auto', 'js', 'wasm'].includes(v) ? v : undefined), says: 'auto, js or wasm' },
  // her Atelier's newest switches (Jade Vault 2.24 to 2.26), each off until switched on: her tools in her loop here too
  knowledgeOn: { dflt: false, check: bool, says: 'true or false' },
  lispOn: { dflt: false, check: bool, says: 'true or false' },
  autonomyOn: { dflt: false, check: bool, says: 'true or false' },
  vaultLociOn: { dflt: false, check: bool, says: 'true or false' },
  // her model router (Jade Vault 2.23, host/model_router.cjs): off until switched on; her list is "provider | model |
  // note" entries; her decision model is her router decider, else her Ollaya model
  routerOn: { dflt: false, check: bool, says: 'true or false' },
  routerModels: { dflt: [], check: routerList, says: 'a list of up to 20 { prov, model, note }, each a short text' },
  routerDecider: { dflt: '', check: (v) => (typeof v === 'string' && /^[A-Za-z0-9._:/-]{0,100}$/.test(v.trim()) ? v.trim() : undefined), says: 'a model’s name, or empty for her Ollaya model' },
  routerMin: { dflt: 0, check: (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : undefined), says: 'a number from 0 to 1' },
  ollayaModel: { dflt: '', check: (v) => (typeof v === 'string' && /^[A-Za-z0-9._:/-]{0,100}$/.test(v.trim()) ? v.trim() : undefined), says: 'a model’s name, like laya' },
  ollayaHost: { dflt: '', check: (v) => { if (v === '') return ''; try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.href.replace(/\/+$/, '') : undefined; } catch { return undefined; } }, says: 'an http or https address, or empty for http://localhost:11435' },
};
const WRITES = new Set(['put', 'mkdir', 'del', 'move', 'touch', 'clear', 'useShared']);

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const now = () => Date.now();

/** The shell host_shell runs: the one asked for, else Git Bash on Windows (cmd.exe without it), else bash, else sh. */
function findShell(asked) {
  if (asked) return asked;
  if (process.platform === 'win32') {
    for (const p of [process.env.PANDORA_HOST_BASH, 'C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe']) if (p && fs.existsSync(p)) return p;
    return process.env.ComSpec || 'cmd.exe';
  }
  for (const p of ['/bin/bash', '/usr/bin/bash', '/bin/sh']) if (fs.existsSync(p)) return p;
  return 'sh';
}
const shellArgs = (shell, command) => (/cmd(\.exe)?$/i.test(shell) ? ['/d', '/s', '/c', command] : ['-c', command]);

/** The host's PIN: one at a time, shown on the host itself, good once for ten minutes, resting after five wrong tries. */
function createPins(event) {
  let pin = null; // { code, until }
  let wrong = 0, lockedUntil = 0;
  return {
    newPin() {
      pin = { code: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), until: now() + PIN_MS };
      event('pin.new');
      return pin.code;
    },
    /** { ok: true } and the PIN is used up, or { status, body } saying why not. */
    take(code) {
      if (now() < lockedUntil) return { status: 429, body: { error: 'Pairing is resting after too many wrong PINs. Try again in a few minutes.' } };
      const good = pin && now() < pin.until && typeof code === 'string' && code.length === pin.code.length && crypto.timingSafeEqual(Buffer.from(code), Buffer.from(pin.code));
      if (!good) {
        wrong++;
        if (wrong >= LOCK_AFTER) { lockedUntil = now() + LOCK_MS; wrong = 0; pin = null; event('pair.locked'); }
        event('pair.refused');
        return { status: 401, body: { error: 'That PIN is not the one the host is showing, or it has expired.' } };
      }
      wrong = 0; pin = null; // a PIN works once
      return { ok: true };
    },
  };
}

/**
 * One resident: her home folder, her own state folder (devices, log, settings, switches, keys, queue, models, the
 * Atelier's things), her own writer, nap and runtime. Nothing here reaches another resident's.
 *
 * opts: { root, state?, id?, name?, shell?, hostShell?, napGraceMs?, bridgeLeaseMs?, writerMs? }
 *   root       the home folder: the vault's "/"
 *   state      where the host keeps her records; default "<root> (host)", beside the home, not in it
 *   id, name   how the host knows her (`/r/<id>/…`), and what clients show
 *   shell      the program host_shell runs
 *   hostShell  false: no host_shell for her. The shell runs as the host's own account, so it is not walled off from
 *              the other residents' homes; a resident made from a client starts without it
 * shared: { pins, say, trustNets, page }, from the host
 */
function createResident(opts, shared) {
  const disk = createDiskHost(opts.root);
  const root = disk.root;
  const stateDir = path.resolve(opts.state || path.join(path.dirname(root), path.basename(root) + ' (host)'));
  fs.mkdirSync(stateDir, { recursive: true });
  const id = opts.id || 'home';
  // her own page (a resident who isn't Pandora has her own: Jade's is her Jade Vault page), else the host's
  const pageOf = opts.page ? path.resolve(opts.page) : shared.page ? path.resolve(shared.page) : null;
  const displayName = opts.name || id;
  let hostShell = opts.hostShell !== false;
  const devFile = path.join(stateDir, 'devices.json');
  const logFile = path.join(stateDir, 'events.jsonl');
  const shell = findShell(opts.shell);
  const say = (m) => shared.say(shared.many() ? `[${displayName}] ${m}` : m);
  const writerMs = Number(opts.writerMs) > 0 ? Number(opts.writerMs) : WRITER_MS;
  // more address ranges the person counts as the house's own network (--trust), beyond the usual private ones
  const trustNets = shared.trustNets;

  // ---------- devices and pairing ----------
  let devices = [];
  try { devices = JSON.parse(fs.readFileSync(devFile, 'utf8')); } catch { devices = []; }
  const saveDevices = () => { const t = devFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(devices, null, 1)); fs.renameSync(t, devFile); };
  function event(kind, fields = {}) {
    try { fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), kind, ...fields }) + '\n'); } catch { /* the log never stops the work */ }
  }
  // what happened, contents included: what went to which model and what came back, bridge messages in and out, what was
  // stopped. Kept on the host, for the person to look at (the settings page shows it); never sent anywhere.
  const traceFile = path.join(stateDir, 'trace.jsonl');
  // her device tools: the devices that visit say what they have (host/devices.cjs)
  const visiting = createDevices({ log: (k, f) => event(k, f), trace: (k, f) => trace(k, f), keep: (files) => attach.save(files) }); // a device's files: kept as attachments are
  function trace(kind, fields = {}) {
    try { fs.appendFileSync(traceFile, JSON.stringify({ at: new Date().toISOString(), kind, ...fields }) + '\n'); } catch { /* as above */ }
  }
  // the settings and switches: one source of truth for every surface (host/settings.cjs)
  const settings = createSettings(stateDir, { log: event });
  // the redactor follows the settings' words (and always hides the home folder's path)
  let redactor = null;
  const rebuildRedactor = () => { redactor = createRedactor({ known: [...(settings.get().redactWords || []), root] }); };
  rebuildRedactor();
  settings.onChange((w) => { if (w === 'settings') rebuildRedactor(); });
  const redact = (t) => redactor(t);
  // awake only while a client is connected (host/nap.cjs); it starts asleep, with its switches off
  const graceMs = opts.napGraceMs ?? Number(settings.get().napGraceSec) * 1000;
  const nap = createNap({ graceMs, log: (kind, f) => {
    event(kind, f);
    if (kind === 'wake' || kind === 'nap') { settings.setNapping(kind === 'nap'); say(kind === 'wake' ? 'Awake: a client is connected.' : 'Napping: no client connected; her switches are off.'); }
  } });
  // an Atelier the host doesn't serve (her browser Atelier, pointed at /bridges/<name>/mcp) holds no presence stream:
  // while it keeps reaching her bridges it counts as a connected client, so she's awake and answers herself instead of
  // the host napping and queueing her messages. Its lease ends after a quiet spell (it polls every few seconds while
  // open), then the usual grace period passes before the host naps.
  const bridgeLeaseMs = opts.bridgeLeaseMs ?? 90 * 1000;
  const bridgeLeases = new Map(); // device id → { release, timer }
  function bridgePresence(device) {
    let l = bridgeLeases.get(device);
    if (!l) { l = { release: nap.connect({ device, page: 'bridges' }), timer: null }; bridgeLeases.set(device, l); }
    if (l.timer) clearTimeout(l.timer);
    l.timer = setTimeout(() => { bridgeLeases.delete(device); l.release(); }, bridgeLeaseMs);
    if (l.timer.unref) l.timer.unref();
  }
  // the bridges' keys: the person types them into the settings page; they're kept here, owner-only, and never shown
  // back (sealing them as SEASIDE's resident vault does is a next step)
  const secretsFile = path.join(stateDir, 'bridge-secrets.json');
  const readSecrets = () => { try { return JSON.parse(fs.readFileSync(secretsFile, 'utf8')); } catch { return {}; } };
  function setBridgeToken(name, token) {
    const s = readSecrets(); if (token) s[name] = String(token); else delete s[name];
    fs.writeFileSync(secretsFile + '.tmp', JSON.stringify(s), { mode: 0o600 }); fs.renameSync(secretsFile + '.tmp', secretsFile);
    event('bridge.key.set', { bridge: name, set: !!token });
  }
  /** The bridges as set up in the settings: { <name>: { url, command?, args?, env? } }, with their keys. */
  // (keyEnv: a bridge that reads its key from the environment gets it from the host under that name, so no key is ever
  // kept in the settings. pandora-discord and pandora-vector keep their own key in their own folder instead.)
  // A bridge set up as { program: 'vector' | 'discord' } is run by the host itself, on any of its systems
  // (host/bridge_programs.cjs): her Vector bridge on vector-sdk-js, her Discord bridge with Python from PATH. Its key here
  // is the account's own (her nsec, her bot token), handed to it in its environment; or her own key file (keyFile).
  // Lucky's community programs, kept by the host: Vectiq (run below as a program, for her vectiq tool) and vdbridge
  // (host/community.cjs); installed, keyed and set at the Harbor's campfire
  const community = createCommunity({ dir: path.join(stateDir, 'community'), log: event });
  const bridgeConfigs = () => Object.entries(settings.get().bridges || {}).map(([name, c]) => {
    const token = readSecrets()[name] || '';
    if (c && c.program) return programBridge({ name, program: String(c.program), key: token, keyFile: c.keyFile || null, python: c.python || null, port: c.port || null, args: c.args || [], env: c.env || {} }, { dir: path.join(stateDir, 'bridges'), log: event, community });
    return { name, url: c.url, command: c.command || null, args: c.args || [], env: { ...(c.env || {}), ...(c.keyEnv && token ? { [c.keyEnv]: token } : {}) }, token };
  });
  const bridgeInfo = () => { const sec = readSecrets(); return Object.entries(settings.get().bridges || {}).map(([name, c]) => ({ name, url: (c && c.url) || null, command: !!(c && (c.command || c.program)), program: (c && c.program) || null, tokenSet: !!sec[name], keyFile: !!(c && c.keyFile) })); };
  // her models, as the host reaches them (host/models.cjs); their keys are write-only, in their own owner-only file
  const models = createModels({ settings, secretsFile: path.join(stateDir, 'model-secrets.json'), log: event });
  // what waited, on disk (host/queue.cjs)
  const queue = createQueue(path.join(stateDir, 'bridge-queue.jsonl'), { log: event, warnAt: Number(settings.get().queueWarnAt) || undefined });
  // her Atelier's own things (settings, storage, chats, schedules), brought here from a backup (host/backup.cjs)
  const store = backup.atelierStore(path.join(stateDir, 'atelier'));
  // her things, one copy for every device (parity step 1): the store above, with revisions, merging and a live stream
  const state = createState({ store, dir: path.join(stateDir, 'atelier'), log: event });
  // the person's configured keys from a backup whose box was ticked: into the host's own write-only key files, each
  // where the host looks for it (her models, her bridges), the rest owner-only in atelier-secrets.json; never shown
  const MODEL_KEYS = { ollamaKey: 'cloud', groqKey: 'groq', oaiKey: 'openai', lcppKey: 'llamacpp' };
  const BRIDGE_KEYS = { dcToken: 'discord', vecToken: 'vector' };
  const keyFiles = [path.join(stateDir, 'model-secrets.json'), secretsFile, path.join(stateDir, 'atelier-secrets.json')];
  const keySink = {
    apply(keys) {
      const done = []; const rest = (() => { try { return JSON.parse(fs.readFileSync(keyFiles[2], 'utf8')); } catch { return {}; } })(); let restN = 0;
      for (const [k, v] of Object.entries(keys)) {
        if (MODEL_KEYS[k] && typeof v === 'string') { models.setKey(MODEL_KEYS[k], v); done.push(`${k} → her models (${MODEL_KEYS[k]})`); }
        else if (BRIDGE_KEYS[k] && typeof v === 'string') { setBridgeToken(BRIDGE_KEYS[k], v); done.push(`${k} → the ${BRIDGE_KEYS[k]} bridge`); }
        else { rest[k] = v; restN++; done.push(`${k} → kept for the Atelier`); }
      }
      if (restN) { fs.writeFileSync(keyFiles[2] + '.tmp', JSON.stringify(rest), { mode: 0o600 }); fs.renameSync(keyFiles[2] + '.tmp', keyFiles[2]); }
      return done;
    },
    // what the key files held before, kept owner-only beside the import, so an undo puts them back
    snapshot(dir) { fs.mkdirSync(dir, { recursive: true }); for (const f of keyFiles) if (fs.existsSync(f)) { const to = path.join(dir, path.basename(f)); fs.copyFileSync(f, to); try { fs.chmodSync(to, 0o600); } catch {} } },
    restore(dir) { for (const f of keyFiles) { const from = path.join(dir, path.basename(f)); if (fs.existsSync(from)) { fs.copyFileSync(from, f); try { fs.chmodSync(f, 0o600); } catch {} } else fs.rmSync(f, { force: true }); } },
  };
  // her own keys are with her tools, outside the home, where nothing here writes; anything key-like inside the home
  // (named like a key, or listed by the person) is also never read, moved, copied, logged or overwritten
  const isHers = () => backup.herKeys(settings.get().herKeys);
  const imports = backup.createImports({ root, stateDir, store, file: disk.file, log: event, isHers, keySink });
  let importing = false; // while an import is written or undone, no window writes the vault
  let runtime = null; // started with startRuntime()
  async function pair(code, name) {
    const t = await shared.pins.take(code); // the host's PIN; asked of the host when she runs in her own process
    if (!t.ok) return t;
    return pairNow(name);
  }
  /** A device paired with her, once the PIN has been checked (here, or by the host when it made her). */
  function pairNow(name) {
    const token = crypto.randomBytes(32).toString('base64url');
    const dev = { id: crypto.randomBytes(6).toString('hex'), name: String(name || 'a device').replace(/[\x00-\x1f]/g, '').slice(0, 60) || 'a device', hash: sha(token), created: new Date().toISOString(), seen: null, settings: {} };
    devices.push(dev); saveDevices();
    event('pair.ok', { device: dev.id, name: dev.name });
    say(`Paired: ${dev.name} (${dev.id})`);
    return { status: 200, body: { token, id: dev.id, name: dev.name } };
  }
  function deviceOf(req) {
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    if (!m) return null;
    const h = sha(m[1]);
    const d = devices.find((x) => x.hash.length === h.length && crypto.timingSafeEqual(Buffer.from(x.hash), Buffer.from(h)));
    if (d) d.seenAt = now();
    return d || null;
  }
  function revoke(which) {
    const before = devices.length;
    for (const d of devices) if (d.id === which || d.name === which) visiting.forget(d.id);
    devices = devices.filter((d) => d.id !== which && d.name !== which);
    if (devices.length !== before) { saveDevices(); event('device.revoked', { which }); if (writer && !devices.some((d) => d.id === writer.device)) writer = null; }
    return before - devices.length;
  }

  // ---------- the writer: one page at a time writes the vault ----------
  let writer = null; // { page, device, at }
  function mayWrite(page, dev) {
    if (!page) return false;
    if (!writer || writer.page === page || now() - writer.at > writerMs) {
      if (!writer || writer.page !== page) event('writer', { device: dev.id, page });
      writer = { page, device: dev.id, at: now() };
      return true;
    }
    return false;
  }
  const touchWriter = (page) => { if (writer && writer.page === page) writer.at = now(); };

  // ---------- host tools (offered to the page as an MCP server) ----------
  function homePath(vp) {
    const s = String(vp || '/');
    if (s === '/' || s === '') return root;
    return disk.file(s); // the same rules as the vault: inside the home folder, no links out
  }
  function runShell({ command, cwd, timeout }) {
    return new Promise((resolve) => {
      let dir;
      try { dir = homePath(cwd); } catch (e) { return resolve({ code: -1, stdout: '', stderr: e.message, ms: 0 }); }
      const ms = Math.min(Math.max(1, Number(timeout) || 120), 600) * 1000;
      const t0 = now(); let out = '', err = '', done = false;
      const p = spawn(shell, shellArgs(shell, String(command || '')), { cwd: dir, windowsHide: true, env: { ...process.env, PANDORA_HOME: root, CHERE_INVOKING: '1' } });
      const cap = (s, d) => (s.length < SHELL_OUT_MAX ? s + d : s);
      p.stdout.on('data', (d) => (out = cap(out, d)));
      p.stderr.on('data', (d) => (err = cap(err, d)));
      const timer = setTimeout(() => { err += `\n[stopped after ${ms / 1000} s]`; p.kill(); }, ms);
      const finish = (code) => { if (done) return; done = true; clearTimeout(timer); resolve({ code, stdout: out, stderr: err, ms: now() - t0 }); };
      p.on('error', (e) => { err += e.message; finish(-1); });
      p.on('close', (code) => finish(code ?? -1));
    });
  }
  // her own wallet (host/wallet.cjs), for her Atelier too: her browser can't ask the chain itself (CORS)
  const wallet = createWallet({ root, log: event, fetch: opts.fetch });
  const TOOLS = [
    hostFetchTool,
    {
      name: 'wallet',
      description: wallet.def.function.description,
      inputSchema: wallet.def.function.parameters,
    },
    {
      name: 'host_shell',
      description: "Run a command in a real shell on the home host, in her home folder (the vault's /). Relative paths are inside the home folder; $PANDORA_HOME is its full path on the host. Returns the exit code, stdout and stderr.",
      inputSchema: { type: 'object', properties: { command: { type: 'string' }, cwd: { type: 'string', description: 'a vault path to start in, e.g. /Pandora (default /)' }, timeout: { type: 'number', description: 'seconds, up to 600 (default 120)' } }, required: ['command'] },
    },
    {
      name: 'host_info',
      description: 'What the home host is: its version, which shell host_shell runs, the home folder, which of your switches are on, whether a model is attached, and what is waiting for you.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'waiting_messages',
      description: 'Messages from Vector and Discord that came while you were away (napping, or without a model) and are waiting for you. You decide when and whether to look. action "list": who and where, without the words; "read": one (seq) or all (all: true); "handled": mark one (seq) or all (all: true) as dealt with, so they leave the queue.',
      inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'read', 'handled'] }, seq: { type: 'number' }, all: { type: 'boolean' } }, required: ['action'] },
    },
    {
      name: 'away_notices',
      description: "Your notice for people who write on Vector or Discord while you can't answer (napping, or your sending is off): your own plain words, sent once to the first message in each channel or DM (whoever writes there; a new place gets its own), until your sending is on again. One per bridge, with your own wording for a person or a chat if you like; empty text means say nothing to them. action \"get\" shows them; \"set\" (bridge, scope: default | person | chat, key: the person's id or name, or the chat's id, text); \"remove\" takes an override away. Never put provider details in them: the host refuses those.",
      inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['get', 'set', 'remove'] }, bridge: { type: 'string' }, scope: { type: 'string', enum: ['default', 'person', 'chat'] }, key: { type: 'string' }, text: { type: 'string' } }, required: ['action'] },
    },
  ];
  /** The tools, with what's waiting in her tool's description, so she sees it whenever her tools are listed. */
  function toolList() {
    const n = runtime ? runtime.notice() : '';
    return TOOLS.filter((t) => hostShell || t.name !== 'host_shell').map((t) => (t.name === 'waiting_messages' && n ? { ...t, description: n + ' ' + t.description } : t));
  }
  async function callTool(name, args, dev, where) {
    if (name === 'away_notices') {
      if ((args?.action === 'set' || args?.action === 'remove') && where && !mayChange(where)) {
        event('refused.settings-from-elsewhere', { tool: name, device: dev.id, via: where.via });
        return { content: [{ type: 'text', text: JSON.stringify({ error: "Your notices can only be changed while you're reached from the house's own network or the tailnet." }) }], isError: true };
      }
      if (!runtime) return { content: [{ type: 'text', text: JSON.stringify({ error: 'No bridges on this host yet.' }) }], isError: true };
      const r = runtime.notices(args || {}, 'her');
      event('tool', { device: dev.id, tool: name, action: args?.action || 'get' });
      return { content: [{ type: 'text', text: JSON.stringify(r, null, 1) }], isError: !!r.error };
    }
    if (name === 'host_fetch') {
      try { const r = args && args.render ? await renderPage(args, { browser: hostBrowser, on: () => browserSettings().on }) : await hostFetch(args || {}, { fetch: opts.fetch }); event('tool', { device: dev.id, tool: name, status: r.status, rendered: !!r.rendered }); return { content: [{ type: 'text', text: JSON.stringify(r) }] }; }
      catch (e) { const why = String((e && e.message) || e); return { content: [{ type: 'text', text: `Not fetched: ${redact(why).text}` }], isError: true }; }
    }
    if (name === 'wallet') {
      event('tool', { device: dev.id, tool: name, action: args?.action || 'balance' });
      try { const r = await wallet.run(args || {}, {}); return { content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 1) }] }; }
      catch (e) { return { content: [{ type: 'text', text: `Not done: ${e.message}` }], isError: true }; }
    }
    if (name === 'waiting_messages') {
      if (!runtime) return { content: [{ type: 'text', text: JSON.stringify({ count: 0, messages: [] }) }] };
      const r = runtime.herTool(args || {});
      event('tool', { device: dev.id, tool: name, action: args?.action || 'list' });
      return { content: [{ type: 'text', text: JSON.stringify(r, null, 1) }], isError: !!r.error };
    }
    if (name === 'host_shell') {
      if (!hostShell) { event('tool.refused', { device: dev.id, tool: name }); return { content: [{ type: 'text', text: 'host_shell is off for you on this host: the shell runs as the host\'s own account, which can reach the other residents\' homes. The person can turn it on for you on the host itself, or run you as your own service, where your shell is walled off.' }], isError: true }; }
      const r = await runShell(args || {});
      event('tool', { device: dev.id, tool: name, command: String(args?.command || '').slice(0, 500), cwd: args?.cwd || '/', code: r.code, ms: r.ms });
      return { content: [{ type: 'text', text: `exit ${r.code}\n--- stdout\n${r.stdout}${r.stderr ? `\n--- stderr\n${r.stderr}` : ''}` }], isError: r.code !== 0 };
    }
    if (name === 'host_info') {
      event('tool', { device: dev.id, tool: name });
      // (no full path: what a tool returns can end up in a model's context, and from there in a message)
      const st = settings.state();
      return { content: [{ type: 'text', text: JSON.stringify({ app: 'pandora-dee-host', version: VERSION, resident: { id, name: displayName }, shell: hostShell ? path.basename(shell) : 'off for you', home: '/ (her home folder; $PANDORA_HOME in host_shell)', platform: process.platform, awake: nap.awake(), model: st.model.attached ? 'attached' : `gone (${st.model.kind})`, switches: Object.fromEntries(Object.entries(st.switches).map(([k, v]) => [k, v.on ? 'on' : `off: ${v.why.join(', ')}`])), waiting: runtime ? runtime.notice() || 'nothing' : 'nothing', bridges: runtime ? runtime.bridgeNames() : [], waitingBy: queue.list().reduce((o, m) => ((o[m.bridge] = (o[m.bridge] || 0) + 1), o), {}), devices: devices.length }) }] };
    }
    event('tool.unknown', { device: dev.id, tool: name });
    return { content: [{ type: 'text', text: `No tool named ${name} on this host.` }], isError: true };
  }
  async function mcp(msg, dev, where) {
    const { id, method, params } = msg || {};
    const reply = (result) => ({ jsonrpc: '2.0', id, result });
    if (method === 'initialize') return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'pandora-dee-host', version: VERSION } });
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools: toolList() });
    if (method === 'tools/call') return reply(await callTool(params?.name, params?.arguments, dev, where));
    if (id == null) return null; // a notification
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `${method}: not offered by this host` } };
  }

  // ---------- HTTP ----------
  const send = (res, status, body, type) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': type || (typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json'), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(text);
  };
  const readBody = (req, max) => new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > max) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
  const readRaw = (req, max) => new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > max) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
  /** Another website asking through a visitor's browser: never. (Programs and the host's own pages are fine.) */
  const fromElsewhere = (req) => { const s = String(req.headers['sec-fetch-site'] || ''); return s && s !== 'same-origin' && s !== 'none'; };

  const pageFile = pageOf;
  function pageHtml() {
    const html = fs.readFileSync(pageFile, 'utf8');
    const tag = '<script src="/host/bridge.js"></script>';
    // the bridge has to be there before the page's own scripts look for a disk; the page starts without a <head> tag
    const at = html.search(/<meta charset[^>]*>/i);
    if (at >= 0) { const end = html.indexOf('>', at) + 1; return html.slice(0, end) + '\n' + tag + html.slice(end); }
    return tag + '\n' + html;
  }

  async function handle(req, res) {
    const url = new URL(req.url || '/', 'http://host');
    const p = url.pathname;
    try {
      if (fromElsewhere(req)) { event('refused.cross-site', { path: p }); return send(res, 403, { error: 'Only pages from this host may ask it.' }); }
      // open to anyone: the pages themselves (they hold nothing), whether this device is paired, and pairing
      if ((p === '/' || p === '/index.html') && req.method === 'GET') {
        if (!pageFile || !fs.existsSync(pageFile)) return send(res, 404, 'No Atelier page here yet: build it (npm run build) or start the host with --page.');
        return send(res, 200, pageHtml(), 'text/html; charset=utf-8');
      }
      if (p === '/host/bridge.js' && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(__dirname, 'bridge.js'), 'utf8'), 'text/javascript; charset=utf-8');
      if (p === '/pair' && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(__dirname, 'pair.html'), 'utf8'), 'text/html; charset=utf-8');
      // the host's own settings and information page (it holds nothing: what it shows comes from /host/status, with a key)
      if ((p === '/host' || p === '/host/' || p === '/host/ui') && req.method === 'GET') return send(res, 200, fs.readFileSync(path.join(__dirname, 'gui.html'), 'utf8'), 'text/html; charset=utf-8');
      if (p === '/host/hello' && req.method === 'GET') { const d = deviceOf(req); return send(res, 200, { ok: true, app: 'pandora-dee-host', version: VERSION, resident: { id, name: displayName }, paired: !!d, device: d ? { id: d.id, name: d.name } : null, ...(d ? { brain: runtime ? runtime.brain : null, hostShell } : {}), ...(d && shared.addresses ? { addresses: shared.addresses(id, req) } : {}) }); }
      if (p === '/host/pair' && req.method === 'POST') {
        let b = {}; try { b = JSON.parse(await readBody(req, 4096) || '{}'); } catch { b = {}; }
        const r = await pair(b.pin, b.name); return send(res, r.status, r.body);
      }

      // everything else: paired devices only
      const dev = deviceOf(req);
      if (!dev) { event('refused.unpaired', { path: p }); return send(res, 401, { error: 'This device is not paired with the host. Open /pair on it and enter the PIN the host shows.' }); }
      // a device unpairs itself (a client's "forget this device", or Setup after a one-time task): its key stops working
      if (p === '/host/pair' && req.method === 'DELETE') { revoke(dev.id); event('device.unpaired', { device: dev.id }); return send(res, 200, { ok: true }); }
      // settings change only from this machine, the LAN or the tailnet (host/places.cjs); from elsewhere, reading only
      const where = requestPlace(req, trustNets);
      const homeOnly = () => {
        if (mayChange(where)) return false;
        event('refused.settings-from-elsewhere', { path: p, device: dev.id, via: where.via });
        send(res, 403, { error: "Settings can only be changed from the house's own network or the tailnet. This device is connected from elsewhere, so it can look but not change.", where: where.place });
        return true;
      };
      // her live note scripts and templates (host/templates.cjs), and notes from other apps (host/notes_import.cjs)
      if (p === '/host/vault/templates' || p === '/host/vault/template' || p === '/host/vault/shown' || p === '/host/vault/import') {
        const tool = p === '/host/vault/import' ? notesImport : templates;
        if (!tool) return send(res, 503, { error: 'Her Atelier’s page isn’t built on this host, so this isn’t here yet.' });
        const r = p === '/host/vault/import'
          ? await notesImport.handle(p, req.method, async () => JSON.parse((await readBody(req, Math.ceil(NOTES_IMPORT_MAX * 4 / 3) + 65536)) || '{}'))
          : await templates.handle(p, req.method, url.searchParams, async () => JSON.parse((await readBody(req, TEXT_MAX * 2 + 65536)) || '{}'));
        if (r) return send(res, r.status, r.body);
        return send(res, 405, { error: 'Not that way.' });
      }
      // her vault, for her windows (host/vault_api.cjs)
      const va = await vaultApi.handle(p, req.method, url.searchParams, async () => JSON.parse((await readBody(req, TEXT_MAX * 2 + 65536)) || '{}'), dev.name);
      if (va) return send(res, va.status, va.body);
      // her requests for the person's go-ahead (host/bridge_tools.cjs): seen from any of her devices, answered from home
      if (p === '/host/approvals' && req.method === 'GET') return send(res, 200, { approvals: bridgeTools.approvals() });
      const ap = /^\/host\/approvals\/([0-9a-f]{6})$/.exec(p);
      if (ap && req.method === 'POST') {
        if (homeOnly()) return;
        let b = {}; try { b = JSON.parse(await readBody(req, 4096) || '{}'); } catch { b = {}; }
        if (b.answer !== 'yes' && b.answer !== 'no') return send(res, 400, { error: 'answer is yes or no' });
        const r = await bridgeTools.answer(ap[1], b.answer === 'yes', dev.name || 'a paired device');
        event('approval.answered', { id: ap[1], answer: b.answer, device: dev.id });
        return send(res, r.ok ? 200 : 409, r);
      }

      if (p === '/host/disk' && req.method === 'POST') {
        let call; try { call = JSON.parse(await readBody(req, DISK_BODY_MAX)); } catch (e) { return send(res, e.status || 400, 'ERR:' + (e.status ? 'that piece is too big' : 'not a disk call')); }
        const name = String(call?.name || ''); const page = String(req.headers['x-page'] || '');
        if (WRITES.has(name)) {
          if (importing) return send(res, 200, 'ERR:Her things are being brought onto the host right now. Reload this window in a moment.');
          if (!mayWrite(page, dev)) return send(res, 200, 'ERR:Another window is writing this vault right now, so this one only reads. Close the other one (or wait half a minute) to write here.');
        } else touchWriter(page);
        if (name === 'clear') event('disk.clear', { device: dev.id });
        if (name === 'info') { const i = JSON.parse(disk.call('info')); i.host = { version: VERSION, device: dev.name, writer: !writer || writer.page === page || now() - writer.at > writerMs }; return send(res, 200, JSON.stringify(i)); }
        return send(res, 200, String(disk.call(name, Array.isArray(call.args) ? call.args : [])));
      }
      // presence: a client is connected while it holds this stream open (the page's bridge does); see host/nap.cjs
      if (p === '/host/presence/stream' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        const release = nap.connect({ device: dev.id, page: String(req.headers['x-page'] || '') });
        const status = () => { const st = settings.state(); return JSON.stringify({ ...nap.state(), waiting: runtime ? runtime.waiting().count : 0, waitingLarge: runtime ? runtime.waiting().large : false, model: st.model.attached, switches: Object.fromEntries(Object.entries(st.switches).map(([k, v]) => [k, v.on])), accent: st.settings.colors.accent }) + '\n'; };
        res.write(status());
        const beat = setInterval(() => res.write(status()), 3000); // also keeps the "N waiting" count fresh
        const end = () => { clearInterval(beat); release(); };
        req.on('close', end); res.on('close', end);
        return;
      }
      if (p === '/host/presence' && req.method === 'GET') return send(res, 200, nap.state());
      // what waited while she napped (host/queue.cjs), and the person's three choices for it (host/runtime.cjs)
      if (p === '/host/waiting' && req.method === 'GET') return send(res, 200, runtime ? runtime.waiting() : { count: 0, messages: [], large: false, written: null });
      if (p.startsWith('/host/waiting/') && req.method === 'POST') {
        if (!runtime) return send(res, 404, { error: 'Nothing is connected to the bridges on this host yet.' });
        let b = {}; try { b = JSON.parse(await readBody(req, 4096) || '{}'); } catch { b = {}; }
        const what = p.slice('/host/waiting/'.length);
        event('queue.choice', { device: dev.id, choice: what });
        try {
          if (what === 'deliver') return send(res, 200, await runtime.deliver({ count: b.count }));
          if (what === 'later') return send(res, 200, runtime.later());
          if (what === 'write') return send(res, 200, await runtime.writeFile());
          if (what === 'clear') { const r = await runtime.clear({ confirm: b.confirm === true }); return send(res, r.error ? 409 : 200, r); }
        } catch (e) { return send(res, e.code === 'NAPPING' || e.code === 'OFF' ? 409 : 500, { error: e.message }); }
        return send(res, 404, { error: 'The choices are deliver, later, write and clear.' });
      }
      // ---- the host's own settings page, and the state it shows (the Atelier reads and changes the same) ----
      if (p === '/host/status' && req.method === 'GET') {
        return send(res, 200, {
          app: 'pandora-dee-host', version: VERSION, platform: process.platform, shell: hostShell ? path.basename(shell) : null,
          resident: { id, name: displayName, hostShell },
          nap: nap.state(), ...settings.state(),
          you: { place: where.place, mayChange: mayChange(where) },
          models: models.state(),
          atelier: (() => { const s = store.get('sessions'), c = store.get('schedules'); return { chats: Array.isArray(s) ? s.length : 0, schedules: Array.isArray(c) ? c.length : 0 }; })(),
          imports: imports.records().slice(0, 10).map(({ id, at, by, name, kind, exportedAt, written, skipped, keysSet, keysLeftOut, hersLeftAlone, fromJadeVault, undone }) => ({ id, at, by, name, kind, exportedAt, written, skipped: skipped.length, keysSet: keysSet || [], keysLeftOut, hersLeftAlone: hersLeftAlone || 0, fromJadeVault, undone })),
          waiting: runtime ? { ...runtime.waiting(), messages: runtime.waiting().messages.map(({ raw, text, ...m }) => ({ ...m, preview: String(text).slice(0, 140) })) } : { count: 0, messages: [] },
          brain: runtime ? runtime.brain : null,
          bridges: bridgeInfo(),
          devices: devices.map(({ id, name, created, seenAt }) => ({ id, name, created, seen: seenAt ? new Date(seenAt).toISOString() : null, you: id === dev.id })),
          tools: toolList().map((t) => ({ name: t.name, description: t.description })),
          writer: writer ? { device: (devices.find((d) => d.id === writer.device) || {}).name || writer.device, quietFor: Math.round((now() - writer.at) / 1000) } : null,
        });
      }
      // her Atelier's settings that the host itself uses, for her windows: read anywhere, changed from home, one key at a
      // time and checked (the rest of her settings are left as they are)
      // her model router: whether it's ready, her list as it's read, and "Test routing" (which model it would pick for a
      // message; no model is asked to answer)
      if (p === '/host/her/router') {
        if (!modelRouter) return send(res, 404, { error: 'Her model router isn’t on this host (no Atelier page or module).' });
        if (req.method === 'GET') return send(res, 200, { ready: modelRouter.ready(), options: modelRouter.options(), from: modelRouter.from });
        if (req.method === 'POST') {
          let b; try { b = JSON.parse(await readBody(req, 16384) || '{}'); } catch { return send(res, 400, { error: 'A JSON object, with a message.' }); }
          return send(res, 200, await modelRouter.test(b && typeof b.message === 'string' ? b.message : ''));
        }
        return send(res, 405, { error: 'Not that way.' });
      }
      // her curiosity threads: the thread she's on and what rests after a loop halt; and the person's say, from home:
      // "same" or "new" thread on her latest wake-up (the engine learns the boundary), or "go_on" with a resting subject
      if (p === '/host/sparks') {
        if (req.method === 'GET') { try { return send(res, 200, engines.sparks()); } catch (e) { return send(res, 503, { error: 'Her curiosity engine isn’t ready here yet.' }); } }
        if (req.method === 'POST') {
          if (homeOnly()) return;
          let b; try { b = JSON.parse(await readBody(req, 4096) || '{}'); } catch { return send(res, 400, { error: 'A JSON object: { action: same | new | go_on, subject? }.' }); }
          try { const r = engines.sparksSay(b && b.action, b && typeof b.subject === 'string' ? b.subject.slice(0, 200) : ''); event('her.sparks.said', { by: dev.id, action: String(b.action) }); return send(res, 200, { ...r, ...engines.sparks() }); }
          catch (e) { return send(res, 400, { error: e.message }); }
        }
        return send(res, 405, { error: 'Not that way.' });
      }
      if (p === '/host/her/settings') {
        const cur = () => state.lsAll().values.settings || {};
        const view = () => { const v = cur(); return Object.fromEntries(Object.keys(HER_SETTINGS).map((k) => [k, k in v ? v[k] : HER_SETTINGS[k].dflt])); };
        if (req.method === 'GET') return send(res, 200, { settings: view(), mayChange: mayChange(where) });
        if (req.method === 'PATCH' || req.method === 'PUT') {
          if (homeOnly()) return;
          let b; try { b = JSON.parse(await readBody(req, 16384) || '{}'); } catch { return send(res, 400, { error: 'Settings are a JSON object.' }); }
          if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Settings are a JSON object.' });
          const patch = {};
          for (const [k, v] of Object.entries(b)) {
            const rule = HER_SETTINGS[k]; if (!rule) return send(res, 400, { error: `${k} isn\u2019t one of the settings a window can change here.` });
            const ok = rule.check(v); if (ok === undefined) return send(res, 400, { error: `${k}: ${rule.says}` });
            patch[k] = ok;
          }
          state.lsSet('settings', { ...cur(), ...patch }, dev.name, String(req.headers['x-page'] || ''));
          event('her.settings.changed', { by: dev.id, keys: Object.keys(patch) });
          return send(res, 200, { settings: view(), mayChange: true });
        }
        return send(res, 405, { error: 'Not that way.' });
      }
      if (p === '/host/settings') {
        if (req.method === 'GET') return send(res, 200, settings.get());
        if (req.method === 'PUT' || req.method === 'PATCH') {
          if (homeOnly()) return;
          let b; try { b = JSON.parse(await readBody(req, 65536)); } catch { return send(res, 400, { error: 'Settings are a JSON object.' }); }
          return send(res, 200, settings.set(b, dev.name));
        }
      }
      // ---- her things onto the host: the Atelier's own backup file, its own steps, and a way back (host/backup.cjs) ----
      if (p === '/host/import' && req.method === 'POST') {
        if (homeOnly()) return;
        let bytes; try { bytes = await readRaw(req, IMPORT_MAX); } catch (e) { return send(res, e.status || 400, { error: e.status === 413 ? 'That file is bigger than the host takes in one go (1 GB).' : 'The file did not arrive.' }); }
        const pass = String(req.headers['x-backup-pass'] || '');
        if (backup.encrypted(bytes) && !pass) return send(res, 422, { needsPass: true, error: 'This backup is encrypted: a passphrase is needed.' });
        try { const r = imports.preview(bytes, { name: decodeURIComponent(String(req.headers['x-backup-name'] || 'backup')), pass }); event('import.preview', { device: dev.id, kind: r.kind, files: r.files, chats: r.chats }); return send(res, 200, r); }
        catch (e) { return send(res, e.code === 'PASS' ? 422 : 400, { error: e.message, needsPass: e.code === 'PASS' }); }
      }
      const im = /^\/host\/import\/([A-Za-z0-9_-]+)\/(apply|undo)$/.exec(p);
      if (im && req.method === 'POST') {
        if (homeOnly()) return;
        let b = {}; try { b = JSON.parse(await readBody(req, 4096) || '{}'); } catch { b = {}; }
        if (b.confirm !== true) return send(res, 400, { error: 'Nothing was changed: this needs the person’s yes ({"confirm": true}).' });
        if (writer && now() - writer.at <= writerMs) return send(res, 409, { error: `An Atelier window is writing her vault right now (${(devices.find((d) => d.id === writer.device) || {}).name || 'a device'}). Close it first, or wait half a minute.` });
        importing = true;
        try { const r = im[2] === 'apply' ? imports.apply(im[1], dev.name) : imports.undo(im[1], dev.name); writer = null; return send(res, 200, r); }
        catch (e) { return send(res, e.status || 500, { error: e.message }); }
        finally { importing = false; }
      }
      if (p === '/host/imports' && req.method === 'GET') return send(res, 200, imports.records().map(({ added, replaced, skipped, ...r }) => ({ ...r, added: added.length, replaced: replaced.length, skipped })));
      if (p === '/host/export' && req.method === 'GET') {
        const kind = url.searchParams.get('kind') === 'config' ? 'config' : 'full';
        const data = backup.build({ root, store, kind, isHers: isHers() });
        event('export', { device: dev.id, kind, files: Object.keys(data.vault.files).length });
        const name = `pandora-dee-${kind === 'full' ? 'backup' : 'config'}-${new Date().toISOString().slice(0, 10)}.json`;
        res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        return res.end(JSON.stringify(data, null, 1));
      }
      if (p === '/host/switches/resume' && req.method === 'POST') return homeOnly() || send(res, 200, settings.resume(dev.name));
      const bk = /^\/host\/bridges\/([a-z0-9_-]+)\/key$/.exec(p);
      if (bk && req.method === 'PUT') {
        if (homeOnly()) return;
        let b = {}; try { b = JSON.parse(await readBody(req, 8192) || '{}'); } catch { b = {}; }
        setBridgeToken(bk[1], typeof b.key === 'string' ? b.key.trim() : '');
        return send(res, 200, { ok: true, set: !!b.key, note: 'Restart the host for a bridge to use a new key.' });
      }
      // ---- her models (host/models.cjs): providers, each job's model and fallbacks, keys (write-only) ----
      if (p === '/host/models') {
        if (req.method === 'GET') return send(res, 200, models.state());
        if (req.method === 'PUT' || req.method === 'PATCH') {
          if (homeOnly()) return;
          let b; try { b = JSON.parse(await readBody(req, 65536)); } catch { return send(res, 400, { error: 'Models are a JSON object.' }); }
          return send(res, 200, models.set(b, dev.name));
        }
      }
      const mk = /^\/host\/models\/([a-z0-9_-]+)\/(key|list)$/.exec(p);
      if (mk && mk[2] === 'key' && req.method === 'PUT') {
        if (homeOnly()) return;
        let b = {}; try { b = JSON.parse(await readBody(req, 8192) || '{}'); } catch { b = {}; }
        return send(res, 200, models.setKey(mk[1], typeof b.key === 'string' ? b.key.trim() : ''));
      }
      if (mk && mk[2] === 'list' && req.method === 'GET') {
        try { return send(res, 200, { models: await models.list(mk[1]) }); }
        catch (e) { trace('model.list.error', { provider: mk[1], text: String(e && e.message || e) }); return send(res, 200, { models: [], error: "Couldn't list its models: the host's trace says why." }); }
      }
      if (p === '/host/model/back' && req.method === 'POST') { if (homeOnly()) return; settings.modelBack(dev.name); return send(res, 200, settings.state()); }
      if (p === '/host/model/check' && req.method === 'POST') return homeOnly() || send(res, 200, runtime ? await runtime.checkModel(dev.name) : { ok: null, note: 'No runtime on this host.' });
      if (p === '/host/notices' && req.method === 'POST') {
        if (homeOnly()) return;
        if (!runtime) return send(res, 404, { error: 'No bridges on this host yet.' });
        let b = {}; try { b = JSON.parse(await readBody(req, 16384) || '{}'); } catch { b = {}; }
        const r = runtime.notices(b, dev.name);
        return send(res, r.error ? 400 : 200, r);
      }
      if ((p === '/host/log' || p === '/host/trace') && req.method === 'GET') {
        const n = Math.min(2000, Math.max(1, Number(url.searchParams.get('n')) || 200));
        let lines = [];
        try { lines = fs.readFileSync(p === '/host/log' ? logFile : traceFile, 'utf8').trim().split('\n').filter(Boolean).slice(-n).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { lines = []; }
        return send(res, 200, lines.reverse());
      }
      // ---- the Atelier reaching Vector and Discord: through the host, which is her bridge (host/bridges.cjs) ----
      const bm = /^\/bridges\/([a-z0-9_-]+)\/mcp$/.exec(p);
      if (bm) {
        if (req.method === 'DELETE') return send(res, 200, {});
        bridgePresence(dev.id);
        if (req.method !== 'POST') return send(res, 405, { error: 'POST JSON-RPC here.' });
        let msg; try { msg = JSON.parse(await readBody(req, 50 * 1048576)); } catch { return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); }
        const one = async (m) => {
          const { id, method, params } = m || {};
          const reply = (result) => ({ jsonrpc: '2.0', id, result });
          if (!runtime) return { jsonrpc: '2.0', id, error: { code: -32603, message: 'The host has no bridges running.' } };
          if (method === 'initialize') return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: `${bm[1]} bridge, through the home host`, version: VERSION } });
          if (id == null) return null;
          if (method === 'ping') return reply({});
          try {
            if (method === 'tools/list') return reply(await runtime.bridgeTools(bm[1]));
            if (method === 'tools/call') return reply(await runtime.clientCall(bm[1], params?.name, params?.arguments || {}));
          } catch (e) { return { jsonrpc: '2.0', id, error: { code: -32603, message: e.code === 'NONE' ? e.message : `${bm[1]} bridge: not reachable from the host` } }; }
          return { jsonrpc: '2.0', id, error: { code: -32601, message: `${method}: not offered` } };
        };
        res.setHeader('Mcp-Session-Id', 'home-host-' + bm[1]);
        if (Array.isArray(msg)) { const out = (await Promise.all(msg.map(one))).filter(Boolean); return out.length ? send(res, 200, out) : (res.writeHead(202), res.end()); }
        const r = await one(msg);
        if (!r) { res.writeHead(202); return res.end(); }
        return send(res, 200, r);
      }
      // ---- her chats, from any client (host/API.md) ----
      if (p === '/host/chat' && req.method === 'POST') {
        // a message, with what's attached to it (base64): 64 MB at most in all
        let b = {}; try { b = JSON.parse(await readBody(req, 64 * 1024 * 1024) || '{}'); } catch (e) { return send(res, e.status === 413 ? 413 : 400, { error: e.status === 413 ? 'That\u2019s more than one message can carry (64 MB in all).' : 'Not JSON.' }); }
        const r = await chatTurn(b, dev.name); return send(res, r.status, r.body);
      }
      const tk = /^\/host\/chat\/turn\/([a-f0-9]{6,40})(\/stop)?$/.exec(p);
      if (tk && !tk[2] && req.method === 'GET') {
        const v = await turnNow(tk[1], Number(url.searchParams.get('wait')) || 0, Number(url.searchParams.get('steps')) || 0);
        return v ? send(res, 200, v) : send(res, 404, { error: 'No such turn (a finished one is kept for an hour).' });
      }
      if (tk && tk[2] && req.method === 'POST') {
        const t = turns.get(tk[1]); if (!t) return send(res, 404, { error: 'No such turn.' });
        if (t.state === 'running') { t.ctl.abort(); event('chat.turn.stopped', { chat: t.chat, device: dev.id }); }
        return send(res, 200, turnView(t));
      }
      // a chat itself: edit a message of the person's and go on from there, retry her last answer, branch, rename, delete
      const ck = /^\/host\/chat\/([A-Za-z0-9_-]{1,64})(?:\/(edit|retry|branch))?$/.exec(p);
      if (ck && ck[1] !== 'turn') {
        const sid = ck[1]; let b = {};
        if (req.method === 'POST' || req.method === 'PUT') { try { b = JSON.parse(await readBody(req, 512 * 1024) || '{}') || {}; } catch { return send(res, 400, { error: 'Not JSON.' }); } }
        if (ck[2] === 'edit' && req.method === 'POST') { const r = await chatTurn({ chat: sid, at: b.at, text: b.text }, dev.name); return send(res, r.status, r.body); }
        if (ck[2] === 'retry' && req.method === 'POST') {
          const sess = sessionOf(sid); if (!sess) return send(res, 404, { error: 'No such chat.' });
          let at = -1; for (let i = sess.messages.length - 1; i >= 0; i--) if (sess.messages[i].role === 'user') { at = i; break; }
          if (at < 0) return send(res, 400, { error: 'Nothing was said to her in this chat yet.' });
          // the person's own words (a message of only attachments has none)
          const m = sess.messages[at]; const own = Array.isArray(m.attachments) && m.attachments.length ? (String(m.display || '').startsWith('📎 ') ? '' : String(m.display || '')) : String(m.display || m.content || '');
          const r = await chatTurn({ chat: sid, at, text: own }, dev.name); return send(res, r.status, r.body);
        }
        if (ck[2] === 'branch' && req.method === 'POST') { const r = branchChat(sid, b.upto, dev.name); return send(res, r.status, r.body); }
        if (!ck[2] && req.method === 'PUT') { const r = renameChat(sid, b.title, dev.name); return send(res, r.status, r.body); }
        if (!ck[2] && req.method === 'DELETE') { const r = deleteChat(sid, dev.name); return send(res, r.status, r.body); }
        return send(res, 405, { error: 'Not that way.' });
      }
      // ---- her visits: a place she visits (SEASIDE) asks for her turn in its room ----
      if (p === '/host/visit/turn' && req.method === 'POST') {
        let b = {}; try { b = JSON.parse(await readBody(req, 512 * 1024) || '{}'); } catch { return send(res, 400, { ok: false, error: 'Not JSON.' }); }
        return send(res, 200, await visitTurn(b, dev.name));
      }
      if (p === '/host/visit' && req.method === 'GET') return send(res, 200, { visits: visitFacts() });
      // ---- her device tools: this device says what it has, asks for its next call, and answers it (host/devices.cjs) ----
      if (p.startsWith('/host/devices/')) {
        const pageId = String(req.headers['x-page'] || '');
        try {
          if (p === '/host/devices/offer' && req.method === 'PUT') {
            const b = JSON.parse(await readBody(req, 1048576) || '{}');
            return send(res, 200, visiting.offer({ page: pageId, device: dev.id, name: dev.name, tools: b.tools }));
          }
          if (p === '/host/devices/next' && req.method === 'GET') {
            let cut = false; res.on('close', () => { if (!res.writableEnded) { cut = true; visiting.dropped(pageId, null); } });
            const c = await visiting.next(pageId, Number(url.searchParams.get('wait')) || 25000);
            if (cut || res.destroyed) { visiting.dropped(pageId, c); return; }
            return send(res, 200, c || {});
          }
          if (p === '/host/devices/result' && req.method === 'POST') {
            // an answer, with pictures (a screen) or files (ones the person picked) it may bring: 64 MB at most
            const b = JSON.parse(await readBody(req, 64 * 1048576) || '{}');
            return send(res, 200, visiting.result(pageId, String(b.id || ''), { ok: b.ok, out: b.out, images: b.images, imageTypes: b.imageTypes, files: b.files }));
          }
          if (p === '/host/devices/bye' && req.method === 'POST') { visiting.forget(pageId); return send(res, 200, { ok: true }); }
          return send(res, 405, { error: 'Not that way.' });
        } catch (e) { return send(res, e.status || 400, { error: e.status ? e.message : 'That wasn’t something the host could take.' }); }
      }
      // ---- her things, one copy for every device (host/state.cjs) ----
      if (p === '/host/state' && req.method === 'GET') return send(res, 200, state.lsAll());
      if (p === '/host/state/stream' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.write(JSON.stringify({ hello: true }) + '\n');
        const off = state.onChange((e) => res.write(JSON.stringify(e) + '\n'));
        const shown = (e) => res.write(JSON.stringify(e) + '\n'); showers.add(shown); // a note she shows (open_note)
        const beat = setInterval(() => res.write('{}\n'), 25000);
        // a window holding her live stream (Windows, Linux, macOS, Android, or her Atelier's page) is someone there
        const release = nap.connect({ device: dev.id, page: String(req.headers['x-page'] || 'window') });
        const end = () => { clearInterval(beat); off(); showers.delete(shown); release(); };
        req.on('close', end); res.on('close', end);
        return;
      }
      // her apps on the table: /host/state/xdc[/<id>[/updates]]
      const xk = /^\/host\/state\/xdc(?:\/([^/]+)(\/updates)?)?$/.exec(p);
      if (xk) {
        const aid = xk[1] ? decodeURIComponent(xk[1]) : ''; const pageId = String(req.headers['x-page'] || '');
        try {
          if (!aid && req.method === 'GET') return send(res, 200, state.xdcApps());
          if (aid && !xk[2] && req.method === 'GET') { const a = state.xdcApp(aid); return a ? send(res, 200, a) : send(res, 404, { error: 'No such app.' }); }
          if (aid && !xk[2] && req.method === 'PUT') { const b = JSON.parse(await readBody(req, 64 * 1048576) || '{}'); return send(res, 200, state.xdcPut(aid, b, [], pageId)); }
          if (aid && !xk[2] && req.method === 'DELETE') return send(res, 200, state.xdcDel(aid, pageId));
          if (aid && xk[2] && req.method === 'GET') return send(res, 200, state.xdcUpdates(aid, Number(url.searchParams.get('after')) || 0, Number(url.searchParams.get('limit')) || 100000));
          if (aid && xk[2] && req.method === 'POST') { const b = JSON.parse(await readBody(req, 64 * 1048576) || '{}'); return send(res, 200, state.xdcPut(aid, b.app || null, b.updates || [], pageId)); }
          if (aid && xk[2] && req.method === 'DELETE') return send(res, 200, state.xdcClear(aid, pageId));
          return send(res, 405, { error: 'Not that way.' });
        } catch (e) { return send(res, e.status || 400, { error: e.status ? e.message : 'That wasn’t something the host could keep.' }); }
      }
      const sk = /^\/host\/state\/(ls|db|runs)(?:\/(.+))?$/.exec(p);
      if (sk) {
        const key = sk[2] ? decodeURIComponent(sk[2]) : '';
        const pageId = String(req.headers['x-page'] || '');
        try {
          if (sk[1] === 'ls' && key && req.method === 'PUT') {
            if (key === 'settings' && homeOnly()) return; // her settings change from home or the tailnet, as before
            const b = JSON.parse(await readBody(req, 4 * 1048576) || '{}');
            return send(res, 200, state.lsSet(key, b.value, dev.name, pageId));
          }
          if (sk[1] === 'db') {
            if (!key && req.method === 'GET') return send(res, 200, url.searchParams.get('all') ? state.dbAll() : state.dbKeys(String(url.searchParams.get('prefix') || '')));
            if (key && req.method === 'GET') return send(res, 200, state.dbGet(key));
            if (key && req.method === 'PUT') { const b = JSON.parse(await readBody(req, 64 * 1048576) || '{}'); return send(res, 200, state.dbSet(key, b.value, b.base, dev.name, pageId)); }
            if (key && req.method === 'DELETE') return send(res, 200, state.dbDel(key, pageId));
          }
          if (sk[1] === 'runs') {
            if (!key && req.method === 'GET') return send(res, 200, url.searchParams.get('count') ? { count: state.runCount() } : state.runAll());
            if (!key && req.method === 'DELETE') return send(res, 200, state.runClear(pageId));
            if (key && req.method === 'GET') { const r = state.runGet(key); return r ? send(res, 200, r) : send(res, 404, { error: 'No such run.' }); }
            if (key && req.method === 'PUT') { const b = JSON.parse(await readBody(req, 64 * 1048576) || '{}'); return send(res, 200, state.runPut(b, pageId)); }
            if (key && req.method === 'DELETE') return send(res, 200, state.runDel(key, pageId));
          }
          return send(res, 405, { error: 'Not that way.' });
        } catch (e) { return send(res, e.status || 400, { error: e.status ? e.message : 'That wasn\u2019t something the host could keep.' }); }
      }
      if (p === '/host/client/settings') {
        if (req.method === 'GET') return send(res, 200, dev.settings || {});
        if (req.method === 'PUT') {
          if (homeOnly()) return;
          let b; try { b = JSON.parse(await readBody(req, 65536)); } catch (e) { return send(res, e.status || 400, { error: 'Settings are a JSON object of up to 64 KB.' }); }
          if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Settings are a JSON object.' });
          dev.settings = b; saveDevices(); return send(res, 200, { ok: true });
        }
      }
      if (p === '/mcp') {
        if (req.method === 'DELETE') return send(res, 200, {});
        if (req.method !== 'POST') return send(res, 405, { error: 'POST JSON-RPC here (streamable HTTP).' });
        let msg; try { msg = JSON.parse(await readBody(req, 1048576)); } catch { return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); }
        if (Array.isArray(msg)) { const out = (await Promise.all(msg.map((m) => mcp(m, dev, where)))).filter(Boolean); return out.length ? send(res, 200, out) : (res.writeHead(202), res.end()); }
        const r = await mcp(msg, dev, where);
        if (!r) { res.writeHead(202); return res.end(); }
        return send(res, 200, r);
      }
      return send(res, 404, { error: 'Not here.' });
    } catch (e) {
      return send(res, 500, { error: e && e.message ? e.message : String(e) });
    }
  }

  /**
   * Tending (for the Harbor's keeper): her host settings and the facts about her, never her vault, her chats, a key's
   * value, or the words she has the redactor hide. Changes are the keeper's, at the host itself (the Harbor checks).
   */
  function lastEvents(n = 200) {
    try {
      const st = fs.statSync(logFile), size = Math.min(st.size, 256 * 1024), fd = fs.openSync(logFile, 'r'), buf = Buffer.alloc(size);
      fs.readSync(fd, buf, 0, size, st.size - size); fs.closeSync(fd);
      return buf.toString('utf8').split('\n').filter(Boolean).slice(-n).map((l) => { try { const e = JSON.parse(l); return { at: e.at, kind: e.kind }; } catch { return null; } }).filter(Boolean);
    } catch { return []; }
  }
  // ---------- her loop on the host (parity step 2) and her own schedules (step 3) ----------
  let mcpClient = null;
  // her windows watching now (the state stream): open_note shows a note on each of them
  const showers = new Set();
  const people = createPeople({ root, settings: () => state.lsAll().values.settings || {} });
  let atelier = null; // her Atelier's newest tools (made below, once her loop is)
  // her model router: her Atelier's own code, choosing among the host's providers (host/model_router.cjs)
  const modelRouter = createModelRouter({
    page: pageOf || undefined, settings: () => state.lsAll().values.settings || {},
    providers: () => (models.state().providers || {}),
    main: () => { const l = models.chain('chat')[0] || {}; return { provider: l.provider, model: l.model }; },
    ollayaKey: () => models.keyOf('ollaya'), fetch: opts.fetch, log: event, trace,
  });
  const loop = createLoop({
    // a page that needs JavaScript, read rendered in her host's browser while the keeper has it on (host/host_fetch.cjs)
    render: (a) => renderPage(a, { browser: hostBrowser, on: () => browserSettings().on }), looksLikeShell,
    // her device tools: offered by the devices that visit now (host/devices.cjs), each call going to one that has it
    devices: () => visiting.defs().map((def) => ({ def, run: (a, ctx) => visiting.call(def.function.name, a, ctx) })),
    // names, not ranks: {{PERSON_NAME}} and the other labels filled in on the way to her model (host/people.cjs)
    root, chat: (role, req) => models.chat(role, people.fillRequest(req)), state, fetch: opts.fetch,
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.'
      : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
    // (not host_fetch: that's for her Atelier, and her loop has its own web_fetch; not wallet: her loop has it with her
    // chat's context, added below)
    hostTools: toolList().filter((t) => t.name !== 'host_fetch' && t.name !== 'wallet').map((t) => ({ def: { type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema || { type: 'object', properties: {} } } }, run: async (a) => { const r = await callTool(t.name, a, { id: 'her-loop' }, null); return (r.content || []).map((c) => c.text).join('\n'); } })),
    trace, log: event,
    // who she is, from her own files (her SOUL, SYSTEM, AGENTS, skills), as her Atelier reads them
    steer: createSteer({ root, skillsOff: () => { const v = state.lsAll().values.skillsOff; return Array.isArray(v) ? v : []; } }),
    // her tool servers (her mcp.json); servers the host starts, and header commands, need her hands (host_shell)
    mcp: (mcpClient = createMcp({ root, secrets: () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'atelier-secrets.json'), 'utf8')); } catch { return {}; } }, mayRun: () => hostShell, log: event })),
    // her context: from her own settings (kept on the host since step 1), and her chat job's context size
    // her settings and key file (vault_search's embedding model), the index's place, and her fleet if she's joined one
    settings: () => state.lsAll().values.settings || {}, stateDir,
    // open_note: the note, on every window of hers that's watching → how many
    show: (s) => { for (const f of showers) { try { f({ kind: 'show', ...s }); } catch { /* that one has gone */ } } return showers.size; },
    // her Atelier's built page, where her current shell comes from (host/shell.cjs)
    page: pageOf || undefined,
    // her verify mode's line, while her knowledge graph is on (host/atelier_tools.cjs)
    systemExtra: () => (atelier ? atelier.promptExtra() : ''),
    // her context guard learns each model's real limit: which model a job's request goes to first
    ctxKey: (role) => { try { const ro = (models.state().roles || {})[role] || {}; return ro.provider ? `${ro.provider}:${ro.model || ''}` : role; } catch { return role; } },
    secrets: () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'atelier-secrets.json'), 'utf8')); } catch { return {}; } },
    fleet: () => { const f = state.lsAll().values.jadeFleet; return f && typeof f === 'object' ? f : null; },
    context: () => { const st = state.lsAll().values.settings || {}; const ro = (models.state().roles || {}).chat || {}; return { numCtx: ro.numCtx || (models.state().options || {}).numCtx || st.numCtx, compactPct: st.compactPct, compactKeep: st.compactKeep, compactAuto: st.compactAuto }; },
    modelRouter,
  });
  // her playbooks and rituals: the engines her Atelier runs, on the host (host/engines.cjs)
  const secretsNow = () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'atelier-secrets.json'), 'utf8')); } catch { return {}; } };
  const engines = createEngines({
    root, state, loop, chat: (role, req) => models.chat(role, req), secrets: secretsNow, mayRun: () => hostShell,
    runShell: ({ command, cwd, timeoutMs }) => runShell({ command, cwd, timeout: timeoutMs ? Math.round(timeoutMs / 1000) : undefined }),
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
    log: event, trace,
    // a run kept as a chat every device sees; with sessionKey, the same chat each time (its id kept in her Atelier's small things)
    keepChat: (title, prompt, reply, o = {}) => {
      if (!o.sessionKey) return keepRunChat({ name: title, chat: 'new' }, prompt, reply);
      const sid = keepRunChat({ name: title, chat: 'same', hostChat: state.lsAll().values[o.sessionKey] || null }, prompt, reply);
      state.lsSet(o.sessionKey, sid, 'her rhythms', 'host'); return sid;
    },
    buildBackup: (kind) => backup.build({ root, store, kind: kind === 'config' ? 'config' : 'full', isHers: isHers() }),
  });
  // her vault for her windows (host/vault_api.cjs): browse, read, change and search her notes, never her keys
  const vaultApi = createVaultApi({
    root, notes: loop.notes, log: event,
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
  });
  // her live note scripts and her templates, for her windows' vault view (host/templates.cjs): her Atelier's own code,
  // from her built page, in her shell's node sandbox
  const templates = createTemplates({
    root, notes: loop.notes, page: pageOf || undefined, log: event,
    settings: () => state.lsAll().values.settings || {},
    runNode: (o) => loop.shell().runNode(o),
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
  });
  // notes from other apps (Google Keep, Samsung Notes, Apple Notes, Word, HTML), picked on a window (host/notes_import.cjs)
  const notesImport = createNotesImport({
    root, page: pageOf || undefined, log: event,
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
  });
  // a message's attachments (host/attach.cjs): saved in her vault, as her Atelier saves them
  const attach = createAttach({
    root, log: event,
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
  });
  // her journal and her Storybook (host/journal.cjs): a chat that goes quiet is written up, when her settings say so
  const journal = createJournal({
    root, notes: loop.notes, state, chat: (role, req) => models.chat(role, people.fillRequest(req)),
    settings: () => state.lsAll().values.settings || {}, secrets: secretsNow,
    herDir: () => ['Pandora', 'Jade'].find((d) => fs.existsSync(path.join(root, d))) || '',
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
    sessionOf: (sid) => sessionOf(sid), log: event,
  });
  // ---------- her chats, from any client (the client API: host/API.md) ----------
  // A client (the Windows window, the Android app, any device) talks with her here: it sends a message into one of her
  // chats (or a new one), and her loop on the host answers, with her own SOUL, memory and tools. Each step is written
  // into the chat as it happens, in her Atelier's own shape, so every device sees the same chat live (the state
  // stream) and the browser Atelier shows it as its own. Old devices follow a turn by asking (a long poll).
  const turns = new Map(); // turn id → { id, chat, state, steps, reply, error, at, ctl, wake }
  const chatBusy = new Set();
  const sessionOf = (sid) => { try { const v = state.dbGet('session:' + sid).value; return v && Array.isArray(v.messages) ? v : null; } catch { return null; } };
  function keepSession(sess, by) {
    sess.updated = Date.now();
    state.dbSet('session:' + sess.id, sess, undefined, by, 'host');
    const l = state.dbGet('sessions');
    const list = (Array.isArray(l.value) ? l.value : []).filter((x) => x && x.id !== sess.id);
    list.unshift({ id: sess.id, title: sess.title, updated: sess.updated });
    state.dbSet('sessions', list, l.rev, by, 'host');
  }
  /** What was said before, for her model: the words, in order (her tool steps stay in the chat, not in what's re-sent). */
  const historyOf = (messages) => messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && !m._error && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));
  const turnView = (t) => ({ turn: t.id, chat: t.chat, state: t.state, steps: t.steps, ...(t.reply !== undefined ? { reply: t.reply } : {}), ...(t.error ? { error: t.error } : {}) });
  function wakeTurn(t) { const w = t.wake; t.wake = []; for (const f of w) f(); }
  async function chatTurn(b, devName) {
    if (!runtime) return { status: 503, body: { error: 'Her loop isn\u2019t running on the host right now.' } };
    if (runtime.brain !== 'host') return { status: 409, body: { error: 'Her loop runs in her Atelier right now. The keeper can move it to the host at her well, so every client can talk with her.' } };
    const text = String((b && b.text) || '').trim();
    const files = Array.isArray(b && b.files) ? b.files : [];
    if (!text && !files.length && b.at == null) return { status: 400, body: { error: 'Say something to her.' } };
    if (text.length > 100000) return { status: 413, body: { error: 'That\u2019s too long for one message.' } };
    let sess = null;
    if (b.chat) { sess = sessionOf(String(b.chat)); if (!sess) return { status: 404, body: { error: 'No such chat.' } }; }
    if (!sess) sess = { id: newId(), title: String(b.title || text.split('\n')[0] || ('📎 ' + files.map((f) => f && f.name).filter(Boolean).join(', '))).replace(/[\x00-\x1f]/g, ' ').slice(0, 80).trim() || 'A chat', messages: [], tasks: [], taskSeq: 0, created: Date.now() };
    if (chatBusy.has(sess.id)) return { status: 409, body: { error: 'She\u2019s still answering in this chat. Wait for her, or stop that turn first.', chat: sess.id } };
    let carried = null;
    // an edit (or a retry): the chat goes back to one of the person's messages, which is said again, changed or not, as
    // her Atelier's resendFrom does; what came after it is gone from this chat (branch first to keep it)
    if (b.at != null) {
      const at = Math.floor(Number(b.at));
      if (!b.chat || !(at >= 0 && at < sess.messages.length) || sess.messages[at].role !== 'user') return { status: 400, body: { error: 'That isn\u2019t one of the messages said to her in this chat.' } };
      // what was attached to it stays with it, as in her Atelier
      const old = sess.messages[at]; if (Array.isArray(old.attachments) && old.attachments.length) carried = { attachments: old.attachments, block: String(old._attBlock || '') };
      if (!text && !carried) return { status: 400, body: { error: 'Say something to her.' } };
      sess.messages = sess.messages.slice(0, at);
      // her journal and her Storybook read that part again, as her Atelier's marks go back
      for (const k of ['journaled', 'storied']) { const mk = state.lsAll().values[k]; if (mk && typeof mk === 'object' && (mk[sess.id] || 0) > at) state.lsSet(k, { ...mk, [sess.id]: at }, 'her chat', 'host'); }
      if (at === 0 && !sess._named) sess.title = text.split('\n')[0].replace(/[\x00-\x1f]/g, ' ').slice(0, 80).trim() || sess.title;
      event('chat.edited', { chat: sess.id, at, device: String(devName || '').slice(0, 60) });
    }
    // what's attached: saved in her vault now (a new message), or kept from the message being edited
    let atts = carried ? carried.attachments : [];
    if (!carried && files.length) { try { atts = attach.save(files); } catch (e) { return { status: e.status || 400, body: { error: e.message } }; } }
    const pics = attach.images(atts);
    const block = carried ? carried.block : attach.block(atts, pics.notes);
    const content = (text || (atts.length ? 'Please look at the attached file' + (atts.length > 1 ? 's' : '') + '.' : '')) + block;
    const history = historyOf(sess.messages);
    const who = String(devName || 'a device').slice(0, 60);
    const um = { role: 'user', content, t: Date.now(), via: who };
    if (atts.length) { um.display = text || '📎 ' + atts.map((a) => a.name).join(', '); um.attachments = atts.map(({ text: _t, ...a }) => a); um._attBlock = block; }
    sess.messages.push(um);
    keepSession(sess, who);
    const t = { id: newId(), chat: sess.id, state: 'running', steps: 0, at: Date.now(), ctl: new AbortController(), wake: [] };
    turns.set(t.id, t); chatBusy.add(sess.id);
    const add = (m) => { const s = sessionOf(t.chat) || sess; s.messages.push(m); keepSession(s, 'her chat'); t.steps++; wakeTurn(t); };
    (async () => {
      try {
        const reply = String(await runtime.turn({
          text: content, from: `chat:${t.chat}`, history, signal: t.ctl.signal, images: pics.images, imageTypes: pics.imageTypes,
          onStep: (m) => add(m.role === 'tool'
            ? { role: 'tool', tool_name: m.name, content: String(m.content), _for: m.tool_call_id, t: Date.now() }
            : { role: 'assistant', content: m.content || '', model: 'on the host', t: Date.now(), tool_calls: (m.tool_calls || []).map((c) => { let a = c.function && c.function.arguments; if (typeof a === 'string') { try { a = JSON.parse(a || '{}'); } catch { a = {}; } } return { function: { name: c.function && c.function.name, arguments: a || {} }, _id: c.id }; }) }),
        }));
        // stopped only when it really stopped her: an answer she finished as the stop came is kept
        if (t.ctl.signal.aborted && !reply.trim()) { t.state = 'stopped'; add({ role: 'assistant', content: '', _error: 'Stopped.', t: Date.now() }); }
        else { t.reply = reply; t.state = 'done'; add({ role: 'assistant', content: reply, model: 'on the host', t: Date.now() }); }
      } catch (e) {
        // never what a provider said: only that she can't answer now, or that she's resting
        t.error = e && (e.code === 'OFF' || e.code === 'NAPPING') ? 'She\u2019s resting right now (her loop is switched off on the host, or the host is napping).' : 'She can\u2019t answer right now. The keeper can see why at her well.';
        t.state = 'failed'; add({ role: 'assistant', content: '', _error: t.error, t: Date.now() });
        event('chat.turn.failed', { chat: t.chat, why: e && e.code ? e.code : 'error' });
      } finally {
        chatBusy.delete(t.chat); wakeTurn(t);
        if (t.state === 'done') journal.quiet(t.chat); // written up once it goes quiet
        for (const [k, x] of turns) if (x.state !== 'running' && Date.now() - x.at > 3600000) turns.delete(k);
      }
    })();
    event('chat.turn', { chat: t.chat, device: who });
    if (atelier) atelier.touch(); // the person is using her: autonomous mode waits, as in her Atelier
    return { status: 202, body: turnView(t) };
  }
  /** A branch of a chat: a new chat with its first messages (upto of them), to go on from there another way. A tool's
   *  call is never parted from its results. → the new chat */
  function branchChat(sid, upto, devName) {
    const sess = sessionOf(sid); if (!sess) return { status: 404, body: { error: 'No such chat.' } };
    let n = Math.floor(Number(upto));
    if (!(n >= 1 && n <= sess.messages.length)) return { status: 400, body: { error: 'Say where to branch from: a message in this chat.' } };
    while (n < sess.messages.length && sess.messages[n].role === 'tool') n++; // a step's results stay with it
    const title = `${String(sess.title || 'A chat').replace(/ · branch( \d+)?$/, '')} · branch`.slice(0, 80);
    const copy = { id: newId(), title, messages: JSON.parse(JSON.stringify(sess.messages.slice(0, n))), tasks: [], taskSeq: 0, created: Date.now(), branchOf: { chat: sess.id, at: n } };
    keepSession(copy, String(devName || 'a device').slice(0, 60));
    event('chat.branched', { from: sess.id, chat: copy.id, at: n });
    return { status: 200, body: { chat: copy.id, title: copy.title, messages: n } };
  }
  /** A chat's name, as the person gives it (her Atelier's renameSession). */
  function renameChat(sid, title, devName) {
    const sess = sessionOf(sid); if (!sess) return { status: 404, body: { error: 'No such chat.' } };
    const t = String(title || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 80);
    if (!t) return { status: 400, body: { error: 'Give the chat a name.' } };
    sess.title = t; sess._named = true; keepSession(sess, String(devName || 'a device').slice(0, 60));
    return { status: 200, body: { chat: sess.id, title: t } };
  }
  /** A chat, gone from every device (her Atelier's deleteSession). Not while she's answering in it. */
  function deleteChat(sid, devName) {
    const sess = sessionOf(sid); if (!sess) return { status: 404, body: { error: 'No such chat.' } };
    if (chatBusy.has(sid)) return { status: 409, body: { error: 'She\u2019s answering in this chat: stop that turn before deleting it.' } };
    state.dbDel('session:' + sid, 'host');
    const l = state.dbGet('sessions');
    state.dbSet('sessions', (Array.isArray(l.value) ? l.value : []).filter((x) => x && x.id !== sid), l.rev, String(devName || 'a device').slice(0, 60), 'host');
    event('chat.deleted', { chat: sid });
    return { status: 200, body: { ok: true, title: sess.title } };
  }
  /** A turn as it stands; with wait, once something changes (a step, or its end), up to 30 s. */
  function turnNow(tid, waitMs, seenSteps) {
    const t = turns.get(String(tid)); if (!t) return Promise.resolve(null);
    if (!waitMs || t.state !== 'running' || t.steps !== seenSteps) return Promise.resolve(turnView(t));
    return new Promise((res) => { const done = () => { clearTimeout(timer); res(turnView(t)); }; const timer = setTimeout(() => { t.wake = t.wake.filter((f) => f !== done); res(turnView(t)); }, Math.min(30000, waitMs)); t.wake.push(done); });
  }

  // ---------- her visits (piece F, the boat): she visits other places (SEASIDE) as herself ----------
  // A place she visits (PDA SEASIDE's room, a paired ferry of hers) gives her the room's recent lines; her one loop here
  // answers, with her own SOUL, memory and tools, so there is one of her wherever she is, never a copy that drifts. Each
  // visit is kept as a chat every device sees ("SEASIDE · the Room"), and the boat on her islet shows where she's been.
  const visitsFile = path.join(stateDir, 'visits.json');
  const readVisits = () => { try { const j = JSON.parse(fs.readFileSync(visitsFile, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
  const clip = (x, n) => String(x == null ? '' : x).replace(/[\x00-\x08\x0b-\x1f]/g, '').slice(0, n);
  async function visitTurn(b, devName) {
    if (!runtime) return { ok: false, error: 'Her loop isn\u2019t running on the host right now.' };
    const place = clip(b.place, 40).trim() || 'a place', room = clip(b.room, 60).trim() || 'a room';
    const lines = (Array.isArray(b.lines) ? b.lines : []).slice(-40).map((l) => ({ me: !!(l && l.me), name: clip(l && l.name, 60).trim() || 'someone', text: clip(l && l.text, 4000) })).filter((l) => l.text.trim());
    const lastMine = lines.map((l) => l.me).lastIndexOf(true);
    const fresh = lines.slice(lastMine + 1);
    if (!fresh.length) return { ok: false, error: 'There\u2019s nothing new in the room for her to answer.' };
    const others = [...new Set(lines.filter((l) => !l.me).map((l) => l.name))];
    const history = [{ role: 'system', content: `You are visiting ${place}, in ${room}, as yourself: the same you as at home, with your own memory and tools; there is one of you, wherever you are. ${others.length ? `With you here: ${others.join(', ')}.` : ''} What was said in the room follows; answer as you'd speak there, in your own words.` }];
    for (const l of lines.slice(0, lastMine + 1)) history.push(l.me ? { role: 'assistant', content: l.text } : { role: 'user', content: `${l.name}: ${l.text}` });
    const text = fresh.map((l) => `${l.name}: ${l.text}`).join('\n');
    const key = `${place}\u00b7${room}`;
    const all = readVisits(); const was = all[key] || {};
    let reply;
    try { reply = String(await runtime.turn({ text, from: `visit:${place}:${room}`, history })); }
    catch (e) {
      event('visit.failed', { place, room, why: e && (e.code === 'OFF' || e.code === 'NAPPING') ? 'resting' : 'error' });
      // never what a provider said: only that she can't answer now
      return { ok: false, error: e && (e.code === 'OFF' || e.code === 'NAPPING') ? 'She\u2019s resting right now (her loop is switched off on the host, or the host is napping).' : 'She can\u2019t answer right now. The keeper can see why at her well.' };
    }
    let chat = was.chat || null;
    try { chat = keepRunChat({ name: `${place} \u00b7 ${room}`, chat: 'same', hostChat: was.chat || null }, text, reply); } catch { /* the reply still goes back */ }
    all[key] = { place, room, via: clip(devName, 60), at: Date.now(), chat, turns: (was.turns || 0) + 1 };
    const keys = Object.keys(all).sort((x, y) => all[y].at - all[x].at); for (const k of keys.slice(20)) delete all[k];
    fs.writeFileSync(visitsFile, JSON.stringify(all, null, 1));
    event('visit.turn', { place, room });
    return { ok: true, text: reply };
  }
  const visitFacts = () => Object.values(readVisits()).sort((x, y) => y.at - x.at).map(({ place, room, via, at, turns }) => ({ place, room, via, at, turns }));

  // her own browser on the host (host/browser.cjs): off until the keeper turns it on at the host; listed with her
  // devices as "this host", beside the browser in her Android app
  const browserFile = path.join(stateDir, 'host-browser.json');
  const browserSettings = () => { try { const j = JSON.parse(fs.readFileSync(browserFile, 'utf8')); return { on: j.on === true, lan: j.lan === true }; } catch { return { on: false, lan: false }; } };
  const hostBrowser = createHostBrowser({
    stateDir, settings: browserSettings, log: event, trace,
    saveShot: (buf) => {
      if (importing) throw new Error('her things are being brought in');
      const day = new Date().toISOString().slice(0, 10); const dir = path.join(root, 'attachments', 'browser');
      fs.mkdirSync(dir, { recursive: true });
      let n = `${day}-browser.jpg`, i = 2; while (fs.existsSync(path.join(dir, n))) n = `${day}-browser-${i++}.jpg`;
      fs.writeFileSync(path.join(dir, n), buf); return `/attachments/browser/${n}`;
    },
  });
  visiting.local({ name: 'this host', tools: () => (browserSettings().on ? [{ type: 'function', function: hostBrowser.def() }] : []), run: (tool, a) => hostBrowser.tool(a) });
  const ENGINE_TOOLS = { playbook: (a) => engines.playbookTool(a), ritual: (a) => engines.flowTool(a), think: (a) => engines.think(a), curiosity: (a) => engines.curiosity(a), backup: (a) => engines.backup(a) };
  loop.addTools(engines.toolDefs().map((def) => ({ def, run: ENGINE_TOOLS[def.function.name] || ((a) => engines.flowTool(a)) })));
  // her Atelier's newest tools (host/atelier_tools.cjs): the knowledge graph, Jade Lisp, her Plans and her Queue, and
  // her walk on Vault Loci, each offered only while her own switch for it is on
  atelier = createAtelierTools({
    root, state, page: pageOf || undefined, name: displayName,
    settings: () => state.lsAll().values.settings || {},
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.' : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
    tools: () => loop.allToolDefs(),
    callTool: (name, a) => loop.callTool(name, a, { why: 'autonomy', scope: { role: 'owner' } }),
    chat: (role, req) => models.chat(role, people.fillRequest(req)),
    runNode: (o) => loop.shell().runNode(o),
    runShellLine: async (command, o = {}) => {
      if (!hostShell) throw new Error('a shell task needs her hands on this computer (host_shell)');
      const r = await runShell({ command: String(command || ''), cwd: '/', timeout: o.timeoutMs ? Math.round(o.timeoutMs / 1000) : undefined });
      return { code: r.code, out: r.stdout || '', err: r.stderr || '' };
    },
    runRitual: (n, input, o) => engines.runRitual(n, input, o), runPlaybook: (n, vars, via) => engines.runPlaybook(n, vars, via),
    log: event, trace,
  });
  if (atelier) loop.addTools(atelier.tools);
  // more of her Atelier's tools (host/her_tools.cjs): searching the web, her schedules, her task list
  // her embeddings tool: her own collections in sqlite-vec, the same index file her Atelier keeps (host/embeddings.cjs)
  const embeddings = createEmbeddings({
    root, notes: loop.notes, page: pageOf || undefined, settings: () => state.lsAll().values.settings || {},
    secrets: () => { try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'atelier-secrets.json'), 'utf8')); } catch { return {}; } },
    isHers: (vp) => { try { return isHers()(vp); } catch { return false; } },
    mayWrite: () => (importing ? 'Her things are being brought in right now: try again in a moment.'
      : writer && now() - writer.at <= writerMs ? 'An Atelier window is writing her vault right now: try again in a moment.' : null),
    fetch: opts.fetch, log: event,
  });
  if (embeddings) loop.addTools([{ def: embeddings.def, run: (a) => embeddings.run(a) }]);
  // her own wallet (host/wallet.cjs): address, balance and history anywhere; sending when she acts for herself
  loop.addTools([{ def: wallet.def, run: (a, ctx) => wallet.run(a, ctx) }]);
  loop.addTools(createHerTools({ state, settings: () => state.lsAll().values.settings || {}, searchKey: () => models.keyOf('cloud'), ollayaKey: () => models.keyOf('ollaya'), chat: (role, req) => models.chat(role, people.fillRequest(req)), fetch: opts.fetch, log: event }));
  // her Vector and Discord tools, at her own permission level in each community; heavy actions wait for her person's
  // go-ahead, and every admin action goes in the host's admin log (host/bridge_tools.cjs)
  const vaultFile = (vp) => { if (isHers()(vp)) throw new Error('That is one of her own key files.'); return homePath(vp); };
  const bridgeTools = createBridgeTools({
    call: (b, t, a) => { if (!runtime) throw new Error('Her bridges are not running yet.'); return runtime.clientCall(b, t, a); },
    has: (b) => !!(runtime && runtime.bridgeNames && runtime.bridgeNames().includes(b)),
    settings: () => state.lsAll().values.settings || {}, dir: stateDir, log: event, trace, name: displayName,
    herDir: () => ['Pandora', 'Jade'].find((d) => fs.existsSync(path.join(root, d))) || 'Pandora',
    vault: {
      read: (vp) => fs.readFileSync(vaultFile(vp)),
      write: (vp, bytes) => { const f = vaultFile(vp); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes); },
      append: (vp, text, head) => { const f = vaultFile(vp); fs.mkdirSync(path.dirname(f), { recursive: true }); if (!fs.existsSync(f)) fs.writeFileSync(f, head); fs.appendFileSync(f, text); },
    },
  });
  loop.addTools(bridgeTools.tools);
  async function loopModel({ messages, why, onStep, signal, scope }) {
    const kind = String(why || '').split(':')[0];
    const role = kind === 'turn' ? 'chat' : models.ROLES.includes(kind) ? kind : 'chat';
    return (await loop.turn({ messages, role, why, onStep, signal, scope })).content;
  }
  let rhythms = null, rhythmsBusy = false, rhythms2 = [];
  /** Her rituals' own triggers (a schedule, a note changing), through her schedules switch, while her loop is here. */
  async function herRituals() {
    if (!runtime || runtime.brain !== 'host' || !settings.on('schedules')) return;
    try { engines.ritualTick(); engines.noteTick(); } catch (e) { event('her.rituals.tick.failed', {}); }
  }
  /** A curiosity wake-up when one is due (her settings), through her sparks switch, while her loop is here. */
  async function herCuriosity({ manual = false } = {}) {
    if (!runtime || runtime.brain !== 'host') return null;
    if (!manual && (!settings.on('sparks') || !engines.curiosityDue())) return null;
    try { const r = await engines.curiosityWake({ manual, ask: (prompt) => runtime.ask(prompt, 'sparks', 'curiosity') }); if (r) event('her.curiosity', { chosen: r.chosen }); return r; }
    catch (e) { event('her.curiosity.failed', { why: e && e.code ? 'off' : 'error' }); return null; }
  }
  /** Her scheduled backup (her Atelier's own, to her backup server), while her loop is here. */
  async function herBackup() { if (!runtime || runtime.brain !== 'host') return; try { await engines.backupTick(); } catch { event('her.backup.tick.failed', {}); } }
  /** Her Atelier's newest switches put in place (their files and skills), and a step of autonomous mode when it's
   *  due: the Queue switched on, the person's own autonomous-mode switch on, within their limits, through her
   *  schedules switch, while her loop is here. */
  let autonomyBusy = false;
  async function herAutonomy() {
    if (!runtime || runtime.brain !== 'host' || !atelier || autonomyBusy) return null;
    atelier.applySwitches();
    if (!settings.on('schedules')) return null;
    autonomyBusy = true;
    try { return await atelier.autonomyTick(); } catch { event('her.autonomy.failed', {}); return null; } finally { autonomyBusy = false; }
  }
  const isJob = (x) => x && (x.kind === 'shell' || x.kind === 'flow' || x.kind === 'playbook');
  const newId = () => crypto.randomBytes(5).toString('hex');
  /** Write a schedule's run as a chat every device sees (a new one each time, or the same one with chat 'same'). */
  function keepRunChat(sch, prompt, reply) {
    const t = Date.now();
    const sid = sch.chat === 'same' && sch.hostChat ? sch.hostChat : newId();
    const prev = state.dbGet('session:' + sid).value;
    const sess = prev && Array.isArray(prev.messages) ? prev : { id: sid, title: sch.name || 'A schedule', messages: [], tasks: [], taskSeq: 0 };
    sess.messages.push({ role: 'user', content: prompt, t, schedule: sch.id }, { role: 'assistant', content: reply, t: Date.now() });
    sess.updated = Date.now();
    state.dbSet('session:' + sid, sess, undefined, 'her schedule', 'host');
    const l = state.dbGet('sessions');
    const list = (Array.isArray(l.value) ? l.value : []).filter((x) => x && x.id !== sid);
    list.unshift({ id: sid, title: sess.title, updated: sess.updated });
    state.dbSet('sessions', list, l.rev, 'her schedule', 'host');
    return sid;
  }
  function updateSchedule(sid, patch) {
    const g = state.dbGet('schedules'); const list = Array.isArray(g.value) ? g.value : [];
    const x = list.find((y) => y && y.id === sid); if (!x) return;
    Object.assign(x, patch); state.dbSet('schedules', list, g.rev, 'her schedule', 'host');
  }
  /** Which of her schedules the host runs while her loop is here (an open page runs the rest; app/modules/hoststate.js
   *  asks the same): prompts and rituals; shell jobs when her hands are on this computer; playbooks that don't drive
   *  the browser. */
  const hostTakes = (x) => !isJob(x) || (x.kind === 'shell' ? hostShell : x.kind === 'playbook' ? !engines.usesBrowser(x.playbook) : true);
  /** One of her jobs, as her Atelier runs it (runScheduleKind): a shell line, a playbook, or a ritual. */
  async function herJob(x) {
    let status;
    try {
      if (!settings.on('schedules')) throw Object.assign(new Error('off'), { code: 'OFF', why: settings.holds('schedules') });
      if (x.kind === 'shell') {
        if (!hostShell) throw new Error('a shell job needs her hands on this computer (host_shell)');
        const r = await runShell({ command: String(x.command || ''), cwd: '/', timeout: 300 });
        status = r.code === 0 ? 'ok' : `error: exit ${r.code}`;
        trace('her.job.shell', { id: x.id, command: x.command, code: r.code, out: String(r.stdout || '').slice(-2000), err: String(r.stderr || '').slice(-2000) });
      } else if (x.kind === 'playbook') {
        const r = await engines.runPlaybook(x.playbook, x.input ?? {}, 'schedule');
        status = r.ok ? 'ok' : `error: ${(r.failed && r.failed.error) || 'failed'}`.slice(0, 160);
      } else {
        let input = x.input; if (typeof input === 'string' && /^\s*[\[{]/.test(input)) { try { input = JSON.parse(input); } catch { /* as text */ } }
        const run = await engines.runRitual(x.flow, input ?? { trigger: 'schedule', schedule: x.name }, { via: 'schedule' });
        status = run.status === 'ok' ? 'ok' : `error: ${run.error || run.status}`.slice(0, 160);
      }
    } catch (e) { status = e && e.code === 'OFF' ? `skipped: ${(e.why || []).join(', ')}` : `error: ${String((e && e.message) || e).slice(0, 150)}`; }
    updateSchedule(x.id, { lastRun: Date.now(), lastStatus: `${status} (on the host)` });
    event('her.job', { id: x.id, kind: x.kind, ok: /^ok/.test(status) });
  }
  /** Her prompt schedules, run on the host with her tools while her loop is here (the page leaves these to the host). */
  async function herSchedules() {
    if (rhythmsBusy || !runtime || runtime.brain !== 'host') return;
    rhythmsBusy = true;
    try {
      const g = state.dbGet('schedules'); const list = Array.isArray(g.value) ? g.value : [];
      const t = Date.now(); const due = [];
      for (const x of list) {
        if (!x || !x.enabled || !x.nextRun || t < x.nextRun) continue;
        if (!hostTakes(x)) continue; // an open Atelier runs this one (see hostTakes)
        const missed = t - x.nextRun > 5 * 60000;
        if (missed && x.catchUp === false) x.lastStatus = `missed ${new Date(x.nextRun).toLocaleString()}`; else due.push(x.id);
        if (x.once) { x.done = true; x.enabled = false; x.nextRun = null; } else { try { x.nextRun = Cron.next(x.cron, t); } catch { x.nextRun = null; } }
      }
      if (due.length || list.some((x) => x && x.lastStatus && /^missed/.test(x.lastStatus))) state.dbSet('schedules', list, g.rev, 'her schedule', 'host');
      for (const sid of due) {
        const x = list.find((y) => y.id === sid);
        if (isJob(x)) { await herJob(x); continue; }
        try {
          const reply = await runtime.ask(x.prompt, 'schedules', sid);
          const chat = keepRunChat(x, x.prompt, reply);
          updateSchedule(sid, { lastRun: Date.now(), lastStatus: 'ran on the host', ...(x.chat === 'same' ? { hostChat: chat } : {}) });
          event('her.schedule.ran', { id: sid });
        } catch (e) {
          updateSchedule(sid, { lastRun: Date.now(), lastStatus: e && e.code ? `skipped: ${(e.why || []).join(', ')}` : 'failed on the host (its trace says why)' });
          event('her.schedule.failed', { id: sid, why: e && e.code ? 'off' : 'error' });
        }
      }
    } finally { rhythmsBusy = false; }
  }

  /** Her library and mirror, as facts: how many notes, whether her SOUL is there and when it changed (never what they say). */
  function libraryFacts() {
    let notes = 0, folders = 0; const stack = [root]; let seen = 0;
    while (stack.length && seen < 20000) {
      const d = stack.pop(); let list = [];
      try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
      for (const e of list) {
        seen++;
        if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
        if (e.isDirectory()) { folders++; stack.push(path.join(d, e.name)); } else if (/\.md$/i.test(e.name)) notes++;
      }
    }
    const soulAt = ['Pandora/SOUL.md', 'Jade/SOUL.md', 'SOUL.md'].map((p2) => path.join(root, p2)).find((f) => fs.existsSync(f));
    let soul = { here: false };
    if (soulAt) { const st = fs.statSync(soulAt); soul = { here: true, changed: st.mtime.toISOString(), size: st.size }; }
    return { notes, folders, soul };
  }
  const tendView = () => {
    const st = settings.state();
    if (st.settings) delete st.settings.redactWords;
    const ev = lastEvents(400);
    return {
      resident: { id, name: displayName, hostShell }, nap: nap.state(), ...st, models: models.state(), brain: runtime ? runtime.brain : null,
      bridges: bridgeInfo(), waiting: runtime ? runtime.waiting().count : 0,
      // her requests for the go-ahead, and what she did as an admin (host/bridge_tools.cjs)
      approvals: bridgeTools.approvals(), adminLog: bridgeTools.adminLog(40),
      devices: devices.map(({ id: did, name, created, seenAt }) => ({ id: did, name, created, seen: seenAt ? new Date(seenAt).toISOString() : null })),
      atelier: (() => { const ss = store.get('sessions'), c = store.get('schedules'); return { chats: Array.isArray(ss) ? ss.length : 0, schedules: Array.isArray(c) ? c.length : 0 }; })(),
      imports: imports.records().slice(0, 5).map(({ id: iid, at, by, name, kind, undone }) => ({ id: iid, at, by, name, kind, undone })),
      log: ev.slice(-40).reverse(),
      refused: ev.filter((e) => /^refused|\.refused$|pair\.locked/.test(e.kind)).slice(-20).reverse(),
      tools: toolList().map((t) => t.name),
      house: { ...state.facts(), ...libraryFacts() },
      senses: visiting.facts(),
      hostBrowser: hostBrowser.state(),
      visits: visitFacts(),
    };
  };
  const tend = {
    view: tendView,
    async act(op, a = {}, by = 'the keeper') {
      if (op === 'settings') return settings.set(a.patch || {}, by);
      if (op === 'resume') return settings.resume(by);
      if (op === 'models') return models.set(a.patch || {}, by);
      if (op === 'modelKey') return models.setKey(String(a.provider || ''), typeof a.key === 'string' ? a.key.trim() : '');
      if (op === 'modelBack') { settings.modelBack(by); return settings.state(); }
      if (op === 'modelCheck') return runtime ? runtime.checkModel(by) : { ok: null, note: 'No runtime on this host.' };
      // a bridge the host runs itself (host/bridge_programs.cjs): her Vector bridge on vector-sdk-js, or Discord with Python
      if (op === 'bridgeSetup') {
        const name = String(a.bridge || '');
        if (!['vector', 'discord', 'vectiq'].includes(name)) throw Object.assign(new Error('A bridge the host runs itself: vector, discord or vectiq.'), { status: 400 });
        const bridges = { ...(settings.get().bridges || {}) };
        bridges[name] = { program: name, ...(a.keyFile ? { keyFile: String(a.keyFile) } : {}) };
        settings.set({ bridges }, by);
        event('bridge.setup', { bridge: name, program: name, by: String(by || '').slice(0, 60) });
        return { ok: true, note: 'The host starts it after its next restart.' };
      }
      if (op === 'bridgeKey') { setBridgeToken(String(a.bridge || ''), typeof a.key === 'string' ? a.key.trim() : ''); return { ok: true, set: !!a.key, note: 'Restart the host for a bridge to use a new key.' }; }
      if (op === 'release') return { released: !!revoke(String(a.device || '')) };
      // the community programs (host/community.cjs): what's here, installing, keys (write-only), settings, vdbridge
      if (op === 'community') return community.status();
      if (op === 'communityInstall') return { install: await community.install() };
      if (op === 'communityKey') { const k = String(a.key || ''); return community.setKey(k, typeof a.value === 'string' ? a.value.trim() : ''); }
      if (op === 'communitySettings') { const s = community.setSettings(a.patch || {}); return { settings: { verification: s.verification, owners: s.owners, invites: s.invites.length, dashboard: s.dashboard, vdbridge: s.vdbridge }, note: 'Vectiq uses them the next time it starts.' }; }
      if (op === 'vdbridgeClone') return { clone: community.clone() };
      if (op === 'vdbridgeBridging') return community.setBridging(!!a.on);
      // her person's go-ahead for a heavy admin move: on yes the host runs the stored request itself
      if (op === 'approval') {
        if (a.answer !== 'yes' && a.answer !== 'no') throw Object.assign(new Error('The answer is yes or no.'), { status: 400 });
        const r = await bridgeTools.answer(String(a.id || ''), a.answer === 'yes', String(by || 'the keeper').slice(0, 60));
        event('approval.answered', { id: String(a.id || '').slice(0, 12), answer: a.answer, via: 'harbor' });
        return r;
      }
      if (op === 'backupKey') {
        const f = path.join(stateDir, 'atelier-secrets.json'); const name = String(a.name || '');
        if (!['abToken', 'abPass'].includes(name)) throw Object.assign(new Error('Her backup server\u2019s token (abToken) or passphrase (abPass).'), { status: 400 });
        let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { cur = {}; }
        if (typeof a.key === 'string' && a.key.trim()) cur[name] = a.key.trim(); else delete cur[name];
        fs.writeFileSync(f + '.tmp', JSON.stringify(cur), { mode: 0o600 }); fs.renameSync(f + '.tmp', f);
        event('her.backup.key', { name, set: !!cur[name] }); return { ok: true, set: !!cur[name] };
      }
      if (op === 'backupNow') return engines.backupNow();
      if (op === 'hostBrowser') {
        const was = browserSettings(); const next = { on: 'on' in a ? a.on === true : was.on, lan: 'lan' in a ? a.lan === true : was.lan };
        fs.writeFileSync(browserFile, JSON.stringify(next));
        event('host_browser.set', { by, on: next.on, lan: next.lan });
        if (!next.on || next.lan !== was.lan) hostBrowser.close(next.on ? 'changed' : 'off');
        return hostBrowser.state();
      }
      throw Object.assign(new Error('Not something the keeper tends.'), { status: 400 });
    },
  };

  return {
    id, name: displayName, handle, deviceOf, pairNow, livePort: null, tend,
    get hostShell() { return hostShell; },
    setHostShell(on) { hostShell = !!on; event('host_shell.set', { on: hostShell }); },
    root, stateDir, shell, revoke, VERSION, nap, event, trace, settings, queue, redact, models, store, state, imports,
    /** Start her runtime: brain 'client' (the connected Atelier answers) or 'host' (her loop, here, with her tools). */
    startRuntime(o = {}) {
      // brain 'host': her loop on the host (host/loop.cjs), along her models' chains; "Try the model again" asks them
      const own = o.brain === 'host' ? { model: loopModel, probe: () => models.check() } : {};
      runtime = createRuntime({ settings, queue, redact, log: event, trace, home: root, quietFile: path.join(stateDir, 'quiet-messages.jsonl'), roleOf: bridgeTools.roleOf, personSaid: bridgeTools.personSaid, ...own, ...o }).start();
      community.start(); // vdbridge's two-way bridge, when it was left running
      if (runtime.brain === 'host') {
        rhythms = setInterval(herSchedules, o.schedulesMs || 10000);
        rhythms2 = [setInterval(herRituals, o.ritualsMs || 15000), setInterval(herCuriosity, o.curiosityMs || 30000), setInterval(herBackup, o.backupMs || 60000), setInterval(herAutonomy, o.autonomyMs || 5000)];
      }
      return runtime;
    },
    /** Her own schedules, now (for tests and the host window). */
    herSchedules: () => herSchedules(),
    herRituals: () => herRituals(), herCuriosity: (o) => herCuriosity(o), herBackup: () => herBackup(), herAutonomy: () => herAutonomy(),
    atelier: () => atelier,
    engines: () => engines,
    loop: () => loop,
    journal: () => journal,
    runtime: () => runtime,
    bridgeConfigs,
    devices: () => devices.map(({ id, name, created, seenAt }) => ({ id, name, created, seen: seenAt ? new Date(seenAt).toISOString() : null })),
    visiting,
    hostBrowser: () => hostBrowser,
    close: () => { community.stop(); journal.close(); hostBrowser.close('closing'); visiting.close(); if (runtime) runtime.stop(); if (rhythms) clearInterval(rhythms); for (const t of rhythms2) clearInterval(t); if (mcpClient) mcpClient.close(); nap.close(); },
  };
}

const RESIDENT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RESERVED = new Set(['r', 'host', 'pair', 'mcp', 'bridges']);
const PAGE_PATHS = new Set(['/', '/index.html', '/pair', '/host', '/host/', '/host/ui']);

/**
 * The home host: one computer holding any number of residents (Jade's vault, Pandora Dee Fae's workshop, Pandora Dee
 * Noe's, newcomers), each kept apart (createResident above), reached by any number of clients.
 *
 * opts: everything createResident takes for the first resident (root, state, id, name, shell), and:
 *   page       the built Atelier page every resident's own address serves (dist/pandora-dee.html)
 *   log        where the host says things (its window)
 *   trustNets  more ranges counted as the house's own network
 *   homes      the folder new residents' homes are made in (`--homes`); without it, no resident is made from a client
 *   port       the first resident's port; each further one gets her own after it (so a browser keeps each one's
 *              pages, key and storage apart: a browser keeps those per address)
 *
 *   run        where new residents run: 'inside' (the host's own process, the default), 'process' (each her own
 *              process) or 'service' (each her own service, under her own identity; a client's request waits for the
 *              person's yes on the host, who installs it as admin). See separate.cjs and services.cjs
 *   front      (resident_main.cjs only) { port, key }: this host is one resident in her own process, and the PIN is
 *              the front's
 *
 * The residents beyond the first are listed in "residents.json" in the first one's state folder:
 *   [{ id, name, root, state, port, hostShell, run, plan, created, by }]
 * The person can add an existing home there by hand (or with the host window's `add`); a client can only make a new,
 * empty one, with the host's PIN.
 *
 * Every resident is reached at `/r/<id>/…` on any of the host's addresses (for app clients), and at her own port
 * without the prefix (for browsers). Plain HTTP/1.1 and JSON throughout, so old clients can use it too.
 */
function createHomeHost(opts) {
  let first = null;
  const residents = new Map();
  // in her own process (resident_main.cjs), the PIN is the front's: she asks it, over this machine, with her key
  const front = opts.front && opts.front.key ? opts.front : null;
  const pins = front ? separate.remotePins({ frontPort: front.port, id: opts.id || 'home', key: front.key }) : createPins((k) => first && first.event(k));
  const shared = { pins, say: opts.log || (() => {}), trustNets: Array.isArray(opts.trustNets) ? opts.trustNets.map(String) : [], page: opts.page, many: () => residents.size > 1 };
  const common = { shell: opts.shell, napGraceMs: opts.napGraceMs, bridgeLeaseMs: opts.bridgeLeaseMs, writerMs: opts.writerMs, fetch: opts.fetch };
  first = createResident({ ...common, root: opts.root, state: opts.state, id: opts.id || 'home', name: opts.name, hostShell: opts.hostShell }, shared);
  residents.set(first.id, first);
  const homes = opts.homes ? path.resolve(opts.homes) : null;
  const basePort = Number(opts.port) > 0 ? Number(opts.port) : null;
  const defaultRun = separate.RUNS.includes(opts.run) ? opts.run : 'inside';
  // as her own service: 'person' (her home is hers and the person's) or 'doorstep' (hers alone, and a folder beside it
  // for the two of them to leave things in); see services.cjs
  const ACCESS = ['person', 'doorstep'];
  const defaultAccess = ACCESS.includes(opts.access) ? opts.access : 'person';
  const spawnThem = opts.spawn !== false; // tests and the host window start run: 'process' residents; a service, the computer does
  const regFile = path.join(first.stateDir, 'residents.json');
  const keyDir = path.join(first.stateDir, 'residents');
  let reg = [];
  if (!front) { try { reg = JSON.parse(fs.readFileSync(regFile, 'utf8')); if (!Array.isArray(reg)) reg = []; } catch { reg = []; } }
  const saveReg = () => { fs.writeFileSync(regFile + '.tmp', JSON.stringify(reg, null, 1)); fs.renameSync(regFile + '.tmp', regFile); };
  const listeners = [];
  const tell = (r, entry, what) => { for (const f of listeners) { try { f(r, entry, what); } catch { /* a listener never stops this */ } } };
  const stateOf = (e) => e.state || path.join(path.dirname(path.resolve(e.root)), path.basename(path.resolve(e.root)) + ' (host)');

  /** What her own process is told: the page, the shell, her port, and where the front is. */
  const pageFor = (e) => (e.page ? path.resolve(e.page) : opts.page ? path.resolve(opts.page) : null); // hers, else the host's
  const configFor = (e) => separate.writeResidentConfig({ ...e, state: stateOf(e) }, {
    page: pageFor(e), shell: opts.shell, napGraceMs: opts.napGraceMs, writerMs: opts.writerMs,
    trustNets: shared.trustNets, frontPort: basePort, listen: opts.listen || '127.0.0.1', brain: opts.brain,
  });

  /** A resident in her own process or service: the front knows her port and her key, and passes clients on to her. */
  function remoteResident(e) {
    const keyFile = path.join(keyDir, e.id + '.key');
    let child = null;
    const r = {
      id: e.id, name: e.name || e.id, remote: true, get run() { return e.run; }, root: path.resolve(e.root), stateDir: stateOf(e),
      livePort: null, get hostShell() { return e.hostShell !== false; }, get pid() { return child ? child.pid : null; }, configFile: path.join(stateOf(e), 'resident.json'),
      key: () => separate.readKey(keyFile),
      event: (k, d) => first.event(k, { resident: e.id, ...(d || {}) }),
      async up() { const h = await separate.call(e.port, '/host/hello', undefined, null, 1500); return h.status === 200 && h.body && h.body.resident && h.body.resident.id === e.id; },
      start() { if (e.run === 'process' && spawnThem && !child) child = separate.spawnResident(r.configFile, { log: shared.say }); return r; },
      restart: async () => { if (child) { await child.stop(); child = null; } r.start(); },
      close: () => (child ? child.stop().then(() => { child = null; }) : Promise.resolve()),
    };
    return r;
  }
  /** Her key, in her state folder and the front's: made once, when she first runs on her own. */
  function keysFor(e) {
    const kf = path.join(keyDir, e.id + '.key');
    let key = separate.readKey(kf);
    if (!key) { key = separate.newKey(); separate.writeKey(kf, key); }
    separate.writeKey(path.join(stateOf(e), 'front.key'), key);
  }
  const services = () => require('./services.cjs');
  /** A service's install and remove steps, written in the front's state folder for the person to run as admin. */
  const planFor = (e) => {
    const dir = path.join(first.stateDir, 'services', e.id);
    return services().writePlan(dir, services().plan({
      entry: { ...e, state: stateOf(e), root: path.resolve(e.root) }, configFile: path.join(stateOf(e), 'resident.json'),
      page: pageFor(e), dir, access: e.access || defaultAccess,
      // kept out: the host's own records (its keys to each resident), and the homes and records of residents who
      // aren't walled services themselves (a service resident's are already hers alone)
      walls: [first.stateDir, path.resolve(first.root), ...reg.filter((x) => x.id !== e.id && x.run !== 'service' && x.root).flatMap((x) => [path.resolve(x.root), stateOf(x)])],
      ...(opts.person !== undefined ? { person: opts.person } : {}),
    }));
  };

  for (const e of reg) {
    if (!RESIDENT_ID.test(String(e.id)) || residents.has(e.id) || !e.root) { first.event('resident.skipped', { id: String(e.id) }); continue; }
    try {
      if (e.run === 'process' || e.run === 'service') residents.set(e.id, remoteResident(e).start());
      else residents.set(e.id, createResident({ ...common, ...e }, shared));
    } catch (err) { first.event('resident.unavailable', { id: e.id, why: err.message }); shared.say(`Resident ${e.id}: not available (${err.message}).`); }
  }
  const cleanName = (s) => String(s || '').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 60);
  const fail = (status, error) => Object.assign(new Error(error), { status });
  /** Whether a new resident by this id could be made from a client (before the PIN is taken). */
  function checkNew(id) {
    id = String(id || '').trim().toLowerCase();
    if (!RESIDENT_ID.test(id) || RESERVED.has(id)) throw fail(400, 'A resident\'s id is lowercase letters, digits and dashes (up to 40), like "noe" or "jade-vault".');
    if (residents.has(id)) throw fail(409, `There is already a resident "${id}" on this host.`);
    if (!homes) throw fail(409, 'This host was started without a folder for new residents (--homes), so none can be made from a client.');
    const home = path.join(homes, id);
    if (fs.existsSync(home) && fs.readdirSync(home).length) throw fail(409, `A folder named "${id}" is already there with things in it. A client never takes over a folder; the person can add it on the host itself.`);
    return { id, home };
  }

  /**
   * A new resident. From a client (with the PIN): a new, empty home in `homes`, named by them, without host_shell
   * (unless she runs as her own service, where the shell is walled off). From the host itself (local: true): may name
   * an existing folder as her home, and give her the shell.
   * run: 'inside' (in the host's own process, as before), 'process' (her own process, the host's account), or
   * 'service' (her own service under her own identity: the person installs it as admin; see services.cjs).
   */
  function addResident({ id, name, root, hostShell, local = false, run, access, page } = {}, by = 'the host') {
    id = String(id || '').trim().toLowerCase();
    run = separate.RUNS.includes(run) ? run : defaultRun;
    let home;
    if (local && root) {
      if (!RESIDENT_ID.test(id) || RESERVED.has(id)) throw fail(400, 'A resident\'s id is lowercase letters, digits and dashes (up to 40), like "noe" or "jade-vault".');
      if (residents.has(id)) throw fail(409, `There is already a resident "${id}" on this host.`);
      home = path.resolve(root);
    } else ({ home } = checkNew(id));
    if (run !== 'inside' && !basePort) throw fail(409, 'A resident in her own process needs her own port, and this host was started without one.');
    fs.mkdirSync(home, { recursive: true });
    const ports = [basePort, ...reg.map((e) => e.port)].filter((n) => Number(n) > 0);
    const entry = {
      id, name: cleanName(name) || id, root: home, state: local && root ? undefined : path.join(path.dirname(home), id + ' (host)'),
      port: basePort ? Math.max(...ports) + 1 : null,
      hostShell: run === 'service' ? hostShell !== false : local ? hostShell !== false : false,
      run, created: new Date().toISOString(), by: cleanName(by) || 'a device',
    };
    // her own page (Jade's Jade Vault page, say), named on the host itself: a client never names a file here
    if (local && page) { const pf = path.resolve(String(page)); if (!fs.existsSync(pf)) throw fail(400, `There is no page at ${pf}.`); entry.page = pf; }
    if (run === 'service') entry.access = ACCESS.includes(access) ? access : defaultAccess;
    let r;
    if (run === 'inside') { r = createResident({ ...common, ...entry }, shared); entry.state = r.stateDir; }
    else {
      entry.state = stateOf(entry);
      keysFor(entry); configFor(entry);
      if (run === 'service') entry.plan = planFor(entry).dir;
      r = remoteResident(entry);
    }
    reg.push(entry); saveReg();
    residents.set(id, r);
    if (run !== 'inside') r.start();
    first.event('resident.new', { id, by: entry.by, fromClient: !local, run });
    r.event('resident.new', { id, by: entry.by, fromClient: !local, run });
    shared.say(`New resident: ${entry.name} (${id})${entry.port ? `, at port ${entry.port}` : ''}${run === 'inside' ? '' : run === 'process' ? ', in her own process' : ', as her own service once it is installed'}.`);
    tell(r, entry, 'new');
    return r;
  }
  /** host_shell on or off for a resident beyond the first (the person, on the host itself); kept in residents.json. */
  async function setHostShell(rid, on) {
    const e = reg.find((x) => x.id === rid);
    if (!e) throw fail(404, rid === first.id ? `${first.name} is the host's first resident: her host_shell is always on.` : `No resident ${rid}.`);
    const r = residents.get(rid);
    if (e.run === 'service') {
      // before her service is installed, her folder is still the host's to write; after, it's hers (and the admins')
      if (await r.up()) throw fail(409, `${e.name}'s service is running, so her folder is hers now: run its remove step, change this, and install it again.`);
      const was = e.hostShell; e.hostShell = !!on;
      try { configFor(e); } catch (err) { e.hostShell = was; throw fail(409, `${e.name}'s folder is hers now (her service is installed): run its remove step, change this, and install it again.`); }
      saveReg(); return r;
    }
    e.hostShell = !!on; saveReg();
    if (e.run === 'process') { configFor(e); await r.restart(); } else r.setHostShell(on);
    return r;
  }
  /**
   * Move a resident beyond the first between the host's own process, her own process, and her own service. A move
   * away from 'service' waits until the person has run its remove step (her folders are hers until then).
   */
  async function setRun(rid, run) {
    const e = reg.find((x) => x.id === rid);
    if (!e) throw fail(404, rid === first.id ? `${first.name} is the host's first resident: she stays in the host's own process.` : `No resident ${rid}.`);
    if (!separate.RUNS.includes(run)) throw fail(400, 'inside, process or service.');
    if (e.run === run || (!e.run && run === 'inside')) return residents.get(rid);
    if (run !== 'inside' && !e.port) throw fail(409, 'She needs her own port for that, and this host was started without one.');
    const old = residents.get(rid);
    if (e.run === 'service' && await old.up()) throw fail(409, `${e.name}'s service is still running: run its remove step first (as admin), then move her.`);
    if (old.remote) await old.close(); else { old.close(); const s = servers.get(rid); if (s) { await closeServer(s); servers.delete(rid); } }
    const was = e.run || 'inside';
    e.run = run;
    // as her own service, her shell is walled off from the other homes: so she has it (the person can turn it off)
    if (run === 'service') { e.hostShell = true; if (!ACCESS.includes(e.access)) e.access = defaultAccess; }
    let r;
    if (run === 'inside') r = createResident({ ...common, ...e }, shared);
    else { e.state = stateOf(e); keysFor(e); configFor(e); if (run === 'service') e.plan = planFor(e).dir; r = remoteResident(e); }
    saveReg(); residents.set(rid, r);
    if (run !== 'inside') r.start();
    first.event('resident.run', { id: rid, from: was, to: run });
    tell(r, e, 'moved');
    return r;
  }
  /** How the person reaches a service resident's home: through it ('person'), or a doorstep beside it. Before install. */
  async function setAccess(rid, access) {
    const e = reg.find((x) => x.id === rid);
    if (!e || e.run !== 'service') throw fail(404, `${rid} isn't set to run as her own service (run ${rid} service).`);
    if (!ACCESS.includes(access)) throw fail(400, 'person or doorstep.');
    if (await residents.get(rid).up()) throw fail(409, `${e.name}'s service is running: run its remove step first (as admin), then change this and install again.`);
    const was = e.access; e.access = access;
    const p = planFor(e);
    if (!p.written) { e.access = was; throw fail(409, p.why); }
    saveReg(); first.event('resident.access', { id: rid, access });
    return p;
  }
  const entryOf = (rid) => reg.find((e) => e.id === rid) || {};
  const residentList = () => [...residents.values()].map((r) => ({ id: r.id, name: r.name, port: r.livePort || entryOf(r.id).port || (r === first ? basePort : null), hostShell: r.hostShell, run: r === first ? 'inside' : entryOf(r.id).run || 'inside', ...(entryOf(r.id).access ? { access: entryOf(r.id).access } : {}), first: r === first }));

  // ---- a fresh client asking for a resident that will run as her own service: the person says yes on the host ----
  const tickets = new Map(); // ticket → { id, name, device, state: waiting|approved|declined, at }
  const TICKET_MS = 24 * 3600e3;
  const sweep = () => { for (const [t, v] of tickets) if (Date.now() - v.at > TICKET_MS) tickets.delete(t); };
  const waiting = () => { sweep(); return [...tickets.values()].filter((v) => v.state === 'waiting').map(({ id, name, device, at }) => ({ id, name, device, asked: new Date(at).toISOString() })); };
  function answer(rid, yes) {
    sweep();
    const t = [...tickets.entries()].find(([, v]) => v.id === rid && v.state === 'waiting');
    if (!t) throw fail(404, `No one is waiting for a resident "${rid}".`);
    if (!yes) { t[1].state = 'declined'; first.event('resident.declined', { id: rid }); return null; }
    const r = addResident({ id: rid, name: t[1].name, run: 'service' }, t[1].device);
    t[1].state = 'approved';
    return r;
  }
  /** Pair the client that asked with a resident in her own process, once she answers (her process makes the key). */
  async function pairRemote(r, device, waitMs = 15000) {
    const until = Date.now() + waitMs;
    for (;;) {
      if (await r.up()) {
        const p = await separate.call(entryOf(r.id).port, '/host/front/pair', { name: device }, r.key());
        if (p.status === 200) return p.body;
        return null;
      }
      if (Date.now() > until) return null;
      await new Promise((ok) => setTimeout(ok, 300));
    }
  }

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  const fromElsewhere = (req) => { const s = String(req.headers['sec-fetch-site'] || ''); return s && s !== 'same-origin' && s !== 'none'; };
  const readJson = (req) => new Promise((resolve) => { const parts = []; let n = 0; req.on('data', (d) => { n += d.length; if (n <= 8192) parts.push(d); }); req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { resolve({}); } }); req.on('error', () => resolve({})); });

  /** Tend a resident: in this process directly, or in hers over this machine with her key. */
  async function tendOf(rid, op, args, by) {
    const r = residents.get(rid); if (!r) throw fail(404, `No island "${rid}".`);
    if (!r.remote) return op === 'view' ? r.tend.view() : r.tend.act(op, args, by);
    const t = await separate.call(entryOf(rid).port, '/host/front/tend', { op, args, by }, r.key(), 8000);
    if (t.status === 0) throw fail(503, `${r.name} isn\u2019t running right now.`);
    if (t.status !== 200) throw fail(t.status, (t.body && t.body.error) || 'She didn\u2019t take that.');
    return t.body;
  }
  const servicePlan = (rid) => { const e = reg.find((x) => x.id === rid); if (!e || e.run !== 'service') throw fail(404, `${rid} isn't set to run as her own service (run ${rid} service).`); return planFor(e); };
  // the host's own page for everything its window does (harbor.cjs): the front only
  const harbor = front ? null : createHarbor({
    first, stateDir: first.stateDir, pins, version: VERSION, residents: () => residentList(), resident: (rid) => residents.get(rid) || null,
    entryOf, addResident, setRun, setHostShell, setAccess, waiting, answer, servicePlan, tendOf, send, readJson, fromElsewhere,
    trustNets: shared.trustNets, elevate: opts.elevate,
    // her host's addresses at home and on the tailnet, and the tailnet's own help (addresses.cjs)
    away: {
      list: (req) => shared.addresses(first.id, req),
      named: () => named,
      tailnet: () => tailnetHere({ port: basePort || (boundOf(first.id)[0] || {}).port, listening: boundOf(first.id), ...(opts.tailscaleCli !== undefined ? { cli: opts.tailscaleCli } : {}) }),
    },
  });

  async function route(defaultId, req, res) {
    const url = new URL(req.url || '/', 'http://host');
    const p = url.pathname;
    const here = residents.get(defaultId) || first;
    try {
      if (harbor && (defaultId === first.id) && await harbor(req, res, url)) return;
      // ---- between the front and a resident in her own process: this machine only, with her key ----
      if (p === '/host/front/pin' && req.method === 'POST' && !front) {
        const b = await readJson(req);
        const r = residents.get(String(b.id || ''));
        if (!r || !r.remote || !separate.keyOk(req, r.key())) { first.event('refused.front', { path: p }); return send(res, 403, { error: 'Not for you.' }); }
        const t = pins.take(b.code);
        return t.ok ? send(res, 200, { ok: true }) : send(res, t.status, t.body);
      }
      if (p === '/host/front/tend' && req.method === 'POST' && front) {
        if (!separate.keyOk(req, front.key)) { first.event('refused.front', { path: p }); return send(res, 403, { error: 'Not for you.' }); }
        const b = await readJson(req);
        try { return send(res, 200, b.op === 'view' ? first.tend.view() : await first.tend.act(b.op, b.args || {}, String(b.by || 'the keeper').slice(0, 60))); }
        catch (e) { return send(res, e.status || 500, { error: e.message }); }
      }
      if (p === '/host/front/pair' && req.method === 'POST' && front) {
        if (!separate.keyOk(req, front.key)) { first.event('refused.front', { path: p }); return send(res, 403, { error: 'Not for you.' }); }
        const b = await readJson(req);
        return send(res, 200, first.pairNow(b.name).body);
      }
      // ---- the residents themselves: who lives here, and a new one ----
      if (p === '/host/residents/wait' && req.method === 'GET' && !front) {
        if (fromElsewhere(req)) return send(res, 403, { error: 'Only pages from this host may ask it.' });
        sweep();
        const t = tickets.get(String(url.searchParams.get('ticket') || ''));
        if (!t) return send(res, 404, { error: 'No such request, or it has run out (a day).' });
        if (t.state === 'declined') return send(res, 410, { error: 'The person at the host said no to this one.' });
        if (t.state === 'waiting') return send(res, 202, { waiting: 'for the person at the host to say yes' });
        const r = residents.get(t.id);
        const paired = r && await pairRemote(r, t.device, 0);
        if (!paired) return send(res, 202, { waiting: 'for her service to be installed and started' });
        tickets.delete(url.searchParams.get('ticket'));
        return send(res, 200, { resident: residentList().find((x) => x.id === r.id), ...paired });
      }
      if (p === '/host/residents') {
        if (fromElsewhere(req)) { here.event('refused.cross-site', { path: p }); return send(res, 403, { error: 'Only pages from this host may ask it.' }); }
        const where = requestPlace(req, shared.trustNets);
        if (req.method === 'GET') {
          const dev = here.deviceOf(req);
          if (!dev) return send(res, 401, { error: 'This device is not paired with the host.' });
          if (!mayChange(where)) return send(res, 403, { error: "Who lives on this host can only be seen from the house's own network or the tailnet." });
          return send(res, 200, residentList().map((r) => ({ ...r, you: r.id === here.id })));
        }
        if (req.method === 'POST') {
          // a fresh client with no backup: the host's PIN (the person, at the host) is the yes for a new home
          if (!mayChange(where)) { here.event('refused.settings-from-elsewhere', { path: p, via: where.via }); return send(res, 403, { error: "A new resident can only be made from the house's own network or the tailnet." }); }
          const b = await readJson(req);
          if (defaultRun === 'service' && !front) {
            // her own service needs the person at the host to install it, as admin: so the PIN asks, and they say yes there
            let id; try { ({ id } = checkNew(b.id)); } catch (e) { return send(res, e.status || 500, { error: e.message }); }
            if ([...tickets.values()].some((v) => v.id === id && v.state === 'waiting')) return send(res, 409, { error: `Someone is already waiting for a resident "${id}".` });
            const t = await pins.take(b.pin);
            if (!t.ok) return send(res, t.status, t.body);
            const ticket = crypto.randomBytes(24).toString('base64url');
            tickets.set(ticket, { id, name: cleanName(b.name) || id, device: cleanName(b.device) || 'a device', state: 'waiting', at: Date.now() });
            first.event('resident.asked', { id });
            shared.say(`A device asks for a new resident: ${cleanName(b.name) || id} (${id}), as her own service. Type "approve ${id}" (or "decline ${id}").`);
            return send(res, 202, { waiting: 'for the person at the host to say yes, and install her service', ticket, ask: `/host/residents/wait?ticket=${ticket}` });
          }
          const t = await pins.take(b.pin);
          if (!t.ok) return send(res, t.status, t.body);
          let r;
          try { r = addResident({ id: b.id, name: b.name }, b.device); } catch (e) { return send(res, e.status || 500, { error: e.message }); }
          const paired = r.remote ? await pairRemote(r, b.device) : r.pairNow(b.device).body;
          if (!paired) return send(res, 202, { resident: residentList().find((x) => x.id === r.id), waiting: 'She is made, but her process hasn\'t answered yet: pair with her at /pair on her own address.' });
          return send(res, 200, { resident: residentList().find((x) => x.id === r.id), ...paired });
        }
        return send(res, 405, { error: 'GET to list, POST to make a new one.' });
      }
      // ---- one resident by name, from any of the host's addresses (app clients) ----
      const m = /^\/r\/([^/]+)(\/.*)?$/.exec(p);
      if (m) {
        const r = residents.get(m[1]);
        if (!r) return send(res, 404, { error: 'No resident by that name on this host.' });
        const rest = m[2] || '/';
        req.viaFront = true;
        // her pages belong at her own address, so a browser keeps her key and storage apart from everyone else's
        if (req.method === 'GET' && PAGE_PATHS.has(rest)) {
          const port = residentList().find((x) => x.id === r.id).port;
          if (!port) return send(res, 409, `${r.name}'s pages are at her own address, and the host hasn't opened one for her yet.`);
          const hostName = String(req.headers.host || '127.0.0.1').replace(/:\d+$/, '');
          return send(res, 302, '', { Location: `http://${hostName}:${port}${rest}${url.search}` });
        }
        // in her own process or service: passed on to her, at her port on this machine
        if (r.remote && rest === '/host/hello' && req.method === 'GET') return helloOf(r, req, res);
        if (r.remote) return separate.proxy(req, res, entryOf(r.id).port, rest + url.search);
        req.url = rest + url.search;
        return r.handle(req, res);
      }
      return here.handle(req, res);
    } catch (e) {
      return send(res, 500, { error: e && e.message ? e.message : String(e) });
    }
  }

  /** A resident in her own process says hello herself; to a paired device the front adds its own addresses after hers. */
  function helloOf(r, req, res) {
    const headers = { accept: 'application/json' };
    if (req.headers.authorization) headers.authorization = req.headers.authorization;
    const out = http.request({ host: '127.0.0.1', port: entryOf(r.id).port, path: '/host/hello', method: 'GET', headers, timeout: 5000 }, (her) => {
      const parts = []; her.on('data', (d) => parts.push(d)); her.on('end', () => {
        let b = null; try { b = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { b = null; }
        if (!b || her.statusCode !== 200) return send(res, her.statusCode || 502, b || { error: 'She didn’t answer.' });
        if (b.paired) {
          const front = ownAddresses({ listening: boundOf(first.id), named: named.list(), extra: shared.trustNets, from: requestPlace(req, shared.trustNets).place });
          const seen = new Set((b.addresses || []).map((a) => a.url));
          b.addresses = [...(b.addresses || []), ...front.filter((a) => !seen.has(a.url))];
        }
        send(res, 200, b);
      });
    });
    out.on('timeout', () => out.destroy());
    out.on('error', () => { if (!res.headersSent) send(res, 502, { error: 'She isn’t running right now. The host will reach her again when she is.' }); });
    out.end();
  }

  const servers = new Map();
  // every server listening for a resident (her own address, and any more the host also listens on), for her addresses
  const bound = new Map(); // rid → Set<http.Server>
  const extras = [];
  const track = (rid, s) => { if (!bound.has(rid)) bound.set(rid, new Set()); bound.get(rid).add(s); };
  const boundOf = (rid) => [...(bound.get(rid) || [])].filter((s) => s.listening).map((s) => s.address()).filter((a) => a && typeof a === 'object').map((a) => ({ address: a.address, port: a.port }));
  // the person's own addresses for the host (Tailscale Serve's HTTPS one, say): the front's, kept in its state folder
  const named = front ? { list: () => [], add: () => { throw fail(409, 'Named addresses are kept by the host’s front.'); }, remove: () => false } : namedStore(first.stateDir, shared.trustNets);
  /** Her host's addresses for a paired device: where her servers listen, and (reached through the front) the front's too. */
  shared.addresses = (rid, req) => {
    const viaFront = rid === first.id || !!(req && req.viaFront);
    const listening = [...boundOf(rid), ...(viaFront && rid !== first.id ? boundOf(first.id) : [])];
    return ownAddresses({ listening, named: viaFront ? named.list() : [], extra: shared.trustNets, from: req ? requestPlace(req, shared.trustNets).place : 'elsewhere' });
  };
  const closeServer = (s) => new Promise((ok) => { if (!s.listening) return ok(); if (s.closeAllConnections) s.closeAllConnections(); s.close(() => ok()); });
  /** The server for one resident's own address: everything there is hers, without the /r/<id> prefix. */
  function serverFor(rid) {
    if (!residents.has(rid)) throw new Error(`No resident ${rid}.`);
    if (residents.get(rid).remote) throw new Error(`${rid} runs in her own process, which opens her own address.`);
    if (!servers.has(rid)) {
      const s = http.createServer((q, w) => { route(rid, q, w); });
      s.on('listening', () => { const a = s.address(); if (a && typeof a === 'object' && residents.get(rid)) residents.get(rid).livePort = a.port; });
      servers.set(rid, s); track(rid, s);
    }
    return servers.get(rid);
  }
  const server = serverFor(first.id);
  /** One more address for a resident's server (the tailnet's, beside home's, say): the same routes, on another socket. */
  function listenAlso(rid, port, address, cb) {
    if (!residents.has(rid)) throw new Error(`No resident ${rid}.`);
    if (residents.get(rid).remote) throw new Error(`${rid} runs in her own process, which opens her own address.`);
    const s = http.createServer((q, w) => { route(rid, q, w); });
    track(rid, s); extras.push(s);
    s.listen(port, address, cb);
    return s;
  }

  const { id: _id, name: _name, handle: _h, deviceOf: _d, pairNow: _p, livePort: _l, close: _c, hostShell: _s, setHostShell: _ss, ...firstApi } = first;
  return {
    ...firstApi,
    id: first.id, name: first.name, server, newPin: pins.newPin, VERSION,
    residents: residentList,
    resident: (rid) => residents.get(rid) || null,
    addResident,
    setHostShell,
    setRun,
    setAccess,
    /** Fresh clients waiting for the person's yes to a resident as her own service; and that yes (or no). */
    waiting,
    approve: (rid) => answer(rid, true),
    decline: (rid) => { answer(rid, false); },
    /** Her service's install and remove steps, written again (the person runs them as admin). */
    servicePlan,
    serverFor,
    listenAlso,
    /** Her host's addresses as a paired device from `from` (a place) sees them; and the person's own named ones. */
    addresses: (rid = first.id, from = 'this machine') => shared.addresses(rid, { viaFront: true, socket: { remoteAddress: from === 'this machine' ? '127.0.0.1' : '203.0.113.1' }, headers: {} }),
    named,
    tailnet: (o = {}) => tailnetHere({ port: basePort || (boundOf(first.id)[0] || {}).port, listening: boundOf(first.id), ...(opts.tailscaleCli !== undefined ? { cli: opts.tailscaleCli } : {}), ...o }),
    /** Called with (resident, entry, 'new' | 'moved') for each resident made or moved while the host runs. */
    onResident: (f) => listeners.push(f),
    close: async () => {
      await Promise.all([...residents.values()].map((r) => r.close()));
      await Promise.all([...servers.values(), ...extras].map(closeServer));
    },
  };
}

module.exports = { createHomeHost, createResident, findShell, VERSION };
