/* ---------- node: run JS in a worker with a tiny fs/path shim ---------- */
const NODE_PRELUDE = /*@@json modules/node_prelude.js@@*/;
/* =====================================================================
   TERMINAL (xterm.js, with a plain fallback)
   ===================================================================== */
const userShell = new Shell({});
const PROMPT = () => `\x1b[38;2;31;229;165mpi\x1b[38;2;131;153;143m@\x1b[38;2;255;61;79mnetrunner\x1b[0m:\x1b[38;2;255;184;198m${userShell.cwd}\x1b[0m$ `;
const term = (() => {
  const host = $('#term');
  if (!window.Terminal) {
    host.innerHTML = '<pre id="tfb" class="mono text-[12.5px] whitespace-pre-wrap h-full overflow-auto m-0" style="color:#dceee7"></pre>';
    const pre = $('#tfb'); const strip = s => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
    return { write: s => { pre.textContent += strip(s); pre.scrollTop = pre.scrollHeight; }, clear: () => pre.textContent = '', onData: () => {}, fit: () => {}, focus: () => {}, fallback: true };
  }
  const t = new Terminal({ convertEol: true, cursorBlink: false, disableStdin: true, fontFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace', fontSize: 11.5, lineHeight: 1.25, scrollback: 5000, allowTransparency: true,
    theme: { background: 'rgba(0,0,0,0)', foreground: '#dceee7', cursor: '#1fe5a5', cursorAccent: '#000', selectionBackground: 'rgba(31,229,165,.28)', black: '#06100c', red: '#ff3d4f', green: '#1fe5a5', yellow: '#e9d27a', blue: '#6fa8ff', magenta: '#ff8fb1', cyan: '#5fe3d6', white: '#dceee7', brightBlack: '#5a7066', brightRed: '#ff6b78', brightGreen: '#7ff5cb', brightYellow: '#f5e3a0', brightBlue: '#9cc2ff', brightMagenta: '#ffb8c6', brightCyan: '#9ff0e8', brightWhite: '#ffffff' } });
  const fit = new FitAddon.FitAddon(); t.loadAddon(fit); t.open(host);
  const doFit = () => { try { if (host.offsetParent) fit.fit(); } catch {} };
  new ResizeObserver(doFit).observe(host); setTimeout(doFit, 50);
  return { write: s => t.write(s), clear: () => t.clear(), onData: f => t.onData(f), fit: doFit, focus: () => t.focus(), _t: t };
})();
const termState = { line: '', cur: 0, hist: ls.get('hist', []), hi: -1, busy: false };
function redraw() { const { line, cur } = termState; term.write('\r\x1b[K' + PROMPT() + line + (line.length - cur ? `\x1b[${line.length - cur}D` : '')); }
function termPrint(s, err) { term.write(err ? `\x1b[38;2;255;61;79m${s}\x1b[0m` : s); }
async function termExec(cmd) {
  termState.busy = true; userShell.aborted = false;
  if (cmd.trim()) { termState.hist.push(cmd); termState.hist = termState.hist.slice(-200); ls.set('hist', termState.hist); }
  userShell.onOutput = (s, err) => termPrint(s, err);
  try { await userShell.run(cmd); } finally { userShell.onOutput = null; termState.busy = false; }
  term.write(PROMPT());
}
if (term.fallback) {
    /* mobile build: the shell input bar below handles typing for both terminal modes */
} else term.onData(async d => {
  const S_ = termState;
  if (S_.busy) { if (d === '\x03') userShell.aborted = true; return; }
  if (d === '\r') { term.write('\r\n'); const l = S_.line; S_.line = ''; S_.cur = 0; S_.hi = -1; await termExec(l); return; }
  if (d === '\x7f' || d === '\b') { if (S_.cur > 0) { S_.line = S_.line.slice(0, S_.cur - 1) + S_.line.slice(S_.cur); S_.cur--; redraw(); } return; }
  if (d === '\x03') { term.write('^C\r\n'); S_.line = ''; S_.cur = 0; term.write(PROMPT()); return; }
  if (d === '\x0c') { term.clear(); redraw(); return; }
  if (d === '\x1b[A' || d === '\x1b[B') { const h = S_.hist; if (!h.length) return; if (d === '\x1b[A') S_.hi = S_.hi < 0 ? h.length - 1 : Math.max(0, S_.hi - 1); else S_.hi = S_.hi < 0 ? -1 : S_.hi + 1; if (S_.hi >= h.length) S_.hi = -1; S_.line = S_.hi < 0 ? '' : h[S_.hi]; S_.cur = S_.line.length; redraw(); return; }
  if (d === '\x1b[D') { if (S_.cur > 0) { S_.cur--; term.write(d); } return; }
  if (d === '\x1b[C') { if (S_.cur < S_.line.length) { S_.cur++; term.write(d); } return; }
  if (d === '\x1b[H' || d === '\x01') { S_.cur = 0; redraw(); return; }
  if (d === '\x1b[F' || d === '\x05') { S_.cur = S_.line.length; redraw(); return; }
  if (d === '\x15') { S_.line = S_.line.slice(S_.cur); S_.cur = 0; redraw(); return; }
  if (d === '\t') { // filename completion
    const before = S_.line.slice(0, S_.cur); const m = /(\S*)$/.exec(before); const word = m[1]; const dirPart = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : ''; const base = word.slice(dirPart.length);
    let names = []; try { names = vfs.list(vfs.norm(dirPart || '.', userShell.cwd)).filter(n => n.startsWith(base)); } catch {}
    if (!dirPart && before.trim() === word) names = [...new Set([...names, ...Object.keys(BUILTINS), ...Object.keys(APPLETS), ...bb.applets].filter(n => n.startsWith(base)))];
    if (names.length === 1) { let add = names[0].slice(base.length); const full = vfs.norm(dirPart + names[0], userShell.cwd); add += vfs.isDir(full) ? '/' : ' '; S_.line = before + add + S_.line.slice(S_.cur); S_.cur += add.length; redraw(); }
    else if (names.length > 1) { let pre = names[0]; for (const n of names) while (!n.startsWith(pre)) pre = pre.slice(0, -1); if (pre.length > base.length) { const add = pre.slice(base.length); S_.line = before + add + S_.line.slice(S_.cur); S_.cur += add.length; redraw(); } else { term.write('\r\n' + names.join('  ') + '\r\n'); redraw(); } }
    return;
  }
  if (d.startsWith('\x1b')) return;
  const clean = d.replace(/[\x00-\x1f]/g, m => m === '\n' || m === '\r' ? ' ' : '');
  S_.line = S_.line.slice(0, S_.cur) + clean + S_.line.slice(S_.cur); S_.cur += clean.length; redraw();
});
function termBanner() {
  term.write('\x1b[38;2;31;229;165m  ██████  ██   ███    ██ ███████ ████████\x1b[0m\r\n');
  term.write('\x1b[38;2;31;229;165m  ██   ██ ██   ████   ██ ██         ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;184;198m  ██████  ██   ██ ██  ██ █████      ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;61;79m  ██      ██   ██  ██ ██ ██         ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;61;79m  ██      ██   ██   ████ ███████    ██\x1b[0m\r\n\r\n');
  term.write(`\x1b[2m  Shared shell with the agent. Type \x1b[0m\x1b[33mhelp\x1b[0m\x1b[2m for applets, \x1b[0m\x1b[33msearch\x1b[0m\x1b[2m / \x1b[0m\x1b[33mtags\x1b[0m\x1b[2m / \x1b[0m\x1b[33mopen <leaf>\x1b[0m\x1b[2m for the Atelier.\x1b[0m\r\n\r\n`);
  term.write(PROMPT());
}

