// User messages are drawn without a clip-path (some browsers paint a clipped text bubble blank at some display
// scalings), with the chamfered corners kept as rounded ones in the same two places; other chamfered controls are unchanged.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
await page.evaluate(() => { newSession(); cur.messages.push({ role: 'user', content: 'a message ' + 'with words '.repeat(60), ts: Date.now() }, { role: 'assistant', content: 'a reply', ts: Date.now() }); renderChat(); });
await page.waitForTimeout(500);
const r = await page.evaluate(() => {
  const b = document.querySelector('.msg-user .bubble'); const cs = getComputedStyle(b); const btn = document.querySelector('.btn.cut, .icon-btn.cut');
  const rr = b.getBoundingClientRect();
  return { clip: cs.clipPath, radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius], btnClip: btn ? getComputedStyle(btn).clipPath : 'none?', text: b.textContent.length, w: rr.width, h: rr.height };
});
ok(r.clip === 'none' && r.text > 100 && r.w > 50 && r.h > 20, 'a user bubble has no clip-path and its text: ' + JSON.stringify(r));
ok(r.radius.join() === '0px,10px,0px,10px', 'its two chamfered corners are rounded ones: ' + r.radius);
ok(/polygon/.test(r.btnClip), 'other chamfered controls are unchanged: ' + r.btnClip.slice(0, 30));
// the text is painted (pixels), not only present
const shot = await page.evaluate(() => { const b = document.querySelector('.msg-user .bubble'); b.scrollIntoView(); const x = b.getBoundingClientRect(); return { x: x.x, y: x.y, w: x.width, h: Math.min(x.height, 60) }; });
const png = await page.screenshot({ clip: { x: shot.x, y: shot.y, width: shot.w, height: shot.h } });
const bright = await page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 450) n++; return n; }, png.toString('base64'));
ok(bright > 200, 'and the text paints: ' + bright + ' bright pixels');
await done();
