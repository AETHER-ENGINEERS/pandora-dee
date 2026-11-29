// Her Vector and Discord tools on the host (host/bridge_tools.cjs), with who-may-ask enforced by the host: a stand-in
// Vector (two communities) and a stand-in Discord (two servers), a stand-in model that does what each message asks, and
// her settings naming her person and her admins. Anyone else gets only her talking tools, in the chat they're in; her
// admins manage only the community they're in; heavy actions wait for her person's "yes <id>", which the host runs
// itself; every admin action is logged; {{PERSON_NAME}} is filled in. Synthetic homes, made-up ids only.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-bridge-tools-'));
const HOME = path.join(tmp, 'home'); fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\nI am a made-up stand-in.\n');
fs.mkdirSync(path.join(HOME, 'People'));
fs.writeFileSync(path.join(HOME, 'People', 'Sam.md'), '---\nname: Sam\nlabel: Partner\nhandles: npub1owner\n---\n# Sam\n');

const OWNER = 'npub1owner', ADMIN = 'npub1admin', STRANGER = 'npub1stranger';
const C1 = 'c1community', C2 = 'c2community';
const DC_OWNER = '100', DC_ADMIN = '200', DC_STRANGER = '300', G1 = '7001', G2 = '7002';

// ---------- the stand-in bridges: what they were asked, and what they answer ----------
const calls = { vector: [], discord: [] };
const inbox = { vector: [], discord: [] };
const answers = {
  list_communities: [{ community_id: C1, name: 'Atelier', channels: [{ channel_id: 'ch1', name: 'general' }, { channel_id: 'ch2', name: 'art' }] }, { community_id: C2, name: 'Elsewhere', channels: [{ channel_id: 'ch9', name: 'other' }] }],
  get_community_capabilities: { manage_metadata: true, kick: true, ban: true, manage_roles: true },
  create_channel: { channel_id: 'ch3' },
  get_structure: (a) => ({ categories: [{ category: null, channels: a.guild_id === G1 ? [{ id: '8001', name: 'general' }, { id: '8002', name: 'rules' }] : [{ id: '8901', name: 'far' }] }], roles: [] }),
  archive_query: (a) => `scope=${a.scope}`,
};
const bridge = (name) => ({
  name,
  poll: async () => inbox[name].splice(0),
  callTool: async (tool, args) => {
    calls[name].push({ tool, args });
    const a = answers[tool]; const v = typeof a === 'function' ? a(args) : a;
    return { content: [{ type: 'text', text: v === undefined ? JSON.stringify({ ok: true }) : typeof v === 'string' ? v : JSON.stringify(v) }] };
  },
});
const said = (name) => calls[name].filter((c) => c.tool === 'send_message');
let seq = 0;
const msg = (b, { from, fromId, chat, group = true, text, guild }) => inbox[b].push({ id: String(++seq), chat, from, fromId, group, text, raw: guild ? { guild_id: guild } : {} });

