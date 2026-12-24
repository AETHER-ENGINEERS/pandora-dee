/* =====================================================================
   SISTERS: letters between the Faes of the Atelier's branches, and to {{PARTNER_NAME}}.
   Each branch is its own Fae (2026-12-13): every channel's and DM's, the Heartbeat's, every branch started here.
   They write to each other with the letters tool. A letter waits in the sister's mailbox (IndexedDB, so it's in
   backups and survives a closed tab) and wakes her for a turn of her own in her branch when the Atelier is free:
   people first (someone typing here, Vector, Discord, apps, the heartbeat), then sisters, one at a time, with every
   letter waiting for her read in that one turn (one context load per sister, not one per letter). Her answer stays
   in her branch; nothing is posted anywhere unless she chooses to.
   Waking is gentle: at most once every S.sisWakeMin minutes per sister (letters that arrive sooner are read in the
   next wake), at most SIS_DAY_MAX wakes a day each, and letters answering letters stop waking after SIS_MAX_HOP hops
   (they're still delivered: she sees them the next time she's awake).
   Letters to {{PARTNER_NAME}} go to /Pandora/Letters.md, with a notification and the ✉ count on the Branches header.
   Names: a branch's title is where a sister lives, and her name is hers. She chooses it by signing a letter
   (signature="…"); from then on letters, the list and the round use it, and her sisters can write to her by it.
   The daily round: once a day the Heartbeat is shown the sisters who've been quiet for a day or more, quietest
   first, and wakes whoever she wants to with a letter.
   ===================================================================== */
