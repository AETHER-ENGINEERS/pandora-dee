// Who a message is for, how far she reaches while others talk, and what people approved for direct messages can share.
// (When a chat reaches her, and how several people's messages are put to her, is pace_test.)
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
const ALICE = 'npub1alice000000000000000000000000000000000000000000000000000';
const BOB = 'npub1bob00000000000000000000000000000000000000000000000000000';

await E(({ ALICE, BOB }) => {
  Object.assign(S, { vecTrigger: 'digest', vecChannels: 'chanA', vecWords: 'pandora', vecDigest: 30, vecDm: 'anyone' });
  VEC.chans = { chanA: { community_id: 'c1', community: 'Home', name: 'general', label: '#general · Home' } };
  VEC.names[ALICE] = 'Alice';
  VEC.names[BOB] = 'Bob';
  VEC.busy = true; // keep the turns waiting in the queue, to look at them
  VEC.q.length = 0;
}, { ALICE, BOB });
// named is spoken to, also in a reply to someone else; and the note under it says so, whoever it's from
const a = await E(({ ALICE, BOB }) => ({
  reply: vecAddressee({ content: 'Pandora would know this', replied_to_npub: BOB }, true),
  both: vecAddressee({ content: `pandora and nostr:${ALICE}, look` }, true),
  other: vecAddressee({ content: 'that was lovely', replied_to_npub: BOB }, true),
  named: bridgeTail({ dm: false, owner: false, forMe: true }), dm: bridgeTail({ dm: true, owner: false, forMe: true }), room: bridgeTail({ dm: false, owner: false, forMe: false }),
}), { ALICE, BOB });
ok(a.reply.me && /names you, so it's for you \(written as a reply to Bob\)/.test(a.reply.line) && a.both.me, 'named in a reply to someone else, it is for her: ' + a.reply.line);
ok(!a.other.me && /^a reply to Bob/.test(a.other.line), "a reply to someone else that doesn't name her isn't");
ok([a.named, a.dm].every((t) => /said to you/.test(t) && /react to it with an emoji/.test(t) && !/not to you in particular/.test(t)), 'what is said to her asks for an answer, from anyone and in DMs');
ok(/not to you in particular/.test(a.room) && /NO_REPLY/.test(a.room), 'the rest she may chime in on, or leave');

// how far she reaches while others talk (S.bridgeReach): chat tools only, all of them in communities, or everywhere
const reach = (set, v, role) => E(async ({ set, v, role }) => {
  const client = VEC.client, on = S.vecOn; const asked = [];
  cur.vec = { chat_id: 'chanA', ...v }; cur.vecScope = role; S.vecOn = true; S.bridgeReach = set;
  VEC.client = { request: async (m, p) => { asked.push(p.name); return { content: [{ type: 'text', text: '[]' }] }; } };
  const run = async (a) => { try { await vectorTool(a); return 'ok'; } catch (e) { return e.message; } };
  let guard = 'ok'; try { vecGuard('bash'); } catch (e) { guard = e.message; }
  const out = { guard, raw: await run({ action: 'raw', tool: 'list_emojis' }), away: await run({ action: 'send', to: 'npub1other00000000000000000000000000000000000000000000000000', text: 'hi' }), pack: await run({ action: 'add_emojis', pack: 'https://vectorapp.io/emojis/pack/naddr1abc' }), sys: systemPrompt(), tools: vecFilterTools([{ function: { name: 'bash' } }, { function: { name: 'vector' } }]).length, asked };
  delete cur.vec; delete cur.vecScope; VEC.client = client; S.vecOn = on; S.bridgeReach = ''; return out;
}, { set, v, role });
const room = { is_group: true, sender: ALICE }, dm = { is_group: false, sender: ALICE };
const off = await reach('', room, 'public');
ok(/not available/.test(off.guard) && /raw is not available in this chat \(Config/.test(off.raw) && /only message this chat/.test(off.away) && off.tools === 1 && !/Vault conventions/.test(off.sys), 'chat tools only: as it always was: ' + JSON.stringify([off.guard, off.raw, off.away, off.tools]));
ok(off.pack === 'ok' && off.asked.includes('subscribe_emoji_pack'), 'her emoji packs are hers to add anywhere: ' + off.pack);
const open = await reach('rooms', room, 'public');
ok(open.guard === 'ok' && open.raw === 'ok' && open.away === 'ok' && open.tools === 2, 'all her tools in a community: ' + JSON.stringify([open.guard, open.raw, open.away, open.tools]));
ok(/Vault conventions/.test(open.sys) && /in the channel #general · Home/.test(open.sys) && /Talking: Alice\. That isn't/.test(open.sys) && /without waiting to be approved/.test(open.sys) && /keys of any kind stay out/.test(open.sys), 'she knows where she is, who is talking, and that she needs no approval');
const stranger = await reach('rooms', dm, 'public'), admin = await reach('rooms', dm, 'admin'), partner = await reach('rooms', dm, 'owner');
ok(/not available/.test(stranger.guard) && admin.guard === 'ok', "a stranger's direct message can't reach further than their folder; her admins' can");
ok(partner.guard === 'ok' && !/Right now you're on Vector/.test(partner.sys), 'with her Partner nothing changes');
ok(await E(() => { const el = document.querySelector('#sBridgeReach'); return [...el.options].map((o) => o.value).join() === ',rooms' && !!document.querySelector('#sBridgeFriends'); }), 'and it is a choice in settings');

// people approved for direct messages (S.bridgeFriends): files and media for their projects, in a folder of their own
const F = await E(async ({ ALICE, BOB }) => {
  const client = VEC.client, on = S.vecOn; const asked = [], out = {};
  S.vecOn = true; S.bridgeReach = 'rooms'; S.bridgeFriends = '';
  vfs.write('/Private/Secret plans.md', '# Secret plans\nthe treasure is under the oak', { mkdirs: true }); vfs.write('/Shared/Someone-zzzzzzzz/theirs.md', 'not hers', { mkdirs: true });
  VEC.client = { request: async (m, p) => { asked.push(p.name); return { content: [{ type: 'text', text: p.name === 'download_attachment' ? JSON.stringify({ name: 'draft.md', size: 5, base64: btoa('hello') }) : '{}' }] }; } };
  const be = (sender, group = false, role = 'public') => { cur.vec = { chat_id: group ? 'chanA' : sender, is_group: group, sender }; cur.vecScope = role; };
  const run = async (name, a) => { try { vecGuard(name); return String(await runTool(name, a, null)); } catch (e) { return 'ERR ' + e.message; } };
  be(ALICE); const home = friendFolder({ id: ALICE, name: 'Alice' }); out.home = home;
  out.got = await run('vector', { action: 'download', message_id: 'm1' }); out.read = await run('read', { path: 'draft.md' });
  out.wrote = await run('write', { path: 'notes/plan.md', content: 'one two' }); out.edited = await run('edit', { path: home + '/notes/plan.md', oldText: 'two', newText: 'three' }); out.plan = vfs.read(home + '/notes/plan.md');
  out.files = await run('vector', { action: 'files' }); out.sent = await run('vector', { action: 'send_file', path: 'notes/plan.md' });
  out.leaks = []; for (const p of ['/Private/Secret plans.md', 'Secret plans', '../../Private/Secret plans.md', '/Shared/Someone-zzzzzzzz/theirs.md', '/Shared/../Private/Secret plans.md', home, home + '-x/a.md'])
    for (const [t, a] of [['read', { path: p }], ['write', { path: p, content: 'x' }], ['edit', { path: p, oldText: 'the', newText: 'x' }], ['vector', { action: 'send_file', path: p }], ['vector', { action: 'download', message_id: 'm', path: p }]]) {
      const r = await run(t, a); if (/oak|\/Private/.test(r) || (!/^ERR/.test(r) && p !== 'Secret plans')) out.leaks.push(t + ' ' + (a.action || '') + ' ' + p + ' → ' + r); }
  out.own = vfs.isFile(home + '/Secret plans');   // a bare name is a file of theirs, not the note with that name
  out.kept = vfs.read('/Private/Secret plans.md').includes('oak') && vfs.read('/Shared/Someone-zzzzzzzz/theirs.md') === 'not hers';
  out.closed = []; for (const [t, a] of [['bash', { command: 'ls' }], ['http_request', { url: 'https://x.y' }], ...['kick', 'ban', 'leave', 'join', 'set_profile', 'raw', 'chats', 'approve_dm'].map(x => ['vector', { action: x, to: BOB, tool: 'x' }]), ['vector', { action: 'send', to: BOB, text: 'hi' }]]) { const r = await run(t, a); if (!/^ERR/.test(r)) out.closed.push(t + ' ' + (a.action || '')); }
  out.sys = systemPrompt();
  const BOB2 = 'npub1bob2zzzzzzzzzzzzzzzzzzzz77777777'; be(BOB2); out.bob = await run('read', { path: 'draft.md' }); out.bobHome = friendFolder({ id: BOB2, name: 'Bob' }); out.ask = await run('bash', { command: 'ls' });
  S.bridgeFriends = BOB2; out.bobAll = [await run('read', { path: '/Private/Secret plans.md' }), systemPrompt().includes('Vault conventions')]; be(ALICE); out.aliceStill = await run('read', { path: '/Private/Secret plans.md' }); S.bridgeFriends = ALICE;
  be(BOB, true); out.inRoom = await run('vector', { action: 'approve_dm', to: BOB });
  be(ALICE, true); out.aliceInRoom = /^ERR/.test(await run('read', { path: '/Private/Secret plans.md' }));
  be('x', false, 'owner'); out.approved = await run('vector', { action: 'approve_dm', to: 'Bob' }); out.list = friendIds().length; await run('vector', { action: 'unapprove_dm', to: BOB }); out.after = friendIds().join();
  delete cur.vec; delete cur.vecScope; VEC.client = client; S.vecOn = on; S.bridgeReach = ''; S.bridgeFriends = ''; return out;
}, { ALICE, BOB });
ok(/^\/Shared\/Alice-0{8}$/.test(F.home) && F.got.includes(F.home + '/draft.md') && F.read === 'hello', 'anyone who writes to her: what they send is saved in their folder and read there: ' + F.got);
ok(/^Wrote/.test(F.wrote) && F.plan === 'one three' && /draft\.md/.test(F.files) && /notes\/plan\.md/.test(F.files) && /^Sent plan\.md/.test(F.sent), 'she works on it and sends it back: ' + F.sent);
ok(!F.leaks.length && F.kept && F.own, 'nothing outside their folder can be read, written, sent or overwritten: ' + F.leaks.slice(0, 3).join(' | '));
ok(!F.closed.length, 'nothing administrative, no shell, no other chats: ' + F.closed.join(', '));
ok(/You can help Alice with what they're working on/.test(F.sys) && /ask \S+ what they think/.test(F.sys) && F.sys.includes(F.home) && !/Vault conventions|Secret plans/.test(F.sys), 'she knows what is open there');
ok(/^ERR/.test(F.bob) && F.bobHome !== F.home && /ask \S+ about this person first/.test(F.ask), 'each person has their own folder, and what reaches further says to ask: ' + F.ask);
ok(/oak/.test(F.bobAll[0]) && F.bobAll[1] && /^ERR/.test(F.aliceStill), 'with someone on the list she has all her tools, and only with them');
ok(/^ERR .*settled with/.test(F.inRoom), 'nobody gets on the list by asking her in a channel: ' + F.inRoom);
ok(F.list === 2 && F.after === ALICE && /all your tools with now/.test(F.approved), 'with her Partner she adds and removes people herself: ' + F.approved);
ok(!F.aliceInRoom, 'in a community she has her own tools, whoever is talking');

// the setting
await E(() => openSettings());
ok(await E(() => [...document.querySelectorAll('#sVecTrigger option')].map((o) => o.value).join() === 'mention,digest,all' && !!document.querySelector('#sVecDigest')), 'the digest is a choice in settings, with its minutes');
await E(() => { const el = document.querySelector('#sVecDigest'); el.value = '2'; el.dispatchEvent(new Event('change')); });
ok(await E(() => S.vecDigest === 5), 'its minutes are kept to at least 5');

await E(() => (VEC.busy = false));
await done('vector_digest_test');
