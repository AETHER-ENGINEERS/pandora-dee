/* ---------- look: show vault images to the model ---------- */
window.__viewQ = [];
function wLoadImage(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image the viewer can decode')); i.src = url; }); }
async function wImageToJpegB64(source, maxPx = 1280) {
  const img = source instanceof HTMLVideoElement ? source : await wLoadImage(source); const w = img.naturalWidth || img.videoWidth, h = img.naturalHeight || img.videoHeight; if (!w || !h) throw new Error('empty image');
  const k = Math.min(1, maxPx / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return { b64: c.toDataURL('image/jpeg', 0.85).split(',')[1], width: c.width, height: c.height, srcW: w, srcH: h };
}
const W_VIDEO = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;
async function lookQueuePath(path, label) {
  const p = resolveFile(path, '/'); if (!p) throw new Error(`${path} is not in the vault`);
  const n = vfs.nodes.get(p); const url = vaultBlobUrl(p); const r = await wImageToJpegB64(url, 1280);
  window.__viewQ.push({ b64: r.b64, label: label ? `${vfs.base(p)} (${label})` : vfs.base(p) }); return { path: p, ...r, bytes: fsize(n) };
}
async function lookVideo(p, at) {
  const url = vaultBlobUrl(p); const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url; v.playsInline = true;
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('the viewer cannot decode this video (it may use a format this phone cannot play)')); setTimeout(() => rej(new Error('video load timed out')), 20000); });
  if (!isFinite(v.duration)) { await new Promise(res => { v.onseeked = res; v.currentTime = 1e101; setTimeout(res, 4000); }); }   // recorded webm files report no length until you seek to the end
  const dur = isFinite(v.duration) ? v.duration : 0; const times = (Array.isArray(at) && at.length ? at : [0.1, 0.5, 0.9].map(f => f * dur)).slice(0, 6).map(t => Math.max(0, Math.min(Math.max(0, dur - 0.05), +t || 0)));
  const got = [];
  for (const t of times) { await new Promise(res => { v.onseeked = res; v.currentTime = t; setTimeout(res, 4000); }); const r = await wImageToJpegB64(v, 960); window.__viewQ.push({ b64: r.b64, label: `${vfs.base(p)} @${wRound(t, 1)}s` }); got.push(wRound(t, 1)); }
  v.remove(); return { path: p, durationS: wRound(dur, 1), framesAtS: got };
}
function lookDir(p) {
  const out = []; const pre = p === '/' ? '/' : p + '/';
  for (const [q, n] of vfs.nodes) if (!n.dir && q.startsWith(pre) && (isImagePath(q) || W_VIDEO.test(q))) out.push({ path: q, kb: Math.round(fsize(n) / 1024) });
  out.sort((a, b) => a.path.localeCompare(b.path)); return out;
}
async function lookTool(a) {
  const paths = [].concat(a.paths || a.path || []).filter(Boolean); if (!paths.length) throw new Error('path is required (an image or video in the vault, or a folder to list)');
  const res = [], errs = []; let attached = 0;
  for (const raw of paths.slice(0, 8)) {
    try {
      const p = resolveFile(raw, '/') || (vfs.isDir?.(vfs.norm(raw, '/')) ? vfs.norm(raw, '/') : null);
      if (!p) { errs.push(`${raw}: not in the vault`); continue; }
      if (vfs.isDir(p)) { res.push({ folder: p, images: lookDir(p).slice(0, 200) }); continue; }
      if (W_VIDEO.test(p)) { res.push(await lookVideo(p, a.at)); attached += 3; continue; }
      if (!isImagePath(p)) { errs.push(`${p}: not an image or video`); continue; }
      const r = await lookQueuePath(p, a.label || ''); res.push({ path: r.path, size: `${r.srcW}x${r.srcH}`, shownAs: `${r.width}x${r.height}` }); attached++;
    } catch (e) { errs.push(`${raw}: ${e.message}`); }
  }
  return JSON.stringify({ shown: attached, items: res, ...(errs.length ? { errors: errs } : {}), note: attached ? 'The image(s) follow in the next message from {{PARTNER_NAME}}.' : undefined });
}
function worldFlushViews() {
  const q = window.__viewQ; if (!q.length) return null; window.__viewQ = [];
  const labels = q.map(i => i.label); return { role: 'user', content: `[Images you asked to see: ${labels.join(', ')}]`, display: '🖼 ' + labels.join(' · '), images: q.slice(0, 8).map(i => i.b64), _look: true };
}

