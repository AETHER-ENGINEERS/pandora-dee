/* =====================================================================
   SEASIDE ROOM: she hears PDA SEASIDE's open room as it happens.
   With SEASIDE set up for her (SEASIDE_TOKEN in Config → Secrets; see seaside_bridge.js), the Atelier keeps one
   request waiting on SEASIDE's /v1/wait. The moment someone says something in the room (Dee, Jade, her Partner, any
   character), or a bridge message waits for her character there, the answer comes back and she has a turn in her own
   chat, "🌊 SEASIDE room". What she answers there is spoken into the room as her character. NO_REPLY lets it be.
   Her own words never wake her. Nobody has to tell her to "check the room".
   Switch: Config → Connect → PDA SEASIDE → "Hear SEASIDE's room as it happens" (S.seasideHear, on).
   ===================================================================== */
const ROOM = { on: false, busy: false, q: [], waiting: 0, after: 0, error: '', last: 0 };

const seasideHearing = () => S.seasideHear !== false && typeof seasideOn === 'function' && seasideOn();

/** The waiting loop: one /v1/wait at a time, for as long as hearing is on. */
async function seasideRoomLoop() {
  if (ROOM.on) return; ROOM.on = true;
  ROOM.after = ls.get('seasideAfter', 0) || Date.now();
  try {
    while (seasideHearing()) {
      try {
        const j = await seasideCall('/v1/wait', { as: seasideCfg().char, after: ROOM.after, timeout: 290 }, 300);
        ROOM.error = ''; ROOM.last = Date.now();
        const msgs = j.messages || [];
        if (msgs.length) { ROOM.after = Math.max(ROOM.after, ...msgs.map(m => +m.at || 0)); ls.set('seasideAfter', ROOM.after); }
        if (msgs.length || (j.waiting && j.waiting !== ROOM.waiting)) { ROOM.q.push({ msgs, waiting: j.waiting || 0, room: j.session, here: j.in_room }); seasideRoomPump(); }
        ROOM.waiting = j.waiting || 0;
        // nothing new: the wait ran out, ask again; something new: give her turn a moment before waiting again
        if (msgs.length) await new Promise(r => setTimeout(r, 400));
      } catch (e) {
        ROOM.error = String(e.message || e).slice(0, 200);
        await new Promise(r => setTimeout(r, e.status === 404 ? 120e3 : 30e3));   // SEASIDE closed, or this SEASIDE has no /v1/wait yet
      }
      seasideRoomStatus();
    }
  } finally { ROOM.on = false; seasideRoomStatus(); }
}

const seasideRoomBusy = () => running || compacting || (typeof humanTurn !== 'undefined' && humanTurn) || (typeof queue !== 'undefined' && queue.length)
  || (typeof XWAKE !== 'undefined' && XWAKE.busy) || (typeof VEC !== 'undefined' && VEC.busy) || (typeof DC !== 'undefined' && DC.busy) || (typeof SIS !== 'undefined' && SIS.busy);

async function seasideRoomPump() {
  if (ROOM.busy || !ROOM.q.length) return;
  if (seasideRoomBusy()) { setTimeout(seasideRoomPump, 1500); return; }
  ROOM.busy = true;
  // everything said while she was busy is one turn: read as one conversation
  const batch = ROOM.q.splice(0);
  try { await seasideRoomTurn(batch); }
  catch (e) { console.warn('seaside room', e); }
  finally { ROOM.busy = false; if (ROOM.q.length) setTimeout(seasideRoomPump, 300); }
}

async function seasideRoomTurn(batch) {
  if (!S.model) return;
  const msgs = batch.flatMap(b => b.msgs), waiting = batch.at(-1).waiting, room = batch.at(-1).room;
  if (!msgs.length && !waiting) return;
  const prevCur = cur, screen = document.body.dataset.screen || 'chat';
  const sid = ls.get('seasideSession', null);
  if (sid && sessions.some(x => x.id === sid)) { if (cur?.id !== sid) await openSession(sid); }
  else { newSession(); cur.title = '🌊 SEASIDE room'; cur._named = true; ls.set('seasideSession', cur.id); }
  const name = seasideCfg().char;
  const lines = msgs.map(m => `${m.name || m.who || (m.role === 'user' ? 'Someone' : 'A character')}${m.source && m.source !== 'desk' ? ` (from ${m.source})` : ''}: ${m.text || ''}`);
  const display = `[SEASIDE · ${room?.title ? `the room "${room.title}"` : 'the open room'}]\n${lines.join('\n\n')}${waiting ? `\n\n(${waiting} bridge message${waiting === 1 ? '' : 's'} wait${waiting === 1 ? 's' : ''} for you there: seaside action=inbox.)` : ''}`;
  const extra = `(You are in SEASIDE's room as your character, among the others there. Your plain-text answer is spoken in the room as you; answer NO_REPLY to let it be. The seaside tool does the rest: speak, picture, song, self.)`;
  const before = cur.messages.length, sess = cur;
  try {
    await send(display, { speaker: 'PDA SEASIDE (the room)', extra });
    if (cur !== sess) return;
    const fresh = sess.messages.slice(before);
    // she already spoke with the tool this turn: that was her answer
    if (fresh.some(m => m.role === 'tool' && m.tool_name === 'seaside' && /"said": true/.test(String(m.content)))) return;
    const last = bridgeFinal(fresh);
    const text = last && !last._private ? bridgeSpoken(last.content) : '';
    const hush = bridgeQuiet(text); if (hush.quiet) { quietNote('SEASIDE room', hush.note); return; }
    if (text) await seasideCall('/v1/speak', { as: name, text }, 30).catch(e => toast(`SEASIDE: couldn't say it in the room (${esc(e.message)})`, 'err'));
  } finally {
    await restoreChat(prevCur);
    if (document.body.dataset.screen !== screen) setTab(screen);
  }
}

function seasideRoomStatus() {
  const el = document.getElementById('seasideHearStatus'); if (!el) return;
  el.textContent = !seasideOn() ? 'Save SEASIDE_TOKEN in Config → Tools → Secrets to set her up there.'
    : S.seasideHear === false ? 'Off.'
    : ROOM.error ? `Waiting to reach SEASIDE: ${ROOM.error}`
    : ROOM.on ? `Listening to the room${ROOM.last ? ` (last heard from SEASIDE ${new Date(ROOM.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : ''}.` : 'Starting…';
}

// start once the app is up, and again whenever the token or the switch changes (checked each minute)
setTimeout(() => { if (seasideHearing()) seasideRoomLoop(); }, 6000);
setInterval(() => { if (!ROOM.on && seasideHearing()) seasideRoomLoop(); }, 60e3);

Object.assign(window, { ROOM, seasideRoomLoop, seasideRoomPump, seasideRoomTurn });
