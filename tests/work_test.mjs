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
model.chatReply = (msgs) => { const t = toolsSince(msgs); if (/the number you set for one turn/.test(t.at(-1) || '')) { told.push(t.length); return T('work', { action: 'resume', rounds: 30 }); } return t.length >= 25 ? { content: 'All twenty-four read.' } : T('read', { path: `/p/${t.length}.md` }); };
await E(() => newSession()); await say('read the pages');
const on = await E(() => ({ end: cur.messages.at(-1).content, n: cur.messages.filter(m => m.tool_name === 'read').length, paused: workRead().paused.length }));
ok(on.end === 'All twenty-four read.' && on.n === 24 && told.join() === '8' && !on.paused, 'she carries on past her number when the work is going well: ' + JSON.stringify({ ...on, told }));

// ---- answer now, the work after
let woke = '';
model.chatReply = (msgs, u) => { const t = toolsSince(msgs); if (/Time of your own/.test(u)) { woke = u; return t.length ? { content: 'Finished it.' } : T('read', { path: '/p/70.md' }); } return t.length === 0 ? T('read', { path: '/p/60.md' }) : t.length === 1 ? T('work', { action: 'later', note: 'page 70 is still to read' }) : { content: 'Hi! I am on it.' }; };
await E(() => { newSession(); cur.title = 'Reader'; cur._named = true; }); await say('how is it going?'); await page.waitForFunction(() => cur.messages.some(m => m.content === 'Finished it.'), null, { timeout: 20000 }).catch(() => {});
const after = await E(() => cur.messages.filter(m => m.role === 'assistant' && m.content).map(m => m.content));
ok(after.join('|') === 'Hi! I am on it.|Finished it.' && /page 70 is still to read/.test(woke) && /all your tools/.test(woke) && !/sister/.test(woke), 'she answers first and picks the work up in a turn of her own: ' + JSON.stringify(after));

// a branch she's only just started, and one after a reload with letters off: the work still comes back
const early = await E(async () => {
  newSession(); const id = cur.id; cur.messages.push({ role: 'user', content: 'hi', ts: Date.now() }); const listed = sessions.some(s => s.id === id); workLetter(id, 'x'); const r = [listed, sessions.some(s => s.id === id)]; SIS.q.length = 0;
  const on = S.sisOn; S.sisOn = false; sisResume(); r.push(SIS.q.some(q => q.id === id)); SIS.q.length = 0; delete SIS.mail[id]; S.sisOn = on; return r;
});
ok(early.join() === 'false,true,true', 'work left in a brand-new branch, or before a reload, is kept: ' + early);

// the mailbox opens a few seconds after the app does: what came in before that joins what was kept, and neither is lost
const box = await E(async () => {
  while (!SIS.loaded) await new Promise(r => setTimeout(r, 100)); const keep = [SIS.mail, SIS.names], L = (id, text) => ({ id, from: 'f', fromName: 'Wren', text, ts: 1, hop: 0 }), id = cur.id;
  saveSession.flush(); vfs.write('/Pandora/Sisters/mailbox.json', JSON.stringify({ [id]: [L('a', 'kept')] }), { mkdirs: true }); vfs.write('/Pandora/Sisters/names.json', JSON.stringify({ old: 'Loom' }));
  SIS.loaded = false; SIS.mail = { [id]: [L('b', 'early')] }; SIS.names = { [id]: 'Anvil' }; sisSaveNow(); sisNamesSave(); const untouched = /kept/.test(vfs.read('/Pandora/Sisters/mailbox.json')); await sisLoad(); SIS.q.length = 0; clearTimeout(SIS.timers[id]); delete SIS.timers[id];
  const r = [untouched, SIS.mail[id].map(l => l.text).join('+'), JSON.parse(vfs.read('/Pandora/Sisters/mailbox.json'))[id].length, Object.values(JSON.parse(vfs.read('/Pandora/Sisters/names.json'))).join('+')]; [SIS.mail, SIS.names] = keep; delete SIS.mail[id]; sisSaveNow(); sisNamesSave(); return r;
});
ok(box.join() === 'true,kept+early,2,Loom+Anvil', 'letters and names from before the mailbox opened are kept with the rest: ' + box);

