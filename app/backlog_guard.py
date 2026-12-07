# A catch-up guard for Vector and Discord (2026-12). Exec'd by build.py, last, on the finished page.
#
# When she comes back after being away (the app was closed, the phone slept, she ran out of session, the connection
# dropped) the bridge hands over everything that piled up at once. Each of those used to go in as a live turn, and a
# burst of them could use up a session in minutes. Now, after an absence, a big pile is held instead:
#   - queued, not forwarded: held messages are read-only history. They are not turns, and nothing is answered or posted
#     for them (no "I'm back");
#   - a digest first: one entry per chat (name, how many, time range, who spoke, a line on what it is about), direct
#     messages and mentions first, then chats she was already in, then broadcast channels;
#   - a size cap: a chat of more than ~50 messages, or with more than ~5 dense posts (judged by size and shape: very
#     long, code blocks, long posts in a row), says its size and waits: "load the rest", "skip", or "a note instead";
#   - dense posts are never read into the chat: they go to a catch-up note in her vault;
#   - if anything in the guard fails, the pile is held whole and she asks for it with her backlog tool.
# Only her own chats get the backlog tool (it holds other people's chats).

BL_JS = r"""
/* ---------- the catch-up guard (app/backlog_guard.py) ---------- */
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

// ---- bridge accounts, a mirrored server, and a signal when its copy never comes ----
const blExplicit = () => String(S.vecBridge || '').split(/[\s,;]+/).filter(Boolean);
const blTrusted = () => [...new Set([...blExplicit(), ...ls.get('blBridge', [])])];
/** Count the headed posts of each Vector sender; three or more and it is taken for the bridge (remembered). */
function blLearn(msgs) {
  const seen = ls.get('blSeen', {}); let dirty = false;
  for (const m of msgs) {
    const who = m.npub; if (!who || m.mine || !blScoped(m.chat_id) || !blHeader({ text: m.content })) continue;
    seen[who] = (seen[who] || 0) + 1; dirty = true;
    if (seen[who] === BL_LEARN_AT) { const l = ls.get('blBridge', []); if (!l.includes(who)) ls.set('blBridge', [...l, who]); }
  }
  if (dirty) { const k = Object.keys(seen); if (k.length > 50) for (const x of k.slice(0, k.length - 50)) delete seen[x]; ls.set('blSeen', seen); }
}
const BL_LEARN_AT = 3;
/** A message from a trusted bridge account, shown under the real author's name. Display only: the sender, and so the role, stay the bridge account's. */
function blBridged(m, sender) {
  if (!sender || !blTrusted().includes(sender) || !blScoped(m.chat_id)) return m;
  const h = blHeader({ text: m.content }); if (!h || !h.raw) return m;      // no header, or an odd one: shown as it came
  return { ...m, content: h.body, _bridged: h.raw };
}
/** The servers she hears on Vector instead. One entry per server (name or id), optionally paired with its Vector community: `Server name = Community name`. Commas or new lines between entries; spaces are fine inside a name. */
function blPairList() {
  return String(S.dcMirrored || '').split(/[,;\n]+/).map(x => { const i = x.indexOf('='), dr = (i < 0 ? x : x.slice(0, i)).trim(), vr = (i < 0 ? '' : x.slice(i + 1)).trim(); return { d: dr.toLowerCase(), v: vr.toLowerCase(), dRaw: dr, vRaw: vr }; }).filter(e => e.d);
}
function blEntryFor(guildId) {
  if (!guildId) return null; const id = String(guildId).toLowerCase(), nm = String(DC.guilds?.[guildId]?.name || '').toLowerCase();
  return blPairList().find(e => e.d === id || (nm && e.d === nm)) || null;
}
const blMirrored = (guildId) => { const e = blEntryFor(guildId); return !!e && blMirrorState(e, guildId).active; };
/** Is the mirror of this server safe to rely on right now? Only when Vector is on and connected, a paired community is known, she is a member of it, and her Vector channel whitelist covers it. Otherwise she keeps hearing the server on Discord. */
function blMirrorState(e, gid) {
  if (!gid) { const g = Object.entries(DC.guilds || {}).find(([id, x]) => id.toLowerCase() === e.d || String(x.name || '').toLowerCase() === e.d); gid = g ? g[0] : ''; }
  if (!S.vecOn || !VEC.connected) return { active: false, kind: 'vec', text: "Waiting: Vector isn't connected" };
  const v = e.v || (gid ? String(ls.get('blPairs', {})[gid] || '').toLowerCase() : '');
  if (!v) return { active: false, kind: 'pair', text: 'Waiting: pair it with a community (or let the first relayed copy teach it)' };
  const c = (VEC.communities || []).find(x => !x.dissolved && (String(x.community_id).toLowerCase() === v || String(x.name || '').toLowerCase() === v));
  const named = c?.name || e.vRaw || v;
  if (!c) return { active: false, kind: 'member', v, text: `Waiting: not a member of ${named} yet` };
  const al = (typeof vecList === 'function' ? vecList(S.vecChannels) : []).map(x => String(x).toLowerCase());
  if (!al.includes(String(c.community_id).toLowerCase()) && !al.includes(String(c.name || '').toLowerCase())) return { active: false, kind: 'white', v, text: `Waiting: add ${named} to the Vector channel whitelist${/\s/.test(String(c.name || '')) ? ` (by its id, ${c.community_id}: a name with spaces can't be listed)` : ''}` };
  return { active: true, kind: 'on', v, text: 'Active: she answers from Vector' };
}
function blRenderMirrorState() {
  const el = $('#dcMirrorState'); if (!el) return;
  const es = blPairList(); if (!es.length) { el.innerHTML = ''; return; }
  const words = (typeof vecList === 'function' ? vecList(S.vecWords || '') : []).map(w => w.toLowerCase());
  const hint = !words.length || (words.length === 1 && words[0] === 'jade') ? '<div class="mt-1">Her Vector trigger words are empty or only the default: relayed Discord messages reach her as text with her display name, so add her name there if she should answer them.</div>' : '';
  el.innerHTML = es.map(e => `<div>• <b>${esc(e.dRaw + (e.vRaw ? ' = ' + e.vRaw : ''))}</b>: ${esc(blMirrorState(e).text)}</div>`).join('') + hint;
}
const blCommOf = (chatId) => (typeof VEC !== 'undefined' && VEC.chans ? VEC.chans[chatId] : null) || null;
const blCommIs = (c, v) => !!c && !!v && (String(c.community_id).toLowerCase() === v || String(c.community || '').toLowerCase() === v);
/** The Vector community paired with a Discord server: the one named in the setting, else the one learned from its first relayed copies. */
function blPairedFor(guildId) {
  const e = blEntryFor(guildId); if (e?.v) return e.v;
  const l = ls.get('blPairs', {})[guildId]; return l ? String(l).toLowerCase() : '';
}
/** Is this Vector chat in a paired community? True for every chat while no community is known (nothing to scope by). A chat the app doesn't know yet (a new Vector-only channel) is not. */
function blScoped(chatId) {
  const vs = [...blPairList().map(e => e.v), ...Object.values(ls.get('blPairs', {})).map(x => String(x).toLowerCase())].filter(Boolean);
  if (!vs.length) return true;
  const c = blCommOf(chatId); return !!c && vs.some(v => blCommIs(c, v));
}
/** May a Vector message in this chat be the copy of a message from this Discord server? (Only a cancel of a flag, so an unknown chat is allowed.) */
function blCopyOk(guildId, chatId) { const c = blCommOf(chatId), pv = blPairedFor(guildId); return !c || !pv || blCommIs(c, pv); }
const MIR = { learn: [], pend: [], missing: [], lastLine: 0, wait: 45000, report: 60000, gap: 15 * 60000, cap: 30, text: 160 };
/** A Discord message heard natively from a listed server with no community known: kept briefly so its relayed copy can teach the pairing. */
function mirrorLearnNote(m) {
  const norm = blNorm(m.text || m.content); if (!norm) return;
  MIR.learn.push({ at: Date.now(), gid: String(m.guild_id || ''), name: String(m.author?.name || m.author?.username || '').trim().toLowerCase(), norm: norm.slice(0, MIR.text) });
  if (MIR.learn.length > 30) MIR.learn.shift();
}
/** A Discord message ignored because its Vector copy is expected: noted until the copy shows (or doesn't). */
function mirrorExpect(m) {
  const norm = blNorm(m.text || m.content); if (!norm) return;
  MIR.pend.push({ at: Date.now(), gid: String(m.guild_id || ''), name: String(m.author?.name || m.author?.username || 'someone').trim().slice(0, 40), chan: String(DC.chans[m.chat_id]?.label || m.channel || 'a channel').slice(0, 60), norm: norm.slice(0, MIR.text) });
  if (MIR.pend.length > MIR.cap) MIR.pend.shift();
}
/** A Vector message with the bold name header (from anyone: it only cancels a flag) clears the matching Discord message. */
function mirrorSeen(vmsgs) {
  if (!MIR.pend.length && !MIR.missing.length && !MIR.learn.length) return;
  MIR.learn = MIR.learn.filter(x => Date.now() - x.at < 10 * 60000);
  for (const v of vmsgs) {
    const h = blHeader({ text: v.content }); if (!h) continue; const bn = blNorm(h.body).slice(0, MIR.text); if (!bn) continue;
    const c0 = blCommOf(v.chat_id), li = c0 ? MIR.learn.findIndex(x => x.name === h.name && x.norm === bn && !blPairedFor(x.gid)) : -1;
    if (li >= 0) { const l = ls.get('blPairs', {}); l[MIR.learn[li].gid] = c0.community_id; ls.set('blPairs', l); MIR.learn.splice(li, 1); }
    for (const list of [MIR.pend, MIR.missing]) {
      const i = list.findIndex(x => x.name.toLowerCase() === h.name && blCopyOk(x.gid, v.chat_id) && (x.norm === bn || (bn.length >= 8 && (x.norm.includes(bn) || bn.includes(x.norm)))));
      if (i >= 0) {
        const x = list[i], c = blCommOf(v.chat_id);
        if (x.gid && c && x.norm === bn && !blPairedFor(x.gid)) { const l = ls.get('blPairs', {}); l[x.gid] = c.community_id; ls.set('blPairs', l); }   // the first relayed copy shows which community is paired
        list.splice(i, 1); break;
      }
    }
  }
}
/** Pending ones past their wait become "missing"; after a short extra wait ONE inbox line covers them all (at most one in a quarter hour). */
function mirrorTick(now = Date.now()) {
  while (MIR.pend.length && now - MIR.pend[0].at >= MIR.wait) { MIR.missing.push(MIR.pend.shift()); if (MIR.missing.length > MIR.cap) MIR.missing.shift(); }
  const due = MIR.missing.filter(x => now - x.at >= MIR.wait + MIR.report);
  if (due.length && now - MIR.lastLine >= MIR.gap) {
    MIR.lastLine = now; MIR.missing = MIR.missing.filter(x => !due.includes(x));
    try { dcInboxAdd({ from: '', chat: '', text: mirrorLine(due), note: 'mirror' }); } catch (e) { console.warn('mirror line', e); }
  }
}
const mirrorLine = (l) => `Vector mirror missing for ${l.length === 1 ? 'a Discord message' : l.length + ' Discord messages'} from ${l[l.length - 1].name} in ${l[l.length - 1].chan}${l.length > 1 ? ' (the latest)' : ''}: review?`;
const blMissingLine = () => { const l = [...MIR.pend.filter(x => Date.now() - x.at >= MIR.wait), ...MIR.missing]; return l.length ? mirrorLine(l) : ''; };
setInterval(() => { try { mirrorTick(); } catch {} }, 15000);
setInterval(() => { try { blRenderMirrorState(); } catch {} }, 4000);
// waiting to be a member of the paired community: look again now and then (she may have joined or been invited)
setInterval(() => { try { if (S.vecOn && VEC.connected && Date.now() - (BL.commAt || 0) > 60000 && blPairList().some(e => { const st = blMirrorState(e); return st.kind === 'member' || st.kind === 'pair'; })) { BL.commAt = Date.now(); vecRefreshCommunities().then(blRenderMirrorState).catch(() => {}); } } catch {} }, 20000);
/** One digest entry per chat, most important first: DMs and mentions, then chats she was in, then broadcast. */
function blDigest(msgs, part = new Set(), known = blTrusted()) {
  const senders = blBridgeSenders(msgs, known); const learned = ls.get('blBridge', []); const more = [...senders].filter(x => !learned.includes(x) && !blExplicit().includes(x)); if (more.length) { try { ls.set('blBridge', [...learned, ...more]); } catch {} }
  const pairs = blPairs(msgs, senders), pairedDisc = new Map();
  for (const [v, d] of pairs) pairedDisc.set(d.chatId, (pairedDisc.get(d.chatId) || 0) + 1);
  const by = new Map(); for (const m of msgs) { const k = blKey(m); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
  const out = [];
  for (const [key, list] of by) {
    const first = list[0], dm = !first.isGroup, mentions = list.filter(m => m.mentionsMe).length, dn = blDenseIn(list);
    const rel = list.filter(m => m.source === 'vector' && senders.has(m.authorId) && blScoped(m.chatId) && blHeader(m)), relSet = new Set(rel);
    const counted = list.length - rel.length, denseCounted = [...dn].filter(m => !relSet.has(m)).length;
    const times = list.map(m => m.at).filter(t => typeof t === 'number'), talk = new Map();
    for (const m of list) talk.set(m.author, (talk.get(m.author) || 0) + 1);
    const plain = [...list].reverse().find(m => !dn.has(m) && String(m.text).trim().length > 3) || list[list.length - 1];
    const tier = dm || mentions ? 0 : part.has(key) ? 1 : 2;
    let also = '';
    if (rel.length) { const names = [...new Set(rel.map(v => pairs.get(v)?.channelName).filter(Boolean))]; also = `${rel.length} of these are Discord messages relayed by the bridge, probably also in ${names.length ? names.slice(0, 2).join(', ') : 'Discord'}. Reply on Vector: it goes back to Discord.`; }
    else if (first.source === 'discord' && pairedDisc.get(first.chatId)) also = 'also on Vector; reply there.';
    out.push({ key, source: first.source, chatId: first.chatId, name: first.channelName || (dm ? first.author : String(first.chatId).slice(0, 16)), tier, dm, count: list.length, relayed: rel.length, mentions, dense: dn.size,
      from: times.length ? Math.min(...times) : undefined, to: times.length ? Math.max(...times) : undefined,
      speakers: [...talk].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]),
      topic: dn.size === list.length ? 'dense posts only (held for a catch-up note)' : blLine1(plain.text), also,
      askFirst: blOver(counted, denseCounted), collapsed: tier === 2 && denseCounted > 0 && denseCounted >= counted / 2 });
  }
  return out.sort((a, b) => a.tier - b.tier || b.mentions - a.mentions || (b.to || 0) - (a.to || 0) || b.count - a.count);
}
function blRender(d) {
  if (!d.length) return 'Nothing was missed.';
  const total = d.reduce((n, c) => n + c.count, 0);
  const lines = [`Missed while away: ${total} messages in ${d.length} chat${d.length === 1 ? '' : 's'}. Read-only history: nothing here has been answered, and nothing needs answering until you choose.`];
  for (const tier of [0, 1, 2]) {
    const rows = d.filter(c => c.tier === tier); if (!rows.length) continue;
    lines.push('', BL_TIER[tier] + ':');
    for (const c of rows) {
      const span = c.from !== undefined && c.to !== undefined ? `, ${blClock(c.from)} to ${blClock(c.to)}` : '';
      const flags = [c.dm && 'DM', c.mentions && `${c.mentions} mention${c.mentions === 1 ? '' : 's'}`, c.dense && `${c.dense} dense`].filter(Boolean).join(', ');
      lines.push(`- ${c.name} [${c.key}]: ${c.count} message${c.count === 1 ? '' : 's'}${c.relayed ? ` (${c.relayed} relayed)` : ''}${span}${flags ? ` (${flags})` : ''}`, `  speakers: ${c.speakers.join(', ')}. topic: ${c.topic}`);
      if (c.also) lines.push('  ' + c.also);
      if (c.collapsed) lines.push('  collapsed to this summary; ask to load it if you want more.');
      else if (c.askFirst) lines.push(`  big (${c.count - c.relayed} messages, ${c.dense} dense): "load the rest" (rest=true), "skip", or "note" for a catch-up note instead.`);
    }
  }
  lines.push('', 'Use the backlog tool: action load (with a chat key), skip, note, or digest.');
  return lines.join('\n');
}
const blSave = () => { try { ls.set('blHeld', BL.held.slice(-BL_KEEP)); ls.set('blLast', BL.last); ls.set('blPart', BL.part.slice(-200)); } catch (e) { console.warn('catch-up save', e); } };
try { BL.held = ls.get('blHeld', []); } catch { BL.held = []; }
const blPartSet = () => new Set(BL.part);
function blMark(source, chatId) { const k = `${source}:${chatId}`; if (!BL.part.includes(k)) { BL.part.push(k); if (BL.part.length > 200) BL.part.shift(); } }
function blAdd(msgs) {
  for (const m of msgs) {
    if (m.msgId && BL.held.some(x => x.source === m.source && x.msgId === m.msgId)) continue;
    BL.held.push({ ...m, text: String(m.text || '').slice(0, BL_TEXT) });
  }
  if (BL.held.length > BL_KEEP) BL.held.splice(0, BL.held.length - BL_KEEP);
}
// ---- from a bridge's message to a held one ----
function blFromVector(m) {
  const sender = m.npub || (m.is_group ? '' : m.chat_id);
  let me = false; try { me = !m.is_group || vecTriggered(m); } catch {}
  return { source: 'vector', authorId: sender, chatId: String(m.chat_id), msgId: m.id ? String(m.id) : undefined, author: (sender && vecName(sender)) || 'someone', text: String(m.content || (m.attachments?.length ? '[a file]' : '')),
    isGroup: !!m.is_group, mentionsMe: !!m.is_group && me, channelName: VEC.chans[m.chat_id]?.label, at: blTime(m.timestamp ?? m.created_at ?? m.at ?? m.date ?? m.ts) };
}
function blFromDiscord(m) {
  let me = false; try { me = !!m.is_group && dcTriggered(m); } catch {}
  return { source: 'discord', chatId: String(m.chat_id), msgId: m.id ? String(m.id) : undefined, author: m.author?.name || m.author?.username || 'someone', text: String(m.text || m.content || (m.attachments?.length ? '[a file]' : '')),
    isGroup: !!m.is_group, mentionsMe: me, channelName: DC.chans[m.chat_id]?.label || m.channel, at: blTime(m.timestamp ?? m.created_at ?? m.at ?? m.date ?? m.ts) };
}
const blIsMine = (bridge, m) => bridge === 'vector' ? !!m.mine : !!m.author && m.author.id === DC.user?.id;
const blAt = (bridge, m) => blTime(m.timestamp ?? m.created_at ?? m.at ?? m.date ?? m.ts);
/** The gate on a poll's messages: what's live goes on as before, a pile after an absence is held. Never throws; on a fault it holds. */
function blGate(bridge, msgs) {
  const now = Date.now();
  try { if (bridge === 'vector') { blLearn(msgs); mirrorSeen(msgs); } } catch (e) { console.warn('bridge learn', e); }
  try {
    const max = blMax(), last = BL.last[bridge]; BL.last[bridge] = now;
    if (!max || !msgs.length) { blSave(); return msgs; }
    const mine = msgs.filter(m => blIsMine(bridge, m)); for (const m of mine) blMark(bridge, m.chat_id);
    const batch = msgs.filter(m => !blIsMine(bridge, m)).map(m => ({ m, at: blAt(bridge, m) }));
    const { live, backlog } = blSplit(batch, { firstPoll: last === undefined, sinceLastPollMs: last === undefined ? 0 : now - last, now }, max);
    const out = [...mine, ...live.map(x => x.m)];
    for (const x of live) if (!x.m.is_group) blMark(bridge, x.m.chat_id);   // a DM she answers is a place she is in
    const held = backlog.map(x => x.m).filter(m => !(bridge === 'discord' && m.is_group && blMirrored(m.guild_id)));   // a mirrored server is heard on Vector
    if (held.length) blHold(bridge, held);
    blSave(); return out;
  } catch (e) {
    console.warn('catch-up guard', e);
    // can't sort it: hold the whole pile rather than flood her (a few messages go on as usual)
    if (msgs.length > blMax()) { BL.raw += msgs.length; try { for (const m of msgs) BL.held.push({ source: bridge, chatId: String(m.chat_id || '?'), author: 'someone', text: String(m.content || m.text || '').slice(0, BL_TEXT), isGroup: !!m.is_group, mentionsMe: false }); } catch {} return []; }
    return msgs;
  }
}
function blHold(bridge, raws) {
  blAdd(raws.map(m => bridge === 'vector' ? blFromVector(m) : blFromDiscord(m)));
  const d = blDigest(BL.held, blPartSet());
  try { vfs.write('/Catch-up/Latest digest.md', `# Catch-up digest\n\n${blRender(d)}\n`, { mkdirs: true }); } catch (e) { console.warn('catch-up digest', e); }
  const text = `${BL.held.length} missed messages are held as read-only history in ${d.length} chats (not answered). Ask the backlog tool for the digest when you're ready.`;
  try { (bridge === 'vector' ? vecInboxAdd : dcInboxAdd)({ from: '', chat: '', text, note: 'catch-up' }); } catch {}
  try { toast(`${BL.held.length} missed messages held for catch-up`, 'ok'); } catch {}
}
const blSafe = (s) => String(s).replace(/[^\w .-]+/g, '_').slice(0, 60) || 'chat';
/** Her backlog tool: digest, load, note, skip. Only in her own chats. */
function backlogTool(a = {}) {
  if ((typeof vecScope === 'function' && vecScope()) || (typeof dcScope === 'function' && dcScope())) throw new Error('The backlog is for your own chats.');
  const act = String(a.action || 'digest').toLowerCase(), key = String(a.chat || '');
  if (act === 'digest' || act === 'status') return blRender(blDigest(BL.held, blPartSet())) + (blMissingLine() ? '\n' + blMissingLine() : '');
  const list = BL.held.filter(m => blKey(m) === key);
  if (!list.length) return `No held backlog for "${key}". Take the chat key from the digest (like vector:…).`;
  if (act === 'skip') { BL.held = BL.held.filter(m => blKey(m) !== key); delete BL.cursor[key]; blSave(); return `Skipped ${key}: dropped from the backlog.`; }
  if (act === 'note') {
    const name = list[0].channelName || list[0].author;
    const body = [`# Catch-up: ${name}`, '', `${list.length} messages. Held as read-only history; nothing here was answered. Read it, then decide when and whether to respond.`, '', ...list.map(m => `- ${m.at ? blClock(m.at) + ' ' : ''}**${m.author}**: ${String(m.text).replace(/\n+/g, '\n  ')}`), ''].join('\n');
    try { const p = `/Catch-up/${blSafe(name)}.md`; vfs.write(p, body, { mkdirs: true }); return `Written to the note ${p}. Read it when you like; nothing was answered.`; }
    catch (e) { return `Couldn't write the note (${e.message}): the messages are still held; try load.`; }
  }
  if (act === 'load') {
    const dn = blDenseIn(list), plain = list.filter(m => !dn.has(m)), rest = a.rest === true || a.rest === 'true';
    const ent = blDigest(BL.held, blPartSet()).find(c => c.key === key) || {}, big = ent.askFirst || ent.collapsed;
    if (big && !rest && !BL.cursor[key]) return `That chat is big: ${list.length - (ent.relayed || 0)} messages, ${dn.size} dense. Nothing is loaded yet. Say "load the rest" (rest=true) to read ${plain.length} of them ${BL_MSG_CAP} at a time, "skip" to drop it, or "note" for a catch-up note instead.`;
    const at = BL.cursor[key] || 0, part = plain.slice(at, at + BL_MSG_CAP); BL.cursor[key] = at + part.length;
    const left = plain.length - at - part.length, tail = [left > 0 ? `${left} more: load again to read on.` : '', dn.size ? `${dn.size} dense posts are not shown here: ask for a note.` : ''].filter(Boolean).join(' ');
    return `${part.map(m => `${m.at ? '[' + blClock(m.at) + '] ' : ''}${m.author}${m.mentionsMe ? ' (to you)' : ''}: ${blLine1(m.text, 400)}`).join('\n') || '(nothing more to show)'}${tail ? `\n(${tail})` : ''}\n\nRead-only history: not answered.`;
  }
  throw new Error('backlog action is digest, load, note or skip');
}
const BL_TOOL_DEFS = [
  { name: 'backlog', description: 'While you were away (offline, or out of session), a big pile of missed Vector and Discord messages is held as read-only history instead of coming in as turns. digest: one summary per chat, direct messages and mentions first. load: read one chat, 50 at a time (a big chat tells its size first; rest=true goes on). note: write one chat to a catch-up note in your vault (best for dense posts). skip: drop it. Nothing here is answered unless you choose to reply.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['digest', 'load', 'note', 'skip'] }, chat: { type: 'string', description: 'the chat key from the digest, like vector:…' }, rest: { type: 'boolean', description: 'load: go on with a big chat after its size was told' } }, required: ['action'] } },
];

/** The servers and communities the app has already seen, to pick from instead of typing. */
function blPickerFill() {
  const fill = (id, items, keep) => { const el = $(id); if (!el) return; const cur = el.value; el.innerHTML = `<option value="">${keep}</option>` + [...new Set(items.filter(Boolean))].map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join(''); el.value = cur; };
  fill('#sDcMirrorPickD', Object.values(DC.guilds || {}).map(g => g.name), 'Pick a Discord server…');
  fill('#sDcMirrorPickV', (VEC.communities || []).map(c => c.name), '…and its Vector community (optional)');
}
function blSettingsInit() {
  const set = (id, key, def, lo, hi) => { const el = $(id); if (!el) return; el.value = S[key] ?? ''; el.placeholder = String(def); el.addEventListener('change', () => { const v = el.value.trim(); if (v === '') delete S[key]; else S[key] = Math.max(lo, Math.min(hi, Math.round(+v) || 0)); saveSettings(); }); };
  set('#sBlMax', 'backlogMax', 8, 0, 500); set('#sBlAway', 'backlogAwayMin', 10, 1, 1440);
  for (const [id, key] of [['#sDcMirrored', 'dcMirrored'], ['#sVecBridge', 'vecBridge']]) { const el = $(id); if (!el) continue; el.value = S[key] ?? ''; el.addEventListener('change', () => { const v = el.value.trim(); if (v === '') delete S[key]; else S[key] = v; saveSettings(); blRenderMirrorState(); }); }
  blPickerFill(); blRenderMirrorState();
  for (const id of ['#sDcMirrorPickD', '#sDcMirrorPickV']) { const el = $(id); if (el) { el.addEventListener('focus', blPickerFill); el.addEventListener('mousedown', blPickerFill); } }
  const add = $('#btnDcMirrorAdd'); if (add) add.addEventListener('click', () => {
    const d = ($('#sDcMirrorPickD')?.value || '').trim(), v = ($('#sDcMirrorPickV')?.value || '').trim(); if (!d) return;
    const old = String(S.dcMirrored || '').split(/[,;\n]+/).map(x => x.trim()).filter(x => x && x.split('=')[0].trim().toLowerCase() !== d.toLowerCase());
    S.dcMirrored = [...old, v ? `${d} = ${v}` : d].join(', '); saveSettings(); const t = $('#sDcMirrored'); if (t) t.value = S.dcMirrored; blRenderMirrorState();
  });
}
Object.assign(window, { blMirrorState, blRenderMirrorState, blEntryFor, mirrorLearnNote, vecRefreshCommunities, vecRole, dcIncoming, blMax, blAwayMs, blPairList, blPairedFor, blScoped, blCopyOk, blPickerFill, BL, MIR, mirrorExpect, mirrorSeen, mirrorTick, blMissingLine, blMirrored, blBridged, blTrusted, blLearn, blHeader, blBridgeSenders, blPairs, blSplit, blIsDense, blDenseIn, blDigest, blRender, blGate, blHold, backlogTool, blTime }); // (for tests: tests/backlog_guard_test.mjs)
"""