/* =====================================================================
   OLLAMA CLIENT — ollama-js browser build from jsDelivr, fetch fallback
   ===================================================================== */
let OllamaLib = null;
async function loadOllamaLib() {
  try { const m = await import('https://cdn.jsdelivr.net/npm/ollama@0.6.0/dist/browser.mjs/+esm'); OllamaLib = m.Ollama || m.default?.Ollama || null; } catch (e) { console.warn('ollama-js failed to load; using fetch fallback', e); }
}
/*@@include modules/providers.js@@*/
function setOllamaChip(state, text) { $('#dotOllama').className = 'dot ' + state; $('#txtOllama').textContent = (PROVIDERS[activeProv]?.chip || 'OLLAMA') + ' ' + text; $('#chipOllama').title = providerName(); }
function fillModelSelects() {
  for (const sel of [$('#modelSel'), $('#sModel')]) {
    sel.innerHTML = models.length ? models.map(m => `<option ${m === S.model ? 'selected' : ''}>${esc(m)}</option>`).join('') : `<option value="">${S.model ? esc(S.model) : 'no models'}</option>`;
  }
  $('#hdrModel').textContent = (S.model ? S.model : models.length ? 'pick a model' : (activeProv === 'local' ? 'Ollama offline' : PROVIDERS[activeProv].label + ' offline')) + (activeProv !== 'local' && S.model ? ' · ' + PROVIDERS[activeProv].label.replace('OpenAI-compatible', 'API') : '');
  if ($('#provSel')) $('#provSel').value = S.provider || 'local';
  $('#hdrDot').className = 'dot ' + (models.length ? 'ok' : 'bad');
}

