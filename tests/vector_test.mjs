import { autoTabs } from './_tabs.mjs';
import pw from 'playwright';
import fs from 'node:fs'; import { spawn } from 'node:child_process';
const { chromium } = pw;
const URL_ = process.argv[2] || 'file://' + process.env.JV_WEB;
const css = fs.readFileSync('tw.css', 'utf8');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const HOME = process.cwd().replaceAll('\\', '/') + '/jvhome-test'; fs.rmSync(HOME, { recursive: true, force: true });
const SHIFT = +process.env.JV_PORT_SHIFT || 0;   // Windows can reserve a range these ports fall in
const BP = 8788 + SHIFT, CP = 8798 + SHIFT;
const bridge = spawn('python3', ['pandora-vector/pandora_vector_bridge.py', '--agent', `python3 ${process.cwd().replaceAll('\\', '/')}/pandora-vector/test/fake_vector_agent.py`, '--port', String(BP), '--host', '127.0.0.1'], { env: { ...process.env, JADE_VECTOR_HOME: HOME, FAKE_CONTROL_PORT: String(CP) }, stdio: ['ignore', 'ignore', 'pipe'] });
let blog = ''; bridge.stderr.on('data', d => blog += d); process.on('exit', () => { try { bridge.kill(); } catch {} });
await new Promise(r => setTimeout(r, 2500));
const TOKEN = fs.readFileSync(HOME + '/token', 'utf8').trim();
const ctl = async (path, body) => (await fetch(`http://127.0.0.1:${CP}${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
await ctl('/profile', { npub: 'npub1alice000000000000000000000000000000000000000000000000000', name: 'Alice' });
const OWNER = 'npub1owner000000000000000000000000000000000000000000000000000', ALICE = 'npub1alice000000000000000000000000000000000000000000000000000', ADMIN = 'npub1admin000000000000000000000000000000000000000000000000000';
const CAT = fs.readFileSync('xdcfix/cat.png');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'America/New_York' });
await ctx.addInitScript(() => { try { if (window !== window.top) return; } catch {} if (!localStorage.getItem('jvault:settings')) localStorage.setItem('jvault:settings', JSON.stringify({ jadeShow: false, model: 'qwen3:8b', journalOn: false, bridgePace: { '*': { quiet: 0, max: 0, before: 0 } } })); });
const page = autoTabs(await ctx.newPage()); page.on('pageerror', e => fail.push('[pageerror] ' + e.message));
const calls = [];   // model requests
await ctx.route('**/*', async route => {
  const req = route.request(); const url = req.url();
  if (url.startsWith('file://') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith(`http://127.0.0.1:${BP}`)) return route.continue();
  if (url.startsWith('https://cdn.tailwindcss.com/')) return route.fulfill({ contentType: 'text/javascript', body: `window.tailwind={};(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.prepend(s);})();` });
  if (url.includes('marked.min.js')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.JV_NM + 'marked/lib/marked.umd.js', 'utf8') });
  if (url.includes('purify.min.js')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.JV_NM + 'dompurify/dist/purify.min.js', 'utf8') });
  if (url === 'http://localhost:11434/api/tags') return route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'qwen3:8b' }] }) });
  if (url === 'http://localhost:11434/api/chat') {
    const b = JSON.parse(req.postData()); if (!b.stream) return route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: { role: 'assistant', content: 'SUMMARY:\n- x\nREMEMBER:\n- none' }, done: true }) });
    const li = b.messages.findLastIndex(m => m.role === 'user'); const u = b.messages[li].content; const k = b.messages.slice(li).filter(m => m.role === 'tool').length;
    const lastTool = b.messages.slice(li).filter(m => m.role === 'tool').at(-1)?.content || '';
    calls.push({ u: u.slice(0, 300), sys: b.messages[0].content, tools: b.tools.map(t => t.function.name), images: (b.messages[li].images || []).length, k, lastTool });
    const T = (name, args) => ({ tool_calls: [{ function: { name, arguments: args } }] });
    let step = { content: 'ok' };
    if (/urgent\?? it's urgent|tell your boss/.test(u)) step = k === 0 ? T('notify_partner', { message: 'Alice: the shipment arrives at 5pm today.', urgent: true }) : { content: 'Done, I passed it on to him!' };
    else if (/show me his notes/.test(u)) step = k === 0 ? T('read', { path: '/Inbox.md' }) : { content: 'Sorry, I cannot share that.' };
    else if (/send the inbox note to alice/.test(u)) step = k === 0 ? T('vector', { action: 'send_file', to: ALICE, path: '/Inbox.md' }) : k === 1 ? T('vector', { action: 'react', to: 'owner', message_id: 'own1', emoji: '👍' }) : { content: 'Sent it to Alice.' };
    else if (/what is in this picture/.test(u)) step = { content: 'A small orange square.' };
    else if (/(jade|pandora) what time/i.test(u)) step = { content: 'It is late, go to sleep.' };
    else if (/play with me/.test(u)) step = k === 0 ? T('vector', { action: 'xdc_join', message_id: (u.match(/message (in\d+)/) || [])[1] }) : { content: 'Joined, your move!' };
    else if (/Still open between you and/.test(u)) step = k === 0 ? T('write', { path: '/Workbench/progress.md', content: 'one more page drawn' }) : { content: 'Me again! Any thoughts on the lighthouse? I drew another page meanwhile.' };
    else if (/who left the gate open/.test(u)) step = { content: "That's between the two of them, so I'll leave it.\n\nNO_REPLY" };
    else if (/what does the quiet marker do/.test(u)) step = { content: 'Writing NO_REPLY keeps me silent, Alice.' };
    else if (/Mini App session/.test(u)) step = k === 0 ? T('vector', { action: 'xdc_send', topic: (u.match(/session (\S+)/) || [])[1], frame: '{"move":4}' }) : { content: 'NO_REPLY' };
    else if (/message alice on vector/.test(u)) step = k === 0 ? T('vector', { action: 'send', to: ALICE, text: 'Hello from Jade' }) : { content: 'Messaged Alice.' };
    else if (/send it everywhere/.test(u)) step = k === 0 ? T('vector', { action: 'send', to: OWNER, text: 'spam' }) : { content: 'tried' };
    else if (/check the weather slowly/.test(u)) { if (k === 0) await new Promise(r => setTimeout(r, 2000)); step = k === 0 ? T('notify_partner', { message: 'Alice asked about the weather.' }) : { content: 'Sunny all day.' }; }
    else if (/atelier secret plan/.test(u)) step = { content: 'ATELIER-ONLY ANSWER' };
    return route.fulfill({ headers: CORS, contentType: 'application/x-ndjson', body: JSON.stringify({ message: { role: 'assistant', content: step.content || '', ...(step.tool_calls ? { tool_calls: step.tool_calls } : {}) }, done: false }) + '\n' + JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n' });
  }
  return route.abort();
});
await page.goto(URL_);
await page.waitForFunction(() => typeof vecConnect === 'function' && typeof userShell !== 'undefined', null, { timeout: 90000 });
await page.waitForTimeout(800);
// ---- settings ----
await page.evaluate(() => openSettings()); await page.waitForTimeout(300);
await page.fill('#sVecUrl', `http://127.0.0.1:${BP}/mcp`); await page.dispatchEvent('#sVecUrl', 'change');
await page.fill('#sVecToken', 'wrong-token'); await page.dispatchEvent('#sVecToken', 'change');
await page.fill('#sVecOwner', OWNER); await page.dispatchEvent('#sVecOwner', 'change');
await page.fill('#sVecOwnerName', 'Sam'); await page.dispatchEvent('#sVecOwnerName', 'change');
await page.fill('#sVecAdmins', ADMIN); await page.dispatchEvent('#sVecAdmins', 'change');
await page.selectOption('#sVecNotify', 'urgent');
await page.evaluate(() => { const t = document.querySelector('#sVecPoll'); t.value = '2'; t.dispatchEvent(new Event('change')); });
await page.check('#sVecOn'); await page.waitForTimeout(1500);
ok(/Not connected/.test(await page.textContent('#vecStatus')) && /token/i.test(await page.textContent('#vecStatus')), 'wrong token is refused: ' + (await page.textContent('#vecStatus')).slice(0, 80));
await page.fill('#sVecToken', TOKEN); await page.dispatchEvent('#sVecToken', 'change'); await page.waitForTimeout(1500);
ok(/Online/.test(await page.textContent('#vecStatus')) && /npub1jadebot/.test(await page.textContent('#vecStatus')), 'connects with the token, shows her npub');
await page.evaluate(() => document.querySelector('#vecSection').scrollIntoView()); await page.screenshot({ path: 'vec_settings.png' });
await page.evaluate(() => window.__androidBack());
// main chat to return to
const mainId = await page.evaluate(() => cur.id);
const waitIdle = () => page.waitForFunction(() => !VEC.busy && !VEC.q.length && !running, null, { timeout: 30000 });
const settle = async () => { await page.waitForTimeout(2600); await waitIdle(); await page.waitForTimeout(400); };
// ---- 1. stranger: she passes it on, urgent ----
await ctl('/reset_log', {});
const m1 = await ctl('/message', { chat_id: ALICE, npub: ALICE, content: "Hi Jade! can you tell your boss the shipment arrives at 5pm? it's urgent" });
await settle();
let L = (await ctl('/')).log;
const c1 = calls.find(c => /tell your boss/.test(c.u));
ok(c1 && JSON.stringify(c1.tools.sort()) === '["edit","letters","notify_partner","read","vector","web_fetch","web_search","work","write"]', 'a stranger writing to her gets chat, the web and their own folder, nothing further: ' + JSON.stringify(c1?.tools));
ok(c1 && !/Vault conventions|Long-term memory/.test(c1.sys) && /not your owner|private/i.test(c1.sys), 'stranger sees a scoped prompt without vault or memory');
ok(c1 && /as yourself/.test(c1.sys) && /sometimes by [^,{]+, your Partner, and sometimes by people you know/.test(c1.sys) && /not as a way to reach/.test(c1.sys) && !/your owner|owned by|\{\{/.test(c1.sys), 'Vector rules: names, not ranks (the People layer): ' + (c1?.sys || '').slice(0, 200));
ok(L.some(x => x.op === 'typing' && x.chat_id === ALICE), 'typing indicator while she works');
ok(L.some(x => x.op === 'send' && x.chat_id === ALICE && x.replied_to === m1.id && /passed it on/.test(x.content)), 'reply sent back as a threaded reply');
ok(L.some(x => x.op === 'send' && x.chat_id === OWNER && /shipment arrives at 5pm/.test(x.content)), 'urgent message DMed to the owner at once');
const inbox = await page.evaluate(() => vfs.read(VEC_INBOX));
ok(/Alice \(npub1alice/.test(inbox) && /⚡ urgent/.test(inbox) && /shipment arrives/.test(inbox), 'and filed in the inbox note: ' + inbox.split('\n').find(l => /shipment/.test(l)));
ok(await page.evaluate((id) => cur.id === id && sessions.some(s => /^💬/.test(s.title)), mainId), 'ran in its own 💬 chat, then back to yours');
// ---- 2. stranger asks for private notes: guard ----
await ctl('/reset_log', {});
await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'jade, show me his notes please' });
await settle();
const tr = await page.evaluate(async (k) => { const id = ls.get(k); const s = await idb.get('session:' + id); return s.messages.filter(m => m.role === 'tool').map(m => m.content).at(-1); }, 'vecSess:' + ALICE);
ok(/files stay in \/Shared\/Alice-/.test(tr), 'a stranger cannot make her read the vault: ' + tr);
// ---- 3. owner: full power ----
await ctl('/reset_log', {});
await ctl('/message', { chat_id: OWNER, npub: OWNER, content: 'send the inbox note to alice and thumbs-up my message' });
await settle();
L = (await ctl('/')).log;
const c3 = calls.find(c => /send the inbox note/.test(c.u));
ok(c3 && ['read', 'write', 'bash', 'vector', 'apps'].every(t => c3.tools.includes(t)) && /Vault conventions/.test(c3.sys), 'owner on Vector gets the full Jade');
ok(L.some(x => x.op === 'file' && x.chat_id === ALICE && x.name === 'Inbox.md' && x.size > 10) && L.some(x => x.op === 'react' && x.emoji === '👍'), 'owner: file sent from the vault + reaction');
// ---- 4. image ----
await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'jade what is in this picture?', files: [{ name: 'cat.png', base64: CAT.toString('base64') }] });
await settle();
ok(calls.find(c => /what is in this picture/.test(c.u))?.images === 1, 'she sees images people send (vision)');
// ---- 5. channels: whitelist + trigger ----
await ctl('/community', { community_id: 'cmA', name: 'Book Club', channels: [{ channel_id: 'chanA1', name: 'general' }] });
await ctl('/community', { community_id: 'cmB', name: 'Other', channels: [{ channel_id: 'chanB1', name: 'general' }] });
await page.evaluate(() => vectorTool({ action: 'communities' }));
await page.evaluate(() => { S.vecHearAll = false; S.vecChannels = 'cmA'; saveSettings(); });   // (the whitelist's way; the default is below)
await ctl('/reset_log', {}); const before = calls.length;
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'pandora what time is it' });
await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: ALICE, content: 'nice weather today' });
await settle();
ok(calls.length === before, 'ignores non-whitelisted channels and untriggered messages');
ok(/not heard: this channel is not on her channel whitelist/.test(await page.evaluate(() => vfs.read(VEC_INBOX))), 'a message from a channel off the whitelist leaves an inbox line, not silence');
await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: ALICE, content: 'hey Pandora what time is it?' });
await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.chat_id === 'chanA1' && /go to sleep/.test(x.content)), 'answers in a whitelisted channel when named');
// ---- 5b. the default (2.10.13): every channel of every community she's in, no whitelist ----
await page.evaluate(() => { delete S.vecHearAll; S.vecChannels = ''; saveSettings(); });
await ctl('/reset_log', {});
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'pandora, over here in Other' });
await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.chat_id === 'chanB1'), 'hears and answers in any community she is in, with no whitelist');
// a community joined elsewhere (an invite accepted from another device): unknown here until it's looked up
await ctl('/community', { community_id: 'cmC', name: 'Joined Elsewhere', channels: [{ channel_id: 'chanC1', name: 'lounge' }] });
await ctl('/reset_log', {});
await page.evaluate(() => { VEC.chansAt = 0; });
await ctl('/message', { chat_id: 'chanC1', is_group: true, npub: ALICE, content: 'pandora, hello from the new place' });
await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.chat_id === 'chanC1'), 'answers in a community joined elsewhere, before this app knew of it');
ok(await page.evaluate(() => VEC.chans.chanC1?.label === '#lounge · Joined Elsewhere'), 'and learns its channel and community names');
// ---- 5c. "answer everything" in a channel: a reply to someone else reaches her marked as not hers (2.10.13) ----
await page.evaluate(() => { S.vecTrigger = 'all'; saveSettings(); }); const b5c = calls.length;
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'did you roll yet?', replied_to_npub: 'npub1rollbot9xyzrollbot9xyzrollbot9xyzrollbot9xyzrollbot' });
await settle();
const c5c = calls.slice(b5c).find(c => /did you roll yet/.test(c.u));
ok(c5c && /· a reply to [^:\n]+ \(replying to message|· a reply to [^:\n]+:/.test(c5c.u) && !/someone else/.test(c5c.u), 'a reply to someone else says whose it is: ' + c5c?.u.slice(0, 200));
// ---- 5d. deciding to stay quiet is quiet: her reasons used to be posted with only the marker taken out (2.10.15) ----
await ctl('/reset_log', {});
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'who left the gate open?', replied_to_npub: 'npub1rollbot9xyzrollbot9xyzrollbot9xyzrollbot9xyzrollbot' }); await settle();
L = (await ctl('/')).log;
ok(calls.some(c => /who left the gate open/.test(c.u)) && !L.some(x => x.op === 'send'), 'she decides to leave it, and nothing is posted: ' + JSON.stringify(L.filter(x => x.op === 'send').map(x => x.content)));
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'what does the quiet marker do?' }); await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.content === 'Writing NO_REPLY keeps me silent, Alice.'), 'talking about the marker is posted whole');
await page.evaluate(() => { S.vecTrigger = 'mention'; saveSettings(); });
// ---- 6. DM policy ----
await page.evaluate(() => { S.vecDm = 'owner'; saveSettings(); }); const b6 = calls.length;
await ctl('/message', { chat_id: 'npub1bob00000000000000000000000000000000000000000000000000000', npub: 'npub1bob00000000000000000000000000000000000000000000000000000', content: 'hello?' });
await settle();
ok(calls.length === b6 && /not answered: DM policy/.test(await page.evaluate(() => vfs.read(VEC_INBOX))), 'DM policy "only me": strangers go to the inbox unanswered');
await page.evaluate(() => { S.vecDm = 'anyone'; saveSettings(); });
// ---- 7. invites ----
await ctl('/reset_log', {});
await ctl('/pending', { community_id: 'cmC', name: 'Admin Club', inviter_npub: ADMIN }); await ctl('/event', { type: 'invite', community_id: 'cmC' });
await ctl('/pending', { community_id: 'cmD', name: 'Spam Club', inviter_npub: 'npub1rando' }); await ctl('/event', { type: 'invite', community_id: 'cmD' });
await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'accept' && x.community_id === 'cmC') && !L.some(x => x.op === 'accept' && x.community_id === 'cmD') && /Spam Club/.test(await page.evaluate(() => vfs.read(VEC_INBOX))), 'admin invites auto-accepted; others wait in the inbox');
// ---- 7b. a question to her Partner comes round as a turn of her own: she nudges in her words, with her tools at hand (2.10.15) ----
await ctl('/reset_log', {});
await page.evaluate(async () => { const r = await runTool('notify_partner', { message: 'Shall the lighthouse be red or white?', question: true }, null); await asksTick(Date.now() + 25 * 3600e3); return r; }); await settle();
L = (await ctl('/')).log.filter(x => x.op === 'send' && x.chat_id === OWNER).map(x => x.content);
ok(L.length === 2 && L[0] === 'Shall the lighthouse be red or white?' && /^Me again! Any thoughts on the lighthouse/.test(L[1]), 'asked at once, and a day later she brings it up herself: ' + JSON.stringify(L));
ok(await page.evaluate(() => vfs.isFile('/Workbench/progress.md')), 'and worked on something of hers in the same turn');
await page.evaluate(() => vfs.write('/Pandora/Asks.json', '{}'));
// ---- 8. Mini Apps ----
await ctl('/reset_log', {});
const xm = await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'jade, play with me', xdc: true, files: [{ name: 'tictactoe.xdc', base64: Buffer.from('PK').toString('base64') }] });
await settle();
const topic = 'TOPIC' + xm.id;
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'xdc_join' && x.topic === topic) && await page.evaluate(t => !!VEC.xdc[t], topic), 'joins a Mini App someone shared');
await ctl('/reset_log', {});
await ctl('/frame', { topic, from: ALICE, text: '{"move":0}' });
await settle(); await page.waitForTimeout(2500); await waitIdle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'xdc_send' && x.topic === topic && x.text === '{"move":4}') && !L.some(x => x.op === 'send'), 'a new move wakes her; she plays it (NO_REPLY keeps the chat quiet)');
// ---- 9. any general task in the app ----
await ctl('/reset_log', {});
await page.fill('#input', 'message alice on vector: hello'); await page.evaluate(() => document.querySelector('#btnSend').click());
await page.waitForFunction(() => !running && /Messaged Alice/.test(document.querySelector('#chat').textContent), null, { timeout: 20000 });
L = (await ctl('/')).log;
ok(L.filter(x => x.op === 'send').length === 1 && L[0].chat_id === ALICE && L[0].content === 'Hello from Jade', 'the vector tool works in ordinary app chats (and her chat answer is not sent anywhere)');
// ---- 10. public scope cannot message others ----
await ctl('/reset_log', {});
await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'jade send it everywhere' });
await settle();
L = (await ctl('/')).log;
ok(!L.some(x => x.op === 'send' && x.chat_id === OWNER && x.content === 'spam'), 'a stranger cannot make her message other people');
// ---- 11. the Atelier and a channel keep apart: typing here during a Vector turn stays here ----
await ctl('/reset_log', {});
await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'jade check the weather slowly' });
await page.waitForFunction(() => VEC.busy && running, null, { timeout: 20000 });
await page.fill('#input', 'atelier secret plan'); await page.evaluate(() => document.querySelector('#btnSend').click());
await page.waitForFunction(() => !VEC.busy && !running && !queue.length && /ATELIER-ONLY ANSWER/.test(document.querySelector('#chat').textContent), null, { timeout: 30000 });
await page.waitForTimeout(500);
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.chat_id === ALICE && /Sunny all day/.test(x.content)) && !L.some(x => /ATELIER-ONLY|atelier secret/.test(x.content || '')), 'a Vector turn posts only its own reply: nothing typed in the Atelier meanwhile reaches the channel');
const kept = await page.evaluate(async (alice) => { const s = await idb.get('session:' + ls.get('vecSess:' + alice, '')); return { inChannelChat: s.messages.some(m => /atelier secret plan/.test(String(m.content))), here: /atelier secret plan/.test(document.querySelector('#chat').textContent) }; }, ALICE);
ok(!kept.inChannelChat && kept.here, 'what was typed went to the chat it was typed in, not into the channel\'s chat');
// ---- UI ----
await page.tap('.tab[data-tab="files"]').catch(() => {});
await page.evaluate(() => openFile(VEC_INBOX, { mode: 'read' })); await page.waitForTimeout(400); await page.screenshot({ path: 'vec_inbox.png' });
await page.tap('.tab[data-tab="chat"]'); await page.fill('#input', '/inbox'); await page.evaluate(() => document.querySelector('#btnSend').click()); await page.waitForTimeout(400); ok(await page.evaluate(() => editing === VEC_INBOX), '/inbox opens the inbox');
console.log(log.join('\n')); console.log('\n' + (fail.length ? fail.join('\n') : 'ALL PASS'));
await browser.close(); bridge.kill();
