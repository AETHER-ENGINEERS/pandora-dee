/* =====================================================================
   VECTOR MESSENGER — Pandora on Vector, as herself (https://vectorapp.io)
   The Vector protocol runs in Vector's own vector-agent on a computer you keep on (Mac, Linux,
   Docker), behind her Vector bridge (an MCP server over HTTP with a token). This module:
   - polls it for new messages, events and Mini App frames;
   - decides who gets an answer (owner / admins / everyone; every community she's in, or a channel whitelist; trigger words);
   - runs a turn of hers per Vector chat, in that chat's own session, with a tool scope by role:
       owner  = everything she can do in the app (her Partner);
       admin  = Vector powers (message anyone, join/leave, moderate), no vault, shell or web;
       public = talk in that chat, react, play its Mini Apps, pass on what's meant for her Partner;
   - sends her answer back as a threaded reply, with a typing indicator while she works;
   - passes messages on: notify_partner files a message in the inbox or tells you at once.
   ===================================================================== */
const VEC = { errs: { streak: 0, notedAt: {} }, client: null, connected: false, npub: null, error: '', timer: 0, busy: false, q: [], names: {}, chans: {}, xdc: {}, sentTo: null, lastPoll: 0, polling: false, log: [] };
const VEC_INBOX = '/Pandora/Vector Inbox.md';
const npubShort = n => n ? (n.length > 20 ? n.slice(0, 12) + '…' + n.slice(-4) : n) : '?';
const vecList = s => String(s || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
function vecRole(npub) {
  if (!npub) return 'public';
  if (S.vecOwner && npub === S.vecOwner.trim()) return 'owner';
  if (vecList(S.vecAdmins).includes(npub)) return 'admin';
  return 'public';
}
const vecName = id => relNameFor(id) || VEC.names[id] || VEC.chans[id]?.label || (id === S.vecOwner ? (S.vecOwnerName || relVars().PARTNER_NAME) : npubShort(id));
// display names from Vector profiles (cache first, then relays), looked up once per person
const vecNameP = {};
function vecEnsureName(npub) {
  if (!npub || !vecIsDm(npub) || VEC.names[npub]) return Promise.resolve();
  const pick = t => { const p = vjson(t, null); return p && (p.display_name || p.displayName || p.name || p.nickname); };
  return (vecNameP[npub] ||= (async () => {
    try {
      let n = pick(await vcall('get_profile', { npub }).catch(() => ''));
      if (!n) n = pick(await Promise.race([vcall('load_profile', { npub }), new Promise(r => setTimeout(() => r(''), 4000))]).catch(() => ''));
      if (n) VEC.names[npub] = String(n).slice(0, 60);
    } catch {}
  })());
}
// ---- the bridge ----
async function vcall(name, args = {}, opts = {}) {
  if (!VEC.client) throw new Error('Vector is not connected (Config → Vector messenger)');
  args = bridgeOut(name, args, 'Vector');
  const r = await VEC.client.request('tools/call', { name, arguments: args }, { timeoutMs: opts.timeoutMs || 90000 });
  const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  if (r?.isError) throw new Error(text || `${name} failed`);
  return text;
}
const vjson = (t, d = null) => { try { return JSON.parse(t); } catch { return d; } };
async function vecConnect() {
  vecStop();
  // A newer attempt (or a stop) bumps VEC.gen: an older attempt that finishes late must not touch the state the newer one set.
  const gen = VEC.gen, stale = () => gen !== VEC.gen;
  if (!S.vecUrl) { VEC.error = 'no bridge URL'; renderVecSettings(); return false; }
  VEC.client = new McpHttpClient('vector', { url: S.vecUrl.trim(), headers: S.vecToken ? { Authorization: 'Bearer ' + S.vecToken.trim() } : {}, timeout: 90 });
  try {
    await VEC.client.initialize(); if (stale()) return false;
    const npub = (await vcall('my_npub')).trim(); if (stale()) return false;
    VEC.npub = npub; VEC.connected = true; VEC.error = '';
    vecRefreshCommunities().catch(() => {});
    bgSync(); renderVecSettings(); vecSchedule(500);
    return true;
  } catch (e) { if (stale()) return false; VEC.connected = false; VEC.error = e.message; VEC.client = null; renderVecSettings(); return false; }
}
function vecStop() { VEC.gen = (VEC.gen || 0) + 1; clearTimeout(VEC.timer); VEC.timer = 0; VEC.connected = false; try { VEC.client?.close(); } catch {} VEC.client = null; bgSync(); }
function vecSchedule(ms) { clearTimeout(VEC.timer); if (S.vecOn && VEC.client) VEC.timer = setTimeout(vecPoll, ms ?? Math.max(2, +S.vecPoll || 5) * 1000); }
async function vecRefreshCommunities() {
  VEC.chansAt = Date.now();
  const list = vjson(await vcall('list_communities'), []) || [];
  VEC.communities = list; VEC.chans = {};
  for (const c of list) for (const ch of c.channels || []) VEC.chans[ch.channel_id] = { community_id: c.community_id, community: c.name, name: ch.name, label: `#${ch.name} · ${c.name}` };
  return list;
}
// Communities she's in are heard whole, every channel her role can see, with no whitelist to keep (2.10.13): a
// community joined from another device (an invite accepted on her account elsewhere) used to stay unknown here until
// she reconnected, so even its id on the whitelist matched nothing, and its messages were dropped without a word.
const vecHearsAll = () => S.vecHearAll !== false;
function vecChannelAllowed(chatId) {
  if (vecHearsAll()) return true;
  const allow = vecList(S.vecChannels); if (!allow.length) return false;
  const ch = VEC.chans[chatId];
  return allow.includes(chatId) || (ch && allow.includes(ch.community_id)) || (ch && allow.some(a => a.toLowerCase() === ch.community?.toLowerCase() || a.toLowerCase() === '#' + ch.name?.toLowerCase()));
}
/** A channel this app hasn't heard of yet (a community joined elsewhere): its names and community are fetched once. */
function vecLearnChannel(chatId) {
  if (VEC.chans[chatId] || Date.now() - (VEC.chansAt || 0) < 15000) return;
  vecRefreshCommunities().then(() => { try { blRenderMirrorState?.(); } catch {} }).catch(() => {});
}
// a group message from a channel she doesn't take part in (the whitelist on, this channel not on it): said once in
// the inbox per channel and six hours, instead of dropped without a trace
const VEC_UNHEARD = {};
function vecNoteUnheard(m, sender) {
  const k = String(m.chat_id); if (Date.now() - (VEC_UNHEARD[k] || 0) < 6 * 3600e3) return;
  VEC_UNHEARD[k] = Date.now();
  vecInboxAdd({ from: sender, chat: m.chat_id, text: m.content || (m.attachments?.length ? '[file]' : ''), note: 'not heard: this channel is not on her channel whitelist (Config → Vector messenger)' });
}
function vecAddressee(m, group) {
  if (!group) return { me: true, line: bridgeForLine({ dm: true }) };
  const t = String(m.content || ''); const mine = VEC.npub || '';
  const me = !!mine && (m.replied_to_npub === mine || t.includes(mine));
  const named = bridgeNamesMe(t, S.vecWords);
  const replyTo = !me && m.replied_to_npub ? vecName(m.replied_to_npub) : '';
  const mentions = me ? [] : [...new Set((t.match(/npub1[02-9ac-hj-np-z]{20,}/g) || []).filter(n => n !== mine))].map(vecName);
  return { me: me || (named && !replyTo && !mentions.length), line: bridgeForLine({ me, named, replyTo, mentions }) };
}
function vecTriggered(m) {
  if (S.vecTrigger === 'all') return true;
  if (VEC.npub && (m.replied_to_npub === VEC.npub || String(m.content || '').includes(VEC.npub))) return true;
  const words = vecList(S.vecWords || 'pandora').map(w => w.toLowerCase()); const t = String(m.content || '').toLowerCase();
  return words.some(w => new RegExp(`(^|[^\\p{L}\\p{N}_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(t));
}
// ---- polling ----
async function vecPoll() {
  if (!S.vecOn || !VEC.client || VEC.polling) return vecSchedule();
  VEC.polling = true; VEC.lastPoll = Date.now();
  try {
    const raw = await vcall('get_new_messages');
    const msgs = /^\s*\[/.test(raw) ? vjson(raw, []) : [];
    for (const m of blGate('vector', msgs)) vecIncoming(m);
    vecDigestDue();
    const ev = vjson(await vcall('get_new_events').catch(() => '[]'), []) || [];
    for (const e of ev) await vecEvent(e).catch(err => console.warn(err));
    // the communities she's in, kept fresh (a join, a new channel or a rename made elsewhere shows up within minutes)
    if (Date.now() - (VEC.chansAt || 0) > 120000) await vecRefreshCommunities().then(() => { try { blRenderMirrorState?.(); } catch {} }).catch(() => {});
    if (S.vecXdcWake !== false) for (const [topic, x] of Object.entries(VEC.xdc)) {
      const fr = vjson(await vcall('xdc_read', { topic, wait_ms: 0 }).catch(e => { if (/Not in that session/.test(e.message)) delete VEC.xdc[topic]; return '[]'; }), []) || [];
      const mine = fr.filter(f => !(f.type === 'data' && f.from === VEC.npub));
      if (mine.length) vecEnqueue({ kind: 'xdc', chat_id: x.chat_id, is_group: !vecIsDm(x.chat_id), topic, frames: mine, role: x.role || 'public', sender: x.chat_id });
    }
    if (VEC.error) { VEC.error = ''; renderVecSettings(); }
  } catch (e) {
    VEC.error = e.message; renderVecSettings();
    if (/401|token/i.test(e.message)) { vecStop(); toast('Vector bridge refused the token (Config → Vector messenger).', 'err'); VEC.polling = false; return; }
  } finally { VEC.polling = false; }
  vecSchedule();
}
const vecIsDm = id => /^npub1/.test(String(id || ''));
function vecIncoming(m) {
  if (m.mine) return;
  const sender = m.npub || (m.is_group ? '' : m.chat_id);
  const role = vecRole(sender);
  m = blBridged(m, sender);
  vecEnsureName(sender);
  VEC.log.push({ at: Date.now(), chat: m.chat_id, from: sender, text: String(m.content || '').slice(0, 200) }); if (VEC.log.length > 200) VEC.log.shift();
  let answer = false, why = '';
  if (!m.is_group) {
    const pol = S.vecDm || 'anyone';
    answer = pol === 'anyone' || role === 'owner' || (pol === 'known' && role === 'admin');
    if (!answer) why = 'DM policy';
  } else {
    vecLearnChannel(m.chat_id);
    const heard = role === 'owner' || vecChannelAllowed(m.chat_id);
    if (!heard && S.vecInboxUnanswered !== false) vecNoteUnheard(m, sender);
    const inRoom = heard;
    answer = inRoom && vecTriggered(m);
    if (inRoom && !answer && S.vecTrigger === 'digest') { vecDigestAdd(m, sender); return; }
    if (answer && VEC.digest?.[m.chat_id]) { const d = VEC.digest[m.chat_id]; delete VEC.digest[m.chat_id]; vecEnqueue({ kind: 'msg', chat_id: m.chat_id, is_group: true, sender, role, msgs: [...d.msgs, m], digest: true, named: m.id }); return; }
  }
  if (!answer) {
    if (why && S.vecInboxUnanswered !== false) vecInboxAdd({ from: sender, chat: m.chat_id, text: m.content || (m.attachments?.length ? '[file]' : ''), note: 'not answered: DM policy' });
    return;
  }
  vecEnqueue({ kind: 'msg', chat_id: m.chat_id, is_group: !!m.is_group, sender, role, msgs: [m] });
}


