// A stand-in for vector-sdk-js's native module (NativeBot.build, bot.call, bot.nextEvent), for the tests of her
// Vector bridge on the SDK (tests/host_vector_sdk_test.mjs). No network: an in-memory Vector with made-up ids.
// In the bridge's own process, FAKE_VECTOR_CONTROL_PORT opens a control port: POST /event {…} hands the bot an event,
// /speech {npub, seconds} an utterance in its call, /frame {text} a Mini App frame; GET / says what the bot did.
'use strict';
const http = require('node:http');

const ME = 'npub1herbot000000000000000000000000000000000000000000000000000';
const C1 = 'cm0001', CH1 = 'ch0001', VOICE = 'ch0002';
const S = {
  log: [], events: [], waiters: [], speech: [], speechWaiters: [], frames: [], frameWaiters: [],
  messages: new Map(), seq: 0, profile: { name: 'Her', about: 'made-up', avatar: 'https://img.example/a.png', banner: '' },
  emojis: [{ code: 'wave', url: 'https://emoji.example/wave.png', pack: 'naddr1madeuppack' }],
  roles: [{ id: 'r1', name: 'member' }], pins: [], timeouts: {}, nick: {},
  built: null,
};
function fail(kind, msg, needs = '') { return new Error(`${kind}|${needs}|${msg}`); }
function addMessage(chat, m) { const id = m.id || `m${String(++S.seq).padStart(4, '0')}`; const full = { id, content: '', replied_to: '', attachments: [], reactions: [], at: Date.now(), pending: false, failed: false, mine: false, ...m }; S.messages.set(id, { chat_id: chat, is_group: !/^npub1/.test(chat), message: full }); return full; }
function pushEvent(ev) { const w = S.waiters.shift(); if (w) w(ev); else S.events.push(ev); }

const ops = {
  communities: () => [C1],
  community_name: () => 'Made-up Atelier', community_description: () => 'a stand-in', community_is_dissolved: () => false, community_owner: () => 'npub1owner',
  community_admins: () => ['npub1admin'], community_roles: () => S.roles, community_capabilities: () => ({ kick: true, ban: true, manage_roles: true }),
  community_channel_infos: () => [{ channel_id: CH1, name: 'general', private: false, category_id: null, topic: 'hello', view: 'chat' }, { channel_id: VOICE, name: 'lounge', private: false, category_id: null, topic: null, view: 'voice' }],
  community_channels: () => [{ channel_id: CH1, name: 'general', private: false, readable: true, epoch: 1 }, { channel_id: VOICE, name: 'lounge', private: false, readable: true, epoch: 1 }],
  community_primary_channel: () => CH1, channel_community: () => C1,
  community_members: () => ['npub1owner', 'npub1admin', ME], community_nicknames: () => S.nick,
  member_set_nickname: (a) => { if (a.nickname) S.nick[a.npub] = a.nickname; else delete S.nick[a.npub]; return null; },
  channel_send: (a) => addMessage(a.id, { content: a.text, mine: true, replied_to: a.reply_to || '' }).id,
  channel_send_bytes: (a, d) => addMessage(a.id, { content: a.caption || '', mine: true, attachments: [{ id: 'a0', name: a.filename, extension: a.filename.split('.').pop(), size: d.length }] }).id,
  channel_react: () => null, channel_unreact: () => null, channel_typing: () => null, channel_edit: () => null,
  channel_delete_message: (a) => { S.messages.delete(a.message_id); return null; },
  channel_hide: (a) => { S.messages.delete(a.message_id); return null; },
  // (newest last, as the SDK keeps them; with before "<at>:<id>", only those older than it)
  channel_history: (a) => {
    let l = [...S.messages.values()].filter((x) => x.chat_id === a.id).map((x) => x.message).sort((x, y) => (x.at - y.at) || String(x.id).localeCompare(String(y.id)));
    if (a.before) { const [t, i] = String(a.before).split(':'); l = l.filter((m) => m.at < Number(t) || (m.at === Number(t) && String(m.id) < i)); }
    return l.slice(-(a.limit || 50));
  },
  channel_sync: () => 0,
  message: (a) => S.messages.get(a.message_id) || null,
  download_attachment: (a) => ({ __bytes: Buffer.from(`bytes of ${a.attachment.name} by ${a.author_npub}`) }),
  cached_profile: (a) => (a.npub === ME ? S.profile : a.npub === 'npub1owner' ? { name: 'Sam' } : null),
  fetch_profile: (a) => (a.npub === 'npub1owner' ? { name: 'Sam' } : null),
  update_profile: (a) => { S.profile = { ...a }; return null; }, set_status: () => null,
  emojis: () => S.emojis, emoji_packs: () => [{ id: 'naddr1madeuppack', name: 'Waves' }], subscribe_emoji_pack: (a) => ({ id: a.naddr, name: 'Waves' }), refresh_emoji_packs: () => [],
  pending_invites: () => [{ community_id: 'cm0009', name: 'Invited', inviter_npub: 'npub1owner' }], accept_invite: () => ({ name: 'Invited' }),
  join: () => 'cm0010', create_community: () => 'cm0011',
  community_create_channel: () => 'ch0099', channel_rename: () => null, channel_set_topic: () => null, channel_set_view: () => null,
  channel_info: (a) => ({ channel_id: a.id, name: 'renamed', topic: 'new topic', view: 'forum' }),
  community_create_role: () => 'r2', role_edit: () => null, role_delete: () => null, member_add_role: () => null, member_remove_role: () => null, member_roles: () => S.roles,
  community_categories: () => [{ id: 'k1', name: 'Talk' }], community_create_category: () => 'k2',
  channel_pins: () => S.pins, channel_pin: (a) => { S.pins.push({ message_id: a.message_id }); return null; }, channel_unpin: (a) => { S.pins = S.pins.filter((p) => p.message_id !== a.message_id); return null; },
  member_timeout: (a) => { S.timeouts[a.npub] = Date.now() + a.seconds * 1000; return null; }, member_remove_timeout: (a) => { delete S.timeouts[a.npub]; return null; },
  community_timeouts: () => S.timeouts, community_audit_log: () => ({ compacted: false, entries: [{ id: 'e1', action: 'kick', actor: 'npub1admin' }] }),
  member_kick: () => null, member_unban: () => null, member_grant_admin: () => null,
  member_ban: (a) => { if (a.npub === 'npub1boss') throw fail('NotPermitted', 'banning needs Ban Members, and to outrank them', '4'); return null; },
  channel_join_voice: (a) => { if (a.id !== VOICE) throw fail('VectorException', 'that channel is not a voice channel'); return { call: 7, channel_id: a.id }; },
  channel_voice_members: () => [{ npub: ME, muted: false }, { npub: 'npub1owner', muted: false }],
  voice_status: () => ({ ended: false, queued: 0, connected: true }),
  voice_say: () => true, voice_say_and_wait: () => null, voice_leave: () => null, voice_set_muted: () => null,
  voice_listen: () => new Promise((res) => { const s = S.speech.shift(); if (s) res(s); else S.speechWaiters.push(res); }),
  xdc_join: (a) => { const m = S.messages.get(a.message_id); if (!m) throw fail('VectorException', 'that message carries no Mini App'); return { session: 3, app: { chat_id: m.chat_id, message_id: a.message_id, topic: 'TOPIC' + a.message_id }, self_addr: ME }; },
  xdc_next: () => new Promise((res) => { const f = S.frames.shift(); if (f) res(f); else S.frameWaiters.push(res); }),
  xdc_send: () => null, xdc_leave: () => null,
  sync_communities: () => ({ communities: 1 }), sync_dms: () => ({ events: 0, new: 0 }),
};
function speech(npub, seconds) { const n = Math.round(seconds * 48000); const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 20) * 3000), i * 2); return { __bytes: b, npub }; }

