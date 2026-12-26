// Her pace (app/modules/net/06-pace.js) and how she asks her Partner (07-asks.js), as they and she shaped it in #dev-log:
// a burst is read whole, an exchange between two people is one stretch, typing holds it, edits land before she reads,
// each room's timers are hers, staying quiet is quiet, and questions go out as direct messages that come up again.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
const ALICE = 'npub1alice000000000000000000000000000000000000000000000000000', BOB = 'npub1bob00000000000000000000000000000000000000000000000000000', ME = 'npub1pandora0000000000000000000000000000000000000000000000000', BOSS = 'npub1boss0000000000000000000000000000000000000000000000000000';
await E(({ ALICE, BOB, ME, BOSS }) => {
  Object.assign(S, { vecTrigger: 'all', vecWords: 'pandora', vecDm: 'anyone', vecOwner: BOSS, vecOn: true, bridgePace: {} });
  VEC.npub = ME; VEC.names[ALICE] = 'Alice'; VEC.names[BOB] = 'Bob'; VEC.names[BOSS] = 'Mrrowr';
  VEC.chans = { build: { community_id: 'c', community: 'Home', name: 'dev-log', label: '#dev-log · Home' }, news: { community_id: 'c', community: 'Home', name: 'news', label: '#news · Home' } };
  VEC.busy = true; // she's in a turn: everything here gathers, and the test looks at it with its own clock
  window.T0 = Date.now(); window.say = (m, at = 0) => { const real = Date.now; Date.now = () => T0 + at * 1000; try { vecIncoming({ is_group: true, chat_id: 'build', ...m }); } finally { Date.now = real; } };
  window.W = (c = 'build') => PACE.wait.get('Vector:' + c); window.ready = (at, c = 'build') => paceReady(W(c), T0 + at * 1000); window.clean = () => { PACE.wait.clear(); PACE.typing.clear(); VEC.q.length = 0; };
}, { ALICE, BOB, ME, BOSS });

// ---- a burst from one person
const burst = await E((ALICE) => { for (let i = 0; i < 5; i++) say({ id: 'b' + i, npub: ALICE, content: 'line ' + i }, i * 4); const r = { mid: ready(17), soon: ready(30), whole: ready(37), item: paceItem(W()) }; clean(); return r; }, ALICE);
ok(!burst.mid && !burst.soon && burst.whole && burst.item.msgs.length === 5 && !burst.item.digest && burst.item.sender === ALICE, 'five quick messages reach her once, together, after 20 quiet seconds');

// ---- two people going back and forth
const chain = await E(({ ALICE, BOB }) => {
  for (let i = 0; i < 6; i++) say({ id: 'c' + i, npub: i % 2 ? BOB : ALICE, content: 'point ' + i, ...(i ? { replied_to: 'c' + (i - 1), replied_to_npub: i % 2 ? ALICE : BOB } : {}) }, i * 10);
  const item = paceItem(W()), r = { mid: ready(55), whole: ready(71), item, text: batchText('Vector', item, 'channel #dev-log · Home') }; clean(); return r;
}, { ALICE, BOB });
ok(!chain.mid && chain.whole && chain.item.msgs.length === 6 && chain.item.digest && !chain.item.named, 'a reply chain between two people is one stretch, not a turn for each line');
ok(/2 people are talking here \(Alice, Bob\)/.test(chain.text) && /Bob \(message c1, replying to Alice\): point 1/.test(chain.text) && /answer NO_REPLY/.test(chain.text), 'she sees who said what, and to whom');
ok(await E(({ ALICE, BOB }) => { for (let i = 0; i < 30; i++) say({ id: 'l' + i, npub: i % 2 ? BOB : ALICE, content: 'x' }, i * 4); const r = !ready(89) && ready(90); clean(); return r; }, { ALICE, BOB }), 'a chat that never pauses still reaches her after 90 seconds');
const long = await E(({ ALICE, BOB }) => { const post = 'First paragraph.\n\n' + 'word '.repeat(9000) + '\nThe point is at the end.'; say({ id: 'p1', npub: ALICE, content: post }); say({ id: 'p2', npub: BOB, content: 'agreed' }, 1); const t = batchText('Vector', paceItem(W()), 'here'); clean(); return t; }, { ALICE, BOB });
ok(/The point is at the end\./.test(long) && /\n    The point/.test(long), 'a long post is read whole, not cut at its beginning');

