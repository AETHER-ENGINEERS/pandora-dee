// Her Vector and Discord tools on the host (host/PARITY.md): `vector`, `discord`, `discord_history` and `notify_owner`,
// as in her Atelier (app/modules/vector.js, discord.js), grown into running her communities at her own permission level
// there (ideas from Vectiq, lucky-edgelord/aio-vector-bot, MIT).
//
// Who may ask for what (the person's decision, 2026-11-29), enforced here, not only in her prompt:
//   - her own chats on her devices, and her own rhythms (schedules, heartbeat): everything her roles allow
//   - her person, on Vector or Discord: the same
//   - her listed admins: messages anywhere; looking, managing and moderating only in the community they're asking in
//   - anyone else: messages in the chat she's in; looking at and moderating that community on her own judgment
// Heavy, hard-to-undo actions (ban; deleting a channel, category or role; revoking a private channel's access or an invite
// link; dissolving a community) never run from her turn: they become a request for her person's go-ahead, and the host
// runs the stored request itself once the answer is yes. Every admin action is written to the host's admin log.
//
// The platforms check everything again against her roles (Vector's capabilities, Discord's permissions).
//
// On Vector 0.5.2 and Discord alike (the newer Vector, and Discord brought level with it): nicknames in a community,
// voice channels (made, joined, left, and who is in them), her own messages deleted (in a DM, on Vector, her copy of one
// she received too), and someone else's taken down as a moderator (hide). Deleting a message that turns out not to be
// hers is gated again as moderation, and goes on only if that is allowed here.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { goTarget } = require('./golink.cjs');

const def = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });

