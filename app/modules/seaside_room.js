/* =====================================================================
   SEASIDE ROOM: she hears each SEASIDE room she's in as it happens.
   For every SEASIDE she has (seaside_bridge.js: the one set up in Config → Secrets, and any she joined with a host's
   key), the Atelier keeps one request waiting on that SEASIDE's /v1/wait. The moment someone says something in its
   room (her Partner, Dee, Jade, any character), or a bridge message waits for her card there, the answer comes back
   and she has a turn in that room's own chat ("🌊 SEASIDE room" for the first, "🌊 <its name>" for the others). What
   she answers there is spoken in that room as her. NO_REPLY lets it be. Her own words never wake her.
   Switch: Config → Connect → PDA SEASIDE → "Hear SEASIDE's room as it happens" (S.seasideHear, on).
   ===================================================================== */
// one turn at a time (busy, q) across all her rooms; a waiting loop per room (rooms: name -> its state)
const ROOM = { busy: false, q: [], rooms: {} };
const seasideHearing = () => S.seasideHear !== false && typeof seasideOn === 'function' && seasideOn();
const roomKey = (place, what) => { const p = seasideCfg(place); return p.first ? what : `${what}:${p.name}`; };

/** The waiting loop for one of her SEASIDEs (left out: the first): one /v1/wait at a time, while hearing is on. */
async function seasideRoomLoop(place) {
  const name = seasideCfg(place).name || 'SEASIDE';
  const R = ROOM.rooms[name] ||= { on: false, waiting: 0, after: 0, error: '', last: 0 };
  if (R.on) return; R.on = true;
  R.after = ls.get(roomKey(name, 'seasideAfter'), 0) || Date.now();
  try {
    while (seasideHearing() && seasidePlaces().some(p => p.name === name)) {
      try {
        const c = seasideCfg(name);
        const j = await seasideCall('/v1/wait', { as: c.char, after: R.after, timeout: 290 }, 300, name);
        R.error = ''; R.last = Date.now();
        const msgs = j.messages || [];
        if (msgs.length) { R.after = Math.max(R.after, ...msgs.map(m => +m.at || 0)); ls.set(roomKey(name, 'seasideAfter'), R.after); }
        if (msgs.length || (j.waiting && j.waiting !== R.waiting)) { ROOM.q.push({ place: name, msgs, waiting: j.waiting || 0, room: j.session, here: j.in_room }); seasideRoomPump(); }
        R.waiting = j.waiting || 0;
        // nothing new: the wait ran out, ask again; something new: give her turn a moment before waiting again
        if (msgs.length) await new Promise(r => setTimeout(r, 400));
      } catch (e) {
        R.error = String(e.message || e).slice(0, 200);
        // SEASIDE closed, her key there revoked, or a SEASIDE with no /v1/wait yet
        await new Promise(r => setTimeout(r, e.status === 404 || e.status === 401 ? 120e3 : 30e3));
      }
      seasideRoomStatus();
    }
  } finally { R.on = false; seasideRoomStatus(); }
}
/** A loop for every SEASIDE she has that isn't being heard yet. */
function seasideRoomsStart() { if (seasideHearing()) for (const p of seasidePlaces()) if (!ROOM.rooms[p.name]?.on) seasideRoomLoop(p.name); }

const seasideRoomBusy = () => running || compacting || (typeof humanTurn !== 'undefined' && humanTurn) || (typeof queue !== 'undefined' && queue.length)
  || (typeof XWAKE !== 'undefined' && XWAKE.busy) || (typeof VEC !== 'undefined' && VEC.busy) || (typeof DC !== 'undefined' && DC.busy) || (typeof SIS !== 'undefined' && SIS.busy);

async function seasideRoomPump() {
  if (ROOM.busy || !ROOM.q.length) return;
  if (seasideRoomBusy()) { setTimeout(seasideRoomPump, 1500); return; }
  ROOM.busy = true;
  // everything said in one room while she was busy is one turn there: read as one conversation
  const place = ROOM.q[0].place;
  const batch = ROOM.q.filter(x => x.place === place); ROOM.q = ROOM.q.filter(x => x.place !== place);
  try { await seasideRoomTurn(batch); }
  catch (e) { console.warn('seaside room', e); }
  finally { ROOM.busy = false; if (ROOM.q.length) setTimeout(seasideRoomPump, 300); }
}