// ---- named: a few seconds, with the conversation around it
const called = await E(({ ALICE, BOB }) => { say({ id: 'n1', npub: ALICE, content: 'I think it is the cache' }); say({ id: 'n2', npub: BOB, content: 'pandora, what do you say?' }, 3); say({ id: 'n3', npub: BOB, content: 'it only fails at night' }, 5); const item = paceItem(W()); const r = { early: ready(8), then: ready(10), item, text: batchText('Vector', item, 'here') }; clean(); return r; }, { ALICE, BOB });
ok(!called.early && called.then && called.item.named === 'n2' && called.item.sender === BOB && called.item.msgs.length === 3, "named, it reaches her in seconds, with what was said before and the rest of the person's thought");
ok(/→ Bob \(message n2\)/.test(called.text) && /Answer the message marked →/.test(called.text) && !/→ Alice/.test(called.text), 'and the one for her is marked');

// ---- in a room where only her name wakes her, being named brings the last minutes along
const heard = await E(({ ALICE, BOB }) => {
  S.vecTrigger = 'mention'; const r = {};
  say({ id: 'h0', npub: BOB, content: 'long ago' }, -700); say({ id: 'h1', npub: ALICE, content: '', attachments: [{ name: 'flag.png', extension: 'png', size: 9 }] }, 0); say({ id: 'h2', npub: ALICE, content: 'typo' }, 5); paceEvent('Vector', { chat_id: 'build', type: 'update', message_id: 'h2', edited: true, content: 'painted it today' }); say({ id: 'h3', npub: BOB, content: 'oops' }, 6); paceEvent('Vector', { chat_id: 'build', type: 'deleted', message_id: 'h3' });
  r.quiet = !W(); say({ id: 'h4', npub: ALICE, content: 'Pandora, what do you think of it?' }, 20); r.one = paceItem(W()); clean();
  say({ id: 'h5', npub: BOB, content: 'the red one is better' }, 30); say({ id: 'h6', npub: ALICE, content: 'pandora?' }, 40); r.two = batchText('Vector', paceItem(W()), 'here'); clean(); PACE.heard.clear();
  S.bridgePace = { 'Vector:build': { before: 0 } }; say({ id: 'h7', npub: BOB, content: 'x' }, 50); say({ id: 'h8', npub: ALICE, content: 'pandora?' }, 51); r.none = W().msgs.length; S.bridgePace = {}; clean(); PACE.heard.clear(); S.vecTrigger = 'all'; return r;
}, { ALICE, BOB });
ok(heard.quiet && heard.one.msgs.map(m => m.id).join() === 'h1,h2,h4' && heard.one.msgs[1].content === 'painted it today' && heard.one.sender === ALICE && !heard.one.digest, 'a picture sent just before her name comes with it: ' + heard.one.msgs.map(m => m.id));
ok(/Bob \(message h5\): the red one is better/.test(heard.two) && /→ Alice \(message h6\)/.test(heard.two) && heard.none === 1, "and so does what others said; how far back is hers to set");

