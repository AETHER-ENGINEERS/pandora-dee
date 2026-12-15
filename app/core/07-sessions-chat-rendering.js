/* =====================================================================
   SESSIONS
   ===================================================================== */
let sessions = []; // meta: {id,title,updated}
let cur = null;    // {id,title,messages,tasks,taskSeq}
async function loadSessions() { sessions = (await idb.get('sessions')) || []; }
const saveSession = (() => {
  // a save is for the chat it was asked for: when another chat is current by the time it runs (the heartbeat
  // goes back to yours, you open another), the waiting one is written first instead of the wrong one
  let t, pend = null;
  const write = async s => {
    if (!s.messages.length && !sessions.find(x => x.id === s.id)) { renderSessions(); return; }
    s.updated = Date.now(); await idb.set('session:' + s.id, s);
    const m = sessions.find(x => x.id === s.id); if (m) { m.title = s.title; m.updated = s.updated; } else sessions.unshift({ id: s.id, title: s.title, updated: s.updated });
    sessions.sort((a, b) => b.updated - a.updated); await idb.set('sessions', sessions); renderSessions();
  };
  const f = () => { if (window.__restoring || !cur) return; if (pend && pend !== cur) write(pend); pend = cur; clearTimeout(t); t = setTimeout(() => { const s = pend; pend = null; if (s) write(s); }, 250); };
  f.flush = () => {
    if (window.__restoring) return; clearTimeout(t); const s = pend; pend = null; if (s && s !== cur) write(s);
    if (!cur || !cur.messages.length) return; cur.updated = Date.now(); idb.set('session:' + cur.id, cur);
    const m = sessions.find(x => x.id === cur.id); if (m) { m.title = cur.title; m.updated = cur.updated; } else sessions.unshift({ id: cur.id, title: cur.title, updated: cur.updated }); idb.set('sessions', sessions);
  };
  // a deleted chat is not written back by a save that was waiting for it
  f.drop = id => { if (!pend || id == null || pend.id === id) { pend = null; clearTimeout(t); } };
  return f;
})();
addEventListener('pagehide', () => saveSession.flush()); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveSession.flush(); });
function newSession() { saveSession.flush?.(); if (cur?.messages?.length) journalSession(cur); cur = { id: uid(), title: 'New session', messages: [], tasks: [], taskSeq: 0, updated: Date.now() }; tasks.items = []; tasks.seq = 0; renderTasks(); renderChat(); renderSessions(); ls.set('lastSession', cur.id); }
async function openSession(id) { if (PEEK?.id && PEEK.id !== id) endPeek(); if (cur?.id !== id) saveSession.flush?.(); if (cur?.messages?.length && cur.id !== id) journalSession(cur); let s = await idb.get('session:' + id); for (let i = 0; !s && i < 4 && sessions.some(x => x.id === id); i++) { await new Promise(r => setTimeout(r, 250)); s = await idb.get('session:' + id); }   // a read right after a reload can come back empty: retry before giving up
  if (!s) return newSession(); cur = s; tasks.items = s.tasks || []; tasks.seq = s.taskSeq || 0; renderTasks(); renderChat(); renderSessions(); ls.set('lastSession', id); setView('chat'); }