// ---- at her number without a word: whoever is waiting gets an answer, and the work goes on by itself
let own = 0;
model.chatReply = (msgs, u) => { if (/come to the number of tool rounds/.test(u)) return { content: 'Half of it is done.' }; const t = toolsSince(msgs); if (/Time of your own/.test(u)) { own++; return { content: 'And now all of it.' }; } return T('read', { path: `/p/${30 + t.length}.md` }); };
await E(() => newSession()); await say('and the rest?'); await page.waitForFunction(() => cur.messages.some(m => m.content === 'And now all of it.'), null, { timeout: 20000 }).catch(() => {});
const half = await E(() => ({ said: cur.messages.filter(m => m.role === 'assistant' && m.content).map(m => m.content), n: cur.messages.filter(m => m.tool_name === 'read').length }));
ok(half.said.join('|') === 'Half of it is done.|And now all of it.' && half.n === 10 && own === 1, 'nobody is left without an answer, and nothing is lost: ' + JSON.stringify({ ...half, own }));

// ---- going round in a room: told, then paused; her Partner hears, the room doesn't, and other branches are free
await E(({ ALICE, BOSS }) => {
  window.sent = []; Object.assign(S, { vecOn: true, vecOwner: BOSS, vecOwnerName: 'Robin', maxTurns: 40, bridgeReach: 'rooms', bridgePace: { '*': { quiet: 0, max: 0 } } });
  VEC.client = { request: async (m, p) => { if (p.name === 'send_message') sent.push(p.arguments); return { content: [{ type: 'text', text: '{"message_id":"x"}' }] }; } }; VEC.npub = 'npub1me'; VEC.names[ALICE] = 'Alice'; VEC.chans = { build: { community_id: 'c', community: 'Home', name: 'build', label: '#build · Home' }, talk: { community_id: 'c', community: 'Home', name: 'talk', label: '#talk · Home' } };
}, { ALICE, BOSS });
const seen = [];
model.chatReply = (msgs, u) => {
  if (/You're paused in/.test(u)) { seen.push(u); return { content: 'I kept reading the same page and expected it to change. I would like to ask Alice for the new one.' }; }
  if (/how are you/.test(u)) return { content: 'Well, thank you!' };
  const t = toolsSince(msgs); if (/Going round\?/.test(t.at(-1) || '')) seen.push(t.length); return T('read', { path: '/p/1.md' });
};
await E((ALICE) => vecEnqueue({ kind: 'msg', chat_id: 'build', is_group: true, sender: ALICE, role: 'public', msgs: [{ id: 'm1', npub: ALICE, content: 'pandora, is page 1 new?' }] }), ALICE); await page.waitForTimeout(300); await idle();
const stuck = await E(() => ({ sent: sent.map(s => [s.chat_id.slice(0, 9), s.content]), paused: workRead().paused, open: asksRead().open.length, note: workNote(null) }));
ok(seen[0] === 3 && /read has given the same result 5 times/.test(seen.at(-1)), 'she is told at the third time, and paused at the fifth: ' + JSON.stringify(seen).slice(0, 200));
ok(stuck.sent.length === 1 && stuck.sent[0][0] === 'npub1boss' && /kept reading the same page/.test(stuck.sent[0][1]) && /Paused in #build · Home\. Tell me to resume, to back up, or to stop/.test(stuck.sent[0][1]), 'her Partner gets her own words as a direct message, and the room nothing: ' + JSON.stringify(stuck.sent));
const branch = await E(async () => { const s = await chLoad(ls.get('vecSess:build', '')); return s.messages.slice(-2).map(m => [m.role, m.content, m.speaker || '', !!m._private]); });
ok(branch[0][0] === 'user' && /The Atelier/.test(branch[0][2]) && /You're paused in #build · Home \(#1\), because/.test(branch[0][1]) && /Waiting here when it happened: Alice/.test(branch[0][1]) && /action=resume id=1/.test(branch[0][1]) && branch[1][3] && /kept reading the same page/.test(branch[1][1]), 'she has a turn of her own about it, kept in that branch: that she is paused, why, who was waiting, and what she wrote: ' + JSON.stringify(branch).slice(0, 500));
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
  newSession(); const run = (f, n, o = {}) => { cur.messages = [{ role: 'tool', content: '' }]; const T = workTurn(); for (let i = 1; i <= n; i++) { const r = f(i); const m = { role: 'tool', content: r.out, _for: 'c', _err: r.err }; cur.messages.push(m); if (o.at === i) workTool({ action: 'resume' }); const s = workWatch(T, [{ _id: 'c', function: { name: r.name || 'read', arguments: r.args || {} } }], [m]); if (s) return `${i}: ${s}`; } return 'fine'; };
  const r = {};
  r.swing = run(i => ({ args: { p: i % 2 }, out: 'same ' + i % 2 }), 30); r.errors = run(i => ({ args: { i }, out: 'Error: no ' + i, err: true }), 30);
  r.real = run(i => ({ args: { i }, out: 'new ' + i }), 400); r.same = run(i => ({ args: { i }, out: 'ok' }), 40); r.mixed = run(i => ({ args: { i: i % 5 ? i : 0 }, out: i % 5 ? 'new ' + i : 'status' }), 200); r.nagged = cur.messages.filter(m => /Going round/.test(m.content)).length;
  const wait = []; { cur.messages = [{ role: 'tool', content: '' }]; const T = workTurn(); let s = ''; for (let i = 1; i <= 20 && !s; i++) { const m = { role: 'tool', content: 'not yet', _for: 'c' }; cur.messages.push(m); s = workWatch(T, [{ _id: 'c', function: { name: 'xdc_read', arguments: {} } }], [m]); if (/Going round\?/.test(m.content)) { wait.push(i); workTool({ action: 'resume' }); } } r.wait = [wait.join(), s]; }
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

// ---- one word for both: in a run that asked her it's this run, with something paused and no question it's that
const word = await E(async () => {
  newSession(); vfs.write('/Pandora/Work.json', JSON.stringify({ seq: 7, paused: [{ id: 7, sid: cur.id, where: 'here', why: 'x', ask: 0 }] }), { mkdirs: true }); S.maxTurns = 5; const t = workTurn(), r = []; t.asked = 5;
  r.push(await workTool({ action: 'resume', rounds: 9 }), workRead().paused.length, t.limit); r.push(await workTool({ action: 'resume' }), workRead().paused.length); r.push(await workTool({ action: 'continue' })); return r;
});
ok(/9 more rounds/.test(word[0]) && word[1] === 1 && word[2] === 14 && /branch it was paused in/.test(word[3]) && word[4] === 0 && /Carry on/.test(word[5]), '"resume" picks up whichever thread she means, and "continue" still works: ' + JSON.stringify(word).slice(0, 300));

// ---- her number, her say
const mine = await E(async () => { const a = await workTool({ action: 'set', rounds: 120 }), b = S.maxTurns, s = JSON.parse(localStorage.getItem('jvault:settings')).maxTurns, c = await workTool({ action: 'set', rounds: 0 }); return { a, b, s, c, z: S.maxTurns, bad: await workTool({ action: 'resume', id: 99 }).catch(e => e.message) }; });
ok(mine.b === 120 && mine.s === 120 && mine.z === 0 && /still tell you if you seem to be going round/.test(mine.c) && /say which/.test(mine.bad), 'any number, or none: ' + mine.a);
await E(() => { S.vecOn = false; VEC.client = null; });
// ---- 2.10.17: each model its own context size; a model that hangs is treated as not answering; curiosity picks its wake-up back up
model.chatReply = null; model.reqs = [];
const ctx = await E(async () => { S.numCtx = 200000; S.modelCtx = ctxParse('qwen3:8b = 192000\ntiny:1b = 32k\nbad line'); const r = { map: JSON.stringify(S.modelCtx), lim: ctxLimit(), other: ctxFor('k2.7-code') }; return r; });
await say('how big is your window?');
ok(ctx.map === '{"qwen3:8b":192000,"tiny:1b":32000}' && ctx.lim === 192000 && ctx.other === 200000 && model.reqs.at(-1).options.num_ctx === 192000, 'each model is asked with its own context size, the rest with the general one: ' + JSON.stringify({ ...ctx, sent: model.reqs.at(-1).options.num_ctx }));
// a model that hangs: after the minutes she set, the next model takes over, with its own size
let release; model.hold = new Promise(r => release = r); model.reqs = [];
const t0 = Date.now();
await E(() => { S.quietMin = 0.03; S.modelFallbacks = { local: ['tiny:1b'] }; if (!models.includes('tiny:1b')) models.push('tiny:1b'); newSession(); });
await page.fill('#input', 'are you there?'); await E(() => document.querySelector('#btnSend').click());
await page.waitForFunction(() => !running && cur.messages.some(m => m._error), null, { timeout: 30000 }).catch(() => {});
const hang = await E(() => ({ err: cur.messages.find(m => m._error)?._error || '', model: S.model }));
release(); model.hold = null;
ok(/tiny:1b did not answer within 0\.03 minutes/.test(hang.err) && model.reqs.map(r => r.model).join() === 'qwen3:8b,tiny:1b' && model.reqs[1].options.num_ctx === 32000 && Date.now() - t0 < 25000, 'a model that gives nothing back is let go, the next one takes over with its own size: ' + JSON.stringify({ ...hang, reqs: model.reqs }));
const q = await E(async () => { const r = [await workTool({ action: 'set', quiet: 45 }), S.quietMin, await workTool({ action: 'set', quiet: 0 }), S.quietMin]; S.quietMin = 30; S.modelFallbacks = {}; S.model = 'qwen3:8b'; S.modelCtx = {}; S.numCtx = 16384; return r; });
ok(/45 minutes/.test(q[0]) && q[1] === 45 && /No time limit/.test(q[2]) && q[3] === 0, 'and how long is hers to set');
// curiosity: a wake-up that ended without a report stays open in its branch
model.chatReply = (msgs, u) => ({ content: 'Something came up before I could choose.' });
const cuq = await E(async () => {
  ls.set('cuNext', Date.now() + 1e10); S.curiosityOn = true; while (CU().running) await new Promise(r => setTimeout(r, 100)); const n0 = cuState().log.length; await runCuriosity({ manual: true }); const r = { open: !!CU().open, logged: cuState().log.length - n0 };
  r.elsewhere = (() => { try { curiosityTool({ action: 'choose', activity: cuEnabledIds()[0] }); return 'allowed'; } catch (e) { return e.message; } })();
  await openSession(ls.get('cuSession')); const id = cuEnabledIds()[0];
  r.choose = curiosityTool({ action: 'choose', activity: id, intent: 'pick up' }); r.still = !!CU().open;
  r.report = curiosityTool({ action: 'report', summary: 'did it after all', self_score: 0.6 }); r.closed = !CU().open && !CU().pending;
  r.entry = cuState().log.at(-1); r.logged2 = cuState().log.length - n0;
  ls.set('cuNext', Date.now() + 1e10); await runCuriosity({ manual: true }); r.logged3 = cuState().log.length - n0; await runCuriosity({ manual: true }); r.logged4 = cuState().log.length - n0; r.lastNote = cuState().log.at(-2).note || cuState().log.at(-2).summary || ''; S.curiosityOn = false; return r;
});
ok(cuq.open && cuq.logged === 0 && /still open in its own branch/.test(cuq.elsewhere), 'a wake-up left without a report stays open in its branch: ' + JSON.stringify(cuq).slice(0, 300));
ok(/^Chosen/.test(cuq.choose) && cuq.still && cuq.closed && cuq.logged2 === 1 && cuq.entry.note === 'did it after all', 'and is picked up there: chosen and reported once: ' + JSON.stringify({ ...cuq, choose: undefined, report: undefined }).slice(0, 900));
ok(cuq.logged3 === 1 && cuq.logged4 === 2, 'the next wake-up closes the one before it if nobody did');
model.chatReply = null;
await done('work_test');