BL_HTML = '''
          <div class="col-span-full text-xs text-dim mt-2">Vector and Discord: catching up after being away</div>
          <div><label class="lbl" for="sBlMax">Hold missed messages when more than … arrive at once after being away (0 = off)</label><input id="sBlMax" type="number" min="0" max="500" class="field mt-1" placeholder="8"></div>
          <div><label class="lbl" for="sBlAway">Away means no check for … minutes</label><input id="sBlAway" type="number" min="1" max="1440" class="field mt-1" placeholder="10"></div>
          <div class="col-span-full"><label class="lbl" for="sVecBridge">Bridge accounts (optional)</label><input id="sVecBridge" class="field mt-1" placeholder="npubs of a bridge that mirrors Discord here; otherwise one is learned from its name-header posts" spellcheck="false"></div>'''

ANCHOR = '/* ---- Vector digest (vector_digest.py) ---- */'
if s.count(ANCHOR) != 1: sys.exit('MISSING: vector digest anchor')
s = s.replace(ANCHOR, BL_JS + '\n' + ANCHOR, 1)

# the gate: a poll's messages go through the guard before they become turns
rep("    for (const m of msgs) vecIncoming(m);\n", "    for (const m of blGate('vector', msgs)) vecIncoming(m);\n")
rep("    for (const m of msgs) dcIncoming(m);\n", "    for (const m of blGate('discord', msgs)) dcIncoming(m);\n")

