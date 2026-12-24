/* =====================================================================
   DISCORD — Pandora as a Discord bot, through her Discord bridge (pandora-discord/, built on discord.py)
   Runs next to the Vector bridge: both can be on at the same time, each chat (Discord channel / DM, Vector chat)
   gets its own session, and the two share one turn queue so she only ever runs one conversation at a time.
   The bot itself (Gateway, resume, reconnects, rate limits) lives in the bridge on a computer you keep on:
   an MCP server over HTTP with a bearer token, exactly like the Vector bridge. This module:
   - polls it for new messages;
   - decides who gets an answer (owner / admins / everyone by Discord user id, channel whitelist, trigger words);
   - runs a turn of hers per Discord chat, in that chat's own session, with a tool scope by role:
       owner  = everything she can do in the app (her Partner);
       admin  = Discord powers (message anyone, moderate, leave servers), no vault, shell or web;
       public = talk in that chat, react, read it, pass on what's meant for her Partner;
   - answers as a reply with a typing indicator, never pings @everyone / roles (the bridge sends empty allowed_mentions);
   - passes messages on: notify_partner files a message in the Discord inbox or tells you at once.
   ===================================================================== */
const DC = { errs: { streak: 0, notedAt: {} }, client: null, connected: false, user: null, error: '', warn: '', timer: 0, polling: false, busy: false, q: [], names: {}, chans: {}, guilds: {}, log: [], sentTo: null, lastPoll: 0 };
const DC_INBOX = '/Pandora/Discord Inbox.md';
const dcList = s => String(s || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
const dcShort = id => id ? String(id) : '?';
function dcRole(id) {
  if (!id) return 'public';
  if (S.dcOwner && String(id) === String(S.dcOwner).trim()) return 'owner';
  if (dcList(S.dcAdmins).includes(String(id))) return 'admin';
  return 'public';
}
const dcName = id => relNameFor(id) || DC.names[id] || DC.chans[id]?.label || (String(id) === String(S.dcOwner || '').trim() ? (S.dcOwnerName || relVars().PARTNER_NAME) : dcShort(id));
const dcB64 = b64 => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
// ---- the bridge ----
async function dcCall(name, args = {}, opts = {}) {
  if (!DC.client) throw new Error('Discord is not connected (Config → Discord)');
  args = bridgeOut(name, args, 'Discord');
  const r = await DC.client.request('tools/call', { name, arguments: args }, { timeoutMs: opts.timeoutMs || 90000 });
  const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  if (r?.isError) throw new Error(text || `${name} failed`);
  return text;
}
const dcJson = (t, d = null) => { try { return JSON.parse(t); } catch { return d; } };
async function dcConnect() {
  dcStop();
  // A newer attempt (or a stop) bumps DC.gen: an older attempt that finishes late must not touch the state the newer one set.
  const gen = DC.gen, stale = () => gen !== DC.gen;
  if (!S.dcUrl) { DC.error = 'no bridge URL'; renderDcSettings(); return false; }
  DC.client = new McpHttpClient('discord', { url: S.dcUrl.trim(), headers: S.dcToken ? { Authorization: 'Bearer ' + S.dcToken.trim() } : {}, timeout: 90 });
  try {
    await DC.client.initialize(); if (stale()) return false;
    const st = dcJson(await dcCall('status'), {}) || {}; if (stale()) return false;
    DC.user = st.user || null; DC.warn = st.warn || '';
    if (!st.ready) { // the bridge is up but the bot is not online (yet): wait a little, then report why
      for (let i = 0; i < 8 && !DC.user; i++) { await new Promise(r => setTimeout(r, 1000)); if (stale()) return false; const s2 = dcJson(await dcCall('status').catch(() => '{}'), {}) || {}; if (s2.ready) { DC.user = s2.user; DC.warn = s2.warn || ''; st.ready = true; break; } if (s2.error) { st.error = s2.error; break; } }
      if (!st.ready) throw new Error(st.error || 'the bridge is running but the bot is not online yet (check its log)');
    }
    DC.connected = true; DC.error = '';
    dcRefresh().catch(() => {});
    bgSync(); renderDcSettings(); dcSchedule(500);
    return true;
  } catch (e) { if (stale()) return false; DC.connected = false; DC.error = e.message; DC.client = null; renderDcSettings(); return false; }
}
function dcStop() { DC.gen = (DC.gen || 0) + 1; clearTimeout(DC.timer); DC.timer = 0; DC.connected = false; try { DC.client?.close(); } catch {} DC.client = null; bgSync(); }
function dcSchedule(ms) { clearTimeout(DC.timer); if (S.dcOn && DC.client) DC.timer = setTimeout(dcPoll, ms ?? Math.max(1, +S.dcPoll || 3) * 1000); }
// servers and channels, so "#general" and "My Server" in the whitelist mean something
async function dcRefresh() {
  const gs = dcJson(await dcCall('list_guilds'), []) || [];
  DC.guilds = {}; for (const g of gs) DC.guilds[g.id] = { name: g.name };
  for (const g of gs) {
    const chs = dcJson(await dcCall('list_channels', { guild_id: g.id }).catch(() => '[]'), []) || [];
    for (const c of chs) DC.chans[c.id] = { guild_id: g.id, guild: g.name, name: c.name, topic: c.topic || '', category: c.category || '', label: `#${c.name} · ${g.name}` };
  }
  DC.refreshedAt = Date.now();
  renderDcSettings();
}
// The server's rooms and what each is for, so the persona can keep conversations where they belong.
function dcDirectory(guildId) {
  const rows = Object.entries(DC.chans).filter(([, c]) => c.guild_id === guildId && c.name);
  if (!rows.length) return '';
  const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const lines = rows.slice(0, 60).map(([id, c]) => `- <#${id}> #${c.name}${c.category ? ` (${cut(c.category, 30)})` : ''}${c.topic ? `: ${cut(c.topic, 110)}` : ''}`);
  return `Channels in ${DC.guilds[guildId]?.name || 'this server'} and what each is for (write <#channel id> to link one):\n${lines.join('\n')}${rows.length > 60 ? `\n(and ${rows.length - 60} more)` : ''}`;
}
// ---- who gets an answer ----
function dcChannelAllowed(chatId, guildId) {
  const allow = dcList(S.dcChannels); if (!allow.length) return false;
  const ch = DC.chans[chatId]; const g = DC.guilds[guildId]?.name;
  return allow.includes(chatId) || allow.includes(guildId) ||
    !!(ch && allow.some(a => a.toLowerCase() === '#' + ch.name?.toLowerCase())) || !!(g && allow.some(a => a.toLowerCase() === g.toLowerCase()));
}
function dcAddressee(m, group) {
  if (!group) return { me: true, line: bridgeForLine({ dm: true }) };
  const mine = DC.user?.id || ''; const rt = m.reply_to?.author_id || '';
  const me = !!m.mentions_me || (!!mine && rt === mine);
  const named = bridgeNamesMe(dcText(m), S.dcWords);
  const replyTo = !me && rt ? dcName(rt) : '';
  const mentions = me ? [] : [...new Set([...String(m.content || '').matchAll(/<@!?(\d+)>/g)].map(x => x[1]).filter(id => id !== mine))].map(dcName);
  return { me: me || named, line: bridgeForLine({ me, named, replyTo, mentions }) };
}
/** Is it for her: a mention, a reply to her, or one of her names? */
function dcTriggered(m) {
  const me = DC.user?.id;
  if (m.mentions_me || (me && m.reply_to?.author_id === me)) return true;
  const words = dcList(S.dcWords || 'pandora').map(w => w.toLowerCase()); const t = String(m.text || m.content || '').toLowerCase();
  return words.some(w => new RegExp(`(^|[^\\p{L}\\p{N}_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(t));
}
// the bridge already turns <@id> into @name; show #channel names for <#id>
const dcText = m => String(m.text ?? m.content ?? '').replace(/<#(\d+)>/g, (_, id) => '#' + (DC.chans[id]?.name || id));
// ---- polling ----
async function dcPoll() {
  if (!S.dcOn || !DC.client || DC.polling) return dcSchedule();
  DC.polling = true; DC.lastPoll = Date.now();
  if (Date.now() - (DC.refreshedAt || 0) > 30 * 60000) { DC.refreshedAt = Date.now(); dcRefresh().catch(() => {}); }
  try {
    const raw = await dcCall('get_new_messages', { apps: (S.dcApps || 'all') !== 'off' });
    const msgs = /^\s*\[/.test(raw) ? dcJson(raw, []) : [];
    for (const m of blGate('discord', msgs)) dcIncoming(m);
    if (DC.events !== false) { const ev = await dcCall('get_new_events').catch(e => { if (/unknown tool|no such tool|not found/i.test(e.message)) DC.events = false; return '[]'; }); for (const e of dcJson(ev, []) || []) paceEvent('Discord', e); }   // an older bridge has no events
    paceTick(); asksTick();
    if (DC.error) { DC.error = ''; renderDcSettings(); }
    if (!DC.connected) { DC.connected = true; renderDcSettings(); }
  } catch (e) {
    DC.error = e.message; renderDcSettings();
    if (/401|token/i.test(e.message)) { dcStop(); toast('Discord bridge refused the token (Config → Discord).', 'err'); DC.polling = false; return; }
  } finally { DC.polling = false; }
  dcSchedule();
}
function dcIncoming(m) {
  if (!m?.author || m.author.id === DC.user?.id) return;   // never her own words
  const sender = String(m.author.id); const role = m.app ? 'public' : dcRole(sender);
  if (role === 'owner' && !m.is_group) ls.set('dcPartnerChat', String(m.chat_id));
  DC.names[sender] = m.app ? `${m.author.name || m.author.username || 'An app'} (an app)` : m.author.name || m.author.username || DC.names[sender];
  const isGroup = !!m.is_group;
  if (isGroup && m.guild_id) {
    DC.guilds[m.guild_id] ||= { name: m.guild || 'server' };
    if (m.channel) DC.chans[m.chat_id] ||= { guild_id: m.guild_id, guild: m.guild, name: m.channel, label: `#${m.channel} · ${m.guild}` };
  }
  DC.log.push({ at: Date.now(), chat: m.chat_id, from: sender, text: String(m.content || m.text || '').slice(0, 200) }); if (DC.log.length > 200) DC.log.shift();
  if (isGroup) { const me = blEntryFor(m.guild_id); if (me) { if (blMirrorState(me, m.guild_id).active) { if (!m.app) mirrorExpect(m); return; } if (!m.app && !blPairedFor(m.guild_id)) mirrorLearnNote(m); } }   // an active mirror: heard on Vector instead, whoever wrote it; a waiting one: heard here as usual
  if (m.app) {   // another bot, or a character: see 05-apps.js
    const inRoom = !isGroup || dcChannelAllowed(m.chat_id, m.guild_id), as = appsTake(m, { inRoom, named: !isGroup || dcTriggered(m), listen: paceOf('Discord', m.chat_id, isGroup).listen });
    const item = { chat_id: m.chat_id, guild_id: m.guild_id || '', is_group: isGroup, sender, role, msgs: [m] };
    if (as === 'heard') paceHear('Discord', item); else if (as) paceAdd('Discord', item, as === 'direct');
    return;
  }
  appsPerson(m.chat_id);
  let answer = false, why = '', direct = !isGroup;
  if (!isGroup) {
    const pol = S.dcDm || 'anyone';
    answer = pol === 'anyone' || role === 'owner' || (pol === 'known' && role === 'admin');
    if (!answer) why = 'DM policy';
  } else { const inRoom = role === 'owner' || dcChannelAllowed(m.chat_id, m.guild_id); direct = inRoom && dcTriggered(m); answer = direct || (inRoom && paceOf('Discord', m.chat_id, true).listen !== 'mention'); if (inRoom && !answer) paceHear('Discord', { chat_id: m.chat_id, sender, role, msgs: [m] }); }
  if (!answer) {
    if (why && S.dcInboxUnanswered !== false) dcInboxAdd({ from: sender, chat: m.chat_id, text: m.text || (m.attachments?.length ? '[file]' : ''), note: 'not answered: DM policy' });
    return;
  }
  paceAdd('Discord', { chat_id: m.chat_id, guild_id: m.guild_id || '', is_group: isGroup, sender, role, msgs: [m] }, direct);
}
function dcEnqueue(item) {
  const last = DC.q.at(-1);
  if (last && last.chat_id === item.chat_id && last.sender === item.sender && last.kind === item.kind && !last.digest && !item.digest) last.msgs.push(...item.msgs); else DC.q.push(item);
  dcPump();
}
