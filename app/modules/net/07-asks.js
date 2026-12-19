/* =====================================================================
   ASKING HER PARTNER (their words, 2026-12-19: "DM me … right away, the first time it happens, and then maybe daily or a
   few times a day if it needs a faster decision", "the same way a person looking for advice asks a friend or peer")
   notify_partner with question=true sends her own words as a direct message and remembers them in /Pandora/Asks.json, so
   they're in her backups. Until it's settled it comes up again once a day (every six hours if it's soon), a week at most.
   What only ever went into an inbox note is mentioned too, since those are easy to miss.
   ===================================================================== */
const ASKS = '/Pandora/Asks.json', ASK_DAY = 24 * 3600e3, ASK_SOON = 6 * 3600e3, ASK_TIMES = 7, ASK_INBOX_TIMES = 3;
function asksRead() {
  try { const o = JSON.parse(vfs.read(ASKS)); return { seq: +o.seq || 0, open: Array.isArray(o.open) ? o.open : [], inbox: o.inbox || {}, inboxAt: +o.inboxAt || 0 }; }
  catch { return { seq: 0, open: [], inbox: {}, inboxAt: 0 }; }
}
const asksWrite = o => vfs.write(ASKS, JSON.stringify(o, null, 1), { mkdirs: true });
/** A direct message to her Partner: where the question came up, or on the other messenger if that one isn't connected. */
async function askTell(on, text, urgent) {
  const ways = { Vector: () => S.vecOn && VEC.client && vecTellPartner(text, urgent), Discord: () => S.dcOn && DC.connected && dcTellPartner(text, urgent) };
  for (const w of on === 'Discord' ? ['Discord', 'Vector'] : ['Vector', 'Discord']) if (await ways[w]()) return w;
  return '';
}
async function askPartner(on, text, soon) {
  const o = asksRead(), a = { id: ++o.seq, text: text.slice(0, 2000), on, soon: !!soon, at: Date.now(), last: 0, times: 0 };
  const went = await askTell(on, text, false); if (went) { a.last = Date.now(); a.times = 1; }
  o.open.push(a); asksWrite(o);
  return went ? `Sent to {{PARTNER_NAME}} as a direct message on ${went} (question #${a.id}). If they're busy it comes up again ${soon ? 'in a few hours' : 'tomorrow'}; once they've answered, action=settled id=${a.id}.`
    : `Kept as question #${a.id}: {{PARTNER_NAME}} can't be reached by direct message right now, so it goes out when they can.`;
}
/** notify_partner's other actions: what's still open between them, and what's been settled. */
function asksTool(a) {
  if (vecScope() || dcScope()) throw new Error('that is between you and {{PARTNER_NAME}}: look at it in your own Atelier or with them');
  const o = asksRead();
  if (a.action === 'settled') { const i = o.open.findIndex(x => x.id === +a.id); if (i < 0) throw new Error(`there's no open question #${a.id}`); const [x] = o.open.splice(i, 1); asksWrite(o); return `Settled: "${x.text.slice(0, 120)}"`; }
  return o.open.length ? o.open.map(x => `#${x.id} (${new Date(x.at).toLocaleDateString()}): ${x.text}`).join('\n') : 'Nothing is open between you.';
}
/** Said under her Partner's own direct messages, while something is open, so an answer is recognised as one. */
function askNote() {
  const open = asksRead().open; if (!open.length) return '';
  return `\n(Still open between you: ${open.slice(-5).map(x => `#${x.id} "${x.text.replace(/\s+/g, ' ').slice(0, 160)}"`).join('; ')}. If this answers one, mark it with notify_partner action=settled id=…)`;
}
const askInboxOpen = () => [VEC_INBOX, DC_INBOX].filter(p => vfs.isFile(p)).flatMap(p => vfs.read(p).split('\n')).filter(l => /^- \[ \] /.test(l) && !/also sent at once|not heard:/.test(l)).map(l => l.slice(6).replace(/\*\*/g, '').slice(0, 260));
let askAt = 0, askGoing = false;
/** Called with every look at the messengers; does something at most once a minute. */
async function asksTick(now = Date.now()) {
  if (askGoing || now - askAt < 60000) return; askAt = now; askGoing = true;
  try {
    const o = asksRead(), due = o.open.filter(a => a.times < ASK_TIMES && now - a.last >= (a.times ? (a.soon ? ASK_SOON : ASK_DAY) : 0));
    let inbox = [];
    if (!o.inboxAt) { const any = askInboxOpen().length; if (any) { o.inboxAt = now - ASK_DAY + 3600e3; asksWrite(o); } }   // an inbox from before: an hour to settle in first
    else if (now - o.inboxAt >= ASK_DAY) inbox = askInboxOpen().filter(l => (o.inbox[l] || 0) < ASK_INBOX_TIMES);
    if (!due.length && !inbox.length) return;
    const first = due.filter(a => !a.times), again = due.filter(a => a.times);
    const parts = [...first.map(a => a.text)];
    if (again.length) parts.push(`Still on my mind, whenever you have a moment:\n${again.map(a => `- ${a.text}`).join('\n')}`);
    if (inbox.length) parts.push(`Also waiting in your inbox${inbox.length > 3 ? ` (${inbox.length}, the latest three here)` : ''}:\n${inbox.slice(-3).map(l => `- ${l}`).join('\n')}`);
    if (!(await askTell((due[0] || {}).on || 'Vector', parts.join('\n\n'), false))) return;
    const p = asksRead();   // read again: she may have settled or asked something meanwhile
    for (const a of p.open) if (due.some(d => d.id === a.id)) { a.last = now; a.times++; }
    if (inbox.length) { p.inboxAt = now; p.inbox = Object.fromEntries(askInboxOpen().map(l => [l, (p.inbox[l] || 0) + (inbox.includes(l) ? 1 : 0)])); }
    asksWrite(p);
  } catch (e) { console.warn('asking {{PARTNER_NAME}}', e); } finally { askGoing = false; }
}
