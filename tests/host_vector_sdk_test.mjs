// Her Vector bridge on vector-sdk-js (host/vector_bridge.cjs, host/vector_sdk_tools.cjs), with a stand-in for the
// SDK's native module (tests/fixtures/fake_vector_native.cjs): no network, made-up keys and ids.
//   - the tools answer as the patched vector-agent did (every tool of pandora-vector/test/fake_vector_agent.py is there)
//   - the new ones: emoji, status, roles, categories, pins, timeouts, the audit log, voice said and heard
//   - the program over HTTP: its token, her key never shown, a key made once when none is given
//   - the host runs it itself (host/bridge_programs.cjs + host/bridges.cjs), and starts it again when it stops
//   - her `vector` tool's new actions, under the same who-may-ask rules (host/bridge_tools.cjs)
//   - her Discord bridge as a program: Python found, discord.py asked for, and (where Python has discord.py) started
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB || path.join(process.cwd(), 'dist', 'x')), '..');
const FAKE = path.join(ROOT, 'tests', 'fixtures', 'fake_vector_native.cjs');
const { createVectorTools, wavToPcm, pcmToWav, plainError } = require(path.join(ROOT, 'host', 'vector_sdk_tools.cjs'));
const { programBridge, findPython, VECTOR_SDK } = require(path.join(ROOT, 'host', 'bridge_programs.cjs'));
const { createBridgeLink } = require(path.join(ROOT, 'host', 'bridges.cjs'));
const { createBridgeTools } = require(path.join(ROOT, 'host', 'bridge_tools.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t = Date.now(); for (;;) { let v; try { v = await f(); } catch { v = null; } if (v) return v; if (Date.now() - t > ms) return null; await sleep(60); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-vector-sdk-'));
const children = [];
const text = (r) => (r.content || []).map((c) => c.text).join('');
const J = (r) => JSON.parse(text(r));

// ---------- WAV in and out ----------
{
  const n = 22050; const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(22050 * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(1000, 44 + i * 4); b.writeInt16LE(3000, 46 + i * 4); }
  const pcm = wavToPcm(b);
  ok(pcm && Math.abs(pcm.length - 48000) <= 2 && pcm[100] === 2000, 'WAV: one second of 22.05 kHz stereo becomes 48 kHz mono');
  ok(wavToPcm(Buffer.from('not a wav at all, just some words to fill forty-four bytes')) === null, 'WAV: anything else is not taken for one');
  const back = wavToPcm(pcmToWav(Buffer.from(pcm.buffer)));
  ok(back && back.length === pcm.length && back[5] === pcm[5], 'WAV: what she hears, written as a WAV, reads back the same');
  ok(plainError(new Error('NotPermitted|4|banning needs Ban Members')) === 'not permitted: banning needs Ban Members' && plainError(new Error('VectorException||no such channel')) === 'no such channel', 'errors: the SDK\'s kinds become plain words');
}

