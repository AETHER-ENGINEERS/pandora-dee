import { autoTabs } from './_tabs.mjs';
import pw from 'playwright';
import fs from 'node:fs'; import { spawn } from 'node:child_process';
const { chromium } = pw;
const URL_ = process.argv[2] || 'file://' + process.env.JV_WEB;
const css = fs.readFileSync('tw.css', 'utf8');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const HOME = process.cwd() + '/jvhome-test'; fs.rmSync(HOME, { recursive: true, force: true });
const BP = 8788, CP = 8798;
const bridge = spawn('python3', ['pandora-vector/jade_vector_bridge.py', '--agent', `python3 ${process.cwd()}/pandora-vector/test/fake_vector_agent.py`, '--port', String(BP), '--host', '127.0.0.1'], { env: { ...process.env, JADE_VECTOR_HOME: HOME, FAKE_CONTROL_PORT: String(CP) }, stdio: ['ignore', 'ignore', 'pipe'] });
let blog = ''; bridge.stderr.on('data', d => blog += d); process.on('exit', () => { try { bridge.kill(); } catch {} });
await new Promise(r => setTimeout(r, 2500));
const TOKEN = fs.readFileSync(HOME + '/token', 'utf8').trim();
const ctl = async (path, body) => (await fetch(`http://127.0.0.1:${CP}${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
await ctl('/profile', { npub: 'npub1alice000000000000000000000000000000000000000000000000000', name: 'Alice' });
const OWNER = 'npub1owner000000000000000000000000000000000000000000000000000', ALICE = 'npub1alice000000000000000000000000000000000000000000000000000', ADMIN = 'npub1admin000000000000000000000000000000000000000000000000000';
const CAT = fs.readFileSync('xdcfix/cat.png');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'America/New_York' });
await ctx.addInitScript(() => { try { if (window !== window.top) return; } catch {} if (!localStorage.getItem('jvault:settings')) localStorage.setItem('jvault:settings', JSON.stringify({ model: 'qwen3:8b', journalOn: false })); });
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
    if (/urgent\?? it's urgent|tell your boss/.test(u)) step = k === 0 ? T('notify_owner', { message: 'Alice: the shipment arrives at 5pm today.', urgent: true }) : { content: 'Done, I passed it on to him!' };
    else if (/show me his notes/.test(u)) step = k === 0 ? T('read', { path: '/Inbox.md' }) : { content: 'Sorry, I cannot share that.' };
    else if (/send the inbox note to alice/.test(u)) step = k === 0 ? T('vector', { action: 'send_file', to: ALICE, path: '/Inbox.md' }) : k === 1 ? T('vector', { action: 'react', to: 'owner', message_id: 'own1', emoji: '👍' }) : { content: 'Sent it to Alice.' };
    else if (/what is in this picture/.test(u)) step = { content: 'A small orange square.' };
    else if (/jade what time/i.test(u)) step = { content: 'It is late, go to sleep.' };
    else if (/play with me/.test(u)) step = k === 0 ? T('vector', { action: 'xdc_join', message_id: (u.match(/message (in\d+)/) || [])[1] }) : { content: 'Joined, your move!' };
    else if (/Mini App session/.test(u)) step = k === 0 ? T('vector', { action: 'xdc_send', topic: (u.match(/session (\S+)/) || [])[1], frame: '{"move":4}' }) : { content: 'NO_REPLY' };
    else if (/message alice on vector/.test(u)) step = k === 0 ? T('vector', { action: 'send', to: ALICE, text: 'Hello from Jade' }) : { content: 'Messaged Alice.' };
    else if (/send it everywhere/.test(u)) step = k === 0 ? T('vector', { action: 'send', to: OWNER, text: 'spam' }) : { content: 'tried' };
    else if (/check the weather slowly/.test(u)) { if (k === 0) await new Promise(r => setTimeout(r, 2000)); step = k === 0 ? T('notify_owner', { message: 'Alice asked about the weather.' }) : { content: 'Sunny all day.' }; }
    else if (/atelier secret plan/.test(u)) step = { content: 'ATELIER-ONLY ANSWER' };
    else if (/take down msg (\S+)/.test(u)) step = k === 0 ? T('vector', { action: 'delete', to: 'here', message_id: u.match(/take down msg (\S+)/)[1] }) : { content: 'I can only delete my own here.' };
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
await page.fill('#sVecToken', TOKEN); await page.dispatchEvent('#sVecToken', 'change');
await page.waitForFunction(() => /Online/.test(document.querySelector('#vecStatus')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});   // CI machines are slower than a fixed pause
ok(/Online/.test(await page.textContent('#vecStatus')) && /npub1jadebot/.test(await page.textContent('#vecStatus')), 'connects with the token, shows her npub: ' + (await page.textContent('#vecStatus')).slice(0, 120));
// two connects at once (the start-up connect, a token change): the first fails when the second closes it, and must
// not mark the second as not connected
ok(await page.evaluate(async () => { const [ra, rb] = await Promise.all([vecConnect(), vecConnect()]); return !ra && rb && VEC.connected && !!VEC.client; }), 'a superseded connect does not undo the newer one');
await page.waitForTimeout(300);
ok(/Online/.test(await page.textContent('#vecStatus')), 'still online after two connects at once: ' + (await page.textContent('#vecStatus')).slice(0, 80));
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
ok(c1 && JSON.stringify(c1.tools.sort()) === '["bridge_usage","notify_owner","shared_file","vector","web_fetch","web_search"]', 'stranger gets only chat tools: ' + JSON.stringify(c1?.tools));
ok(c1 && !/Vault conventions|Long-term memory/.test(c1.sys) && /not your owner|private/i.test(c1.sys), 'stranger sees a scoped prompt without vault or memory');
ok(c1 && /alongside [^,{]+, the person you work with/.test(c1.sys) && !/your owner|owned by|\{\{/.test(c1.sys), 'Vector rules: names, not ranks (the People layer): ' + (c1?.sys || '').slice(0, 200));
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
ok(/not available in this Vector chat/.test(tr), 'a stranger cannot make her read the vault: ' + tr);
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
await page.evaluate(() => { S.vecChannels = 'cmA'; saveSettings(); });
await ctl('/reset_log', {}); const before = calls.length;
await ctl('/message', { chat_id: 'chanB1', is_group: true, npub: ALICE, content: 'jade what time is it' });
await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: ALICE, content: 'nice weather today' });
await settle();
ok(calls.length === before, 'ignores non-whitelisted channels and untriggered messages');
await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: ALICE, content: 'hey Jade what time is it?' });
await settle();
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'send' && x.chat_id === 'chanA1' && /go to sleep/.test(x.content)), 'answers in a whitelisted channel when named');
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
// ---- 12. the newer Vector (0.5.2): deletes, nicknames, voice channels ----
await ctl('/community', { community_id: 'cmV', name: 'Voice Club', channels: [{ channel_id: 'chanV1', name: 'general', view: 'chat' }, { channel_id: 'chanV2', name: 'lounge', view: 'voice', present: [ALICE] }] });
const vt = (a) => page.evaluate((x) => vectorTool(x).then(String, (e) => 'ERR ' + e.message), a);
ok(/#lounge — channel chanV2 \(voice\)/.test(await vt({ action: 'communities' })), 'communities shows which channels are voice channels');
await ctl('/reset_log', {});
const other = await ctl('/message', { chat_id: 'chanV1', is_group: true, npub: ALICE, content: 'a message of Alice\'s' });
const mineR = await vt({ action: 'send', to: 'chanV1', text: 'a message of hers' });
const mineId = (mineR.match(/message id (\S+?)\)/) || [])[1];
const delMine = await vt({ action: 'delete', to: 'chanV1', message_id: mineId });
const delOther = await vt({ action: 'delete', to: 'chanV1', message_id: other.id });
L = (await ctl('/')).log;
ok(/^Deleted/.test(delMine) && L.some(x => x.op === 'delete' && x.message_id === mineId), 'her own channel message is deleted');
ok(/moderator/.test(delOther) && L.some(x => x.op === 'hide' && x.message_id === other.id && x.chat_id === 'chanV1'), "someone else's is taken down as a moderator (hide), with her person's standing: " + delOther);
const dmIn = await ctl('/message', { chat_id: ALICE, npub: ALICE, content: 'a DM she received' });
await settle();
await ctl('/reset_log', {});
ok(/^Deleted/.test(await vt({ action: 'delete', to: ALICE, message_id: dmIn.id })) && (await ctl('/')).log.some(x => x.op === 'delete' && x.chat_id === ALICE && x.message_id === dmIn.id), 'in a DM, her copy of a message she received is deleted');
await ctl('/reset_log', {});
await vt({ action: 'nickname', community_id: 'cmV', npub: 'me', nick: 'Dee' });
await vt({ action: 'nickname', community_id: 'cmV', npub: ALICE, nick: 'Al' });
const nicks = JSON.parse(await vt({ action: 'nicknames', community_id: 'cmV' }));
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'nickname' && x.npub === 'npub1jadebot0000000000000000000000000000000000000000000000000' && x.nickname === 'Dee') && nicks[ALICE] === 'Al', 'nicknames in a community: hers ("me"), a member\'s, and the list');
await ctl('/reset_log', {});
const joined = await vt({ action: 'voice_join', channel_id: 'chanV2' });
const vstate = JSON.parse(await vt({ action: 'voice_state' }));
const notVoice = await vt({ action: 'voice_join', channel_id: 'chanV1' });
await vt({ action: 'voice_leave' });
L = (await ctl('/')).log;
ok(L.some(x => x.op === 'voice_join' && x.community_id === 'cmV' && x.channel_id === 'chanV2') && vstate.channel_id === 'chanV2' && vstate.present.includes(ALICE) && !/^ERR/.test(joined), 'she joins a voice channel (its community found from the channel) and sees who is there');
ok(/not a voice channel/.test(notVoice) && L.some(x => x.op === 'voice_leave'), 'a channel that is not a voice channel is said so; and she leaves the call');
await ctl('/reset_log', {});
const made = JSON.parse(await vt({ action: 'create_channel', community_id: 'cmV', name: 'stage', kind: 'voice', topic: 'Fridays' }));
await vt({ action: 'edit_channel', channel_id: 'chanV1', topic: 'News and notes' });
L = (await ctl('/')).log;
ok(made.channel_id && L.some(x => x.op === 'create_channel_with' && x.view === 'voice' && x.topic === 'Fridays') && L.some(x => x.op === 'edit_channel' && x.community_id === 'cmV' && x.topic === 'News and notes' && x.view === undefined),
  'a voice channel made (Discord\'s word "voice"), and a channel\'s topic changed without touching its view');
// someone else, in a channel: her own messages only; taking another's down is moderation, not from that chat
await ctl('/reset_log', {});
const bobs = await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: 'npub1bob00000000000000000000000000000000000000000000000000000', content: 'something Bob said' });
await ctl('/message', { chat_id: 'chanA1', is_group: true, npub: ALICE, content: `hey Jade take down msg ${bobs.id}` });
await settle();
L = (await ctl('/')).log;
const tdl = calls.filter(c => /take down msg/.test(c.u)).at(-1);
ok(!L.some(x => x.op === 'hide') && /moderation/.test(tdl?.lastTool || ''), 'someone else cannot have her take down another\'s message: ' + (tdl?.lastTool || '').slice(0, 120));
// ---- UI ----
await page.tap('.tab[data-tab="files"]').catch(() => {});
await page.evaluate(() => openFile(VEC_INBOX, { mode: 'read' })); await page.waitForTimeout(400); await page.screenshot({ path: 'vec_inbox.png' });
await page.tap('.tab[data-tab="chat"]'); await page.fill('#input', '/inbox'); await page.evaluate(() => document.querySelector('#btnSend').click()); await page.waitForTimeout(400); ok(await page.evaluate(() => editing === VEC_INBOX), '/inbox opens the inbox');
console.log(log.join('\n')); console.log('\n' + (fail.length ? fail.join('\n') : 'ALL PASS'));
await browser.close(); bridge.kill();
