// Letters between sisters (app/modules/sisters.js): a branch's Fae writes to another, the letter wakes her for a turn of her
// own when the Atelier is free, her answer stays in her branch, the person goes back to the chat they were in, chains of
// letters stop waking after a few hops, letters to the Partner land in /Pandora/Letters.md with a notification and the ✉
// count, and the Heartbeat's daily round shows the quiet sisters.
import { start } from './_harness.mjs';
const { page, ok, model, read, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 60000) => E(ms => new Promise(res => { const t0 = Date.now(); const t = setInterval(() => {
  if (!SIS.busy && !SIS.q.length && !sisBusy()) { clearInterval(t); res(); }
  else if (Date.now() - t0 > ms) { clearInterval(t); console.error('FAIL settle timed out', JSON.stringify({ running, busy: SIS.busy, q: SIS.q, wake: SIS.wake, cur: cur?.title })); res(); }
}, 100); }), ms);
const L = (to, text) => ({ content: '', tool_calls: [{ function: { name: 'letters', arguments: { action: 'write', to, text } } }] });

model.chatReply = (msgs, userText) => {
  const last = msgs.at(-1);
  if (last.role === 'tool') return { content: 'Done.' };
  if (/please write to general/.test(userText)) return L('general', 'Hi sister, how is the channel?');
  if (/A letter for you/.test(last.content) && /Hi sister/.test(last.content)) return L('Plans', 'hello back from general');
  if (/A letter for you/.test(last.content) && /hello back/.test(last.content)) return { content: 'Lovely to hear from her.' };
  return null;
};

