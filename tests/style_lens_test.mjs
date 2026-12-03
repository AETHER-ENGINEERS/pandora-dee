// Her reply style and her lenses (app/style_lens.py, host/style_lens.cjs): the style line and the worn hat join her own
// chats' prompt, never someone else's; her lens tool lists, wears, takes off, and sets her style; the host's loop does
// the same from her vault. Made-up lenses only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { start } from './_harness.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const { styleLensText, lensRun } = require(path.join(ROOT, 'host', 'style_lens.cjs'));
const { page, ok, model, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

// ---- her Atelier ----
await E(() => { vfs.write('/Pandora/lenses/WISE.md', '# WISE\nI explain patiently and from many angles.', { mkdirs: true }); vfs.write('/Pandora/lenses/whim.md', '# WHIM\nI play with ideas.', { mkdirs: true }); });
ok(await E(() => lensTool({ action: 'list' })) === 'Your lenses: WHIM, WISE. Wearing: none. Reply style: not set.', 'lens list: her hats from /Pandora/lenses, none worn, no style');
ok(await E(() => styleLensText()) === '', 'with nothing set, nothing is added to her prompt');
await E(() => lensTool({ action: 'wear', name: 'wise' }));
await E(() => lensTool({ action: 'style', style: 'lantern' }));
const added = await E(() => styleLensText());
ok(/Reply style \(Lantern\)/.test(added) && /wearing your WISE hat: a lens, not a new person/.test(added) && /explain patiently/.test(added), 'her style and the hat she wears join her prompt');
let bad = await E(() => { try { lensTool({ action: 'wear', name: 'NOPE' }); return ''; } catch (e) { return e.message; } });
ok(/no lens called NOPE/.test(bad), 'an unknown hat is refused');

// what her model is actually sent: in her own chat, the style and hat; in someone else's Vector chat, not
const sent = []; model.chatReply = (msgs) => { sent.push(msgs[0].content); return { content: 'ok' }; };
await E(() => newSession());
await page.fill('#input', 'hello'); await page.click('#btnSend'); await page.waitForFunction(() => !running, null, { timeout: 15000 });
ok(/Reply style \(Lantern\)/.test(sent.at(-1)) && /WISE hat/.test(sent.at(-1)), 'her own chat: her model is sent her style and her hat');
ok(await E(() => { window.cur.vecScope = 'public'; const p = systemPrompt(); delete window.cur.vecScope; return !/WISE hat|Reply style/.test(p); }), "someone else's chat keeps its own prompt (no hat, no style)");
await E(() => { lensTool({ action: 'off' }); lensTool({ action: 'style', style: 'off' }); });
ok(await E(() => styleLensText()) === '', 'off and style off: back to just her');

// ---- the host's loop ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-lens-'));
let st = {};
const opts = { settings: () => st, save: (p) => { st = { ...st, ...p }; }, list: () => ['WISE'], read: (n) => (n === 'WISE' ? 'I explain patiently.' : '') };
ok(/Your lenses: WISE/.test(lensRun({ action: 'list' }, opts)), 'host: lens list');
lensRun({ action: 'wear', name: 'Wise' }, opts); lensRun({ action: 'style', style: 'spark' }, opts);
const hostAdd = styleLensText(st, opts.read);
ok(st.wornLens === 'WISE' && st.replyStyle === 'spark' && /Reply style \(Spark\)/.test(hostAdd) && /WISE hat/.test(hostAdd), 'host: wearing and the style, saved in her settings and added to her prompt');
fs.rmSync(tmp, { recursive: true, force: true });

await done();