// ---------- the tools, in this process, on the stand-in ----------
const fake = require(FAKE);
const F = fake.__fake;
const bot = await fake.NativeBot.build({ nsec: 'nsec1madeupkey', data_dir: path.join(tmp, 'd') });
const T = createVectorTools(bot, { home: tmp });
const call = (n, a) => T.call(n, a);
const lastOp = (m) => [...F.S.log].reverse().find((x) => x.method === m);
{
  // parity: every tool the old agent served is served here
  const py = fs.readFileSync(path.join(ROOT, 'pandora-vector', 'test', 'fake_vector_agent.py'), 'utf8');
  const old = [...py.slice(py.indexOf('TOOLS = [')).split(']')[0].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  const missing = old.filter((n) => !T.names.includes(n));
  ok(old.length > 40 && !missing.length, `parity: all ${old.length} tools of the old agent are here${missing.length ? ' (missing ' + missing.join(', ') + ')' : ''}`);
  for (const n of ['set_status', 'list_emojis', 'subscribe_emoji_pack', 'create_role', 'give_role', 'list_pins', 'pin_message', 'timeout_member', 'get_audit_log', 'voice_say', 'voice_listen', 'get_community_categories']) if (!T.names.includes(n)) ok(false, `new tool ${n} is there`);

  ok(text(await call('my_npub')) === F.ME, 'my_npub');
  ok(text(await call('get_new_messages')) === 'No new messages', 'get_new_messages: nothing yet says so, as before');
  // messages and events arrive as vector-agent buffered them
  const m1 = F.addMessage('npub1owner', { content: 'hi there', npub: undefined });
  T.onEvent({ type: 'message', message: { chat_id: 'npub1owner', is_group: false, author: 'npub1owner', community_id: null, message: m1 } });
  const m2 = F.addMessage(F.CH1, { content: 'in the channel', npub: 'npub1stranger' });
  T.onEvent({ type: 'message', message: { chat_id: F.CH1, is_group: true, author: 'npub1stranger', community_id: F.C1, message: m2 } });
  const mine = F.addMessage(F.CH1, { content: 'from her other device', mine: true });
  T.onEvent({ type: 'message', message: { chat_id: F.CH1, is_group: true, author: F.ME, community_id: F.C1, message: mine } });
  const got = J(await call('get_new_messages'));
  ok(got.length === 2 && got[0].chat_id === 'npub1owner' && got[0].is_group === false && got[0].npub === 'npub1owner' && got[0].content === 'hi there' && got[1].is_group === true && got[1].npub === 'npub1stranger' && got[1].community_id === F.C1, 'get_new_messages: flat messages with chat_id, is_group and the sender\'s npub; her own are left out');
  T.onEvent({ type: 'community_invite', community_id: 'cm0009' });
  T.onEvent({ type: 'community_remove', community_id: 'cm0008' });
  T.onEvent({ type: 'reaction_add', chat_id: F.CH1, message: { id: m2.id, mine: false, reactions: [{ emoji: '👍' }] }, reaction: { emoji: '👍' } });
  T.onEvent({ type: 'message_edit', chat_id: F.CH1, message: { id: m2.id, mine: false, content: 'edited' } });
  T.onEvent({ type: 'message_delete', chat_id: F.CH1, message_id: 'gone1', moderated: true });
  T.onEvent({ type: 'typing', chat_id: F.CH1, npub: 'npub1x' });
  const ev = J(await call('get_new_events'));
  ok(ev.map((e) => e.type).join() === 'invite,removed,reaction,update,deleted' && ev[0].community_id === 'cm0009' && ev[3].content === 'edited', 'get_new_events: invite, removed, reaction, update, deleted, as before (typing is not one)');
  ok(JSON.parse(text(await call('list_pending_invites')))[0].inviter_npub === 'npub1owner', 'list_pending_invites: who invited her');

  // sending: DMs and channels
  const s1 = J(await call('send_message', { chat_id: 'npub1owner', content: 'hello', replied_to: m1.id }));
  ok(s1.message_id && lastOp('channel_send').args.kind === 'dm' && lastOp('channel_send').args.reply_to === m1.id, 'send_message to an npub: a DM, as a reply, answering {message_id}');
  await call('send_message', { chat_id: F.CH1, content: 'to the channel' });
  ok(lastOp('channel_send').args.kind === 'community' && lastOp('channel_send').args.text === 'to the channel', 'send_message to a channel id: the community channel');
  await call('react', { chat_id: F.CH1, message_id: m2.id, emoji: ':wave:' });
  ok(lastOp('channel_react').args.image_url === 'https://emoji.example/wave.png' && lastOp('channel_react').args.emoji === 'wave', 'react with :code: of her custom emoji: its image goes along');
  await call('react', { chat_id: F.CH1, message_id: m2.id, emoji: '👍' });
  ok(!lastOp('channel_react').args.image_url, 'react with a plain emoji: as it is');
  // deleting: hers; someone else's says not_mine; a DM's copy
  const del = await call('delete_message', { chat_id: F.CH1, message_id: m2.id });
  ok(del.isError && /^not_mine/.test(text(del)), 'delete_message of someone else\'s channel message: not_mine, as the old agent');
  const sent = J(await call('send_message', { chat_id: F.CH1, content: 'mine to delete' }));
  ok(text(await call('delete_message', { chat_id: F.CH1, message_id: sent.message_id })) === 'deleted', 'delete_message of hers: deleted');
  ok(J(await call('delete_message', { chat_id: 'npub1owner', message_id: m1.id })).deleted === m1.id, 'delete_message in a DM: her copy of one she received');
  ok(text(await call('hide_community_message', { chat_id: F.CH1, message_id: m2.id })) === 'hidden' && lastOp('channel_hide'), 'hide_community_message: channel_hide');
  // files
  const f = J(await call('send_file_bytes', { chat_id: F.CH1, name: 'a/b/notes.txt', base64: Buffer.from('words').toString('base64'), content: 'see' }));
  ok(f.message_id && lastOp('channel_send_bytes').args.filename === 'notes.txt' && lastOp('channel_send_bytes').data === 5 && lastOp('channel_send_bytes').args.caption === 'see', 'send_file_bytes: the bytes, the file\'s own name and a caption');
  const withFile = F.addMessage('npub1owner', { content: '', attachments: [{ id: 'x', name: 'cat.png', extension: 'png' }] });
  const dl = J(await call('download_attachment', { message_id: withFile.id }));
  ok(dl.name === 'cat.png' && Buffer.from(dl.base64, 'base64').toString() === 'bytes of cat.png by npub1owner', 'download_attachment: {name, extension, size, base64}, with the sender as the author');
  ok((await call('download_attachment', { message_id: withFile.id, index: 3 })).isError, 'download_attachment: a missing index says so');
  const hist = J(await call('get_messages', { chat_id: F.CH1, limit: 2 }));
  ok(Array.isArray(hist) && hist.length === 2 && hist[0].at <= hist[1].at, 'get_messages: the latest, oldest first');
  // communities
  const cl = J(await call('list_communities'));
  ok(cl[0].community_id === F.C1 && cl[0].name === 'Made-up Atelier' && cl[0].channels.length === 2 && cl[0].channels[1].view === 'voice' && cl[0].channels[0].topic === 'hello' && cl[0].dissolved === false, 'list_communities: channels with their view and topic');
  const roles = J(await call('get_community_roles', { community_id: F.C1 }));
  ok(roles.owner === 'npub1owner' && roles.admins[0] === 'npub1admin' && roles.roles[0].id === 'r1', 'get_community_roles: owner and admins as before, and the roles');
  ok(J(await call('create_channel_with', { community_id: F.C1, name: 'stage', view: 'voice', topic: 't' })).channel_id === 'ch0099' && lastOp('community_create_channel').args.view === 'voice', 'create_channel_with: a view and topic');
  const ec = J(await call('edit_channel', { community_id: F.C1, channel_id: F.CH1, name: 'renamed', topic: 'new topic', view: 'forum' }));
  ok(ec.view === 'forum' && lastOp('channel_rename') && lastOp('channel_set_topic') && lastOp('channel_set_view'), 'edit_channel: name, topic and view');
  ok(text(await call('set_community_nickname', { community_id: F.C1, npub: F.ME, nickname: 'Fae' })) === 'Nickname set.' && J(await call('get_community_nicknames', { community_id: F.C1 }))[F.ME] === 'Fae', 'nicknames: set hers, and read them');
  ok(J(await call('get_community_members', { community_id: F.C1 }))[0].npub === 'npub1owner', 'get_community_members: {npub} each');
  const ban = await call('ban_community_member', { community_id: F.C1, npub: 'npub1boss' });
  ok(ban.isError && /^not permitted: banning needs Ban Members/.test(text(ban)), 'a refused ban: the SDK\'s reason, plainly');
  // profile and status: what she leaves out stays
  await call('update_profile', { about: 'new about' });
  ok(F.S.profile.about === 'new about' && F.S.profile.name === 'Her' && F.S.profile.avatar === 'https://img.example/a.png', 'update_profile: what is left out stays as it was');
  ok(text(await call('set_status', { status: 'drawing' })) === 'Status set' && lastOp('set_status').args.status === 'drawing', 'set_status');
  ok(J(await call('list_emojis'))[0].code === 'wave' && J(await call('subscribe_emoji_pack', { naddr: 'naddr1madeuppack' })).name === 'Waves', 'emoji: list them, equip a pack');
  // roles, categories, pins, timeouts, the audit log
  ok(J(await call('create_role', { community_id: F.C1, name: 'helper', color: '#ff8800' })).role_id === 'r2' && lastOp('community_create_role').args.color === 0xff8800, 'create_role: a color as #rrggbb');
  await call('give_role', { community_id: F.C1, npub: 'npub1admin', role_id: 'r2' });
  ok(lastOp('member_add_role').args.role_id === 'r2', 'give_role');
  ok(J(await call('create_category', { community_id: F.C1, name: 'More' })).category_id === 'k2', 'create_category');
  await call('pin_message', { channel_id: F.CH1, message_id: 'p1' });
  ok(J(await call('list_pins', { channel_id: F.CH1 }))[0].message_id === 'p1', 'pins: pin one, and see it');
  await call('timeout_member', { community_id: F.C1, npub: 'npub1stranger', minutes: 15 });
  ok(lastOp('member_timeout').args.seconds === 900 && J(await call('list_timeouts', { community_id: F.C1 }))['npub1stranger'], 'timeout_member: minutes into seconds; list_timeouts');
  ok(J(await call('get_audit_log', { community_id: F.C1 })).entries[0].action === 'kick', 'get_audit_log');
  // voice: join, say a WAV, hear people
  ok((await call('voice_say', { base64: 'AAAA' })).isError, 'voice_say outside a call: says to join first');
  const vj = J(await call('voice_join', { community_id: F.C1, channel_id: F.VOICE }));
  ok(vj.community_id === F.C1 && vj.channel_id === F.VOICE && vj.present.includes('npub1owner'), 'voice_join: the call, and who is in it');
  ok(J(await call('voice_state')).channel_id === F.VOICE, 'voice_state');
  const wav = pcmToWav(Buffer.alloc(48000)); // half a second of quiet
  const said = J(await call('voice_say', { base64: wav.toString('base64') }));
  ok(said.said_seconds === 0.5 && lastOp('voice_say').data === 48000, 'voice_say: a WAV is spoken as 48 kHz samples');
  const listening = call('voice_listen', { wait_ms: 3000 });
  await sleep(100); F.speech('npub1owner', 0.25);
  const heard = J(await listening);
  ok(heard.hearing && heard.heard.length === 1 && heard.heard[0].npub === 'npub1owner' && heard.heard[0].seconds === 0.3 && wavToPcm(Buffer.from(heard.heard[0].base64, 'base64')).length === 12000, 'voice_listen: what someone said, as a WAV of their own');
  ok(text(await call('voice_leave')) === 'left' && J(await call('voice_state')) === null, 'voice_leave');
  // Mini Apps
  const app = F.addMessage(F.CH1, { content: '', attachments: [{ id: 'g', name: 'chess.xdc', webxdc_topic: 'TOPICx' }] });
  ok(J(await call('xdc_apps', { chat_id: F.CH1 })).some((x) => x.message_id === app.id && x.file === 'chess.xdc'), 'xdc_apps: the apps shared in a chat');
  const xj = J(await call('xdc_join', { message_id: app.id }));
  ok(xj.topic === 'TOPIC' + app.id && xj.self_addr === F.ME, 'xdc_join: the topic');
  F.frame('{"move":"e4"}');
  const fr = J(await call('xdc_read', { topic: xj.topic, wait_ms: 2000 }));
  ok(fr.length === 1 && fr[0].type === 'data' && fr[0].text === '{"move":"e4"}' && fr[0].verified === true && fr[0].from === 'npub1owner', 'xdc_read: frames as before');
  ok(text(await call('xdc_send', { topic: xj.topic, text: '{"move":"e5"}' })) === 'sent' && text(await call('xdc_leave', { topic: xj.topic })) === 'left', 'xdc_send, xdc_leave');
  ok((await call('xdc_read', { topic: xj.topic })).isError, 'xdc_read after leaving: not in that session');
  ok((await call('no_such_tool')).isError, 'an unknown tool says so');
  T.close();
}

// ---------- the program, over HTTP ----------
const CTL = 18900 + Math.floor(Math.random() * 500);
async function startProgram(home, extraEnv = {}, extraArgs = []) {
  const port = 19500 + Math.floor(Math.random() * 400);
  let err = '';
  const c = spawn(process.execPath, [path.join(ROOT, 'host', 'vector_bridge.cjs'), '--home', home, '--port', String(port), ...extraArgs], { env: { ...process.env, PANDORA_VECTOR_NATIVE: FAKE, FAKE_VECTOR_CONTROL_PORT: String(CTL), ...extraEnv }, stdio: ['ignore', 'ignore', 'pipe'] });
  c.stderr.on('data', (d) => { err += d; });
  children.push(c);
  const url = `http://127.0.0.1:${port}`;
  await until(() => fs.existsSync(path.join(home, 'token')) && fetch(url + '/health').then(() => true, () => false));
  return { c, url, err: () => err };
}
{
  const home = path.join(tmp, 'prog');
  const p = await startProgram(home);
  const token = fs.readFileSync(path.join(home, 'token'), 'utf8').trim();
  const mcp = (body, tok = token) => fetch(p.url + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });
  ok((await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, '')).status === 401 && (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'wrong')).status === 401, 'program: no token or a wrong one → 401');
  const init = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).json();
  ok(init.result && init.result.protocolVersion && /vector-sdk-js/.test(init.result.serverInfo.name), 'program: initialize');
  const tl = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  ok(tl.result.tools.length > 80 && tl.result.tools.every((t) => t.inputSchema && t.inputSchema.type === 'object'), 'program: tools/list, each with its schema');
  const made = fs.readFileSync(path.join(home, 'nsec'), 'utf8').trim();
  ok(/^nsec1madeup/.test(made), 'program: with no key given, she gets one made once, kept in her bridge\'s folder');
  const health = await (await fetch(p.url + '/health', { headers: { Authorization: 'Bearer ' + token } })).json();
  ok(health.ok && health.npub === F.ME && !JSON.stringify(health).includes('nsec'), 'program: /health says who she is, never her key');
  const ctl = async (p2, body) => (await fetch(`http://127.0.0.1:${CTL}${p2}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
  await ctl('/message', { chat_id: 'npub1owner', npub: 'npub1owner', content: 'over the wire' });
  const nm = await until(async () => { const r = await (await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_new_messages', arguments: {} } })).json(); const t = r.result.content[0].text; return /^\[/.test(t) ? JSON.parse(t) : null; });
  ok(nm && nm[0].content === 'over the wire' && nm[0].chat_id === 'npub1owner', 'program: a message arriving at the SDK is in get_new_messages');
  const batch = await (await mcp([{ jsonrpc: '2.0', id: 4, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'my_npub', arguments: {} } }])).json();
  ok(Array.isArray(batch) && batch.length === 2 && batch[1].result.content[0].text === F.ME, 'program: a batch, notifications answered with nothing');
  ok(!p.err().includes(made) && (await ctl('/')).built.nsecLength === made.length, 'program: her key reaches the SDK, and is never in its log');
  p.c.kill(); await sleep(200);
  // her key from the environment (the host's write-only field), or her own key file
  const home2 = path.join(tmp, 'prog2');
  const p2 = await startProgram(home2, { VECTOR_NSEC: 'nsec1fromthehostsfield' });
  ok(!fs.existsSync(path.join(home2, 'nsec')) && (await ctl('/')).built.nsec === 'nsec1…' && !p2.err().includes('fromthehostsfield'), 'program: a key given in the environment is used, and nothing is written');
  p2.c.kill(); await sleep(200);
  const keyFile = path.join(tmp, 'her-own-keys', 'vector.nsec'); fs.mkdirSync(path.dirname(keyFile), { recursive: true }); fs.writeFileSync(keyFile, 'nsec1herownfilekey\n');
  const p3 = await startProgram(path.join(tmp, 'prog3'), {}, ['--nsec-file', keyFile]);
  ok((await ctl('/')).built.nsecLength === 'nsec1herownfilekey'.length && !fs.existsSync(path.join(tmp, 'prog3', 'nsec')), 'program: her own key file');
  p3.c.kill(); await sleep(200);
}

// ---------- the host runs it itself ----------
{
  const dir = path.join(tmp, 'bridges');
  // the SDK "installed" (a stand-in package at the pinned version), so nothing is fetched
  const pkg = path.join(dir, 'vector', 'sdk', 'node_modules', VECTOR_SDK.name);
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: VECTOR_SDK.name, version: VECTOR_SDK.version, main: 'index.js' }));
  fs.writeFileSync(path.join(pkg, 'index.js'), `module.exports = { nativeModule: () => require(${JSON.stringify(FAKE)}) };`);
  const events = [];
  const cfg = programBridge({ name: 'vector', program: 'vector', key: 'nsec1fromthehostsfield', env: { FAKE_VECTOR_CONTROL_PORT: String(CTL + 1) } }, { dir, log: (k, f) => events.push({ k, ...f }) });
  ok(cfg.url === null && cfg.command === null, 'host: a program bridge has no address until it starts');
  const link = createBridgeLink(cfg, { log: (k, f) => events.push({ k, ...f }) }).start();
  ok((await link.poll()).length === 0, 'host: polling before it has started is quiet');
  const up = await until(() => cfg.url && link.callTool('my_npub').then((r) => text(r) === F.ME, () => false), 10000);
  ok(up && /^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(cfg.url) && cfg.command === process.execPath && cfg.args.includes('--sdk'), 'host: started with Node on a free local port, the SDK from her bridge\'s folder');
  ok(!cfg.args.join(' ').includes('nsec1') && cfg.env.VECTOR_NSEC === 'nsec1fromthehostsfield' && !JSON.stringify(events).includes('fromthehostsfield'), 'host: her key goes in the environment, never in the arguments or the host\'s log');
  ok(events.some((e) => e.k === 'bridge.started' && e.program === 'vector') && !events.some((e) => e.k === 'bridge.sdk.installing'), 'host: logged as started; the SDK already there is not fetched again');
  await fetch(`http://127.0.0.1:${CTL + 1}/message`, { method: 'POST', body: JSON.stringify({ chat_id: F.CH1, npub: 'npub1stranger', content: 'hello from the channel' }) });
  const polled = await until(async () => { const l = await link.poll(); return l.length ? l : null; });
  ok(polled && polled[0].text === 'hello from the channel' && polled[0].group === true && polled[0].fromId === 'npub1stranger' && polled[0].chat === F.CH1, 'host: the relay body: a channel message reaches the host\'s queue in its shape');
  const sent = await link.send({ chat: 'npub1owner', text: 'answered' });
  ok(/message_id/.test(text(sent)), 'host: sends through it');
  // it stops; the host starts it again
  const firstUrl = cfg.url;
  await fetch(`http://127.0.0.1:${CTL + 1}/disconnect`, { method: 'POST', body: '{}' });
  const again = await until(() => events.filter((e) => e.k === 'bridge.started').length >= 2 && link.callTool('my_npub').then((r) => text(r) === F.ME, () => false), 15000);
  ok(again && events.some((e) => e.k === 'bridge.exited'), `host: when the SDK disconnects the bridge exits, and the host starts it again${cfg.url === firstUrl ? ' (same port)' : ''}`);
  link.stop();
  // no SDK and no way to fetch it: the host waits and says why
  const ev2 = [];
  const cfg2 = programBridge({ name: 'vector', program: 'nonesuch' }, { dir: path.join(tmp, 'b2'), log: (k, f) => ev2.push({ k, ...f }) });
  const l2 = createBridgeLink(cfg2, { log: (k, f) => ev2.push({ k, ...f }) }).start();
  await until(() => ev2.some((e) => e.k === 'bridge.waiting'));
  ok(ev2.some((e) => e.k === 'bridge.waiting' && /no program called nonesuch/.test(e.why)) && !ev2.some((e) => e.k === 'bridge.started'), 'host: a program it can\'t start waits, with the reason in its log');
  l2.stop();
}

// ---------- her `vector` tool's new actions, under the same rules ----------
{
  const calls = [];
  const answers = {
    list_communities: [{ community_id: 'cm1', name: 'A', channels: [{ channel_id: 'chA', name: 'general' }, { channel_id: 'chV', name: 'lounge', view: 'voice' }] }, { community_id: 'cm2', name: 'B', channels: [{ channel_id: 'chB', name: 'other' }] }],
    voice_state: { community_id: 'cm1', channel_id: 'chV', present: [] },
    voice_listen: { hearing: true, heard: [{ npub: 'npub1owner00', seconds: 0.5, at: '2026-12-01T10:00:00.000Z', base64: pcmToWav(Buffer.alloc(100)).toString('base64') }] },
  };
  const vault = new Map([['/Pandora/hello.wav', pcmToWav(Buffer.alloc(9600))]]);
  const bt = createBridgeTools({
    call: async (b, t, a) => { calls.push({ t, a }); const v = answers[t]; return { content: [{ type: 'text', text: v === undefined ? '"ok"' : JSON.stringify(v) }] }; },
    has: () => true, settings: () => ({ vecOwner: 'npub1owner', vecAdmins: 'npub1admin' }), dir: tmp, name: 'Fae',
    vault: { read: (p) => { if (!vault.has(p)) throw new Error('no such file'); return vault.get(p); }, write: (p, b) => vault.set(p, b), append: () => {} },
  });
  const run = (a, scope) => bt.tools[0].run(a, scope ? { scope: { bridge: 'vector', ...scope } } : {});
  const lastCall = () => calls.at(-1);
  const err = async (p) => { try { await p; return null; } catch (e) { return e.message; } };
  const OWNER = { role: 'owner', chat: 'npub1owner', fromId: 'npub1owner' }, ADMIN = { role: 'admin', chat: 'chA', fromId: 'npub1admin' }, PUBLIC = { role: 'public', chat: 'chA', fromId: 'npub1stranger' };
  await run({ action: 'set_status', status: 'painting' });
  ok(lastCall().t === 'set_status' && lastCall().a.status === 'painting', 'set_status from her own chats');
  ok(/only done from your own chats/.test(await err(run({ action: 'set_status', status: 'x' }, ADMIN))), 'set_status: not for an admin to ask');
  await run({ action: 'emoji_subscribe', naddr: 'naddr1madeup' }, OWNER);
  ok(lastCall().t === 'subscribe_emoji_pack', 'emoji_subscribe: her person may ask');
  ok(/Only/.test(await err(run({ action: 'emoji' }, PUBLIC))) && !(await err(run({ action: 'emoji' }, ADMIN))), 'emoji: her admins may look; anyone else not');
  await run({ action: 'give_role', npub: 'npub1x', role_id: 'r2' }, ADMIN);
  ok(lastCall().t === 'give_role' && lastCall().a.community_id === 'cm1' && lastCall().a.role_id === 'r2', 'give_role: an admin, in the community they ask in');
  ok(/Only in the community/.test(await err(run({ action: 'give_role', community_id: 'cm2', npub: 'npub1x', role_id: 'r2' }, ADMIN))), 'give_role elsewhere: refused for an admin');
  ok(/Only .* admins/.test(await err(run({ action: 'create_role', name: 'r' }, PUBLIC))), 'create_role: not for anyone else');
  const n = calls.length;
  const asked = await run({ action: 'delete_role', community_id: 'cm1', role_id: 'r1', reason: 'unused' }, OWNER);
  ok(/go-ahead/.test(asked) && calls.slice(n).every((c) => c.t !== 'delete_role'), 'delete_role: heavy, it waits for the go-ahead');
  ok(/go-ahead/.test(await run({ action: 'delete_category', community_id: 'cm1', category_id: 'k1' }, OWNER)), 'delete_category: heavy too');
  await run({ action: 'timeout', npub: 'npub1stranger', minutes: 30, reason: 'spam' }, PUBLIC);
  ok(lastCall().t === 'timeout_member' && lastCall().a.minutes === 30, 'timeout: moderation on her own judgment, in the chat\'s community');
  await run({ action: 'pin', message_id: 'm1' }, PUBLIC);
  ok(lastCall().t === 'pin_message' && lastCall().a.channel_id === 'chA', 'pin: the chat she is in, when no channel is named');
  await run({ action: 'pin', message_id: 'm1', unpin: true }, ADMIN);
  ok(lastCall().t === 'unpin_message', 'pin with unpin');
  await run({ action: 'audit_log' }, ADMIN);
  ok(lastCall().t === 'get_audit_log' && lastCall().a.community_id === 'cm1', 'audit_log: looking, in the community');
  const said = await run({ action: 'voice_say', path: '/Pandora/hello.wav' }, ADMIN);
  ok(lastCall().t === 'voice_say' && Buffer.from(lastCall().a.base64, 'base64').length === vault.get('/Pandora/hello.wav').length && !said.includes('base64'), 'voice_say: a WAV from her vault, in the call of the community she is asked in');
  answers.voice_state = { community_id: 'cm2', channel_id: 'chX' };
  ok(/Only in the community/.test(await err(run({ action: 'voice_say', path: '/Pandora/hello.wav' }, ADMIN))), 'voice_say in a call elsewhere: refused for an admin');
  answers.voice_state = { community_id: 'cm1', channel_id: 'chV' };
  const heard = JSON.parse(await run({ action: 'voice_listen', wait_ms: 100 }));
  ok(heard.heard.length === 1 && /^\/attachments\/vector\/voice\/2026-12-01\/.+\.wav$/.test(heard.heard[0].path) && vault.has(heard.heard[0].path) && !JSON.stringify(heard).includes('base64'), 'voice_listen: what was said is saved in her vault as WAVs; she gets their paths');
  answers.voice_state = null;
  ok(/not in a voice call/.test(await err(run({ action: 'voice_listen' }))), 'voice_listen outside a call says so');
  const logged = fs.readFileSync(path.join(tmp, 'admin-log.jsonl'), 'utf8');
  ok(/"action":"give_role"/.test(logged) && /"action":"timeout"/.test(logged) && /"state":"asked"/.test(logged), 'admin log: the new manage and moderation actions, and the requests');
}

// ---------- her Discord bridge as a program ----------
{
  const ev = [];
  const bogus = programBridge({ name: 'discord', program: 'discord', python: path.join(tmp, 'no-python-here') }, { dir: path.join(tmp, 'bd'), log: (k, f) => ev.push({ k, ...f }) });
  const r = await bogus.prepare();
  ok(!r.ok && /no Python/.test(r.wait), 'discord: no Python, and it waits saying so');
  const py = await findPython(process.env.JV_DISCORD_PYTHON || undefined);
  const hasDiscord = py && await new Promise((res) => { const c = spawn(py.cmd, [...py.pre, '-c', 'import discord, aiohttp'], { stdio: 'ignore' }); c.on('exit', (code) => res(code === 0)); c.on('error', () => res(false)); });
  if (!hasDiscord) {
    log.push('SKIP discord: no Python with discord.py here (set JV_DISCORD_PYTHON); CI runs it');
  } else {
    const FDP = 19950 + Math.floor(Math.random() * 40);
    const fd = spawn(py.cmd, [...py.pre, path.join(ROOT, 'pandora-discord', 'test', 'fake_discord.py'), '--port', String(FDP)], { stdio: 'ignore' });
    children.push(fd);
    await until(() => fetch(`http://127.0.0.1:${FDP}/_state`).then(() => true, () => false));
    const cfg = programBridge({ name: 'discord', program: 'discord', python: process.env.JV_DISCORD_PYTHON || undefined, key: 'FAKE.bot.token', env: { JADE_DISCORD_TEST_API: `http://127.0.0.1:${FDP}/api/v10` } }, { dir: path.join(tmp, 'bd2'), log: (k, f) => ev.push({ k, ...f }) });
    const link = createBridgeLink(cfg, { log: (k, f) => ev.push({ k, ...f }) }).start();
    const up = await until(() => cfg.url && link.callTool('list_guilds').then((x) => !x.isError, () => false), 20000);
    ok(up && cfg.env.DISCORD_BOT_TOKEN === 'FAKE.bot.token' && cfg.env.JADE_DISCORD_HOME && cfg.args.some((a) => /jade_discord_bridge\.py$/.test(a)), `discord: started by the host with ${[py.cmd, ...py.pre].join(' ')}, its key in the environment`);
    ok(!JSON.stringify(ev).includes('FAKE.bot.token'), 'discord: its key never in the host\'s log');
    link.stop();
  }
}

for (const c of children) { try { c.kill(); } catch { /* gone */ } }
await sleep(300);
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
