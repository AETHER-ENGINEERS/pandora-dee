// Her loop on the host (parity step 2): her turns, schedules, heartbeat and sparks, with her tools, when her loop runs
// on the host (brain 'host'). The model is asked along her chain (host/models.cjs: providers, fallbacks, resting), and
// every tool call it makes is run here, on her home, until it answers in words.
//
// Her core tools, on the host:
//   read, write, edit, list           her vault: real files in her home (never her own key files, never outside it)
//   notes_search                      ranked, #tags, and a vault overview on an empty query (host/notes.cjs)
//   memory                            her Memory.md: save, search (her Journal too), forget, list (host/notes.cjs)
//   chat_history                      her chats and branches, kept on the host (host/state.cjs)
//   web_fetch                         a web page as text (http and https only)
//   think                             a moment to think, kept in the trace
//   note_links                        the link graph around a note (host/notes.cjs)
//   open_note                         a note, shown on every window of her person's that's open (host/API.md, the stream)
//   bash                              her Atelier's own shell over her vault: applets, search, tags, links, node (host/shell.cjs)
//   look                              a picture from her vault, shown to her model in the next message (host/look.cjs)
//   vision                            a picture described by her vision model, or the fleet's detect/classify (host/vision.cjs)
//   vault_search                      her vault and memory searched by meaning, with her embedding model (host/meaning.cjs)
//   list_mcp_resources, list_mcp_resource_templates, read_mcp_resource   her tool servers' resources
//   more_tools                        her Atelier's tool router: seldom-used tools sent when they fit (host/tool_router.cjs)
//   web_search, schedule, tasks, decide  her web search, her schedules, her task list, her decision model (host/her_tools.cjs)
// and the host's own tools for her (host_shell when it's in her hands, waiting_messages, away_notices, host_info).
// Her device tools (phone, screen, senses, …), through the devices that visit and have them (host/devices.cjs).
// Her tool servers (MCP): direct tools declared; deferred and codemode ones found with tool_search; and codemode, her
// Atelier's own, a script that calls them and her other tools together (host/codemode.cjs), when she has codemode ones.
//
// What she is: her SOUL, AGENTS and the end of her Memory.md, as her system prompt, with the time.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runCodemode, codemodeDef } = require('./codemode.cjs');
const { fetchOutside } = require('./outside_only.cjs');
const { OTHERS_TOOLS } = require('./bridge_tools.cjs');
const { styleLensText, lensDef, lensRun, lensName } = require('./style_lens.cjs');
const { createNotes } = require('./notes.cjs');
const { createLook } = require('./look.cjs');
const { createShell } = require('./shell.cjs');
const { createMeaning } = require('./meaning.cjs');
const { createVision, VISION_DEF } = require('./vision.cjs');
const { createRouter } = require('./tool_router.cjs');
const { createCtxGuard } = require('./ctxguard.cjs');

const MAX_ROUNDS = 12;
const READ_MAX = 200 * 1024;
const READ_LINES = 2000;
const FETCH_MAX = 300 * 1024;