// ---- typing holds it, edits land, deletions go
const typing = await E(({ ALICE, BOB, ME }) => {
  const t = (at, e) => paceEvent('Vector', { chat_id: 'build', ...e }, T0 + at * 1000); const r = {};
  say({ id: 't1', npub: ALICE, content: 'so' }); t(15, { type: 'typing', npub: ALICE, until: Math.floor((T0 + 40000) / 1000) }); r.held = !ready(25) && !ready(39); r.grace = !ready(50) && ready(61);
  t(16, { type: 'typing', npub: ME, until: Math.floor((T0 + 80000) / 1000) }); r.notMine = ready(61);
  say({ id: 't2', npub: ALICE, content: 'here it is' }, 20); r.said = !ready(30) && ready(40);
  t(21, { type: 'update', message_id: 't2', edited: true, content: 'here it is, corrected' }); t(21, { type: 'update', message_id: 't1', reactions: [1], content: 'not an edit' }); r.edit = W().msgs.map(m => m.content).join('|');
  t(22, { type: 'deleted', message_id: 't1' }); r.gone = W().msgs.length; t(23, { type: 'deleted', message_id: 't2' }); r.none = !W(); clean(); return r;
}, { ALICE, BOB, ME });
ok(typing.held && typing.grace && typing.notMine, 'while someone is typing it waits, and a little longer once they stop: ' + JSON.stringify(typing));
ok(typing.said, 'once they have said it, the wait is the usual one again');
ok(typing.edit === 'so|here it is, corrected' && typing.gone === 1 && typing.none, 'an edit changes the message before she reads it, and a deleted one never reaches her');

// ---- while she's busy it keeps gathering; free again, it comes as one turn
const busy = await E(async ({ ALICE, BOB }) => {
  const keep = S.model; S.model = ''; S.bridgePace = { '*': { quiet: 1, max: 5 } }; vecIncoming({ is_group: true, chat_id: 'build', id: 'w1', npub: ALICE, content: 'a' }); await new Promise(r => setTimeout(r, 2300)); vecIncoming({ is_group: true, chat_id: 'build', id: 'w2', npub: BOB, content: 'b' });
  const held = W()?.msgs.length, q = VEC.q.length; await new Promise(r => setTimeout(r, 1200)); let got = null; const push = VEC.q.push; VEC.q.push = function (x) { got = x; return push.call(this, x); }; VEC.busy = false; paceTick(); for (let i = 0; i < 50 && (VEC.busy || VEC.q.length); i++) await new Promise(r => setTimeout(r, 100)); VEC.busy = true; VEC.q.push = push; S.model = keep; S.bridgePace = {}; clean(); return { held, q, got: got?.msgs.length };
}, { ALICE, BOB });
ok(busy.held === 2 && busy.q === 0 && busy.got === 2, 'while she is in a turn the rest gathers, so she never answers a chat that moved on: ' + JSON.stringify(busy));

// ---- each room at its own pace, set by her
const pace = await E(async ({ ALICE, BOB }) => {
  const r = {}; cur.vec = { chat_id: 'build', is_group: true, sender: ALICE }; cur.vecScope = 'public'; const client = VEC.client; VEC.client = { request: async () => ({ content: [{ type: 'text', text: '{}' }] }) };
  r.now = await vectorTool({ action: 'pace' }); r.set = await vectorTool({ action: 'pace', quiet: 45, max: 120 }); r.other = await vectorTool({ action: 'pace', to: 'news', listen: 'digest' }).catch(e => e.message);
  cur.vecScope = 'owner'; r.news = await vectorTool({ action: 'pace', to: 'news', listen: 'digest', every: 60 }); r.bad = await vectorTool({ action: 'pace', listen: 'sometimes' }).catch(e => e.message);
  say({ id: 's1', npub: ALICE, content: 'x' }); r.build = !ready(44) && ready(45); say({ id: 's2', npub: ALICE, content: 'x', chat_id: 'news' }); r.digest = !ready(3599, 'news') && ready(3600, 'news');
  say({ id: 's3', npub: BOB, content: 'Pandora?', chat_id: 'news' }, 10); r.calledThere = ready(15, 'news') && W('news').msgs.length === 2;
  r.dm = (vecIncoming({ is_group: false, chat_id: ALICE, npub: ALICE, id: 'd1', content: 'hey' }), paceOf('Vector', ALICE, false).quiet);
  await vectorTool({ action: 'pace', quiet: 3000, max: 90000, named: 40 }); const own = paceOf('Vector', 'build', true); PACE.wait.clear(); say({ id: 'z1', npub: BOB, content: 'pandora?' }); r.any = [own.quiet, own.max, !ready(39), ready(40)].join();
  r.reset = await vectorTool({ action: 'pace', reset: true }); r.after = paceOf('Vector', 'build', true).quiet; r.saved = !!JSON.parse(localStorage.getItem('jvault:settings')).bridgePace['Vector:news'];
  delete cur.vec; delete cur.vecScope; VEC.client = client; S.bridgePace = {}; clean(); return r;
}, { ALICE, BOB });
ok(/all of it, once it has been quiet for 20 s/.test(pace.now) && /starting values/.test(pace.now) && /quiet for 45 s/.test(pace.set) && pace.build, 'she sets how long a room waits: ' + pace.set);
ok(/digest of the rest every 60 minutes/.test(pace.news) && pace.digest && pace.calledThere, 'one room can be a digest while another is lively, and her name still reaches her there at once');
ok(pace.any === '3000,90000,true,true', 'any number she picks is the number, also for how soon her name reaches her: ' + pace.any);
ok(/only message this chat/.test(pace.other) && /named, digest or all/.test(pace.bad) && pace.dm === 5 && pace.after === 20 && pace.saved, 'direct messages wait 5 s; reset goes back; it is kept');