const BS = { q: '', hits: null, cache: new Map(), gen: 0, timer: 0 };
// everything searchable in one branch, as plain text
function bsText(s) {
  const out = [String(s.title || '')]; const cap = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n) : t; };
  for (const m of s.messages || []) {
    if (m.role === 'user') out.push(String(m.display || m.content || ''));
    else if (m.role === 'assistant') { if (m.content) out.push(String(m.content)); for (const t of m.tool_calls || []) out.push(`${t.function?.name || ''} ${cap(JSON.stringify(t.function?.arguments || {}), 4000)}`); }
    else if (m.role === 'tool') out.push(`${m.tool_name || ''} ${cap(m.content, 4000)}`);
    else if (m.role === 'compaction') out.push(String(m.summary || ''));
  }
  return out.join('\n');
}
async function bsEntry(meta) {
  const live = cur && cur.id === meta.id; const key = live ? `${cur.updated || 0}:${cur.messages.length}` : String(meta.updated || 0);
  const hit = BS.cache.get(meta.id); if (hit && hit.key === key) return hit;
  const s = live ? cur : await idb.get('session:' + meta.id); if (!s) return null;
  const text = bsText(s); const e = { key, text, lower: text.toLowerCase() }; BS.cache.set(meta.id, e); return e;
}
function bsSnippet(e, words, title) {
  const body = e.text.slice(String(title || '').length); const low = body.toLowerCase();
  let at = -1, w = ''; for (const x of words) { const i = low.indexOf(x); if (i >= 0 && (at < 0 || i < at)) { at = i; w = x; } }
  if (at < 0) return '';
  const from = Math.max(0, at - 40), raw = body.slice(from, at + w.length + 80).replace(/\s+/g, ' ').trim();
  const lead = from > 0 ? '…' : '';
  const re = new RegExp('(' + words.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return lead + esc(raw).replace(re, '<mark>$1</mark>');
}
// Run a search: every word must appear somewhere in the branch (title, messages, tool calls and results).
async function branchSearch(q) {
  const gen = ++BS.gen; BS.q = String(q || '').trim(); const note = $('#sessSearchNote');
  if (!BS.q) { BS.hits = null; note.hidden = true; renderSessions(); return null; }
  const words = [...new Set(BS.q.toLowerCase().split(/\s+/).filter(Boolean))];
  const metas = [...sessions]; if (cur && !metas.find(s => s.id === cur.id)) metas.unshift({ id: cur.id, title: cur.title, updated: cur.updated });
  const hits = new Map();
  for (const m of metas) {
    const e = await bsEntry(m); if (gen !== BS.gen) return null;
    if (e && words.every(w => e.lower.includes(w))) hits.set(m.id, bsSnippet(e, words, m.title));
  }
  BS.hits = hits; note.hidden = false;
  note.textContent = hits.size ? `${hits.size} of ${metas.length} branch${metas.length === 1 ? '' : 'es'} match` : `No branch mentions “${BS.q}”.`;
  renderSessions(); return [...hits.keys()];
}
function bsDecorate() {
  if (!BS.hits) return;
  for (const b of $$('#sessList .sess')) { const snip = BS.hits.get(b.dataset.id); if (snip) b.insertAdjacentHTML('beforeend', `<span class="sess-snip">${snip}</span>`); }
}
function renderSessions() {
  let list = [...sessions]; if (cur && !list.find(s => s.id === cur.id)) list.unshift({ id: cur.id, title: cur.title, _unsaved: true });
  if (BS.hits) list = list.filter(s => BS.hits.has(s.id));
  $('#sessList').innerHTML = list.map(s => `<div class="sess-row"><button class="sess ${cur && s.id === cur.id ? 'on' : ''}" data-id="${s.id}" title="${esc(s.title)}">${esc(s.title)}</button>${s._unsaved ? '' : `<button class="sess-x" data-del="${s.id}" title="Delete this branch" aria-label="Delete chat ${esc(s.title)}">✕</button>`}</div>`).join('') || '<div class="px-3 text-xs text-dim">No sessions yet</div>';
  bsDecorate();
  if (PEEK?.id) $$('#sessList .sess').forEach(x => { const on = x.dataset.id === PEEK.id; x.classList.toggle('on', on); x.classList.toggle('busy', !!cur && x.dataset.id === cur.id); });
  renderChatBar();
}
$('#sessSearch').addEventListener('input', e => { clearTimeout(BS.timer); const v = e.target.value; BS.timer = setTimeout(() => branchSearch(v), 180); });
$('#sessSearch').addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ''; clearTimeout(BS.timer); branchSearch(''); } });
$('#sessSearch').addEventListener('search', e => { if (!e.target.value) { clearTimeout(BS.timer); branchSearch(''); } });   // the ✕ in the box
$('#sessList').addEventListener('click', e => {
  const x = e.target.closest('.sess-x');
  if (x) {
    if (!x.classList.contains('armed')) { $$('.sess-x.armed').forEach(b => { b.classList.remove('armed'); b.textContent = '✕'; }); x.classList.add('armed'); x.textContent = 'DELETE?'; setTimeout(() => { if (x.isConnected) { x.classList.remove('armed'); x.textContent = '✕'; } }, 3500); return; }
    deleteSession(x.dataset.del); return;
  }
  const b = e.target.closest('.sess'); if (!b) return; if (running) peekSession(b.dataset.id); else { endPeek(); openSession(b.dataset.id); }
});
async function deleteSession(id) {
  if (running && cur?.id === id) { toast('Stop the current turn before deleting this branch.', 'err'); return; }
  const title = (sessions.find(s => s.id === id) || cur || {}).title || 'chat';
  if (PEEK?.id === id) endPeek(); saveSession.drop(id); await idb.del('session:' + id); sessions = sessions.filter(s => s.id !== id); await idb.set('sessions', sessions);
  if (cur?.id === id) { cur = null; if (sessions[0]) await openSession(sessions[0].id); else newSession(); } else renderSessions();
  toast(`Deleted "${esc(title)}"`, 'ok');
}
async function deleteAllSessions() {
  if (running) { toast('Stop the agent first.', 'err'); return; }
  saveSession.drop(); for (const s of sessions) await idb.del('session:' + s.id);
  const n = sessions.length; sessions = []; await idb.set('sessions', []); cur = null; newSession();
  toast(`Deleted ${n} chat${n === 1 ? '' : 's'}`, 'ok');
}
function renameSession(title) {
  if (!cur) return; title = String(title || '').trim().slice(0, 80);
  if (!title) return; cur.title = title; cur._named = true;
  const m = sessions.find(s => s.id === cur.id); if (m) m.title = title;
  saveSession(); renderSessions();
}
function chatMarkdown() {
  if (!cur) return '';
  const out = [`# ${cur.title}`, ''];
  for (const m of cur.messages) {
    if (m.role === 'user') out.push('## You', '', m.content, '');
    else if (m.role === 'assistant') {
      if (m.content) out.push('## Pandora', '', m.content, '');
      for (const tc of m.tool_calls || []) out.push('```tool', `${tc.function.name} ${JSON.stringify(tc.function.arguments)}`, '```', '');
      if (m._error) out.push(`> Error: ${m._error}`, '');
    } else if (m.role === 'compaction') out.push(`> **Context compacted** (${m.compacted} messages summarised)`, '', m.summary, '');
    else if (m.role === 'tool') out.push(`<details><summary>${m.tool_name} result</summary>`, '', '```', String(m.content).slice(0, 4000), '```', '', '</details>', '');
  }
  return out.join('\n');
}
let delChatArmed = false;
function renderChatBar() {
  $('#chatTitle').textContent = cur?.title || 'New session';
  const n = cur ? cur.messages.filter(m => m.role === 'user').length : 0;
  $('#chatMeta').textContent = n ? `${n} prompt${n > 1 ? 's' : ''}` : 'empty';
  delChatArmed = false; const d = $('#btnDelChat'); d.classList.remove('armed'); d.textContent = 'Delete';
}

