// The host is her bridge to Vector and Discord. It runs each bridge itself (the Atelier's own pandora-vector and
// pandora-discord programs, started and kept running as the host's children, or reached where they already run) and
// is the only thing that talks to them:
//   - it reads new messages from each bridge all the time, napping or not, into the durable queue (host/queue.cjs),
//     so nothing is lost while she can't answer;
//   - the Atelier reaches the bridge through the host (/bridges/<name>/mcp), with the very same tools it uses today,
//     so its Vector and Discord behaviour stays as it is. The host hands it the messages it may answer now, and checks
//     everything it sends (host/runtime.cjs): switches, provider error text, and the redactor.

'use strict';
const { spawn } = require('node:child_process');

// Bridge tools that only read: always passed through. Anything else could put something in front of people, so it
// goes through the host's checks (an unknown tool counts as one that sends).
const READS = new Set(['get_new_messages', 'get_new_events', 'status', 'list_guilds', 'list_channels', 'list_chats', 'list_communities', 'list_pending_invites',
  'download_attachment', 'archive_query', 'history', 'get_profile', 'load_profile', 'my_npub', 'xdc_read', 'xdc_apps', 'get_messages', 'read_channel', 'search',
  // a community's own facts, for her to know her standing (host/bridge_tools.cjs)
  'get_community_members', 'get_community_capabilities', 'get_community_roles', 'channel_access', 'list_public_invites', 'my_permissions', 'get_structure', 'get_user', 'list_members',
  // her Vector bridge on vector-sdk-js (host/vector_sdk_tools.cjs): what she can look at, and what she hears in a call
  'get_community_nicknames', 'list_nicknames', 'voice_state', 'list_emojis', 'emoji_packs', 'get_community_categories', 'list_pins', 'list_timeouts', 'get_audit_log',
  'member_roles', 'role_holders', 'get_blocked_users', 'voice_listen']);
// the arguments of a sending tool that carry words to people
const TEXT_ARGS = ['content', 'text', 'message', 'caption', 'bio', 'about', 'name', 'reason', 'status', 'topic', 'description', 'nickname'];

// Vector's messages name their sender by npub; in a DM the chat is the sender
const vecSender = (item) => item.npub || (!item.is_group && /^npub1/.test(String(item.chat_id || '')) ? String(item.chat_id) : null);

/** A message as the bridge gives it → the queue's shape (the bridge's own object is kept whole in `raw`). */
function normalize(item) {
  const a = item.author;
  return {
    id: item.id ?? item.message_id ?? null,
    chat: item.chat_id ?? item.channel_id ?? item.chat ?? null,
    from: (a && typeof a === 'object' ? (a.name || a.display_name || a.username || a.id) : a) || item.sender_name || item.sender || item.from || vecSender(item) || null,
    fromId: (a && typeof a === 'object' ? (a.id ?? a.npub ?? null) : null) ?? item.sender_id ?? item.author_id ?? item.sender ?? vecSender(item) ?? null,
    // a shared channel (a server channel, a group, a community) rather than a DM
    group: !!(item.is_group || item.guild_id || item.community_id || item.group_id),
    text: String(item.text ?? item.content ?? ''),
    at: item.timestamp ? Date.parse(item.timestamp) || Number(item.timestamp) || null : (item.created_at ? Date.parse(item.created_at) || null : (item.at ?? null)),
    raw: item,
  };
}

/**
 * cfg: { name, url, token, command?, args?, env? }  (url: the bridge's /mcp address; command: how to start it, if the
 * host runs it)
 */
