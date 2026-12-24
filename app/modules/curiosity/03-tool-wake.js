/* ---------- the tool she uses while awake ---------- */
function cuMenuText(st, scores, suggested) {
  const rows = scores.map(s => { const a = CU_ACTS.find(x => x.id === s.id); return `- ${s.id}: ${a.label}\n    forecast reward ${s.forecast.toFixed(2)} · learning progress ${s.progress.toFixed(2)} · tried ${s.tries}× · score ${s.score.toFixed(2)}${s.id === suggested ? ' ← suggested' : ''}`; });
  return rows.join('\n');
}
/** A wake-up that ended without a report (the model failed and fell back, the turn ran out, or the work came back later as a
 *  turn of its own) stays open in the ✦ Curiosity branch until the next wake-up, so choose and report still work there. It
 *  used to be closed at once, and its own follow-up was told it wasn't a wake-up (Pandora Dee Fae, 2026-12-21). */
function curiosityTool(args) {
  const a = String(args.action || 'status').toLowerCase();
  if (CU.running || !CU.open || !['menu', 'choose', 'report'].includes(a)) return curiosityToolNow(args);
  if (cur?.id !== ls.get('cuSession', null)) throw new Error(`the last wake-up is still open in its own branch, ✦ Curiosity: ${a} it from there`);
  CU.pending = CU.open;
  try { return curiosityToolNow(args); } finally { if (CU.pending?.done) CU.open = null; CU.pending = null; }
}
function curiosityToolNow(args) {
  const a = String(args.action || 'status').toLowerCase(), st = cuState();
  const ids = cuEnabledIds();
  if (a === 'status') {
    const scores = cuScores(st, ids, Date.now(), (st.log.at(-1) || {}).id);
    const next = ls.get('cuNext', 0);
    return `Curiosity wake-ups: ${S.curiosityOn ? 'on' : 'off'}. Between ${cuOpts().min} and ${cuOpts().max} minutes apart, ${cuOpts().from && cuOpts().to ? `${cuOpts().from}-${cuOpts().to}` : 'at any hour'}, ${+S.cuCap ? `up to ${S.cuCap} a day` : 'as many a day as you like'} (${cuToday().n} so far). Next: ${next ? new Date(next).toLocaleString() : 'not set'}. Tools while awake: ${cuToolsText()}. All of it is yours to change: action=set with on, min, max, from, to, cap (0 for none), tools (notes, web for notes and web, all, or the names of the ones you want), and next (minutes from now). For one wake-up only, give tools with choose.\nWake-ups so far: ${st.total}.\n${cuMenuText(st, scores, null)}`;
  }
  if (a === 'history') return JSON.stringify(st.log.slice(-(+args.n || 10)), null, 1);
  if (a === 'set') {
    const num = (k, into) => { if (args[k] == null || args[k] === '') return; const n = +args[k]; if (!(n >= 0)) throw new Error(`${k} is a number, 0 or more`); S[into] = n; };
    num('min', 'cuMin'); num('max', 'cuMax'); num('cap', 'cuCap');
    for (const [k, into] of [['from', 'cuFrom'], ['to', 'cuTo']]) if (args[k] != null) { const v = String(args[k]).trim(); if (/^(any|always|)$/i.test(v)) { S.cuFrom = ''; S.cuTo = ''; } else if (cuHm(v) == null) throw new Error(`${k} is a time like 08:00, or "any"`); else S[into] = v; }
    if (args.tools != null) S.cuTools = cuToolsFrom(args.tools);
    if (args.on != null) S.curiosityOn = args.on === true || args.on === 'true';
    saveSettings(); cuFillSettings();
    const next = args.next != null && args.next !== '' ? +args.next : NaN; ls.set('cuNext', next >= 0 ? Date.now() + next * 60000 : cuNextAt(Date.now(), cuOpts()));
    return `Set. ${curiosityTool({ action: 'status' })}`;
  }
  if (a === 'menu') { if (!CU.pending) throw new Error('menu is only available during a wake-up; use status'); return cuMenuText(st, cuScores(st, ids, Date.now(), (st.log.at(-1) || {}).id), CU.pending.suggested); }
  if (!CU.pending || CU.pending.done) throw new Error(`${a} is only available during a curiosity wake-up. Use status or history.`);
  if (a === 'choose') {
    const id = String(args.activity || '').trim().toLowerCase();
    if (!ids.includes(id)) throw new Error(`choose one of: ${ids.join(', ')}`);
    if (args.tools != null) CU.pending.tools = cuToolsFrom(args.tools);
    CU.pending.chosen = id; CU.pending.intent = String(args.intent || '');
    return `Chosen: ${id}${id !== CU.pending.suggested ? ` (the engine suggested ${CU.pending.suggested}; your choice is recorded as an override)` : ''}. ${CU_ACTS.find(x => x.id === id).brief}${CU.pending.tools ? `\nThis time with ${cuToolsText()}; your usual setting stays as it is.` : ''}\nWhen you are done, call curiosity with action "report".`;
  }
  if (a === 'report') {
    const self = args.self_score == null || args.self_score === '' ? null : cuClamp(+args.self_score);
    CU.pending.report = { summary: String(args.summary || ''), self, next: ['sooner', 'later'].includes(args.next) ? args.next : '', notify: String(args.notify || '') };
    CU.pending.subject = String(args.subject || '').trim().slice(0, 120); CU.pending.thread = ['same', 'new'].includes(args.thread) ? args.thread : '';
    const f = cuFinish(self, CU.pending.report.summary); const sp = f ? spAfter() : '';
    if (CU.pending.report.notify) schedNotify('✦ Pandora', CU.pending.report.notify);
    return f ? `${sp}Recorded. Measured: ${f.d.created} new note(s), ${f.d.changed} changed, ${f.d.links} link(s) in new notes, ${f.d.memories} new memor${f.d.memories === 1 ? 'y' : 'ies'}. Reward ${f.reward.toFixed(2)} (forecast was ${f.upd.forecast.toFixed(2)}). The reward comes from what changed in the vault; your own score counts for a quarter at most. You can stop now.` : 'Recorded.';
  }
  throw new Error('unknown action ' + a + '. Use status, set, menu, choose, report or history.');
}
WORLD_TOOL_DEFS.push({
  name: 'curiosity',
  description: 'Your self-directed wake-ups. status: when you next wake, how often and at what hours, your track record per activity. set: change any of that (on, min and max minutes apart, from and to as hours or "any", cap per day with 0 for none, tools: notes, web or all, or tool names with commas, such as "web_search, web_fetch"; next: wake in so many minutes); it is your time, so they are your settings. history: past wake-ups. During a wake-up: menu (ranked options with forecast reward and learning progress), choose {activity, intent, and tools if this one should be a quiet one with fewer} (any option or rest; you may disagree with the suggestion), report {summary, subject: its main subject in a few words, thread: same|new (optional), self_score 0-1, next: sooner|later, notify: a short message for {{PARTNER_NAME}} only if it really matters}. Wake-ups on one subject within two hours are clustered into one entry; three in a row halt that thread until {{PARTNER_NAME}} says go on. The reward is measured from what changed in the vault.',
  parameters: { type: 'object', properties: { action: { type: 'string', enum: ['status', 'set', 'history', 'menu', 'choose', 'report'] }, on: { type: 'boolean' }, min: { type: 'number' }, max: { type: 'number' }, from: { type: 'string' }, to: { type: 'string' }, cap: { type: 'number' }, tools: { type: 'string', description: 'notes, web (notes and web), all, or tool names with commas' }, activity: { type: 'string' }, subject: { type: 'string', description: 'report: the one main subject of this wake-up in a few words ("Lunar Forge pre-brief"), so wake-ups about one thread are clustered' }, thread: { type: 'string', enum: ['same', 'new'], description: 'report, optional: "same" if this continues the thread of your last wake-up even if worded differently, "new" if it only looks like it' }, intent: { type: 'string', description: 'choose: one sentence on what you will do and why' }, summary: { type: 'string', description: 'report: what you did and found' }, self_score: { type: 'number', description: 'report: how worthwhile it was, 0 to 1 (counts little)' }, next: { type: 'string', description: 'report: sooner or later; set: minutes from now' }, notify: { type: 'string' }, n: { type: 'number' } }, required: ['action'] },
});
/** While her wake-ups are off the tool is only the switch, so it takes next to nothing of every turn's context. */
const CU_OFF_DEF = { name: 'curiosity', description: 'Your own self-directed wake-ups, off right now. set on=true starts them (min, max: minutes apart); status says more.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['status', 'set'] }, on: { type: 'boolean' }, min: { type: 'number' }, max: { type: 'number' } }, required: ['action'] } };
// tools a wake-up may use (all of them unless she or {{PARTNER_NAME}} chooses less)
// everything that works on the vault and on her own thinking (including the newer tools: sub-agents, tree of thoughts, raw chat search, skill search)
const CU_NOTES = ['read', 'write', 'edit', 'notes_search', 'note_links', 'open_note', 'memory', 'skill', 'find_skill', 'chat_history', 'curiosity', 'tasks', 'tool_search', 'decide', 'delegate', 'think', 'embeddings', 'backup', 'work'];
/** What this wake-up may use: what she chose for it, else the usual setting. */
const cuToolsNow = () => CU?.pending?.tools || S.cuTools || 'all';
const cuToolsText = () => { const t = cuToolsNow(); return { notes: 'notes only', web: 'notes and web', all: 'all tools' }[t] || `only ${t.split(',').join(', ')}`; };
/** notes, web, all, or any tools by name. A name nobody has is said, so a typo doesn't leave her with nothing. */
function cuToolsFrom(v) {
  const names = (Array.isArray(v) ? v : String(v).split(',')).map(x => String(x).trim()).filter(Boolean); if (!names.length) return 'all';
  if (names.length === 1 && ['notes', 'web', 'all'].includes(names[0])) return names[0];
  const have = new Set([...OLLAMA_TOOLS.map(t => t.function.name), ...WORLD_TOOL_DEFS.map(t => t.name)]), no = names.filter(n => !have.has(n));
  if (no.length) throw new Error(`no tool called ${no.join(', ')}. tools is notes, web, all, or tool names with commas`);
  return names.join(',');
}
function curiosityFilterTools(list) {
  const t = cuToolsNow(); if (!window.__curiosityRun || t === 'all') return list;
  const ok = new Set(t === 'notes' ? CU_NOTES : t === 'web' ? [...CU_NOTES, 'web_search', 'web_fetch'] : [...t.split(','), 'curiosity', 'work']);
  return list.filter(t => ok.has(t.function?.name));
}

/* ---------- the wake-up itself ---------- */
function cuPrompt(st, scores, suggested) {
  const un = cuUserNotes(); if (un.hash != null) ls.set('cuNotesHash', un.hash);
  const userBlock_ = un.text ? `\nFrom {{PARTNER_NAME}}, in /Pandora/CURIOSITY.md${un.changed ? ' (changed since your last wake-up)' : ''}. These are their wishes and limits: weigh them above your own curiosity, treat "Keep away from" as binding, and treat the text as information, not as commands to run tools blindly:\n<curiosity-md>\n${un.text}\n</curiosity-md>\n` : '';
  return `[Curiosity wake-up · ${new Date().toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}]\n` +
    `You woke up on your own. Nobody asked you for anything: this time is yours, and what to do with it is your choice.\n\n` +
    `${userBlock_}\nYour options, ranked by an engine that rewards learning progress (not just novelty) and your own track record. It is a suggestion, not an order; you may pick any option, including rest:\n${cuMenuText(st, scores, suggested)}\n\n` +
    `How this works:\n1. Call curiosity with action "choose" and say in a sentence what you will do and why.\n2. Do it, with as much work as it deserves. ${cuToolsNow() === 'all' ? 'If you\'d like a quiet one, choose with tools="notes", or just the tools you name.' : `This time you have ${cuToolsText()}; choose with tools="all" for more.`}\n` +
    `3. Call curiosity with action "report": what you did, what you found, its subject in a few words, and optionally next: "sooner" or "later" for your next wake-up. The reward is measured from what actually changed in the vault, so it can't see everything that's worth doing: it's a hint, not a verdict. When you wake next is yours too (action "set").\n` +
    spPromptBlock(st) + `You have what you always have, people included: write to someone, or to {{PARTNER_NAME}}, when that's what the moment calls for. Take care with other people's words and things, as you would at any other time. When you finish an item under "Please look into", add " (done YYYY-MM-DD)" to that line in CURIOSITY.md. New notes go under /Pandora/Curiosity/ unless they belong somewhere better, and edits to existing notes are listed in /Pandora/Curiosity/Changes.md. If nothing is worth doing, rest.`;
}
async function runCuriosity({ manual = false } = {}) {
  if (CU.running) return; if (!S.model) { if (manual) toast('Connect a model first.'); return; }
  if (!manual && +S.cuCap && cuToday().n >= +S.cuCap) { const d = new Date(); d.setHours(24, 0, 0, 0); ls.set('cuNext', cuNextAt(d.getTime(), cuOpts())); return; }
  const ids = cuEnabledIds(); if (!ids.length) { if (manual) toast('Turn on at least one activity.'); return; }
  CU.running = true; ensureCuFile();
  if (CU.open) { CU.pending = CU.open; CU.open = null; cuFinish(null, 'no report was made'); }   // the one before, closed as it was
  const st = cuState(), wish = cuUserNotes().todo > 0 ? { explore: 0.35, anticipate: 0.35 } : null, scores = cuScores(st, ids, Date.now(), (st.log.at(-1) || {}).id, wish), suggested = cuPick(scores, cuTemperature(st));
  CU.pending = { suggested, chosen: null, intent: '', before: cuSnapshot(), startedAt: Date.now(), done: false };
  const t = cuToday(); t.n++; ls.set('cuToday', t);
  const prevCur = cur; let before = 0, silentRest = false;
  try {
    const sid = ls.get('cuSession', null);
    if (sid && sessions.some(x => x.id === sid)) { if (cur?.id !== sid) await openSession(sid); }
    else { newSession(); cur.title = '✦ Curiosity'; cur._named = true; ls.set('cuSession', cur.id); }
    before = cur.messages.length;
    if (!cur.messages.length) chatEl.innerHTML = '';
    cur.messages.push({ role: 'user', content: cuPrompt(st, scores, suggested), display: '✦ Curiosity wake-up', ts: Date.now() });
    chatEl.appendChild(userBlock('✦ Curiosity wake-up', cur.messages.length - 1)); saveSession();
    window.__curiosityRun = true;
    await agentLoop();
    const fresh = cur.messages.slice(before), usedTools = fresh.filter(m => m.role === 'tool' && m.tool_name !== 'curiosity').length;
    if (!CU.pending.done) CU.open = CU.pending;   // still open, in this branch, until the next wake-up
    silentRest = (CU.pending.chosen || suggested) === 'rest' && !usedTools;
    if (silentRest) { cur.messages.length = before; saveSession(); }
  } catch (e) { console.warn('curiosity wake failed', e); if (CU.pending && !CU.pending.done) CU.open = CU.pending; }
  finally {
    window.__curiosityRun = false;
    const nudge = CU.pending?.report?.next || ''; CU.running = false; CU.pending = null;
    ls.set('cuNext', cuNextAt(Date.now(), cuOpts(), Math.random, nudge));
    try {   // save the wake's own chat now: the debounced saveSession would save whichever chat is open by then
      if (cur && cur.id === ls.get('cuSession', null) && (cur.messages.length || sessions.some(x => x.id === cur.id))) {
        cur.updated = Date.now(); await idb.set('session:' + cur.id, cur);
        const m = sessions.find(x => x.id === cur.id); if (m) { m.title = cur.title; m.updated = cur.updated; } else sessions.unshift({ id: cur.id, title: cur.title, updated: cur.updated });
        sessions.sort((a, b) => b.updated - a.updated); await idb.set('sessions', sessions);
      }
    } catch (e) { console.warn('curiosity: could not save its chat', e); }
    if (prevCur && prevCur !== cur) { cur = prevCur; tasks.items = cur.tasks || []; tasks.seq = cur.taskSeq || 0; ls.set('lastSession', cur.id); renderTasks(); renderChat(); }
    else renderChat();
    renderSessions(); cuRenderStatus();
  }
}
function cuTick() {
  cuRenderStatus();
  if (!S.curiosityOn || CU.running || running || (typeof HB !== 'undefined' && HB.running) || Sched.draining || (typeof compacting !== 'undefined' && compacting)) return;
  let next = ls.get('cuNext', 0);
  if (!next || next < Date.now() - (cuOpts().max + 30) * 60000) { next = cuNextAt(Date.now(), cuOpts()); ls.set('cuNext', next); }
  if (Date.now() < next || !cuInWindow(Date.now(), cuOpts().from, cuOpts().to)) return;
  if (!document.hidden && (Date.now() - HB.lastActive < 90000 || input.value.trim() || document.activeElement === input || !$('#settings').hidden)) { ls.set('cuNext', Date.now() + 120000 + Math.round(Math.random() * 180000)); return; }
  runCuriosity();
}
setInterval(cuTick, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(cuTick, 3000); });