/* =====================================================================
   CHAT RENDERING
   ===================================================================== */
const chatEl = $('#chat');
window.marked?.setOptions?.({ gfm: true, breaks: false });
function md(text, final = true) {
  // degrade to escaped text if the markdown/sanitiser CDNs did not load (flaky mobile data, blockers)
  const html = window.marked && window.DOMPurify ? DOMPurify.sanitize(marked.parse(text || '')) : `<p style="white-space:pre-wrap">${esc(text || '')}</p>`;
  const div = document.createElement('div'); div.className = 'md'; div.innerHTML = html;
  for (const a of div.querySelectorAll('a')) {
    if (a.classList.contains('wiki-link') || a.classList.contains('tag-chip')) continue;
    const h = a.getAttribute('href') || '';
    if (h.startsWith('#')) { a.classList.add('wiki-link'); a.dataset.wiki = ''; a.dataset.heading = decodeURIComponent(h.slice(1)).replace(/-/g, ' '); continue; }
    if (!/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(h) && /\.(md|markdown)(#.*)?$/i.test(h)) { let t = h.split('#')[0]; try { t = decodeURIComponent(t); } catch {} a.classList.add('wiki-link'); a.dataset.wiki = t; if (h.includes('#')) a.dataset.heading = h.split('#')[1]; if (!resolveNote(t, Vault.renderFrom)) a.classList.add('missing'); continue; }
    a.target = '_blank'; a.rel = 'noopener noreferrer';
  }
  for (const code of div.querySelectorAll('pre > code.language-math, pre > code.language-latex, pre > code.language-tex, pre > code.language-katex')) { const d = document.createElement('div'); d.className = 'math-tex'; d.dataset.display = '1'; d.dataset.tex = code.textContent.trim(); code.parentElement.replaceWith(d); }
  for (const el of div.querySelectorAll('.math-tex')) renderTex(el);
  try { hydrateMedia(div); } catch (e) { console.warn(e); }
  for (const pre of div.querySelectorAll('pre')) {
    const code = pre.querySelector('code'); if (final && code && window.hljs) hljsBlock(code);
    const b = document.createElement('button'); b.className = 'copy-btn'; b.textContent = 'COPY'; b.type = 'button';
    b.onclick = () => copyText(code ? code.innerText : pre.innerText, b); pre.appendChild(b);
  }
  return div;
}
async function copyText(s, btn) { try { await navigator.clipboard.writeText(s); if (btn) { const o = btn.textContent; btn.textContent = 'COPIED'; setTimeout(() => btn.textContent = o, 1200); } } catch { toast('Copy was blocked here. Select the text and copy it manually.', 'err'); } }
const atBottom = () => chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight < 80;
const scrollDown = (force) => { if (force || stick) chatEl.scrollTop = chatEl.scrollHeight; };
let stick = true; chatEl.addEventListener('scroll', () => { stick = atBottom(); });

// bridge messages saved before 2.10.13 carry the old rank words in their header; shown and summarised without them
const tidyOldHeader = t => String(t ?? '').replace(/ · (?:someone else|an admin)\]/, ']').replace(/ · \{\{(?:PARTNER|PERSON)_NAME\}\}, the person you work with\]/, ' · your {{PARTNER_LABEL}}]');
function userBlock(text, idx) {
  const el = document.createElement('div'); el.className = 'msg-user flex flex-col gap-1'; el.dataset.i = idx ?? '';
  const um = idx != null && idx !== '' ? cur?.messages?.[idx] : null;
  const who = um?.speaker && !/^\{\{(?:PARTNER|PERSON)_NAME\}\}/.test(um.speaker) ? esc(String(um.speaker).replace(/ \((?:the app|on (?:Vector|Discord)[^)]*)\)$/, '')) : 'You';   // a bridge or app turn names who it's from
  el.innerHTML = `<div class="who">${who} <span class="when" data-when></span></div><div class="bubble cut cut-sm"></div>${um?.attachments ? attachmentChips(um.attachments) : ''}<div class="msg-actions"><button type="button" data-uact="edit">Edit</button><button type="button" data-uact="copy">Copy</button></div>`; el.querySelector('.bubble').textContent = relFill(tidyOldHeader(text)); setWhen(el, um?.ts); return el;   // names filled; older bridge headers tidied
}
function aiBlock() {
  const el = document.createElement('div'); el.className = 'msg-ai flex flex-col gap-2';
  el.innerHTML = `<div class="who flex items-center gap-2"><span>◆ Pandora</span><span class="mono text-[10px] text-dim tracking-normal normal-case" data-model></span><span class="when" data-when></span></div><div class="flex flex-col gap-2" data-body></div>`;
  return el;
}
const SUMMARY = {
  read: a => a.path + (a.offset ? `:${a.offset}` : ''), write: a => a.path, edit: a => a.path, bash: a => '$ ' + (a.command || '').split('\n')[0],
  tasks: a => a.action + (a.titles ? ` (${a.titles.length})` : a.id ? ` #${a.id}${a.status ? ' → ' + a.status : ''}` : ''), web_search: a => `"${a.query}"`, web_fetch: a => a.url, http_request: a => `${(a.method || 'GET').toUpperCase()} ${a.url || ''}`, ritual: a => `${a.action || 'list'}${a.name ? ' ' + a.name : ''}`, flow: a => `${a.action || 'list'}${a.name ? ' ' + a.name : ''}`, vector: a => `${a.action || ''}${a.to ? ' → ' + a.to : ''}${a.text ? ' “' + String(a.text).slice(0, 40) + '”' : ''}${a.emoji || ''}`, notify_partner: a => (a.urgent ? '⚡ ' : '') + String(a.message || '').slice(0, 60), letters: a => `${a.action || 'list'}${a.to ? ' → ' + a.to : ''}`,   // never the letter's words on the outside discord: a => `${a.action || ''}${a.to ? ' → ' + a.to : ''}${a.text ? ' “' + String(a.text).slice(0, 40) + '”' : ''}${a.emoji || ''}`, apps: a => `${a.action || 'list'}${a.app ? ' ' + a.app : ''}${a.path ? ' ' + a.path : ''}`,
  decide: a => `${a.type || 'choice'}: ${a.question || ''}`, codemode: a => (String(a.code || '').split('\n').find(l => l.trim() && !/^\s*\/\/\s*@options/.test(l)) || '').trim().slice(0, 90), tool_search: a => `"${a.query || ''}"`, read_mcp_resource: a => `${a.server} ${a.uri}`, skill: a => a.name || '', embeddings: a => `${a.action || 'status'}${a.query || a.text ? ' “' + String(a.query || a.text).slice(0, 50) + '”' : ''}${a.collection ? ' in ' + a.collection : ''}`, memory: a => `${a.action || ''}${a.text ? ' “' + String(a.text).slice(0, 60) + '”' : ''}`, notes_search: a => a.query ? `"${a.query}"` : 'overview', note_links: a => a.note || a.path || '', open_note: a => a.note || a.path || '',
  schedule: a => `${a.action}${(a.when || a.cron) ? ' ' + (a.when || a.cron) : ''}${a.name ? ' "' + a.name + '"' : a.id ? ' #' + a.id : ''}`
};
function toolCard(name, args) {
  const d = document.createElement('details'); d.className = 'tool run';
  const sum = (SUMMARY[name] || (a => JSON.stringify(a)))(args || {});
  d.innerHTML = `<summary><span class="tname">${esc(name)}</span><span class="targ">${esc(sum)}</span><span class="tstat text-yl">RUNNING</span></summary><div data-extra></div><pre data-out></pre>`;
  const out = d.querySelector('[data-out]'), stat = d.querySelector('.tstat'), extra = d.querySelector('[data-extra]');
  out.hidden = true;
  if (name === 'bash' && args?.command?.includes('\n')) { extra.innerHTML = `<pre class="text-cy">${esc(args.command)}</pre>`; }
  let metaTxt = '';
  return {
    el: d,
    meta: t => metaTxt = t,
    softErr: () => d.classList.add('err'),
    setPreview(content, p) { const lines = content.split('\n'); const lang = (p.split('.').pop() || '').toLowerCase(); const pre = document.createElement('pre'); const code = document.createElement('code'); code.textContent = lines.slice(0, 80).join('\n') + (lines.length > 80 ? `\n… ${lines.length - 80} more lines` : ''); if (window.hljs && hljs.getLanguage(lang === 'js' ? 'javascript' : lang)) { code.className = 'language-' + (lang === 'js' ? 'javascript' : lang); try { hljs.highlightElement(code); } catch {} } pre.appendChild(code); extra.appendChild(pre); },
    setDiff(o, n, line) { const pre = document.createElement('pre'); pre.innerHTML = `<span class="text-dim">@@ line ${line} @@</span>\n` + o.split('\n').map(l => `<span class="diff-del">- ${esc(l)}</span>`).join('') + n.split('\n').map(l => `<span class="diff-add">+ ${esc(l)}</span>`).join(''); extra.appendChild(pre); d.open = true; },
    done(result, isErr) {
      d.classList.remove('run'); if (isErr) d.classList.add('err');
      const err = d.classList.contains('err');
      stat.textContent = (err ? 'ERR' : 'OK') + (metaTxt ? ' · ' + metaTxt : ''); stat.style.color = err ? 'var(--rd)' : 'var(--ok)';
      const s = String(result); out.textContent = s.length > 20000 ? s.slice(0, 20000) + '\n…' : s; out.hidden = false;
      if (isErr) d.open = true;
    }
  };
}
// A branch is drawn from its latest part only (CHAT_WINDOW messages, from the start of a turn), with "Show earlier
// messages" above it: a channel's branch can hold thousands of messages, and drawing them all froze the page for
// seconds each time a branch was opened (a sister's wake opens hers, then yours again) and slowed every keystroke.
const CHAT_WINDOW = 60, CHAT_MORE = 200, chatShown = new Map();
function chatStart(msgs) {
  const want = chatShown.get(cur?.id) || CHAT_WINDOW;
  if (msgs.length <= want) return 0;
  let i = msgs.length - want;
  while (i > 0 && msgs[i].role !== 'user' && msgs[i].role !== 'compaction') i--;
  return i;
}
function renderChat() {
  chatEl.innerHTML = '';
  if (!cur || !cur.messages.length) return renderEmpty();
  const msgs = cur.messages; let ai = null, box = null;
  const from = chatStart(msgs);
  if (from > 0) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-ghost chat-earlier';
    b.textContent = `Show earlier messages (${from} more)`;
    b.onclick = () => { const h0 = chatEl.scrollHeight, y0 = chatEl.scrollTop; chatShown.set(cur.id, (chatShown.get(cur.id) || CHAT_WINDOW) + CHAT_MORE); renderChat(); chatEl.scrollTop = chatEl.scrollHeight - h0 + y0; };
    chatEl.appendChild(b);
  }
  // each tool call's result, found once (the old way searched the rest of the branch for every call)
  const results = new Map(); for (const x of msgs) if (x.role === 'tool' && x._for) results.set(x._for, x);
  for (let i = from; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role === 'compaction') { ai = null; box = null; chatEl.appendChild(compactEl(m)); continue; }
    if (m.role === 'user') {
      ai = null; box = null;
      if (m._letter) { const card = letterEl(m); chatEl.appendChild(card); box = card.querySelector('.letter-body'); }
      (box || chatEl).appendChild(userBlock(m.display || m.content, i)); continue;
    }
    if (m.role === 'assistant') {
      if (!ai) { ai = aiBlock(); (box || chatEl).appendChild(ai); if (m.model) ai.querySelector('[data-model]').textContent = m.model; setWhen(ai, m.ts); }
      const body = ai.querySelector('[data-body]');
      if (m.thinking) body.appendChild(thinkEl(m.thinking, false));
      if (m.content) body.appendChild(md(m.content));
      for (const tc of m.tool_calls || []) {
        const card = toolCard(tc.function.name, tc.function.arguments); body.appendChild(card.el);
        const res = results.get(tc._id) || null;
        if (tc.function.name === 'edit' && tc.function.arguments) card.setDiff(tc.function.arguments.oldText || '', tc.function.arguments.newText || '', '?'), card.el.open = false;
        card.done(res ? res.content : '(no result)', res?._err);
      }
      if (m._error) body.appendChild(errorEl(m._error));
      if (m.dur) { const w = ai.querySelector('[data-when]'); if (w.textContent && !w.textContent.includes(' · ')) w.textContent += ' · ' + fmtDur(m.dur); }
      if (replyTurnEnd(msgs, i)) ai.appendChild(replyBar(m));
    }
  }
  scrollDown(true);
}
function thinkEl(text, open) { const d = document.createElement('details'); d.open = !!open; d.innerHTML = `<summary class="mono text-[11px] text-rd tracking-widest">▸ NEURAL TRACE</summary><div class="think mt-1"></div>`; d.querySelector('.think').textContent = text; return d; }
function errorEl(msg) { const e = document.createElement('div'); e.className = 'tool err'; e.innerHTML = `<div class="p-3 pl-4 text-sm"><span class="tname" style="color:var(--rd)">Error</span><div class="mono text-xs mt-1" style="white-space:pre-wrap">${esc(msg)}</div></div>`; return e; }

