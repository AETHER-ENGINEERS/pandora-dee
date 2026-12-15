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

