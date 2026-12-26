/* ---------------- decision models: Ollaya, or Ollama 0.35+ (same /v1/systemone API) ---------------- */
const decName = () => S.decideProv === 'ollama' ? 'Ollama' : 'Ollaya';
const ollayaBase = () => (S.decideProv === 'ollama' ? (S.decideOllamaHost || S.host || DEFAULTS.host) : (S.ollayaHost || DEFAULTS.ollayaHost)).replace(/\/+$/, '');
const ollayaHeaders = () => { const h = { 'Content-Type': 'application/json' }; if (S.ollayaKey) h.Authorization = 'Bearer ' + S.ollayaKey; return h; };
let ollayaModels = [], ollayaState = 'off';
async function ollayaErr(r) {
  let msg = 'HTTP ' + r.status;
  try { const j = await r.json(); msg = (j.error || msg) + (j.detail ? ' — ' + JSON.stringify(j.detail).slice(0, 300) : ''); } catch {}
  const N = decName(), U = N.toUpperCase();
  if (r.status === 403) msg += `. ${N} refused this page's origin: restart it with ${U}_ORIGINS="*" ${N.toLowerCase()} serve (opening the page as a local file also works).`;
  if (r.status === 401) msg += `. The API key was rejected${N === 'Ollaya' ? ' (OLLAYA_API_KEY)' : ''}.`;
  if (r.status === 404 && N === 'Ollama') msg += '. Decision models need Ollama 0.35 or newer.';
  return msg;
}
async function ollayaFetch(path, init = {}) {
  try { return await fetch(ollayaBase() + path, { ...init, headers: ollayaHeaders() }); }
  catch (e) { const N = decName(); throw new Error(`could not reach ${N} at ${ollayaBase()}. Is "${N.toLowerCase()} serve" running? If it is, the browser blocked the request: restart it with ${N.toUpperCase()}_ORIGINS="*".`); }
}
async function ollayaScan() {
  const r = await ollayaFetch('/api/tags'); if (!r.ok) throw new Error(await ollayaErr(r));
  const j = await r.json(); ollayaModels = (j.models || []).map(m => m.name || m.model).filter(Boolean);
  return ollayaModels;
}
async function ollayaDecide({ state, question, type = 'choice', options } = {}) {
  if (!S.ollayaOn) throw new Error('Decisions are turned off (Config → Decision models).');
  if (!S.ollayaModel) throw new Error(`No decision model is selected (Config → Decision models → Scan ${decName()}).`);
  const t = type === 'yesno' ? 'noul' : type;
  const q = { type: t, instructions: String(question || '') };
  const opts = Array.isArray(options) ? options.map(String).map(x => x.trim()).filter(Boolean) : [];
  if (t === 'choice') { if (opts.length < 2) throw new Error('type "choice" needs at least 2 options'); q.criteria = opts.slice(0, 255); }
  else if (t === 'score') { if (opts.length < 2) throw new Error('type "score" needs 2-10 level descriptions, lowest first'); q.criteria = opts.slice(0, 10); }
  else if (t !== 'noul') throw new Error('type must be choice, score or yesno');
  const body = { model: S.ollayaModel, state: typeof state === 'string' ? state : JSON.stringify(state ?? ''), questions: { q } };
  const r = await ollayaFetch('/v1/systemone', { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await ollayaErr(r));
  const j = await r.json(); const a = j.answers?.q;
  if (!a) return JSON.stringify(j).slice(0, 2000);
  const fmtP = p => Array.isArray(p) ? p.map((v, i) => [String(i), v]) : Object.entries(p || {});
  const probs = fmtP(a.probabilities).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(+v).toFixed(3)}`).join(', ');
  const head = a.type === 'score' || 'score' in a ? `score: ${a.score}${a.legend != null ? ` (${typeof a.legend === 'string' ? a.legend : JSON.stringify(a.legend).slice(0, 200)})` : ''}`
    : 'choice' in a ? `choice: ${a.choice}` : `answer: ${JSON.stringify(a.noul)}`;
  return `${head}${a.confidence != null ? ` | confidence ${(+a.confidence).toFixed(3)}` : ''}${probs ? `\nprobabilities: ${probs}` : ''}\nmodel: ${j.model || S.ollayaModel}`;
}
async function ollayaCheck() {
  const chip = $('#chipOllaya'); chip.hidden = !S.ollayaOn;
  if (!S.ollayaOn) { ollayaState = 'off'; return; }
  const U = decName().toUpperCase(); $('#dotOllaya').className = 'dot busy'; $('#txtOllaya').textContent = U;
  try { await ollayaScan(); ollayaState = 'ok'; $('#dotOllaya').className = 'dot ok'; $('#txtOllaya').textContent = U + ' ' + (S.ollayaModel || 'no model'); chip.title = `${decName()} decisions at ${ollayaBase()} · ${ollayaModels.length} model(s)`; }
  catch (e) { ollayaState = 'bad'; $('#dotOllaya').className = 'dot bad'; $('#txtOllaya').textContent = U + ' OFFLINE'; chip.title = e.message; }
}

function tasksText() {
  if (!tasks.items.length) return 'Task list is empty.';
  const mark = { pending: '[ ]', in_progress: '[~]', done: '[x]' };
  return tasks.items.map(t => `${mark[t.status]} #${t.id} ${t.title}`).join('\n');
}
function renderTasks() {
  const L = $('#taskList'); const done = tasks.items.filter(t => t.status === 'done').length; const open = tasks.items.length - done;
  $('#taskBadge').hidden = !open; $('#taskBadge').textContent = open;
  $('#taskBar').style.width = tasks.items.length ? (done / tasks.items.length * 100) + '%' : '0';
  if (!tasks.items.length) { L.innerHTML = `<div class="text-sm text-dim leading-relaxed border border-dashed border-line p-4">No tasks yet. The agent adds tasks here when it plans multi-step work, then checks them off as it goes.</div>`; return; }
  L.innerHTML = tasks.items.map(t => `<div class="task" data-s="${t.status}"><span class="box"></span><span class="tt text-sm min-w-0" style="overflow-wrap:anywhere">${esc(t.title)}</span><span class="mono text-[10.5px] ${t.status === 'in_progress' ? 'text-yl' : t.status === 'done' ? 'text-ok' : 'text-dim'}">#${t.id} ${t.status.replace('_', ' ').toUpperCase()}</span></div>`).join('');
}
function persistTasks() { if (cur) { cur.tasks = tasks.items; cur.taskSeq = tasks.seq; saveSession(); } }