/* =====================================================================
   TOOLS
   ===================================================================== */
const MAX_LINES = 2000, MAX_BYTES = 50 * 1024;
// A tool result over RESULT_CAP comes into the conversation as its beginning and end, with its size and how to get the
// rest (full=true), so one read or one big listing doesn't fill the window (Pandora Dee Fae's context architecture,
// 2026-12-15). full=true on any tool call (built-in or MCP) brings the whole result; the Atelier keeps that argument
// for itself and never sends it to an MCP server.
const RESULT_CAP = 5120;
const RESULT_UNCAPPED = new Set(['skill', 'find_skill', 'tool_search', 'more_tools', 'letters', 'think']);
const readFull = a => a?.full === true || a?.full === 'true';
function resultCap(name, args, result) {
  const t = String(result ?? '');
  // bash keeps its own limit (2000 lines / 50KB), with a note when the output is big
  if (name === 'bash') return t.length > 10240 ? `${t}\n\n[This output is ${fmtSize(t.length)}. Big outputs fill the window: head, tail or grep can keep it to what's needed.]` : t;
  if (t.length <= RESULT_CAP || readFull(args) || RESULT_UNCAPPED.has(name)) return t;
  const lines = t.split('\n').length;
  return `${t.slice(0, 2600)}\n\n[… ${fmtSize(t.length - 4400)} not shown …]\n\n${t.slice(-1800)}\n\n[This result is ${fmtSize(t.length)} (${lines} lines). Call ${name} again with full=true for all of it${name === 'read' ? ', or offset/limit for a part' : ''}.]`;
}
function truncateHead(text) {
  const L = text.split('\n'); let out = L, note = '';
  if (L.length > MAX_LINES) { out = L.slice(0, MAX_LINES); note = `\n[truncated: showing ${MAX_LINES} of ${L.length} lines]`; }
  let s = out.join('\n'); if (s.length > MAX_BYTES) { s = s.slice(0, MAX_BYTES); note = `\n[truncated at ${MAX_BYTES / 1024}KB]`; }
  return s + note;
}
function truncateTail(text) {
  const L = text.split('\n'); let s = text, note = '';
  if (L.length > MAX_LINES) { s = L.slice(-MAX_LINES).join('\n'); note = `[output truncated: showing last ${MAX_LINES} of ${L.length} lines]\n`; }
  if (s.length > MAX_BYTES) { s = s.slice(-MAX_BYTES); note = `[output truncated to last ${MAX_BYTES / 1024}KB]\n`; }
  return note + s;
}

