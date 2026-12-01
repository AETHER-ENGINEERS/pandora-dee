// Her Atelier's newest tools in her loop on the host (host/PARITY.md): the knowledge graph (`knowledge`), Jade Lisp
// (`lisp`), her Plans (`gantt`) and her Queue (`sched`, and autonomous mode itself), and her walk on the Vault Loci map
// (`vault_map`). The very code her Atelier runs, taken from her built page (dist/pandora-dee.html, from its VAULT MAP
// heading to its OPENROUTER heading, with every change her build made: her paths, her name), loaded unchanged into a
// Node sandbox over her real files (host/vault_fs.cjs: never outside her home, never one of her keys, every change
// asking the host first). So each answers as it does in her Atelier, and her files are the same files.
//
// Each stays off until switched on, with her Atelier's own switches (her settings): knowledgeOn, lispOn, autonomyOn
// (the Queue and Plans) and vaultLociOn. Switched on, each puts its files and its skill in place, as her Atelier does.
// Autonomous mode itself stays the person's switch, in her Queue (her Atelier's), with their limits.
//
// What the code reaches for, on the host:
//   her vault (vfs)                her home's real files (host/vault_fs.cjs)
//   her small things (ls)          her Atelier's own, kept on the host (host/state.cjs): the Queue's limits, verify mode
//   the reasoner                   app/vendor/jade_kg.wasm, the same Rust engine, in this process's WebAssembly
//   a Lisp program                 her shell's node sandbox (host/shell.cjs): a process of its own, her tools through
//                                  the same jade.* bridge her Atelier's sandbox has
//   a slice of autonomous work     her model for her schedules (the Harbor's Schedules job), her tools as in a chat
//                                  with her person, the same tools waiting for the person's approval
//   a ritual, playbook or shell    her engines (host/engines.cjs) and her shell steps (only in her hands)
//   the Vault Loci map             her apps on the table (host/state.cjs xdc): the map runs on a window of the person's,
//                                  and the host's walk reaches it through the app's own updates
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { createVaultFs } = require('./vault_fs.cjs');

const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const KG_WASM = path.join(__dirname, '..', 'app', 'vendor', 'jade_kg.wasm');
const LOCI_XDC = path.join(__dirname, '..', 'dist', 'vault-loci.xdc');
const H = (title) => '/* =====================================================================\n   ' + title;
/** Which of her switches each tool waits for (her Atelier's enhToolOn). */
const SWITCH = { knowledge: 'knowledgeOn', lisp: 'lispOn', sched: 'autonomyOn', gantt: 'autonomyOn', vault_map: 'vaultLociOn' };
const NAMES = { knowledgeOn: 'the knowledge graph', lispOn: 'Jade Lisp', autonomyOn: 'the Queue and Plans', vaultLociOn: 'Vault Loci' };
// tools her loop has on the host that her Atelier never had, which reach outside her vault: in autonomous mode each
// waits for the person's approval in her Queue, as her Atelier's own list (phone, ssh, discord, …) does
const HOST_ASK = ['host_shell', 'desktop', 'vector'];

/** Her newest tools' code, as her built page has it. */
function pageSource(file) {
  let text; try { text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { return null; }
  const i = text.indexOf(H('VAULT MAP')), j = i < 0 ? -1 : text.indexOf(H('OPENROUTER'), i);
  if (i < 0 || j < 0) return null;
  return text.slice(i, j);
}

/** An .xdc (a zip): its files, by name (stored or deflated, as webxdc apps are). */
function unzip(buf) {
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16); const out = {};
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('broken zip directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8'); p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const ds = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28); const raw = buf.subarray(ds, ds + csize);
    out[name.replace(/^\.?\//, '')] = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : (() => { throw new Error('unsupported zip compression'); })();
  }
  return out;
}
const parseToml = (t) => { const o = {}; for (const line of String(t || '').split(/\r?\n/)) { const m = /^\s*([\w.-]+)\s*=\s*(?:"((?:\\.|[^"])*)"|'([^']*)'|([\w.+-]+))\s*(?:#.*)?$/.exec(line); if (m) o[m[1]] = m[2] != null ? m[2].replace(/\\"/g, '"') : m[3] != null ? m[3] : m[4]; } return o; };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' };

/**
 * opts: { root, state (host/state.cjs), settings() → her settings, isHers(vp), mayWrite() → reason | null,
 *         page (her built page), tools() → her loop's tool definitions, callTool(name, args) → text,
 *         chat(role, { messages, tools }) → { content, tool_calls }, runNode(o) → { out, code } (her shell's node
 *         sandbox), runShellLine(command, o), runRitual(name, input, o), runPlaybook(name, vars, via),
 *         notify(title, body), name (hers, as the map's chat shows it), log, trace }
 * → null when her page has none of these tools (an older page, or none built); else the API below
 */
