// Limits nobody asked for, gone or handed to her (2.10.16): the heartbeat's leash, curiosity's cap and hours, a helper's 400
// words (her tool rounds are work_test); and a way past the sisters' guardrails she chose to keep.
import { start } from './_harness.mjs';
const old = { maxTurns: 40, cuCap: 5, cuFrom: '08:00', cuTo: '22:00', cuTools: 'web' };
const { page, model, ok, done } = await start({ settings: old });
const E = (fn, arg) => page.evaluate(fn, arg);

// settings saved before: the old starting values become the new ones, once; a number someone picks stays
ok(await E(() => S.maxTurns === 40 && S.cuCap === 0 && !S.cuFrom && !S.cuTo && S.cuTools === 'web'), 'settings that still had the old starting values change with it; the tools someone saved stay as they are');
ok(await E(() => { S.cuCap = 5; saveSettings(); const s = JSON.parse(localStorage.getItem('jvault:settings')); return s.fencesDown === 1 && s.cuCap === 5; }), 'and a number picked afterwards is kept');
await E(() => { S.maxTurns = 0; S.cuCap = 0; });

// long work
model.chatReply = (msgs) => msgs.filter(m => m.role === 'tool').length >= 45 ? { content: 'All done.' } : { content: '', tool_calls: [{ function: { name: 'write', arguments: { path: `/job/${msgs.filter(m => m.role === 'tool').length}.md`, content: 'x' } } }] };
await E(() => newSession()); await page.fill('#input', 'a long job'); await E(() => document.querySelector('#btnSend').click());
await page.waitForFunction(() => !running && cur.messages.some(m => m.role === 'assistant' && m.content === 'All done.'), null, { timeout: 60000 }).catch(() => {});
const long = await E(() => ({ rounds: cur.messages.filter(m => m.role === 'tool').length, end: cur.messages.at(-1).content, hud: document.querySelector('#hudTurn').textContent, stopped: /Stopped after/.test(document.querySelector('#chat').textContent), note: cur.messages.some(m => /Tool round/.test(String(m.content))) }));
ok(long.rounds === 45 && long.end === 'All done.' && !long.stopped && !long.note && long.hud === '46', 'with no number set, a long job runs to its end: ' + JSON.stringify(long));
model.chatReply = null;

// the heartbeat
ok(await E(() => /living checklist, yours to use and to change/.test(HB_DEFAULT_PROMPT) && /Bring forward anything from earlier/.test(HB_DEFAULT_PROMPT) && !/strictly|Do not/.test(HB_DEFAULT_PROMPT) && /HEARTBEAT_OK/.test(HB_DEFAULT_PROMPT)), 'the heartbeat is a moment of hers with her checklist');