const bot = {
  get npub() { return ME; },
  async start() { return new Promise((res) => { S.stopStart = res; }); },
  async nextEvent() { if (S.events.length) return S.events.shift(); return new Promise((res) => S.waiters.push(res)); },
  stop() { if (S.stopStart) S.stopStart(); },
  async logout() { this.stop(); pushEvent(null); },
  registerCommand() {},
  async call(method, args, data) {
    S.log.push({ method, args, data: data ? data.length : 0 });
    const f = ops[method];
    let v = f ? await f(args || {}, data) : null;
    if (v && v.__bytes) { const { __bytes, ...rest } = v; return { value: Object.keys(rest).length ? rest : null, bytes: __bytes }; }
    return { value: v === undefined ? null : v, bytes: null };
  },
};

let made = 0;
const mod = {
  NativeBot: { async build(o) { S.built = { ...o, nsec: o.nsec ? `${String(o.nsec).slice(0, 5)}…` : null, nsecLength: String(o.nsec || '').length }; if (!/^nsec1/.test(String(o.nsec || ''))) throw fail('ValueError', 'not an nsec'); return bot; } },
  sdkVersion: () => '0.12.0-fake', features: () => ['voice', 'xdc'],
  generateNsec: () => `nsec1madeup${String(++made).padStart(4, '0')}qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq`,
  __fake: {
    S, ME, C1, CH1, VOICE, addMessage, pushEvent,
    speech: (npub, seconds) => { const s = speech(npub, seconds); const w = S.speechWaiters.shift(); if (w) w(s); else S.speech.push(s); },
    frame: (text, from = 'npub1owner') => { const f = { value: { type: 'data', from: { npub: from }, verified_sender: true }, bytes: Buffer.from(text) }; const w = S.frameWaiters.shift(); if (w) w({ __raw: f }); else S.frames.push({ __raw: f }); },
  },
};
// xdc_next answers with a value and bytes of its own
const callWas = bot.call.bind(bot);
bot.call = async (m, a, d) => { if (m === 'xdc_next') { const r = await ops.xdc_next(); S.log.push({ method: m }); return r.__raw; } return callWas(m, a, d); };

if (process.env.FAKE_VECTOR_CONTROL_PORT) {
  http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    const a = b ? JSON.parse(b) : {};
    const done = (o) => { s.writeHead(200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
    if (q.method === 'GET') return done({ log: S.log, built: S.built, messages: [...S.messages.values()] });
    if (q.url === '/message') { const m = addMessage(a.chat_id, { content: a.content, npub: a.npub, mine: !!a.mine, attachments: a.attachments || [] }); pushEvent({ type: 'message', message: { chat_id: a.chat_id, is_group: !/^npub1/.test(a.chat_id), author: a.npub, community_id: /^npub1/.test(a.chat_id) ? null : C1, message: m } }); return done({ id: m.id }); }
    if (q.url === '/event') { pushEvent(a); return done({ ok: true }); }
    if (q.url === '/speech') { mod.__fake.speech(a.npub, a.seconds || 0.5); return done({ ok: true }); }
    if (q.url === '/frame') { mod.__fake.frame(a.text, a.from); return done({ ok: true }); }
    if (q.url === '/disconnect') { pushEvent({ type: 'disconnect' }); return done({ ok: true }); }
    return done({ error: 'unknown' });
  }); }).listen(Number(process.env.FAKE_VECTOR_CONTROL_PORT), '127.0.0.1');
}

module.exports = mod;