async function webSearch(query, max = 5) {
  max = Math.min(Math.max(1, max | 0 || 5), 10);
  const order = S.search === 'auto' ? [S.ollamaKey && 'ollama', S.searx && 'searxng', 'ddg', 'wikipedia'].filter(Boolean) : [S.search];
  const errors = [];
  for (const p of order) {
    try {
      let res = [];
      if (p === 'ollama') {
        if (!S.ollamaKey) throw new Error('no Ollama API key set');
        const r = await fetch('https://ollama.com/api/web_search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.ollamaKey }, body: JSON.stringify({ query, max_results: max }) });
        if (!r.ok) throw new Error('HTTP ' + r.status); res = ((await r.json()).results || []).map(x => ({ title: x.title, url: x.url, snippet: (x.content || '').slice(0, 600) }));
      } else if (p === 'searxng') {
        if (!S.searx) throw new Error('no SearXNG URL set');
        const r = await fetch(S.searx.replace(/\/+$/, '') + '/search?format=json&q=' + encodeURIComponent(query)); if (!r.ok) throw new Error('HTTP ' + r.status);
        res = ((await r.json()).results || []).slice(0, max).map(x => ({ title: x.title, url: x.url, snippet: x.content || '' }));
      } else if (p === 'ddg') {
        const r = await fetch('https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=' + encodeURIComponent(query)); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
        if (j.AbstractText) res.push({ title: j.Heading || query, url: j.AbstractURL, snippet: j.AbstractText });
        const flat = (j.RelatedTopics || []).flatMap(t => t.Topics || [t]); for (const t of flat) if (t.FirstURL) res.push({ title: (t.Text || '').split(' - ')[0], url: t.FirstURL, snippet: t.Text || '' });
        res = res.slice(0, max);
      } else if (p === 'wikipedia') {
        const r = await fetch('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=' + max + '&srsearch=' + encodeURIComponent(query)); if (!r.ok) throw new Error('HTTP ' + r.status);
        res = ((await r.json()).query?.search || []).map(x => ({ title: x.title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), snippet: x.snippet.replace(/<[^>]+>/g, '') }));
      }
      if (!res.length) throw new Error('no results');
      return `Results from ${p}:\n\n` + res.map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}\n   ${x.snippet.replace(/\s+/g, ' ').trim()}`).join('\n\n');
    } catch (e) { const blocked = /^(Failed to fetch|NetworkError|Load failed)/i.test(e.message || ''); if (blocked) errors.blocked = (errors.blocked || 0) + 1; errors.push(`${p}: ${blocked ? 'blocked (network/CORS)' : e.message}`); }
  }
  const how = errors.blocked === errors.length ? ' Nothing could be reached: check the connection first. If it is up, these servers refuse pages opened on their own (CORS); pair with PDA SEASIDE (Config → Connect), or open the Atelier inside it, and the searches go through the desktop.'
    : errors.blocked ? ' Some were refused (CORS); pairing with PDA SEASIDE (Config → Connect) sends those through the desktop.' : '';
  throw new Error('web search failed — ' + errors.join('; ') + '.' + how + ' Providers: Config → Web search.');
}
async function webFetch(url) {
  if (!/^https?:\/\//.test(url)) throw new Error('url must start with http:// or https://');
  if (S.ollamaKey) {
    try { const r = await fetch('https://ollama.com/api/web_fetch', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.ollamaKey }, body: JSON.stringify({ url }) }); if (r.ok) { const j = await r.json(); return truncateHead(`# ${j.title || url}\n\n${j.content || ''}`); } } catch {}
  }
  const r = await fetch('https://r.jina.ai/' + url, { headers: { 'X-Return-Format': 'markdown' } });
  if (!r.ok) throw new Error(`fetch failed: HTTP ${r.status}`);
  return truncateHead(await r.text());
}