const def = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const TOOLS = [
  def('read', `Read a file in your vault (a path like /Notes/idea.md). Up to ${READ_LINES} lines at a time; use offset and limit to page through a large file.`, { path: { type: 'string' }, offset: { type: 'number', description: 'Line to start from (1 is the first)' }, limit: { type: 'number', description: 'How many lines at most' } }, ['path']),
  def('write', 'Write a file in your vault, replacing it if it is there.', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
  def('edit', 'Change part of a file in your vault by replacing exact text. oldText must be in the file exactly once (spaces and line breaks too): read the file first.', { path: { type: 'string' }, oldText: { type: 'string', description: 'The exact text to find' }, newText: { type: 'string', description: 'What to put instead' } }, ['path', 'oldText', 'newText']),
  def('list', 'List a folder in your vault.', { path: { type: 'string' } }),
  def('notes_search', 'Search the notes in your vault, ranked by note name and text. A query like "#project" lists the notes with that tag. An empty query gives an overview of your vault (how many notes, folders, tags, the most-linked notes). Search before making a note, so you do not make it twice.', { query: { type: 'string', description: 'Words to find, or a #tag; empty for the overview' }, limit: { type: 'number', description: 'How many at most (10 unless you say, 30 at most)' } }),
  def('note_links', 'Show the link graph around one note: backlinks (with the line that links), outgoing links, [[links]] to notes that do not exist yet, and its tags.', { note: { type: 'string', description: 'A note name (like "Inbox") or path (like /projects/Plan.md)' } }, ['note']),
  def('open_note', 'Show a note on the user\'s screen. Use when the user asks to see or open a note, or after writing a note they asked for.', { note: { type: 'string', description: 'Note name or path' }, mode: { type: 'string', enum: ['read', 'edit', 'split'], description: 'View mode (default read)' } }, ['note']),
  def('memory', 'Your long-term memory across chats, kept in your Memory.md (you see its end in your instructions every chat). save: remember one lasting fact (who someone is, how they like things, projects, people, decisions, anything you are asked to remember). search: look through your memory and your journal of past chats. forget: remove remembered lines with this text. list: all of your memory.', { action: { type: 'string', enum: ['save', 'search', 'forget', 'list'] }, text: { type: 'string', description: 'save: the fact, as one short sentence. search: words to look for. forget: the text of the memory to remove.' }, section: { type: 'string', enum: ['about', 'preferences', 'projects', 'notes'], description: 'save: where it belongs (notes unless you say)' } }, ['action']),
  def('bash', 'Run a command in your shell at / (your vault). Returns stdout and stderr (the last 2000 lines / 50KB). Supports pipes, redirects, &&, ||, ;, $VAR, $(...), globs. No loops or if blocks; no network; no package managers. For scripts longer than a line, write a .js file and run `node file.js` (it works on your vault files). Vault commands: search <words|#tag>, tags, links <note>, backlinks <note>.', { command: { type: 'string', description: 'The command to run' }, timeout: { type: 'number', description: 'Timeout in seconds (default 60)' } }, ['command']),
  def('look', 'Open an image from your vault and see it (png, jpg, webp, gif). No need for anyone to share it again. path or paths: a vault file; a folder lists the images and videos in it. The picture arrives in the next message.', { path: { type: 'string' }, paths: { type: 'array', items: { type: 'string' } }, label: { type: 'string' } }),
  def('vault_search', 'Search your vault and your long-term memories (Memory.md and your journal) by meaning, not just by words: notes about a topic even when they use other words. Returns the nearest passages, with their paths.', { query: { type: 'string', description: 'What to look for, in plain words' }, k: { type: 'number', description: 'How many results (default 6, max 20)' }, kind: { type: 'string', enum: ['all', 'note', 'memory'], description: 'notes, memories or both (default)' } }, ['query']),
  VISION_DEF,
  def('chat_history', 'Search your past chats and branches for some words.', { query: { type: 'string' } }, ['query']),
  def('web_fetch', 'Read a web page as text.', { url: { type: 'string' } }, ['url']),
  def('think', 'Think something through before acting. Nothing happens but the thought.', { thought: { type: 'string' } }, ['thought']),
  lensDef, // her hats and her reply style (host/style_lens.cjs)
  def('skill', 'Load one of your skills (instruction packs) by name, then follow what it returns.', { name: { type: 'string' }, input: { type: 'string' } }, ['name']),
  def('find_skill', 'Find which of your skills fits a request.', { query: { type: 'string' } }, ['query']),
  def('tool_search', 'Find tools from your tool servers (MCP) by what they do; the ones found are yours to use from your next step.', { query: { type: 'string' } }, ['query']),
  def('delegate', 'Hand a self-contained task to a helper of yours with a fresh mind and your tools; you get back what it found or did.', { task: { type: 'string' }, context: { type: 'string' } }, ['task']),
];

/**
 * opts: { root, chat(role, { messages, tools }), state, isHers(vp), mayWrite() → reason or null, hostTools: [{ def, run(args) }],
 *         trace(kind, fields), log(kind, fields), fetch?, steer (host/steer.cjs), mcp (host/mcp_client.cjs),
 *         context() → { numCtx, compactPct, compactKeep, compactAuto },
 *         devices() → [{ def, run(args) }]: her device tools, as the devices that visit now offer them (host/devices.cjs),
 *         settings() → her settings, secrets() → her key file, stateDir (vault_search's index), fleet() → her fleet, if joined,
 *         modelRouter (host/model_router.cjs): her router, which picks the model for a turn in a chat with her person,
 *         show({ path, mode }) → how many windows were shown it (open_note) }
 */
/** What a turn says about her router's pick: which model answered, and why (never what a server said). */
function routedView(pick, r) {
  if (pick.fallback) return { model: 'usual', why: pick.fallback };
  const answered = r && r.provider ? { provider: r.provider, model: r.model } : {};
  const got = !answered.provider || (answered.provider === pick.provider && answered.model === pick.model);
  return { provider: pick.provider, model: pick.model, note: pick.note, conf: pick.conf, ...(pick.main ? { usual: true } : {}), ...(got ? {} : { model: 'usual', why: 'unreachable', picked: pick.model }) };
}

function createLoop(opts) {
  const root = path.resolve(opts.root);
  const trace = opts.trace || (() => {}), log = opts.log || (() => {});
  const fetchFn = opts.fetch || globalThis.fetch;
  const hostTools = opts.hostTools || [];
  const extra = []; // more of her tools, added after the loop is made (her playbook and ritual: host/engines.cjs)
  // a tool with when(): offered only while it says yes (her Atelier's switches: host/atelier_tools.cjs)
  const offeredNow = (t) => { try { return !t.when || !!t.when(); } catch { return false; } };
  const extraOn = () => extra.filter(offeredNow);
  const deviceTools = () => { try { return (opts.devices && opts.devices()) || []; } catch { return []; } };
  const herDir = () => ['Pandora', 'Jade'].find((d) => fs.existsSync(path.join(root, d))) || '';
  // her lenses: .md files in her own folder's lenses folder, read fresh each turn
  const lensDir = () => path.join(root, herDir() || 'Pandora', 'lenses');
  const lensList = () => { try { return fs.readdirSync(lensDir()).filter((f) => /\.md$/i.test(f)).map((f) => lensName(f)).filter(Boolean).sort(); } catch { return []; } };
  const readLens = (n) => { const want = lensName(n); try { const f = fs.readdirSync(lensDir()).find((x) => lensName(x) === want); return f ? fs.readFileSync(path.join(lensDir(), f), 'utf8') : ''; } catch { return ''; } };
  const saveSettings = (patch) => { if (!opts.state) throw new Error('your settings cannot be changed from here'); const cur = { ...(opts.state.lsAll().values.settings || {}) }; opts.state.lsSet('settings', { ...cur, ...patch }, 'her lens tool', 'host'); };

  /** A vault path to a real file in her home, or an error. Never outside her home, never one of her own keys. */
  function at(vp) {
    const clean = '/' + String(vp || '/').replace(/\\/g, '/').split('/').filter((s) => s && s !== '.').join('/');
    if (clean.split('/').includes('..')) throw new Error('That path leaves your vault.');
    if (opts.isHers && opts.isHers(clean)) throw new Error('That is one of your own keys: the host never reads or writes it.');
    const full = path.resolve(root, '.' + clean);
    if (full !== root && !full.startsWith(root + path.sep)) throw new Error('That path leaves your vault.');
    return { vp: clean, full };
  }
  const writable = () => { const why = opts.mayWrite && opts.mayWrite(); if (why) throw new Error(why); };
  function* walk(dir, n = { c: 0 }) {
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (n.c++ > 5000 || e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) yield* walk(full, n); else yield full;
    }
  }
  const vpOf = (full) => '/' + path.relative(root, full).split(path.sep).join('/');
  const notes = createNotes({ root, isHers: opts.isHers, herDir });
  const seeing = createLook({ at: (vp) => at(vp), isHers: opts.isHers });
  let shell = null; // her shell, made the first time she runs a command
  const shellOf = () => (shell ||= createShell({
    root, isHers: opts.isHers, mayWrite: opts.mayWrite, notes, log, page: opts.page, settings: () => settings(),
    // her Python, kept beside her records once fetched (host/shell.cjs)
    cacheDir: opts.stateDir ? path.join(opts.stateDir, 'cache') : undefined, fetch: opts.fetch,
    // pandora tool / pandora.tool(): her tools, as in a chat with her person (bash itself is only offered there)
    tools: () => allDefs().map((t) => ({ type: 'function', function: t.function })),
    runTool: (name, a) => callTool(name, a, { why: 'shell', scope: { role: 'owner' } }),
    chat: (role, req) => opts.chat(role, req),
    kv: { get: () => { try { return (opts.state && opts.state.lsAll().values.jadekv) || {}; } catch { return {}; } }, set: (v) => { try { opts.state.lsSet('jadekv', v, 'her scripts', 'host'); } catch { /* kept for this run only */ } } },
    notify: (title, body) => { trace('her.notify', { title, body }); log('her.notify', { title: String(title).slice(0, 120) }); },
  }));
  const allDefs = () => [...TOOLS.filter((t) => !extra.some((x) => x.def.function.name === t.function.name)), ...hostTools.map((t) => t.def), ...extraOn().map((t) => t.def), ...deviceTools().map((t) => t.def)];
  const settings = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const meaning = opts.stateDir ? createMeaning({ notes, settings, secrets: opts.secrets, stateDir: opts.stateDir, fetch: fetchFn, log }) : null;
  const sight = createVision({ look: seeing, chat: (role, req) => opts.chat(role, req), fleet: opts.fleet, fetch: fetchFn, log });
  // her tool router's choices, kept per chat (the tools offered in a chat stay offered)
  const ROUTE_KEY = 'toolsLoaded', ROUTE_CHATS = 60;
  const routed = new Map();
  const router = createRouter({
    mode: () => settings().toolRouter || 'off',
    loaded: (k) => { if (!routed.has(k)) { try { const v = ((opts.state && opts.state.lsAll().values[ROUTE_KEY]) || {})[k]; routed.set(k, Array.isArray(v && v.names) ? v.names : []); } catch { routed.set(k, []); } } return routed.get(k); },
    keep: (k, names) => {
      const before = routed.get(k) || []; routed.set(k, names);
      if (!opts.state || (before.length === names.length && before.every((n, i) => n === names[i]))) return;
      try {
        const all = { ...((opts.state.lsAll().values[ROUTE_KEY]) || {}) }; all[k] = { at: Date.now(), names };
        for (const x of Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0)).slice(ROUTE_CHATS)) delete all[x];
        opts.state.lsSet(ROUTE_KEY, all, 'her tool router', 'host');
      } catch { /* kept in memory */ }
    },
  });

  const run = {
    read({ path: p, offset, limit }) {
      const f = at(p); const b = fs.readFileSync(f.full);
      if (!offset && !limit && b.length <= READ_MAX && b.toString('utf8').split('\n').length <= READ_LINES) return b.toString('utf8');
      const L = b.toString('utf8').split('\n');
      const off = Math.max(1, Math.floor(+offset) || 1); const lim = Math.max(1, Math.floor(+limit) || READ_LINES);
      if (off > L.length) return `(the file has ${L.length} lines: nothing from line ${off})`;
      let out = L.slice(off - 1, off - 1 + lim); let shown = off - 1 + out.length; let s = out.join('\n');
      if (Buffer.byteLength(s) > READ_MAX) { let n = 0, k = 0; for (; k < out.length; k++) { n += Buffer.byteLength(out[k]) + 1; if (n > READ_MAX) break; } if (k === 0) { s = Buffer.from(out[0]).subarray(0, READ_MAX).toString('utf8') + '\n…(that line goes on)'; k = 1; } else s = out.slice(0, k).join('\n'); shown = off - 1 + k; }
      if (shown < L.length) s += `\n\n[${L.length - shown} more lines. Use offset=${shown + 1} to go on.]`;
      return s;
    },
    write({ path: p, content }) { writable(); const f = at(p); fs.mkdirSync(path.dirname(f.full), { recursive: true }); fs.writeFileSync(f.full, String(content ?? '')); log('her.write', { path: f.vp }); return `Written: ${f.vp}`; },
    edit({ path: p, oldText, newText, find, replace }) {
      // oldText and newText, as her Atelier's; find and replace, as the host's first edit, still work
      writable(); const f = at(p); const t = fs.readFileSync(f.full, 'utf8');
      const o = String(oldText ?? find ?? ''), n = String(newText ?? replace ?? '');
      if (!o) throw new Error('Give oldText: the exact text to change.');
      const count = t.split(o).length - 1;
      if (count === 0) throw new Error(`That text is not in ${f.vp}. oldText must match exactly, spaces and line breaks too: read the file and try again.`);
      if (count > 1) throw new Error(`That text is in ${f.vp} ${count} times: give more of what's around it, so it is found once.`);
      const i = t.indexOf(o); fs.writeFileSync(f.full, t.slice(0, i) + n + t.slice(i + o.length));
      const line = t.slice(0, i).split('\n').length; log('her.edit', { path: f.vp }); return `Changed ${f.vp} (at line ${line}).`;
    },
    list({ path: p = '/' } = {}) { const f = at(p); return fs.readdirSync(f.full, { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && !(opts.isHers && opts.isHers(path.posix.join(f.vp, e.name)))).map((e) => (e.isDirectory() ? e.name + '/' : e.name)).sort().join('\n') || '(empty)'; },
    notes_search(a) { return notes.notesSearch(a || {}); },
    note_links(a) { return notes.noteLinks(a || {}); },
    open_note({ note, path: p, mode } = {}) {
      const a = String(note || p || '').trim(); if (!a) throw new Error('Say which note.');
      let vp = null; try { const f = at(a.startsWith('/') ? a : '/' + a); if (fs.statSync(f.full).isFile()) vp = f.vp; } catch { vp = null; }
      if (!vp) vp = notes.resolve(a, null);
      if (!vp || (opts.isHers && opts.isHers(vp))) throw new Error(`No note named "${a}". Write it first, then open it.`);
      const n = opts.show ? opts.show({ path: vp, mode: ['read', 'edit', 'split'].includes(mode) ? mode : 'read' }) : 0;
      return n ? `Opened ${vp} on the user's screen.` : `No window of theirs is open right now, so nothing was shown. The note is at ${vp}.`;
    },
    bash(a) { return shellOf().bash(a || {}); },
    vault_search(a) { if (!meaning) throw new Error('Search by meaning isn\'t set up on this host.'); return meaning.vaultSearch(a || {}); },
    vision(a) { return sight.vision(a || {}); },
    memory(a) { const r = notes.memory(a || {}, writable); if (/^(save|remember|add|forget|remove|delete|append)$/i.test(String((a && a.action) || ''))) log('her.memory', {}); return r; },
    chat_history({ query }) {
      const q = String(query || '').toLowerCase().trim(); if (!q || !opts.state) throw new Error('Search for some words.');
      const list = opts.state.dbGet('sessions').value || [];
      const hits = [];
      for (const s of list) {
        if (hits.length >= 10) break;
        const full = opts.state.dbGet('session:' + s.id).value; const title = String(s.title || '');
        const msgs = (full && full.messages) || [];
        const m = msgs.find((x) => String(x.content || '').toLowerCase().includes(q));
        if (m || title.toLowerCase().includes(q)) hits.push(`"${title}" (${new Date(s.updated || Date.now()).toISOString().slice(0, 10)})${m ? `: ${m.role}: …${String(m.content).slice(0, 160).replace(/\s+/g, ' ')}…` : ''}`);
      }
      return hits.length ? hits.join('\n') : 'Nothing in your chats with those words.';
    },
    async web_fetch({ url }, how = {}) {
      let u; try { u = new URL(String(url)); } catch { throw new Error('That is not an address.'); }
      if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https pages.');
      // in someone else's chat: the open internet only, never the house (host/outside_only.cjs)
      const init = { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'pandora-dee-host' } };
      const r = how.outsideOnly ? await fetchOutside(fetchFn, u.href, init) : await fetchFn(u.href, { ...init, redirect: 'follow' });
      const buf = Buffer.from(await r.arrayBuffer()).subarray(0, FETCH_MAX).toString('utf8');
      const text = /html/i.test(r.headers.get('content-type') || '') ? buf.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim() : buf;
      // an app shell (a page that needs JavaScript): read it rendered in her host's browser, when that's on
      if (opts.render && opts.looksLikeShell && opts.looksLikeShell(text)) {
        try { const p = await opts.render({ url: u.href, outside_only: !!how.outsideOnly }); return `${p.status} ${u.href} (rendered in your host's browser)\n\n${Buffer.from(p.base64, 'base64').toString('utf8').slice(0, 60000)}`; }
        catch (e) { return `${r.status} ${u.href}\n\n${text.slice(0, 60000)}\n\n(This looks like a page that needs JavaScript. ${String(e.message || e)})`; }
      }
      return `${r.status} ${u.href}\n\n${text.slice(0, 60000)}`;
    },
    think({ thought }) { trace('her.think', { thought: String(thought || '') }); return 'Thought noted.'; },
    lens(a) { return lensRun(a || {}, { settings, save: saveSettings, list: lensList, read: readLens }); },
    skill(a) { if (!opts.steer) throw new Error('No skills here.'); return opts.steer.skillTool(a); },
    find_skill(a) { if (!opts.steer) throw new Error('No skills here.'); return opts.steer.findSkillTool(a); },
  };

  function system() {
    const more = (() => { try { return (opts.systemExtra && opts.systemExtra()) || ''; } catch { return ''; } })(); // her verify mode, say
    if (opts.steer) return opts.steer.system() + ' Your vault is your home\'s folder; your tools act on it.' + more;
    const read = (vp, max) => { try { const t = fs.readFileSync(at(vp).full, 'utf8'); return max && t.length > max ? '…' + t.slice(-max) : t; } catch { return ''; } };
    const d = herDir() ? '/' + herDir() : '';
    const parts = [read(`${d}/SOUL.md`), read(`${d}/AGENTS.md`) || read('/AGENTS.md')].filter(Boolean);
    const mem = read(`${d}/Memory.md`, 4000);
    if (mem) parts.push('## Your memory (the end of Memory.md)\n' + mem);
    parts.push(`It is now ${new Date().toString()}. Your vault is your home's folder; your tools act on it.${more}`);
    return parts.join('\n\n');
  }

  async function callTool(name, args, ctx = {}) {
    try {
      // a turn for someone other than her person (on Vector or Discord): only the tools that turn may use, whatever is asked
      if (ctx.scope && ctx.scope.role !== 'owner' && !OTHERS_TOOLS.has(name)) return `Not in this chat: ${name} is only for {{PERSON_NAME}} and your own chats.`;
      if (name === 'tool_search') {
        if (!opts.mcp) return 'No tool servers here.';
        const found = await opts.mcp.search(args && args.query);
        if (ctx.loaded) for (const t of found) ctx.loaded.set(t.name, t);
        return found.length ? `Found (yours from your next step):\n${found.map((t) => `- ${t.name}: ${t.description.slice(0, 200)}`).join('\n')}` : 'No tool of your tool servers matches that.';
      }
      if (name === 'codemode') return await codemode(args || {}, ctx);
      if (name === 'look') return seeing.look(args || {}, ctx.views || []);
      if (name === 'more_tools') return router.moreTools(args || {}, ctx.allTools || [], chatKey(ctx.why));
      if (name === 'list_mcp_resources' || name === 'list_mcp_resource_templates') { if (!opts.mcp || !opts.mcp.listResources) throw new Error('no connected server offers resources'); return await opts.mcp.listResources(args || {}, name.endsWith('templates')); }
      if (name === 'read_mcp_resource') {
        if (!opts.mcp || !opts.mcp.readResource) throw new Error(`server ${args && args.server} is not connected`);
        const today = new Date().toISOString().slice(0, 10);
        return await opts.mcp.readResource(args || {}, (b64, mime) => keepFile(`/attachments/mcp/${today}-resource`, (String(mime || '').split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'bin', Buffer.from(String(b64 || ''), 'base64')));
      }
      if (name === 'delegate') {
        if ((ctx.depth || 0) >= 1) return 'A helper can\'t hand work on again: do it yourself.';
        const task = String((args && args.task) || '').trim(); if (!task) return 'Say what the helper should do.';
        trace('her.delegate', { task });
        const r = await turn({ messages: [{ role: 'user', content: task + (args.context ? `\n\nWhat you need to know:\n${args.context}` : '') }], role: 'chat', why: (ctx.why || '') + ':delegate', depth: (ctx.depth || 0) + 1, scope: ctx.scope });
        return `The helper says:\n${r.content}`;
      }
      if (/^mcp__/.test(name)) { if (!opts.mcp) return `There is no tool called ${name}.`; return await opts.mcp.call(name, args || {}); }
      const later = extra.find((t) => t.def.function.name === name) || deviceTools().find((t) => t.def.function.name === name);
      const own = later ? null : run[name], host = later || hostTools.find((t) => t.def.function.name === name);
      if (!own && !host) return `There is no tool called ${name}.`;
      const others = !!(ctx.scope && ctx.scope.role !== 'owner');
      const out = own ? await own(args || {}, { outsideOnly: others }) : await host.run(args || {}, ctx); return typeof out === 'string' ? out : JSON.stringify(out);
    } catch (e) { return `Not done: ${e && e.message ? e.message : e}`; }
  }

  // ---- her codemode: a script of hers that calls her tool servers' codemode and direct tools and her own tools ----
  const STORE_KEY = 'codemodeStore', STORE_CHATS = 40, STORE_MAX = 64 * 1024;
  const chatKey = (why) => String(why || 'chat').slice(0, 200);
  function storeOf(why) { try { const all = (opts.state && opts.state.lsAll().values[STORE_KEY]) || {}; const v = all[chatKey(why)]; return v && typeof v === 'object' ? v.data || {} : {}; } catch { return {}; } }
  function keepStore(why, data) {
    if (!opts.state) return;
    try {
      if (JSON.stringify(data).length > STORE_MAX) throw new Error('too big');
      const all = { ...((opts.state.lsAll().values[STORE_KEY]) || {}) };
      all[chatKey(why)] = { at: Date.now(), data };
      const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
      for (const k of keys.slice(STORE_CHATS)) delete all[k];
      opts.state.lsSet(STORE_KEY, all, 'her codemode', 'host');
    } catch { log('her.codemode.store.full', {}); }
  }
  /** Her tool servers' tools that codemode scripts call (codemode and direct ones), and whether codemode is offered. */
  async function codemodeTools(ctx) {
    if (ctx && ctx.mcpAll) return ctx.mcpAll;
    let all = []; try { all = opts.mcp ? await opts.mcp.catalog() : []; } catch { all = []; }
    if (ctx) ctx.mcpAll = all;
    return all;
  }
  function offerCodemode(all) {
    if (!opts.mcp || !all.some((t) => t.exposure === 'codemode')) return null;
    try { if (opts.mcp.autoCodemode && !opts.mcp.autoCodemode()) return null; } catch { /* offered */ }
    const cm = all.filter((t) => t.exposure === 'codemode' || t.exposure === 'direct');
    const servers = [...new Set(cm.map((t) => t.server))];
    const desc = Object.fromEntries(((opts.mcp.servers && opts.mcp.servers()) || []).map((x) => [x.name, x.description]));
    return codemodeDef(servers.map((s) => `- mcp__${s} (${cm.filter((t) => t.server === s).length} tools)${desc[s] ? ': ' + desc[s] : ''}`).join('\n'));
  }
  const NOT_IN_SCRIPTS = ['codemode', 'tool_search', 'more_tools'];
  function builtinDefs(depth) {
    const own = TOOLS.filter((t) => !(depth >= 1 && t.function.name === 'delegate') && !extra.some((x) => x.def.function.name === t.function.name));
    return [...own, ...hostTools.map((t) => t.def), ...extraOn().map((t) => t.def), ...deviceTools().map((t) => t.def)].map((t) => t.function).filter((f) => !NOT_IN_SCRIPTS.includes(f.name) && !/^mcp__/.test(f.name));
  }
  /** A file her script made (an image, or output too long to hand back), written in her vault as her Atelier does. */
  function keepFile(vpBase, ext, data) {
    writable();
    let vp = `${vpBase}.${ext}`, i = 2; while (fs.existsSync(at(vp).full)) vp = `${vpBase}-${i++}.${ext}`;
    const f = at(vp); fs.mkdirSync(path.dirname(f.full), { recursive: true }); fs.writeFileSync(f.full, data); log('her.write', { path: f.vp }); return f.vp;
  }
  async function codemode(args, ctx) {
    const code = String(args.code ?? args.script ?? '');
    const all = await codemodeTools(ctx);
    const cm = all.filter((t) => t.exposure === 'codemode' || t.exposure === 'direct');
    const builtins = builtinDefs(ctx.depth || 0);
    const catalog = [...cm.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, mcp: true })), ...builtins.map((f) => ({ name: f.name, description: f.description, inputSchema: f.parameters }))];
    const ns = {};
    for (const x of ((opts.mcp && opts.mcp.servers && opts.mcp.servers()) || [])) ns['mcp__' + x.name] = { name: x.name, description: x.description || '', instructions: '', tools: cm.filter((t) => t.server === x.name).map((t) => t.name) };
    const why = ctx.why || 'chat';
    const data = storeOf(why);
    trace('her.codemode', { why, code });
    const today = new Date().toISOString().slice(0, 10);
    return await runCodemode({
      code, catalog, ns, store: data,
      onStore: (k, v) => { data[k] = v; keepStore(why, data); },
      call: async (name, a) => {
        trace('her.codemode.call', { why, name, args: a });
        if (/^mcp__/.test(name)) {
          if (!catalog.some((t) => t.name === name)) {
            const pre = String(name).split('__').slice(0, 2).join('__') + '__'; const near = catalog.map((t) => t.name).filter((n) => n.startsWith(pre)).slice(0, 8);
            throw new Error(all.some((t) => t.name === name) ? `${name} is a deferred tool: load it with tool_search instead of codemode` : `no tool named ${name}${near.length ? '. Tools on that server: ' + near.join(', ') : '. Use searchTools("…")'}`);
          }
          return await opts.mcp.callRaw(name, a);
        }
        if (builtins.some((f) => f.name === name)) {
          const out = await callTool(name, a, { ...ctx, depth: ctx.depth || 0 });
          if (/^Not done: /.test(out)) throw new Error(out.replace(/^Not done: /, ''));
          return out;
        }
        const near = catalog.map((t) => t.name).filter((n) => n.includes(String(name).split('__').pop())).slice(0, 5);
        throw new Error(`no tool named ${name}${near.length ? '. Did you mean ' + near.join(', ') + '?' : '. Use searchTools("…").'}`);
      },
      saveImage: (b64, mime) => keepFile(`/attachments/mcp/${today}-codemode`, (String(mime || '').split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'bin', Buffer.from(String(b64 || ''), 'base64')),
      saveLong: (text) => keepFile(`/tmp/codemode-${Date.now().toString(36)}`, 'txt', text),
    });
  }

  // ---- the context guard: when a conversation is about to outgrow her context, the older part becomes a summary ----
  // her Atelier's context guard (host/ctxguard.cjs): the whole request counted (her tools too), room kept for the
  // reply, a server's real limit learned when it says the prompt was too long
  const ctxOf = () => { try { return (opts.context && opts.context()) || {}; } catch { return {}; } };
  const memLs = {};
  const ctxg = createCtxGuard({
    state: opts.state || { lsAll: () => ({ values: memLs }), lsSet: (k, v) => { memLs[k] = v; } },
    base: () => ctxOf().numCtx, pct: () => ctxOf().compactPct, key: (role) => (opts.ctxKey ? opts.ctxKey(role) : role),
  });
  async function guard(msgs, why, tools = [], role = 'chat') {
    const c = ctxOf();
    if (c.compactAuto === false) return msgs;
    if (ctxg.estimate(msgs, tools, role) <= ctxg.target(ctxg.limit(role))) return msgs;
    const keep = Math.max(2, (Number(c.compactKeep) || 2) * 2);
    let h = 0; while (h < msgs.length && msgs[h].role === 'system') h++;
    const head = msgs.slice(0, h); // who she is, and a turn's own notes (where she's visiting, what's waiting): kept whole
    let cut = msgs.length - keep; while (cut > h && msgs[cut].role === 'tool') cut--; // never split a tool call from its result
    const older = msgs.slice(head.length, cut), recent = msgs.slice(cut);
    if (!older.length) return msgs;
    const transcript = older.map((m) => `${m.role}: ${String(m.content || (m.tool_calls ? '[asked for ' + m.tool_calls.map((t) => t.function && t.function.name).join(', ') + ']' : '')).slice(0, 4000)}`).join('\n');
    let summary = '';
    try { summary = String((await opts.chat('compaction', { messages: [{ role: 'system', content: 'Summarise this earlier part of a conversation for the one who had it, keeping every fact, decision, name, file and open thread they will need. Plain prose, first person where it is theirs.' }, { role: 'user', content: transcript }] })).content || ''); }
    catch { summary = ''; }
    if (!summary.trim()) { log('loop.compact.failed', { why }); return [...head, ...recent]; }
    log('loop.compacted', { why, from: older.length }); trace('her.compacted', { why, summary });
    return [...head, { role: 'system', content: `Earlier in this conversation (a summary, made when it grew long):\n${summary}` }, ...recent];
  }

  /** One of her turns: the model, her tools, until she answers in words. → { content, rounds, tools: [names] }
   *  onStep(message): each assistant message (with its tool calls) and each tool result, as it happens (for a chat
   *  every device watches); signal: an AbortSignal that stops her between steps. */
  async function turn({ messages, role = 'chat', why = '', depth = 0, onStep, signal, scope }) {
    const step = (m) => { if (onStep) { try { onStep(m); } catch { /* a watcher never stops her */ } } };
    const stopped = () => !!(signal && signal.aborted);
    // who she is comes first, always; a caller's own notes (what's waiting, where she's visiting) follow it
    // her reply style and the hat she's wearing, in her own chats (host/style_lens.cjs)
    const mine = !(scope && scope.role && scope.role !== 'owner');
    let msgs = [{ role: 'system', content: system() + (mine ? styleLensText(settings(), readLens) : '') }, ...messages];
    const own = TOOLS.filter((t) => !(depth >= 1 && t.function.name === 'delegate') && !extra.some((x) => x.def.function.name === t.function.name));
    const tctx = { depth, why, scope, views: [] }; // views: pictures she asked to see (look), shown after the round's tools
    // someone other than her person, on Vector or Discord: her talking and community tools only (host/bridge_tools.cjs)
    const others = !!(scope && scope.role !== 'owner');
    const offered = (list) => (others ? list.filter((t) => OTHERS_TOOLS.has(t.function.name)) : list);
    const mcpAll = await codemodeTools(tctx);
    const direct = mcpAll.filter((t) => t.exposure === 'direct');
    const cmDef = offerCodemode(mcpAll);
    const loaded = new Map(); // tools found with tool_search, declared from the next step
    // her tool servers' resources: offered when one of them has some
    let resServers = []; try { resServers = opts.mcp && opts.mcp.resourceServers ? await opts.mcp.resourceServers() : []; } catch { resServers = []; }
    const resDefs = resServers.length ? [
      def('list_mcp_resources', `List resources (files, records, documents) offered by MCP servers: ${resServers.join(', ')}. Returns JSON.`, { server: { type: 'string' }, cursor: { type: 'string' } }),
      def('list_mcp_resource_templates', 'List MCP resource URI templates.', { server: { type: 'string' }, cursor: { type: 'string' } }),
      def('read_mcp_resource', 'Read one MCP resource by server and uri.', { server: { type: 'string' }, uri: { type: 'string' } }, ['server', 'uri']),
    ] : [];
    // a chat through her bridges always has its channel's tools
    const must = scope ? ['vector', 'discord', 'discord_history', 'notify_owner'] : [];
    const used = [];
    // her model router (as her Atelier's): in a chat with her person, her decision model picks which of her models
    // answers this turn; unsure, failed or off, her usual model answers (host/model_router.cjs)
    let routed = null;
    if (opts.modelRouter && role === 'chat' && !others && depth === 0) {
      try { routed = await opts.modelRouter.route({ messages, why }); } catch { routed = null; }
    }
    const prefer = routed && !routed.fallback && !routed.main ? { provider: routed.provider, model: routed.model } : null;
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      if (stopped()) return { content: '', rounds: round - 1, tools: used, stopped: true };
      const every = [...own, ...hostTools.map((t) => t.def), ...extraOn().map((t) => t.def), ...deviceTools().map((t) => t.def), ...(cmDef ? [cmDef] : []), ...resDefs, ...[...direct, ...loaded.values()].map((t) => opts.mcp.def(t))];
      tctx.allTools = every;
      // her tool router (as her Atelier's): the seldom-used ones only when they fit; someone else's chat has few anyway
      const tools = others ? offered(every) : router.route(every, { messages: msgs, key: chatKey(why), must }).tools;
      msgs = await guard(msgs, why, tools, role);
      // what's sent is made to fit (older tool results cut down first); her chat itself keeps everything
      let fit = ctxg.fit(msgs, tools, role); if (fit.trimmed) log('loop.ctx.trimmed', { why, est: fit.est, limit: fit.lim });
      let r;
      for (let tries = 0; ; tries++) {
        try { r = await opts.chat(role, { messages: fit.msgs, tools, ...(prefer ? { prefer } : {}) }); break; }
        catch (e) {
          // a server that says the prompt is too long: learn its limit, trim, and try again (what it said stays here)
          const said = ((e && e.all) || [String((e && e.message) || e)]).find(ctxg.isCtxError);
          if (!said || tries >= 2) throw e;
          ctxg.learn(said, fit.est, role); log('loop.ctx.retry', { why, limit: ctxg.limit(role) });
          fit = ctxg.fit(msgs, tools, role); fit.msgs = ctxg.shrink(fit.msgs, tools, ctxg.target(ctxg.limit(role)), role);
        }
      }
      const calls = Array.isArray(r.tool_calls) ? r.tool_calls : [];
      if (!calls.length) return { content: r.content, rounds: round, tools: used, ...(routed ? { routed: routedView(routed, r) } : {}) };
      msgs.push({ role: 'assistant', content: r.content || '', tool_calls: calls });
      step({ role: 'assistant', content: r.content || '', tool_calls: calls });
      for (const c of calls) {
        if (stopped()) { msgs.push({ role: 'tool', tool_call_id: c.id, name: c.function && c.function.name, content: 'Stopped before this ran.' }); continue; }
        const name = c.function && c.function.name; let args = c.function && c.function.arguments;
        if (typeof args === 'string') { try { args = JSON.parse(args || '{}'); } catch { args = {}; } }
        trace('her.tool', { why, name, args });
        const out = await callTool(name, args, { ...tctx, loaded, allTools: tctx.allTools });
        trace('her.tool.result', { why, name, out: out.slice(0, 4000) });
        used.push(name);
        msgs.push({ role: 'tool', tool_call_id: c.id, name, content: out });
        step({ role: 'tool', tool_call_id: c.id, name, content: out });
      }
      // the pictures she asked to see, in the next message, as her Atelier sends them (not kept in her chat's record)
      if (tctx.views.length) {
        const v = tctx.views.splice(0, 8); tctx.views.length = 0;
        msgs.push({ role: 'user', content: `[Images you asked to see: ${v.map((x) => x.label).join(', ')}]`, images: v.map((x) => x.b64), imageTypes: v.map((x) => x.mime) });
      }
    }
    log('loop.rounds', { why, rounds: MAX_ROUNDS });
    return { content: 'I did a lot of steps and stopped before finishing: ask me to carry on.', rounds: MAX_ROUNDS, tools: used };
  }

  return {
    turn, system, TOOLS, callTool, notes, ctx: ctxg,
    /** Her shell (made the first time it's asked for): her Lisp runs its programs in its node sandbox. */
    shell: () => shellOf(),
    addTools: (list) => { for (const t of list) if (!extra.some((x) => x.def.function.name === t.def.function.name)) extra.push(t); },
    allToolDefs: () => [...TOOLS.filter((t) => !extra.some((x) => x.def.function.name === t.function.name)), ...hostTools.map((t) => t.def), ...extraOn().map((t) => t.def), ...deviceTools().map((t) => t.def)],
  };
}

module.exports = { createLoop, TOOLS };
