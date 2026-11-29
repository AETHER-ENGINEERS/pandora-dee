// look, on the host: her Atelier's look (app/modules/world.js), seeing a picture from her vault. The picture goes to her
// model in the next message, as in her Atelier. Her Atelier draws each picture smaller (1280 px) on a canvas and grabs
// video frames with a <video>; the host has neither, so it sends PNG, JPEG, GIF and WebP pictures as they are, up to
// 5 MB (vision models scale them themselves), and says plainly what it can't show yet (bigger pictures, SVG, video).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const MAX = 5 * 1024 * 1024;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const OTHER_IMAGE = /\.(svg|bmp|avif|heic|heif|tiff?|ico)$/i;
const VIDEO = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;

/** Width and height from a picture's header (PNG, GIF, JPEG, WebP), or null. */
function sizeOf(b) {
  try {
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
    if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      const k = b.toString('latin1', 12, 16);
      if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      if (k === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
      if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
        i += 2 + len;
      }
    }
  } catch { /* not a header we know */ }
  return null;
}
const mimeOf = (p) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' })[p.split('.').pop().toLowerCase()];

/**
 * opts: { at(vp) → { vp, full } (her vault path checks: never outside her home, never her keys), isHers(vp) }
 * look(args, views): views is the turn's list of pictures to show next; each one shown is pushed there.
 */
function createLook(opts) {
  function folder(f) {
    const out = []; let n = 0;
    (function walk(dir, vdir) {
      let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        if (n++ > 5000 || e.name.startsWith('.') || e.isSymbolicLink()) continue;
        const vp = (vdir === '/' ? '' : vdir) + '/' + e.name;
        if (opts.isHers && opts.isHers(vp)) continue;
        if (e.isDirectory()) walk(path.join(dir, e.name), vp);
        else if (IMAGE.test(vp) || OTHER_IMAGE.test(vp) || VIDEO.test(vp)) { let kb = 0; try { kb = Math.round(fs.statSync(path.join(dir, e.name)).size / 1024); } catch { /* gone */ } out.push({ path: vp, kb }); }
      }
    })(f.full, f.vp);
    return out.sort((a, b) => a.path.localeCompare(b.path)).slice(0, 200);
  }
  function look(a = {}, views = []) {
    const paths = [].concat(a.paths || a.path || []).filter(Boolean);
    if (!paths.length) throw new Error('path is required (an image in the vault, or a folder to list)');
    const res = [], errs = []; let shown = 0;
    for (const raw of paths.slice(0, 8)) {
      try {
        const f = opts.at(raw); let st; try { st = fs.statSync(f.full); } catch { errs.push(`${raw}: not in the vault`); continue; }
        if (st.isDirectory()) { res.push({ folder: f.vp, images: folder(f) }); continue; }
        if (VIDEO.test(f.vp)) { errs.push(`${f.vp}: video frames need a window of yours (the host can't grab them yet)`); continue; }
        if (OTHER_IMAGE.test(f.vp)) { errs.push(`${f.vp}: the host can show PNG, JPEG, GIF and WebP pictures; this one needs a window of yours`); continue; }
        if (!IMAGE.test(f.vp)) { errs.push(`${f.vp}: not an image or video`); continue; }
        if (st.size > MAX) { errs.push(`${f.vp}: ${Math.round(st.size / 1048576)} MB is more than the host can show (5 MB); a window of yours can shrink it`); continue; }
        const b = fs.readFileSync(f.full); const wh = sizeOf(b);
        views.push({ b64: b.toString('base64'), mime: mimeOf(f.vp), label: f.vp.split('/').pop() + (a.label ? ` (${a.label})` : '') });
        res.push({ path: f.vp, ...(wh ? { size: `${wh[0]}x${wh[1]}` } : {}), kb: Math.round(st.size / 1024) }); shown++;
      } catch (e) { errs.push(`${raw}: ${e.message}`); }
    }
    return JSON.stringify({ shown, items: res, ...(errs.length ? { errors: errs } : {}), note: shown ? 'The image(s) follow in the next message from the user.' : undefined });
  }
  return { look };
}

module.exports = { createLook, sizeOf };
