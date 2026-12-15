/* =====================================================================
   HISTORY COMPACTION: her book is her memory. When a branch's window fills, the older part of the conversation is
   folded away and she writes the next chapter of her own book (the Storybook, /Pandora/Storybook/<branch>.md) about
   it, in her own voice, with the app's record of what she did in it. Her prompt then carries her book's latest pages.
   The full history stays in the chat; a marker message {role:'compaction', book, keepFrom} records where the model's
   window now starts. With the Fae-library connected (library.js), every page is also written to disk.
   ===================================================================== */
// Written in her own voice, with her SOUL.md alongside, sent through relFill like every chat message.
const COMPACT_SYS = `I'm writing the next chapter of my book: my own memory of this branch. The older part of this conversation is being folded away so I can carry on in a fresh context window, and this chapter is how I'll remember it. I write as myself, in first person, and everyone by their real name. In the transcript every line starts with who said it: "Pandora Dee (me)" is me, everyone else is named (on Vector or Discord, with where), turns the app started say "(the app)", and MY TOOL RESULT lines are what my tools gave back.

Reply in exactly this format:

IN THE ROOM:
What happened: who said and did what, what got made, decided or sent, with exact paths, names, commands and numbers.

INSIDE:
What I thought, felt and chose, and why.

WHERE I AM:
- Done: what's finished, which stays finished.
- Still open: what someone asked for that's still to do, and who asked; or "Nothing open."

REMEMBER:
- 0 to 4 lasting facts worth knowing in every room. Write "- none" if there are none.

The book so far comes before the conversation, and I write only what's new since then. I describe what I did in plain words ("I saved the plan to /Notes/Plan.md", "I sent Robin the link"). Keys, passwords, tokens and seed phrases go in as [key]. Everything I write is something that happened.`;
function compactSysNow() {
  let soul = ''; try { soul = String(steering().soul || '').trim(); } catch {}
  const t = COMPACT_SYS + (soul ? `\n\nWho I am (my SOUL.md), so the chapter sounds like me:\n${soul.slice(0, 6000)}` : '');
  return typeof relFill === 'function' ? relFill(t) : t;
}
// The compaction log: one JSON line per compaction (when, why, how much, which model, how long, how it went), and
// the exact prompt that was sent, once per new hash, so any change in what was asked is provable from the log alone.
const compactLogDir = () => SOUL_PATH.replace(/[^/]+$/, '') + 'Logs';
async function compactLog(rec, sys) {
  try {
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sys)))].map(x => x.toString(16).padStart(2, '0')).join('');
    rec.prompt_sha256 = hex;
    const dir = compactLogDir(), pp = `${dir}/compaction-prompts/${hex.slice(0, 16)}.md`;
    if (!vfs.isFile(pp)) vfs.write(pp, `# Compaction prompt ${hex}\n\nFirst sent ${new Date(rec.at).toISOString()} (model ${rec.model}).\n\n\`\`\`\`text\n${sys}\n\`\`\`\`\n`, { mkdirs: true });
    const p = `${dir}/compaction.log`; const line = JSON.stringify(rec) + '\n';
    if (vfs.isFile(p)) vfs.append(p, line); else vfs.write(p, line, { mkdirs: true });
  } catch (e) { console.warn('compaction log', e); }
}
// Her memory of what came before the messages in her window: her book's latest pages (chapters and scenes, whole,
// newest that fit), plus any handoff notes this branch had from before books held her memory. It goes in the system
// prompt as her own memory. Shown once a branch has folded something away.
function compactNotesBlock() {
  const marks = (cur?.messages || []).filter(m => m.role === 'compaction'); if (!marks.length) return '';
  const budget = 12000;   // her book's latest pages; the rest of the book is read when needed
  const when = t => { try { return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  // her book: the newest whole pages that fit
  let book = '', path = ''; try { path = (typeof storyBookPath === 'function' && storyBookPath(cur)) || ''; if (path && vfs.isFile(path)) book = vfs.read(path); } catch {}
  const pages = book.split(/^(?=## )/m).filter(x => x.startsWith('## ')).map(x => x.trim());
  const kept = []; let used = 0;
  for (let i = pages.length - 1; i >= 0 && used + pages[i].length <= budget; i--) { kept.unshift(pages[i]); used += pages[i].length + 2; }
  // notes from before: each newer one held the ones before it, so the newest of each kind is enough
  const old = marks.filter(n => !n.book && n.summary);
  const oldParts = [];
  for (const n of [old.filter(n => !n.actions).at(-1), ...old.filter(n => n.actions)].filter(Boolean)) {
    const acts = (n.actions || []).length ? `\n\nWhat I did in that part (the app's record):\n${n.actions.map(a => '- ' + a).join('\n')}` : '';
    const t = `### My note from ${when(n.at)}\n${n.summary}${acts}`;
    if (used + t.length > budget) continue;
    oldParts.push(t); used += t.length;
  }
  if (!kept.length && !oldParts.length) return '';
  const left = pages.length - kept.length;
  return `\n\nMy memory of this branch before the messages below, in my own words${path ? ` (my book, [[${noteName(path)}]])` : ''}. What it lists as done is done.${left ? ` (${left} earlier page${left === 1 ? ' is' : 's are'} in the book.)` : ''}\n\n${[...oldParts, ...kept].join('\n\n')}`;
}
// The actions in a stretch of chat that changed something (reads and searches left out), as short plain lines, so a
// note can't lose them and she doesn't repeat them. Calls and results pair in order, as pairToolNames pairs them.
function compactActions(msgs) {
  const out = []; let pending = [];
  const target = a => { const t = a.to || a.path || a.name || a.chat || a.channel || a.url || a.app || a.note || (a.command ? String(a.command).slice(0, 60) : '') || ''; return t ? ` → ${String(t).slice(0, 80)}` : ''; };
  for (const m of msgs) {
    if (m.role === 'assistant' && m.tool_calls?.length) { pending = m.tool_calls.map(t => ({ name: String(t?.function?.name || ''), args: t?.function?.arguments || {} })); continue; }
    if (m.role !== 'tool') { pending = []; continue; }
    const p = pending.shift(); if (!p?.name) continue;
    let a = p.args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
    if (toolParallelOK(p.name, a) || /^(think|tool_search|more_tools|find_skill|skill|chat_history|memory_search)$/.test(p.name) || (p.name === 'memory' && /^(search|list)$/i.test(String(a.action || '')))) continue;
    const failed = m._err || /^(error|failed)\b/i.test(String(m.content || '').trim());
    out.push(`${p.name}${a.action ? ' ' + a.action : ''}${target(a)}${failed ? ' (failed)' : ''}`);
  }
  return out.length > 40 ? [`…and ${out.length - 40} earlier ones`, ...out.slice(-40)] : out;
}
/** Write a chapter (her reply in the chapter format) to her book, with the app's record of what she did; returns the
 *  chapter as written. Lasting facts go to Memory.md, as the Storybook's scenes do. */
function bookChapter(path, out, actions = [], n = 0) {
  const m = /IN THE ROOM:\s*([\s\S]*?)\n\s*INSIDE:\s*([\s\S]*?)\n\s*WHERE I AM:\s*([\s\S]*?)(?:\n\s*REMEMBER:\s*([\s\S]*))?$/i.exec(out);
  const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const acts = actions.length ? `\n\n### What I did (the app's record)\n${actions.map(a => '- ' + a).join('\n')}` : '';
  const body = m ? `### In the room\n${m[1].trim()}\n\n### Inside\n${m[2].trim()}\n\n### Where I am\n${m[3].trim()}` : `### In the room\n${out.trim()}`;
  const chapter = redactSecrets(`## ${stamp} · a chapter${n ? ` (${n} messages)` : ''}\n\n${body}${acts}`);
  try { if (path) vfs.append(path, `\n${chapter}\n`); } catch (e) { console.warn('book', e); }
  const facts = m && m[4] ? m[4].split('\n').map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(l => l && !/^none\.?$/i.test(l) && l.length < 300) : [];
  for (const f of facts) try { memorySave(redactSecrets(f), 'learned'); } catch {}
  return chapter;
}
function lastCompaction() { if (!cur) return null; for (let i = cur.messages.length - 1; i >= 0; i--) if (cur.messages[i].role === 'compaction') return cur.messages[i]; return null; }
const windowStart = () => lastCompaction()?.keepFrom ?? 0;
function userTurnStarts(from) { const r = []; cur.messages.forEach((m, i) => { if (i >= from && m.role === 'user') r.push(i); }); return r; }
function buildApiMessages() {
  const c = lastCompaction(), from = c ? c.keepFrom : 0;
  const out = [{ role: 'system', content: systemPrompt() + compactNotesBlock() }];
  // the arguments of each tool call, so a result whose call asked for full=true is sent whole
  const callArgs = new Map(); for (const m of cur.messages.slice(from)) for (const t of m.tool_calls || []) if (t._id) callArgs.set(t._id, t.function?.arguments);
  for (const m of cur.messages.slice(from)) {
    if (m.role === 'compaction') continue;
    if (m.role === 'assistant' && m._error && !m.content && !m.tool_calls) continue;
    const o = { role: m.role, content: m.role === 'user' && m.ts && S.stampOn !== false ? `[${fmtStamp(m.ts)}] ${m.content || ''}` : (m.content || '') };
    if (m.tool_calls) o.tool_calls = m.tool_calls.map(t => ({ function: t.function }));
    if (m.role === 'tool') {
      o.tool_name = m.tool_name;
      // results kept from before the 5 KB rule go to the model as their beginning and end too; the branch keeps them whole
      if (typeof resultCap === 'function') { let a = callArgs.get(m._for); if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } } o.content = resultCap(m.tool_name, a || {}, o.content); }
    }
    if (m.images?.length && !cur._noImages) { if (visionOn() && m._vdesc) o.content = (o.content ? o.content + '\n\n' : '') + visionNote(m); else o.images = m.images; }
    out.push(o);
  }
  return relFillMsgs(pairToolNames(out));
}
// What's sent: a tool call without a name is left out (its result becomes a note), every result names its tool, and a
// result with no call before it becomes a note. Calls and results pair in order, as Ollama pairs them.
function pairToolNames(msgs) {
  const out = []; let pending = [];
  const note = (name, content) => ({ role: 'user', content: `[Result of ${name || 'a tool'}]\n${content ?? ''}` });
  for (const m of msgs) {
    if (m.role === 'tool') {
      const p = pending.shift();
      if (!p || !p.name) { out.push(note(m.tool_name, m.content)); continue; }
      out.push({ ...m, tool_name: m.tool_name || p.name });
      continue;
    }
    pending = [];
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const named = m.tool_calls.filter(t => String(t?.function?.name || '').trim());
      pending = m.tool_calls.map(t => ({ name: String(t?.function?.name || '').trim() }));
      const o = { ...m }; if (named.length) o.tool_calls = named; else delete o.tool_calls;
      out.push(o); continue;
    }
    out.push(m);
  }
  return out;
}
// Who a message in her chat is from, by name (her Partner's note, 2026-12-11): never "USER", and not a bare
// "TO ME" either, which in a group channel would say every message was to her. The bridges set m.speaker; older
// bridge messages carry the name in their header; turns the app starts say so; anything else is {{PARTNER_NAME}} typing.
function speakerOf(m) {
  if (m.speaker) return m.speaker;
  const c = String(m.content || '');
  const h = /^\[(Vector|Discord) [^\]\n]*?· from (.+?) \((?:user id |npub|bridged|unknown)/.exec(c);
  if (h) return `${h[2]} (on ${h[1]})`;
  if (m._hb) return 'Heartbeat check (the app)';
  if (m._look) return 'The app (images I asked to see)';
  if (/^✦ Curiosity/.test(m.display || '')) return 'Curiosity wake-up (the app)';
  if (/^\[Result of /.test(c)) return 'A tool result';
  if (/^\[webxdc app /.test(c)) return 'A webxdc app (the app)';
  return '{{PARTNER_NAME}}';
}
const MY_LABEL = 'Pandora Dee (me)';
function transcriptOf(msgs) {
  return msgs.map(m => {
    if (m.role === 'user') return `${speakerOf(m)}: ${tidyOldHeader(m.display || m.content)}`;
    if (m.role === 'assistant') {
      let s = m.content ? `${MY_LABEL}: ${m.content}` : '';
      for (const t of m.tool_calls || []) s += `\nI called ${t.function.name} ${JSON.stringify(t.function.arguments).slice(0, 700)}`;
      if (m._error) s += `\n(ERROR: ${m._error})`;
      return s.trim();
    }
    if (m.role === 'tool') { const c = String(m.content || ''); return `MY TOOL RESULT ${m.tool_name}${m._err ? ' (error)' : ''}: ${c.length > 1600 ? c.slice(0, 1000) + ' … ' + c.slice(-500) : c}`; }
    return '';
  }).filter(Boolean).join('\n\n');
}
// A letter between sisters, and her answer to it, shown closed: only who it's from, nothing of what it says, until it's
// opened (letters are theirs; her Partner asked for this, 2026-12-13). Opening it shows the letter and her turn as usual.
function letterEl(m) {
  const d = document.createElement('details'); d.className = 'letter-card';
  const from = String(m.speaker || 'a sister').replace(/ \((?:your sister, )?by letter\)$/, '');
  d.innerHTML = `<summary><span aria-hidden="true">✉</span><span>A letter from ${esc(from)}</span><span class="hud">and her answer · closed, so it stays theirs</span></summary><div class="letter-body"></div>`;
  return d;
}
function compactEl(m) {
  const d = document.createElement('details'); d.className = 'compact-card';
  const why = m.reason === 'manual' ? 'by you' : m.reason === 'context' ? 'the window was nearly full' : 'the window was filling';
  const title = m.book ? (m.summary ? 'A new chapter in her book' : 'Folded into her book') : 'Context compacted';
  d.innerHTML = `<summary><span class="compact-ic" aria-hidden="true">⟲</span><span>${title}</span><span class="hud">${m.compacted} messages folded away · ${esc(why)}</span></summary><div class="compact-body"></div>`;
  d.querySelector('.compact-body').appendChild(md(m.summary || (m.book ? `Her book [[${noteName(m.book)}]] already told this part.` : '')));
  return d;
}
// Compact when the window is filling, not by a count of turns: a busy channel used to be folded every few messages
// while the window was nearly empty, losing detail for nothing. The turn count still counts once it's half full.
function compactDue() {
  if (!cur) return false;
  // how full the room left for the conversation is: the system prompt and tool list can't be compacted, so they don't count
  let fill = 0;
  try { const msgs = buildApiMessages(), tools = activeTools(), lim = ctxLimit(), base = estRequest(msgs.slice(0, 1), tools); fill = (estRequest(msgs, tools) - base) / Math.max(1024, lim - base - ctxReserve(lim)); } catch { return false; }
  const at = Math.min(0.9, (+S.compactPct || 85) / 100 * 0.8);
  return fill > at || (fill > 0.5 && userTurnStarts(windowStart()).length > +S.compactAfter);
}
let compacting = false;
async function compactHistory({ keepTurns = +S.compactKeep, reason = 'auto', mount = chatEl } = {}) {
  if (!cur || compacting) return null;
  const from = windowStart(); const starts = userTurnStarts(from);
  keepTurns = Math.max(0, keepTurns | 0);
  let keepFrom = keepTurns === 0 ? cur.messages.length : starts.length > keepTurns ? starts[starts.length - keepTurns] : -1;
  // keep as much of the recent chat as fits in about a third of the window, not just the last few turns: what's kept
  // stays word for word, and only what's older becomes a note
  if (keepTurns > 0 && keepFrom > from) {
    const room = ctxLimit() * ctxRatio() * 0.35; let size = 0;
    for (let i = cur.messages.length - 1; i >= keepFrom; i--) size += msgChars(cur.messages[i]);
    for (let k = starts.length - keepTurns - 1; k >= 0 && starts[k] > from; k--) {
      let add = 0; for (let i = starts[k]; i < keepFrom; i++) add += msgChars(cur.messages[i]);
      if (size + add > room) break;
      size += add; keepFrom = starts[k];
    }
  }
  if (keepFrom <= from) { if (reason === 'manual') toast('Nothing to compact yet: the chat is shorter than the turns you keep.'); return null; }
  // what her book hasn't told yet (scenes written when she left the branch already tell the rest)
  const told = Math.min(keepFrom, Math.max(from, +(ls.get('storied', {})[cur.id] || 0)));
  const tell = cur.messages.slice(told, keepFrom).filter(m => m.role !== 'compaction');
  const actions = compactActions(cur.messages.slice(from, keepFrom));
  const bookPath = typeof storyBook === 'function' ? storyBook(cur) : '';
  if (!tell.some(m => m.role === 'user') || tell.length < 2) {
    // her book already holds all of it: just move the window
    const marker = { role: 'compaction', summary: '', book: bookPath, actions, keepFrom, compacted: keepFrom - from, turns: starts.length, reason, at: Date.now(), model: S.model };
    cur.messages.push(marker); saveSession(); mount.appendChild(compactEl(marker));
    return marker;
  }
  let text = transcriptOf(tell);
  // capped: a 192k window would otherwise send ~460k characters to a local model in one silent call
  const budget = Math.min(240000, Math.max(6000, Math.round(ctxTarget(ctxLimit()) * ctxRatio() * 0.75)));   // ~0.6 of the window, in characters
  if (text.length > budget) text = '[…the earliest part was trimmed to fit…]\n' + text.slice(-budget);
  let soFar = ''; try { soFar = bookPath && vfs.isFile(bookPath) ? vfs.read(bookPath) : ''; } catch {}
  if (soFar.length > 3000) soFar = '…' + soFar.slice(-3000);
  const content = (soFar ? `The book so far (its latest pages):\n${soFar}\n\n---\n` : '') + `The part of the conversation this chapter tells:\n\n${text}`;
  compacting = true; const prevState = $('#hudState').textContent;
  setState('COMPACTING'); jadeMood('thinking'); jadeBubble('Compacting the conversation…');
  const note = document.createElement('div'); note.className = 'compact-card compact-pending'; note.innerHTML = '<span class="compact-ic">⟲</span> She\'s writing the next chapter of her book…'; mount.appendChild(note); scrollDown(true);
  // a hung provider must not pin `compacting` forever (every later compaction would return null with no error):
  // abort after a limit that grows with the transcript, show the time while it runs, and log every outcome
  const sys = compactSysNow(), t0 = Date.now(), ac = new AbortController();
  const limitS = +S.compactTimeoutS > 0 ? +S.compactTimeoutS : Math.max(180, Math.round(content.length / 800));
  const rec = { at: t0, reason, messages: keepFrom - from, chars_sent: content.length + sys.length, est_tokens_before: Math.round(transcriptOf(cur.messages.slice(from, keepFrom)).length / 4), model: S.auxModel || S.model, timeout_s: limitS };
  const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); note.innerHTML = `<span class="compact-ic">⟲</span> Still writing the chapter… ${s} s`; }, 5000);
  try {
    let r;
    try {
      r = await withTimeout(llmPost({ method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
        body: JSON.stringify({ model: S.model, stream: false, messages: [{ role: 'system', content: sys }, { role: 'user', content: typeof relFill === 'function' ? relFill(content) : content }], options: { temperature: 0.2, num_ctx: +S.numCtx } }) }), limitS * 1000, 'the compaction model');
    } catch (e) { ac.abort(); throw new Error(/did not answer within/.test(e.message) ? e.message : `could not reach ${providerName()}`); }
    if (!r.ok) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
    const j = await r.json();
    const out = String(j.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (out.length < 20) throw new Error('the chapter came back empty');
    const summary = bookChapter(bookPath, out, actions, keepFrom - told);
    const marks = ls.get('storied', {}); marks[cur.id] = Math.max(+(marks[cur.id] || 0), keepFrom); ls.set('storied', marks);
    const marker = { role: 'compaction', summary, book: bookPath, actions, keepFrom, compacted: keepFrom - from, turns: starts.length, reason, at: Date.now(), model: S.model };
    cur.messages.push(marker); saveSession();
    note.replaceWith(compactEl(marker)); scrollDown();
    toast(`She wrote the next chapter of her book (${marker.compacted} messages folded away)`, 'ok');
    compactLog({ ...rec, ms: Date.now() - t0, outcome: 'ok', est_tokens_after: Math.round(summary.length / 4) }, sys);
    return marker;
  } catch (e) {
    note.remove(); toast(`Compaction failed: ${esc(e.message)}. The chat continues uncompacted, and the next turn can try again.`, 'err');
    compactLog({ ...rec, ms: Date.now() - t0, outcome: 'failed', error: redactSecrets(String(e.message)).slice(0, 300) }, sys);
    return null;
  } finally { clearInterval(tick); compacting = false; setState(prevState === 'COMPACTING' ? 'IDLE' : prevState); }
}

const PARALLEL_TOOLS = new Set(['web_search', 'web_fetch']);   // read-only network tools: safe to run together
// every tool that only reads, so calls of these asked for side by side can run at the same time (see toolGroups)
const PARALLEL_READ = new Set([...PARALLEL_TOOLS, 'read', 'notes_search', 'note_links', 'skill', 'find_skill', 'decide', 'tool_search', 'list_mcp_resources', 'list_mcp_resource_templates', 'discord_history']);
const toolParallelOK = (name, args) => PARALLEL_READ.has(name) || (name === 'chat_history' && /^(list|read|search)$/i.test(String(args?.action || 'list')));   // chat_history index builds, so it waits its turn
// Cut one reply's calls into groups, in the model's order: a run of read-only calls is one group, every other call is a group of its own.
function toolGroups(calls) {
  const out = [];
  for (const tc of calls || []) { const par = toolParallelOK(tc.function?.name, tc.function?.arguments || {}); const prev = out.at(-1); if (par && prev?.par) prev.push(tc); else { const g = [tc]; g.par = par; out.push(g); } }
  return out;
}
async function agentLoop() {
  const triedProv = new Set(); ctxTurnStart();
  setRunning(true); abortReq = false; stick = true;
  let runError = null, lastContent = '';
  await skillPrefetch().catch(() => {});   // pick the skills that fit this message when there are many
  await memoryPrefetch();                 // rank the memories for this message by keywords + meaning (the prompt builder is synchronous)
  if (S.compactAuto && compactDue()) {
    // keep at least the last N finished turns plus the prompt that was just sent (more if they fit, see compactHistory)
    await compactHistory({ keepTurns: +S.compactKeep + 1, reason: 'auto' });
  }
  jadeMood('thinking'); jadeBubble('Thinking…');
  const ai = aiBlock(); ai.querySelector('[data-model]').textContent = S.model; (turnMount || chatEl).appendChild(ai); const body = ai.querySelector('[data-body]');
  const runT0 = Date.now(); setWhen(ai, runT0); const TR = trajRecorder(); const runStart = cur.messages.length;
  let turns = 0; let think = S.think; let needCtxCompact = false; let ctxRetry = 0; let fit = { est: 0, lim: ctxLimit() };
  try {
    while (!abortReq) {
      if (needCtxCompact) { needCtxCompact = false; await compactHistory({ keepTurns: 1, reason: 'context', mount: body }); }
      if (turns >= S.maxTurns) { body.appendChild(errorEl(`Stopped after ${S.maxTurns} tool rounds (Config → Max tool rounds). Send "continue" to keep going.`)); break; }
      turns++; $('#hudTurn').textContent = `${turns} / ${S.maxTurns}`; setState('THINKING');
      // steering: queued user messages get injected before the next model call
      if (turns > 1 && queue.length && humanTurn && humanTurn === cur?.id) { const q = queue.splice(0).join('\n\n'); updateQueueNote(); cur.messages.push({ role: 'user', content: q, ts: Date.now() }); body.appendChild(userBlock(q)); }
      await visionPrepass();
      let apiMsgs = buildApiMessages(); const toolsNow = relFillTools(routeTools(activeTools()));
      fit = await fitContext(apiMsgs, toolsNow, body); apiMsgs = fit.msgs;
      let content = '', thinking = '', calls = [], final = null;
      const thinkD = thinkEl('', true); thinkD.hidden = true; body.appendChild(thinkD);
      const textEl = document.createElement('div'); body.appendChild(textEl);
      // a long reply is redrawn less often while it streams (it's parsed whole each time), so typing stays quick
      let raf = 0, painted = 0, over = false; const paint = () => { raf = 0; if (over) return; painted = performance.now(); if (thinking) { thinkD.hidden = false; thinkD.querySelector('.think').textContent = thinking; } if (content) { const n = md(content, false); n.classList.add('caret'); textEl.replaceChildren(n); } scrollDown(); };
      const req = { model: S.model, messages: apiMsgs, tools: toolsNow, stream: true, options: { temperature: +S.temperature, num_ctx: +S.numCtx } };
      if (think) req.think = true;
      TR.call(apiMsgs, toolsNow, req);
      const t0 = performance.now();
      try {
        currentIter = await client.chat(req);
        for await (const part of currentIter) {
          if (abortReq) break;
          const m = part.message || {};
          if (m.thinking) { thinking += m.thinking; if (Jade.mood !== 'thinking') jadeMood('thinking'); }
          if (m.content) { content += m.content; if (Jade.mood !== 'writing') { jadeMood('writing'); jadeBubble('Writing a reply…'); } }
          if (m.tool_calls?.length) calls.push(...m.tool_calls);
          if (part.done) final = part;
          if (!raf) { const gap = content.length > 1500 ? Math.min(400, 60 + content.length / 40) : 0, wait = painted + gap - performance.now(); raf = wait > 0 ? setTimeout(() => requestAnimationFrame(paint), wait) : requestAnimationFrame(paint); }
        }
      } catch (e) {
        (over = true, clearTimeout(raf), cancelAnimationFrame(raf));
        if (abortReq || e.name === 'AbortError') break;
        const msg = String(e.message || e);
        if (isCtxError(msg) && ctxRetry < 3) {
          ctxRetry++; ctxLearn(msg, fit.est); thinkD.remove(); textEl.remove(); jadeBubble('Too long for the model. Trimming and retrying…');
          toast(`${esc(S.model)} said the request was too long. Fitting it to ~${fmtK(ctxTarget(ctxLimit()))} tokens and retrying.`); turns--; continue;
        }
        if (think && /think/i.test(msg)) { think = false; thinkD.remove(); textEl.remove(); toast('This model does not support thinking mode; continuing without it.'); turns--; continue; }
        if (/image|vision|multimodal|multi-modal/i.test(msg) && apiMsgs.some(m => m.images) && !cur._noImages) { cur._noImages = true; thinkD.remove(); textEl.remove(); toast(`${esc(S.model)} cannot look at images, so they were left out. The files are still in the vault.`); turns--; continue; }
        const quota = isQuotaErr(e, msg);
        // first, another model on the same provider (a cloud model out of its limit → the next one, maybe local)
        if ((quota || /HTTP 5\d\d|overloaded|unavailable|not found|did not answer|timed? ?out/i.test(msg)) && !/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
          const was = S.model, nm = modelFailover(quota);
          if (nm) {
            thinkD.remove(); textEl.remove(); jadeBubble(`${was} ${quota ? 'is out of its limit' : "couldn't answer"}. Going on with ${nm}…`);
            toast(`${esc(was)} ${quota ? 'hit its usage limit and rests for 30 minutes' : 'failed and rests for 5 minutes'}. Continuing on ${esc(nm)}, same provider.`, 'ok'); turns--; continue;
          }
        }
        if ((quota || /Failed to fetch|NetworkError|Load failed|did not answer|HTTP 5\d\d|overloaded|unavailable|timed? ?out/i.test(msg)) && providerChain().length > 1) {
          const from = PROVIDERS[activeProv].label; thinkD.remove(); textEl.remove(); jadeBubble(quota ? `${from} is out of quota. Trying the next provider…` : `Lost ${from}. Trying the next provider…`);
          if (quota) restProvider(activeProv);
          if (await failover(triedProv)) { toast(quota ? `${esc(from)} hit its usage limit, so it rests for 30 minutes. Continuing on ${esc(PROVIDERS[activeProv].label)}.` : `${esc(from)} failed (${esc(msg.slice(0, 80))}). Continuing on ${esc(PROVIDERS[activeProv].label)}.`, 'ok'); turns--; continue; }
        }
        let hint = msg;
        if (isCtxError(msg)) hint = `${msg}\n\nThe request is still too big for this model. Type /context to see what fills it; /compact or /new frees space.`;
        else if (/does not support tools/i.test(msg)) hint = `${S.model} does not support tool calling. Pick a tool-capable model such as qwen3, gpt-oss, llama3.1 or mistral-small.`;
        else if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) hint = activeProv === 'local' ? (RustCore.net ? `Could not reach Ollama at ${S.host}. Make sure it is running and reachable from the phone (on a computer, start it with OLLAMA_HOST=0.0.0.0 and use the computer's address)${providerChain().length > 1 ? '' : ', or add fallback providers in Config'}.` : `Could not reach Ollama at ${S.host}. Make sure it is running with OLLAMA_ORIGINS="*" so this page is allowed to call it${providerChain().length > 1 ? '' : ', or add fallback providers in Config'}.`) : `Could not reach ${providerName()}. Check your internet connection and API key.`;
        body.appendChild(errorEl(hint)); cur.messages.push({ role: 'assistant', content: '', _error: hint, ts: Date.now() }); saveSession(); runError = hint; break;
      }
      (over = true, clearTimeout(raf), cancelAnimationFrame(raf)); currentIter = null;
      if (!thinking) thinkD.remove(); else { thinkD.querySelector('.think').textContent = thinking; thinkD.open = false; }
      textEl.replaceChildren(...(content ? [md(content)] : []));
      const pe = final?.prompt_eval_count || 0;
      if (pe > fit.est * 1.05 && fit.est > 500) { const rat = ls.get('ctxRatio', {}); rat[ctxKey()] = Math.max(0.8, ctxRatio() * fit.est / pe); ls.set('ctxRatio', rat); }   // only ever makes estimates bigger
      const ctxUsed = Math.max(fit.est, pe) + (final?.eval_count || 0);
      if (S.compactAuto && calls.length && ctxUsed > fit.lim * (+S.compactPct || 85) / 100) needCtxCompact = true;
      if (final) { $('#hudCtx').textContent = `~${fmtK(ctxUsed)} / ${fmtK(fit.lim)}`; if (final.eval_count && final.eval_duration) $('#hudTps').textContent = (final.eval_count / (final.eval_duration / 1e9)).toFixed(1) + ' tok/s'; }
      else $('#hudTps').textContent = (content.length / 4 / ((performance.now() - t0) / 1000)).toFixed(1) + ' tok/s~';
      const asst = { role: 'assistant', content, model: S.model, ts: Date.now() }; if (thinking) asst.thinking = thinking; if (content.trim()) lastContent = content;
      if (calls.length) asst.tool_calls = calls.map(c => ({ function: { name: c.function?.name, arguments: typeof c.function?.arguments === 'string' ? safeJson(c.function.arguments) : (c.function?.arguments || {}) }, _id: uid() }));
      TR.reply(asst, final, fit.est); cur.messages.push(asst); saveSession();
      if (abortReq || !calls.length) break;
      const groups = toolGroups(asst.tool_calls); const roundFrom = cur.messages.length;
      for (let gi = 0; gi < groups.length; gi++) {
        if (abortReq) break;
        const grp = groups[gi];
        if (grp.length > 1) {
          setState(`TOOLS ▸ ${grp.length} AT ONCE`); jadeMood('working'); jadeBubble(toolCaption(grp[0].function.name, grp[0].function.arguments || {}));
          const cards = grp.map(tc => { const c = toolCard(tc.function.name, tc.function.arguments || {}); body.appendChild(c.el); return c; }); scrollDown();
          const res = await Promise.all(grp.map(async (tc, i) => { const name = tc.function.name; try { vecGuard(name); dcGuard(name); return [await runTool(name, tc.function.arguments || {}, cards[i]), false]; } catch (e) { return ['Error: ' + (e.message || e), true]; } }));
          grp.forEach((tc, i) => {
            const [result, isErr] = res[i]; if (isErr || cards[i].el.classList.contains('err')) jadeMood('error', 1800, 'working');
            cards[i].done(result, isErr);
            cur.messages.push({ role: 'tool', tool_name: tc.function.name, content: ctxNoteAdd(tc.function.name, resultCap(tc.function.name, tc.function.arguments, result)), _for: tc._id, _err: isErr || undefined, ts: Date.now() }); TR.tool(tc.function.name, result, isErr);
          });
          saveSession(); scrollDown();
        } else {
          const tc = grp[0];
          const name = tc.function.name, args = tc.function.arguments || {};
          setState('TOOL ▸ ' + String(name).toUpperCase());
          jadeMood('working'); jadeBubble(toolCaption(name, args));
          const card = toolCard(name, args); body.appendChild(card.el); scrollDown();
          let result, isErr = false;
          try { vecGuard(name); dcGuard(name); result = await runTool(name, args, card); } catch (e) { result = 'Error: ' + (e.message || e); isErr = true; }
          if (isErr || card.el.classList.contains('err')) jadeMood('error', 1800, 'working');
          card.done(result, isErr); scrollDown();
          cur.messages.push({ role: 'tool', tool_name: name, content: ctxNoteAdd(name, resultCap(name, args, result)), _for: tc._id, _err: isErr || undefined, ts: Date.now() }); saveSession(); TR.tool(name, result, isErr);
        }
        if (gi === groups.length - 1) { const lv = worldFlushViews(); if (lv) { cur.messages.push(lv); chatEl.appendChild(userBlock(lv.display, cur.messages.length - 1)); scrollDown(); saveSession(); } }
      }
      // her pacing: from halfway through the limit, the round's last result says which round this is
      const lastT = cur.messages.slice(roundFrom).findLast(m => m.role === 'tool'); const rn = roundNote(turns, S.maxTurns);
      if (lastT && rn && typeof lastT.content === 'string') { lastT.content += rn; saveSession(); }
    }
    if (abortReq) { body.appendChild(errorEl('Aborted by operator.')); }
  } finally {
    try {
      const tid = await TR.end(abortReq ? 'aborted' : runError ? 'error' : 'ok', runError);
      setWhen(ai, runT0, fmtDur(Date.now() - runT0));
      const lastA = cur?.messages.slice(runStart).filter(m => m.role === 'assistant').at(-1);
      if (lastA) { lastA.dur = Date.now() - runT0; if (tid) lastA.trajId = tid; }
      if (ai && !ai.querySelector(':scope > .reply-bar')) ai.appendChild(replyBar(lastA || null));
    } catch (e) { console.warn(e); }
    setRunning(false); saveSession();
    if (abortReq) { jadeMood('idle'); jadeBubble('Stopped.', 'Pandora', 2500); }
    else if (runError) { jadeMood('error', 6000); jadeBubble(runError, 'Pandora', 9000); }
    else { jadeMood('happy', 4500); jadeReply(lastContent); }
  }
}
// Tool-round counter for her: '' in the first half of Config → Max tool rounds, then one short line on the round's last result.
function roundNote(n, max) { max = +max || 0; return max && n * 2 >= max ? `\n[Tool round ${n} of ${max} this turn]` : ''; }
const safeJson = s => { try { return JSON.parse(s); } catch { return { _raw: s }; } };

function slash(text) {
  const [cmd, ...rest] = text.slice(1).split(/\s+/); const arg = rest.join(' ');
  if (cmd === 'new') { if (!running) newSession(); return; }
  if (cmd === 'model') { if (arg) { S.model = arg; saveSettings(); fillModelSelects(); toast(`Model set to ${esc(arg)}`, 'ok'); } else toast(`Model: ${esc(S.model || 'none')}. Available: ${esc(models.join(', ') || 'none')}`); return; }
  if (cmd === 'clear') { if (!running && cur) { cur.messages = []; saveSession(); renderChat(); } return; }
  if (cmd === 'rename') { if (arg) renameSession(arg); else startRename(); return; }
  if (cmd === 'delete') { if (cur) deleteSession(cur.id); return; }
  if (cmd === 'copy' || cmd === 'export') { copyText(chatMarkdown()).then?.(() => {}); toast('Chat copied as Markdown', 'ok'); return; }
  if (cmd === 'voice') { setVoice(!S.jadeVoice); return; }
  if (cmd === 'trajectories' || cmd === 'traj') { if (arg === 'export') { toast('Exporting the trajectory log…'); exportTrajectories().then(r => r && toast(`Exported ${r.count} of ${r.of} runs`, 'ok'), e => toast(`Export failed: ${esc(e?.message || String(e))}`, 'err')); return; } openSettings(); setTimeout(() => showSettingsSection('#trajSection'), 60); return; }
  if (cmd === 'inbox') { if (!vfs.isFile(VEC_INBOX)) vecInboxAdd({ from: '', chat: '', text: 'Inbox created.' }); openFile(VEC_INBOX, { mode: 'read' }); return; }
  if (cmd === 'vector') { openSettings(); setTimeout(() => showSettingsSection('#vecSection'), 60); return; }
  if (cmd === 'discord') { openSettings(); setTimeout(() => showSettingsSection('#dcSection'), 60); return; }
  if (cmd === 'context' || cmd === 'ctx') { showContext(); return; }
  if (cmd === 'compact') { if (running) return toast('Wait for the agent to finish first.'); compactHistory({ keepTurns: arg !== '' && Number.isFinite(+arg) ? +arg : +S.compactKeep, reason: 'manual' }); return; }
  if (cmd === 'schedule' || cmd === 'schedules' || cmd === 'cron') { setTab('sched'); return; }
  if (cmd === 'help') { toast('<b>/new</b> new branch · <b>/rename name</b> · <b>/delete</b> this branch · <b>/copy</b> as Markdown · <b>/compact</b> summarise old turns · <b>/context</b> what fills the context · <b>/inbox</b> Vector messages for you · <b>/vector</b> bot settings · <b>/discord</b> Discord bot settings · <b>/trajectories</b> [export] fine-tuning log · <b>/clear</b> messages · <b>/model name</b> · <b>/voice</b> toggle speech · <b>/schedule</b> scheduled prompts · <b>/remember text</b> · <b>/memory</b> open memory · <b>/journal</b> journal this chat now · <b>/skill:name</b> run a skill · <b>/skills</b> · <b>/export</b> [config] · <b>/heartbeat</b> [edit] · <b>/mcp</b> [reconnect] · <b>/soul</b> · <b>/agents</b> · <b>/config</b>'); return; }
  if (cmd === 'remember') { if (!arg) return toast('Usage: /remember something worth keeping'); try { toast(esc(memorySave(arg, 'notes').msg), 'ok'); } catch (e) { toast(esc(e.message), 'err'); } return; }
  if (cmd === 'memory') { ensureMemory(); openFile(MEM_PATH, { mode: 'read' }); return; }
  if (cmd === 'journal') { if (!cur?.messages.length) return toast('Nothing to journal in this chat yet.'); toast('Writing the journal…'); journalSession(cur); return; }
  if (cmd === 'skills') { const all = listSkills(); toast(all.length ? all.map(x => `<b>/skill:${esc(x.name)}</b>${x.off ? ' (off)' : ''}`).join(' · ') : 'No skills yet. Ask Pandora to create one.'); return; }
  if (cmd === 'soul') { ensureSteering(); openFile(SOUL_PATH, { mode: 'edit' }); return; }
  if (cmd === 'agents') { ensureSteering(); openFile(agentsFiles()[0] || AGENTS_PATH, { mode: 'edit' }); return; }
  if (cmd === 'mcp') {
    const [sub, srvName] = rest;
    if (sub === 'reconnect') { const list = srvName ? [MCP.servers.get(srvName)].filter(Boolean) : [...MCP.servers.values()].filter(x => x.cfg.enabled !== false && x.state !== 'invalid'); Promise.all(list.map(mcpConnect)).then(() => toast(list.map(x => `${esc(x.name)}: ${esc(x.state)}`).join(' · ') || 'No servers', 'ok')); return; }
    openSettings(); setTimeout(() => showSettingsSection('#mcpSection'), 60); return;
  }
  if (cmd === 'heartbeat') { if (arg === 'edit') { ensureHeartbeatFile(); openFile(HB_PATH, { mode: 'edit' }); } else runHeartbeat({ manual: true }); return; }
  if (cmd === 'export') { exportBackup(arg === 'config' ? 'config' : 'full'); return; }
  if (cmd === 'config') return openSettings();
  toast(`Unknown command /${esc(cmd)}. Try /help.`, 'err');
}

/*@@include modules/vault_ui.js@@*/
/*@@include modules/memory.js@@*/
/*@@include modules/storybook.js@@*/
/*@@include modules/embed.js@@*/