function createAtelierTools(opts) {
  const log = opts.log || (() => {}), trace = opts.trace || (() => {});
  const src = pageSource(opts.page || PAGE);
  if (!src) return null;
  const S = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const ls = {
    get: (k, d) => { const v = opts.state.lsAll().values[k]; return v === undefined ? d : v; },
    set: (k, v) => { opts.state.lsSet(k, v, 'her Atelier\'s tools', 'host'); },
  };

  // her model, for a slice of autonomous work: her Atelier's code speaks Ollama's shape (tool calls without ids, results
  // by tool name); her providers on the host each want their own, so each call goes back as her model gave it, and
  // each result is matched to its call
  const sent = new WeakMap(); const waiting = [];
  const client = {
    async chat(req) {
      const out = []; let calls = null, k = 0;
      for (const m of req.messages || []) {
        if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
          if (!sent.has(m)) sent.set(m, waiting.shift() || m.tool_calls);
          calls = sent.get(m); k = 0;
          out.push({ role: 'assistant', content: m.content || '', tool_calls: calls });
        } else if (m.role === 'tool') {
          const c = calls && calls[k++];
          out.push({ role: 'tool', ...(c && c.id ? { tool_call_id: c.id } : {}), name: m.tool_name || (c && c.function && c.function.name), content: String(m.content ?? '') });
        } else out.push({ role: m.role, content: String(m.content ?? '') });
      }
      const r = await opts.chat('schedules', { messages: out, ...(req.tools && req.tools.length ? { tools: req.tools } : {}) });
      const tc = Array.isArray(r.tool_calls) ? r.tool_calls : [];
      if (tc.length) waiting.push(tc);
      return (async function* () { yield { message: { role: 'assistant', content: r.content || '', ...(tc.length ? { tool_calls: tc } : {}) } }; })();
    },
  };

  // ---- the sandbox: the page's names this code uses ----
  const noop = () => {};
  let loading = true; // the code's own start-up timers (seeding, its Queue's timer): the host does those itself, below
  // the page's screen, for the parts that draw their own panels: a quiet stand-in that takes any call and draws nothing
  const QUIET = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : QUIET), apply: () => QUIET, set: () => true, construct: () => QUIET });
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    setTimeout: (f, ms, ...a) => (loading ? 0 : setTimeout(f, ms, ...a)), clearTimeout,
    setInterval: (f, ms) => (loading ? 0 : setInterval(f, ms)), clearInterval,
    Promise, Date, Math, JSON, URL, TextEncoder, TextDecoder, structuredClone, crypto: globalThis.crypto,
    vfs, ls, WORLD_TOOL_DEFS: [],
    window: {}, document: QUIET, $: () => QUIET, $$: () => [], toast: noop, setTab: noop, openApp: noop, renderApps: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame: noop, devicePixelRatio: 1,
    esc: (s) => String(s), uid: () => crypto.randomBytes(5).toString('hex'),
    safeJson: (s) => { try { return JSON.parse(s); } catch { return {}; } },
    // the reasoner: her Atelier's embedded copy is this file, gzipped into the page
    gunzipB64: async (id) => { if (id !== 'jade-kg-wasm') throw new Error(`${id} is not on the host`); return new Uint8Array(fs.readFileSync(KG_WASM)); },
    runNodeScript: async (o) => { if (!opts.runNode) throw new Error('her shell is not on this host'); return opts.runNode(o); },
    runShellLine: async (command, o) => { if (!opts.runShellLine) throw new Error('a shell task needs her hands on this computer (host_shell)'); return opts.runShellLine(command, o); },
    flowRunByName: async (name, input, o) => { if (!opts.runRitual) throw new Error('her rituals are not on this host'); return opts.runRitual(name, input, o); },
    pbRunUnattended: async (name, vars, via) => { if (!opts.runPlaybook) throw new Error('her playbooks are not on this host'); return opts.runPlaybook(name, vars, via); },
    schedNotify: (title, body) => { log('her.notify', { title: String(title).slice(0, 120) }); trace('her.notify', { title, body }); if (opts.notify) { try { opts.notify(title, body); } catch { /* told in the log */ } } },
    activeTools: () => { try { return (opts.tools && opts.tools()) || []; } catch { return []; } },
    runTool: async (name, args) => { if (!opts.callTool) throw new Error('no tools here'); return opts.callTool(name, args || {}); },
    client,
    running: false, delegateBusy: false, // her Atelier's chat and helpers: on the host a person "using the app" is touch()
    XDC: { session: null, apps: [], listeners: new Set() },
  };
  ctx.globalThis = ctx;
  // her settings, as the code reads them: her model is "on the host" (her Harbor's jobs pick it)
  Object.defineProperty(ctx, 'S', { get: () => { const s = { ...S() }; s.model = s.model || 'on the host'; return s; }, enumerable: true });
  vm.createContext(ctx);
  vm.runInContext(`${src}\n;globalThis.__AT = { knowledgeTool, kgEnsure, kgSeedSkill, kgPromptExtra, lispTool, lispSeed, ganttTool, ganttReady, schedTool, autoTick, autoLoad, autoSeedSkill, autoBlocked, AUTO, AUTO_DEF, vmSeedSkill, vmText, VM_ACTIONS, VLOCI_VER, VM_NAME: VM.name, LISP_JS };`, ctx, { filename: 'her-atelier-tools.js' });
  loading = false;
  const A = ctx.__AT;

  const on = (sw) => !!S()[sw];
  const offNote = (name) => `${name} is switched off: ${NAMES[SWITCH[name]]} starts off until it is switched on in your Atelier (Config), or from a window's Settings.`;
  // her Queue's file is shared with her Atelier (either may have changed it): read it fresh, except mid-slice
  const fresh = () => {
    if (!A.AUTO.busy) A.AUTO.tasks = null;
    Object.assign(A.AUTO.cfg, A.AUTO_DEF, ls.get('autonomy', {}));
    A.AUTO.cfg.deny = [...new Set([...(Array.isArray(A.AUTO.cfg.deny) ? A.AUTO.cfg.deny : A.AUTO_DEF.deny), ...HOST_ASK])];
  };
  let lastUse = 0;

  // ---------- Vault Loci, on her apps' table ----------
  const loci = { seq: 0 };
  function lociApp({ install = false, force = false } = {}) {
    const a = opts.state.xdcApps().find((x) => x && x.name === A.VM_NAME);
    if (a && !force) return a;
    if (!install && !force) return a || null;
    // current, or the person removed it on purpose: only the tool puts it back (force), as in her Atelier
    if (!force && +ls.get('vaultLociVer', 0) >= A.VLOCI_VER) return a || null;
    if (!fs.existsSync(LOCI_XDC)) throw new Error(`${A.VM_NAME} is not built on this host (dist/vault-loci.xdc): build her Atelier first`);
    const files = unzip(fs.readFileSync(LOCI_XDC));
    if (!files['index.html']) throw new Error(`${A.VM_NAME}'s package has no index.html`);
    const manifest = files['manifest.toml'] ? parseToml(files['manifest.toml'].toString('utf8')) : {};
    const iconP = ['icon.png', 'icon.jpg', 'icon.jpeg', 'icon.svg', 'icon.webp'].find((k) => files[k]);
    const id = (a && a.id) || ('xdc-vault-loci-' + crypto.randomBytes(3).toString('hex').slice(0, 5));
    const rec = {
      ...(a || { serial: 0, ls: {}, installed: Date.now() }), id, name: A.VM_NAME, manifest,
      icon: iconP ? `data:${MIME[iconP.split('.').pop()] || 'image/png'};base64,${files[iconP].toString('base64')}` : null,
      // as her Atelier's bridge packs bytes for the host (host/bridge.js)
      files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { __u8: v.toString('base64') }])),
      size: Object.values(files).reduce((n, b) => n + b.length, 0), origin: (a && a.origin) || 'builtin', updated: Date.now(),
    };
    opts.state.xdcPut(id, rec, [], 'host');
    ls.set('vaultLociVer', A.VLOCI_VER);
    log('her.loci.installed', { force: !!force });
    return opts.state.xdcApp(id);
  }
  const maxSerial = (id) => opts.state.xdcUpdates(id).reduce((m, u) => Math.max(m, u.serial || 0), 0);
  /** One command to the map, as her Atelier sends it (from jade@jade.vault, the app's name for her side). */
  function lociSend(app, cmd, args) {
    const id = 'h' + Date.now().toString(36) + (++loci.seq);
    const after = maxSerial(app.id);
    const cur = opts.state.xdcApp(app.id) || app;
    opts.state.xdcPut(app.id, { ...cur, lastActive: Date.now() }, [{ payload: { v: 1, t: 'cmd', id, cmd, args, ts: Date.now() }, sender: 'jade@jade.vault', senderName: opts.name || 'Pandora', ts: Date.now() }], 'host');
    return { id, after };
  }
  /** The map's answer to one command (null when none came in time). */
  function lociAck(app, { id, after }, ms) {
    return new Promise((done) => {
      const t0 = Date.now();
      const look = () => {
        const u = opts.state.xdcUpdates(app.id, after).find((x) => x && x.payload && x.payload.t === 'ack' && x.payload.id === id);
        if (u) return done(u.payload);
        if (Date.now() - t0 >= ms) return done(null);
        setTimeout(look, 200);
      };
      look();
    });
  }
  async function vaultMap(args = {}) {
    const action = String(args.action || 'look').toLowerCase();
    if (!A.VM_ACTIONS.includes(action)) throw new Error(`unknown action ${action}: use ${A.VM_ACTIONS.join(', ')}`);
    const app = lociApp({ install: true }) || lociApp({ force: true });
    const cmdArgs = { ...args }; for (const k of ['action', 'show', 'timeout_s']) delete cmdArgs[k];
    // the map runs on a window of the person's: whether one has it open, it says by answering
    const pinged = await lociAck(app, lociSend(app, 'ping', {}), opts.pingMs || 6000);
    if (!pinged) {
      if (args.show === false) { lociSend(app, action, cmdArgs); return `Queued: ${A.VM_NAME} is not open on any of the person's windows, so this runs when they next open it (within 10 minutes).`; }
      throw new Error(`${A.VM_NAME} is not open on any of the person's windows, and the home host has no screen to open it on. Ask them to open it (Apps → ${A.VM_NAME}), or call again with show=false to leave this for when they do.`);
    }
    const timeout = Math.min(120, Math.max(5, +args.timeout_s || (action === 'goto' || action === 'open' ? 60 : 20))) * 1000;
    const ack = await lociAck(app, lociSend(app, action, cmdArgs), opts.ackMs || timeout);
    if (!ack) throw new Error(`No answer from ${A.VM_NAME} within ${timeout / 1000}s (the person may have closed the map).`);
    if (!ack.ok) throw new Error(ack.error || 'the map refused that');
    if (ack.result && ack.result.truncated) return 'The map answered, but the result was too big to pass on. Use look, or recall with a query.';
    return A.vmText(action, ack.result || {});
  }

  // ---------- switched on: their files and skills in place, as her Atelier's enhApply does ----------
  let applied = '';
  function applySwitches({ force = false } = {}) {
    const s = S(), sig = ['knowledgeOn', 'lispOn', 'autonomyOn', 'vaultLociOn'].map((k) => (s[k] ? 1 : 0)).join('');
    if (sig === applied && !force) return sig;
    applied = sig;
    const tryIt = (what, f) => { try { f(); } catch (e) { log('her.atelier.seed.failed', { what }); applied = ''; } };
    if (s.knowledgeOn) tryIt('knowledge', () => { A.kgEnsure(); A.kgSeedSkill(); });
    if (s.lispOn) tryIt('lisp', () => A.lispSeed());
    if (s.autonomyOn) tryIt('autonomy', () => A.autoSeedSkill());
    if (s.vaultLociOn) tryIt('loci', () => { lociApp({ install: true }); A.vmSeedSkill(); });
    return sig;
  }

  const RUN = {
    knowledge: (a) => A.knowledgeTool(a),
    lisp: (a) => A.lispTool(a),
    gantt: (a) => A.ganttTool(a, 'jade'),
    sched: (a) => { fresh(); return A.schedTool(a); },
    vault_map: (a) => vaultMap(a),
  };
  const HOST_NOTE = { vault_map: ' On the home host the map is the one open on a window of the person\'s.' };
  const tools = ctx.WORLD_TOOL_DEFS.filter((d) => RUN[d.name]).map((d) => ({
    def: { type: 'function', function: { name: d.name, description: d.description + (HOST_NOTE[d.name] || ''), parameters: d.parameters } },
    when: () => on(SWITCH[d.name]),
    run: async (args) => {
      if (!on(SWITCH[d.name])) throw new Error(offNote(d.name));
      applySwitches();
      const out = await RUN[d.name](args || {});
      return typeof out === 'string' ? out : JSON.stringify(out);
    },
  }));

  return {
    tools,
    applySwitches,
    /** Her verify mode's line for her system prompt (her Atelier's kgPromptExtra), while the knowledge graph is on. */
    promptExtra: () => { try { return A.kgPromptExtra(); } catch { return ''; } },
    /** A person using one of her windows now: autonomous mode waits, as it does while they use her Atelier. */
    touch: () => { lastUse = Date.now(); },
    /** One step of autonomous mode, as her Atelier's Queue timer runs it: only with the Queue switched on and the
     *  person's own autonomous-mode switch on, within their limits. → the task that ran, or null */
    async autonomyTick() {
      if (!on('autonomyOn')) return null;
      applySwitches();
      fresh(); A.AUTO.lastUse = Math.max(A.AUTO.lastUse || 0, lastUse);
      const t = await A.autoTick();
      if (t) log('her.autonomy.slice', { id: t.id, state: t.state });
      return t;
    },
    /** Why autonomous mode isn't running a slice now ('' = it may). */
    autonomyBlocked: () => { fresh(); A.AUTO.lastUse = Math.max(A.AUTO.lastUse || 0, lastUse); return A.autoBlocked(); },
    lociApp: (o) => lociApp(o || {}),
    lispFile: A.LISP_JS,
  };
}

module.exports = { createAtelierTools, pageSource, SWITCH };