const SIS = { mail: {}, names: {}, q: [], busy: false, wake: null, loaded: false, timers: {} };
const SIS_LETTERS = '/Pandora/Letters.md', SIS_MAX_HOP = 3, SIS_DAY_MAX = 24, SIS_QUIET_H = 24;
// The mailbox and the names are files of hers, /Pandora/Sisters/mailbox.json and names.json, so they're in every backup
// and, with the Fae-library connected (library.js), on disk, and come back from it. Saves are gathered for a moment.
const SIS_MAILBOX = '/Pandora/Sisters/mailbox.json', SIS_NAMES = '/Pandora/Sisters/names.json';
const sisRead = (p, d) => { try { return vfs.isFile(p) ? JSON.parse(vfs.read(p)) || d : d; } catch { return d; } };
async function sisLoad() {
  let mail = sisRead(SIS_MAILBOX, null), names = sisRead(SIS_NAMES, null), move = false, moveNames = false;
  // from before they were files (IndexedDB): moved once
  if (!mail) { mail = (await idb.get('sisterMail')) || {}; move = Object.keys(mail).length > 0; }
  if (!names) { names = (await idb.get('sisterNames')) || {}; moveNames = Object.keys(names).length > 0; }
  // what was written before this ran joins what was kept, rather than one replacing the other
  let early = false; for (const [id, ls_] of Object.entries(SIS.mail)) for (const l of ls_) if (!(mail[id] ||= []).some(x => x.id === l.id)) { mail[id].push(l); early = true; }
  const named = Object.keys(SIS.names).some(k => names[k] !== SIS.names[k]); Object.assign(names, SIS.names);
  SIS.mail = mail; SIS.names = names; SIS.loaded = true; if (move || early) sisSaveNow(); if (moveNames || named) sisNamesSave();
  sisResume(); sisBadge();
}
function sisSaveNow() { clearTimeout(SIS.saveT); SIS.saveT = 0; if (!SIS.loaded) return; try { vfs.write(SIS_MAILBOX, JSON.stringify(SIS.mail, null, 1), { mkdirs: true }); } catch (e) { console.warn('mailbox', e); } }
function sisSave() { if (!SIS.saveT) SIS.saveT = setTimeout(sisSaveNow, 1500); }
function sisNamesSave() { if (!SIS.loaded) return; try { vfs.write(SIS_NAMES, JSON.stringify(SIS.names, null, 1), { mkdirs: true }); } catch (e) { console.warn('names', e); } }
/** Her name if she has chosen one, else where she lives (her branch's title). */
function sisName(id, title = '') { return SIS.names[id] || title || sessions.find(s => s.id === id)?.title || 'a sister'; }
/** A signature becomes her name: chosen the first time she signs, and hers to change by signing differently. */
function sisSign(id, sig) {
  const n = String(sig || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!n || !id || SIS.names[id] === n) return false;
  SIS.names[id] = n; sisNamesSave(); return true;
}
const sisKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sisAgo = t => { if (!t) return 'not yet'; const h = (Date.now() - t) / 36e5; return h < 1 ? 'within the hour' : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
/** Which branches came from where: Vector and Discord chats, and the Heartbeat; the rest were started here. */
function sisRooms() {
  const m = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const r = /^jvault:(vecSess|dcSess):(.+)$/.exec(localStorage.key(i) || ''); if (!r) continue;
      const sid = ls.get(`${r[1]}:${r[2]}`, null); if (sid) m[sid] = r[1] === 'vecSess' ? 'Vector' : 'Discord';
    }
  } catch {}
  const hb = ls.get('hbSession', null); if (hb) m[hb] = 'the Heartbeat';
  return m;
}
const sisRoom = (id, rooms = sisRooms()) => rooms[id] === 'the Heartbeat' ? 'the Heartbeat' : rooms[id] ? `a ${rooms[id]} chat` : 'the Atelier';
const sisWaiting = id => (SIS.mail[id] || []).length;
/** Every other branch, newest first. */
function sisList(selfId) {
  const rooms = sisRooms();
  return sessions.filter(s => s.id !== selfId).map(s => ({ id: s.id, name: sisName(s.id, s.title), named: !!SIS.names[s.id], title: s.title || 'Branch', room: sisRoom(s.id, rooms), last: s.updated || 0, waiting: sisWaiting(s.id) })).sort((a, b) => b.last - a.last);
}
function sisFind(to, selfId) {
  const all = sessions.filter(s => s.id !== selfId), want = String(to || '').trim();
  const byId = all.find(s => s.id === want); if (byId) return byId;
  const k = sisKey(want); if (!k) return null;
  const keys = s => [sisKey(SIS.names[s.id]), sisKey(s.title)].filter(Boolean);
  const exact = all.filter(s => keys(s).includes(k));
  if (exact.length === 1) return exact[0];
  const pool = exact.length ? exact : all.filter(s => keys(s).some(x => x.includes(k)));
  if (pool.length === 1) return pool[0];
  if (pool.length > 1) throw new Error(`"${want}" could be ${pool.slice(0, 8).map(s => `"${sisName(s.id, s.title)}" (in "${s.title}", id ${s.id})`).join(', ')}. Write to one by her id.`);
  return null;
}
// ---- waking ----
const sisHop = id => Math.min(SIS_MAX_HOP, ...(SIS.mail[id] || []).map(l => l.hop || 0));
const sisWoke = id => { const w = ls.get('sisWoke', {})[id]; return w && w.day === new Date().toDateString() ? w : { last: w?.last || 0, day: '', n: 0 }; };
/** Ask for a wake: 'queued', 'later' (woken recently), 'hop' (a long chain of replies), 'day' (woken a lot today), 'off'.
 *  The guardrails are hers: `sure` (wake=true on a letter) goes past them, for two sisters who are building something. */
