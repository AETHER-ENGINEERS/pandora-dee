// Jade's art recolored to Pandora's purple (#BD72F3, hue ~277°): green pixels only, light and shade kept. Made her Vault Loci
// sprite (the default source) and her PNGtuber (app/avatar/pngtuber/body.webp and faces.webp, given as the source).
// node app/tools/loci_recolor.cjs <out.webp> [source.webp]   e.g. app/assets/vault-loci/pandora.webp   (with Playwright's Chromium; writes a -look.png beside it)
const fs = require('fs');
const pw = require('playwright');
const path = require('path');
const SRC = process.argv[3] || path.join(__dirname, '..', '..', 'apps', 'vault-loci', 'assets', 'jade.webp');
const OUT = process.argv[2];
(async () => {
  const b = await pw.chromium.launch(); const p = await b.newPage();
  const d = fs.readFileSync(SRC).toString('base64');
  const out = await p.evaluate(async (d) => {
    const img = new Image(); img.src = 'data:image/webp;base64,' + d; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const id = x.getImageData(0, 0, c.width, c.height); const a = id.data; let n = 0;
    const toHsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
      if (mx !== mn) { const dd = mx - mn; s = l > .5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; } return [h, s, l]; };
    const toRgb = (h, s, l) => { h /= 360; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
      if (!s) return [l, l, l].map(v => Math.round(v * 255)); const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(v => Math.round(v * 255)); };
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i + 3]) continue;
      const [h, s, l] = toHsl(a[i], a[i + 1], a[i + 2]);
      if (h >= 95 && h <= 200 && s > 0.15) { const [r, g, bb] = toRgb((h + 122) % 360, s, l); a[i] = r; a[i + 1] = g; a[i + 2] = bb; n++; }
    }
    x.putImageData(id, 0, 0);
    return { n, url: c.toDataURL('image/webp', 0.9) };
  }, d);
  fs.writeFileSync(OUT, Buffer.from(out.url.split(',')[1], 'base64'));
  // a look at it, for checking by eye
  await p.setContent(`<body style="margin:0;background:#888"><img id=i src="${out.url}"></body>`); await p.waitForTimeout(300);
  await (await p.$('#i')).screenshot({ path: OUT.replace(/\.webp$/, '-look.png') });
  console.log('recolored pixels', out.n, 'bytes', fs.statSync(OUT).size);
  await b.close();
})();
