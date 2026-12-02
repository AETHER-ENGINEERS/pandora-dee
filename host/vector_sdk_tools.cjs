// Her Vector bridge's tools, on Lucky's vector-sdk-js (npm vector-sdk-js, MIT; lucky-edgelord/vector-sdk-js), whose
// native addon carries the Vector Rust SDK and runs on Windows, Linux and macOS without building anything.
//
// The tools keep the names, arguments and answers of the patched vector-agent (pandora-vector/patch_vector_agent.py),
// so the host (host/bridge_tools.cjs, host/runtime.cjs) and her Atelier (app/modules/vector.js) call them unchanged.
// What the SDK adds beyond it is new here: emoji packs, her status, roles, categories, pins, timeouts, the audit log,
// and her voice in a call (speaking a WAV, hearing what people say as WAVs).
//
// createVectorTools(bot, { home, log, now }) → { tools: [{ name, description, inputSchema }], call(name, args),
//   onEvent(ev), drain() }. `bot` is the SDK's NativeBot (or a stand-in with the same call/npub).
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const isDm = (id) => /^npub1/.test(String(id || ''));
const kindOf = (id) => (isDm(id) ? 'dm' : 'community');
const RATE = 48000; // the SDK's voice: 48 kHz, 16-bit, mono
const XDC_TEXT_CAP = 16000;

// ---------- WAV in and out ----------
/** A 16-bit PCM WAV → 48 kHz mono samples (Int16Array). Anything else: null. */
function wavToPcm(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let at = 12, fmt = null, data = null;
  while (at + 8 <= buf.length) {
    const id = buf.toString('ascii', at, at + 4); const len = buf.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(at + 8), channels: buf.readUInt16LE(at + 10), rate: buf.readUInt32LE(at + 12), bits: buf.readUInt16LE(at + 22) };
    if (id === 'data') { data = buf.subarray(at + 8, Math.min(buf.length, at + 8 + len)); break; }
    at += 8 + len + (len & 1);
  }
  if (!fmt || !data || fmt.format !== 1 || fmt.bits !== 16 || !fmt.channels || !fmt.rate) return null;
  const frames = Math.floor(data.length / (2 * fmt.channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { let s = 0; for (let c = 0; c < fmt.channels; c++) s += data.readInt16LE((i * fmt.channels + c) * 2); mono[i] = s / fmt.channels; }
  if (fmt.rate === RATE) return Int16Array.from(mono, (x) => Math.round(x));
  const n = Math.floor(frames * RATE / fmt.rate); const out = new Int16Array(n);
  for (let i = 0; i < n; i++) { const t = i * fmt.rate / RATE; const k = Math.floor(t); const f = t - k; const a = mono[k] || 0, b = mono[Math.min(k + 1, frames - 1)] || 0; out[i] = Math.round(a + (b - a) * f); }
  return out;
}
const pcmBytes = (pcm) => Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
/** 48 kHz mono 16-bit samples (as little-endian bytes) → a WAV file. */
function pcmToWav(bytes) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + bytes.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([h, bytes]);
}

/** The SDK's errors cross as "Kind|needs|message": her tools see the message, and what a missing permission needs. */
function plainError(e) {
  const m = String((e && e.message) || e);
  const p = /^(\w+)\|([^|]*)\|([\s\S]*)$/.exec(m);
  if (!p) return m;
  if (p[1] === 'NotPermitted') return `not permitted: ${p[3]}`;
  return p[3];
}

