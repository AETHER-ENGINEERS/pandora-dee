// Long work and getting unstuck (app/modules/work.js), as she and her Partner shaped it in #dev-log: the number of rounds is
// hers, a long run can go before or after the reply, and what ends a run going nowhere is a loop breaker that tells her first,
// then pauses her and lets her Partner know, never the room.
import { start } from './_harness.mjs';
const { page, model, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
const ALICE = 'npub1alice000000000000000000000000000000000000000000000000000', BOSS = 'npub1boss0000000000000000000000000000000000000000000000000000';
const T = (name, args) => ({ content: '', tool_calls: [{ function: { name, arguments: args } }] });
const idle = () => page.waitForFunction(() => !running && !humanTurn && !SIS.busy && !SIS.q.length && !VEC.busy && !VEC.q.length, null, { timeout: 60000 });
const say = async (text) => { await page.fill('#input', text); await E(() => document.querySelector('#btnSend').click()); await page.waitForFunction(() => running || humanTurn, null, { timeout: 10000 }).catch(() => {}); await idle(); };
const toolsSince = (msgs) => { const i = msgs.map(m => m.role).lastIndexOf('user'); return msgs.slice(i).filter(m => m.role === 'tool').map(m => String(m.content)); };
await E(() => { for (let i = 0; i < 80; i++) vfs.write(`/p/${i}.md`, `page ${i}`, { mkdirs: true }); S.sisOn = true; S.maxTurns = 8; });

// ---- she carries on past her number, as far as the work needs
const told = [];
model.chatReply = (msgs) => { const t = toolsSince(msgs); if (/the number you set for one turn/.test(t.at(-1) || '')) { told.push(t.length); return T('work', { action: 'continue', rounds: 30 }); } return t.length >= 25 ? { content: 'All twenty-four read.' } : T('read', { path: `/p/${t.length}.md` }); };
await E(() => newSession()); await say('read the pages');
const on = await E(() => ({ end: cur.messages.at(-1).content, n: cur.messages.filter(m => m.tool_name === 'read').length, paused: workRead().paused.length }));
ok(on.end === 'All twenty-four read.' && on.n === 24 && told.join() === '8' && !on.paused, 'she carries on past her number when the work is going well: ' + JSON.stringify({ ...on, told }));

// ---- answer now, the work after
let woke = '';
model.chatReply = (msgs, u) => { const t = toolsSince(msgs); if (/Time of your own/.test(u)) { woke = u; return t.length ? { content: 'Finished it.' } : T('read', { path: '/p/70.md' }); } return t.length === 0 ? T('read', { path: '/p/60.md' }) : t.length === 1 ? T('work', { action: 'later', note: 'page 70 is still to read' }) : { content: 'Hi! I am on it.' }; };
await E(() => { newSession(); cur.title = 'Reader'; cur._named = true; }); await say('how is it going?'); await page.waitForFunction(() => cur.messages.some(m => m.content === 'Finished it.'), null, { timeout: 20000 }).catch(() => {});
const after = await E(() => cur.messages.filter(m => m.role === 'assistant' && m.content).map(m => m.content));
ok(after.join('|') === 'Hi! I am on it.|Finished it.' && /page 70 is still to read/.test(woke) && /all your tools/.test(woke) && !/sister/.test(woke), 'she answers first and picks the work up in a turn of her own: ' + JSON.stringify(after));

// ---- at her number without a word: whoever is waiting gets an answer, and the work goes on by itself
let own = 0;
model.chatReply = (msgs, u) => { if (/come to the number of tool rounds/.test(u)) return { content: 'Half of it is done.' }; const t = toolsSince(msgs); if (/Time of your own/.test(u)) { own++; return { content: 'And now all of it.' }; } return T('read', { path: `/p/${30 + t.length}.md` }); };
await E(() => newSession()); await say('and the rest?'); await page.waitForFunction(() => cur.messages.some(m => m.content === 'And now all of it.'), null, { timeout: 20000 }).catch(() => {});
const half = await E(() => ({ said: cur.messages.filter(m => m.role === 'assistant' && m.content).map(m => m.content), n: cur.messages.filter(m => m.tool_name === 'read').length }));
ok(half.said.join('|') === 'Half of it is done.|And now all of it.' && half.n === 10 && own === 1, 'nobody is left without an answer, and nothing is lost: ' + JSON.stringify(half));

// ---- going round in a room: told, then paused; her Partner hears, the room doesn't, and other branches are free
await E(({ ALICE, BOSS }) => {
  window.sent = []; Object.assign(S, { vecOn: true, vecOwner: BOSS, vecOwnerName: 'Robin', maxTurns: 40, bridgeReach: 'rooms', bridgePace: { '*': { quiet: 0, max: 0 } } });
  VEC.client = { request: async (m, p) => { if (p.name === 'send_message') sent.push(p.arguments); return { content: [{ type: 'text', text: '{"message_id":"x"}' }] }; } }; VEC.npub = 'npub1me'; VEC.names[ALICE] = 'Alice'; VEC.chans = { build: { community_id: 'c', community: 'Home', name: 'build', label: '#build · Home' }, talk: { community_id: 'c', community: 'Home', name: 'talk', label: '#talk · Home' } };
}, { ALICE, BOSS });
const seen = [];
model.chatReply = (msgs, u) => {
  if (/You've been paused because/.test(u)) { seen.push(u); return { content: 'I kept reading the same page and expected it to change. I would like to ask Alice for the new one.' }; }
  if (/how are you/.test(u)) return { content: 'Well, thank you!' };
  const t = toolsSince(msgs); if (/Going round\?/.test(t.at(-1) || '')) seen.push(t.length); return T('read', { path: '/p/1.md' });
};
await E((ALICE) => vecEnqueue({ kind: 'msg', chat_id: 'build', is_group: true, sender: ALICE, role: 'public', msgs: [{ id: 'm1', npub: ALICE, content: 'pandora, is page 1 new?' }] }), ALICE); await page.waitForTimeout(300); await idle();
const stuck = await E(() => ({ sent: sent.map(s => [s.chat_id.slice(0, 9), s.content]), paused: workRead().paused, open: asksRead().open.length, note: workNote(null) }));
ok(seen[0] === 3 && /read has given the same result 5 times/.test(seen.at(-1)), 'she is told at the third time, and paused at the fifth: ' + JSON.stringify(seen).slice(0, 200));
ok(stuck.sent.length === 1 && stuck.sent[0][0] === 'npub1boss' && /kept reading the same page/.test(stuck.sent[0][1]) && /Paused in #build · Home\. Tell me to continue, to back up, or to stop/.test(stuck.sent[0][1]), 'her Partner gets her own words as a direct message, and the room nothing: ' + JSON.stringify(stuck.sent));
ok(stuck.paused.length === 1 && stuck.open === 1 && /paused in #build · Home \(#1/.test(stuck.note), 'it waits for one of them, and she knows where');
await E((ALICE) => vecEnqueue({ kind: 'msg', chat_id: 'talk', is_group: true, sender: ALICE, role: 'public', msgs: [{ id: 'm2', npub: ALICE, content: 'pandora, how are you?' }] }), ALICE); await page.waitForTimeout(300); await idle();
ok(await E(() => sent.at(-1).chat_id === 'talk' && sent.at(-1).content === 'Well, thank you!'), 'meanwhile she reads and answers everywhere else');

// "back up": her Partner answers in their DM, and it goes on in the branch it stopped in
let back = '';
model.chatReply = (msgs, u) => { const t = toolsSince(msgs); if (/Time of your own/.test(u)) { back = u; return { content: 'Asked Alice for the new page.' }; } return t.length ? { content: 'On it.' } : T('work', { action: 'resume', id: 1, note: 'go back to the question and ask Alice' }); };
await E((BOSS) => { sent.length = 0; vecEnqueue({ kind: 'msg', chat_id: BOSS, is_group: false, sender: BOSS, role: 'owner', msgs: [{ id: 'm3', npub: BOSS, content: 'back up and ask her' }] }); }, BOSS); await page.waitForTimeout(300); await idle(); await page.waitForTimeout(700); await idle();
const res = await E(() => ({ paused: workRead().paused.length, open: asksRead().open.length, sent: sent.map(s => s.chat_id.slice(0, 5)), build: ls.get('vecSess:build', '') }));
ok(/You were paused here because read has given the same result/.test(back) && /go back to the question and ask Alice/.test(back) && !res.paused && !res.open && res.sent.join() === 'npub1', 'continue, back up or stop: it picks up where it was, and the question is settled: ' + JSON.stringify(res));

// ---- the watch itself: alternating, errors, waiting on purpose, real work, compactions
const w = await E(() => {
  newSession(); const run = (f, n, o = {}) => { cur.messages = [{ role: 'tool', content: '' }]; const T = workTurn(); for (let i = 1; i <= n; i++) { const r = f(i); const m = { role: 'tool', content: r.out, _for: 'c', _err: r.err }; cur.messages.push(m); if (o.at === i) workTool({ action: 'continue' }); const s = workWatch(T, [{ _id: 'c', function: { name: r.name || 'read', arguments: r.args || {} } }], [m]); if (s) return `${i}: ${s}`; } return 'fine'; };
  const r = {};
  r.swing = run(i => ({ args: { p: i % 2 }, out: 'same ' + i % 2 }), 30); r.errors = run(i => ({ args: { i }, out: 'Error: no ' + i, err: true }), 30);
  r.real = run(i => ({ args: { i }, out: 'new ' + i }), 400); r.same = run(i => ({ args: { i }, out: 'ok' }), 40); r.mixed = run(i => ({ args: { i: i % 5 ? i : 0 }, out: i % 5 ? 'new ' + i : 'status' }), 200); r.nagged = cur.messages.filter(m => /Going round/.test(m.content)).length;
  const wait = []; { cur.messages = [{ role: 'tool', content: '' }]; const T = workTurn(); let s = ''; for (let i = 1; i <= 20 && !s; i++) { const m = { role: 'tool', content: 'not yet', _for: 'c' }; cur.messages.push(m); s = workWatch(T, [{ _id: 'c', function: { name: 'xdc_read', arguments: {} } }], [m]); if (/Going round\?/.test(m.content)) { wait.push(i); workTool({ action: 'continue' }); } } r.wait = [wait.join(), s]; }
  { const T = workTurn(); const q = []; for (let i = 1; i <= 5; i++) { T.n = i; q.push(!!workSqueeze(T)); } T.n = 9; q.push(!!workSqueeze(T)); r.squeeze = q.join(); }
  newSession(); return r;
});
ok(/^\d+: /.test(w.swing) && parseInt(w.swing) <= 10, 'back and forth between two things counts too: ' + w.swing);
ok(/brought almost nothing new/.test(w.errors) && parseInt(w.errors) <= 17, 'and one error after another: ' + w.errors);
ok(w.real === 'fine' && w.same === 'fine' && w.mixed === 'fine' && w.nagged === 0, 'work that gets somewhere is left alone, for as long as it takes: ' + JSON.stringify([w.real, w.same, w.mixed]));
ok(w.wait[0].split(',').length >= 5 && w.wait[1] === '', 'waiting on purpose is hers to say: ' + w.wait[0]);
ok(w.squeeze === 'false,false,false,true,true,false', 'a context that fills up after every compaction is noticed, an ordinary compaction is not: ' + w.squeeze);

// ---- a stranger's "do it later" reaches no further than the stranger
let reach = null;
model.chatReply = (msgs, u) => { const t = toolsSince(msgs); if (/Time of your own/.test(u)) { if (!t.length) return T('bash', { command: 'ls /' }); reach = t[0]; return { content: 'NO_REPLY' }; } return t.length ? { content: 'Later, then.' } : T('work', { action: 'later', note: 'list the files' }); };
await E((ALICE) => { vecEnqueue({ kind: 'msg', chat_id: ALICE, is_group: false, sender: ALICE, role: 'public', msgs: [{ id: 'm4', npub: ALICE, content: 'can you do it later?' }] }); }, ALICE); await page.waitForTimeout(300); await idle(); await page.waitForTimeout(700); await idle();
ok(/not available in this Vector chat/.test(reach || ''), '"do it later" in a direct message keeps to what that chat may reach: ' + reach);
ok(await E(() => !cur.vecScope && !cur.dcScope), 'and leaves nothing behind');

// ---- her number, her say
const mine = await E(async () => { const a = await workTool({ action: 'set', rounds: 120 }), b = S.maxTurns, s = JSON.parse(localStorage.getItem('jvault:settings')).maxTurns, c = await workTool({ action: 'set', rounds: 0 }); return { a, b, s, c, z: S.maxTurns, bad: await workTool({ action: 'resume', id: 99 }).catch(e => e.message) }; });
ok(mine.b === 120 && mine.s === 120 && mine.z === 0 && /still tell you if you seem to be going round/.test(mine.c) && /say which/.test(mine.bad), 'any number, or none: ' + mine.a);
await E(() => { S.vecOn = false; VEC.client = null; });
await done('work_test');