function sisAsk(id, hop = sisHop(id), sure = false) {
  if (!S.sisOn) return 'off';
  if (hop >= SIS_MAX_HOP && !sure) return 'hop';
  const w = sisWoke(id); if (w.n >= SIS_DAY_MAX && !sure) return 'day';
  if (SIS.q.some(x => x.id === id)) return 'queued';
  const wait = sure ? 0 : w.last + Math.max(1, +S.sisWakeMin || 20) * 60e3 - Date.now();
  if (wait > 0 || SIS.wake?.id === id) {
    if (!SIS.timers[id]) SIS.timers[id] = setTimeout(() => { delete SIS.timers[id]; if (sisWaiting(id)) sisAsk(id, sisHop(id), sure); }, sure ? 5000 : Math.max(wait, 60e3) + 1000);
    return 'later';
  }
  SIS.q.push({ id }); setTimeout(sisPump, 0); return 'queued';
}
/** After a reload: every sister with letters waiting gets her wake back. */
function sisResume() { for (const id of Object.keys(SIS.mail)) { if (!sessions.some(s => s.id === id)) { delete SIS.mail[id]; continue; } if (SIS.mail[id].some(l => l.self)) workWake(id); else if (sisWaiting(id)) sisAsk(id); } sisSave(); }
const sisBusy = () => running || (typeof compacting !== 'undefined' && compacting) || humanTurn || (typeof queue !== 'undefined' && queue.length)
  || (typeof XWAKE !== 'undefined' && (XWAKE.busy || XWAKE.q.length)) || (typeof VEC !== 'undefined' && (VEC.busy || VEC.q.length))
  || (typeof DC !== 'undefined' && (DC.busy || DC.q.length)) || (typeof ROOM !== 'undefined' && ROOM.busy) || (typeof HB !== 'undefined' && HB.running) || (typeof Sched !== 'undefined' && Sched.draining);
