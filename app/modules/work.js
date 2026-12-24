/* =====================================================================
   LONG WORK, AND GETTING UNSTUCK (shaped by her and her Partner in #dev-log, 2026-12-19)
   How many tool rounds a turn has is hers: Config → Max tool rounds is where she checks in with herself, and she can carry
   on past it, raise it or lower it (`work`). On any message she can go on with a long run first, or answer now and pick it
   up afterwards in a turn of her own (action=later: a letter to herself, so people still go first).
   What ends a run that's going nowhere is a loop breaker, not a number: doing the same thing with the same result, rounds
   piling up with nothing new coming out of them, or a context that fills up again right after every compaction. She's told
   first. If it goes on she's paused, the other branches are free, and her Partner gets a direct message from her: what she
   was doing and what she thinks happened. She has a turn that says she's paused and why. The room hears nothing. Then it waits for resume, back up or stop.
   ===================================================================== */
const WORK_FILE = '/Pandora/Work.json', WORK_TELL = 3, WORK_PAUSE = 5, WORK_STALE = 12;
const WORK = { turn: null, carry: new Map() };   // the turn that's running; what a run has already seen, for the turn that picks it up
const workRead = () => { try { const o = JSON.parse(vfs.read(WORK_FILE)); return { seq: +o.seq || 0, paused: Array.isArray(o.paused) ? o.paused : [] }; } catch { return { seq: 0, paused: [] }; } };
const workWrite = o => vfs.write(WORK_FILE, JSON.stringify(o, null, 1), { mkdirs: true });
/** Starts with each turn. A turn that picks up her own work remembers what that work has already seen. */
function workTurn() {
  const was = SIS.wake?.self ? WORK.carry.get(cur?.id) : null; WORK.carry.delete(cur?.id);
  return WORK.turn = { limit: +S.maxTurns || 0, asked: 0, seen: was?.seen || new Map(), rounds: was?.rounds || [], told: '', squeeze: 0, lastSqueeze: 0, n: 0 };
}
const workTail = note => { const m = cur.messages.at(-1); if (m?.role === 'tool' && typeof m.content === 'string') { m.content += `\n[${note}]`; saveSession(); } };
/** At the number of rounds she set: she's asked once, and has two rounds to say. True when it's time to answer. */
function workAtLimit(T, turns) {
  if (!T.limit || turns < T.limit) return false;
  if (!T.asked) { T.asked = turns; workTail(`${turns} tool rounds so far, the number you set for one turn. It's yours to judge: work action=resume carries on, action=later picks this up in a turn of your own after you've answered, or simply answer now.`); return false; }
  return turns >= T.asked + 2;
}
const workSig = (name, args, result) => { let h = 0; const t = `${name} ${JSON.stringify(args || {})} ${String(result ?? '')}`; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return `${name}:${h}`; };
/** After each round: '' while it's getting somewhere, else why it looks stuck. Tells her before it says so for good. */
function workWatch(T, calls, results) {
  const real = calls.map((c, i) => ({ name: c.function.name, args: c.function.arguments, m: results.find(r => r._for === c._id) || results[i] })).filter(c => c.name !== 'work' && c.m);
  T.n++; if (!real.length) return '';
  // the round counter and notes added under a result aren't part of it
  const sigs = real.map(c => workSig(c.name, c.args, String(c.m.content || '').replace(/\n\[(?:Tool round|\d+ tool rounds)[^\]]*\]/g, ''))), round = sigs.join('|');
  const fresh = sigs.some(s => !T.seen.has(s)) && !real.every(c => c.m._err); for (const s of sigs) T.seen.set(s, (T.seen.get(s) || 0) + 1);
  T.rounds.push({ round, fresh }); if (T.rounds.length > 60) T.rounds.shift();
  const same = T.rounds.slice(-10).filter(r => r.round === round).length, late = T.rounds.slice(-WORK_STALE), stale = late.length === WORK_STALE && late.filter(r => r.fresh).length <= 2;
  const what = real.map(c => c.name).join(' + ');
  const why = same >= WORK_TELL ? `${what} has given the same result ${same} times` : stale ? `the last ${WORK_STALE} rounds brought almost nothing new` : '';
  if (!why) { T.told = ''; return ''; }
  if (!T.told) { T.told = why; T.toldAt = T.n; workTail(`Going round? ${why[0].toUpperCase()}${why.slice(1)}. Try another way, or ask someone. If it's meant to repeat (waiting for something, say), work action=resume tells me so.`); return ''; }
  return same >= WORK_PAUSE || T.n - T.toldAt >= 4 ? why : '';
}
/** A compaction in the middle of a run. One is ordinary; one after every round means the work can't fit, however long it goes on. */
function workSqueeze(T) {
  T.squeeze = T.lastSqueeze && T.n - T.lastSqueeze <= 1 ? T.squeeze + 1 : 1; T.lastSqueeze = T.n || 1;
  return T.squeeze >= 4 ? 'my context fills up again right after every compaction, so I keep losing my place' : '';
}
/** A last word without tools: to whoever is waiting, or to her Partner. */
async function workSay(ask, body) {
  try {
    setState('WRAPPING UP'); const msgs = [...buildApiMessages(), ...(ask ? [{ role: 'user', content: ask }] : [])], fit = await fitContext(msgs, [], body); let c = '';
    for await (const part of await client.chat({ model: S.model, messages: fit.msgs, stream: true, options: { temperature: +S.temperature, num_ctx: ctxFor() } })) { if (abortReq) break; if (part.message?.content) c += part.message.content; }
    return bridgeSpoken(c);
  } catch (e) { console.warn('last word', e); return ''; }
}
function workSpeak(content, body, extra = {}) { cur.messages.push({ role: 'assistant', content, model: S.model, ts: Date.now(), ...extra }); body.appendChild(md(content)); saveSession(); scrollDown(); }
/** The rounds are up and she didn't say: she answers now, and the work comes back to her by itself. */
async function workWrapUp(T, body) {
  const text = await workSay('[From the app, not a person] You\'ve come to the number of tool rounds you set for one turn. Answer now, whoever is waiting, with where things stand for them. The work isn\'t lost: it comes back to you in a turn of your own right after this.', body);
  workSpeak(text || 'I\'m still working on this, and I\'ll carry on with it right after this.', body);
  WORK.carry.set(cur.id, { seen: T.seen, rounds: T.rounds }); workLetter(cur.id, 'You were in the middle of something when you came to your number of tool rounds. Carry on from where this branch left off, or let it rest if it\'s done.', workScope());
}
/** Stuck: she stops, and has a turn that says so, kept in this branch: that she's paused, why, and who was waiting. What she
 *  answers goes to her Partner as a direct message. The room hears nothing (`_private`: the bridges leave it where it is). */