# her tool: offered with the bridges, run in her own chats only (it is not in the people-scoped tool sets)
rep("...DC_TOOL_DEFS.map(f => ({ type: 'function', function: f })),",
    "...DC_TOOL_DEFS.map(f => ({ type: 'function', function: f })), ...BL_TOOL_DEFS.filter(() => S.vecOn || S.dcOn).map(f => ({ type: 'function', function: f })),", count=2)
rep("    case 'discord': return await discordTool(args);", "    case 'discord': return await discordTool(args);\n    case 'backlog': return backlogTool(args);", count=2)

# the settings, under the Vector digest's
rep('<input id="sVecDigest" type="number" min="5" max="1440" class="field mt-1" placeholder="30"></div>', '<input id="sVecDigest" type="number" min="5" max="1440" class="field mt-1" placeholder="30"></div>' + BL_HTML)
s = s.replace(ANCHOR, "setTimeout(() => { try { blSettingsInit(); } catch (e) { console.warn('catch-up settings', e); } }, 0);\n" + ANCHOR, 1)

# a mirrored server's group messages are ignored on Discord (DMs and the rest unchanged): no queue, no branch, no turn
rep("  let answer = false, why = '';\n  if (!isGroup) {\n    const pol = S.dcDm", "  if (isGroup) { const me = blEntryFor(m.guild_id); if (me) { if (blMirrorState(me, m.guild_id).active) { mirrorExpect(m); return; } if (!blPairedFor(m.guild_id)) mirrorLearnNote(m); } }   // an active mirror: heard on Vector instead, whoever wrote it; a waiting one: heard here as usual\n  let answer = false, why = '';\n  if (!isGroup) {\n    const pol = S.dcDm")
# a trusted bridge account's message is shown under the real author's name (display only; the role stays the bridge account's)
rep("  const sender = m.npub || (m.is_group ? '' : m.chat_id);\n  const role = vecRole(sender);", "  const sender = m.npub || (m.is_group ? '' : m.chat_id);\n  const role = vecRole(sender);\n  m = blBridged(m, sender);")
rep("let p = `message ${m.id}${m.replied_to ?", "let p = `message ${m.id}${m._bridged ? ` from ${m._bridged} (bridged)` : ''}${m.replied_to ?")
rep("const who = `${vecName(item.sender)} (${item.sender || 'unknown'})`;\n      const roleTxt", "const bn = item.msgs.length && item.msgs.every(m => m._bridged && m._bridged === item.msgs[0]._bridged) ? item.msgs[0]._bridged : '';\n      const who = bn ? `${bn} (bridged, through the bridge account ${vecName(item.sender)})` : `${vecName(item.sender)} (${item.sender || 'unknown'})`;\n      const roleTxt")
# settings: the mirrored servers, under the Discord whitelist; bridge accounts, with the Vector settings below
rep('placeholder="channel ids, server ids or names, #channel-names where Pandora takes part" spellcheck="false"></textarea></div>',
    'placeholder="channel ids, server ids or names, #channel-names where Pandora takes part" spellcheck="false"></textarea></div>\n          <div><label class="lbl" for="sDcMirrored">Servers mirrored on Vector</label><textarea id="sDcMirrored" class="field mt-1" rows="2" placeholder="servers she hears on Vector instead: a name or id, or Name = Community (they are ignored here, and she answers on Vector)" spellcheck="false"></textarea><div class="flex flex-wrap gap-2 mt-1"><select id="sDcMirrorPickD" class="field flex-1 min-w-0"><option value="">Pick a Discord server…</option></select><select id="sDcMirrorPickV" class="field flex-1 min-w-0"><option value="">…and its Vector community (optional)</option></select><button type="button" class="btn btn-ghost" id="btnDcMirrorAdd">Add</button></div><div class="hint mt-1">One entry per server: a name or id, or Name = Community. Entries are separated by commas or new lines; names may have spaces. Never a channel.</div><div id="dcMirrorState" class="hint mt-2"></div></div>')
