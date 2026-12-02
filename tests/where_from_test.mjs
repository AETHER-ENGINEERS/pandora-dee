// Where a message came from, in a branch that belongs to a Vector or Discord chat (app/where_from.py): what her person
// types there in her Atelier reaches her model labelled as coming from her Atelier, with her answer staying there; on
// screen it reads as typed; in an ordinary chat nothing is added. Synthetic messages only.
import { start } from './_harness.mjs';
const { page, ok, model, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);
const sent = [];
model.chatReply = (msgs) => { sent.push(msgs); return { content: 'Got it.' }; };
const sendText = async (t) => { await page.fill('#input', t); await page.click('#btnSend'); await page.waitForFunction(() => !running, null, { timeout: 15000 }); };

// an ordinary chat: nothing added
await E(() => newSession());
await sendText('hello there');
let last = sent.at(-1).filter((m) => m.role === 'user').at(-1);
ok(last && /hello there$/.test(last.content) &&!/Your Atelier/.test(last.content), 'an ordinary chat: the message goes as typed, no label');

// a branch that carries a Vector channel: typed here, it says it came from her Atelier and the answer stays here
await E(() => { newSession(); window.cur.vec = { chat_id: 'chan-1', is_group: true, sender: 'npub1someone' }; });
await sendText('what did they ask you?');
last = sent.at(-1).filter((m) => m.role === 'user').at(-1);
ok(/^(\[[^\]]*\] )?\[Your Atelier/.test(last.content) && /not on Vector/.test(last.content) && /a channel on Vector/.test(last.content) && /answer stays here in your Atelier/.test(last.content) && /vector tool/.test(last.content) && /what did they ask you\?$/.test(last.content), 'in a Vector branch, her model is told it came from her Atelier and her answer stays there: ' + last.content.slice(0, 120));
const shown = await E(() => { const u = window.cur.messages.filter((m) => m.role === 'user').at(-1); return { display: u.display, atelier: !!u._atelier, chat: document.querySelector('#chat').textContent }; });
ok(shown.display === 'what did they ask you?' && shown.atelier && !/Your Atelier ·/.test(shown.chat) && /what did they ask you\?/.test(shown.chat), 'on screen, the message reads as typed (the label is only for her): ' + JSON.stringify(shown.display));

// a Discord direct message branch
await E(() => { newSession(); window.cur.dc = { chat_id: 'dm-1', is_group: false, sender: 'u1' }; });
await sendText('hi');
last = sent.at(-1).filter((m) => m.role === 'user').at(-1);
ok(/not on Discord/.test(last.content) && /a direct message on Discord/.test(last.content) && /discord tool/.test(last.content), 'in a Discord DM branch, the same, naming Discord');

await done();