function renderEmpty(connErr) {
  if (cur && cur.messages.length) return;
  const ok = !!models.length; const host = S.host || DEFAULTS.host;
  const corsCmd = `OLLAMA_ORIGINS="*" ollama serve`;
  chatEl.innerHTML = `
  <div class="my-auto mx-auto w-full flex flex-col gap-6" style="max-width:720px">
    <div class="flex flex-col gap-2">
      <div class="mono text-[11px] tracking-[.3em] text-rd">// STEP INTO THE ATELIER</div>
      <h1 class="disp text-yl font-bold leading-none" style="font-size:clamp(30px,5vw,48px);text-shadow:3px 0 rgba(255,61,79,.55),-3px 0 rgba(255,184,198,.45);text-wrap:balance">An Atelier that lives in this tab.</h1>
      <p class="text-[15px] text-[#c2d6ce] leading-relaxed" style="max-width:60ch">Markdown leaves with [[threads]], backlinks, sigils and a graph, stored on this device. Pandora (your local Ollama model) searches, writes and threads them together with her tools, and still has the full BusyBox shell.</p>
    </div>
    <div class="frame cut"><div class="inner p-4 flex flex-col gap-3">
      <div class="pane-h">Boot sequence</div>
      <div class="check-row"><span class="dot ${ok ? 'ok' : 'bad'} mt-1.5"></span><div class="min-w-0"><b>${activeProv === 'local' ? `Ollama at <span class="mono text-cy">${esc(host)}</span>` : esc(PROVIDERS[activeProv].label) + (activeProv !== (S.provider || 'local') ? ' <span class="text-dim">(fallback)</span>' : '')}</b> — ${ok ? `${models.length} model${models.length > 1 ? 's' : ''} found` : 'not reachable'}${!ok ? `<div class="text-dim text-[13px] mt-1">${activeProv === 'local' ? `Start Ollama so it accepts requests from this page, then press Retry:<div class="mono text-yl text-xs mt-1 break-all">${esc(corsCmd)}</div>${providerChain().length > 1 ? '' : '<div class="mt-1">Away from your computer? Pick Ollama Cloud or Groq in Config (as the provider, or as a fallback).</div>'}` : 'Check the API key in Config, then press Retry.'}${connErr ? `<div class="mono text-[11px] mt-1 text-rd">${esc(connErr.message || connErr)}</div>` : ''}</div>` : ''}</div></div>
      <div class="check-row"><span class="dot ${S.model ? 'ok' : 'bad'} mt-1.5"></span><div><b>Model</b> — ${S.model ? `<span class="mono text-cy">${esc(S.model)}</span>` : 'none selected (pull one with tool support, e.g. <span class="mono text-yl">ollama pull qwen3</span>)'}</div></div>
      <div class="check-row"><span class="dot ok mt-1.5"></span><div><b>Atelier</b> — ${(() => { const i = vaultIndex(); let l = 0; for (const x of i.out.values()) l += x.size; return `${i.notes.length} leaves, ${l} threads`; })()} · <a href="#" class="text-cy underline" data-act="notes">open Leaves</a></div></div>
      <div class="check-row"><span class="dot ${bb.module ? 'ok' : 'busy'} mt-1.5"></span><div><b>Shell</b> — ${bb.module ? `BusyBox 1.37 WASM, ${bb.applets.size} applets plus JS extras` : 'starting BusyBox WASM… (JS applets meanwhile)'}</div></div>
      <div class="flex gap-2 flex-wrap mt-1"><button class="btn" data-act="retry">Retry link</button><button class="btn btn-cy" data-act="config">Open config</button></div>
    </div></div>
    <div class="flex flex-col gap-2">
      <div class="lbl">Example jobs</div>
      <div class="grid gap-2" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        ${[['Sort my Inbox', 'Read Inbox.md and turn each item into its own short leaf with [[threads]] back to the Inbox. Then tidy the Inbox.'],
           ['Daily review', "Open today's chronicle (create it if needed), list my open tasks from every leaf, and add a short plan for today."],
           ['Map of content', 'Build a leaf called "Map of Content" that threads every leaf in the Atelier together, grouped by sigil, and open it.'],
           ['Research leaf', 'Search the web for spaced repetition techniques and write a leaf with sources, marked with the #learning sigil and threaded from Project Neon.']]
          .map(([t, p]) => `<button class="example cut cut-sm" data-prompt="${esc(p)}"><div class="disp text-yl font-bold text-[13px]">${t}</div><div class="text-[12.5px] text-dim mt-1 leading-snug">${esc(p)}</div></button>`).join('')}
      </div>
    </div>
  </div>`;
}
chatEl.addEventListener('click', e => {
  const ex = e.target.closest('.example'); if (ex) { $('#input').value = ex.dataset.prompt; autosize(); $('#input').focus(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  e.preventDefault(); if (a.dataset.act === 'retry') connect(); else if (a.dataset.act === 'notes') setTab('files'); else openSettings();
});