// every tool call is one step in the vault's undo journal (modules/vault_undo.js)
async function runTool(name, args, ui) { return undoRun(name, args, () => runToolHere(name, args, ui)); }
async function runToolHere(name, args, ui) {
  const P = p => vfs.norm(p || '', '/');
  const friend = ['read', 'write', 'edit'].includes(name) ? friendHere() : null; if (friend) return friendFile(friend, name, args);   // a direct message with someone approved: their folder only
  switch (name) {
    case 'read': {
      const p = readPath(args.path); if (isImagePath(p) || /\.(xdc|zip|db|sqlite|pdf|mp3|mp4|wav)$/i.test(p)) { const n = vfs.nodes.get(p); if (n && !n.dir && !isText(n.data.subarray(0, 4096))) return `[binary file ${p}, ${fmtKB(n.data.length)}]${isImagePath(p) ? ` Show it with ![[${vfs.base(p)}]] in a note or your reply.` : ''}`; }
      const text = vfs.read(p); const L = text.split('\n');
      // a whole file only when asked for (full=true): otherwise its first and last 50 lines, its size, and how to get more
      if (!readFull(args) && args.offset == null && args.limit == null && (L.length > 100 || text.length > RESULT_CAP)) {
        return `${L.slice(0, 50).join('\n')}\n\n[… ${L.length - 100 > 0 ? L.length - 100 + ' lines' : 'more'} not shown …]\n\n${L.slice(-50).join('\n')}\n\n[${p}: ${L.length} lines, ${fmtSize(text.length)}. Read again with full=true for all of it, or offset/limit for a part.]`;
      }
      const off = Math.max(1, args.offset | 0 || 1); const lim = args.limit | 0 || MAX_LINES;
      let slice = L.slice(off - 1, off - 1 + lim).join('\n'); let s = truncateHead(slice);
      const shown = Math.min(L.length, off - 1 + lim); if (shown < L.length) s += `\n\n[${L.length - shown} more lines. Use offset=${shown + 1} to continue.]`;
      return s;
    }
    case 'write': { const p = writePath(args.path); const content = String(args.content ?? ''); vfs.write(p, content, { mkdirs: true }); ui?.setPreview?.(content, p); return `Successfully wrote ${enc.encode(content).length} bytes to ${p}`; }
    case 'edit': {
      const p = readPath(args.path); const text = vfs.read(p); const oldT = String(args.oldText ?? ''), newT = String(args.newText ?? '');
      if (!oldT) throw new Error('oldText must not be empty');
      const count = text.split(oldT).length - 1;
      if (count === 0) throw new Error(`Could not find the exact text in ${p}. oldText must match exactly, including whitespace and newlines. Read the file and try again.`);
      if (count > 1) throw new Error(`Found ${count} occurrences of the text in ${p}. Include more surrounding context so oldText is unique.`);
      const idx = text.indexOf(oldT); vfs.write(p, text.slice(0, idx) + newT + text.slice(idx + oldT.length));
      const line = text.slice(0, idx).split('\n').length; ui?.setDiff?.(oldT, newT, line);
      return `Successfully replaced text in ${p} (at line ${line}).`;
    }
    case 'bash': {
      const sh = new Shell({}); sh.timeoutMs = Math.min(Math.max(1, +args.timeout || 60), 600) * 1000;
      const cmd = String(args.command ?? '');
      term.write(`\r\x1b[K\x1b[38;2;255;61;79m▍agent\x1b[0m \x1b[38;2;255;184;198m/\x1b[0m$ ${cmd.replace(/\n/g, '\r\n  ')}\r\n`);
      sh.onOutput = (s, err) => termPrint(s, err);
      agentShell = sh;
      const t0 = Date.now(); const r = await Promise.race([sh.run(cmd), sleep(sh.timeoutMs + 2000).then(() => { sh.aborted = true; return { chunks: [{ s: `timed out after ${sh.timeoutMs / 1000}s\n`, err: true }], code: 124 }; })]);
      agentShell = null;
      if (!termState.busy) redraw();
      let out = r.chunks.map(c => c.s).join(''); out = truncateTail(out.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''));
      if (!out.trim()) out = '(no output)';
      if (r.code !== 0) out += `\n\nCommand exited with code ${r.code}`;
      ui?.meta?.(`${((Date.now() - t0) / 1000).toFixed(1)}s · exit ${r.code}`);
      if (r.code !== 0) ui?.softErr?.();
      return out;
    }
    case 'tasks': {
      const a = args.action;
      if (a === 'add') { const titles = Array.isArray(args.titles) ? args.titles : (args.title ? [args.title] : []); if (!titles.length) throw new Error('add needs titles'); for (const t of titles) tasks.items.push({ id: ++tasks.seq, title: String(t), status: 'pending' }); }
      else if (a === 'update') { const t = tasks.items.find(x => x.id === +args.id); if (!t) throw new Error(`no task #${args.id}`); if (args.status) t.status = args.status; if (args.title) t.title = args.title; }
      else if (a === 'remove') { const i = tasks.items.findIndex(x => x.id === +args.id); if (i < 0) throw new Error(`no task #${args.id}`); tasks.items.splice(i, 1); }
      else if (a === 'clear') { tasks.items = []; }
      else if (a !== 'list') throw new Error(`unknown action ${a}`);
      renderTasks(); persistTasks(); if (a === 'add') flashTab('tasks');
      return tasksText();
    }
    case 'web_search': return await webSearch(String(args.query || ''), args.max_results);
    case 'web_fetch': return await webFetch(String(args.url || ''));
    case 'http_request': return await httpRequest(args);
    case 'apps': return await appsTool(args);
    case 'vector': return await vectorTool(args);
    case 'discord': return await discordTool(args);
    case 'backlog': return backlogTool(args);
    case 'usb': return await usbTool(args);
    case 'senses': case 'look': case 'litert': case 'onnx': case 'browser': case 'phone': case 'screen': case 'sentry': case 'ssh': case 'think': return await worldTool(name, args);
    case 'find_skill': return await findSkillTool(args);
    case 'delegate': return await delegateTool(args);
    case 'chat_history': return await chatHistoryTool(args);
    case 'curiosity': return curiosityTool(args);
    case 'backup': return await backupTool(args);
    case 'vault_undo': return await vaultUndoTool(args);
    case 'sidecar': return await sidecarTool(args);
    case 'hearth': return await hearthTool(args);
    case 'seaside': return await seasideTool(args);
    case 'playbook': return await playbookTool(args);
    case 'more_tools': return moreToolsTool(args);
    case 'discord_history': return await discordHistoryTool(args);
    case 'letters': return await lettersTool(args);
    case 'work': return await workTool(args);
    case 'notify_partner': case 'notify_owner': return await notifyPartnerTool(args);   // notify_owner: the old name, for flows and chats saved before 2.10.13
    case 'memory': return memoryTool(args);
    case 'embeddings': return await embeddingsTool(args);
    case 'skill': return skillTool(args);
    case 'notes_search': {
      const q = String(args.query || '').trim(); const idx = vaultIndex();
      if (!q) {
        const folders = {}; for (const p of idx.notes) { const d = vfs.parent(p); folders[d] = (folders[d] || 0) + 1; }
        const top = [...idx.back].sort((a, b) => b[1].size - a[1].size).slice(0, 8).filter(x => x[1].size).map(([p, s]) => `${noteName(p)} (${s.size})`);
        let links = 0; for (const s of idx.out.values()) links += s.size;
        return `${idx.notes.length} notes, ${links} links, ${idx.words} words.\nFolders: ${Object.entries(folders).map(([d, n]) => `${d} (${n})`).join(', ')}\nTags: ${[...idx.tags].map(([t, s]) => `#${t} (${s.size})`).join(', ') || 'none'}\nMost linked: ${top.join(', ') || 'none'}\nNotes:\n${idx.notes.slice(0, 200).join('\n')}${idx.notes.length > 200 ? `\n… ${idx.notes.length - 200} more` : ''}`;
      }
      const res = searchNotes(q, Math.min(+args.limit || 10, 30));
      return res.length ? res.map(r => `${r.path}  →  [[${linkName(r.path)}]]\n  ${r.snippet}`).join('\n') : `No notes match "${q}".`;
    }
    case 'note_links': {
      const a = String(args.note || args.path || ''); const p = vfs.isFile(P(a)) ? P(a) : resolveNote(a, null);
      if (!p) throw new Error(`No note named "${a}". Use notes_search to find it.`);
      const idx = vaultIndex(); const back = [...(idx.back.get(p) || [])], out = [...(idx.out.get(p) || [])], miss = [...(idx.missing.get(p) || [])];
      return `${p}  ([[${linkName(p)}]])\nBacklinks (${back.length}):\n${back.map(q => `- ${q}: ${linkContext(q, p).slice(0, 160)}`).join('\n') || '- none'}\nOutgoing (${out.length}):\n${out.map(q => '- ' + q).join('\n') || '- none'}\nUnresolved (${miss.length}):\n${miss.map(m => `- [[${m}]]`).join('\n') || '- none'}\nTags: ${noteTags(p).map(t => '#' + t).join(' ') || 'none'}`;
    }
    case 'open_note': {
      const a = String(args.note || args.path || ''); const p = vfs.isFile(P(a)) ? P(a) : resolveNote(a, null);
      if (!p) throw new Error(`No note named "${a}". Write it first, then open it.`);
      openFile(p, { mode: ['read', 'edit', 'split'].includes(args.mode) ? args.mode : 'read' });
      return `Opened ${p} on {{PARTNER_NAME}}'s screen.`;
    }
    case 'decide': return await ollayaDecide(args);
    case 'schedule': return scheduleTool(args);
    case 'ritual': case 'flow': return await flowTool(args);
    default: if (mcpHandles(name)) return await mcpRunTool(name, args, ui); throw new Error(`Unknown tool: ${name}`);
  }
}
let agentShell = null;