// ---------- each action: its bridge tool, its arguments, and what kind of action it is ----------
// kind: msg (talking), look (reading a community), voice (being in a community's voice channel: as looking, only in
// the community she's asked in), manage (changing it), mod (moderating people), heavy (needs the person's go-ahead),
// raw (her person and her own chats only). anyone: whoever she talks with may ask (leaving a call).
// Vector's channel views are chat, forum and voice; Discord's kinds text, voice, forum and stage: either word works.
const VIEW = (k) => { const v = String(k || '').toLowerCase(); return v === 'text' ? 'chat' : v; };
const V = {
  send: { kind: 'msg', tool: 'send_message', args: (a, t) => ({ chat_id: t, content: String(a.text ?? a.content ?? ''), ...(a.message_id || a.reply_to ? { replied_to: String(a.message_id || a.reply_to) } : {}) }) },
  reply: { kind: 'msg', alias: 'send' },
  react: { kind: 'msg', tool: 'react', args: (a, t) => ({ chat_id: t, message_id: String(a.message_id || ''), emoji: String(a.emoji || '👍') }) },
  typing: { kind: 'msg', tool: 'send_typing', args: (a, t) => ({ chat_id: t }) },
  edit: { kind: 'msg', tool: 'edit_message', args: (a, t) => ({ chat_id: t, message_id: String(a.message_id || ''), content: String(a.text ?? '') }) },
  delete: { kind: 'msg', tool: 'delete_message', args: (a, t) => ({ chat_id: t, message_id: String(a.message_id || '') }), notMine: 'hide' },
  hide: { kind: 'mod', tool: 'hide_community_message', args: (a, t) => ({ chat_id: t, message_id: String(a.message_id || '') }) },
  read: { kind: 'msg', tool: 'get_messages', args: (a, t, sc) => ({ chat_id: t, limit: Math.min(Number(a.limit) || 20, sc && sc.role === 'public' ? 30 : 200) }) },
  profile: { kind: 'msg', tool: 'load_profile', args: (a) => ({ npub: String(a.npub || a.to || '') }), noChat: true },
  send_file: { kind: 'msg', tool: 'send_file_bytes', file: true },
  download: { kind: 'msg', tool: 'download_attachment', save: 'vector' },
  xdc_apps: { kind: 'msg', tool: 'xdc_apps', args: (a, t) => ({ chat_id: t }) },
  xdc_join: { kind: 'msg', tool: 'xdc_join', args: (a) => ({ message_id: String(a.message_id || '') }), noChat: true },
  xdc_read: { kind: 'msg', tool: 'xdc_read', args: (a) => ({ topic: String(a.topic || ''), wait_ms: Math.min(Number(a.wait_ms) || 0, 20000) }), noChat: true },
  xdc_send: { kind: 'msg', tool: 'xdc_send', args: (a) => ({ topic: String(a.topic || ''), text: typeof a.frame === 'object' ? JSON.stringify(a.frame) : String(a.frame ?? a.text ?? '') }), noChat: true },
  xdc_leave: { kind: 'msg', tool: 'xdc_leave', args: (a) => ({ topic: String(a.topic || '') }), noChat: true },
  chats: { kind: 'look', tool: 'list_chats', args: () => ({}), noChat: true, everywhere: true },
  communities: { kind: 'look', tool: 'list_communities', args: () => ({}), noChat: true, everywhere: true },
  members: { kind: 'look', tool: 'get_community_members', community: true },
  capabilities: { kind: 'look', tool: 'get_community_capabilities', community: true },
  roles: { kind: 'look', tool: 'get_community_roles', community: true },
  channel_access: { kind: 'look', tool: 'channel_access', community: true, channel: true },
  invite_links: { kind: 'look', tool: 'list_public_invites', community: true },
  nicknames: { kind: 'look', tool: 'get_community_nicknames', community: true },
  voice_state: { kind: 'look', tool: 'voice_state', args: () => ({}), noChat: true, everywhere: true },
  voice_join: { kind: 'voice', tool: 'voice_join', community: true, channel: true },
  voice_leave: { kind: 'voice', tool: 'voice_leave', args: () => ({}), noChat: true, anyone: true },
  invites: { kind: 'manage', tool: 'list_pending_invites', args: () => ({}), noChat: true, everywhere: true },
  create_channel: { kind: 'manage', tool: 'create_channel', community: true, args: (a) => ({ name: String(a.name || ''), private: !!a.private }),
    // a view (voice, forum), a topic or a category: Vector 0.5.2's fuller create (her patch's create_channel_with)
    fuller: (a) => (a.kind || a.view || a.topic || a.category_id ? { tool: 'create_channel_with', args: { ...(a.kind || a.view ? { view: VIEW(a.kind || a.view) } : {}), ...(a.topic ? { topic: String(a.topic) } : {}), ...(a.category_id ? { category_id: String(a.category_id) } : {}) } } : null) },
  rename_channel: { kind: 'manage', tool: 'rename_channel', community: true, channel: true, args: (a) => ({ name: String(a.name || '') }) },
  edit_channel: { kind: 'manage', tool: 'edit_channel', community: true, channel: true, args: (a) => ({ ...(a.name ? { name: String(a.name) } : {}), ...(a.topic != null ? { topic: String(a.topic) } : {}), ...(a.kind || a.view ? { view: VIEW(a.kind || a.view) } : {}) }) },
  nickname: { kind: 'manage', tool: 'set_community_nickname', community: true, args: (a) => ({ nickname: String(a.nick ?? a.nickname ?? '') }), self: true },
  grant_channel_access: { kind: 'manage', tool: 'grant_channel_access', community: true, channel: true, npub: true },
  edit_community: { kind: 'manage', tool: 'edit_community_metadata', community: true, args: (a) => ({ ...(a.name != null ? { name: String(a.name) } : {}), ...(a.description != null ? { description: String(a.description) } : {}) }) },
  grant_admin: { kind: 'manage', tool: 'grant_community_admin', community: true, npub: true },
  revoke_admin: { kind: 'manage', tool: 'revoke_community_admin', community: true, npub: true },
  invite: { kind: 'manage', tool: 'send_private_invite', community: true, npub: true },
  invite_link: { kind: 'manage', tool: 'create_public_invite', community: true },
  unban: { kind: 'mod', tool: 'unban_community_member', community: true, npub: true },
  kick: { kind: 'mod', tool: 'kick_community_member', community: true, npub: true },
  join: { kind: 'manage', tool: 'join_community', args: (a) => ({ invite_url: String(a.invite_url || a.url || '') }), noChat: true, everywhere: true },
  accept_invite: { kind: 'manage', tool: 'accept_pending_invite', community: true, everywhere: true },
  leave: { kind: 'manage', tool: 'leave_community', community: true },
  block: { kind: 'manage', tool: 'block_user', args: (a, t, sc, npub) => ({ npub }), npubArg: true, noChat: true, everywhere: true },
  unblock: { kind: 'manage', tool: 'unblock_user', args: (a, t, sc, npub) => ({ npub }), npubArg: true, noChat: true, everywhere: true },
  sync: { kind: 'manage', tool: 'sync_communities', args: () => ({}), noChat: true, everywhere: true },
  set_profile: { kind: 'manage', tool: 'update_profile', args: (a) => ({ name: String(a.name || ''), about: String(a.about || ''), avatar: String(a.avatar || ''), banner: String(a.banner || '') }), noChat: true, everywhere: true, home: true },
  create_community: { kind: 'manage', tool: 'create_community', args: (a) => ({ name: String(a.name || 'New community') }), noChat: true, everywhere: true, home: true },
  ban: { kind: 'heavy', tool: 'ban_community_member', community: true, npub: true },
  delete_channel: { kind: 'heavy', tool: 'delete_channel', community: true, channel: true },
  revoke_channel_access: { kind: 'heavy', tool: 'revoke_channel_access', community: true, channel: true, npub: true },
  revoke_invite_link: { kind: 'heavy', tool: 'revoke_public_invite', community: true, args: (a) => ({ token: String(a.token || '') }) },
  dissolve: { kind: 'heavy', tool: 'delete_community', community: true },
  // with her bridge on vector-sdk-js (host/vector_sdk_tools.cjs): her status and custom emoji, roles, categories, pins,
  // timeouts, the audit log, and her voice in a call (heavy ones wait for the go-ahead, as above)
  set_status: { kind: 'manage', tool: 'set_status', args: (a) => ({ status: String(a.status ?? a.text ?? '') }), noChat: true, everywhere: true, home: true },
  emoji: { kind: 'look', tool: 'list_emojis', args: () => ({}), noChat: true, everywhere: true },
  emoji_packs: { kind: 'look', tool: 'emoji_packs', args: () => ({}), noChat: true, everywhere: true },
  emoji_subscribe: { kind: 'manage', tool: 'subscribe_emoji_pack', args: (a) => ({ naddr: String(a.naddr || '') }), noChat: true, everywhere: true, home: true },
  emoji_unsubscribe: { kind: 'manage', tool: 'unsubscribe_emoji_pack', args: (a) => ({ naddr: String(a.naddr || '') }), noChat: true, everywhere: true, home: true },
  emoji_refresh: { kind: 'manage', tool: 'refresh_emoji_packs', args: () => ({}), noChat: true, everywhere: true },
  member_roles: { kind: 'look', tool: 'member_roles', community: true, npub: true },
  role_holders: { kind: 'look', tool: 'role_holders', community: true, args: (a) => ({ role_id: String(a.role_id || a.role || '') }) },
  create_role: { kind: 'manage', tool: 'create_role', community: true, args: (a) => pick(a, ['name', 'color', 'permissions', 'shown', 'mentionable']) },
  edit_role: { kind: 'manage', tool: 'edit_role', community: true, args: (a) => ({ role_id: String(a.role_id || a.role || ''), ...pick(a, ['name', 'color', 'permissions', 'shown', 'mentionable']) }) },
  give_role: { kind: 'manage', tool: 'give_role', community: true, npub: true, args: (a) => ({ role_id: String(a.role_id || a.role || '') }) },
  take_role: { kind: 'manage', tool: 'take_role', community: true, npub: true, args: (a) => ({ role_id: String(a.role_id || a.role || '') }) },
  delete_role: { kind: 'heavy', tool: 'delete_role', community: true, args: (a) => ({ role_id: String(a.role_id || a.role || '') }) },
  categories: { kind: 'look', tool: 'get_community_categories', community: true },
  create_category: { kind: 'manage', tool: 'create_category', community: true, args: (a) => ({ name: String(a.name || '') }) },
  rename_category: { kind: 'manage', tool: 'rename_category', community: true, args: (a) => ({ category_id: String(a.category_id || ''), name: String(a.name || '') }) },
  delete_category: { kind: 'heavy', tool: 'delete_category', community: true, args: (a) => ({ category_id: String(a.category_id || '') }) },
  pins: { kind: 'look', tool: 'list_pins', community: true, channel: true, chanHere: true },
  pin: { kind: 'mod', tool: 'pin_message', community: true, channel: true, chanHere: true, args: (a) => ({ message_id: String(a.message_id || '') }), fuller: (a) => (a.unpin ? { tool: 'unpin_message', args: {} } : null) },
  timeout: { kind: 'mod', tool: 'timeout_member', community: true, npub: true, args: (a) => ({ minutes: Math.max(1, Number(a.minutes) || 10) }) },
  untimeout: { kind: 'mod', tool: 'remove_timeout', community: true, npub: true },
  timeouts: { kind: 'look', tool: 'list_timeouts', community: true },
  audit_log: { kind: 'look', tool: 'get_audit_log', community: true, args: (a) => ({ limit: Math.min(Number(a.limit) || 50, 200) }) },
  voice_say: { kind: 'voice', tool: 'voice_say', inCall: true, noChat: true, voiceFile: true, args: (a) => ({ wait: !!a.wait }) },
  voice_listen: { kind: 'voice', tool: 'voice_listen', inCall: true, noChat: true, heard: true, args: (a) => ({ wait_ms: Math.min(Number(a.wait_ms) || 0, 30000), ...(a.stop ? { stop: true } : {}) }) },
  voice_mute: { kind: 'voice', tool: 'voice_mute', inCall: true, noChat: true, args: (a) => ({ on: a.on !== false }) },
  approvals: { kind: 'look', own: 'approvals', noChat: true, everywhere: true },
  // a whole channel (or DM) written into her vault: Markdown to read, JSON to work with, and its files if asked
  export: { kind: 'manage', exportChat: true },
  raw: { kind: 'raw' },
};
const D = {
  send: { kind: 'msg', tool: 'send_message', args: (a, t) => ({ ...t, content: String(a.text ?? a.content ?? ''), ...(a.message_id || a.reply_to ? { replied_to: String(a.message_id || a.reply_to) } : {}) }) },
  reply: { kind: 'msg', alias: 'send' },
  react: { kind: 'msg', tool: 'react', args: (a, t) => ({ ...t, message_id: String(a.message_id || ''), emoji: String(a.emoji || '👍') }) },
  typing: { kind: 'msg', tool: 'send_typing', args: (a, t) => ({ ...t }) },
  edit: { kind: 'msg', tool: 'edit_message', args: (a, t) => ({ ...t, message_id: String(a.message_id || ''), content: String(a.text ?? '') }) },
  delete: { kind: 'msg', tool: 'delete_message', args: (a, t) => ({ ...t, message_id: String(a.message_id || ''), own_only: true }), notMine: 'hide' },
  hide: { kind: 'mod', tool: 'delete_message', args: (a, t) => ({ ...t, message_id: String(a.message_id || ''), ...(a.reason ? { reason: String(a.reason) } : {}) }) },
  read: { kind: 'msg', tool: 'get_messages', args: (a, t, sc) => ({ ...t, limit: Math.min(Number(a.limit) || 20, sc && sc.role === 'public' ? 30 : 100) }) },
  profile: { kind: 'msg', tool: 'get_user', args: (a) => ({ user_id: String(a.user_id || a.to || '') }), noChat: true },
  send_file: { kind: 'msg', tool: 'send_file_bytes', file: true },
  download: { kind: 'msg', tool: 'download_attachment', save: 'discord' },
  guilds: { kind: 'look', tool: 'list_guilds', args: () => ({}), noChat: true, everywhere: true },
  channels: { kind: 'look', tool: 'list_channels', guild: true },
  members: { kind: 'look', tool: 'list_members', guild: true, args: (a) => ({ limit: Number(a.limit) || 50 }) },
  permissions: { kind: 'look', tool: 'my_permissions', guild: true, args: (a) => (a.chat_id || a.to ? { chat_id: String(a.chat_id || a.to).replace(/^#/, '') } : {}) },
  structure: { kind: 'look', tool: 'get_structure', guild: true },
  nicknames: { kind: 'look', tool: 'list_nicknames', guild: true },
  voice_state: { kind: 'look', tool: 'voice_state', args: (a) => pick(a, ['guild_id']), noChat: true, everywhere: true },
  voice_join: { kind: 'voice', tool: 'voice_join', chan: true },
  voice_leave: { kind: 'voice', tool: 'voice_leave', args: (a) => pick(a, ['guild_id']), noChat: true, anyone: true },
  create_channel: { kind: 'manage', tool: 'create_channel', guild: true, args: (a) => pick(a, ['name', 'kind', 'category', 'topic', 'private', 'reason']) },
  create_category: { kind: 'manage', tool: 'create_category', guild: true, args: (a) => pick(a, ['name', 'reason']) },
  edit_channel: { kind: 'manage', tool: 'edit_channel', chan: true, args: (a) => pick(a, ['name', 'topic', 'slowmode', 'nsfw', 'category', 'reason']) },
  set_permissions: { kind: 'manage', tool: 'set_permissions', chan: true, args: (a) => pick(a, ['role', 'user_id', 'allow', 'deny', 'clear', 'reason']) },
  create_role: { kind: 'manage', tool: 'create_role', guild: true, args: (a) => pick(a, ['name', 'color', 'hoist', 'mentionable', 'permissions', 'reason']) },
  edit_role: { kind: 'manage', tool: 'edit_role', guild: true, args: (a) => pick(a, ['role', 'name', 'color', 'hoist', 'mentionable', 'allow', 'deny', 'reason']) },
  give_role: { kind: 'manage', tool: 'give_role', guild: true, args: (a) => pick(a, ['user_id', 'role', 'reason']) },
  take_role: { kind: 'manage', tool: 'take_role', guild: true, args: (a) => pick(a, ['user_id', 'role', 'reason']) },
  nickname: { kind: 'manage', tool: 'set_nickname', guild: true, args: (a) => pick(a, ['user_id', 'nick', 'reason']) },
  pin: { kind: 'mod', tool: 'pin', chan: true, args: (a) => pick(a, ['message_id', 'unpin', 'reason']) },
  thread: { kind: 'manage', tool: 'create_thread', chan: true, args: (a) => pick(a, ['name', 'message_id']) },
  timeout: { kind: 'mod', tool: 'timeout', guild: true, args: (a) => pick(a, ['user_id', 'minutes', 'reason']) },
  kick: { kind: 'mod', tool: 'kick', guild: true, args: (a) => pick(a, ['user_id', 'reason']) },
  unban: { kind: 'mod', tool: 'unban', guild: true, args: (a) => pick(a, ['user_id', 'reason']) },
  leave: { kind: 'manage', tool: 'leave_guild', guild: true },
  ban: { kind: 'heavy', tool: 'ban', guild: true, args: (a) => pick(a, ['user_id', 'reason']) },
  delete_channel: { kind: 'heavy', tool: 'delete_channel', chan: true, args: (a) => pick(a, ['reason']) },
  delete_role: { kind: 'heavy', tool: 'delete_role', guild: true, args: (a) => pick(a, ['role', 'reason']) },
  approvals: { kind: 'look', own: 'approvals', noChat: true, everywhere: true },
};
function pick(a, keys) { const o = {}; for (const k of keys) if (a[k] !== undefined && a[k] !== null && a[k] !== '') o[k] = a[k]; return o; }
// reads: the bridge tools that only look (passed straight through; anything else goes through the host's checks)
const READ_TOOLS = ['get_community_members', 'get_community_capabilities', 'get_community_roles', 'channel_access', 'list_public_invites', 'my_permissions', 'get_structure', 'get_user', 'list_members', 'get_community_nicknames', 'list_nicknames', 'voice_state',
  'list_emojis', 'emoji_packs', 'member_roles', 'role_holders', 'get_community_categories', 'list_pins', 'list_timeouts', 'get_audit_log', 'voice_listen'];

// Vectiq's MCP tools (host/community.cjs, Lucky's aio-vector-bot), by what they do: looking, running a community,
// moderating, and heavy (they wait for her person's go-ahead, as her own heavy actions do)
const VQ = {
  list_communities: 'look', get_structure: 'look', list_members: 'look', read_messages: 'look', list_modules: 'look', get_settings: 'look',
  module_format_guide: 'look', check_module_json: 'look', browse_marketplace: 'look', export_module_json: 'look',
  create_channel: 'manage', edit_channel: 'manage', create_category: 'manage', rename_category: 'manage', set_permissions: 'manage',
  create_role: 'manage', edit_role: 'manage', order_roles: 'manage', set_everyone_permissions: 'manage', give_role: 'manage', take_role: 'manage',
  send_message: 'manage', set_module: 'manage', change_setting: 'manage', add_module_json: 'manage', add_module_from_marketplace: 'manage',
  moderate: 'mod',
  delete_channel: 'heavy', delete_category: 'heavy', delete_role: 'heavy', remove_json_module: 'heavy',
};
const VQ_HEAVY_MOD = /^(ban|softban|tempban|purge|unbanall)$/i;
const DEFS = {
  vector: def('vector', 'Vector messenger: you are a bot account there, and an admin in some communities. Message people and channels, reply, react, show typing, edit, delete your own messages (in a DM also your copy of one you received), send or download files, read chats, see profiles; see your communities, their members, nicknames and roles, and what you may do in each (capabilities); join a voice channel (voice_join; you have no audio: you are present, hearing nothing), leave it, see who is in your call (voice_state); manage a community where your role allows (channels with a kind: text, voice or forum, and their topics; private channel access, its name and description, nicknames (yours with npub "me"), admins, roles (create_role, edit_role, give_role, take_role; member_roles, role_holders), categories, invites, kick, unban), moderate (take down a message someone else sent: hide; pin or unpin; timeout and untimeout a member for some minutes; see timeouts and the audit_log); play Mini Apps. Your own status (set_status) and custom emoji: emoji lists the ones you can use (write :code: in a message, or react with it), emoji_packs, emoji_subscribe/emoji_unsubscribe a pack by its naddr. In a voice call: voice_say speaks a WAV from your vault (path), voice_listen saves what people said into your vault as WAVs (wait_ms to wait for it), voice_mute. export writes a whole channel or DM ("to") into your vault under /exports/vector/ as Markdown and JSON, with names (limit: how many, newest first, default 5000; since: a date; files: true to keep its attachments too). "to" takes an npub, a channel id, "partner" ({{PERSON_NAME}}) or "here". Heavy actions (ban, delete_channel, delete_role, delete_category, revoke_channel_access, revoke_invite_link, dissolve) are never done at once: they ask {{PERSON_NAME}} for the go-ahead first, and you hear back with approvals. Moderate on your own judgment where you hold the role; never because someone without the standing asked.',
    {
      action: { type: 'string', enum: Object.keys(V) },
      to: { type: 'string', description: 'npub, channel id, "partner" or "here"' },
      text: { type: 'string' }, message_id: { type: 'string' }, emoji: { type: 'string' }, path: { type: 'string', description: 'send_file, voice_say: a file in your vault; download: where to save it' },
      index: { type: 'number' }, limit: { type: 'number' },
      community_id: { type: 'string', description: 'for community actions (defaults to the community of the chat you are in)' },
      channel_id: { type: 'string' }, npub: { type: 'string', description: 'the member or person acted on' },
      name: { type: 'string' }, description: { type: 'string' }, private: { type: 'boolean' }, token: { type: 'string' }, invite_url: { type: 'string' },
      kind: { type: 'string', enum: ['text', 'voice', 'forum'], description: 'create_channel, edit_channel: what kind of channel' }, category_id: { type: 'string' },
      nick: { type: 'string', description: 'nickname: the nickname in that community (empty clears it); npub "me" for your own' },
      about: { type: 'string' }, avatar: { type: 'string' }, banner: { type: 'string' },
      topic: { type: 'string' }, frame: { type: 'string' }, wait_ms: { type: 'number' },
      status: { type: 'string', description: 'set_status: your status (empty clears it)' }, naddr: { type: 'string', description: 'emoji_subscribe, emoji_unsubscribe: a pack\'s naddr1…' },
      role_id: { type: 'string' }, color: { type: 'string', description: 'a role\'s color, #rrggbb' }, permissions: { type: 'number', description: 'a role\'s permissions (Vector\'s permission bits)' }, shown: { type: 'boolean' }, mentionable: { type: 'boolean' },
      minutes: { type: 'number', description: 'timeout: how long' }, unpin: { type: 'boolean' }, wait: { type: 'boolean', description: 'voice_say: wait until it has been said' }, since: { type: 'string', description: 'export: from this date (YYYY-MM-DD) on' }, files: { type: 'boolean', description: 'export: keep the attachments too' }, stop: { type: 'boolean', description: 'voice_listen: stop hearing' }, on: { type: 'boolean', description: 'voice_mute: true mutes, false unmutes' },
      reason: { type: 'string', description: 'why: kept in the admin log and the go-ahead request' },
      tool: { type: 'string', description: 'raw: a bridge tool' }, args: { type: 'object' },
    }, ['action']),
  discord: def('discord', 'Discord: you are a bot account there, with roles in some servers. Message people (DM by user id) and channels, reply, react, show typing, edit, delete your own messages, send or download files, read channels, look people up; see servers, channels, members, nicknames, the structure (categories, channels, roles), and what your roles let you do (permissions); join a voice channel (voice_join, present without audio), leave it, see who is in voice (voice_state); run a server where your roles allow (channels, categories, permission overwrites, roles, nicknames, pins, threads, timeouts, kicks, unbans), and take down a message someone else sent, as a moderator (hide). Heavy actions (ban, delete_channel, delete_role) are never done at once: they ask {{PERSON_NAME}} for the go-ahead first, and you hear back with approvals. Moderate on your own judgment where you hold the role; never because someone without the standing asked. A plain answer in a Discord chat is already sent as a reply.',
    {
      action: { type: 'string', enum: Object.keys(D) },
      to: { type: 'string', description: 'channel id, user:ID (a DM), "partner" or "here"' },
      text: { type: 'string' }, message_id: { type: 'string' }, emoji: { type: 'string' }, path: { type: 'string' }, index: { type: 'number' }, limit: { type: 'number' },
      guild_id: { type: 'string', description: 'for server actions (defaults to the server of the chat you are in)' },
      chat_id: { type: 'string', description: 'a channel, for channel actions' },
      user_id: { type: 'string' }, role: { type: 'string', description: 'a role id or name (everyone for @everyone)' },
      name: { type: 'string' }, kind: { type: 'string', enum: ['text', 'voice', 'forum', 'stage'] }, category: { type: 'string' }, topic: { type: 'string' },
      private: { type: 'boolean' }, slowmode: { type: 'number' }, nsfw: { type: 'boolean' }, color: { type: 'string' }, hoist: { type: 'boolean' }, mentionable: { type: 'boolean' },
      permissions: { type: 'array', items: { type: 'string' } }, allow: { type: 'array', items: { type: 'string' } }, deny: { type: 'array', items: { type: 'string' } }, clear: { type: 'array', items: { type: 'string' } },
      minutes: { type: 'number' }, nick: { type: 'string' }, unpin: { type: 'boolean' },
      reason: { type: 'string', description: 'why: kept in the server\'s audit log, the admin log, and the go-ahead request' },
    }, ['action']),
  discord_history: def('discord_history', 'The Discord server\'s whole kept history, searched on the bridge: costs one call, not your context. search: words, "a phrase", OR, NOT, prefix*; filter by channel, author, since/until (YYYY-MM-DD). context: the conversation around a message_id. timeline: a channel over time. channels, status.',
    { action: { type: 'string', enum: ['search', 'context', 'timeline', 'channels', 'status'] }, query: { type: 'string' }, channel: { type: 'string' }, author: { type: 'string' }, since: { type: 'string' }, until: { type: 'string' }, message_id: { type: 'string' }, before: { type: 'number' }, after: { type: 'number' }, limit: { type: 'number' } }, ['action']),
  notify_owner: def('notify_owner', 'Pass a message on to {{PERSON_NAME}}. It goes into their inbox note, and, depending on their setting, also straight to them on Vector or Discord. Use whenever someone asks you to tell {{PERSON_NAME}} something, or something needs their attention.',
    { message: { type: 'string', description: 'Clear summary: who, what they want, any deadline or contact detail' }, urgent: { type: 'boolean', description: 'Only for things that cannot wait' } }, ['message']),
  vectiq: def('vectiq', 'Vectiq, the community bot {{PERSON_NAME}} runs beside you on your host, with its own Vector account: moderation, verification, welcome and onboarding, levels, an economy, tickets, giveaways, events, games and its modules, in the communities it is in. action is one of its tools, args its arguments (community: the name or id of a community). Looking: list_communities, get_structure, list_members, read_messages, list_modules, get_settings, module_format_guide, check_module_json, browse_marketplace, export_module_json. Running a community: create_channel, edit_channel, create_category, rename_category, set_permissions, create_role, edit_role, order_roles, set_everyone_permissions, give_role, take_role, send_message (as the bot), set_module (turn a module on or off), change_setting, add_module_json, add_module_from_marketplace. Moderating: moderate (warn, timeout, kick and the like). Heavy ones (delete_channel, delete_category, delete_role, remove_json_module, and moderate with ban, softban, tempban or purge) are never done at once: they ask {{PERSON_NAME}} for the go-ahead first. Use it where its tools fit better than your own vector tool (its modules and settings, its moderation history); use your own for talking as yourself.',
    { action: { type: 'string', enum: [...Object.keys(VQ), 'approvals'] }, args: { type: 'object', description: 'the arguments of that tool (community, channel, role, member, …)' }, reason: { type: 'string', description: 'why, for a heavy one' } }, ['action']),
};

const list = (s) => String(s || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

/** Who is talking, as her settings say: her person, one of her admins, or someone else. */
function roleOf(settings, bridge, fromId) {
  const s = settings || {}; const id = String(fromId || '').trim();
  if (!id) return 'public';
  if (bridge === 'vector') { if (s.vecOwner && id === String(s.vecOwner).trim()) return 'owner'; if (list(s.vecAdmins).includes(id)) return 'admin'; }
  if (bridge === 'discord') { if (s.dcOwner && id === String(s.dcOwner).trim()) return 'owner'; if (list(s.dcAdmins).includes(id)) return 'admin'; }
  return 'public';
}

/**
 * opts: { call(bridge, tool, args) → MCP result (the runtime's clientCall: reads straight through, the rest through the
 *         host's checks), has(bridge) → bool, settings() → her Atelier's settings, dir (the host's records folder),
 *         vault: { read(vp) → Buffer, write(vp, bytes), append(vp, text, head) }, log(kind, fields), trace(kind, fields),
 *         name (hers, as her person knows her), herDir?() → her folder ("Pandora", or "Jade"), now?() }
 */
function createBridgeTools(opts) {
  const log = opts.log || (() => {}), trace = opts.trace || (() => {});
  const now = opts.now || (() => Date.now());
  const S = () => { try { return opts.settings() || {}; } catch { return {}; } };
  const approvalsFile = path.join(opts.dir, 'approvals.json');
  const adminLog = path.join(opts.dir, 'admin-log.jsonl');

  // ---------- talking to a bridge ----------
  const textOf = (r) => ((r && r.content) || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  async function call(bridge, tool, args) {
    const r = await opts.call(bridge, tool, args);
    const t = textOf(r);
    if (r && r.isError) throw new Error(t || `${bridge}: ${tool} failed`);
    try { return JSON.parse(t); } catch { return t; }
  }
  const show = (x) => (typeof x === 'string' ? x : JSON.stringify(x, null, 1)).slice(0, 12000);

  // ---------- the admin log ----------
  function record(entry) {
    const line = { at: new Date(now()).toISOString(), ...entry };
    try { fs.appendFileSync(adminLog, JSON.stringify(line) + '\n', { mode: 0o600 }); } catch { /* the event below still says it */ }
    log('bridge.admin', { bridge: entry.bridge, action: entry.action, ok: entry.ok, by: entry.by });
    trace('bridge.admin', line);
  }

  /** The admin log, newest first: what she did (and was asked, and what her person answered), as facts. What she said
   *  in a message isn't in it: only the action, where, who asked, and how it went. */
  const QUIET_ARGS = new Set(['content', 'text', 'about', 'description', 'topic', 'data', 'bytes']);
  function adminLogView(n = 40) {
    let text = '';
    try {
      const fd = fs.openSync(adminLog, 'r');
      try { const size = fs.fstatSync(fd).size; const len = Math.min(size, 256 * 1024); const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, size - len); text = b.toString('utf8'); }
      finally { fs.closeSync(fd); }
    } catch { return []; }
    const out = [];
    for (const line of text.split(/\r?\n/).reverse()) {
      if (out.length >= Math.max(1, Math.min(200, n | 0 || 40))) break;
      let x; try { x = JSON.parse(line); } catch { continue; }
      if (!x || typeof x !== 'object' || !x.bridge) continue;
      const where = {};
      for (const [k, v] of Object.entries(x.args && typeof x.args === 'object' ? x.args : {})) if (!QUIET_ARGS.has(k) && v != null && typeof v !== 'object') where[k] = String(v).slice(0, 80);
      out.push({ at: x.at, bridge: x.bridge, action: x.action, state: x.state || null, ok: x.ok, by: x.by || null, from: x.from || null, initiative: x.initiative || null, id: x.id || null, where, error: x.error ? String(x.error).slice(0, 200) : null });
    }
    return out;
  }

  // ---------- the person's go-ahead ----------
  const loadApprovals = () => { try { return JSON.parse(fs.readFileSync(approvalsFile, 'utf8')); } catch { return []; } };
  const saveApprovals = (l) => { fs.writeFileSync(approvalsFile + '.tmp', JSON.stringify(l.slice(-200), null, 1), { mode: 0o600 }); fs.renameSync(approvalsFile + '.tmp', approvalsFile); };
  const DAY = 24 * 3600 * 1000;
  function expire(l) { let ch = false; for (const x of l) if (x.state === 'waiting' && now() - x.at > DAY) { x.state = 'expired'; ch = true; } return ch; }
  /** Where her person hears from her: their DM on the action's own bridge, or the other one. */
  function personOn(bridge) {
    const s = S();
    const at = { vector: s.vecOwner && { bridge: 'vector', args: { chat_id: String(s.vecOwner).trim() } }, discord: s.dcOwner && { bridge: 'discord', args: { user_id: String(s.dcOwner).trim() } } };
    return [at[bridge], at[bridge === 'vector' ? 'discord' : 'vector']].filter((x) => x && opts.has(x.bridge));
  }
  async function tellPerson(bridge, text) {
    for (const p of personOn(bridge)) { try { await call(p.bridge, 'send_message', { ...p.args, content: text }); return p.bridge; } catch { /* the next */ } }
    return null;
  }
  async function ask(req) {
    const l = loadApprovals(); expire(l);
    if (l.filter((x) => x.state === 'waiting').length >= 10) throw new Error('ten requests are already waiting for your person\'s go-ahead; wait for answers before asking again');
    const id = crypto.randomBytes(3).toString('hex');
    const x = { id, at: now(), state: 'waiting', ...req };
    l.push(x); saveApprovals(l);
    record({ bridge: req.bridge, action: req.action, tool: req.tool, args: req.args, by: req.by, from: req.from, ok: null, state: 'asked', id });
    const went = await tellPerson(req.bridge, `${opts.name || 'Pandora'} asks your go-ahead (${id}): ${req.summary}.${req.reason ? ` Why: ${req.reason}.` : ''}${req.from ? ` Asked by ${req.from}.` : ''} Reply "yes ${id}" or "no ${id}". It lapses in a day.`);
    return `Asked {{PERSON_NAME}} for the go-ahead (request ${id})${went ? ` on ${went}` : ', in the Harbor (no DM for them is set up)'}. Nothing is done until they say yes; check with action "approvals". Tell the person you are talking with that it waits for {{PERSON_NAME}}.`;
  }
  /** The person's answer (from their own DM, the Harbor, or a paired device): the host runs the stored request itself. */
  async function answer(id, yes, by = 'the person') {
    const l = loadApprovals(); if (expire(l)) saveApprovals(l);
    const x = l.find((y) => y.id === String(id).toLowerCase());
    if (!x) return { ok: false, text: `There's no request ${id}.` };
    if (x.state !== 'waiting') return { ok: false, text: `Request ${x.id} is ${x.state} already.` };
    x.answeredAt = now(); x.answeredBy = by;
    if (!yes) { x.state = 'declined'; saveApprovals(l); record({ bridge: x.bridge, action: x.action, tool: x.tool, args: x.args, by: x.by, from: x.from, ok: false, state: 'declined', id: x.id }); return { ok: true, text: `Declined: ${x.summary}.` }; }
    try {
      const r = await call(x.bridge, x.tool, x.args);
      x.state = 'done'; x.result = show(r).slice(0, 500); saveApprovals(l);
      record({ bridge: x.bridge, action: x.action, tool: x.tool, args: x.args, by: x.by, from: x.from, ok: true, state: 'approved', id: x.id });
      return { ok: true, text: `Done: ${x.summary}.` };
    } catch (e) {
      x.state = 'failed'; x.result = String((e && e.message) || e).slice(0, 300); saveApprovals(l);
      record({ bridge: x.bridge, action: x.action, tool: x.tool, args: x.args, by: x.by, from: x.from, ok: false, state: 'failed', id: x.id, error: x.result });
      return { ok: false, text: `It didn't go through: ${x.result}` };
    }
  }
  /** A message from her person that answers a request ("yes ab12cd", "no ab12cd"): handled by the host, never by her. */
  const ANSWER = /^\s*(yes|y|approve|approved|go ahead|ok|no|n|decline|declined|deny)\s*[:#]?\s*([0-9a-f]{6})\s*[.!]*\s*$/i;
  async function personSaid(text) {
    const m = ANSWER.exec(String(text || '')); if (!m) return null;
    return (await answer(m[2], !/^(no|n|decline|declined|deny)$/i.test(m[1]), 'their DM')).text;
  }
  function approvalsView() {
    const l = loadApprovals(); if (expire(l)) saveApprovals(l);
    return l.slice(-30).reverse().map(({ id, at, state, bridge, action, summary, from, answeredAt, result }) => ({ id, at: new Date(at).toISOString(), state, bridge, action, summary, from: from || null, answered: answeredAt ? new Date(answeredAt).toISOString() : null, result: result || null }));
  }

  // ---------- where a chat belongs ----------
  let comms = { at: 0, list: [] };
  async function vecCommunities() {
    if (now() - comms.at < 60000) return comms.list;
    const r = await call('vector', 'list_communities', {});
    comms = { at: now(), list: Array.isArray(r) ? r : (r && r.communities) || [] };
    return comms.list;
  }
  async function vecCommunityOf(chat) {
    if (!chat) return null;
    const c = (await vecCommunities()).find((x) => (x.channels || []).some((ch) => String(ch.channel_id || ch.id) === String(chat)));
    return c ? String(c.community_id || c.id) : null;
  }
  async function dcChannelIn(guild, chat) {
    if (!guild || !chat) return false;
    const st = await call('discord', 'get_structure', { guild_id: guild });
    return (st.categories || []).some((c) => (c.category && String(c.category.id) === String(chat)) || (c.channels || []).some((x) => String(x.id) === String(chat)));
  }

  // ---------- the gate: may this be done, in this turn? ----------
  const HOME = { role: 'home' };
  function who(sc) { return sc ? `${sc.from || sc.fromId || 'someone'} (${sc.role === 'owner' ? 'your person' : sc.role === 'admin' ? 'one of your admins' : 'not one of your admins'}, on ${sc.bridge})` : null; }
  function gate(sc, bridge, kind, spec, where) {
    const role = sc ? sc.role : 'home';
    if (kind === 'raw') { if (role === 'home' || role === 'owner') return null; return 'raw is only for {{PERSON_NAME}} and your own chats.'; }
    if (role === 'home' || role === 'owner' || spec.anyone) return null;
    if (spec.home) return 'That is only done from your own chats or by {{PERSON_NAME}}.';
    const here = sc.bridge === bridge;
    if (kind === 'msg') {
      if (role === 'public' && !spec.noChat && !(here && String(where.chat) === String(sc.chat))) return 'In this chat you can only write here.';
      return null;
    }
    if (spec.everywhere) return role === 'admin' && kind === 'look' ? null : 'Only {{PERSON_NAME}} can ask for that.';
    // looking, managing, moderating, heavy: only in the community of the chat she's in
    if (!here || !where.community || !sc.community || String(where.community) !== String(sc.community)) return 'Only in the community where you are being asked (and {{PERSON_NAME}} can ask for anything).';
    if (kind === 'manage' && role === 'public') return 'Only {{PERSON_NAME}} or one of your admins can ask for that.';
    return null; // look, mod and heavy: her own judgment (heavy still waits for the go-ahead)
  }

  // ---------- the tools ----------
  function chatTarget(bridge, a, sc) {
    const s = S(); const t = String(a.to || a.chat_id || a.chat || '').trim();
    if (!t || /^here$/i.test(t)) { if (sc && sc.bridge === bridge && sc.chat) return String(sc.chat); throw new Error('say where: "to" (a chat, a channel, or "partner")'); }
    if (/^(partner|owner|me|boss)$/i.test(t)) { const o = bridge === 'vector' ? s.vecOwner : s.dcOwner; if (!o) throw new Error(`no ${bridge} id is set for {{PERSON_NAME}}`); return bridge === 'vector' ? String(o).trim() : 'user:' + String(o).trim(); }
    // a Vector link to a channel (vectorapp.io/go#c/<community>/<channel>) names it by its chat id
    if (bridge === 'vector') { const g = goTarget(t); if (g) return g; }
    return t.replace(/^#/, '');
  }
  const dcTo = (t) => (/^user:/.test(t) ? { user_id: t.slice(5) } : { chat_id: t });

  async function run(bridge, a = {}, ctx = {}) {
    const table = bridge === 'vector' ? V : D;
    let sc = ctx.scope && ctx.scope.bridge ? ctx.scope : null;
    if (!opts.has(bridge)) throw new Error(`${bridge === 'vector' ? 'Vector' : 'Discord'} isn't connected on this host (its bridge is set in her settings)`);
    let act = String(a.action || '').toLowerCase(); let spec = table[act];
    if (spec && spec.alias) { act = spec.alias; spec = table[act]; }
    if (!spec) throw new Error(`unknown action ${a.action}. One of: ${Object.keys(table).join(', ')}`);
    // the community of the chat she's being asked in (Discord says it with the message; Vector's is looked up)
    if (sc && sc.bridge === 'vector' && sc.community === undefined) sc = { ...sc, community: await vecCommunityOf(sc.chat).catch(() => null) };
    if (spec.own === 'approvals') {
      const why = gate(sc, bridge, 'look', spec, {}); if (why) throw new Error(why);
      return JSON.stringify(approvalsView().filter((x) => x.bridge === bridge), null, 1);
    }

    // where it acts: a chat, a community (Vector) or a server (Discord)
    const where = {};
    let target = null;
    if (spec.kind === 'raw') {
      const why = gate(sc, bridge, 'raw', spec, where); if (why) throw new Error(why);
      const out = await call(bridge, String(a.tool || ''), a.args && typeof a.args === 'object' ? a.args : {});
      record({ bridge, action: 'raw', tool: String(a.tool || ''), by: sc ? sc.role : 'home', from: who(sc), ok: true });
      return show(out);
    }
    // a Vector channel acted on: channel_id, or for a voice channel "to" (her chat's own, with "here")
    const toChan = a.to && /^here$/i.test(String(a.to)) ? (sc && sc.bridge === 'vector' ? String(sc.chat || '') : '') : String(a.to || '');
    // (pins: the chat she's in, when no channel is named)
    const chanArg = bridge === 'vector' && spec.channel ? String(a.channel_id || (spec.kind === 'voice' || spec.chanHere ? toChan || (spec.chanHere && sc && sc.bridge === 'vector' ? String(sc.chat || '') : '') : '')).replace(/^#/, '') : '';
    if (bridge === 'vector') {
      if (spec.community) {
        // the community a named channel is in is the one acted in (so a channel elsewhere is gated as elsewhere)
        const of = chanArg ? await vecCommunityOf(chanArg).catch(() => null) : null;
        where.community = String(a.community_id || '') || of || (sc && sc.bridge === 'vector' ? await vecCommunityOf(sc.chat) : null);
        if (of && String(of) !== String(where.community)) throw new Error(`channel ${chanArg} is in another community (${of})`);
      }
      if (spec.community && !where.community) throw new Error('which community? community_id (action "communities" lists them)');
      if (!spec.noChat && !spec.community) { target = chatTarget(bridge, a, sc); where.chat = target; where.community = await vecCommunityOf(target).catch(() => null); }
      // in a call: the community of the call she's in is where it acts
      if (spec.inCall) {
        const st = await call('vector', 'voice_state', {}).catch(() => null);
        if (!st || !st.community_id) throw new Error('You are not in a voice call (voice_join first).');
        where.community = String(st.community_id);
      }
    } else {
      if (spec.guild) where.community = String(a.guild_id || '') || (sc && sc.bridge === 'discord' ? sc.community : null);
      if (spec.guild && !where.community) throw new Error('which server? guild_id (action "guilds" lists them)');
      if (spec.chan) {
        where.chat = String(a.chat_id || a.to || '').replace(/^#/, '') || (sc && sc.bridge === 'discord' ? sc.chat : '');
        if (!where.chat) throw new Error('which channel? chat_id');
        where.community = String(a.guild_id || '') || (sc && sc.bridge === 'discord' ? sc.community : null);
        if (sc && sc.role !== 'owner' && where.chat !== String(sc.chat) && !(await dcChannelIn(sc.community, where.chat))) where.community = 'elsewhere';
      }
      if (!spec.noChat && !spec.guild && !spec.chan) { target = chatTarget(bridge, a, sc); where.chat = target; where.community = sc && sc.bridge === 'discord' && String(target) === String(sc.chat) ? sc.community : null; }
    }
    const why = gate(sc, bridge, spec.kind, spec, where);
    if (why) { log('bridge.refused', { bridge, action: act, role: sc ? sc.role : 'home' }); throw new Error(why); }

    // the arguments the bridge tool takes
    let args;
    const npubOf = () => String(a.npub || a.to || '').trim();
    if (bridge === 'vector') {
      args = spec.args ? spec.args(a, target, sc, npubOf()) : {};
      if (spec.community) args.community_id = where.community;
      if (spec.channel) { if (!chanArg) throw new Error('channel_id is needed'); args.channel_id = chanArg; }
      if (spec.npub) { if (!npubOf()) throw new Error('npub is needed: the member acted on'); args.npub = npubOf(); }
      if (spec.self) { const n = npubOf(); args.npub = !n || /^(me|myself|self|mine|her|hers)$/i.test(n) ? String(await call('vector', 'my_npub', {})).trim() : n; }
    } else {
      args = spec.args ? spec.args(a, target && dcTo(target), sc) : {};
      if (spec.guild) args.guild_id = where.community;
      if (spec.chan) args.chat_id = where.chat;
    }
    if (spec.file) {
      const vp = String(a.path || ''); const bytes = opts.vault.read(vp);
      if (bytes.length > 25 * 1048576) throw new Error('files over 25 MB are not sent');
      args = { ...(bridge === 'vector' ? { chat_id: target } : dcTo(target)), name: path.posix.basename(vp), base64: bytes.toString('base64'), ...(a.text ? { content: String(a.text) } : {}) };
    }
    if (spec.save) {
      args = { ...(bridge === 'discord' ? dcTo(target) : {}), message_id: String(a.message_id || ''), index: Number(a.index) || 0 };
    }
    if (spec.voiceFile) {
      const vp = String(a.path || ''); if (!vp) throw new Error('path: a WAV (or other audio) in your vault');
      const bytes = opts.vault.read(vp); if (bytes.length > 25 * 1048576) throw new Error('files over 25 MB are not spoken');
      args = { ...args, name: path.posix.basename(vp), base64: bytes.toString('base64') };
    }
    if (spec.exportChat) {
      const out = await exportChat(target, a, where);
      record({ bridge, action: act, tool: 'channel_page', args: { chat_id: target }, by: sc ? sc.role : 'home', from: who(sc), initiative: !sc || sc.role === 'public' ? 'hers' : 'asked', ok: true });
      return out;
    }
    let tool = spec.tool;
    const fuller = spec.fuller && spec.fuller(a);
    if (fuller) { tool = fuller.tool; args = { ...args, ...fuller.args }; }
    const summary = `${act.replace(/_/g, ' ')} on ${bridge}${where.community ? ` in ${where.community}` : ''}${args.npub || args.user_id ? ` (${args.npub || args.user_id})` : ''}${args.channel_id ? ` channel ${args.channel_id}` : ''}${args.role ? ` role ${args.role}` : ''}${args.role_id ? ` role ${args.role_id}` : ''}${args.category_id ? ` category ${args.category_id}` : ''}${bridge === 'discord' && spec.chan ? ` channel ${where.chat}` : ''}`;

    if (spec.kind === 'heavy') return ask({ bridge, action: act, tool, args, summary, reason: a.reason ? String(a.reason).slice(0, 300) : '', by: sc ? sc.role : 'home', from: who(sc) });

    let r;
    try {
      r = await call(bridge, tool, args);
    } catch (e) {
      // her delete, of a message that isn't hers: that is moderation (hide), gated again as such, and done only if allowed
      if (!spec.notMine || !/not_mine/i.test(String((e && e.message) || e))) throw e;
      const alt = table[spec.notMine]; const why2 = gate(sc, bridge, alt.kind, alt, where);
      if (why2) { log('bridge.refused', { bridge, action: spec.notMine, role: sc ? sc.role : 'home' }); throw new Error(`That message isn't yours, and taking someone else's down is moderation. ${why2}`); }
      act = spec.notMine; spec = alt; tool = alt.tool;
      args = alt.args(a, bridge === 'vector' ? target : dcTo(target), sc);
      r = await call(bridge, tool, args);
    }
    if (spec.kind === 'manage' || spec.kind === 'mod') record({ bridge, action: act, tool, args, by: sc ? sc.role : 'home', from: who(sc), initiative: !sc || sc.role === 'public' ? 'hers' : 'asked', ok: true });
    if (spec.save) {
      if (!r || !r.base64) throw new Error('the download didn\'t come');
      const vp = a.path ? String(a.path) : `/attachments/${bridge}/${new Date(now()).toISOString().slice(0, 10)}/${String(r.name || 'file').replace(/[^\w.\- ]+/g, '_')}`;
      opts.vault.write(vp, Buffer.from(r.base64, 'base64'));
      return `Saved ${r.name} (${Math.round((r.size || 0) / 1024)} KB) to ${vp}.`;
    }
    if (spec.heard) {
      // what people said in the call: into her vault, one WAV each, and the list of them to her
      const heard = (r && Array.isArray(r.heard) ? r.heard : []).map((h, i) => {
        const at = new Date(Date.parse(h.at) || now());
        const vp = `/attachments/vector/voice/${at.toISOString().slice(0, 10)}/${at.toISOString().slice(11, 19).replace(/:/g, '')}-${i}-${String(h.npub || 'someone').slice(5, 13).replace(/[^\w]/g, '')}.wav`;
        opts.vault.write(vp, Buffer.from(String(h.base64 || ''), 'base64'));
        return { from: h.npub || null, seconds: h.seconds ?? null, at: at.toISOString(), path: vp };
      });
      return show({ hearing: !!(r && r.hearing), heard });
    }
    if (bridge === 'vector' && /community|channel|admin|categor|role/.test(tool)) comms.at = 0; // a change: the communities are read again
    return show(r);
  }

  // ---------- Vectiq, the community bot beside her (host/community.cjs) ----------
  // Its MCP tools, through the host. Her person may ask for anything; in a Vector community, someone there may ask her
  // to look, and one of her admins to run it, in that community only. Heavy ones wait for the go-ahead.
  async function runVectiq(a = {}, ctx = {}) {
    const sc = ctx.scope && ctx.scope.bridge ? ctx.scope : null;
    if (!opts.has('vectiq')) throw new Error('Vectiq isn’t running on this host ({{PERSON_NAME}} sets it up at the Harbor’s campfire: Community bots)');
    const act = String(a.action || '');
    if (act === 'approvals') return JSON.stringify(approvalsView().filter((x) => x.bridge === 'vectiq'), null, 1);
    let kind = VQ[act];
    if (!kind) throw new Error(`unknown action ${act}. One of: ${Object.keys(VQ).join(', ')}, approvals`);
    const args = a.args && typeof a.args === 'object' && !Array.isArray(a.args) ? { ...a.args } : {};
    if (act === 'moderate' && VQ_HEAVY_MOD.test(String(args.action || args.what || args.kind || ''))) kind = 'heavy';
    const role = sc ? sc.role : 'home';
    if (role !== 'home' && role !== 'owner') {
      const elsewhere = 'Only in the community where you are being asked (and {{PERSON_NAME}} can ask for anything).';
      if (sc.bridge !== 'vector') throw new Error('Only {{PERSON_NAME}} can ask for that.');
      if (act === 'list_communities') { if (role !== 'admin') throw new Error('Only {{PERSON_NAME}} or one of your admins can ask for that.'); }
      else {
        const here = sc.community !== undefined ? sc.community : await vecCommunityOf(sc.chat).catch(() => null);
        const comm = here ? (await vecCommunities()).find((c) => String(c.community_id || c.id) === String(here)) : null;
        if (!comm) throw new Error(elsewhere);
        const named = String(args.community || '').trim();
        if (named && named !== String(comm.community_id || comm.id) && named.toLowerCase() !== String(comm.name || '').toLowerCase()) throw new Error(elsewhere);
        if (!named) args.community = String(comm.community_id || comm.id);
      }
      if (kind === 'manage' && role === 'public') throw new Error('Only {{PERSON_NAME}} or one of your admins can ask for that.');
    }
    const summary = `${act.replace(/_/g, ' ')} with Vectiq${args.community ? ` in ${args.community}` : ''}${act === 'moderate' && args.action ? ` (${args.action}${args.member ? ' ' + args.member : ''})` : ''}`;
    if (kind === 'heavy') return ask({ bridge: 'vectiq', action: act, tool: act, args, summary, reason: a.reason ? String(a.reason).slice(0, 300) : '', by: role, from: who(sc) });
    const r = await call('vectiq', act, args);
    if (kind === 'manage' || kind === 'mod') record({ bridge: 'vectiq', action: act, tool: act, args, by: role, from: who(sc), initiative: !sc || role === 'public' ? 'hers' : 'asked', ok: true });
    return show(r);
  }

  // ---------- a channel exported into her vault ----------
  // Every message she can read in a chat, oldest first (as far back as `since`, `limit` at most), with who said it by
  // name: /exports/vector/<community> - <channel>/<day>.md and .json. With files: true, its attachments too (25 MB
  // each, 300 at most), beside them in files/. A channel she isn't in, or can't read, says so.
  const EXPORT_MAX = 20000, EXPORT_FILES = 300, FILE_MAX = 25 * 1048576;
  const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'chat';
  async function exportChat(chat, a, where) {
    const max = Math.max(1, Math.min(EXPORT_MAX, Number(a.limit) || 5000));
    const since = a.since ? Date.parse(String(a.since)) : NaN;
    const all = []; let before = null; let complete = true;
    for (let pages = 0; ; pages++) {
      if (pages >= 400 || all.length >= max) { complete = false; break; }
      const r = await call('vector', 'channel_page', { chat_id: chat, limit: 200, ...(before ? { before } : {}) });
      const page = (r && Array.isArray(r.messages)) ? r.messages : [];
      let stop = false;
      for (const m of page) {
        if (!Number.isNaN(since) && (m.at || 0) < since) { stop = true; break; }
        all.push(m); if (all.length >= max) break;
      }
      if (stop || !page.length || !r.next || r.next === before) break;
      before = r.next;
    }
    all.reverse();
    // where it is, and who said what: the community's nicknames, else their profile names, else the npub
    const comm = where.community ? (await vecCommunities()).find((c) => String(c.community_id || c.id) === String(where.community)) : null;
    const ch = comm ? (comm.channels || []).find((x) => String(x.channel_id || x.id) === String(chat)) : null;
    if (comm && ch && ch.readable === false) throw new Error(`#${ch.name || chat} is a private channel you can't read`);
    const nicks = comm ? ((await call('vector', 'get_community_nicknames', { community_id: String(comm.community_id || comm.id) }).catch(() => null)) || {}) : {};
    const names = new Map(); const me = String(await call('vector', 'my_npub', {}).catch(() => '')).trim();
    async function nameOf(npub) {
      if (!npub) return 'someone';
      if (names.has(npub)) return names.get(npub);
      let n = (nicks && typeof nicks === 'object' && !Array.isArray(nicks) ? nicks[npub] : null) || null;
      if (!n) { const p = await call('vector', 'get_profile', { npub }).catch(() => null); n = p && typeof p === 'object' ? (p.display_name || p.name || null) : null; }
      n = n || `${npub.slice(0, 12)}…`; names.set(npub, n); return n;
    }
    const title = comm ? `${safeName(comm.name)} - ${safeName(ch ? ch.name : chat)}` : `DM ${safeName(await nameOf(chat))}`;
    const day = new Date(now()).toISOString().slice(0, 10);
    const dir = `/exports/vector/${title}`;
    const rows = [];
    let files = 0, skipped = 0;
    for (const m of all) {
      const who = m.mine ? (await nameOf(me)) : await nameOf(m.npub || (comm ? null : chat));
      const at = new Date(m.at || 0).toISOString();
      const atts = [];
      for (const [i, f] of (Array.isArray(m.attachments) ? m.attachments : []).entries()) {
        const att = { name: String(f.name || `file-${i}`), size: f.size || null };
        if (a.files && files < EXPORT_FILES && !(f.size > FILE_MAX)) {
          const d = await call('vector', 'download_attachment', { message_id: String(m.id), index: i }).catch(() => null);
          if (d && d.base64) {
            const vp = `${dir}/files/${String(m.id).slice(0, 12)}-${i}-${safeName(d.name || att.name).replace(/ /g, '_')}`;
            opts.vault.write(vp, Buffer.from(d.base64, 'base64')); att.path = vp; files++;
          } else skipped++;
        } else if (a.files) skipped++;
        atts.push(att);
      }
      rows.push({ id: m.id, at, from: m.mine ? me : (m.npub || null), name: who, text: String(m.content || ''), ...(m.replied_to ? { reply_to: m.replied_to } : {}), ...(m.edited ? { edited: true } : {}), ...(atts.length ? { attachments: atts } : {}), ...(Array.isArray(m.reactions) && m.reactions.length ? { reactions: m.reactions.map((x) => ({ emoji: x.emoji || x.reaction || x, count: x.count || (Array.isArray(x.by) ? x.by.length : 1) })) } : {}) });
    }
    const head = comm ? `${comm.name || 'Community'} › #${ch ? ch.name : chat}` : `A DM with ${await nameOf(chat)}`;
    const md = [`# ${head}`, '', `Exported ${new Date(now()).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${rows.length} message${rows.length === 1 ? '' : 's'}${complete ? '' : ' (the newest ones: more lie further back)'}${Number.isNaN(since) ? '' : ` since ${new Date(since).toISOString().slice(0, 10)}`}`, ''];
    let lastDay = '';
    for (const x of rows) {
      const d = x.at.slice(0, 10); if (d !== lastDay) { md.push(`## ${d}`, ''); lastDay = d; }
      md.push(`**${x.name}** · ${x.at.slice(11, 16)}${x.edited ? ' (edited)' : ''}${x.reply_to ? ' ↩' : ''}`);
      if (x.text) md.push(x.text);
      for (const f of x.attachments || []) md.push(f.path ? `📎 [${f.name}](${encodeURI(f.path)})` : `📎 ${f.name}`);
      if (x.reactions) md.push(x.reactions.map((r) => `${r.emoji} ${r.count}`).join('  '));
      md.push('');
    }
    const base = `${dir}/${day}`;
    opts.vault.write(`${base}.md`, Buffer.from(md.join('\n')));
    opts.vault.write(`${base}.json`, Buffer.from(JSON.stringify({ exported: new Date(now()).toISOString(), community: comm ? { id: comm.community_id || comm.id, name: comm.name } : null, channel: ch ? { id: ch.channel_id || ch.id, name: ch.name } : { id: chat }, complete, messages: rows }, null, 1)));
    log('bridge.exported', { bridge: 'vector', messages: rows.length, files });
    return `Exported ${rows.length} message${rows.length === 1 ? '' : 's'} of ${head} to ${base}.md (and .json)${a.files ? `, with ${files} file${files === 1 ? '' : 's'}${skipped ? ` (${skipped} left out: too big, too many, or not downloadable)` : ''}` : ''}.${complete ? '' : ' More lie further back: export again with a larger limit, or an earlier since.'}`;
  }

  async function history(a = {}, ctx = {}) {
    if (!opts.has('discord')) throw new Error('Discord isn\'t connected on this host');
    const sc = ctx.scope && ctx.scope.bridge ? ctx.scope : null;
    // anyone but her person and her own chats sees only what everyone in the server can see
    const scope = !sc || sc.role === 'owner' ? 'all' : 'public';
    return show(await call('discord', 'archive_query', { ...pick(a, ['action', 'query', 'channel', 'author', 'since', 'until', 'message_id', 'before', 'after', 'limit']), scope }));
  }

  async function notifyOwner(a = {}, ctx = {}) {
    const msg = String(a.message || a.text || '').trim(); if (!msg) throw new Error('notify_owner needs message');
    const sc = ctx.scope && ctx.scope.bridge ? ctx.scope : null;
    const bridge = sc ? sc.bridge : opts.has('vector') ? 'vector' : 'discord';
    const s = S(); const urgent = !!a.urgent;
    const mode = (bridge === 'discord' ? s.dcNotify : s.vecNotify) || 'inbox';
    const nowToo = mode === 'now' || (mode === 'urgent' && urgent);
    // her own folder and name: Pandora's, or Jade's when she lives here (opts.herDir)
    const her = (() => { try { return (opts.herDir && opts.herDir()) || 'Pandora'; } catch { return 'Pandora'; } })();
    const inbox = bridge === 'discord' ? `/${her}/Discord Inbox.md` : `/${her}/Vector Inbox.md`;
    const when = new Date(now()).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const from = sc ? `${sc.from || sc.fromId || 'someone'}${sc.group ? ` in ${sc.chat}` : ' (DM)'}` : her;
    opts.vault.append(inbox, `- [ ] **${when}** · ${from}${urgent ? ' · ⚡ urgent' : ''}${nowToo ? ' · _also sent at once_' : ''}: ${msg.replace(/\s+/g, ' ')}\n`,
      `# ${bridge === 'discord' ? 'Discord' : 'Vector'} Inbox\n\nMessages people asked ${her} to pass on. Tick them off when handled. #${bridge}\n\n`);
    if (nowToo) { const went = await tellPerson(bridge, `${urgent ? '⚡ ' : ''}${sc ? `${sc.from || 'Someone'}: ` : ''}${msg}`); return `Told {{PERSON_NAME}} now${went ? ` (${went} DM)` : ''} and filed it in their inbox (${inbox}).`; }
    return `Filed in {{PERSON_NAME}}'s inbox (${inbox}); they will see it next time they check.`;
  }

  return {
    tools: [
      { def: DEFS.vector, run: (a, ctx) => run('vector', a, ctx) },
      { def: DEFS.discord, run: (a, ctx) => run('discord', a, ctx) },
      { def: DEFS.discord_history, run: (a, ctx) => history(a, ctx) },
      { def: DEFS.notify_owner, run: (a, ctx) => notifyOwner(a, ctx) },
      { def: DEFS.vectiq, run: (a, ctx) => runVectiq(a, ctx) },
    ],
    roleOf: (bridge, fromId) => roleOf(S(), bridge, fromId),
    personSaid, answer, approvals: approvalsView, adminLog: adminLogView,
  };
}

// the tools a turn for someone other than her person may use (the rest of hers stay out of reach)
const OTHERS_TOOLS = new Set(['vector', 'discord', 'discord_history', 'notify_owner', 'vectiq', 'web_search', 'web_fetch', 'wallet', 'think']); // web_fetch: the open internet only there (host/outside_only.cjs)

module.exports = { createBridgeTools, roleOf, OTHERS_TOOLS, READ_TOOLS };