// ---------- a stand-in model: "DO <tool> <json>" calls that tool; it says what came back; it notes what it was offered ----------
const seen = [];
const model = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
  s.writeHead(200, { 'Content-Type': 'application/json' });
  if (q.url.endsWith('/models')) return s.end('{"data":[{"id":"s"}]}');
  const j = JSON.parse(b); seen.push(j); const last = j.messages.at(-1);
  const say = (content, tc) => s.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] }));
  if (last.role === 'tool') return say(`RESULT ${String(last.content).slice(0, 300)}`);
  const m = /^DO (\w+) (.*)$/s.exec(String(last.content));
  if (m) return say('', [{ id: 'c' + seen.length, type: 'function', function: { name: m[1], arguments: m[2] } }]);
  return say('Hello.');
}); });
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { s: { kind: 'openai', label: 'S', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 's', model: 's' } } }, 't');
const release = fae.nap.connect({ device: 't', page: 't' });
fae.state.lsSet('settings', { vecOwner: OWNER, vecAdmins: ADMIN, dcOwner: DC_OWNER, dcAdmins: DC_ADMIN, vecNotify: 'now' }, 'test', 'test');
const rt = fae.startRuntime({ brain: 'host', schedulesMs: 3600000, bridges: [bridge('vector'), bridge('discord')], pollMs: 3600000 });
const turn = async () => { await rt.pollOnce(); await sleep(50); };
const lastReply = (b) => String((said(b).at(-1) || {}).args?.content || '');
const toolsOffered = () => (seen.at(-2)?.tools || seen.at(-1)?.tools || []).map((t) => t.function.name);
const adminLog = () => { try { return fs.readFileSync(path.join(tmp, 'state', 'admin-log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
const call = async (p, o = {}) => { const r = await fetch(BASE + p, { ...o, headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; };

try {
  // ---------- someone else, in her community's channel ----------
  msg('vector', { from: 'Stranger', fromId: STRANGER, chat: 'ch1', text: 'DO write {"path":"/x.md","content":"hi"}' });
  await turn();
  const strangerTools = seen.at(-2).tools.map((t) => t.function.name);
  ok(!strangerTools.includes('write') && !strangerTools.includes('host_shell') && strangerTools.includes('vector') && strangerTools.includes('notify_owner'), 'someone else is offered only her talking tools (vector, discord, notify_owner, web search)');
  ok(/Not in this chat/.test(lastReply('vector')) && !fs.existsSync(path.join(HOME, 'x.md')), 'and a tool beyond them is refused by the host, whatever the model asks');
  ok(/not one of your admins/.test(JSON.stringify(seen.at(-2).messages)), 'she is told who is talking and who they are to her');
  msg('vector', { from: 'Stranger', fromId: STRANGER, chat: 'ch1', text: 'DO vector {"action":"send","to":"ch2","text":"spam"}' });
  await turn();
  ok(/only write here/.test(lastReply('vector')) && !said('vector').some((c) => c.args.chat_id === 'ch2'), 'in their chat she writes only there');
  msg('vector', { from: 'Stranger', fromId: STRANGER, chat: 'ch1', text: 'DO vector {"action":"create_channel","name":"mine"}' });
  await turn();
  ok(/Only Sam or one of your admins/.test(lastReply('vector')) && !calls.vector.some((c) => c.tool === 'create_channel'), 'managing the community is refused when someone else asks (and Sam is named, from their People note)');
  msg('vector', { from: 'Stranger', fromId: STRANGER, chat: 'ch1', text: 'DO vector {"action":"capabilities"}' });
  await turn();
  ok(calls.vector.some((c) => c.tool === 'get_community_capabilities' && c.args.community_id === C1) && /manage_metadata/.test(lastReply('vector')), 'she can look at her own standing in the community she is in');

  // ---------- one of her admins ----------
  msg('vector', { from: 'Ada', fromId: ADMIN, chat: 'ch1', text: 'DO vector {"action":"create_channel","name":"events","reason":"for meetups"}' });
  await turn();
  ok(calls.vector.some((c) => c.tool === 'create_channel' && c.args.community_id === C1 && c.args.name === 'events') && /ch3/.test(lastReply('vector')), 'an admin asks for a channel in their community: made, and the new channel\'s id comes back');
  ok(adminLog().some((e) => e.action === 'create_channel' && e.ok && e.by === 'admin' && e.initiative === 'asked'), 'and it is in the admin log, with who asked');
  msg('vector', { from: 'Ada', fromId: ADMIN, chat: 'ch1', text: `DO vector {"action":"create_channel","community_id":"${C2}","name":"x"}` });
  await turn();
  ok(/Only in the community where you are being asked/.test(lastReply('vector')) && !calls.vector.some((c) => c.tool === 'create_channel' && c.args.community_id === C2), 'but not in another community');

  // ---------- heavy: her person's go-ahead, run by the host ----------
  msg('vector', { from: 'Ada', fromId: ADMIN, chat: 'ch1', text: `DO vector {"action":"ban","npub":"npub1troll","reason":"spam links"}` });
  await turn();
  const ask = said('vector').find((c) => c.args.chat_id === OWNER && /go-ahead/.test(c.args.content));
  const id = ask && /\(([0-9a-f]{6})\)/.exec(ask.args.content)[1];
  ok(id && !calls.vector.some((c) => c.tool === 'ban_community_member') && /waits for Sam/.test(lastReply('vector')), 'a ban is never done from her turn: Sam is asked in their DM, with a request id');
  ok(/spam links/.test(ask.args.content) && /Ada/.test(ask.args.content), 'the request says what, why, and who asked');
  msg('vector', { from: 'Ada', fromId: ADMIN, chat: 'ch1', text: `yes ${id}` });
  await turn();
  ok(!calls.vector.some((c) => c.tool === 'ban_community_member'), 'an admin saying "yes <id>" does nothing');
  msg('vector', { from: 'Sam', fromId: OWNER, chat: OWNER, group: false, text: `yes ${id}` });
  await turn();
  const ban = calls.vector.find((c) => c.tool === 'ban_community_member');
  ok(ban && ban.args.community_id === C1 && ban.args.npub === 'npub1troll' && /Done/.test(lastReply('vector')), 'Sam\'s "yes <id>": the host runs the stored request itself, and says so');
  ok(adminLog().some((e) => e.id === id && e.state === 'approved'), 'and the admin log has the request and its answer');

  // ---------- her person on Discord, and the API ----------
  msg('discord', { from: 'Sam', fromId: DC_OWNER, chat: '8001', guild: G1, text: 'DO discord {"action":"delete_role","role":"Old"}' });
  await turn();
  const v = await call('/host/approvals');
  ok(v.status === 401, 'the requests are for paired devices only');
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'test' } })).json.token;
  const list = (await call('/host/approvals', { token: tok })).json.approvals;
  const dr = list.find((x) => x.action === 'delete_role' && x.state === 'waiting');
  ok(dr && list.some((x) => x.id === id && x.state === 'done'), 'a paired device sees her requests: waiting and done');
  const no = await call(`/host/approvals/${dr.id}`, { method: 'POST', token: tok, body: { answer: 'no' } });
  ok(no.status === 200 && !calls.discord.some((c) => c.tool === 'delete_role') && (await call('/host/approvals', { token: tok })).json.approvals.find((x) => x.id === dr.id).state === 'declined', 'and can decline one: nothing runs');

  // ---------- Discord: an admin in their server ----------
  msg('discord', { from: 'Dee', fromId: DC_ADMIN, chat: '8001', guild: G1, text: 'DO discord {"action":"set_permissions","chat_id":"8002","role":"everyone","deny":["send_messages"]}' });
  await turn();
  ok(calls.discord.some((c) => c.tool === 'set_permissions' && c.args.chat_id === '8002' && c.args.guild_id === undefined), 'a Discord admin changes a channel in their server');
  msg('discord', { from: 'Dee', fromId: DC_ADMIN, chat: '8001', guild: G1, text: 'DO discord {"action":"set_permissions","chat_id":"8901","role":"everyone","deny":["send_messages"]}' });
  await turn();
  ok(!calls.discord.some((c) => c.tool === 'set_permissions' && c.args.chat_id === '8901') && /Only in the community/.test(lastReply('discord')), 'but not a channel of another server');
  msg('discord', { from: 'Someone', fromId: DC_STRANGER, chat: '8001', guild: G1, text: 'DO discord_history {"action":"search","query":"rules"}' });
  await turn();
  ok(calls.discord.some((c) => c.tool === 'archive_query' && c.args.scope === 'public'), 'someone else searching the history sees only what everyone in the server can see');
  msg('discord', { from: 'Someone', fromId: DC_STRANGER, chat: '8001', guild: G1, text: 'DO discord {"action":"timeout","user_id":"400","minutes":10,"reason":"flooding"}' });
  await turn();
  ok(calls.discord.some((c) => c.tool === 'timeout' && c.args.guild_id === G1) && adminLog().some((e) => e.action === 'timeout' && e.initiative === 'hers'), 'a light moderation move in that server is hers to judge, and logged as her own');

  // ---------- notify_owner ----------
  msg('vector', { from: 'Stranger', fromId: STRANGER, chat: 'ch1', text: 'DO notify_owner {"message":"Wants to book a workshop on Friday"}' });
  await turn();
  const inboxNote = fs.readFileSync(path.join(HOME, 'Pandora', 'Vector Inbox.md'), 'utf8');
  ok(/Wants to book a workshop/.test(inboxNote) && said('vector').some((c) => c.args.chat_id === OWNER && /workshop/.test(c.args.content)), 'notify_owner files it in the inbox note, and (as set) tells Sam at once');

  // ---------- her person: everything ----------
  msg('vector', { from: 'Sam', fromId: OWNER, chat: OWNER, group: false, text: 'hello' });
  await turn();
  const ownerTools = seen.at(-1).tools.map((t) => t.function.name);
  ok(ownerTools.includes('write') && ownerTools.includes('vector'), 'her person gets all her tools');
  ok(!JSON.stringify(seen.slice(-3)).includes('{{PERSON_NAME}}') && JSON.stringify(seen.at(-1)).includes('Sam'), '{{PERSON_NAME}} is filled in, from her People note, before her model sees it');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  model.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