// ---- her thinking stays hers
const said = await E(() => ['Let them handle it. .</think>. Lucky shared the link.', '<think>hm</think>Hello!', 'plan</think>more</think> Done.', 'The tag is `</think>`, Bob.', 'all of it</think>', 'Just this.'].map(bridgeSpoken));
ok(said.join('|') === 'Lucky shared the link.|Hello!|Done.|The tag is `</think>`, Bob.||Just this.', 'only what she says is posted, also when her thinking was closed without being opened: ' + said.join('|'));

// ECHO-007: an aside written beside a tool call is never posted in place of the answer
const fin = await E(() => [
  [{ role: 'assistant', content: 'Let me look that up.', tool_calls: [{}] }, { role: 'tool', content: 'x' }, { role: 'assistant', content: 'Here it is.' }],
  [{ role: 'assistant', content: 'Let me look that up.', tool_calls: [{}] }, { role: 'tool', content: 'x' }, { role: 'assistant', content: '' }],
  [{ role: 'assistant', content: 'Checking the room…', tool_calls: [{}] }],
].map(f => bridgeFinal(f)?.content ?? null));
ok(fin[0] === 'Here it is.' && fin[1] === null && fin[2] === null, 'only her final words go out; a turn that ends empty posts nothing, not her aside: ' + JSON.stringify(fin));
// ---- staying quiet
const hush = await E(() => ['NO_REPLY', "I'll leave this one to them. NO_REPLY", 'This is between Alice and Bob.\n\nNO_REPLY', '(NO_REPLY)', 'NO_REPLY: the link looked sketchy', 'I fixed how `NO_REPLY` works, Bob: it was being cut out.', 'The marker is NO_REPLY', 'Happy to help!'].map(bridgeQuiet));
ok(hush.slice(0, 5).every(h => h.quiet) && hush.slice(5).every(h => !h.quiet), 'a decision to stay quiet is never posted, and talking about NO_REPLY still is: ' + JSON.stringify(hush.map(h => h.quiet)));
ok(hush[4].note === 'the link looked sketchy' && hush.slice(0, 4).every(h => !h.note), 'a private note only when she writes one');
ok(await E(() => { quietNote('#dev-log · Home', 'the link looked sketchy'); quietNote('x', ''); const t = vfs.read(QUIET_NOTES); return /#dev-log · Home: the link looked sketchy/.test(t) && (t.match(/^- /gm) || []).length === 1; }), 'kept in her own quiet notes');

// ---- asking her Partner
const ask = await E(async ({ ALICE, BOSS }) => {
  const r = {}, sent = []; const client = VEC.client; VEC.client = { request: async (m, p) => { if (p.name === 'send_message') sent.push(p.arguments); return { content: [{ type: 'text', text: '{"message_id":"x"}' }] }; } };
  cur.vec = { chat_id: 'build', is_group: true, sender: ALICE }; cur.vecScope = 'public';
  r.said = await runTool('notify_partner', { message: 'Alice would like files shared in DMs. She seems lovely and has a comic to finish. What do you think?', question: true }, null); r.inbox = vfs.isFile(VEC_INBOX) && /comic/.test(vfs.read(VEC_INBOX));
  r.closed = await runTool('notify_partner', { action: 'open' }, null).catch(e => e.message); r.pass = await runTool('notify_partner', { message: 'Alice says thank you' }, null);
  delete cur.vec; delete cur.vecScope; r.first = sent.map(x => [x.chat_id === BOSS, x.content]); r.note = askNote(); sent.length = 0;
  // what comes round is a turn of hers, not a line from the app: caught here before it runs
  const t = Date.now(), at = async h => { VEC.q.length = 0; sent.length = 0; await asksTick(t + h * 3600e3); return VEC.q.filter(x => x.kind === 'own').map(x => x.text).join('\n') + (sent.length ? ' SENT BY THE APP' : ''); };
  r.h1 = await at(1); r.h25 = await at(25); r.item = VEC.q.map(x => [x.kind, x.chat_id === BOSS, x.role, x.is_group]).join(); r.h26 = await at(26); r.many = []; for (let d = 3; d < 60; d++) r.many.push(!!(await at(d * 24)));
  r.open = await runTool('notify_partner', { action: 'open' }, null); r.again = await runTool('notify_partner', { action: 'again', id: 1, every: 2 }, null); r.h2 = [await at(1443), await at(1447), await at(1449)].map(Boolean).join();
  r.settled = await runTool('notify_partner', { action: 'settled', id: 1 }, null); r.after = await at(2000); r.empty = askNote();
  // an inbox nobody looked at: shown to her every day for as long as it's open
  vfs.write(VEC_INBOX, '# Vector Inbox\n\n- [ ] **Mon** · Bob in DM: the door code changed\n- [x] **Mon** · Bob in DM: done already\n- [ ] **Tue** · Bob in DM · _also sent at once_: you know this\n'); const o = asksRead(); o.inboxAt = 0; asksWrite(o);
  r.in = []; for (const h of [3000, 3002, 3003, 3027, 3052, 3077, 3102, 3127]) r.in.push(await at(h)); r.later = await (async () => { VEC.client = null; const x = await runTool('notify_partner', { message: 'one for later', question: true }, null); VEC.client = { request: async (m, p) => { if (p.name === 'send_message') sent.push(p.arguments); return { content: [{ type: 'text', text: '{}' }] }; } }; sent.length = 0; await asksTick(t + 4000 * 3600e3); return [x, sent.map(y => y.content).join()]; })();
  VEC.q.length = 0; VEC.client = client; vfs.write('/Pandora/Asks.json', '{}'); return r;
}, { ALICE, BOSS });
ok(ask.first[0][0] && /^Alice would like files shared/.test(ask.first[0][1]) && !ask.inbox && /direct message on Vector \(question #1\)/.test(ask.said), 'a question goes straight to her Partner, in her own words: ' + ask.said);
ok(/between you and/.test(ask.closed) && ask.first[1]?.[0] && /Alice: Alice says thank you/.test(ask.first[1][1]) && /Told .* now \(Vector DM/.test(ask.pass), 'passing something on is a direct message too: ' + ask.pass);
ok(ask.h1 === '' && /- #1 \(asked .*Alice would like files/.test(ask.h25) && ask.item === 'own,true,owner,false' && ask.h26 === '' && !/SENT BY THE APP/.test(ask.h25), 'unanswered, it comes back to her a day later as a turn of her own with her Partner, and the app says nothing for her');
ok(/in your own words/.test(ask.h25) && /Pester them as much as you like/.test(ask.h25) && /all your tools and this turn is yours/.test(ask.h25), 'to nudge them her way, or to work on something');
ok(ask.many.length === 57 && ask.many.every(Boolean), 'every day, with no last time');
ok(/every 2 hours/.test(ask.again) && ask.h2 === 'true,true,true', 'and as often as she likes: ' + ask.h2);
ok(/#1 "Alice would like/.test(ask.note) && /#1 .*Alice would like/.test(ask.open) && /^Settled/.test(ask.settled) && ask.after === '' && ask.empty === '', "under her Partner's messages she sees what's open, and settled means settled");
ok(ask.in[0] === '' && /the door code changed/.test(ask.in[1]) && !/done already|you know this/.test(ask.in.join()) && ask.in[2] === '' && ask.in.slice(3).every(Boolean), "what only went into an inbox is shown to her every day while it's open: " + ask.in.map(x => x.length));
ok(/^Kept as question/.test(ask.later[0]) && ask.later[1] === 'one for later', "a question asked while they couldn't be reached goes out once they can");
ok(await E(() => { cur.vec = { chat_id: 'build', is_group: true, sender: 'x' }; cur.vecScope = 'public'; const a = systemPrompt(); S.bridgeReach = 'rooms'; const b = systemPrompt(); S.bridgeReach = ''; delete cur.vec; delete cur.vecScope; return [a, b].every(t => /offer once, not as if it was said to you/.test(t) && /the decision is yours/.test(t) && /Don't tell the room that you're going to ask/.test(t) && /opened with web_fetch/.test(t)); }), 'every room she is in carries how she wants to take part');
ok(await E(async (ALICE) => { const client = VEC.client; VEC.client = { request: async () => ({ content: [{ type: 'text', text: '{}' }] }) }; cur.vec = { chat_id: 'build', is_group: true, sender: ALICE }; cur.vecScope = 'public'; const t = await vectorTool({ action: 'react', message_id: 'm', emoji: '💎' }), p = systemPrompt(); delete cur.vec; delete cur.vecScope; VEC.client = client; return /^Reacted 💎, and they can see it\./.test(t) && /answer NO_REPLY/.test(t) && /Your answer is something you say to the people there/.test(p); }, ALICE), 'after a reaction she is told it has been seen, so she has no need to report it');

// ---- the same on Discord
const dc = await E(() => {
  Object.assign(S, { dcTrigger: 'digest', dcChannels: 'g1', dcOn: true, dcWords: 'pandora' }); DC.user = { id: '900' }; DC.chans = { '55': { guild_id: 'g1', name: 'build', label: '#build · G' } }; DC.busy = true; const m = (id, who, text, x = {}) => dcIncoming({ id, chat_id: '55', guild_id: 'g1', guild: 'G', is_group: true, author: { id: who, name: who === '1' ? 'Muse' : 'Tessel' }, text, ...x });
  m('1', '1', 'shall we?'); m('2', '2', 'yes', { reply_to: { id: '1', author_id: '1' } }); const w = PACE.wait.get('Discord:55'), item = paceItem(w); const r = { early: paceReady(w, Date.now() + 60000), due: paceReady(w, Date.now() + 31 * 60000), text: batchText('Discord', item, 'channel #build · G') };
  paceEvent('Discord', { type: 'typing', chat_id: '55', user_id: '2' }); m('3', '1', 'Pandora, join us?'); r.called = paceItem(w).named; clean(); DC.busy = false; S.dcOn = false; return r;
});
ok(!dc.early && dc.due && /Tessel \(message 2, replying to Muse\): yes/.test(dc.text) && /discord action=reply/.test(dc.text) && dc.called === '3', 'Discord has the same pace, digest included');
await E(() => { VEC.busy = false; S.vecOn = false; });
await done('pace_test');
