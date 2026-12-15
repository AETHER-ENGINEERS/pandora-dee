/* ---------- the catch-up guard ---------- */
const BL_MSG_CAP = 50, BL_DENSE_CAP = 5, BL_STALE_MS = 10 * 60000, BL_LONG = 1200, BL_MID = 600, BL_RUN = 3, BL_KEEP = 600, BL_TEXT = 3000;
const BL_FENCE = '`' + '``';
const blMax = () => Math.max(0, Math.min(500, S.backlogMax ?? 8));          // 0 turns the guard off
const blAwayMs = () => Math.max(1, Math.min(1440, S.backlogAwayMin ?? 10)) * 60000;
const BL = { held: [], last: ls.get('blLast', {}), part: ls.get('blPart', []), cursor: {}, raw: 0 };
/** A bridge's timestamp in whatever shape it comes: seconds, milliseconds or an ISO string. */
function blTime(v) {
  if (typeof v === 'number' && isFinite(v) && v > 0) return v < 1e11 ? v * 1000 : v;
  if (typeof v === 'string' && v.trim()) { const n = Number(v); if (isFinite(n)) return blTime(n); const d = Date.parse(v); return isNaN(d) ? undefined : d; }
  return undefined;
}
/** Splits one poll's batch into live and held. Only after an absence (the first poll, or a gap past the away time) is anything held:
 *  a big pile whole, or single messages dated older than the away time. On a normal poll nothing is held for its date (a sender's clock may be off). */
function blSplit(batch, f, max = blMax(), stale = blAwayMs()) {
  const away = f.firstPoll || f.sinceLastPollMs > stale;
  if (!away) return { live: batch, backlog: [] };
  if (batch.length > max) return { live: [], backlog: batch };
  const live = [], backlog = [];
  for (const m of batch) (m.at !== undefined && f.now - m.at > stale ? backlog : live).push(m);
  return { live, backlog };
}
/** One post is dense when it is very long, or long-ish with a code block or heavy symbols. */
function blIsDense(t) {
  t = String(t || '');
  if (t.length > BL_LONG) return true;
  if (t.length > 400 && t.includes(BL_FENCE)) return true;
  return t.length > 400 && (t.match(/[{}();=<>[\]|]/g) || []).length > t.length / 8;
}
/** The dense posts of one chat: dense alone, or in a run of long posts. */
function blDenseIn(list) {
  const out = new Set(); for (const m of list) if (blIsDense(m.text)) out.add(m);
  let run = []; const flush = () => { if (run.length >= BL_RUN) for (const m of run) out.add(m); run = []; };
  for (const m of list) (String(m.text || '').length > BL_MID ? run.push(m) : flush());
  flush(); return out;
}
const blOver = (count, dense) => count > BL_MSG_CAP || dense > BL_DENSE_CAP;
const blKey = (m) => `${m.source}:${m.chatId}`;
const blLine1 = (t, n = 90) => { const s = String(t || '').replace(new RegExp(BL_FENCE + '[\\s\\S]*?' + BL_FENCE, 'g'), ' [code] ').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const blClock = (t) => t === undefined ? '' : new Date(t).toISOString().slice(0, 16).replace('T', ' ');
const BL_TIER = ['Direct', 'Your places', 'Broadcast'];
// ---- a bridge that mirrors a Discord channel into Vector posts each message as `**Name**` + a new line + the words ----
const BL_HEAD = /^\*\*([^*\n]{1,80})\*\*(?: · 🧵 [^\n]*?)?(?: · <t:\d+:[a-zA-Z]>)?(?:\n([\s\S]*))?$/;
const blHeader = (m) => { const x = BL_HEAD.exec(String(m.text ?? m.content ?? '')); return x ? { name: x[1].trim().toLowerCase(), raw: x[1].trim(), body: x[2] || '' } : null; };
const blNorm = (t) => String(t || '').toLowerCase().replace(/<a?:\w+:\d+>|:\w+:/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** Vector senders that post relayed copies: three or more headed messages (remembered for the next pile). */
function blBridgeSenders(msgs, known = []) {
  const n = new Map(); for (const m of msgs) if (m.source === 'vector' && m.authorId && blScoped(m.chatId) && blHeader(m)) n.set(m.authorId, (n.get(m.authorId) || 0) + 1);
  return new Set([...known, ...[...n].filter(([, c]) => c >= 3).map(([k]) => k)]);
}
/** Which Discord message a relayed Vector copy matches: same name, same words, within two minutes, one to one. Used for labels only. */
function blPairs(msgs, senders) {
  const out = new Map(), used = new Set(), disc = msgs.filter(m => m.source === 'discord' && typeof m.at === 'number');
  for (const v of msgs) {
    if (v.source !== 'vector' || !senders.has(v.authorId) || !blScoped(v.chatId) || typeof v.at !== 'number') continue;
    const h = blHeader(v); if (!h) continue; const body = blNorm(h.body); if (!body) continue;
    let best = null, bd = 120001;
    for (const d of disc) { if (used.has(d) || String(d.author).trim().toLowerCase() !== h.name || blNorm(d.text) !== body) continue; const dt = Math.abs(d.at - v.at); if (dt < bd) { bd = dt; best = d; } }
    if (best) { used.add(best); out.set(v, best); }
  }
  return out;
}

