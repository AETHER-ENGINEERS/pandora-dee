// Bursts, big files and who spent what, on Vector and Discord (app/bridge_guard.py): one person's messages sent close
// together come as one turn; a big shared file comes as its opening and outline, the rest kept in her vault for her
// shared_file tool; the same file again is a line, not the file; and each person's turns are counted in a ledger her
// person can read whole and anyone else only their own line of. Synthetic messages and files only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);
const ANA = 'npub1ana0000000000000000000000000000000000000000000000000000000';
const BEN = 'npub1ben0000000000000000000000000000000000000000000000000000000';

// ---- one turn per burst ----
const q = await E(({ ANA, BEN }) => {
  delete S.bridgeBurstSec;
  const Q = [];
  bgEnqueue(Q, { kind: 'msg', chat_id: 'chanA', sender: ANA, msgs: [{ id: 'p1' }] });
  bgEnqueue(Q, { kind: 'msg', chat_id: 'chanA', sender: BEN, msgs: [{ id: 'b1' }] });
  bgEnqueue(Q, { kind: 'msg', chat_id: 'chanA', sender: ANA, msgs: [{ id: 'p2' }] });   // not the last one queued: still joins Ana's
  bgEnqueue(Q, { kind: 'msg', chat_id: 'dm', sender: ANA, msgs: [{ id: 'd1' }] });
  return { n: Q.length, ana: Q[0].msgs.map((m) => m.id).join(), held: bgHold(Q[0]) > 0, pickNow: bgPick(Q), pickLater: bgPick(Q, Date.now() + 9000) };
}, { ANA, BEN });
ok(q.n === 3 && q.ana === 'p1,p2', 'parts from one person in one chat join one turn, even with someone else between: ' + JSON.stringify(q));
ok(q.held && q.pickNow === -1 && q.pickLater === 0, 'a burst waits a few seconds for its rest, then goes');
const cap = await E(() => { const it = { kind: 'msg', firstAt: Date.now() - 59000, lastAt: Date.now() }; return bgHold(it); });
ok(cap <= 1000, 'a message never waits more than a minute, however long the burst: ' + cap);
ok(await E(() => { S.bridgeBurstSec = 0; const r = bgHold({ kind: 'msg', firstAt: Date.now(), lastAt: Date.now() }) === 0; delete S.bridgeBurstSec; return r; }), 'with 0 seconds, nothing waits (as before)');
ok(await E(() => bgHold({ kind: 'xdc', frames: [] }) === 0), 'Mini App frames never wait');