function createVectorTools(bot, opts = {}) {
  const log = opts.log || (() => {});
  const now = opts.now || (() => Date.now());
  const home = opts.home || null;
  const clean = (a) => Object.fromEntries(Object.entries(a || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const raw = (m, a, d) => bot.call(m, clean(a), d || null);
  const v = async (m, a, d) => (await raw(m, a, d)).value;
  const me = () => String(bot.npub || '');

  // ---------- what arrives: messages and events, until the host reads them ----------
  const newMessages = [], newEvents = [];
  const push = (l, x, max = 2000) => { l.push(x); if (l.length > max) l.splice(0, l.length - max); };
  // the DMs she has (the SDK lists communities; DMs are remembered here, as the chats she has had)
  const chatsFile = home ? path.join(home, 'dm-chats.json') : null;
  const dms = (() => { try { return new Map(Object.entries(JSON.parse(fs.readFileSync(chatsFile, 'utf8')))); } catch { return new Map(); } })();
  let dmsDirty = false;
  function sawDm(id, at) {
    if (!isDm(id)) return;
    const was = dms.get(id) || 0; if (at && at <= was) return;
    dms.set(id, at || now()); dmsDirty = true;
  }
  setInterval(() => { if (dmsDirty && chatsFile) { dmsDirty = false; try { fs.writeFileSync(chatsFile, JSON.stringify(Object.fromEntries(dms))); } catch { /* next time */ } } }, 5000).unref();

  /** An SDK message ({ chat_id, is_group, author, community_id, message }) as vector-agent buffered it. */
  function flat(inc) {
    const m = inc.message || {};
    const out = { chat_id: inc.chat_id, is_group: !!inc.is_group, ...m };
    if (!m.mine && !out.npub && inc.author) out.npub = inc.author;
    if (inc.community_id) out.community_id = inc.community_id;
    return out;
  }
  function onEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    switch (ev.type) {
      case 'message': {
        const m = flat(ev.message || {});
        if (!m.is_group) sawDm(m.chat_id, m.at);
        if (m.mine) return; // what she sent herself (from another of her devices) isn't for her to answer
        push(newMessages, m); return;
      }
      case 'reaction_add': { const m = ev.message || {}; push(newEvents, { type: 'reaction', chat_id: ev.chat_id, message_id: m.id, mine: !!m.mine, reactions: m.reactions || [], reaction: ev.reaction || null }); return; }
      case 'reaction_remove': push(newEvents, { type: 'reaction_removed', chat_id: ev.chat_id, message_id: (ev.message || {}).id, by: ev.by || null }); return;
      case 'message_edit': { const m = ev.message || {}; push(newEvents, { type: 'update', chat_id: ev.chat_id, message_id: m.id, mine: !!m.mine, edited: true, content: m.content, reactions: m.reactions || [] }); return; }
      case 'message_delete': push(newEvents, { type: 'deleted', chat_id: ev.chat_id, message_id: ev.message_id, by: ev.by || null, moderated: !!ev.moderated }); return;
      case 'community_invite': push(newEvents, { type: 'invite', community_id: ev.community_id }); return;
      case 'community_remove': push(newEvents, { type: 'removed', community_id: ev.community_id }); return;
      case 'community_dissolve': push(newEvents, { type: 'dissolved', community_id: ev.community_id }); return;
      case 'member_join': push(newEvents, { type: 'member_join', community_id: ev.community_id, channel_id: ev.channel_id, npub: ev.npub, invited_by: ev.invited_by || null }); return;
      case 'member_remove': push(newEvents, { type: 'member_leave', community_id: ev.community_id, channel_id: ev.channel_id, npub: ev.npub }); return;
      case 'voice_presence': push(newEvents, { type: 'voice_presence', channel_id: ev.channel_id }); return;
      case 'community_change': push(newEvents, { type: 'community_change', community_id: ev.community_id, change: ev.change }); return;
      default: return; // typing, ready, keys arriving: nothing for her
    }
  }

  // ---------- small helpers ----------
  async function messageOf(id) {
    const inc = await v('message', { message_id: String(id || '') }).catch(() => null);
    return inc && inc.message ? inc : null;
  }
  async function history(chat, limit, skip = 0) {
    const all = (await v('channel_history', { id: chat, kind: kindOf(chat), limit: Math.max(1, Math.min(1000, limit + skip)) })) || [];
    const l = Array.isArray(all) ? all : [];
    return l.slice(Math.max(0, l.length - skip - limit), l.length - skip);
  }
  const idOf = (x) => (typeof x === 'string' ? x : x && (x.message_id || x.id || x.event_id)) || null;
  // custom emoji: ":code:" written in a message resolves by itself once a pack is equipped; a reaction needs its image
  async function emojiUrl(e) {
    const m = /^:([^:\s]+):$/.exec(String(e || '')); if (!m) return null;
    const list = (await v('emojis').catch(() => [])) || [];
    const hit = list.find((x) => x.code === m[1]) || list.find((x) => String(x.code).replace(/~\d+$/, '') === m[1]);
    return hit ? hit.url : null;
  }

  // ---------- Mini Apps: a session per topic, its frames pumped into a buffer for xdc_read ----------
  const xdc = new Map(); // topic → { handle, chat_id, frames: [], waiters: [], open }
  function frameOf(r) {
    const val = r.value || {};
    if (val.type === 'data') {
      const b = r.bytes ? Buffer.from(r.bytes) : Buffer.alloc(0);
      let text = null; try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = null; }
      if (text != null && text.length > XDC_TEXT_CAP) text = `${text.slice(0, XDC_TEXT_CAP)}…[${text.length - XDC_TEXT_CAP} more]`;
      return { type: 'data', from: val.from && val.from.npub, verified: !!val.verified_sender, bytes: text == null ? b.length : null, text };
    }
    if (val.type === 'peer_join') return { type: 'joined', npub: val.peer && val.peer.npub };
    if (val.type === 'peer_leave') return { type: 'left', npub: val.peer && val.peer.npub };
    return { type: val.type || 'unknown' };
  }
  async function xdcPump(topic, s) {
    while (s.open) {
      let r; try { r = await raw('xdc_next', { handle: s.handle }); } catch { break; }
      if (!r || r.value == null) break;
      s.frames.push(frameOf(r)); if (s.frames.length > 2000) s.frames.splice(0, s.frames.length - 2000);
      for (const w of s.waiters.splice(0)) w();
    }
    s.open = false; for (const w of s.waiters.splice(0)) w();
  }
  const session = (t) => { const s = xdc.get(String(t || '')); if (!s || !s.open) throw new Error('Not in that session; xdc_join first'); return s; };

  // ---------- voice: one call at a time, as in her Vector app ----------
  let callNow = null; // { handle, community_id, channel_id, heard: [], hearing, waiters }
  async function voiceState() {
    if (!callNow) return null;
    const st = await v('voice_status', { handle: callNow.handle }).catch(() => null);
    if (st && st.ended) { callNow = null; return null; }
    const present = (await v('channel_voice_members', { id: callNow.channel_id }).catch(() => [])) || [];
    const npubs = present.map((p) => (typeof p === 'string' ? p : p.npub)).filter(Boolean);
    return { community_id: callNow.community_id, channel_id: callNow.channel_id, present: npubs, members: present, connected: st ? st.connected : null, queued_seconds: st ? st.queued : null };
  }
  async function hearPump(c) {
    while (callNow === c && c.hearing) {
      let r; try { r = await raw('voice_listen', { handle: c.handle }); } catch { break; }
      if (!r || r.value == null) break;
      const b = r.bytes ? Buffer.from(r.bytes) : Buffer.alloc(0);
      c.heard.push({ npub: r.value.npub, seconds: Math.round(b.length / 2 / RATE * 10) / 10, at: new Date(now()).toISOString(), wav: pcmToWav(b) });
      while (c.heard.length > 30) c.heard.shift();
      for (const w of c.waiters.splice(0)) w();
    }
    c.hearing = false; for (const w of c.waiters.splice(0)) w();
  }

  const S = (type, description) => ({ type, ...(description ? { description } : {}) });
  const str = S('string'), num = S('number'), bool = S('boolean');
  const T = {};
  const tool = (name, description, props, required, run) => { T[name] = { name, description, inputSchema: { type: 'object', properties: props, required }, run }; };

  // ===== identity, messages =====
  tool('my_npub', 'This account\'s npub.', {}, [], async () => me());
  tool('get_new_messages', 'All new messages since the last call (DMs and Community channels); returns and clears the buffer.', {}, [], async () => {
    const l = newMessages.splice(0); return l.length ? JSON.stringify(l) : 'No new messages';
  });
  tool('get_new_events', 'Events since the last call besides messages: reactions, edits, deletes, invites waiting for consent, removals, members joining and leaving.', {}, [], async () => JSON.stringify(newEvents.splice(0)));
  async function send(chat, content, replyTo) {
    const id = await v('channel_send', { id: chat, kind: kindOf(chat), text: String(content ?? ''), reply_to: replyTo || undefined });
    sawDm(chat, now());
    return JSON.stringify({ message_id: idOf(id) });
  }
  tool('send_message', 'Send a message to an npub (DM) or a Community channel id; replied_to answers a message as a reply. :code: names one of your custom emoji. Returns {message_id}.',
    { chat_id: str, content: str, replied_to: str }, ['chat_id', 'content'], (a) => send(String(a.chat_id), a.content, a.replied_to));
  tool('send_dm', 'Send a DM to an npub.', { to_npub: str, content: str }, ['to_npub', 'content'], (a) => send(String(a.to_npub), a.content));
  tool('send_community_message', 'Send a message to a Community channel.', { channel_id: str, content: str }, ['channel_id', 'content'], (a) => send(String(a.channel_id), a.content));
  tool('react', 'React to a message with an emoji (or :code: for one of your custom emoji).', { chat_id: str, message_id: str, emoji: str }, ['chat_id', 'message_id', 'emoji'], async (a) => {
    const url = await emojiUrl(a.emoji);
    await v('channel_react', { id: a.chat_id, kind: kindOf(a.chat_id), message_id: a.message_id, emoji: url ? String(a.emoji).replace(/^:|:$/g, '') : a.emoji, image_url: url || undefined });
    return 'reacted';
  });
  tool('unreact', 'Take your reaction off a message.', { chat_id: str, message_id: str, emoji: str }, ['chat_id', 'message_id', 'emoji'], async (a) => { await v('channel_unreact', { id: a.chat_id, kind: kindOf(a.chat_id), message_id: a.message_id, emoji: a.emoji }); return 'unreacted'; });
  tool('send_typing', 'Show a typing indicator for a few seconds.', { chat_id: str }, ['chat_id'], async (a) => { await v('channel_typing', { id: a.chat_id, kind: kindOf(a.chat_id) }); return 'typing'; });
  tool('edit_message', 'Edit a message you sent.', { chat_id: str, message_id: str, content: str }, ['chat_id', 'message_id', 'content'], async (a) => { await v('channel_edit', { id: a.chat_id, kind: kindOf(a.chat_id), message_id: a.message_id, text: String(a.content ?? '') }); return 'edited'; });
  tool('delete_message', 'Delete a message: yours, in a DM or a channel, or in a DM your copy of one you received. Someone else\'s channel message answers not_mine (hide_community_message takes it down).',
    { chat_id: str, message_id: str }, ['chat_id', 'message_id'], async (a) => {
      if (isDm(a.chat_id)) { const inc = await messageOf(a.message_id); await v('channel_delete_message', { id: a.chat_id, kind: 'dm', message_id: a.message_id }); return JSON.stringify({ deleted: a.message_id, own: !!(inc && inc.message.mine) }); }
      const inc = await messageOf(a.message_id);
      if (inc && !inc.message.mine) throw new Error("not_mine: that message is someone else's; hide_community_message takes it down where your role has Manage Messages");
      await v('channel_delete_message', { id: a.chat_id, kind: 'community', message_id: a.message_id }); return 'deleted';
    });
  tool('delete_dm', 'Delete a DM by its id.', { message_id: str }, ['message_id'], async (a) => {
    const inc = await messageOf(a.message_id); if (!inc) throw new Error('No such message');
    await v('channel_delete_message', { id: inc.chat_id, kind: 'dm', message_id: a.message_id }); return 'deleted';
  });
  tool('delete_community_message', 'Delete a message you sent to a Community channel.', { channel_id: str, message_id: str }, ['channel_id', 'message_id'], async (a) => { await v('channel_delete_message', { id: a.channel_id, kind: 'community', message_id: a.message_id }); return `Deleted ${a.message_id}`; });
  tool('hide_community_message', 'Take down someone else\'s message in a Community channel, as a moderator (Manage Messages).', { chat_id: str, message_id: str }, ['chat_id', 'message_id'], async (a) => { await v('channel_hide', { id: a.chat_id, kind: 'community', message_id: a.message_id }); return 'hidden'; });
  tool('get_messages', 'A chat\'s most recent `limit` messages (skipping the newest `offset`), oldest first.', { chat_id: str, limit: num, offset: num }, ['chat_id'], async (a) => JSON.stringify(await history(String(a.chat_id), Number(a.limit) || 50, Number(a.offset) || 0)));
  // a page of a chat's history further back (for exporting a whole channel): the local store first, and when it runs
  // short, older messages fetched from relays (a community channel) and read again. next: the cursor for the page before
  // it, null at the beginning.
  tool('channel_page', 'A page of the history of a chat before a cursor (newest first), with older messages fetched from relays when the local store runs out: { messages, next }. Start without before; pass next back to go further.', { chat_id: str, before: str, limit: num }, ['chat_id'], async (a) => {
    const id = String(a.chat_id || ''), kind = kindOf(id), limit = Math.max(1, Math.min(200, Number(a.limit) || 100));
    const before = a.before ? String(a.before) : undefined;
    const page = async () => { const r = (await v('channel_history', { id, kind, limit, ...(before ? { before } : {}) })) || []; return Array.isArray(r) ? r : []; };
    let raw = await page();
    if (raw.length < limit && kind !== 'dm') {
      const got = await v('channel_sync', { id, max_events: 500, ...(before ? { before } : {}) }).catch(() => 0);
      if (got) raw = await page();
    }
    raw.sort((x, y) => (y.at || 0) - (x.at || 0) || String(y.id).localeCompare(String(x.id)));
    const last = raw[raw.length - 1];
    return JSON.stringify({ messages: raw, next: raw.length && last ? `${last.at || 0}:${last.id || ''}` : null });
  });
  tool('list_chats', 'Your chats: your DMs and your Communities\' channels, each with its latest message.', {}, [], async () => {
    const out = [];
    for (const [id, at] of [...dms.entries()].sort((x, y) => y[1] - x[1]).slice(0, 100)) out.push({ id, kind: 'dm', at, last_message: (await history(id, 1).catch(() => []))[0] || null });
    for (const c of await communities()) for (const ch of c.channels || []) out.push({ id: ch.channel_id, kind: 'channel', community_id: c.community_id, name: `${c.name || ''} #${ch.name || ''}`, last_message: ch.readable === false ? null : (await history(ch.channel_id, 1).catch(() => []))[0] || null });
    return JSON.stringify(out);
  });
  tool('sync_dms', 'Fetch missed DMs from relays (since_days limits how far back).', { since_days: num }, [], async (a) => `DM sync complete: ${JSON.stringify(await v('sync_dms', { since_days: a.since_days }))}`);
  tool('send_file_bytes', 'Send a file given as base64 bytes, as an encrypted attachment in a DM or a Community channel. Returns {message_id}.', { chat_id: str, name: str, base64: str, content: str }, ['chat_id', 'name', 'base64'], async (a) => {
    const b = Buffer.from(String(a.base64 || ''), 'base64'); if (!b.length) throw new Error('base64 is not valid');
    const id = await v('channel_send_bytes', { id: a.chat_id, kind: kindOf(a.chat_id), filename: path.basename(String(a.name || 'file')), caption: a.content || undefined }, b);
    sawDm(a.chat_id, now()); return JSON.stringify({ message_id: idOf(id) });
  });
  tool('send_file', 'Send a file on this computer to an npub.', { to_npub: str, file_path: str }, ['to_npub', 'file_path'], async (a) => { await v('channel_send_file', { id: a.to_npub, kind: 'dm', path: a.file_path }); return `File sent to ${String(a.to_npub).slice(0, 20)}`; });
  tool('download_attachment', 'Download and decrypt an attachment of a message. Returns {name, extension, size, base64}.', { message_id: str, index: num, max_mb: num }, ['message_id'], async (a) => {
    const inc = await messageOf(a.message_id); if (!inc) throw new Error('No such message');
    const atts = inc.message.attachments || []; const att = atts[Number(a.index) || 0];
    if (!att) throw new Error(`That message has ${atts.length} attachment(s)`);
    const author = inc.message.mine ? me() : (inc.message.npub || inc.author || (isDm(inc.chat_id) ? inc.chat_id : undefined));
    const r = await raw('download_attachment', { attachment: att, author_npub: author });
    const b = r.bytes ? Buffer.from(r.bytes) : Buffer.alloc(0); const max = (Number(a.max_mb) || 25) * 1048576;
    if (b.length > max) throw new Error(`The file is ${b.length} bytes, over the ${Number(a.max_mb) || 25} MB limit`);
    return JSON.stringify({ name: att.name, extension: att.extension || String(att.name || '').split('.').pop(), size: b.length, base64: b.toString('base64') });
  });

  // ===== profiles, status, emoji =====
  const profileOr = (p, miss) => { if (!p) throw new Error(miss); return JSON.stringify(p); };
  tool('get_profile', 'A profile from the local cache.', { npub: str }, ['npub'], async (a) => profileOr(await v('cached_profile', { npub: a.npub }), 'Profile not found in cache. Use load_profile to fetch from relays.'));
  tool('load_profile', 'Fetch a profile from relays.', { npub: str }, ['npub'], async (a) => profileOr(await v('fetch_profile', { npub: a.npub }), 'Profile not found'));
  tool('update_profile', 'Update your own profile: name, avatar URL, banner URL, about. What is left out stays as it is.', { name: str, avatar: str, banner: str, about: str }, [], async (a) => {
    const cur = (await v('cached_profile', { npub: me() }).catch(() => null)) || {};
    const pick = (k, ...alt) => (a[k] != null && a[k] !== '' ? String(a[k]) : String(alt.map((x) => cur[x]).find((x) => x) || ''));
    await v('update_profile', { name: pick('name', 'name', 'display_name'), avatar: pick('avatar', 'avatar', 'picture'), banner: pick('banner', 'banner'), about: pick('about', 'about') });
    return 'Profile updated';
  });
  tool('set_status', 'Set your status (what people see under your name); empty clears it.', { status: str }, [], async (a) => { await v('set_status', { status: String(a.status ?? '') }); return 'Status set'; });
  tool('block_user', 'Block a user.', { npub: str }, ['npub'], async (a) => { await v('block', { npub: a.npub }); return `Blocked ${a.npub}`; });
  tool('unblock_user', 'Unblock a user.', { npub: str }, ['npub'], async (a) => { await v('unblock', { npub: a.npub }); return `Unblocked ${a.npub}`; });
  tool('set_nickname', 'A local nickname for a user (only you see it).', { npub: str, nickname: str }, ['npub', 'nickname'], async (a) => { await v('set_local_nickname', { npub: a.npub, nickname: a.nickname }); return 'Nickname set.'; });
  tool('get_blocked_users', 'The users you blocked.', {}, [], async () => JSON.stringify(await v('blocked_users')));
  tool('emoji_packs', 'The emoji packs you have equipped.', {}, [], async () => JSON.stringify(await v('emoji_packs')));
  tool('list_emojis', 'Every custom emoji you can use: write :code: in a message (or react with it).', {}, [], async () => JSON.stringify(((await v('emojis')) || []).map((e) => ({ code: e.code, url: e.url, pack: e.pack || null }))));
  tool('subscribe_emoji_pack', 'Equip an emoji pack by its naddr1…: its :codes: work in what you send from then on.', { naddr: str }, ['naddr'], async (a) => JSON.stringify(await v('subscribe_emoji_pack', { naddr: a.naddr })));
  tool('unsubscribe_emoji_pack', 'Unequip an emoji pack.', { naddr: str }, ['naddr'], async (a) => { await v('unsubscribe_emoji_pack', { naddr: a.naddr }); return 'Unequipped.'; });
  tool('refresh_emoji_packs', 'Fetch your packs again from relays (ones equipped elsewhere, pack edits).', {}, [], async () => JSON.stringify(await v('refresh_emoji_packs')));

  // ===== communities =====
  async function communities() {
    const ids = (await v('communities')) || [];
    const opt = (p) => p.catch(() => null);
    return Promise.all(ids.map(async (id) => {
      const [name, description, dissolved, infos, chans, owner] = await Promise.all([
        opt(v('community_name', { community_id: id })), opt(v('community_description', { community_id: id })), opt(v('community_is_dissolved', { community_id: id })),
        opt(v('community_channel_infos', { community_id: id })), opt(v('community_channels', { community_id: id })), opt(v('community_owner', { community_id: id }))]);
      const read = new Map((chans || []).map((c) => [c.channel_id, c]));
      const base = Array.isArray(infos) && infos.length ? infos : (chans || []);
      const channels = base.map((c) => ({ channel_id: c.channel_id, name: c.name, private: !!c.private, view: c.view || 'chat', topic: c.topic ?? null, category_id: c.category_id ?? null, readable: (read.get(c.channel_id) || c).readable !== false }));
      return { community_id: id, name: name || '', description: description || null, owner: owner || null, dissolved: !!dissolved, channels };
    }));
  }
  const cm = (a) => ({ community_id: String(a.community_id || '') });
  tool('list_communities', 'Your Communities (owned or joined), each with its channels: id, name, private, view (chat, forum, voice), topic, category. dissolved: true means sealed for good.', {}, [], async () => JSON.stringify(await communities()));
  tool('create_community', 'Make a new Community you own.', { name: str, description: str }, ['name'], async (a) => {
    const id = await v('create_community', { name: a.name || 'New community', description: a.description });
    const ch = await v('community_primary_channel', { community_id: id }).catch(() => null);
    return JSON.stringify({ community_id: id, channel_id: ch });
  });
  const newChannel = async (a) => JSON.stringify({ channel_id: await v('community_create_channel', { ...cm(a), name: a.name, private: !!a.private, view: a.view, topic: a.topic, category_id: a.category_id }) });
  tool('create_channel', 'Make a channel in a Community (private: only those you grant can read it).', { community_id: str, name: str, private: bool }, ['community_id', 'name'], newChannel);
  tool('create_channel_with', 'Make a channel with its view (chat, forum or voice), topic and category. Returns {channel_id}.', { community_id: str, name: str, private: bool, view: str, topic: str, category_id: str }, ['community_id', 'name'], newChannel);
  tool('rename_channel', 'Rename a channel.', { community_id: str, channel_id: str, name: str }, ['channel_id', 'name'], async (a) => { await v('channel_rename', { id: a.channel_id, name: a.name }); return 'Renamed.'; });
  tool('edit_channel', 'Change a channel\'s name, topic or view (chat, forum or voice); what is left out stays.', { community_id: str, channel_id: str, name: str, topic: str, view: str }, ['channel_id'], async (a) => {
    if (a.name) await v('channel_rename', { id: a.channel_id, name: a.name });
    if (a.topic != null) await v('channel_set_topic', { id: a.channel_id, topic: a.topic === '' ? undefined : a.topic });
    if (a.view) await v('channel_set_view', { id: a.channel_id, view: a.view });
    const info = (await v('channel_info', { id: a.channel_id }).catch(() => null)) || {};
    return JSON.stringify({ channel_id: a.channel_id, name: info.name ?? a.name ?? null, topic: info.topic ?? a.topic ?? null, view: info.view ?? a.view ?? null });
  });
  tool('delete_channel', 'Delete a channel for good.', { community_id: str, channel_id: str }, ['community_id', 'channel_id'], async (a) => { await v('community_delete_channel', { ...cm(a), channel_id: a.channel_id }); return 'Channel deleted.'; });
  tool('grant_channel_access', 'Let an npub read a private channel.', { community_id: str, channel_id: str, npub: str }, ['community_id', 'channel_id', 'npub'], async (a) => { await v('community_grant_access', { ...cm(a), channel_id: a.channel_id, npub: a.npub }); return `Granted ${a.npub}`; });
  tool('revoke_channel_access', 'Take an npub\'s access to a private channel (it rekeys).', { community_id: str, channel_id: str, npub: str }, ['community_id', 'channel_id', 'npub'], async (a) => { await v('community_revoke_access', { ...cm(a), channel_id: a.channel_id, npub: a.npub }); return `Revoked ${a.npub}`; });
  tool('channel_access', 'Who may read a private channel.', { community_id: str, channel_id: str }, ['community_id', 'channel_id'], async (a) => JSON.stringify(await v('community_channel_access', { ...cm(a), channel_id: a.channel_id })));
  tool('create_public_invite', 'Make a shareable invite link.', { community_id: str, label: str, expires_at_ms: num }, ['community_id'], async (a) => JSON.stringify(await v('community_create_invite', { ...cm(a), label: a.label, expires_at_ms: a.expires_at_ms })));
  tool('send_private_invite', 'Invite an npub privately (they accept it in their app).', { community_id: str, npub: str }, ['community_id', 'npub'], async (a) => { await v('community_invite', { ...cm(a), npub: a.npub }); return `Invited ${a.npub}`; });
  tool('list_public_invites', 'Your invite links for a Community (token, url, expiry).', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_invite_links', cm(a))));
  tool('revoke_public_invite', 'Retire an invite link by its token.', { community_id: str, token: str }, ['community_id', 'token'], async (a) => { await v('community_revoke_invite', { ...cm(a), token: a.token }); return 'Revoked.'; });
  tool('join_community', 'Join a Community from an invite link.', { invite_url: str }, ['invite_url'], async (a) => JSON.stringify({ community_id: await v('join', { invite_url: a.invite_url }) }));
  tool('list_pending_invites', 'Private invites waiting for your consent.', {}, [], async () => JSON.stringify(((await v('pending_invites')) || []).map((x) => ({ ...x, community_id: x.community_id || x.id, inviter_npub: x.inviter_npub || x.inviter || x.from || null }))));
  tool('accept_pending_invite', 'Accept a private invite.', { community_id: str }, ['community_id'], async (a) => { const r = await v('accept_invite', cm(a)); return `Joined ${(r && (r.name || r.community_name)) || a.community_id}`; });
  tool('leave_community', 'Leave a Community.', { community_id: str }, ['community_id'], async (a) => { await v('community_leave', cm(a)); return 'Left the community.'; });
  tool('delete_community', 'Dissolve a Community you own, for good.', { community_id: str }, ['community_id'], async (a) => { await v('community_dissolve', cm(a)); return 'Community dissolved (deleted). It is permanently sealed: no new activity will be accepted.'; });
  tool('edit_community_metadata', 'Change a Community\'s name or description.', { community_id: str, name: str, description: str }, ['community_id'], async (a) => { await v('community_edit', { ...cm(a), name: a.name, description: a.description }); return 'Community metadata updated.'; });
  tool('sync_communities', 'Sync every Community from relays.', {}, [], async () => JSON.stringify(await v('sync_communities')));
  tool('sync_community_channel', 'Fetch a channel\'s latest page from relays.', { channel_id: str, limit: num }, ['channel_id'], async (a) => JSON.stringify(await v('channel_sync', { id: a.channel_id, max_events: a.limit })));
  tool('repair_community_roster', 'Repair a Community\'s roster cache.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_repair_roster', cm(a))));
  tool('explain_epoch_state', 'Explain this account\'s epoch state in a Community.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_explain_epoch', cm(a))));
  tool('get_community_members', 'A Community\'s members.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(((await v('community_members', cm(a))) || []).map((n) => (typeof n === 'string' ? { npub: n } : n))));
  tool('get_community_nicknames', 'What members are called in a Community: npub → nickname.', { community_id: str }, ['community_id'], async (a) => JSON.stringify((await v('community_nicknames', cm(a))) || {}));
  tool('set_community_nickname', 'Set a nickname in a Community (yours, or a member\'s beneath you); empty clears it.', { community_id: str, npub: str, nickname: str }, ['community_id', 'npub'], async (a) => { await v('member_set_nickname', { ...cm(a), npub: a.npub, nickname: String(a.nickname ?? '') }); return 'Nickname set.'; });
  tool('get_community_capabilities', 'What you may do in a Community.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_capabilities', cm(a))));
  tool('get_community_roles', 'A Community\'s owner, admins and roles (id, name, color, permissions, position).', { community_id: str }, ['community_id'], async (a) => {
    const [owner, admins, roles] = await Promise.all([v('community_owner', cm(a)).catch(() => null), v('community_admins', cm(a)).catch(() => []), v('community_roles', cm(a)).catch(() => [])]);
    return JSON.stringify({ owner, admins, roles });
  });
  for (const [t, op, word] of [['grant_community_admin', 'member_grant_admin', 'Granted @admin to'], ['revoke_community_admin', 'member_revoke_admin', 'Revoked @admin from'], ['kick_community_member', 'member_kick', 'Kicked'], ['ban_community_member', 'member_ban', 'Banned'], ['unban_community_member', 'member_unban', 'Unbanned']]) {
    tool(t, `${word} a member.`, { community_id: str, npub: str }, ['community_id', 'npub'], async (a) => { await v(op, { ...cm(a), npub: a.npub }); return `${word} ${a.npub}`; });
  }

  // ===== roles, categories, pins, timeouts, the audit log (new with the SDK) =====
  const roleArgs = (a) => ({ name: a.name, color: a.color != null && a.color !== '' ? (typeof a.color === 'string' ? parseInt(String(a.color).replace(/^#/, ''), 16) : Number(a.color)) : undefined, permissions: a.permissions, shown: typeof a.shown === 'boolean' ? a.shown : undefined, mentionable: typeof a.mentionable === 'boolean' ? a.mentionable : undefined });
  tool('create_role', 'Make a role: name, color (#rrggbb), permissions (a number), shown, mentionable.', { community_id: str, name: str, color: str, permissions: num, shown: bool, mentionable: bool }, ['community_id', 'name'], async (a) => JSON.stringify({ role_id: await v('community_create_role', { ...cm(a), ...roleArgs(a) }) }));
  tool('edit_role', 'Change a role; what is left out stays.', { community_id: str, role_id: str, name: str, color: str, permissions: num, shown: bool, mentionable: bool }, ['community_id', 'role_id'], async (a) => { await v('role_edit', { ...cm(a), role_id: a.role_id, ...roleArgs(a) }); return 'Role changed.'; });
  tool('delete_role', 'Delete a role.', { community_id: str, role_id: str }, ['community_id', 'role_id'], async (a) => { await v('role_delete', { ...cm(a), role_id: a.role_id }); return 'Role deleted.'; });
  tool('role_holders', 'Who holds a role.', { community_id: str, role_id: str }, ['community_id', 'role_id'], async (a) => JSON.stringify(await v('role_holders', { ...cm(a), role_id: a.role_id })));
  tool('member_roles', 'A member\'s roles.', { community_id: str, npub: str }, ['community_id', 'npub'], async (a) => JSON.stringify(await v('member_roles', { ...cm(a), npub: a.npub })));
  tool('give_role', 'Give a member a role.', { community_id: str, npub: str, role_id: str }, ['community_id', 'npub', 'role_id'], async (a) => { await v('member_add_role', { ...cm(a), npub: a.npub, role_id: a.role_id }); return 'Role given.'; });
  tool('take_role', 'Take a role from a member.', { community_id: str, npub: str, role_id: str }, ['community_id', 'npub', 'role_id'], async (a) => { await v('member_remove_role', { ...cm(a), npub: a.npub, role_id: a.role_id }); return 'Role taken.'; });
  tool('get_community_categories', 'A Community\'s categories.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_categories', cm(a))));
  tool('create_category', 'Make a category.', { community_id: str, name: str }, ['community_id', 'name'], async (a) => JSON.stringify({ category_id: await v('community_create_category', { ...cm(a), name: a.name }) }));
  tool('rename_category', 'Rename a category.', { community_id: str, category_id: str, name: str }, ['community_id', 'category_id', 'name'], async (a) => { await v('category_rename', { ...cm(a), category_id: a.category_id, name: a.name }); return 'Renamed.'; });
  tool('delete_category', 'Delete a category.', { community_id: str, category_id: str }, ['community_id', 'category_id'], async (a) => { await v('category_delete', { ...cm(a), category_id: a.category_id }); return 'Category deleted.'; });
  tool('list_pins', 'A channel\'s pinned messages.', { channel_id: str }, ['channel_id'], async (a) => JSON.stringify(await v('channel_pins', { id: a.channel_id })));
  tool('pin_message', 'Pin a message in a channel.', { community_id: str, channel_id: str, message_id: str }, ['channel_id', 'message_id'], async (a) => { await v('channel_pin', { id: a.channel_id, message_id: a.message_id }); return 'Pinned.'; });
  tool('unpin_message', 'Unpin a message.', { community_id: str, channel_id: str, message_id: str }, ['channel_id', 'message_id'], async (a) => { await v('channel_unpin', { id: a.channel_id, message_id: a.message_id }); return 'Unpinned.'; });
  tool('timeout_member', 'Time a member out for some minutes (they can read, not write).', { community_id: str, npub: str, minutes: num }, ['community_id', 'npub', 'minutes'], async (a) => {
    const min = Math.max(1, Math.min(40320, Number(a.minutes) || 10)); await v('member_timeout', { ...cm(a), npub: a.npub, seconds: min * 60 }); return `Timed out ${a.npub} for ${min} minutes`;
  });
  tool('remove_timeout', 'End a member\'s timeout.', { community_id: str, npub: str }, ['community_id', 'npub'], async (a) => { await v('member_remove_timeout', { ...cm(a), npub: a.npub }); return 'Timeout ended.'; });
  tool('list_timeouts', 'Who is timed out in a Community, and until when.', { community_id: str }, ['community_id'], async (a) => JSON.stringify(await v('community_timeouts', cm(a))));
  tool('get_audit_log', 'A Community\'s audit log: who changed what.', { community_id: str, limit: num }, ['community_id'], async (a) => {
    const l = (await v('community_audit_log', cm(a))) || {}; const e = Array.isArray(l.entries) ? l.entries : [];
    return JSON.stringify({ compacted: !!l.compacted, entries: e.slice(-Math.max(1, Math.min(500, Number(a.limit) || 100))) });
  });

  // ===== Mini Apps =====
  tool('xdc_apps', 'The Mini Apps shared in a chat, newest first.', { chat_id: str, scan: num }, ['chat_id'], async (a) => {
    const msgs = await history(String(a.chat_id), Number(a.scan) || 200);
    const out = [];
    for (const m of msgs.reverse()) for (const at of m.attachments || []) {
      if (!/\.xdc$/i.test(String(at.name || '')) && !at.webxdc_topic) continue;
      const topic = at.webxdc_topic || null;
      out.push({ message_id: m.id, file: at.name, topic, from_me: !!m.mine, joined: !!(topic && xdc.get(topic) && xdc.get(topic).open), playing: [] });
    }
    return JSON.stringify(out);
  });
  tool('xdc_join', 'Join a Mini App\'s realtime session. Returns its topic.', { message_id: str }, ['message_id'], async (a) => {
    const r = await v('xdc_join', { message_id: a.message_id });
    const topic = r && r.app && r.app.topic; if (!topic) throw new Error('That message carries no Mini App with a realtime topic');
    const old = xdc.get(topic); if (old && old.open) return JSON.stringify({ topic, chat_id: old.chat_id, self_addr: me() });
    const s = { handle: r.session, chat_id: r.app.chat_id, frames: [], waiters: [], open: true };
    xdc.set(topic, s); xdcPump(topic, s);
    return JSON.stringify({ topic, chat_id: s.chat_id, self_addr: r.self_addr || me() });
  });
  tool('xdc_send', 'Send one frame to everyone in a joined Mini App session.', { topic: str, text: str }, ['topic', 'text'], async (a) => {
    const s = session(a.topic); if (Buffer.byteLength(String(a.text || '')) > 128000) throw new Error('A frame is at most 128000 bytes');
    await v('xdc_send', { handle: s.handle, text: String(a.text ?? '') }); return 'sent';
  });
  tool('xdc_read', 'Read and clear what arrived in a joined session (up to 100); wait_ms waits for the next.', { topic: str, wait_ms: num }, ['topic'], async (a) => {
    const s = session(a.topic); const wait = Math.min(30000, Number(a.wait_ms) || 0);
    if (!s.frames.length && wait > 0) await new Promise((res) => { const t = setTimeout(res, wait); s.waiters.push(() => { clearTimeout(t); res(); }); });
    return JSON.stringify(s.frames.splice(0, 100));
  });
  tool('xdc_leave', 'Leave a Mini App session.', { topic: str }, ['topic'], async (a) => {
    const s = xdc.get(String(a.topic || '')); if (!s) throw new Error('Not in that session');
    s.open = false; xdc.delete(String(a.topic)); await v('xdc_leave', { handle: s.handle }).catch(() => {}); return 'left';
  });

  // ===== voice =====
  tool('voice_join', 'Join a Community voice channel (one call at a time).', { community_id: str, channel_id: str }, ['channel_id'], async (a) => {
    if (callNow) { await v('voice_leave', { handle: callNow.handle }).catch(() => {}); callNow = null; }
    const r = await v('channel_join_voice', { id: a.channel_id });
    callNow = { handle: r.call, community_id: a.community_id || (await v('channel_community', { id: a.channel_id, kind: 'community' }).catch(() => null)), channel_id: r.channel_id || a.channel_id, heard: [], hearing: false, waiters: [] };
    return JSON.stringify(await voiceState());
  });
  tool('voice_leave', 'Leave the voice call.', {}, [], async () => {
    if (!callNow) return 'Not in a call.';
    const c = callNow; callNow = null; c.hearing = false; await v('voice_leave', { handle: c.handle }).catch(() => {}); return 'left';
  });
  tool('voice_state', 'The call you are in, and who is in it (null when none).', {}, [], async () => JSON.stringify(await voiceState()));
  tool('voice_say', 'Say something in the call: base64 of a WAV (16-bit PCM, any rate) or another audio file (needs ffmpeg on the bridge\'s computer). wait: true waits until it has been said.',
    { base64: str, name: str, wait: bool }, ['base64'], async (a) => {
      if (!callNow) throw new Error('You are not in a voice call (voice_join first)');
      const b = Buffer.from(String(a.base64 || ''), 'base64'); if (!b.length) throw new Error('base64 is not valid');
      let pcm = wavToPcm(b);
      if (!pcm) {
        const tmp = path.join(os.tmpdir(), `pandora-voice-${process.pid}-${Date.now()}${path.extname(String(a.name || '')) || '.audio'}`);
        fs.writeFileSync(tmp, b);
        try { pcm = (await raw('voice_decode', { path: tmp })).bytes; } catch { throw new Error('That isn\'t a 16-bit PCM WAV, and ffmpeg (on this computer\'s PATH) is needed for anything else'); } finally { fs.rmSync(tmp, { force: true }); }
        pcm = Buffer.from(pcm);
      }
      const bytes = Buffer.isBuffer(pcm) ? pcm : pcmBytes(pcm);
      const secs = bytes.length / 2 / RATE; if (secs > 300) throw new Error('At most five minutes at a time');
      if (a.wait) await v('voice_say_and_wait', { handle: callNow.handle }, bytes); else await v('voice_say', { handle: callNow.handle }, bytes);
      return JSON.stringify({ said_seconds: Math.round(secs * 10) / 10, waited: !!a.wait });
    });
  tool('voice_listen', 'What people said in the call since the last time (one WAV per utterance, base64, 48 kHz mono). Hearing starts with the first call; wait_ms waits for the next utterance.',
    { wait_ms: num, stop: bool }, [], async (a) => {
      if (!callNow) throw new Error('You are not in a voice call (voice_join first)');
      const c = callNow;
      if (a.stop) { c.hearing = false; return JSON.stringify({ hearing: false, heard: [] }); }
      if (!c.hearing) { c.hearing = true; hearPump(c); }
      const wait = Math.min(30000, Number(a.wait_ms) || 0);
      if (!c.heard.length && wait > 0) await new Promise((res) => { const t = setTimeout(res, wait); c.waiters.push(() => { clearTimeout(t); res(); }); });
      return JSON.stringify({ hearing: c.hearing, heard: c.heard.splice(0).map((h) => ({ npub: h.npub, seconds: h.seconds, at: h.at, base64: h.wav.toString('base64') })) });
    });
  tool('voice_mute', 'Mute (on: true) or unmute yourself in the call.', { on: bool }, [], async (a) => { if (!callNow) throw new Error('You are not in a voice call'); await v('voice_set_muted', { handle: callNow.handle, on: a.on !== false }); return a.on !== false ? 'muted' : 'unmuted'; });

  async function call(name, args = {}) {
    const t = T[name];
    if (!t) return { isError: true, content: [{ type: 'text', text: `unknown tool ${name}` }] };
    try {
      const out = await t.run(args || {});
      return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }], isError: false };
    } catch (e) {
      log('tool.error', { tool: name });
      return { isError: true, content: [{ type: 'text', text: plainError(e) }] };
    }
  }

  return {
    tools: Object.values(T).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
    names: Object.keys(T),
    call, onEvent,
    pending: () => ({ messages: newMessages.length, events: newEvents.length }),
    close() { for (const s of xdc.values()) s.open = false; if (callNow) callNow.hearing = false; },
  };
}

module.exports = { createVectorTools, wavToPcm, pcmToWav, plainError };