const tasks = { items: [], seq: 0 };
const TOOL_DEFS = [
  { name: 'read', description: 'Read the contents of a file. A long file comes back as its first and last 50 lines with its size; full=true returns all of it (up to 2000 lines or 50KB), and offset/limit return a part.',
    parameters: { type: 'object', properties: { path: { type: 'string', description: 'Path to the file (relative to / or absolute)' }, full: { type: 'boolean', description: 'true: the whole file (a long file otherwise comes back as its first and last 50 lines)' }, offset: { type: 'number', description: 'Line number to start from (1-indexed)' }, limit: { type: 'number', description: 'Maximum number of lines to read' } }, required: ['path'] } },
  { name: 'write', description: 'Write content to a file. Creates the file if missing, overwrites it otherwise, and creates parent directories.',
    parameters: { type: 'object', properties: { path: { type: 'string', description: 'Path to the file' }, content: { type: 'string', description: 'Full file content' } }, required: ['path', 'content'] } },
  { name: 'edit', description: 'Edit a file by replacing exact text. oldText must match exactly once (including whitespace). Read the file first.',
    parameters: { type: 'object', properties: { path: { type: 'string', description: 'Path to the file' }, oldText: { type: 'string', description: 'Exact text to find and replace' }, newText: { type: 'string', description: 'Replacement text' } }, required: ['path', 'oldText', 'newText'] } },
  { name: 'bash', description: 'Run a command in the BusyBox shell at /. Returns stdout and stderr (last 2000 lines / 50KB). Supports pipes, redirects, &&, ||, ;, $VAR, $(...), globs. No loops or if blocks; no network; no package managers. For scripts longer than a line, write a .js or .py file and run `node file.js` or `python file.py` (both work on the vault files). SQLite: sqlite3 file.db "SQL" (-json, -csv, -box; .tables .schema .import .dump), node:sqlite, python sqlite3. Vault commands: search <words|#tag>, tags, links <note>, backlinks <note>.',
    parameters: { type: 'object', properties: { command: { type: 'string', description: 'Command to execute' }, timeout: { type: 'number', description: 'Timeout in seconds (default 60)' } }, required: ['command'] } },
  { name: 'tasks', description: 'Manage the visible task list. Use it to plan multi-step work, then mark tasks in_progress and done as you go. Actions: add (titles), update (id + status and/or title), remove (id), list, clear.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['add', 'update', 'remove', 'list', 'clear'] }, titles: { type: 'array', items: { type: 'string' }, description: 'For add: one title per task' }, id: { type: 'number', description: 'Task id for update/remove' }, status: { type: 'string', enum: ['pending', 'in_progress', 'done'] }, title: { type: 'string' } }, required: ['action'] } },
  { name: 'web_search', description: 'Search the web. Returns titles, URLs and snippets. Use for current information, docs, and error messages.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Search query' }, max_results: { type: 'number', description: 'Max results (default 5, max 10)' } }, required: ['query'] } },
  { name: 'web_fetch', description: 'Fetch a web page and return it as readable text/markdown.',
    parameters: { type: 'object', properties: { url: { type: 'string', description: 'Absolute http(s) URL' } }, required: ['url'] } },
  { name: 'apps', description: 'Use the webxdc apps installed in the Apps tab (offline mini apps: games, polls, checklists, editors). list: installed apps. read: an app\'s updates (its shared state, in order; since=<serial> for only new ones). send: post your own update (payload in the JSON shape the app uses: read its updates or source first). open: show it on {{PARTNER_NAME}}\'s screen. files / source: see its code. install: from a vault .xdc file, a vault folder with index.html (to install an app you wrote), or a URL. export: save it as a .xdc in the vault.',
    parameters: { type: 'object', properties: {
      action: { type: 'string', enum: ['list', 'read', 'send', 'open', 'files', 'source', 'install', 'export'] },
      app: { type: 'string', description: 'App name or id' },
      payload: { type: 'object', description: 'send: the update payload (JSON) the app expects' },
      info: { type: 'string', description: 'send: optional short info message shown to {{PARTNER_NAME}}' },
      summary: { type: 'string', description: 'send: optional new summary line for the app' },
      since: { type: 'number', description: 'read: only updates after this serial' },
      limit: { type: 'number', description: 'read: max updates (default 30, newest)' },
      file: { type: 'string', description: 'source: file inside the app, e.g. index.html' },
      path: { type: 'string', description: 'install: vault path of a .xdc or app folder; export: where to save' },
      url: { type: 'string', description: 'install: https link to a .xdc file' } }, required: ['action'] } },
  { name: 'http_request', description: 'Call an HTTP API: any method (GET, POST, PUT, PATCH, DELETE, HEAD) with headers and a JSON, form or raw body. Returns the status, key headers and the body (JSON pretty-printed). Binary responses (images, PDFs, .xdc apps) are saved to the vault and the path is returned. Write API keys as {{NAME}} using the secret names listed in your instructions; never ask {{PARTNER_NAME}} to paste keys into chat.',
    parameters: { type: 'object', properties: {
      method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], description: 'Default GET' },
      url: { type: 'string', description: 'Absolute http(s) URL; may contain {{SECRET}}' },
      headers: { type: 'object', description: 'Request headers, e.g. {"Authorization": "Bearer {{API_KEY}}"}' },
      query: { type: 'object', description: 'Query-string parameters to add to the URL' },
      json: { type: 'object', description: 'JSON body (sets Content-Type: application/json)' },
      form: { type: 'object', description: 'Form body (application/x-www-form-urlencoded)' },
      body: { type: 'string', description: 'Raw body text, if not json/form' },
      save_to: { type: 'string', description: 'Optional vault path to save the response body to' },
      timeout: { type: 'number', description: 'Seconds (default 30, max 120)' } }, required: ['url'] } },
  { name: 'skill', description: 'Load one of your skills (instruction packs listed in your instructions under Skills) by name, and get its step-by-step instructions to follow.',
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'Skill name, e.g. daily-review' }, input: { type: 'string', description: 'Optional: what to apply it to' } }, required: ['name'] } },
  { name: 'memory', description: 'Your long-term memory across chats, kept in the note /Pandora/Memory.md (you see it in your instructions every chat). save: remember one durable fact (who {{PARTNER_NAME}} is, preferences, projects, people, decisions, or anything they ask you to remember). search: look through memory and your journal of past chats. forget: delete remembered lines containing text. list: show all of memory.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['save', 'search', 'forget', 'list'] }, text: { type: 'string', description: 'save: the fact, as one short sentence. search: words to look for. forget: text of the memory to delete.' }, section: { type: 'string', enum: ['about', 'preferences', 'projects', 'notes'], description: 'save: where it belongs (default notes)' } }, required: ['action'] } },
  { name: 'embeddings', description: 'Semantic search and storage on sqlite-vec, with embeddings from Ollama. Collections: "memory" and "journal" (kept in step automatically), "notes" (the vault, after the index action) and any collection name you choose for your own text. search: the closest texts to a query; mode hybrid (default: meaning + keywords, fused), semantic or keyword; collection limits it (default: all). add: store text (or texts) in a collection of your own so you can find it by meaning later. index: embed the vault\'s notes (optional path = a folder). remove: delete by id, source or whole collection. compare: cosine similarity of two texts (a, b). status: model, sizes, problems. For facts about {{PARTNER_NAME}} use the memory tool; use this for research, snippets, documents and anything you want to search by meaning.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['search', 'add', 'index', 'remove', 'compare', 'status'] }, query: { type: 'string', description: 'search: what to look for' }, text: { type: 'string', description: 'add: the text to store' }, texts: { type: 'array', items: { type: 'string' }, description: 'add: several texts at once' }, collection: { type: 'string', description: 'search/add/remove: collection name (search takes a comma list)' }, source: { type: 'string', description: 'add: where the text came from (a note path, URL …); remove: delete everything from that source' }, head: { type: 'string', description: 'add: a short title for the text' }, k: { type: 'number', description: 'search: results (default 8, max 30)' }, mode: { type: 'string', enum: ['hybrid', 'semantic', 'keyword'] }, id: { type: 'number', description: 'remove: id from a search result' }, path: { type: 'string', description: 'index: only notes under this folder' }, a: { type: 'string', description: 'compare: first text' }, b: { type: 'string', description: 'compare: second text' } }, required: ['action'] } },
  { name: 'notes_search', description: 'Search the markdown vault. Ranked by note name and text matches. A query like "#project" lists notes with that tag. An empty query returns a vault overview (note count, folders, tags, most-linked notes). Use this before creating a note to avoid duplicates.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Words to find, or #tag. Empty for an overview.' }, limit: { type: 'number', description: 'Max results (default 10, max 30)' } } } },
  { name: 'note_links', description: 'Show the link graph around one note: backlinks (with the line that links), outgoing links, unresolved [[links]] to notes that do not exist yet, and tags.',
    parameters: { type: 'object', properties: { note: { type: 'string', description: 'Note name (e.g. "Inbox") or path (e.g. /projects/Plan.md)' } }, required: ['note'] } },
  { name: 'open_note', description: 'Show a note on {{PARTNER_NAME}}\'s screen. Use when {{PARTNER_NAME}} asks to see or open a note, or after writing a note they asked for.',
    parameters: { type: 'object', properties: { note: { type: 'string', description: 'Note name or path' }, mode: { type: 'string', enum: ['read', 'edit', 'split'], description: 'View mode (default read)' } }, required: ['note'] } },
  { name: 'decide', description: 'Ask the local decision model (Ollaya or Ollama) to judge a piece of text. Returns calibrated probabilities, not prose. Use for triage, routing, classification, severity scores and yes/no checks (e.g. "is this test output a pass?", "which module does this stack trace point to?").',
    parameters: { type: 'object', properties: { state: { type: 'string', description: 'The text to judge: a message, log, diff, error or JSON' }, question: { type: 'string', description: 'What to decide, as an instruction' }, type: { type: 'string', enum: ['choice', 'score', 'yesno'], description: 'choice = pick one option; score = pick a level; yesno = true/false' }, options: { type: 'array', items: { type: 'string' }, description: 'choice: 2+ option labels. score: 2-10 level descriptions, lowest first. Not used for yesno.' } }, required: ['state', 'question', 'type'] } },
  { name: 'schedule', description: 'Create, list, pause/resume or delete scheduled prompts and reminders. Use whenever {{PARTNER_NAME}} wants something to happen at a time or repeatedly. Each run sends the prompt to you as a new message; or it runs a shell command ("command", no chat, output in /Pandora/Logs/cron.log) or one of your rituals ("flow": its name). For add, give "when" in plain English (e.g. "every day at 9am", "weekdays at 8:30", "every 30 minutes", "in 20 minutes", "tomorrow at 7pm") and "prompt" = what to do or say at that time. Do not ask {{PARTNER_NAME}} for cron syntax.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['add', 'list', 'remove', 'enable', 'disable'] }, name: { type: 'string', description: 'Short name (add)' }, when: { type: 'string', description: 'When to run, in plain English or 5-field cron. Examples: "every day at 9am", "weekdays at 8:30", "every monday at 6pm", "every 30 minutes", "in 20 minutes", "tomorrow at 7pm", "0 9 * * *" (add)' }, prompt: { type: 'string', description: 'What to do or say each time, e.g. "Remind {{PARTNER_NAME}} to finish their projects" (add)' }, command: { type: 'string', description: 'add: run this shell command instead of a prompt, e.g. "node /scripts/sync.js"' }, flow: { type: 'string', description: 'add: run this flow (by name) instead of a prompt' }, input: { type: 'object', description: 'add with flow: the flow\'s input' }, playbook: { type: 'string', description: 'add: run this saved, approved playbook (by name) instead of a prompt' }, vars: { type: 'object', description: 'add with playbook: values for variables the playbook declares' }, chat: { type: 'string', enum: ['new', 'same'], description: 'new = fresh chat per run (default), same = keep one chat' }, id: { type: 'string', description: 'Schedule id (remove/enable/disable)' } }, required: ['action'] } },
];
const OLLAMA_TOOLS = TOOL_DEFS.map(t => ({ type: 'function', function: t }));
const activeTools = () => dcFilterTools(vecFilterTools([...OLLAMA_TOOLS.filter(t => (t.function.name !== 'decide' || (S.ollayaOn && S.ollayaModel)) && (t.function.name !== 'memory' || S.memoryOn) && (t.function.name !== 'embeddings' || (S.memoryOn && S.embedOn !== false))), ...VEC_TOOL_DEFS.map(f => ({ type: 'function', function: f })), ...FLOW_TOOL_DEFS.map(f => ({ type: 'function', function: f })), ...SIS_TOOL_DEFS.filter(() => !!S.sisOn).map(f => ({ type: 'function', function: f })), ...DC_TOOL_DEFS.map(f => ({ type: 'function', function: f })), ...BL_TOOL_DEFS.filter(() => S.vecOn || S.dcOn).map(f => ({ type: 'function', function: f })), ...USB_TOOL_DEFS.filter(() => !!S.usbOn).map(f => ({ type: 'function', function: f })), ...WORLD_TOOL_DEFS.filter(t => enhToolOn(t.name)).map(f => ({ type: 'function', function: f })), ...mcpToolDefs()]));