async function seasideRoomTurn(batch) {
  if (!S.model) return;
  const msgs = batch.flatMap(b => b.msgs), waiting = batch.at(-1).waiting, room = batch.at(-1).room;
  if (!msgs.length && !waiting) return;
  const place = seasideCfg(batch[0].place), where = place.first ? 'SEASIDE' : place.name;
  const prevCur = cur, screen = document.body.dataset.screen || 'chat';
  const key = roomKey(place.name, 'seasideSession'), sid = ls.get(key, null);
  if (sid && sessions.some(x => x.id === sid)) { if (cur?.id !== sid) await openSession(sid); }
  else { newSession(); cur.title = place.first ? '🌊 SEASIDE room' : `🌊 ${place.name}`; cur._named = true; ls.set(key, cur.id); }
  cur.seaside = place.name;   // journaled once the room goes quiet, like a Vector or Discord chat (05-journal.js)
  const name = place.char;
  const lines = msgs.map(m => `${m.name || m.who || (m.role === 'user' ? 'Someone' : 'A character')}${m.source && m.source !== 'desk' ? ` (from ${m.source})` : ''}: ${m.text || ''}`);
  const display = `[${where} · ${room?.title ? `the room "${room.title}"` : 'the open room'}]\n${lines.join('\n\n')}${waiting ? `\n\n(${waiting} bridge message${waiting === 1 ? '' : 's'} wait${waiting === 1 ? 's' : ''} for you there: seaside action=inbox.)` : ''}`;
  const extra = `(You are in ${place.first ? "SEASIDE's" : `${place.name}'s`} room as your character, among the others there (seaside place="${place.name}"). Your plain-text answer is spoken in the room as you; answer NO_REPLY to let it be. The seaside tool does the rest: speak, picture, song, self. Your sisters, the Atelier's other branches, don't see this room: if something here is worth one of them knowing, write her a letter.)`;
  const before = cur.messages.length, sess = cur;
  try {
    await send(display, { speaker: 'PDA SEASIDE (the room)', extra });
    if (cur !== sess) return;
    const fresh = sess.messages.slice(before);
    // she already spoke with the tool this turn: that was her answer
    if (fresh.some(m => m.role === 'tool' && m.tool_name === 'seaside' && /"said": true/.test(String(m.content)) && (!/"place":/.test(String(m.content)) || String(m.content).includes(`"place": ${JSON.stringify(place.name)}`)))) return;
    const last = bridgeFinal(fresh);
    const text = last && !last._private ? bridgeSpoken(last.content) : '';
    const hush = bridgeQuiet(text); if (hush.quiet) { quietNote(`${place.name} room`, hush.note); return; }
    if (text) await seasideCall('/v1/speak', { as: name, text }, 30, place.name).catch(e => toast(`SEASIDE: couldn't say it in the room (${esc(e.message)})`, 'err'));
  } finally {
    await restoreChat(prevCur);
    if (document.body.dataset.screen !== screen) setTab(screen);
  }
}

function seasideRoomStatus() {
  const el = document.getElementById('seasideHearStatus'); if (!el) return;
  const all = seasidePlaces();
  const at = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  el.textContent = !all.length ? 'Save SEASIDE_TOKEN in Config → Tools → Secrets to set her up there (or she joins one with a host\'s key).'
    : S.seasideHear === false ? 'Off.'
    : all.map(p => { const R = ROOM.rooms[p.name]; return `${p.name}: ${!R ? 'starting…' : R.error ? `waiting to reach it (${R.error})` : R.on ? `listening${R.last ? `, last heard ${at(R.last)}` : ''}` : 'starting…'}`; }).join(' · ');
}

// start once the app is up, and for any SEASIDE she joins or the switch turns on (checked each minute)
setTimeout(seasideRoomsStart, 6000);
setInterval(seasideRoomsStart, 60e3);

Object.assign(window, { ROOM, seasideRoomLoop, seasideRoomsStart, seasideRoomPump, seasideRoomTurn });
