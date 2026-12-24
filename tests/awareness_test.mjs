// Awareness across branches (app/modules/memory.js, embed.js): the Chronicle (what the Partner said, one line per
// conversation, in every branch's prompt), the journal window shared fairly between kinds of room, recall from the
// journal by meaning before each turn, and channels journaled once they've gone quiet instead of after every turn.
import { start } from './_harness.mjs';
const { page, ok, model, read, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);

// ---- the Chronicle: the Partner's own words, as said ----
model.answer = () => 'SUMMARY:\n- We planned the week.\n\nREMEMBER:\n- none';
const ch = await E(async () => {
  S.journalOn = true; S.memoryOn = true;
  newSession(); cur.title = 'Plans'; cur._named = true;
  await send('The stream moves to Fridays from now on.\nAnd keep Sunday quiet, please.');
  await send('a scheduled check', { speaker: 'Scheduled prompt "x" (the app)' });
  await journalSession(cur, { now: true });
  return { file: vfs.isFile('/Pandora/Chronicle.md') ? vfs.read('/Pandora/Chronicle.md') : '', journal: [...vfs.nodes.keys()].filter(p => p.startsWith('/Pandora/Journal/')).map(p => vfs.read(p)).join('\n'), ctx: memoryContext() };
});
ok(/^# Chronicle/.test(ch.file) && /### .+ · in Plans \(Atelier\)\nThe stream moves to Fridays from now on\.\nAnd keep Sunday quiet, please\./.test(ch.file), 'the Chronicle keeps the Partner\'s words as they were said: ' + ch.file.slice(-200));
ok(!/a scheduled check/.test(ch.file), 'turns the app or a sister started aren\'t the Partner\'s words');
ok(!/\{\{(?:PARTNER|PERSON)_NAME\}\}/.test(ch.file), 'no unfilled names in the Chronicle');
ok(/## \d\d:\d\d · Plans · Atelier\n- We planned the week\./.test(ch.journal), 'the journal entry is tagged with its room: ' + ch.journal.slice(-120));
ok(/The Chronicle( today)?: .+'s own words from all my branches, as they were said/.test(ch.ctx) && /keep Sunday quiet/.test(ch.ctx) && /use chat_history/.test(ch.ctx), 'every branch sees the Chronicle, and how to read a whole thread');
const big = await E(() => { for (let i = 0; i < 40; i++) chronicleAdd({ id: 'z', title: 'Busy' }, `entry ${i} ` + 'words '.repeat(80)); const r = chronicleRecent(); return { len: r.length, newest: /entry 39 /.test(r), oldest: /entry 0 /.test(r), whole: r.split('\n\n').every(e => e.startsWith('### ')) }; });
ok(big.newest && !big.oldest && big.whole && big.len <= Math.max(3000, 16384 * 3.3 * 0.12) + 10, 'the prompt carries the newest whole entries that fit the window\'s share: ' + JSON.stringify(big));
ok(await E(() => { S.chronicleOn = false; const n0 = vfs.read('/Pandora/Chronicle.md').length; chronicleAdd({ id: 'x', title: 'x' }, 'should not appear'); const same = vfs.read('/Pandora/Chronicle.md').length === n0 && !/The Chronicle:/.test(memoryContext()); S.chronicleOn = true; return same; }), 'switched off: no new entries, nothing in the prompt');
// chat_history reads a whole thread from a moment on, with real names
const hist = await E(async () => { await new Promise(r => setTimeout(r, 1200)); const t = new Date(Date.now() - 200).toISOString(); cur.messages.push({ role: 'user', content: 'late news', ts: Date.now() }, { role: 'assistant', content: 'heard' }); await saveSession.flush?.(); return chatHistoryTool({ action: 'read', session: 'current', since: t }); });
ok(/"from": [1-9]/.test(hist) && /late news/.test(hist) && !/The stream moves/.test(hist) && !/"sender": "User"/.test(hist) && /"sender": "Pandora Dee \(me\)"/.test(hist), 'chat_history reads from a moment on, with names instead of "User": ' + hist.slice(0, 300));

// ---- the journal window, shared between kinds of room ----
const win = await E(() => {
  const day = new Date().toISOString().slice(0, 10), p = `/Pandora/Journal/Journal ${day}.md`;
  let t = `# Journal ${day}\n\n#journal\n`;
  t += `\n## 08:00 · Workshop · Atelier\n- We fixed the shrine together.\n`;
  t += `\n## 08:30 · 💬 Robin · Vector DM\n- Robin asked about the bridge.\n`;
  for (let i = 0; i < 20; i++) t += `\n## 09:${String(i).padStart(2, '0')} · 💬 general · Vector channel\n- ${'busy channel talk '.repeat(12)}${i}\n`;
  vfs.write(p, t, { mkdirs: true });
  return journalWindow(1400);
});
ok(/fixed the shrine/.test(win) && /Robin asked about the bridge/.test(win), 'a busy channel can\'t push the Atelier and DM entries out of the window');
ok(/busy channel talk .*19/.test(win) && !/busy channel talk .* 0\n/.test(win), 'the channel keeps its newest entries');
ok(win.length <= 1500, 'the window stays in its budget: ' + win.length);
ok(await E(() => { const t = journalWindow(4000); return t.indexOf('08:00 · Workshop') < t.indexOf('08:30 · 💬 Robin') && t.indexOf('08:30') < t.indexOf('09:19'); }), 'entries keep their order in time');

// ---- recall from the journal (here by keywords: no embedding model in the test) ----
const rec = await E(async () => {
  S.embedOn = true; S.journalRecall = true;
  vfs.write('/Pandora/Journal/Journal 2026-01-02.md', '# Journal 2026-01-02\n\n#journal\n\n## 10:00 · Ferry · Atelier\n- We worked out the ferry schedule for the island trip.\n', { mkdirs: true });
  vfs.write('/Pandora/Journal/Journal 2026-01-03.md', '# Journal 2026-01-03\n\n#journal\n\n## 11:00 · Garden · Atelier\n- We planted tomatoes.\n', { mkdirs: true });
  try { await __vmem.sync(); } catch {}
  newSession(); cur.messages.push({ role: 'user', content: 'when does the ferry leave again?' });
  await __vmem.prefetch();
  const c = memoryContext();
  S.journalRecall = false; cur.messages.push({ role: 'user', content: 'and the ferry back?' }); await __vmem.prefetch();
  const off = memoryContext();
  return { c, off };
});
ok(/From my journal, what this brings back/.test(rec.c) && /ferry schedule for the island trip/.test(rec.c), 'a journal entry from an earlier day comes back when it matches: ' + (rec.c.match(/From my journal[\s\S]{0,200}/) || [''])[0]);
ok(!/planted tomatoes/.test((rec.c.split('From my journal, what this brings back')[1] || '').split('\n\n')[0]), 'an unrelated entry isn\'t recalled');
ok(!/what this brings back/.test(rec.off), 'switched off: no recall');

// ---- a channel is journaled once it goes quiet ----
const quiet = await E(async () => {
  S.journalQuietMin = 20; const n0 = window.__oneShots ?? 0;
  const sess = { id: 'aw3', title: '💬 general', vec: { chat_id: 'c1', is_group: true }, messages: [{ role: 'user', content: 'hello channel' }, { role: 'assistant', content: 'hi all' }] };
  const before = [...vfs.nodes.keys()].filter(p => p.startsWith('/Pandora/Journal/')).sort().map(p => vfs.read(p)).join('\n');
  await journalSession(sess);
  const after = [...vfs.nodes.keys()].filter(p => p.startsWith('/Pandora/Journal/')).sort().map(p => vfs.read(p)).join('\n');
  S.journalQuietMin = 0; await journalSession(sess);
  const now = [...vfs.nodes.keys()].filter(p => p.startsWith('/Pandora/Journal/')).sort().map(p => vfs.read(p)).join('\n');
  return { deferred: before === after, then: now.length > after.length };
});
ok(quiet.deferred, 'a channel\'s turn isn\'t journaled right away: it waits for the channel to go quiet');
ok(quiet.then, 'with the quiet time set to 0, it journals after every turn as before');
// ---- a long branch is drawn from its latest part, so opening it (and every wake) stays quick ----
const win2 = await E(async () => {
  newSession(); cur.title = '💬 long'; cur._named = true;
  for (let i = 0; i < 600; i++) cur.messages.push({ role: 'user', content: 'msg ' + i, ts: Date.now() }, { role: 'assistant', content: 'reply ' + i });
  await saveSession.flush?.(); await new Promise(r => setTimeout(r, 400));
  const id = cur.id; newSession(); const t = performance.now(); await openSession(id); const ms = performance.now() - t;
  const first = document.querySelectorAll('#chat .msg-user').length, btn = document.querySelector('#chat .chat-earlier');
  const lastIdx = +[...document.querySelectorAll('#chat .msg-user')].at(-1).dataset.i;
  btn.click(); const more = document.querySelectorAll('#chat .msg-user').length;
  return { ms, first, label: btn?.textContent, more, lastIdx, firstIsTurn: /^msg /.test(document.querySelector('#chat .msg-user')?.textContent || '') };
});
ok(win2.first <= 31 && win2.first >= 25 && /Show earlier messages \(\d+ more\)/.test(win2.label || ''), 'a 1,200-message branch opens showing its latest part: ' + JSON.stringify(win2));
ok(win2.lastIdx === 1198, 'the newest messages are the ones shown, with their real places in the branch');
ok(win2.more > win2.first + 90, '"Show earlier messages" brings in more');
await done();
