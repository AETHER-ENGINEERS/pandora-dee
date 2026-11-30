// Pandora's PNGtuber, from the portrait she made of herself: body.webp (her bust, soft edges), faces.webp (5 moods x 4
// frames) and faces.json, in the layout app/modules/pngtuber.js reads. Frames: 1 eyes open / mouth shut, 2 open / open,
// 3 shut / shut, 4 shut / open. Each mood's faces are her own face with only the eyes and mouth (or the face oval) taken
// from a picture of that expression, keeping her own light (the picture's fine detail, her broad light and colour).
//
//   node app/tools/make_pandora_pngtuber.cjs <portrait.webp> <faces-dir> [out-dir] [look-dir]
//
// <faces-dir> holds face.png (her face from the portrait: FACE below, at 512x640) and, for each mood, <mood>-A.png (the
// mood at rest: eyes open, mouth shut; not needed for neutral, which is her own face) and <mood>-B.png (eyes shut, mouth
// open), each an edit of face.png at the same size and framing. out-dir defaults to app/assets/pngtuber. Needs
// Playwright's Chromium.
const fs = require('fs'); const path = require('path'); const pw = require('playwright');
const [,, PORTRAIT, FACES, OUTARG, LOOK] = process.argv;
if (!PORTRAIT || !FACES) { console.error('usage: make_pandora_pngtuber.cjs <portrait.webp> <faces-dir> [out-dir] [look-dir]'); process.exit(2); }
const OUT = (OUTARG || path.join(__dirname, '..', 'assets', 'pngtuber')) + '/';
fs.mkdirSync(OUT, { recursive: true });
const b64 = f => fs.readFileSync(f).toString('base64');
const files = { orig: b64(PORTRAIT), face: b64(path.join(FACES, 'face.png')) };
for (const e of ['neutral', 'happy', 'sad', 'mad', 'shy']) for (const k of ['A', 'B']) { const f = path.join(FACES, `${e}-${k}.png`); if (fs.existsSync(f)) files[e + k] = b64(f); }
// her bust in the portrait (portrait px) -> body 630x960, and her face in it (face.png is this region at 512x640)
const BODY = { x: 240, y: 0, w: 620, h: 945, W: 630, H: 960 }, FACE = { x: 425, y: 45, w: 170, h: 212 };
(async () => {
  const b = await pw.chromium.launch(); const p = await b.newPage();
  const r = await p.evaluate(async ({ files, BODY, FACE, mime }) => {
    const img = async (d, mime = 'image/png') => { const i = new Image(); i.src = `data:${mime};base64,` + d; await i.decode(); return i; };
    const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const orig = await img(files.orig, mime), face = await img(files.face);
    const s = BODY.W / BODY.w;
    // body, with soft edges so it can hop and lean as a picture
    const body = cv(BODY.W, BODY.H); let g = body.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(orig, BODY.x, BODY.y, BODY.w, BODY.h, 0, 0, BODY.W, BODY.H);
    const m = cv(BODY.W, BODY.H), mg = m.getContext('2d'); mg.filter = 'blur(16px)'; mg.fillStyle = '#000';
    mg.beginPath(); mg.roundRect(26, 26, BODY.W - 52, BODY.H - 52, 60); mg.fill();
    g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0);
    const fx = Math.round((FACE.x - BODY.x) * s), fy = Math.round((FACE.y - BODY.y) * s), cw = Math.round(FACE.w * s), ch = Math.round(FACE.h * s);
    // regions on the 512x640 face
    const W = 512, H = 640;
    const oval = (fill, r = 14) => { const c = cv(W, H), x = c.getContext('2d'); x.filter = `blur(${r}px)`; x.fillStyle = '#000'; fill(x); return c; };
    const EYES = oval(x => { x.beginPath(); x.ellipse(250, 258, 142, 56, -0.08, 0, 6.3); x.fill(); }, 18);
    const MOUTH = oval(x => { x.beginPath(); x.ellipse(275, 398, 100, 58, -0.05, 0, 6.3); x.fill(); });
    const WHOLE = oval(x => { x.beginPath(); x.ellipse(258, 330, 170, 200, 0, 0, 6.3); x.fill(); });
    const data = c => c.getContext('2d').getImageData(0, 0, W, H);
    const toCanvas = i => { const c = cv(W, H); c.getContext('2d').drawImage(i, 0, 0, W, H); return c; };
    const base = toCanvas(face), baseD = data(base);
    const wholeA = data(WHOLE);
    // her light on a generated face: keep its fine detail (the expression), take the broad light and colour from hers
    // (gen - blur(gen) + blur(hers)), so a highlight the model added does not come along
    const blurOf = (c, r) => { const t = cv(W, H), x = t.getContext('2d'); x.filter = `blur(${r}px)`; x.drawImage(c, 0, 0); return data(t).data; };
    const baseBlur = blurOf(base, 14);
    const match = (gen) => {
      const c = toCanvas(gen), d = data(c), a = d.data, gb = blurOf(c, 14);
      for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) a[i + k] = Math.max(0, Math.min(255, a[i + k] - gb[i + k] + baseBlur[i + k]));
      c.getContext('2d').putImageData(d, 0, 0); return c;
    };
    // paste src onto dst through a mask
    const through = (dst, src, mask) => { const t = cv(W, H), x = t.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(mask, 0, 0); dst.getContext('2d').drawImage(t, 0, 0); return dst; };
    const copy = c => { const t = cv(W, H); t.getContext('2d').drawImage(c, 0, 0); return t; };
    const emotions = ['neutral', 'happy', 'sad', 'mad', 'shy'];
    const atlas = cv(cw * 4, ch * 5), ag = atlas.getContext('2d'); ag.imageSmoothingQuality = 'high';
    const big = cv(W * 4, H * 5), bg = big.getContext('2d');   // a large look, for checking by eye
    const edge = (() => { const c = cv(cw, ch), x = c.getContext('2d'); x.filter = 'blur(5px)'; x.fillStyle = '#000'; x.fillRect(7, 7, cw - 14, ch - 14); return c; })();
    const missing = [];
    for (let r = 0; r < 5; r++) {
      const e = emotions[r];
      const A = e === 'neutral' ? null : files[e + 'A'] ? match(await img(files[e + 'A'])) : null;
      const B = files[e + 'B'] ? match(await img(files[e + 'B'])) : null;
      if ((e !== 'neutral' && !A) || !B) missing.push(e);
      const f1 = A ? through(copy(base), A, WHOLE) : copy(base);
      const frames = [f1, B ? through(copy(f1), B, MOUTH) : f1, B ? through(copy(f1), B, EYES) : f1, B ? through(through(copy(f1), B, EYES), B, MOUTH) : f1];
      frames.forEach((f, n) => {
        bg.drawImage(f, n * W, r * H);
        const t = cv(cw, ch), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, cw, ch);
        x.globalCompositeOperation = 'destination-in'; x.drawImage(edge, 0, 0);
        ag.drawImage(t, n * cw, r * ch);
      });
    }
    // a preview: the body with each mood's first frame
    const prev = cv(BODY.W * 5, BODY.H), pg = prev.getContext('2d');
    for (let r = 0; r < 5; r++) { pg.drawImage(body, r * BODY.W, 0); pg.drawImage(atlas, 0, r * ch, cw, ch, r * BODY.W + fx, fy, cw, ch); }
    return { body: body.toDataURL('image/webp', 0.88), faces: atlas.toDataURL('image/webp', 0.9), big: big.toDataURL('image/jpeg', 0.8), prev: prev.toDataURL('image/jpeg', 0.85),
      meta: { width: BODY.W, height: BODY.H, face: [fx, fy], cell: [cw, ch], emotions, frames: 4 }, missing };
  }, { files, BODY, FACE, mime: PORTRAIT.endsWith('.png') ? 'image/png' : PORTRAIT.endsWith('.jpg') ? 'image/jpeg' : 'image/webp' });
  const w = (f, u) => fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
  w(OUT + 'body.webp', r.body); w(OUT + 'faces.webp', r.faces); fs.writeFileSync(OUT + 'faces.json', JSON.stringify(r.meta));
  if (LOOK) { w(path.join(LOOK, 'look-frames.jpg'), r.big); w(path.join(LOOK, 'look-moods.jpg'), r.prev); }
  console.log('packed', JSON.stringify(r.meta), 'missing', r.missing.join(',') || 'none', fs.statSync(OUT + 'body.webp').size, fs.statSync(OUT + 'faces.webp').size);
  await b.close();
})();