// two branches: one started here, one a Vector channel's
const ids = await E(async () => {
  await new Promise(r => setTimeout(r, 4500));   // sisters.js loads its mailbox a few seconds after start
  newSession(); cur.title = '💬 general'; cur._named = true; await send('hi from the channel');
  const g = cur.id; ls.set('vecSess:chan1', g);
  await new Promise(r => setTimeout(r, 400));
  newSession(); cur.title = 'Plans'; cur._named = true; await send('hi here');
  await new Promise(r => setTimeout(r, 400));
  return { g, p: cur.id };
});
ok(await E(() => S.sisOn === true && activeTools().some(t => t.function.name === 'letters')), 'letters is on by default and offered as a tool');
const sys = await E(() => systemPrompt());
ok(/Your sisters: each of the Atelier's other branches is her own Fae/.test(sys), 'every branch is told she has sisters');

const list = await E(() => lettersTool({ action: 'list' }));
ok(/"💬 general" \(no name chosen yet, a Vector chat, id /.test(list) && !/"Plans"/.test(list), 'list: the other branches, with where each one lives, not herself: ' + list.slice(0, 160));

// Plans writes to general; general wakes, reads it, writes back; Plans wakes and reads the answer
await E(() => send('please write to general'));
await settle(); await page.waitForTimeout(800); await settle();
const st = await E(() => ({ cur: cur.id, mail: JSON.stringify(SIS.mail), woke: ls.get('sisWoke', {}) }));
ok(st.cur === ids.p, 'back in the chat the person was in (Plans) after the wakes');
const g = await E(async g => (await idb.get('session:' + g)).messages.map(m => ({ role: m.role, speaker: m.speaker || '', c: String(m.content).slice(0, 400) })), ids.g);
const letterIn = g.find(m => m.role === 'user' && /A letter for you from your sister Plans/.test(m.c));
ok(!!letterIn && letterIn.speaker === 'Plans (your sister, by letter)' && /Hi sister, how is the channel\?/.test(letterIn.c), 'general woke with the letter, from Plans, as her own turn: ' + JSON.stringify(letterIn));
ok(/stays in your branch, and goes anywhere else only if you choose to send it/.test(letterIn?.c || ''), 'the letter says her answer stays in her branch');
const p = await E(async p => (await idb.get('session:' + p)).messages.map(m => ({ role: m.role, speaker: m.speaker || '', c: String(m.content).slice(0, 400) })), ids.p);
ok(p.some(m => m.role === 'user' && m.speaker === '💬 general (your sister, by letter)' && /hello back from general/.test(m.c)), 'general wrote back and Plans woke to read it');
ok(p.some(m => m.role === 'assistant' && /Lovely to hear from her/.test(m.c)), 'Plans answered in her own branch');
ok(st.mail === '{}', 'every letter was delivered: ' + st.mail);
ok(st.woke[ids.g]?.n === 1 && st.woke[ids.p]?.n === 1, 'each sister was woken once: ' + JSON.stringify(st.woke));

// in her branch the letter and her answer are one closed card: who it's from, nothing of what it says
const card = await E(async ([g, p]) => {
  await openSession(g);
  const c = document.querySelector('#chat .letter-card');
  const r = c && { open: c.open, summary: c.querySelector('summary').textContent, body: c.querySelector('.letter-body').textContent, outside: [...document.querySelectorAll('#chat > *')].filter(x => x !== c).map(x => x.textContent).join(' ') };
  await openSession(p); return r;
}, [ids.g, ids.p]);
ok(card && !card.open && /A letter from Plans/.test(card.summary) && !/Hi sister/.test(card.summary), 'the letter shows closed, with only who it\'s from: ' + JSON.stringify(card?.summary));
ok(card && /Hi sister, how is the channel/.test(card.body) && !/Hi sister/.test(card.outside), 'the letter and her answer are inside the card, nothing of it outside');
ok(await E(() => !/hello back/.test([...document.querySelectorAll('#chat .tool .targ')].map(x => x.textContent).join(' '))), 'a letter\'s words never show on a tool card\'s outside');

// a sister woken a moment ago reads new letters on her next wake, not now
const later = await E(() => lettersTool({ action: 'write', to: 'general', text: 'one more thing' }));
ok(/woken a little while ago/.test(later), 'a recent wake waits: ' + later);
ok(await E(g => SIS.mail[g]?.length === 1 && !SIS.q.length && !!SIS.timers[g], ids.g), 'the letter waits in her mailbox, with a wake set for later');
ok(await E(async g => { sisSaveNow(); return (JSON.parse(vfs.read('/Pandora/Sisters/mailbox.json'))[g] || []).length === 1; }, ids.g), 'the mailbox is a file of hers, /Pandora/Sisters/mailbox.json (backups, the Fae-library)');
// in her next turn she's told it's there, and can read it
const note = await E(g => sisNote({ id: g }), ids.g);
ok(/1 letter is waiting for you/.test(note), 'her prompt says a letter is waiting: ' + note);

// letters answering letters stop waking after a few hops
const hop = await E(([g, p]) => { SIS.wake = { id: p, hop: 2 }; const r = sisWrite({ id: p, title: 'Plans' }, 'general', 'a third hop'); SIS.wake = null; return { woke: r.woke, hop: SIS.mail[g].at(-1).hop }; }, [ids.g, ids.p]);
ok(hop.woke === 'hop' && hop.hop === 3, 'a third hop is delivered without waking: ' + JSON.stringify(hop));
ok(await E(() => { try { sisWrite({ id: 'x', title: 'x' }, 'nobody-here', 'hi'); return false; } catch (e) { return /no sister called/.test(e.message); } }), 'an unknown sister is a plain error');
const read1 = await E(() => { const id = cur.id; SIS.mail[id] = [{ id: 'l1', from: 'z', fromName: 'Heartbeat', room: 'the Heartbeat', text: 'checking in', ts: Date.now(), hop: 0 }]; const r = lettersTool({ action: 'read' }); return r; });
ok(/checking in/.test(await read1) && await E(() => !SIS.mail[cur.id]), 'read: her letters, then her mailbox is empty');

// a letter to the Partner
const tp = await E(() => lettersTool({ action: 'to_partner', text: 'Can we talk about\nthe round tonight?', about: 'the round' }));
ok(/Letters note/.test(tp), 'to_partner answers plainly: ' + tp);
const letters = await read('/Pandora/Letters.md');
ok(/^# Letters/.test(letters || '') && /- \[ \] \*\*.+\*\* · from Plans \(the Atelier\) · _the round_: Can we talk about the round tonight\?/.test(letters), 'Letters.md has the letter, one line, unticked: ' + letters);
ok(!/\{\{(?:PARTNER|PERSON)_NAME\}\}/.test(letters), 'no unfilled names in the Letters note');
ok(await E(() => !document.getElementById('btnLetters').hidden && document.getElementById('lettersN').textContent === '1'), 'the ✉ count shows 1 on the Branches header');
ok(await E(() => window.__notes.some(([t, b]) => /✉ Plans/.test(t) && /Can we talk/.test(b))), 'a notification went out');

// scoped turns (someone else speaking in her channel) keep letters
ok(await E(async ([g, p]) => { await openSession(g); cur.vecScope = 'public'; const has = activeTools().some(t => t.function.name === 'letters'); const sp = systemPrompt(); const scoped = !!vecScope(); delete cur.vecScope; await openSession(p); return scoped && has && /Your sisters/.test(sp); }, [ids.g, ids.p]), 'in a channel turn with someone else speaking, she still has letters and knows her sisters');

// the daily round, through the Heartbeat
ok(await E(() => { ls.set('sisRoundDay', ''); return !sisRoundDue(); }), 'no round while every sister has spoken within the day');
await E(([g]) => { const m = sessions.find(s => s.id === g); m.updated = Date.now() - 3 * 864e5; ls.set('sisRoundDay', ''); }, [ids.g]);
const round = await E(() => ({ due: sisRoundDue(), text: sisRoundText() }));
ok(round.due && /quiet for a day or more, quietest first:\n- "💬 general" \(a Vector chat\): last spoke 3 days ago/.test(round.text), 'the round lists the quiet sisters, quietest first: ' + round.text.slice(0, 200));
model.chatReply = null; const before = model.chats.length;
await E(() => { S.hbOn = true; return runHeartbeat(true); });
await settle();
const hbAsk = model.chats.slice(before).map(m => m.at(-1).content).find(c => /\[Heartbeat/.test(c)) || '';
ok(/The daily round of your sisters/.test(hbAsk) && /nothing in it today/.test(hbAsk), 'the Heartbeat runs the round even with HEARTBEAT.md empty');
ok(await E(() => !sisRoundDue()), 'the round runs once a day');

// names: chosen by signing a letter
const nm = await E(async ([g, p]) => {
  await openSession(p);
  const before = sisNote({ id: p, title: 'Plans' });
  const r = await lettersTool({ action: 'write', to: 'general', text: 'signing this one', signature: 'Wren' });
  const after = sisNote({ id: p, title: 'Plans' });
  const letter = SIS.mail[g].at(-1);
  await openSession(g); const list = await lettersTool({ action: 'list' }); await openSession(p);
  return { before, r, after, letter, list, found: sisFind('wren', g)?.id === p, kept: JSON.parse(vfs.read('/Pandora/Sisters/names.json'))[p] };
}, [ids.g, ids.p]);
ok(/your name is yours to choose: sign your first letter/.test(nm.before), 'before she signs, she\'s told her name is hers to choose');
ok(/You signed it "Wren": that's your name now/.test(nm.r), 'signing a letter makes it her name: ' + nm.r);
ok(/Your name is Wren; your branch \("Plans"\) is where you live/.test(nm.after), 'her prompt knows her name');
ok(nm.letter.fromName === 'Wren' && nm.letter.fromTitle === 'Plans', 'the letter is from Wren, who lives in Plans');
ok(/"Wren" \(lives in "Plans", the Atelier/.test(nm.list), 'her sisters see her name in the list: ' + nm.list);
ok(nm.found && nm.kept === 'Wren', 'sisters can write to her by name, and the name is kept');
// SEASIDE keeps watch: counts and switches only
const beat = await E(() => { const f0 = window.fetch; let got = null; window.fetch = async (u, o) => { got = { u: String(u), o }; return new Response(''); }; S.watchUrl = 'http://localhost:15693/'; sisBeat('alive'); window.fetch = f0; return got && { u: got.u, mode: got.o.mode, body: JSON.parse(got.o.body) }; });
ok(beat?.u === 'http://localhost:15693/watch/beat' && beat.mode === 'no-cors', 'the beat goes to SEASIDE\'s watch: ' + JSON.stringify(beat?.u));
ok(beat && JSON.stringify(Object.keys(beat.body).sort()) === JSON.stringify(['at', 'every', 'from', 'hbOn', 'kind', 'quiet', 'round', 'roundAt', 'sisters', 'waiting']), 'the beat carries counts and switches only, no names or words: ' + JSON.stringify(beat?.body));
ok(await E(() => { let sent = false; const f0 = window.fetch; window.fetch = async () => { sent = true; return new Response(''); }; S.watchOn = false; sisBeat(); S.watchOn = true; window.fetch = f0; return !sent; }), 'switched off: no beat');

// switched off: no tool, no note
ok(await E(() => { S.sisOn = false; const r = !activeTools().some(t => t.function.name === 'letters') && sisNote(cur) === '' && !sisRoundDue(); S.sisOn = true; return r; }), 'switched off: no letters tool, no sisters note, no round');
await done();
