// Vector's digest mode (app/vector_digest.py): in channels, being named (or a trigger word) and DMs are answered
// right away; everything else waits, and comes to her as one turn every so often (or once 40 are waiting), each
// message with who said it. Being named brings what was waiting in that channel along.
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
const say = (m) => E((m) => vecIncoming({ is_group: true, chat_id: 'chanA', ...m }), m);

await say({ id: 'm1', npub: ALICE, content: 'morning all' });
await say({ id: 'm2', npub: BOB, content: 'who is up for a walk later?' });
ok(await E(() => VEC.q.length === 0 && VEC.digest.chanA?.msgs.length === 2), 'messages that don\'t name her wait in the digest');

await E(() => vecDigestDue(false, Date.now() + 5 * 60000));
ok(await E(() => VEC.q.length === 0), 'not before its time');
await E(() => vecDigestDue(false, Date.now() + 31 * 60000));
const d = await E(() => ({ n: VEC.q.length, item: VEC.q[0], left: Object.keys(VEC.digest).length }));
ok(d.n === 1 && d.item.digest && d.item.msgs.length === 2 && d.left === 0, 'after its minutes, the digest is one turn: ' + JSON.stringify({ n: d.n, left: d.left }));
const text = await E((item) => vecDigestText(item, 'channel #general · Home'), d.item);
ok(/a digest: 2 messages/.test(text) && /2 people are talking here \(Alice, Bob\)/.test(text), 'she reads who was talking: ' + text.split('\n').slice(0, 2).join(' '));
ok(/Alice \(message m1\): morning all/.test(text) && /Bob \(message m2\): who is up/.test(text), 'and each message with who said it');
ok(/answer once, briefly/.test(text) && /NO_REPLY/.test(text), 'and that she answers once, or lets it pass');

// named: what was waiting comes along, and she answers the one that named her
await E(() => (VEC.q.length = 0));
await say({ id: 'm3', npub: ALICE, content: 'the park, at four?' });
await say({ id: 'm4', npub: BOB, content: 'pandora, are you coming?' });
const n = await E(() => ({ q: VEC.q.length, item: VEC.q[0], left: Object.keys(VEC.digest).length }));
ok(n.q === 1 && n.item.named === 'm4' && n.item.msgs.map((m) => m.id).join() === 'm3,m4' && n.left === 0, 'named: answered right away, with what was waiting before it');
const t2 = await E((item) => vecDigestText(item, 'channel #general · Home'), n.item);
ok(/Bob named you/.test(t2) && /→ Bob \(message m4\)/.test(t2) && /Answer the message marked →/.test(t2), 'she knows which one to answer');

// Bob wrote to her, and while that waits he names her again after others talked: two turns, and nobody's words become his
await E(() => ((S.vecTrigger = 'digest'), (VEC.q.length = 0)));
await say({ id: 'k1', npub: BOB, content: 'pandora, one thing' });
await say({ id: 'k2', npub: ALICE, content: 'I brought soup', replied_to: 'k1', replied_to_npub: BOB });
await say({ id: 'k3', npub: BOB, content: 'pandora, and another' });
const k = await E(() => VEC.q.map((i) => ({ digest: !!i.digest, ids: i.msgs.map((m) => m.id).join(), text: i.digest ? vecDigestText(i, 'here') : '' })));
ok(k.length === 2 && !k[0].digest && k[0].ids === 'k1' && k[1].digest && k[1].ids === 'k2,k3', 'a digest is never joined to the turn waiting before it: ' + JSON.stringify(k.map((i) => i.ids)));
ok(/Alice \(message k2, replying to Bob\): I brought soup/.test(k[1].text) && /which is Bob's and for you/.test(k[1].text), 'each line says whose it is and who it answers');
ok(await E(() => /^Muse \(message b1\)/m.test(vecDigestText({ msgs: [{ id: 'b1', npub: VEC.q[0].sender, _bridged: 'Muse', content: 'hi' }] }, 'here'))), "a bridged message is the person's who wrote it, not the bridge's");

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

// a DM is answered as it always was
await E(() => (VEC.q.length = 0));
await E((ALICE) => vecIncoming({ is_group: false, chat_id: ALICE, npub: ALICE, id: 'd1', content: 'hey' }), ALICE);
ok(await E(() => VEC.q.length === 1 && !VEC.q[0].digest), 'a DM is answered right away');

// a long digest goes sooner
await E(() => (VEC.q.length = 0));
for (let i = 0; i < 40; i++) await say({ id: 'x' + i, npub: i % 2 ? ALICE : BOB, content: 'chatter ' + i });
ok(await E(() => VEC.q.length === 1 && VEC.q[0].msgs.length === 40 && !VEC.digest.chanA), 'forty waiting: the digest goes without waiting for its time');

// with "when named" (as before) nothing waits
await E(() => ((S.vecTrigger = 'mention'), (VEC.q.length = 0)));
await say({ id: 'y1', npub: ALICE, content: 'just chatting' });
ok(await E(() => VEC.q.length === 0 && !VEC.digest.chanA), 'with "when named" the rest is left as before');

// the setting
await E(() => openSettings());
ok(await E(() => [...document.querySelectorAll('#sVecTrigger option')].map((o) => o.value).join() === 'mention,digest,all' && !!document.querySelector('#sVecDigest')), 'the digest is a choice in settings, with its minutes');
await E(() => { const el = document.querySelector('#sVecDigest'); el.value = '2'; el.dispatchEvent(new Event('change')); });
ok(await E(() => S.vecDigest === 5), 'its minutes are kept to at least 5');

await E(() => (VEC.busy = false));
await done('vector_digest_test');