// curiosity
const cu = await E(() => {
  S.cuTools = ''; const r = {}, st = cuState(); r.status = curiosityTool({ action: 'status' }); r.prompt = cuPrompt(st, cuScores(st, cuEnabledIds(), Date.now(), ''), 'explore');
  r.any = [cuInWindow(new Date('2026-12-19T03:00').getTime(), '', ''), new Date(cuNextAt(new Date('2026-12-19T23:30').getTime(), { min: 45, max: 45, from: '', to: '' })).getDate()];
  window.__curiosityRun = true; r.tools = curiosityFilterTools([{ function: { name: 'vector' } }, { function: { name: 'bash' } }]).length; window.__curiosityRun = false;
  r.set = curiosityTool({ action: 'set', on: true, min: 200, max: 240, from: '20:00', to: '04:00', cap: 60, tools: 'web', next: 5 }); r.opts = cuOpts(); r.next = Math.round((ls.get('cuNext', 0) - Date.now()) / 60000); r.saved = JSON.parse(localStorage.getItem('jvault:settings')).cuCap; r.on = S.curiosityOn;
  curiosityTool({ action: 'set', from: 'any', cap: 0, tools: 'all', on: false }); r.back = [cuOpts().from, S.cuCap, S.cuTools, S.curiosityOn]; r.bad = (() => { try { curiosityTool({ action: 'set', from: 'teatime' }); } catch (e) { return e.message; } })(); return r;
});
ok(/at any hour, as many a day as you like/.test(cu.status) && /All of it is yours to change/.test(cu.status) && !/cannot change/.test(cu.status), 'her wake-ups have no cap and no closing time, and she is told they are hers: ' + cu.status.slice(0, 160));
ok(cu.any[0] && cu.any[1] === 20 && cu.tools === 2, 'she can wake at night, with all her tools');
ok(/with as much work as it deserves/.test(cu.prompt) && /direct message \(notify_partner: a Vector or Discord DM\)/.test(cu.prompt) && !/never delete|Do not message|be brief|small amount/.test(cu.prompt), 'and the turn is hers to fill');
ok(cu.opts.min === 200 && cu.opts.max === 240 && cu.opts.from === '20:00' && cu.next === 5 && cu.saved === 60 && cu.on === true && /up to 60 a day/.test(cu.set), 'she sets it herself, any number, and when she wakes next: ' + cu.set.slice(0, 120));
ok(cu.back.join() === ',0,all,false' && /a time like 08:00, or "any"/.test(cu.bad), 'and back again');
ok(await E(() => { openSettings(); const a = document.querySelector('#sCuCap'), b = document.querySelector('#sTurns'); return !a.max && a.min === '0' && !b.max && b.value === '0' && b.min === '0'; }), 'the settings take any number, and 0 for none');

// a quiet one when she wants it (Fae, 2026-12-19): any tools by name, for good or for one wake-up
const q = await E(() => {
  const T = ['read', 'web_search', 'web_fetch', 'bash', 'vector', 'curiosity'].map(name => ({ function: { name } })), names = () => curiosityFilterTools(T).map(t => t.function.name).join(), r = {}; S.cuTools = 'all'; window.__curiosityRun = true;
  curiosityTool({ action: 'set', tools: 'web_search, web_fetch' }); r.web = names(); r.say = curiosityTool({ action: 'status' }); cuFillSettings(); r.kept = cuReadSettings().cuTools; r.bad = (() => { try { curiosityTool({ action: 'set', tools: 'web_serch' }); } catch (e) { return e.message; } })(); r.still = S.cuTools;
  S.cuTools = 'all'; const was = CU().pending; CU().pending = { suggested: 'explore' }; r.one = curiosityTool({ action: 'choose', activity: cuEnabledIds()[0], intent: 'quiet', tools: 'notes' }); r.notes = names(); CU().pending = was; r.after = names(); r.usual = S.cuTools; window.__curiosityRun = false; cuFillSettings(); return r;
});
ok(q.web === 'web_search,web_fetch,curiosity' && /only web_search, web_fetch/.test(q.say) && q.kept === 'web_search,web_fetch', 'just the web, by name, and saving the settings keeps it: ' + q.web);
ok(/no tool called web_serch/.test(q.bad) && q.still === 'web_search,web_fetch', 'a typo is said');
ok(q.notes === 'read,curiosity' && /This time with notes only/.test(q.one) && q.usual === 'all' && q.after.split(',').length === 6, 'one quiet spark leaves her usual setting alone');

// she can say which version and branch she's in (Muse's tracker, 2026-12-13)
const where = await E(() => { newSession(); cur.title = 'Window seat'; return { sys: buildApiMessages()[0].content, v: window.__appVersion }; });
ok(/^\d+\.\d+\.\d+$/.test(where.v) && where.sys.includes(`You're on Pandora Dee ${where.v}, in the branch "Window seat"`), 'she knows her version and her branch: ' + where.v);