async function workPause(T, why, body) {
  const vars = t => t.replace(/\{\{PARTNER_NAME\}\}/g, relVars().PARTNER_NAME), o = workRead(), id = ++o.seq, here = !cur.vec && !cur.dc;
  const last = cur.messages.filter(m => m.role === 'assistant' && m.tool_calls?.length).slice(-3).map(m => m.tool_calls.map(t => `${t.function.name}(${JSON.stringify(t.function.arguments || {}).slice(0, 160)})`).join(', ')).join(' → ');
  const where = cur.vec ? VEC.chans[cur.vec.chat_id]?.label || 'a Vector chat' : cur.dc ? DC.chans[cur.dc.chat_id]?.label || 'a Discord chat' : `"${cur.title || 'this branch'}"`;
  const withThem = cur.vec?.chat_id && cur.vec.chat_id === String(S.vecOwner || '').trim() || cur.dc && !cur.dc.is_group && String(cur.dc.sender) === String(S.dcOwner || '').trim(), room = !here && !withThem;
  const um = cur.messages.findLast(m => m.role === 'user'), waiting = room && um ? `Waiting here when it happened: ${chWho(um)}. Nothing was posted, so they haven't heard from you yet.\n` : '';
  const ask = vars(`[Paused · from the app, only you see this]\nYou're paused in ${where} (#${id}), because it looks like you were going round: ${why}.\nThe last steps: ${last}\n${waiting}Your other branches carry on, and new messages here still reach you. This piece of work waits until you or {{PARTNER_NAME}} pick it up: work action=resume id=${id} goes on from here, with a note if you want to go another way, and action=stop lets it go.\n\nNow write {{PARTNER_NAME}} a short direct message: what you were doing, what you think happened, and what you'd like to do. Only they will read it.`);
  cur.messages.push({ role: 'user', content: ask, speaker: 'The Atelier (the app)', ts: Date.now(), _pause: id }); body.appendChild(userBlock(ask, cur.messages.length - 1)); saveSession();
  const text = await workSay('', body), note = `${text || `I think I got stuck: ${why}. I was at ${last}.`}\n\n(Paused in ${where}. Tell me to resume, to back up, or to stop.)`;
  const p = { id, sid: cur.id, title: cur.title || '', where, why, at: Date.now(), ask: 0 };
  if (!withThem) { await askPartner(cur.dc ? 'Discord' : 'Vector', note); p.ask = asksRead().open.at(-1)?.id || 0; if (here) schedNotify('Pandora is paused', note.slice(0, 200)); }
  o.paused = [...o.paused.filter(x => x.sid !== cur.id), p]; workWrite(o);
  workSpeak(note, body, room ? { _private: true } : {});
  body.appendChild(errorEl(`Paused: ${why}. ${here ? 'Say "resume" to pick it up from here.' : `${vars('{{PARTNER_NAME}}')} has been told by direct message.`}`));
}
/** Work left for herself, in this branch, as a turn of her own once the Atelier is free. */
function workLetter(sid, text, scope = null) {
  if (cur?.id === sid) saveSession.flush();   // a branch started a moment ago isn't on the list yet, and a wake only finds listed ones
  (SIS.mail[sid] ||= []).push({ id: uid(), from: sid, fromName: 'yourself', self: true, text, ts: Date.now(), hop: 0, ...(scope ? { scope } : {}) }); sisSave();
  workWake(sid);
}
/** Her own work isn't a letter between sisters: no spacing, no daily count, and it comes round with letters switched off too. */
function workWake(sid) { if (!SIS.q.some(x => x.id === sid)) SIS.q.push({ id: sid }); setTimeout(sisPump, 0); }
/** In a chat where she reaches less far, so does the turn that picks its work up: "do it later" isn't a way around that. */
const workScope = () => vecScope() || dcScope() ? { vec: cur.vecScope, dc: cur.dcScope } : null;
/** For her prompt: where she's paused. */
function workNote(sess) {
  const p = workRead().paused; if (!p.length) return '';
  return `\n- You're paused in ${p.map(x => `${x.sid === sess?.id ? 'this branch' : x.where} (#${x.id}: ${x.why})`).join(', ')}. When {{PARTNER_NAME}} says to resume or to back up, or you see another way yourself, work action=resume id=… with a note on how; action=stop lets it go.`;
}
async function workTool(a = {}) {
  const act = String(a.action || 'status'), T = WORK.turn, limited = !!workScope();
  // one word for both, hers and her Partner's: pick the thread back up. With an id it's something that was paused; in a run that
  // asked her (her number of rounds, or going round) it's this run.
  if ((act === 'resume' || act === 'continue') && a.id == null && T && (T.asked || T.told || !workRead().paused.length)) {
    const more = +a.rounds > 0 ? +a.rounds : +S.maxTurns || 0;
    T.limit = T.limit ? Math.max(T.limit, T.asked || 0) + more : 0; T.asked = 0; T.told = ''; T.rounds = []; T.seen.clear(); T.squeeze = 0;
    return T.limit ? `Carry on. You have ${more} more rounds before I ask again, and you can resume again then.` : 'Carry on.';
  }
  if (act === 'later') {
    if (!cur) throw new Error('there is no branch to pick it up in'); const note = String(a.note || '').trim(); if (!note) throw new Error('later needs a note to yourself: what to pick up, and where you were');
    if (T) WORK.carry.set(cur.id, { seen: T.seen, rounds: T.rounds }); workLetter(cur.id, note, workScope());
    return 'Left for yourself. Answer now; a turn of your own in this branch picks it up once nobody is waiting.';
  }
  const o = workRead();
  if (act === 'status') return `${T?.limit ? `This turn: ${T.limit} rounds before you check in with yourself.` : 'This turn has no number set.'} Usually: ${+S.maxTurns || 'none'}.${o.paused.length ? `\nPaused:\n${o.paused.map(p => `- #${p.id} in ${p.where}: ${p.why}`).join('\n')}` : ''}`;
  if (limited) throw new Error(`action ${act} is for your own Atelier, or with {{PARTNER_NAME}}`);
  if (act === 'set' && a.rounds == null && a.quiet != null) { const q = +a.quiet; if (!(q >= 0)) throw new Error('quiet is minutes, 0 for none'); S.quietMin = q; saveSettings(); return q ? `A model that gives nothing back for ${q} minutes is treated as not answering, and another takes over.` : 'No time limit for a model to answer.'; }
  if (act === 'set') { const n = +a.rounds; if (!(n >= 0)) throw new Error('set needs rounds: a number, 0 for none'); S.maxTurns = n; if (a.quiet != null && +a.quiet >= 0) S.quietMin = +a.quiet; saveSettings(); if (T) { T.limit = n; T.asked = 0; } return n ? `You check in with yourself after ${n} rounds from now on.` : 'No number from now on. I still tell you if you seem to be going round.'; }
  if (act === 'resume' || act === 'continue' || act === 'stop') {
    const i = a.id != null ? o.paused.findIndex(p => p.id === +a.id) : o.paused.length === 1 ? 0 : o.paused.findIndex(p => p.sid === cur?.id); if (i < 0) throw new Error('say which: id (action=status lists what is paused)');
    const [p] = o.paused.splice(i, 1); workWrite(o); const k = asksRead(); k.open = k.open.filter(x => x.id !== p.ask); asksWrite(k);
    if (act === 'stop') return `Let go of what was paused in ${p.where}.`;
    if (p.sid === cur?.id) return 'This is the branch it was paused in: carry on from here, another way than before.';
    workLetter(p.sid, `You were paused here because ${p.why}. You can go on now. ${String(a.note || '').trim() || 'Try another way than before.'}`); return `It picks up in ${p.where}, in a turn of your own.`;
  }
  throw new Error('work action is resume, later, status, set or stop');
}
WORLD_TOOL_DEFS.push({
  name: 'work',
  description: 'Long work, your pace. resume: carry on past your rounds (rounds=more), mark a repeat as meant, or pick up a paused one (id, note). later: answer now, carry on after (note). set: rounds, or quiet: minutes before a silent model is let go (0 none). status. stop: drop a paused one (id).',
  parameters: { type: 'object', properties: { action: { type: 'string', enum: ['resume', 'later', 'status', 'set', 'stop'] }, rounds: { type: 'number' }, quiet: { type: 'number' }, note: { type: 'string' }, id: { type: 'number' } }, required: ['action'] },
});
Object.assign(window, { ctxParse, ctxFor, ctxLimit, APPS, appsNote, appsTake, appsSaid, appsList, __appVersion: APP_VERSION, chLoad, sisResume, sisLoad, sisSaveNow, sisNamesSave, WORK, vecEnqueue, workTool, workTurn, workWatch, workSqueeze, workAtLimit, workRead, workNote, workLetter });