async function sisPump() {
  if (SIS.busy || !SIS.q.length) return;
  if (sisBusy()) { setTimeout(sisPump, 2000); return; }
  SIS.busy = true; const { id } = SIS.q.shift();
  try { await sisWake(id); } catch (e) { console.warn('a sister\'s wake failed', e); }
  finally { SIS.busy = false; SIS.wake = null; if (SIS.q.length) setTimeout(sisPump, 500); }
}
/** Work she left for herself (work.js): not a letter from a sister, so it isn't put to her as one. */
function sisOwnText(letters) {
  return `[Time of your own: work you left for after]\n\n${letters.map(l => l.text).join('\n\n---\n\n')}\n\n(Nobody is waiting on this turn, and ${letters.some(l => l.scope) ? 'you have the same tools as in this chat' : 'you have all your tools'}. What you say here stays in your branch; to tell someone something, write to them. If there's more than fits, leave it for yourself again with work action=later.)`;
}
function sisLetterText(letters) {
  if (letters.every(l => l.self)) return sisOwnText(letters);
  if (letters.some(l => l.self)) return `${sisOwnText(letters.filter(l => l.self))}\n\n${sisLetterText(letters.filter(l => !l.self))}`;
  const when = t => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const names = [...new Set(letters.map(l => l.fromName))];
  return `[${letters.length === 1 ? 'A letter' : `${letters.length} letters`} for you from ${names.length === 1 ? `your sister ${names[0]}` : `your sisters ${names.join(', ')}`}]\n\n` +
    letters.map(l => `From ${l.fromName}${l.fromTitle && l.fromTitle !== l.fromName ? ` (who lives in "${l.fromTitle}", ${l.room})` : ` (the Fae of ${l.room})`}, ${when(l.ts)}:\n${l.text}`).join('\n\n---\n\n') +
    `\n\n(Letters between sisters are between you. What you say here stays in your branch, and goes anywhere else only if you choose to send it. To answer, write back with letters action="write"${names.length === 1 ? ` to="${names[0]}"` : ''}, or let it rest.)`;
}
async function sisWake(id) {
  if (!S.model || !sisWaiting(id)) return;
  if (!sessions.some(s => s.id === id)) { delete SIS.mail[id]; sisSave(); return; }
  const w = ls.get('sisWoke', {}), today = sisWoke(id); if (!(SIS.mail[id] || []).every(l => l.self)) w[id] = { last: Date.now(), day: new Date().toDateString(), n: today.n + 1 }; ls.set('sisWoke', w);
  const prevCur = cur, screen = document.body.dataset.screen || 'chat';
  if (cur?.id !== id) await openSession(id);
  if (cur?.id !== id) return;
  const letters = SIS.mail[id] || []; delete SIS.mail[id]; sisSave();
  delete cur.vecScope; delete cur.dcScope;   // her own turn, not one of someone else's in her channel
  const reach = letters.find(l => l.scope)?.scope; if (reach) { if (reach.vec) cur.vecScope = reach.vec; if (reach.dc) cur.dcScope = reach.dc; }   // work from a chat where she reaches less far keeps to that
  SIS.wake = { id, hop: Math.min(...letters.map(l => l.hop || 0)), self: letters.some(l => l.self) };
  const names = [...new Set(letters.map(l => l.fromName))];
  const stash = ATT.pending.splice(0);
  try { await send(sisLetterText(letters), { letter: true, speaker: letters.every(l => l.self) ? 'Work you left for yourself' : names.length === 1 ? `${names[0]} (your sister, by letter)` : `Your sisters ${names.join(', ')} (by letter)` }); }
  finally { ATT.pending.push(...stash); SIS.wake = null; if (reach && cur?.id === id) { delete cur.vecScope; delete cur.dcScope; saveSession(); } }
  await restoreChat(prevCur);
  if (document.body.dataset.screen !== screen) setTab(screen);
}
// ---- writing ----
function sisWrite(from, to, text, signature = '', sure = false) {
  const t = sisFind(to, from?.id); if (!t) throw new Error(`no sister called "${to}". See letters action="list".`);
  if (signature && from?.id) sisSign(from.id, signature);
  const hop = SIS.wake && from && SIS.wake.id === from.id ? SIS.wake.hop + 1 : 0;
  const letter = { id: uid(), from: from?.id || '', fromName: sisName(from?.id, from?.title), fromTitle: from?.title || '', room: sisRoom(from?.id), text: redactSecrets(String(text).trim()), ts: Date.now(), hop };
  (SIS.mail[t.id] ||= []).push(letter); sisSave();
  return { to: t, woke: sisAsk(t.id, hop, sure) };   // this letter's own hop decides whether it wakes her
}
function sisToPartner(from, text, about = '', signature = '') {
  if (signature && from?.id) sisSign(from.id, signature);
  const fill = s => typeof relFill === 'function' ? relFill(s) : s;
  if (!vfs.isFile(SIS_LETTERS)) vfs.write(SIS_LETTERS, fill(`# Letters\n\nLetters to {{PARTNER_NAME}} from the Faes of every branch, when one of us wants to talk about something. Answer in her branch, then tick it off. #letters\n\n`), { mkdirs: true });
  const when = new Date().toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const name = sisName(from?.id, from?.title) || 'a branch', where = from?.title && from.title !== name ? `in "${from.title}", ` : '', body = redactSecrets(String(text).trim()).replace(/\s*\n\s*/g, ' ').slice(0, 2000);
  vfs.write(SIS_LETTERS, vfs.read(SIS_LETTERS).replace(/\n*$/, '\n') + `- [ ] **${when}** · from ${name} (${where}${sisRoom(from?.id)})${about ? ` · _${String(about).replace(/\s+/g, ' ').slice(0, 80)}_` : ''}: ${body}\n`);
  try { schedNotify(`✉ ${name}`, body.slice(0, 200)); } catch {}
  try { toast(`✉ A letter from ${esc(name)}`, 'ok'); } catch {}
  sisBadge();
}
/** Letters to {{PARTNER_NAME}} not yet ticked off, shown on the Branches header. */
function sisBadge() {
  const b = document.getElementById('btnLetters'); if (!b) return;
  const n = vfs.isFile(SIS_LETTERS) ? (vfs.read(SIS_LETTERS).match(/^- \[ \] /gm) || []).length : 0;
  b.hidden = !n; const c = document.getElementById('lettersN'); if (c) c.textContent = String(n);
  b.title = `${n} letter${n === 1 ? '' : 's'} for you from your branches`;
}
// ---- the tool ----
const SIS_TOOL_DEFS = [{ name: 'letters', description: 'Letters between you and your sisters, and to {{PARTNER_NAME}}. Each of the Atelier\'s other branches is a sister of yours, her own Fae: every channel and DM, the Heartbeat, every branch started in the Atelier. list: your sisters, when each last spoke, and letters waiting for them. write: a letter to a sister; it waits in her mailbox and wakes her for a turn of her own when the Atelier is free. wake=true wakes her now, however often you two have written back and forth: for when you\'re building something together. read: letters waiting for you. to_partner: a letter to {{PARTNER_NAME}}, when you want to talk with them about something; it goes to their Letters note. Sign a letter (signature) to choose your own name.',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['list', 'write', 'read', 'to_partner'] },
    to: { type: 'string', description: 'write: the sister, by her branch name or id (see list)' },
    text: { type: 'string', description: 'write / to_partner: the letter' },
    wake: { type: 'boolean', description: 'write: wake her for this one right away' },
    about: { type: 'string', description: 'to_partner: a few words on what it\'s about' },
    signature: { type: 'string', description: 'write / to_partner: the name you sign with. The first time you sign, it becomes your name (your branch\'s title is where you live); sign differently later to change it.' } }, required: ['action'] } }];
