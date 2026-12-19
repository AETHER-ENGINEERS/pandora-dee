// Discord bridge (real discord.py) running at the same time as the Vector bridge: a fake Discord server (REST + Gateway),
// the real Jade Discord bridge, the fake Vector agent behind the real Vector bridge, and a scripted model.
// Roles, scopes, trigger rules, chunking, resume, intent fallback, one shared queue.
import { autoTabs } from './_tabs.mjs';
import pw from 'playwright';
import fs from 'node:fs'; import { spawn } from 'node:child_process';
const { chromium } = pw;
const URL_ = process.argv[2] || 'file://' + process.env.JV_WEB;
const css = fs.readFileSync('tw.css', 'utf8');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const cwd = process.cwd().replaceAll('\\', '/');
const VHOME = cwd + '/jvhome-dc', DHOME = cwd + '/jdhome-dc'; for (const h of [VHOME, DHOME]) fs.rmSync(h, { recursive: true, force: true });
const SHIFT = +process.env.JV_PORT_SHIFT || 0;   // Windows can reserve a range these ports fall in
const VBP = 8789 + SHIFT, VCP = 8799 + SHIFT, DBP = 8794 + SHIFT, FDP = 8793 + SHIFT;
const PYENV = fs.existsSync('/home/claude/pyenv.sh') ? '. /home/claude/pyenv.sh; ' : '';   // sandbox without pip: discord.py from a clone
const py = (args, env) => spawn('bash', ['-c', `${PYENV}exec python3 ${args}`], { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
const procs = [];
const spawnPy = (args, env) => { const p = py(args, env); p.err = ''; p.stderr.on('data', d => p.err += d); procs.push(p); return p; };
process.on('exit', () => { for (const p of procs) try { p.kill(); } catch {} });
const vbridge = spawnPy(`pandora-vector/pandora_vector_bridge.py --agent "python3 ${cwd}/pandora-vector/test/fake_vector_agent.py" --port ${VBP} --host 127.0.0.1`, { JADE_VECTOR_HOME: VHOME, FAKE_CONTROL_PORT: String(VCP) });
// the archive remembers a character from before this start (and one whose name is no role here)
fs.mkdirSync(`${DHOME}/archive/70000000000000700`, { recursive: true });
fs.writeFileSync(`${DHOME}/archive/70000000000000700/80000000000000801.jsonl`, ['Babalon', 'Nobody Special'].map((n, i) => JSON.stringify({ ev: 'create', src: 'live', seen: 1, id: String(1400000000000000000n + BigInt(i)), channel_id: '80000000000000801', guild_id: '70000000000000700', author: { id: '10000000000000888', name: n, username: n, bot: true }, created: '2026-01-01T00:00:00+00:00', edited: null, type: 'default', content: 'before', text: 'before', reply_to: null, pinned: false, attachments: [], embeds: [], stickers: [], reactions: [], mentions: [], webhook_id: '10000000000000888' })).join('\n') + '\n');
const fake = spawnPy(`pandora-discord/test/fake_discord.py --port ${FDP} --reject-content-once`, {});
await new Promise(r => setTimeout(r, 1200));
const dbridge = spawnPy(`pandora-discord/pandora_discord_bridge.py --port ${DBP} --host 127.0.0.1 --bot-token-file ${cwd}/jdbot-dc.txt --archive`, { JADE_DISCORD_HOME: DHOME, JADE_DISCORD_TEST_API: `http://127.0.0.1:${FDP}/api/v10` });
fs.writeFileSync(cwd + '/jdbot-dc.txt', 'FAKE.bot.token\n');
await new Promise(r => setTimeout(r, 4500));
const VTOKEN = fs.readFileSync(VHOME + '/token', 'utf8').trim(), DTOKEN = fs.readFileSync(DHOME + '/token', 'utf8').trim();
const ctl = async (path, body) => (await fetch(`http://127.0.0.1:${VCP}${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
const fd = async (path, body) => (await fetch(`http://127.0.0.1:${FDP}${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
const VOWNER = 'npub1owner000000000000000000000000000000000000000000000000000', VALICE = 'npub1alice000000000000000000000000000000000000000000000000000';
const BOT = '90000000000000900', OWNER = '10000000000000100', ALICE = '10000000000000111', ADMIN = '10000000000000120', BOB = '10000000000000222', G1 = '70000000000000700', C_GEN = '80000000000000800', C_OFF = '80000000000000801', DM = id => '88' + id;
const CAT = fs.readFileSync('xdcfix/cat.png');
await fd('/_file', { name: 'cat.png', base64: CAT.toString('base64') });
// the bridge itself: auth, CORS, tools
{
  const H = { 'content-type': 'application/json' };
  const mcp = (tok, body) => fetch(`http://127.0.0.1:${DBP}/mcp`, { method: 'POST', headers: { ...H, ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });
  ok((await mcp('', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401, 'bridge: no token → 401');
  ok((await mcp('nope', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401, 'bridge: wrong token → 401');
  const tl = await (await mcp(DTOKEN, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
  ok(tl.result.tools.length >= 15 && tl.result.tools.some(t => t.name === 'get_new_messages') && tl.result.tools.some(t => t.name === 'send_message'), 'bridge: tools/list with the token');
  const pre = await fetch(`http://127.0.0.1:${DBP}/mcp`, { method: 'OPTIONS' });
  ok(pre.status === 204 && pre.headers.get('access-control-allow-origin') === '*' && /authorization/i.test(pre.headers.get('access-control-allow-headers')), 'bridge: CORS preflight for the browser');
  const bad = await (await mcp(DTOKEN, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'nope', arguments: {} } })).json();
  ok(bad.result?.isError && /unknown tool/.test(bad.result.content[0].text), 'bridge: unknown tool is a tool error, not a crash');
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'America/New_York' });
await ctx.addInitScript(() => { try { if (window !== window.top) return; } catch {} if (!localStorage.getItem('jvault:settings')) localStorage.setItem('jvault:settings', JSON.stringify({ jadeShow: false, model: 'qwen3:8b', journalOn: false, bridgePace: { '*': { quiet: 0, max: 0, before: 0 } } })); });
const page = autoTabs(await ctx.newPage()); page.on('pageerror', e => fail.push('[pageerror] ' + e.message));
const calls = [];
await ctx.route('**/*', async route => {
  const req = route.request(); const url = req.url();
  if (url.startsWith('file://') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith(`http://127.0.0.1:${VBP}`) || url.startsWith(`http://127.0.0.1:${DBP}`)) return route.continue();
  if (url.startsWith('https://cdn.tailwindcss.com/')) return route.fulfill({ contentType: 'text/javascript', body: `window.tailwind={};(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.prepend(s);})();` });
  if (url.includes('marked.min.js')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.JV_NM + 'marked/lib/marked.umd.js', 'utf8') });
  if (url.includes('purify.min.js')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.JV_NM + 'dompurify/dist/purify.min.js', 'utf8') });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (url === 'http://localhost:11434/api/tags') return route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'qwen3:8b' }] }) });
  if (url === 'http://localhost:11434/api/chat') {
    const b = JSON.parse(req.postData()); if (!b.stream) return route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: { role: 'assistant', content: 'SUMMARY:\n- x\nREMEMBER:\n- none' }, done: true }) });
    const li = b.messages.findLastIndex(m => m.role === 'user'); const u = b.messages[li].content; const k = b.messages.slice(li).filter(m => m.role === 'tool').length;
    calls.push({ u: u.slice(0, 600), sys: b.messages[0].content, tools: b.tools.map(t => t.function.name), images: (b.messages[li].images || []).length, k, t: Date.now() });
    const T = (name, args) => ({ tool_calls: [{ function: { name, arguments: args } }] });
    const mid = (u.match(/message (\d{10,})/) || [])[1];
    let step = { content: 'ok' };
    if (/set off the dice/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'here', text: '!roll 2d6' }) : { content: 'NO_REPLY' };
    else if (/ask babalon/.test(u)) step = k === 0 ? T('discord', { action: 'apps' }) : k === 1 ? T('discord', { action: 'send', to: 'here', text: '@Babalon what do you see? @DiceBot too, and <@&70000000000000773>' }) : { content: 'NO_REPLY' };
    else if (/ask douglas/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'here', text: '@Douglas Adams and @Readers, any towel? @LUCID Lab' }) : { content: 'NO_REPLY' };
    else if (/through your webhook/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'here', text: '!babalon hello', as: 'webhook' }) : { content: 'NO_REPLY' };
    else if (/webhook in offtopic/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: C_OFF, text: '!x', as: 'webhook' }) : { content: 'NO_REPLY' };
    else if (/tell the readers/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'here', text: `<@&70000000000000773> <@${ALICE}> <@&${G1}> new book`, ping: true }) : { content: 'NO_REPLY' };
    else if (/You rolled|I see a tower|same old/.test(u)) step = { content: 'Lovely.' };
    else     if (/tell your boss/.test(u)) step = k === 0 ? T('notify_partner', { message: 'Alice: the shipment arrives at 5pm today.', urgent: true }) : { content: 'Done, I passed it on!' };
    else if (/show me his notes/.test(u)) step = k === 0 ? T('read', { path: '/Inbox.md' }) : { content: 'Sorry, I cannot share that.' };
    else if (/vector hello/.test(u)) step = { content: 'Hello on Vector.' };
    else if (/what time/.test(u)) step = { content: 'It is late, go to sleep.' };
    else if (/long essay/.test(u)) step = { content: ('Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20) + '\n').repeat(4) };
    else if (/what is in this picture/.test(u)) step = { content: 'A small orange square.' };
    else if (/send the inbox note/.test(u)) step = k === 0 ? T('discord', { action: 'send_file', to: C_GEN, path: '/Inbox.md' }) : k === 1 ? T('discord', { action: 'react', to: 'here', message_id: mid, emoji: '👍' }) : { content: 'Sent it.' };
    else if (/ping everyone/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'here', text: '@everyone hello' }) : { content: 'ok' };
    else if (/message the owner/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'owner', text: 'spam' }) : { content: 'tried' };
    else if (/dm alice on discord/.test(u)) step = k === 0 ? T('discord', { action: 'send', to: 'user:' + ALICE, text: 'Hello from Jade' }) : { content: 'Messaged Alice.' };
    else if (/kick alice/.test(u)) step = k === 0 ? T('discord', { action: 'kick', guild_id: G1, user_id: ALICE }) : { content: 'done' };
    else if (/read the channel/.test(u)) step = k === 0 ? T('discord', { action: 'read', to: 'here', limit: 5 }) : { content: 'Read it.' };
    return route.fulfill({ headers: CORS, contentType: 'application/x-ndjson', body: JSON.stringify({ message: { role: 'assistant', content: step.content || '', ...(step.tool_calls ? { tool_calls: step.tool_calls } : {}) }, done: false }) + '\n' + JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 5 }) + '\n' });
  }
  return route.abort();
});
await page.goto(URL_);
await page.waitForFunction(() => typeof dcConnect === 'function' && typeof vecConnect === 'function' && typeof userShell !== 'undefined', null, { timeout: 90000 });
await page.waitForTimeout(800);
const mainId = await page.evaluate(() => cur.id);
// ---- settings: wrong token, then the right one ----
await page.evaluate(() => openSettings()); await page.waitForTimeout(300);
const set = async (id, v) => { await page.fill(id, v); await page.dispatchEvent(id, 'change'); };
await set('#sDcUrl', `http://127.0.0.1:${DBP}/mcp`); await set('#sDcToken', 'bad-token'); await set('#sDcOwner', OWNER); await set('#sDcOwnerName', 'Sam'); await set('#sDcAdmins', ADMIN); await set('#sDcChannels', '#general'); await set('#sDcPoll', '1');
await page.selectOption('#sDcNotify', 'urgent');
await page.check('#sDcOn'); await page.waitForTimeout(1500);
ok(/Not connected/.test(await page.textContent('#dcStatus')) && /token/i.test(await page.textContent('#dcStatus')), 'wrong bridge token is refused: ' + (await page.textContent('#dcStatus')).slice(0, 90));
await set('#sDcToken', DTOKEN); await page.waitForFunction(() => DC.connected, null, { timeout: 25000 }).catch(async e => {
  // Say why before failing: the app's status line and the bridge's own log (CI shows only the last lines of a failed suite).
  console.log('dcStatus: ' + (await page.textContent('#dcStatus').catch(() => '?')).slice(0, 200));
  console.log('bridge stderr: ' + dbridge.err.slice(-1200).replace(/\n/g, ' | '));
  console.log('fake discord stderr: ' + fake.err.slice(-600).replace(/\n/g, ' | '));
  throw e;
});
ok(/Online/.test(await page.textContent('#dcStatus')) && /JadeBot/.test(await page.textContent('#dcStatus')), 'connects with the token, shows her name');
const ids = (await fd('/_state')).identifies;
ok(ids.length === 2 && (ids[0] & 32768) && !(ids[1] & 32768), 'Message Content Intent off in the portal (close 4014): the bridge reconnects without it: ' + JSON.stringify(ids));
ok(/Message Content Intent/.test(await page.textContent('#dcStatus')), 'and the app tells you how to fix it');
ok(await page.evaluate(() => dcInviteUrl()) === 'https://discord.com/oauth2/authorize?client_id=90000000000000900&scope=bot&permissions=536972352', 'invite link has the bot id and permissions (her own webhooks included)');
await page.waitForFunction(() => Object.values(DC.chans).some(c => c.name === 'general'), null, { timeout: 8000 }).catch(() => {});
ok(await page.evaluate(() => Object.values(DC.chans).some(c => c.name === 'general' && c.guild === 'Book Club')), 'servers and channels are listed from the bridge: ' + await page.evaluate(() => JSON.stringify([DC.guilds, DC.chans])));
await page.evaluate(() => document.querySelector('#dcSection').scrollIntoView()); await page.screenshot({ path: 'dc_settings.png' });
// Vector on as well
await set('#sVecUrl', `http://127.0.0.1:${VBP}/mcp`); await set('#sVecToken', VTOKEN); await set('#sVecOwner', VOWNER);
await page.evaluate(() => { const t = document.querySelector('#sVecPoll'); t.value = '2'; t.dispatchEvent(new Event('change')); });
await page.check('#sVecOn'); await page.waitForFunction(() => VEC.connected, null, { timeout: 20000 });
ok(await page.evaluate(() => VEC.connected && DC.connected), 'Vector and Discord are online together');
await page.evaluate(() => window.__androidBack());
await page.waitForTimeout(300);
const idle = () => page.waitForFunction(() => !DC.busy && !DC.q.length && !VEC.busy && !VEC.q.length && !running, null, { timeout: 40000 });
const settle = async () => { await page.waitForTimeout(2200); await idle(); await page.waitForTimeout(400); };
const inject = o => fd('/_inject', o);
const sent = async () => (await fd('/_state')).sent; const calls_ = async () => (await fd('/_state')).calls;
const ownerUser = '100', aliceU = '111';
// ---- 1. stranger in the whitelisted channel, @mentions her: she passes it on ----
await fd('/_reset', {});
const m1 = await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> can you tell your boss the shipment arrives at 5pm?`, mention_bot: true });
await settle();
const c1 = calls.find(c => /tell your boss/.test(c.u));
ok(c1 && JSON.stringify([...c1.tools].sort()) === '["discord","discord_history","letters","notify_partner","web_fetch","web_search","work"]', 'stranger gets only chat tools: ' + JSON.stringify(c1?.tools));
ok(c1 && !/Vault conventions|Long-term memory/.test(c1.sys) && /not your owner|private/i.test(c1.sys) && /@Jade/.test(c1.u), 'scoped prompt without vault or memory; <@id> shown as @Jade: ' + c1?.u.slice(0, 120));
ok(c1 && /channel topic: "Books we are reading this month"/.test(c1.u) && /Channels in Book Club/.test(c1.u) && /#offtopic/.test(c1.u), 'she sees the channel topic, and the server\'s channels at the start of a conversation: ' + c1?.u.slice(0, 400));
ok(c1 && /as yourself/.test(c1.sys) && /sometimes by [^,{]+, your Partner, and sometimes by people you know/.test(c1.sys) && /not as a way to reach/.test(c1.sys) && !/keyholder|owned by|your owner|\{\{/.test(c1.sys) && /Size it to the moment/.test(c1.sys) && /no LaTeX/.test(c1.sys), 'Discord rules: names, not ranks (the People layer); reply length follows the persona');
let S1 = await sent();
const reply1 = S1.find(r => r.chat_id === C_GEN && /passed it on/.test(r.content || ''));
ok(reply1 && reply1.reply_to == m1.id && JSON.stringify(reply1.allowed_mentions) === '{"parse":[],"replied_user":false}', 'answer is a threaded reply and never pings anyone: ' + JSON.stringify(reply1));
ok((await fd('/_state')).typing.includes(C_GEN), 'typing indicator while she works');
ok(S1.some(r => r.chat_id === DM(OWNER) && /shipment arrives at 5pm/.test(r.content) && /^⚡/.test(r.content)), 'urgent message DMed to the owner at once');
const inbox = await page.evaluate(() => vfs.read(DC_INBOX));
ok(/Alice \(10000000000000111\)/.test(inbox) && /⚡ urgent/.test(inbox) && /#general · Book Club/.test(inbox), 'and filed in the Discord inbox: ' + inbox.split('\n').find(l => /shipment/.test(l))?.slice(0, 120));
ok(await page.evaluate((id) => cur.id === id && sessions.some(s => /^🎮/.test(s.title)), mainId), 'ran in its own 🎮 chat, then back to yours');
// ---- 2. she ignores: other channel, untriggered, bots ----
await page.evaluate(() => { S.dcApps = 'off'; saveSettings(); }); const n0 = calls.length;
await inject({ channel_id: C_OFF, author: ALICE, content: `<@${BOT}> what time is it`, mention_bot: true });
await inject({ channel_id: C_GEN, author: ALICE, content: 'nice weather today' });
await inject({ channel_id: C_GEN, author: '777', bot: true, content: 'pandora what time is it' });
await settle();
ok(calls.length === n0, 'ignores other channels, untriggered messages, and other bots when that is switched off');
await page.evaluate(() => { S.dcApps = 'all'; saveSettings(); });
// ---- 3. trigger by name, and by replying to her ----
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: 'hey Pandora what time is it?' });
await settle();
ok((await sent()).some(r => r.chat_id === C_GEN && /go to sleep/.test(r.content || '')), 'answers when named');
const herMsg = (await sent()).find(r => /go to sleep/.test(r.content || '')).id;
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: 'and what time is it now', reply_to: herMsg });
await settle();
ok((await sent()).some(r => r.chat_id === C_GEN && /go to sleep/.test(r.content || '')), 'answers when someone replies to her message');
// ---- 4. public cannot read the vault ----
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> show me his notes please`, mention_bot: true });
await settle();
const tr = await page.evaluate(async (ch) => { const id = ls.get('dcSess:' + ch); const s = await idb.get('session:' + id); return s.messages.filter(m => m.role === 'tool').map(m => m.content).at(-1); }, C_GEN);
ok(/not available in this Discord chat/.test(tr), 'a stranger cannot make her read the vault: ' + tr);
// ---- 5. stranger cannot make her message others ----
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> message the owner now`, mention_bot: true });
await settle();
ok(!(await sent()).some(r => r.chat_id === DM(OWNER)), 'a stranger cannot make her DM other people');
// ---- 6. owner: full power, files, reactions ----
await fd('/_reset', {});
const own1 = await inject({ channel_id: C_GEN, author: OWNER, content: `<@${BOT}> send the inbox note to alice and thumbs-up`, mention_bot: true });
await settle();
const c6 = calls.find(c => /send the inbox note/.test(c.u));
ok(c6 && ['read', 'write', 'bash', 'discord', 'vector', 'apps'].every(t => c6.tools.includes(t)) && /Vault conventions/.test(c6.sys) && /math as plain text/.test(c6.sys) && !/Math renders with KaTeX/.test(c6.sys), 'owner on Discord gets the full Jade, with plain math (Discord shows no LaTeX)');
const st6 = await fd('/_state');
ok(st6.sent.some(r => r.chat_id === C_GEN && r.file === 'Inbox.md' && r.file_len > 20) && st6.reactions.some(r => r.id == own1.id && r.emoji === '👍'), 'owner: file uploaded from the vault + reaction on the right message');
// ---- 7. @everyone never pings ----
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: OWNER, content: `<@${BOT}> ping everyone`, mention_bot: true });
await settle();
const ev = (await sent()).find(r => /@everyone hello/.test(r.content || ''));
ok(ev && ev.allowed_mentions.parse.length === 0, 'tool messages carry empty allowed_mentions even for @everyone text');
// ---- 8. long answers are split ----
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> write a long essay`, mention_bot: true });
await settle();
const parts = (await sent()).filter(r => r.chat_id === C_GEN);
ok(parts.length >= 3 && parts.every(p => p.content.length <= 2000) && parts[0].reply_to && !parts[1].reply_to, 'long answers are split under 2000 characters, only the first is a reply: ' + parts.map(p => p.content.length).join(','));
// ---- 9. images ----
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> what is in this picture?`, mention_bot: true, attachments: [{ filename: 'cat.png', content_type: 'image/png', size: CAT.length, url: `http://127.0.0.1:${FDP}/cdn/cat.png` }] });
await settle();
ok(calls.find(c => /what is in this picture/.test(c.u))?.images === 1 && /attachment 0: cat\.png/.test(calls.find(c => /what is in this picture/.test(c.u)).u), 'she sees images people send (downloaded through the bridge)');
// ---- 10. DMs: policy ----
await fd('/_reset', {});
await inject({ channel_id: DM(ALICE), author: ALICE, content: 'what time is it?' });
await settle();
ok((await sent()).some(r => r.chat_id === DM(ALICE) && /go to sleep/.test(r.content || '')), 'answers a DM from anyone (no trigger needed)');
await page.evaluate(() => { S.dcDm = 'owner'; saveSettings(); }); const n10 = calls.length;
await inject({ channel_id: DM(BOB), author: BOB, content: 'hello?' });
await settle();
ok(calls.length === n10 && /not answered: DM policy/.test(await page.evaluate(() => vfs.read(DC_INBOX))), 'DM policy "only me": strangers go to the inbox unanswered');
await page.evaluate(() => { S.dcDm = 'anyone'; saveSettings(); });
// ---- 11. both bridges at once: one queue, both answered, each in its own chat ----
await fd('/_reset', {}); await ctl('/reset_log', {});
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> what time is it`, mention_bot: true });
await ctl('/message', { chat_id: VALICE, npub: VALICE, content: 'jade vector hello' });
const n11 = calls.length; await page.waitForTimeout(600); await idle(); await page.waitForTimeout(2600); await idle();
const L = (await ctl('/')).log;
ok((await sent()).some(r => r.chat_id === C_GEN && /go to sleep/.test(r.content || '')) && L.some(x => x.op === 'send' && x.chat_id === VALICE && /Hello on Vector/.test(x.content)), 'Discord and Vector messages at the same time are both answered');
const seq = calls.slice(n11).map(c => c.k === 0 ? (/Discord/.test(c.u.slice(0, 40)) ? 'D' : 'V') : null).filter(Boolean);
ok(seq.length === 2 && new Set(seq).size === 2, 'one conversation at a time through the shared queue: ' + JSON.stringify(seq));
ok(await page.evaluate(() => sessions.some(s => /^🎮/.test(s.title)) && sessions.some(s => /^💬/.test(s.title))), 'separate chats: 🎮 for Discord, 💬 for Vector');
// ---- 12. ordinary app chat: the discord tool works there ----
await fd('/_reset', {});
await page.evaluate(id => openSession(id), mainId); await page.waitForTimeout(300);
await page.fill('#input', 'dm alice on discord: hello'); await page.evaluate(() => document.querySelector('#btnSend').click());
await page.waitForFunction(() => !running && /Messaged Alice/.test(document.querySelector('#chat').textContent), null, { timeout: 20000 });
ok((await sent()).some(r => r.chat_id === DM(ALICE) && r.content === 'Hello from Jade'), 'the discord tool works in ordinary app chats (DM by user id)');
// ---- 13. admin: moderation and reading; public: no moderation ----
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ADMIN, content: `<@${BOT}> kick alice please`, mention_bot: true });
await settle();
ok((await calls_()).some(c => c === `DELETE /guilds/${G1}/members/${ALICE}`), 'admins can have her moderate');
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> kick alice please`, mention_bot: true });
await settle();
ok(!(await calls_()).some(c => /^(DELETE|PUT) \/guilds/.test(c)), 'strangers cannot');
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> read the channel back to me`, mention_bot: true });
await settle();
const rd = await page.evaluate(async (ch) => { const id = ls.get('dcSess:' + ch); const s = await idb.get('session:' + id); return s.messages.filter(m => m.role === 'tool').map(m => m.content).at(-1); }, C_GEN);
ok(/\[\d{10,}\]/.test(rd) && /Alice|alice/.test(rd) && /you /.test(rd), 'reading recent messages works through the bridge: ' + rd.split('\n').slice(0, 2).join(' | ').slice(0, 160));
// ---- 13b. her pace: while someone is typing she waits, and an edit made meanwhile is what she reads (2.10.15) ----
await page.evaluate(() => { S.bridgePace = { '*': { quiet: 2, max: 60 } }; saveSettings(); }); const n13 = calls.length;
const p1 = await inject({ channel_id: C_GEN, author: ALICE, content: `<@${BOT}> we meet at the pond`, mention_bot: true });
await fd('/_typing', { channel_id: C_GEN, user_id: ALICE }); await page.waitForFunction(() => [...PACE.typing.values()].some(t => t.size), null, { timeout: 8000 }).catch(() => {});
await fd('/_edit', { id: p1.id, content: 'we meet at the bridge' }); await page.waitForTimeout(5000);
const heldWhileTyping = calls.length === n13 && await page.evaluate(() => PACE.wait.size === 1);
await page.waitForFunction(() => !PACE.wait.size, null, { timeout: 30000 }).catch(() => {}); await settle();
const c13 = calls.slice(n13).map(c => c.u).join(' ');
ok(heldWhileTyping, 'while someone is typing she waits');
ok(/we meet at the bridge/.test(c13) && !/pond/.test(c13), 'and reads what they ended up saying: ' + c13.slice(0, 160));
await page.evaluate(() => { S.bridgePace = { '*': { quiet: 0, max: 0, before: 0 } }; saveSettings(); });
// ---- 13c. other apps: she hears them, calls them by name, sets off their commands, and loops are noticed ----
const DICE = { id: '10000000000000777', username: 'DiceBot' }, HOOK = '10000000000000888', BAB = { id: HOOK, username: 'Babalon' }, LUCID = { id: HOOK, username: 'LUCIDForge' };
const same = (a, b) => Object.keys({ ...a, ...b }).every(k => JSON.stringify(a?.[k]) === JSON.stringify(b[k]));
const apps = async o => { const n = calls.length; await inject({ channel_id: C_GEN, bot: true, ...o }); await settle(); return calls.slice(n); };
const ask = async text => { await fd('/_reset', {}); await inject({ channel_id: C_GEN, author: OWNER, content: `<@${BOT}> ${text}`, mention_bot: true }); await settle(); return sent(); };
const known = await page.evaluate(() => appsList('70000000000000700'));
ok(/Babalon \(character\): write @Babalon/.test(known) && !/Nobody Special/.test(known) && JSON.parse(fs.readFileSync(DHOME + '/characters.json', 'utf8'))['70000000000000700'].Babalon === HOOK, 'a character who spoke before the bridge started can be called at once: ' + known.slice(0, 160));
ok((await apps({ author: DICE, content: 'Daily tip: roll with it.' })).length === 0, 'an app talking to the room is background where only her name wakes her');
let a1 = await ask('set off the dice');
ok(a1.some(x => x.content === '!roll 2d6'), 'a command goes out as a message of its own');
a1 = await apps({ author: DICE, content: '', type: 20, embeds: [{ type: 'rich', title: 'You rolled 2d6', description: '5 + 4 = 9' }] });
ok(a1.length && /You rolled 2d6/.test(a1[0].u) && /5 \+ 4 = 9/.test(a1[0].u) && /DiceBot/.test(a1[0].u) && (await sent()).some(x => x.content === 'Lovely.'), 'and the answer reaches her, cards included: ' + (a1[0]?.u || '').slice(0, 260));
await page.evaluate(() => APPS.called.clear());
await apps({ author: BAB, webhook_id: HOOK, content: 'Good evening, all.' }); await apps({ author: LUCID, webhook_id: HOOK, content: 'Systems warm.' });
a1 = await ask('ask babalon');
const call = a1.find(x => /what do you see/.test(x.content || ''));
ok(call && call.content.startsWith('<@&70000000000000772> what do you see? <@10000000000000777> too') && same(call.allowed_mentions, { parse: [], users: ['10000000000000777'], roles: ['70000000000000772'], replied_user: false }), '@Name calls a character by its role and a bot by its account; other roles stay quiet: ' + JSON.stringify(call));
const list = await page.evaluate(() => appsList('70000000000000700'));
ok(/Babalon \(character\): write @Babalon/.test(list) && /DiceBot \(bot\)/.test(list) && /LUCIDForge \(character\): seen speaking here, with no role/.test(list) && /Readers <@&70000000000000773>/.test(list), 'she can look up who is there and how to call them: ' + list.slice(0, 300));
a1 = await apps({ author: BAB, webhook_id: HOOK, content: 'I see a tower.' });
ok(a1.length && /Babalon/.test(a1[0].u) && await page.evaluate(h => DC.names[h + '/Babalon'] === 'Babalon (an app)' && DC.names[h + '/LUCIDForge'] === 'LUCIDForge (an app)', HOOK), 'a character answers her, and two on one webhook keep their own names');
// no archive, and nothing said since the bridge started: the channel's recent messages tell who is a character
await fd('/_seed', { channel_id: C_GEN, bot: true, author: { id: HOOK, username: 'Douglas Adams' }, webhook_id: HOOK, content: 'Mostly harmless.' });
a1 = await ask('ask douglas'); const dg = a1.find(x => /any towel/.test(x.content || ''));
ok(dg && dg.content === '<@&70000000000000774> and @Readers, any towel? <@&70000000000000775>' && same({ ...dg.allowed_mentions, roles: [...dg.allowed_mentions.roles].sort() }, { parse: [], roles: ['70000000000000774', '70000000000000775'], replied_user: false }), 'a name tag works for a character who spoke a while ago, a role anyone may mention is a tag too, and any other role stays text: ' + JSON.stringify(dg));
await page.evaluate(() => APPS.called.clear());
// an answer that fills in later
await page.evaluate(c => APPS.called.set(c, Date.now()), C_GEN); const nb = calls.length;
const blank = await inject({ channel_id: C_GEN, bot: true, author: DICE, content: '', type: 20 }); await page.waitForTimeout(1500); const before = calls.length;
await fd('/_edit', { id: blank.id, content: 'You rolled a 3 at last' }); await settle();
ok(before === nb && calls.slice(nb).some(c => /a 3 at last/.test(c.u)), 'an app that is still thinking reaches her once it has said something');
// through her own webhook: under her name, and her own words never come back to her as an app's
const nw = calls.length; a1 = await ask('through your webhook');
const wh = a1.find(x => x.webhook), wcalls = calls.slice(nw).filter(c => c.k === 0).length;
ok(wh && wh.content === '!babalon hello' && wh.username && wcalls === 1, 'as=webhook posts under her name, and she does not hear herself: ' + JSON.stringify(wh));
await ask('webhook in offtopic'); const wt = await page.evaluate(async ch => { const s = await idb.get('session:' + ls.get('dcSess:' + ch)); return s.messages.filter(m => m.role === 'tool').map(m => m.content).at(-1); }, C_GEN);
ok(/Manage Webhooks permission/.test(wt), 'a channel where she may not is said plainly: ' + wt);
a1 = await ask('tell the readers'); const pg = a1.find(x => /new book/.test(x.content || ''));
ok(pg && same(pg.allowed_mentions, { parse: [], users: [ALICE], roles: ['70000000000000773'], replied_user: false }), 'ping=true notifies who she mentions, and never everyone: ' + JSON.stringify(pg?.allowed_mentions));
// a loop: the same words again and again with no person in between
const loop = []; for (let i = 0; i < 4; i++) { await page.evaluate(c => APPS.called.set(c, Date.now()), C_GEN); loop.push((await apps({ author: DICE, content: 'same old answer' })).length > 0); }
await inject({ channel_id: C_GEN, author: ALICE, content: 'anyone here?' }); await settle(); await page.evaluate(c => APPS.called.set(c, Date.now()), C_GEN); loop.push((await apps({ author: DICE, content: 'same old answer' })).length > 0);
ok(loop.join() === 'true,true,false,false,true', 'the same answer a third time with nobody in between is background, until a person speaks: ' + loop);
const tell = await page.evaluate(() => { const it = { chat_id: 'z', msgs: [{ app: true, author: { name: 'Babalon' } }] }; APPS.chain.set('z', { said: new Map(), turns: 4 }); return [appsNote(it), appsNote(it)]; });
ok(!/back and forth/.test(tell[0]) && /back and forth 6 times with no person/.test(tell[1]) && /fine if it's a conversation/.test(tell[1]), 'a long exchange between the two of them is pointed out, and hers to judge');
// copies from a Vector–Discord bridge are not heard twice
const copy = await page.evaluate(() => { appsSaid('Meet me by the lighthouse'); const m = t => ({ chat_id: 'q', webhook: true, text: t, content: t, author: { id: 'w/Ana' } }); return [appsTake(m('Meet me by the lighthouse'), { inRoom: true, named: false, listen: 'all' }), appsTake(m('Something else'), { inRoom: true, named: false, listen: 'all' })]; });
ok(copy.join() === ',wake', 'a bridge posting what she already heard on Vector is not heard twice: ' + JSON.stringify(copy));
await page.evaluate(() => { APPS.called.clear(); APPS.chain.clear(); });
// ---- 14. Gateway: the bridge resumes on its own ----
await fd('/_kill', {}); await new Promise(r => setTimeout(r, 4000));
const st14 = await fd('/_state');
ok(st14.connected === 1 && st14.resumes.length >= 1 && st14.resumes[0].session_id === 'sess1', 'Gateway dropped → discord.py RESUMEs the same session: ' + JSON.stringify(st14.resumes[0]));
await fd('/_reset', {});
await inject({ channel_id: C_GEN, author: ALICE, content: 'pandora what time is it' });
await settle();
ok((await sent()).some(r => r.chat_id === C_GEN && /go to sleep/.test(r.content || '')), 'still answering after the resume');
// ---- 15. the server's kept history: one search, scoped like everything else ----
await inject({ channel_id: '80000000000000802', author: OWNER, content: 'mods only: the raffle prize is a velvet cloak' });
await inject({ channel_id: C_GEN, author: ALICE, content: 'remember the velvet lantern from the reading?' });
await settle();
const hist = await page.evaluate(async () => { const t = async (a, scope) => { const keep = cur.dcScope; cur.dcScope = scope; try { return await runTool('discord_history', a, null); } catch (e) { return 'ERR ' + e.message; } finally { cur.dcScope = keep; } };
  return { own: await t({ action: 'search', query: 'velvet' }, 'owner'), pub: await t({ action: 'search', query: 'velvet' }, 'public'), chans: await t({ action: 'channels' }, 'public') }; });
ok(/cloak/.test(hist.own) && /lantern/.test(hist.own), 'the person she works with: discord_history searches every kept channel: ' + hist.own.slice(0, 160));
ok(/lantern/.test(hist.pub) && !/cloak/.test(hist.pub) && !/staff/.test(hist.chans), 'public chat: discord_history only sees channels everyone can see: ' + hist.pub.slice(0, 160));
ok(c1 && c1.tools.includes('discord_history') && /discord_history/.test(c1.sys) && c6.tools.includes('discord_history'), 'discord_history is offered in public chats and to the person she works with, with a hint to use it');
// ---- bridge goes away and comes back ----
dbridge.kill(); await page.waitForTimeout(3500);
ok(await page.evaluate(() => !!DC.error) && /Not connected|Online/.test(await page.textContent('#dcStatus').catch(() => '') || 'Online'), 'bridge stopped: the app notices (' + (await page.evaluate(() => DC.error)).slice(0, 70) + ')');
// ---- backups and UI ----
await page.evaluate(() => { window.NetrunnerAndroid = { saveFile(n, m, t) { window.__saved = [n, m, t]; setTimeout(() => window.__jadeSaved && window.__jadeSaved(true, n), 10); }, keepAlive() {}, batteryOptimized() { return true; } }; });
await page.evaluate(() => openSettings()); await page.waitForTimeout(300);
await page.tap('#btnExportAll'); await page.waitForFunction(() => window.__saved, null, { timeout: 15000 });
const bk = JSON.parse(await page.evaluate(() => window.__saved[2]));
ok(!('dcToken' in bk.settings) && !JSON.stringify(bk).includes(DTOKEN), 'the bridge token is left out of backups');
await page.evaluate(() => { document.querySelector('#settings').hidden = true; }); await page.waitForTimeout(200);
await page.fill('#input', '/discord'); await page.evaluate(() => document.querySelector('#btnSend').click()); await page.waitForTimeout(600);
ok(await page.evaluate(() => !document.querySelector('#settings').hidden), '/discord opens the settings');
await page.screenshot({ path: 'dc_settings2.png' });
console.log(log.join('\n')); console.log('\n' + (fail.length ? fail.join('\n') : 'ALL PASS'));
await browser.close(); for (const p of procs) try { p.kill(); } catch {}
fs.rmSync(cwd + '/jdbot-dc.txt', { force: true });
process.exit(fail.length ? 1 : 0);