function createBridgeLink(cfg, { log = () => {} } = {}) {
  const name = cfg.name;
  let sid = null, ready = null, child = null, stopping = false, restarts = 0;
  let seq = 0; // JSON-RPC ids: whole numbers (FastMCP doesn't take a fraction for one)
  const forClient = []; // messages the Atelier may answer now, handed over on its next get_new_messages

  async function rpc(method, params, notify = false) {
    const body = { jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id: ++seq }) };
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(cfg.token ? { Authorization: 'Bearer ' + cfg.token } : {}), ...(sid && method !== 'initialize' ? { 'Mcp-Session-Id': sid } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    const s = r.headers.get('mcp-session-id'); if (s) sid = s;
    if (notify || r.status === 202) return null;
    const t = await r.text();
    // a session the program no longer knows (it started again): forget it, and the next call begins a new one
    if ((r.status === 404 || r.status === 400) && method !== 'initialize' && sid) { sid = null; ready = null; throw Object.assign(new Error(`${name} bridge: its session ended`), { again: true }); }
    if (!r.ok) throw new Error(`${name} bridge: HTTP ${r.status}`);
    let j; try { j = JSON.parse(/^\s*(event|data):/m.test(t) ? t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() : t); } catch { throw new Error(`${name} bridge: not an answer`); }
    if (Array.isArray(j)) j = j[0];
    if (j.error) throw new Error(`${name} bridge: ${j.error.message || 'error'}`);
    return j.result;
  }
  function init() {
    if (!ready) ready = (async () => { sid = null; await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'pandora-dee-host', version: '1' } }); await rpc('notifications/initialized', null, true); })().catch((e) => { ready = null; throw e; });
    return ready;
  }
  // (init that failed is tried afresh next time; a session that ended is begun again once)
  const fresh = async (f) => { try { await init(); return await f(); } catch (e) { if (!e.again) { ready = null; throw e; } await init(); return f(); } };
  async function callTool(tool, args = {}) { return fresh(() => rpc('tools/call', { name: tool, arguments: args })); }
  const textOf = (res) => (res?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');

  // a bridge the host runs as a program of its own (host/bridge_programs.cjs) readies itself first: a free port, what
  // it needs installed; until it can start, the host says why in its log and tries again later
  let preparing = false, waitTimer = null;
  async function startChild() {
    if (child || preparing || stopping) return;
    if (cfg.prepare) {
      preparing = true;
      let r; try { r = await cfg.prepare(); } catch (e) { r = { wait: String((e && e.message) || e), retryMs: 60000 }; } finally { preparing = false; }
      if (stopping) return;
      if (!r || !r.ok) {
        log('bridge.waiting', { bridge: name, why: String((r && r.wait) || 'not ready').slice(0, 300) });
        waitTimer = setTimeout(startChild, (r && r.retryMs) || 60000); if (waitTimer.unref) waitTimer.unref();
        return;
      }
      ready = null; sid = null;
    }
    if (!cfg.command || child) return;
    const c = spawn(cfg.command, cfg.args || [], { env: { ...process.env, ...(cfg.env || {}) }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], ...(cfg.cwd ? { cwd: cfg.cwd } : {}) });
    child = c; const began = Date.now();
    log('bridge.started', { bridge: name, ...(cfg.program ? { program: cfg.program } : {}) });
    c.stderr.on('data', () => { /* its own log; not kept here */ });
    const gone = (code) => {
      if (child !== c) return; // told already
      child = null; ready = null; sid = null;
      log('bridge.exited', { bridge: name, code });
      if (Date.now() - began > 300000) restarts = 0; // it ran a good while: start again soon
      if (!stopping) setTimeout(startChild, Math.min(60000, 1000 * 2 ** Math.min(6, restarts++)));
    };
    c.on('error', () => gone(null)); // it couldn't be started at all
    c.on('exit', (code) => gone(code));
  }

  return {
    name, forClient, READS, TEXT_ARGS,
    start() { stopping = false; startChild(); return this; },
    stop() { stopping = true; if (waitTimer) clearTimeout(waitTimer); if (child) child.kill(); child = null; },
    /** New messages since the last read (the bridge forgets them once read: they're the host's to keep now). */
    async poll() {
      if (!cfg.url || cfg.listens === false) return []; // a program bridge that hasn't started yet, or one with no messages for her (Vectiq)
      const res = await callTool('get_new_messages');
      const t = textOf(res);
      const list = /^\s*\[/.test(t) ? JSON.parse(t) : [];
      return list.map(normalize);
    },
    async send({ chat, text, replyTo }) { return callTool('send_message', { chat_id: String(chat), content: String(text), ...(replyTo != null ? { replied_to: String(replyTo) } : {}) }); },
    callTool,
    async listTools() { return fresh(() => rpc('tools/list', {})); },
  };
}

module.exports = { createBridgeLink, normalize, READS, TEXT_ARGS };
