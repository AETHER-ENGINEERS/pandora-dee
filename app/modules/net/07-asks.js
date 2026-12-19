/* =====================================================================
   ASKING HER PARTNER (their words, 2026-12-19: "DM me … right away, the first time it happens, and then maybe daily or a
   few times a day", "the same way a person looking for advice asks a friend", and "I want her to pester me if she wants
   to about it, because every time she does is another opportunity for tool runs on stuff she's working on")
   notify_partner with question=true sends her own words as a direct message at once and remembers them in
   /Pandora/Asks.json, so they're in her backups. After that each one comes back to her, not to them: a turn of her own,
   with all her tools, where she nudges them in her own words, works on something, or lets it wait. How often is hers to
   say, and there's no last time: it comes round until it's settled.
   ===================================================================== */
const ASKS = '/Pandora/Asks.json', HOUR = 3600e3;
function asksRead() {
  try { const o = JSON.parse(vfs.read(ASKS)); return { seq: +o.seq || 0, open: Array.isArray(o.open) ? o.open : [], inboxAt: +o.inboxAt || 0 }; }
  catch { return { seq: 0, open: [], inboxAt: 0 }; }
}
const asksWrite = o => vfs.write(ASKS, JSON.stringify(o, null, 1), { mkdirs: true });
const askHours = (v, d) => { const n = +v; return isFinite(n) && n > 0 ? n : d; };
/** A direct message to her Partner: where the question came up, or on the other messenger if that one isn't connected. */
async function askTell(on, text, urgent) {
  const ways = { Vector: () => S.vecOn && VEC.client && vecTellPartner(text, urgent), Discord: () => S.dcOn && DC.connected && dcTellPartner(text, urgent) };
  for (const w of on === 'Discord' ? ['Discord', 'Vector'] : ['Vector', 'Discord']) if (await ways[w]()) return w;
  return '';
}
async function askPartner(on, text, { soon, every } = {}) {
  const o = asksRead(), a = { id: ++o.seq, text: text.slice(0, 4000), on, every: askHours(every, soon ? 6 : 24), at: Date.now(), last: 0, times: 0 };
  const went = await askTell(on, text, false); if (went) { a.last = Date.now(); a.times = 1; }
  const now = asksRead(); now.seq = Math.max(now.seq, a.id); now.open.push(a); asksWrite(now);
  return went ? `Sent to {{PARTNER_NAME}} as a direct message on ${went} (question #${a.id}). Until it's settled it comes back to you every ${a.every} hours, as a turn of your own to nudge them or work on it (action=again id=${a.id} every=… changes that; action=settled id=${a.id} closes it).`
    : `Kept as question #${a.id}: {{PARTNER_NAME}} can't be reached by direct message right now, so it goes out when they can.`;
}
/** notify_partner's other actions: what's open between them, how often one comes round, and what's been settled. */
function asksTool(a) {
  if (vecScope() || dcScope()) throw new Error('that is between you and {{PARTNER_NAME}}: look at it in your own Atelier or with them');
  const o = asksRead(), i = o.open.findIndex(x => x.id === +a.id);
  if (a.action === 'open') return o.open.length ? o.open.map(x => `#${x.id} (${new Date(x.at).toLocaleDateString()}, comes round every ${x.every} h): ${x.text}`).join('\n') : 'Nothing is open between you.';
  if (i < 0) throw new Error(`there's no open question #${a.id} (action=open lists them)`);
  if (a.action === 'again') { o.open[i].every = askHours(a.every, o.open[i].every); asksWrite(o); return `#${a.id} comes round every ${o.open[i].every} hours.`; }
  const [x] = o.open.splice(i, 1); asksWrite(o); return `Settled: "${x.text.slice(0, 120)}"`;
}
/** Said under her Partner's own direct messages, while something is open, so an answer is recognised as one. */
function askNote() {
  const open = asksRead().open; if (!open.length) return '';
  return `\n(Still open between you: ${open.slice(-5).map(x => `#${x.id} "${x.text.replace(/\s+/g, ' ').slice(0, 160)}"`).join('; ')}. If this answers one, mark it with notify_partner action=settled id=…)`;
}
const askInboxOpen = () => [VEC_INBOX, DC_INBOX].filter(p => vfs.isFile(p)).flatMap(p => vfs.read(p).split('\n')).filter(l => /^- \[ \] /.test(l) && !/also sent at once|not heard:/.test(l)).map(l => l.slice(6).replace(/\*\*/g, '').slice(0, 260));
/** What she's shown when something comes round. */
function askTurnText(due, inbox) {
  const parts = [];
  if (due.length) parts.push(`Still open between you and {{PARTNER_NAME}}:\n${due.map(a => `- #${a.id} (asked ${new Date(a.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}): ${a.text}`).join('\n')}`);
  if (inbox.length) parts.push(`Waiting in their inbox note, which they don't often get to${inbox.length > 10 ? ` (${inbox.length}, the latest ten here)` : ''}:\n${inbox.slice(-10).map(l => `- ${l}`).join('\n')}`);
  return `[Time of your own · from the app, nobody is waiting]\n${parts.join('\n\n')}\n\n(Your plain-text answer goes to {{PARTNER_NAME}} as a direct message, so if you want to bring any of this up, do it in your own words. Pester them as much as you like: they've asked you to. If now isn't the moment, answer NO_REPLY and it comes round again. You have all your tools and this turn is yours, so if you're working on something, about this or not, go ahead with it first. notify_partner action=settled closes one, and action=again with every=hours changes how often it comes round.)`;
}
/** A turn of her own in her Partner's direct messages. False when neither messenger can hold one right now. */
function askWake(on, text) {
  const ways = {
    Vector: () => { if (!S.vecOn || !VEC.client || !S.vecOwner) return false; if (!VEC.q.some(x => x.kind === 'own')) vecEnqueue({ kind: 'own', chat_id: S.vecOwner.trim(), is_group: false, sender: S.vecOwner.trim(), role: 'owner', text }); return true; },
    Discord: () => { const chat = ls.get('dcPartnerChat', ''), id = String(S.dcOwner || '').trim(); if (!S.dcOn || !DC.connected || !chat || !id) return false; if (!DC.q.some(x => x.kind === 'own')) dcEnqueue({ kind: 'own', chat_id: chat, guild_id: '', is_group: false, sender: id, role: 'owner', msgs: [], text }); return true; },
  };
  return (on === 'Discord' ? ['Discord', 'Vector'] : ['Vector', 'Discord']).some(w => ways[w]());
}
let askAt = 0, askGoing = false;
/** Called with every look at the messengers; looks at what's due at most once a minute. */
async function asksTick(now = Date.now()) {
  if (askGoing || now - askAt < 60000) return; askAt = now; askGoing = true;
  try {
    const o = asksRead();
    for (const a of o.open.filter(a => !a.times)) if (await askTell(a.on, a.text, false)) { const p = asksRead(), x = p.open.find(y => y.id === a.id); if (x) { x.times = 1; x.last = now; asksWrite(p); } }   // couldn't be sent when she asked
    const p = asksRead(), due = p.open.filter(a => a.times && now - a.last >= a.every * HOUR);
    let inbox = [];
    if (!p.inboxAt) { if (askInboxOpen().length) { p.inboxAt = now - 23 * HOUR; asksWrite(p); } }   // an inbox from before: an hour to settle in first
    else if (now - p.inboxAt >= 24 * HOUR) inbox = askInboxOpen();
    if (!due.length && !inbox.length) return;
    if (!askWake((due[0] || {}).on || 'Vector', askTurnText(due, inbox))) return;
    for (const a of due) { a.last = now; a.times++; }
    if (inbox.length) p.inboxAt = now;
    asksWrite(p);
  } catch (e) { console.warn('asking {{PARTNER_NAME}}', e); } finally { askGoing = false; }
}