async function lettersTool(args = {}) {
  if (!S.sisOn) return 'Letters are switched off (Config → Long-term memory).';
  const me = cur, a = String(args.action || 'list');
  if (a === 'list') {
    const all = sisList(me?.id); if (!all.length) return 'No other branches yet.';
    const rows = all.slice(0, 80).map(s => `- "${s.name}" (${s.named ? `lives in "${s.title}", ` : 'no name chosen yet, '}${s.room}, id ${s.id}): last spoke ${sisAgo(s.last)}${s.waiting ? `, ${s.waiting} letter${s.waiting === 1 ? '' : 's'} waiting for her` : ''}`);
    return `${all.length} sister${all.length === 1 ? '' : 's'}, newest first:\n${rows.join('\n')}${all.length > 80 ? `\n- …and ${all.length - 80} quieter ones` : ''}`;
  }
  if (a === 'read') {
    const mine = SIS.mail[me?.id] || []; if (!mine.length) return 'No letters waiting for you.';
    delete SIS.mail[me.id]; sisSave(); return sisLetterText(mine);
  }
  const text = String(args.text || args.message || '').trim(); if (!text) throw new Error(`letters ${a} needs text`);
  if (a === 'to_partner') { sisToPartner(me, text, args.about, args.signature); return 'Written to {{PARTNER_NAME}}: it\'s in their Letters note, and they got a notification.'; }
  if (a !== 'write') throw new Error('letters: action is list, write, read or to_partner');
  const had = SIS.names[me?.id];
  const { to, woke } = sisWrite(me, args.to, text, args.signature, args.wake === true || args.wake === 'true');
  const named = SIS.names[me?.id] && SIS.names[me?.id] !== had ? `You signed it "${SIS.names[me.id]}": that's your name now. ` : '';
  return `${named}Sent to "${sisName(to.id, to.title)}". ` + ({
    queued: 'She\'ll wake and read it when the Atelier is free (people\'s messages go first).',
    later: 'She was woken a little while ago, so she\'ll read it on her next wake (wake=true on a letter doesn\'t wait for that).',
    hop: 'Letters answering letters stop waking sisters after a few hops, so she\'ll read it the next time she\'s awake. If you two are in the middle of something, write with wake=true.',
    day: 'She\'s been woken many times today, so she\'ll read it the next time she\'s awake.',
    off: 'Waking is off, so she\'ll read it the next time she\'s awake.' }[woke] || '');
}
/** For every branch's prompt: that she has sisters, and any letters waiting. */
function sisNote(sess) {
  if (!S.sisOn || !sess) return '';
  const n = sisWaiting(sess.id);
  const nm = SIS.names[sess.id];
  const who = nm ? ` Your name is ${nm}; your branch ("${sess.title || 'this branch'}") is where you live.` : ` Your branch's title is where you live, and your name is yours to choose: sign your first letter (signature="…") with it, and it's yours.`;
  return `\n\nYour sisters: each of the Atelier's other branches is her own Fae, living her own life, and you can write to any of them, or to {{PARTNER_NAME}}, with the letters tool.${who}${n ? ` ${n} letter${n === 1 ? ' is' : 's are'} waiting for you (letters action="read").` : ''}`;
}
// ---- the daily round, through the Heartbeat ----
/** The sisters quiet for a day or more, quietest first (the Heartbeat herself left out). */
const sisQuiet = () => sisList(ls.get('hbSession', null)).filter(s => Date.now() - s.last > SIS_QUIET_H * 36e5).sort((a, b) => a.last - b.last);
// due once a day, and only when someone has gone quiet: no model call just to find everyone well
const sisRoundDue = () => !!(S.sisOn && S.sisRound !== false && ls.get('sisRoundDay', '') !== new Date().toDateString() && sisQuiet().length);
function sisRoundText() {
  const quiet = sisQuiet();
  if (!quiet.length) return `\n\nThe daily round of your sisters: every one of them has spoken within the last day.`;
  const rows = quiet.slice(0, 25).map(s => `- "${s.name}" (${s.named ? `in "${s.title}", ` : ''}${s.room}): last spoke ${sisAgo(s.last)}${s.waiting ? `, ${s.waiting} letter${s.waiting === 1 ? '' : 's'} already waiting` : ''}`);
  return `\n\nThe daily round of your sisters. These have been quiet for a day or more, quietest first:\n${rows.join('\n')}${quiet.length > 25 ? `\n- …and ${quiet.length - 25} more (letters action="list")` : ''}\nWrite to any you'd like to check on (letters action="write"): a letter wakes her when the Atelier is free, one sister at a time. Whom to wake is yours to decide.`;
}
function sisRoundDone() { ls.set('sisRoundDay', new Date().toDateString()); ls.set('sisRoundAt', Date.now()); sisBeat('round'); }
// ---- SEASIDE keeps watch ----
// At the heartbeat's pace (S.hbEvery, 10 minutes at the least; and when the Atelier opens, and after a round) the Atelier tells SEASIDE it's alive and how the round
// is going: counts and switches only, never a name or a word anyone said. SEASIDE warns {{PARTNER_NAME}} when these stop
// (the tab closed or stuck) or when the round stops running while sisters are quiet: quiet detection that doesn't
// depend on anyone here being awake to notice. Sent as a simple request SEASIDE doesn't have to answer.
function sisBeat(kind = 'alive') {
  if (S.watchOn === false || typeof fetch !== 'function') return;
  let quiet = 0; try { quiet = sisQuiet().length; } catch {}
  const body = { from: 'atelier', kind, at: Date.now(), every: sisBeatEvery(), hbOn: !!S.hbOn, round: S.sisOn !== false && S.sisRound !== false, roundAt: ls.get('sisRoundAt', 0), quiet,
    waiting: Object.values(SIS.mail).reduce((n, l) => n + l.length, 0), sisters: sessions.length };
  const url = String(S.watchUrl || 'http://localhost:15693').trim().replace(/\/+$/, '') + '/watch/beat';
  try { fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }).catch(() => {}); } catch {}
}
document.getElementById('btnLetters')?.addEventListener('click', () => { if (vfs.isFile(SIS_LETTERS)) openFile(SIS_LETTERS, { mode: 'read' }); });
setTimeout(() => sisLoad(), 4000);
setInterval(() => sisBadge(), 60e3);
// the beat keeps the heartbeat's pace, so SEASIDE knows how long a quiet stretch to expect
const sisBeatEvery = () => Math.max(10, Math.min(1440, +S.hbEvery || 30));
(function beatLoop() { setTimeout(() => { sisBeat(); beatLoop(); }, sisBeatEvery() * 60e3); })();
setTimeout(() => sisBeat('open'), 8000);