// ---- big files ----
const small = await E(() => bgSharedText('note.md', 'text', new TextEncoder().encode('# Note\nshort and sweet'), { bridge: 'vector', chat: 'chanA', from: 'npub1ana' }));
ok(/--- note\.md \(text; shared file id [0-9a-f]{10}\)\n# Note\nshort and sweet\n--- end of note\.md ---/.test(small), 'a small file still comes whole: ' + small.slice(0, 80));

const bigText = ['# Foundation', 'intro '.repeat(300), '## Part 1 — Family', 'family '.repeat(800), '## Part 2 — Protocol', 'onion '.repeat(800), '## Part 3 — Relay', 'relay '.repeat(800)].join('\n');
const big = await E((t) => bgSharedText('intent.md', 'text', new TextEncoder().encode(t), { bridge: 'vector', chat: 'chanA', from: 'npub1ana' }), bigText);
ok(big.length < 4000 && /intent\.md \(text, \d+ characters: its opening and outline here; shared file id [0-9a-f]{10}\)/.test(big), 'a big file comes as a preview, a few thousand characters, not ' + bigText.length + ': ' + big.length);
ok(/Outline \(where each part starts\):\n- \[0\] # Foundation\n- \[\d+\] ## Part 1 — Family/.test(big) && /## Part 3 — Relay/.test(big), 'with an outline saying where each part starts');
ok(/more characters, kept in your vault at \/attachments\/shared\//.test(big) && /shared_file action=read id=[0-9a-f]{10} offset=2500/.test(big) && /action=grep/.test(big), 'and how to read on, or search it');
const id = big.match(/shared file id ([0-9a-f]{10})/)[1];

const again = await E((t) => bgSharedText('intent (1).md', 'text', new TextEncoder().encode(t), { bridge: 'vector', chat: 'chanA', from: 'npub1ana' }), bigText);
ok(/the same file as intent\.md, already shared here/.test(again) && /sent 2 times now/.test(again) && again.length < 400, 'the same file again, in the same chat: one line, not the file: ' + again);
const elsewhere = await E((t) => bgSharedText('intent.md', 'text', new TextEncoder().encode(t), { bridge: 'discord', chat: 'chanB', from: 'u9' }), bigText);
ok(/shared before in another chat/.test(elsewhere) && /Outline/.test(elsewhere), 'in a chat that hasn\'t seen it: the preview, saying it came before elsewhere');

// ---- her shared_file tool ----
const read = await E((id) => sharedFileTool({ action: 'read', id, offset: 2500, limit: 1000 }), id);
ok(/^intent\.md, characters 2500–3500 of \d+:/.test(read) && /more: offset=3500/.test(read), 'she reads on from where the preview stopped');
const grep = await E((id) => sharedFileTool({ action: 'grep', id, pattern: 'Part 2' }), id);
ok(/1 place in intent\.md/.test(grep) && /## Part 2 — Protocol/.test(grep), 'she finds a part by its words: ' + grep.slice(0, 80));
ok(/## Part 3 — Relay/.test(await E((id) => sharedFileTool({ action: 'outline', id }), id)), 'and sees its outline');
ok(/intent\.md/.test(await E(() => sharedFileTool({ action: 'list' }))), 'her own chats list every shared file');
const scoped = await E(({ id }) => {
  newSession(); window.cur.vec = { chat_id: 'chanC', is_group: true, sender: 'npub1zed' }; window.cur.vecScope = 'public';
  let r1, r2; try { r1 = sharedFileTool({ action: 'read', id }); } catch (e) { r1 = e.message; }
  window.cur.vec.chat_id = 'chanA'; try { r2 = sharedFileTool({ action: 'read', id, limit: 200 }); } catch (e) { r2 = e.message; }
  delete window.cur.vecScope; return { r1, r2 };
}, { id });
ok(/No file .* was shared in this chat/.test(scoped.r1) && /^intent\.md, characters 0–200/.test(scoped.r2), 'with other people, only the files shared in that chat');

// ---- who spent what ----
const led = await E(({ ANA }) => {
  newSession(); window.cur.vec = { chat_id: ANA, is_group: false, sender: ANA }; VEC.names[ANA] = 'Ana';
  bgTurnStart('vector', { sender: ANA, chat_id: ANA, msgs: [{}, {}, {}] });
  window.cur.messages.push({ role: 'user', content: 'x'.repeat(5000) });
  bgUsageNote({ prompt_eval_count: 12000, eval_count: 3000 }, 'reply', '', [], []);
  bgUsageNote({ prompt_eval_count: 13000, eval_count: 900 }, 'more', '', [], []);
  window.cur.messages.push({ role: 'assistant', content: 'y'.repeat(800) });
  bgTurnEnd();
  return bgLedger().people['vector:' + ANA];
}, { ANA });
ok(led && led.name === 'Ana' && led.turns === 1 && led.msgs === 3 && led.inTok === 25000 && led.outTok === 3900 && led.calls === 2 && led.inChars === 5000 && led.outChars === 800, 'a turn is counted for its person: tokens in and out, calls, messages: ' + JSON.stringify(led));
const est = await E(({ BEN }) => {
  newSession(); window.cur.dc = { chat_id: 'g1', is_group: true, sender: BEN };
  bgTurnStart('discord', { sender: BEN, chat_id: 'g1', msgs: [{}] });
  bgUsageNote(null, 'z'.repeat(330), '', [{ role: 'user', content: 'q'.repeat(3300) }], []);
  bgTurnEnd(); return bgLedger().people['discord:' + BEN];
}, { BEN });
ok(est && est.est === 1 && est.inTok > 900 && est.outTok === 100, 'with no counts from the provider, they are estimated (and marked so): ' + JSON.stringify({ inTok: est?.inTok, outTok: est?.outTok }));
ok(await E(() => { const r = bgTurnEnd(); return r === undefined && !BG.turn; }), 'nothing is counted outside a bridge turn');
const note = await E(() => vfs.read('/Bridges/Usage.md'));
ok(/# Who spent what, on Vector and Discord/.test(note) && /\| Ana \| vector \| 1 \| 3 \| 25k \| 3.9k \|/.test(note), 'the ledger is a note in her vault: ' + (note.split('\n').find((l) => /Ana/.test(l)) || ''));
const mine = await E(() => { newSession(); return bridgeUsageTool({}); });
ok(/Ana/.test(mine) && /All people:/.test(mine), 'her person sees everyone');
const theirs = await E(({ ANA }) => { newSession(); window.cur.vec = { chat_id: 'chanA', is_group: true, sender: ANA }; window.cur.vecScope = 'public'; const r = bridgeUsageTool({}); delete window.cur.vecScope; return r; }, { ANA });
ok(/\| Ana \|/.test(theirs) && !/All people/.test(theirs) && /Only your own line/.test(theirs), 'anyone else sees only their own line');

// ---- counted in a real turn: the hook sits in her loop, after each model call ----
const real = await E(async () => {
  newSession(); window.cur.vec = { chat_id: 'dm-real', is_group: false, sender: 'npub1real' };
  bgTurnStart('vector', { sender: 'npub1real', chat_id: 'dm-real', msgs: [{}] });
  document.querySelector('#input').value = 'hello from the bridge'; document.querySelector('#input').dispatchEvent(new Event('input'));
  document.querySelector('#btnSend').click();
  const t0 = Date.now(); while ((running || !window.cur.messages.some((m) => m.role === 'assistant')) && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
  bgTurnEnd(); return bgLedger().people['vector:npub1real'];
});
ok(real && real.calls >= 1 && real.inTok > 0 && real.outTok > 0, 'a real turn of her loop is counted: ' + JSON.stringify(real && { calls: real.calls, inTok: real.inTok, outTok: real.outTok }));

// ---- offered where it's needed, and the settings ----
const tools = await E(() => { S.vecOn = true; newSession(); window.cur.vec = { chat_id: 'chanA', is_group: true, sender: 'npub1zed' }; window.cur.vecScope = 'public'; const n = activeTools().map((t) => t.function.name); delete window.cur.vecScope; return n; });
ok(tools.includes('shared_file') && tools.includes('bridge_usage') && tools.includes('vector'), 'in the people\'s chats she has both tools: ' + tools.join(','));
await E(() => openSettings());
ok(await E(() => ['#sBgBurst', '#sBgWhole', '#sBgPreview', '#btnBgUsage'].every((s) => document.querySelector(s))), 'bursts, file sizes and the ledger are in settings');

await done();