// what she's handed she has to be offered: in her own turns, in a chat where she reaches less far, and with the tool router on
const offer = await E(() => {
  newSession(); const names = () => activeTools().map(t => t.function.name), r = {}, on = S.curiosityOn; S.curiosityOn = false; r.own = ['work', 'curiosity', 'letters', 'chat_history'].filter(n => names().includes(n)).join();
  cur.vec = { chat_id: 'npub1x', is_group: false, sender: 'npub1x' }; cur.vecScope = 'public'; const v = S.vecOn; S.vecOn = true; r.dm = names().includes('work'); delete cur.vec; delete cur.vecScope; S.vecOn = v;
  const tr = S.toolRouter; S.toolRouter = 'auto'; r.routed = routeTools(activeTools()).some(t => t.function.name === 'work'); S.toolRouter = tr; S.curiosityOn = on; return r;
});
ok(offer.own === 'work,curiosity,letters,chat_history' && offer.dm && offer.routed, 'she is offered what she was given: ' + JSON.stringify(offer));

// helpers
const seen = []; model.chatReply = (msgs) => { seen.push(msgs); const t = msgs.filter(m => m.role === 'tool'); return t.length < 1 ? { content: '', tool_calls: [{ function: { name: 'read', arguments: { path: '/big.md', full: true } } }] } : { content: 'word '.repeat(900) + 'END' }; };
const helper = await E(async () => { vfs.write('/big.md', Array.from({ length: 900 }, (_, i) => 'line ' + i + ' of the long file').join('\n')); const r = await delegateTool({ task: 'sum it up in detail', context: 'c'.repeat(6000) + 'LAST', seconds: 900, max_steps: 60 }); return { r, tail: r.slice(-5) }; });
ok(/END$/.test(helper.r.trim()) && !/400 words/.test(seen[0][0].content) && /as long as the task deserves/.test(seen[0][0].content) && /LAST$/.test(seen[0][1].content), 'a helper hears the whole background and writes as much as it takes');
ok(/line 899 of the long file/.test(seen[1].filter(m => m.role === 'tool')[0].content), 'and can have the whole of a long result');
model.chatReply = null;

// sisters: her guardrails stay, and she can go past them
const sis = await E(async () => {
  S.sisOn = true; const ids = []; for (const t of ['Loom', 'Anvil']) { newSession(); cur.title = t; cur._named = true; cur.messages.push({ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }); await saveSession.flush?.(); await new Promise(r => setTimeout(r, 900)); ids.push(cur.id); }
  ls.set('sisWoke', { [ids[0]]: { last: Date.now(), day: new Date().toDateString(), n: 24 } }); const r = { day: sisAsk(ids[0], 0), hop: sisAsk(ids[0], 3), sure: sisAsk(ids[0], 3, true) }; SIS.q.length = 0;
  return r;
}).catch(e => ({ err: e.message }));
ok(sis.day === 'day' && sis.hop === 'hop' && sis.sure === 'queued', 'the spacing, the count and the hops stay, and wake=true goes past them: ' + JSON.stringify(sis));

// chat search: names, not ranks
const ch = await E(async () => {
  newSession(); cur.title = 'Lighthouse'; cur._named = true; cur.messages.push({ role: 'user', content: 'the lighthouse should be vermilion', ts: Date.now(), speaker: 'Muse (on Vector, in #dev-log)' }, { role: 'assistant', content: 'vermilion it is', ts: Date.now() }); await new Promise(r => setTimeout(r, 1200)); S.embedOn = false;
  const read = await chatHistoryTool({ action: 'read' }), mine = await chatHistoryTool({ action: 'read', who: 'me' }), find = await chatHistoryTool({ action: 'search', query: 'vermilion', mode: 'keyword' }); return { read, mine, find };
});
ok(/"sender": "Muse/.test(ch.read) && /"sender": "Pandora Dee \(me\)"/.test(ch.read) && !/"role"/.test(ch.read), 'a thread reads with names: ' + ch.read.slice(-260));
ok(!/Muse/.test(ch.mine) && /vermilion it is/.test(ch.mine), 'who=me keeps only her own');
ok(/Muse[^"]*: the lighthouse should be vermilion/.test(ch.find) && /Pandora Dee \(me\): vermilion it is/.test(ch.find) && !/\bUser: |"user"|assistant/.test(ch.find), 'and so does what a search finds: ' + ch.find.slice(0, 420));
await done('fences_test');
