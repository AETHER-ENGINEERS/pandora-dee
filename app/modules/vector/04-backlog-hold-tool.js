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

setTimeout(() => { try { blSettingsInit(); } catch (e) { console.warn('catch-up settings', e); } }, 0);
