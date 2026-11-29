// vision, on the host: her Atelier's vision tool (app/modules/fleet.js), a picture from her vault looked at by vision
// models, as text she can use.
//   detect, classify   the fleet's own models (YOLO objects with boxes; MobileNet's 1000 kinds), on her fleet's broker,
//                      when her Atelier is joined to one (its address and token, as her Atelier keeps them)
//   describe           her own vision model (the host's Vision job in the Harbor), in words, for any provider
// Pictures are read through her vault's checks (host/look.cjs: PNG, JPEG, GIF, WebP, up to 5 MB). What a model's
// server said when it failed is never passed on.
'use strict';

const DEF = {
  type: 'function',
  function: {
    name: 'vision',
    description: 'Look at an image in your vault with vision models and get words back. describe: your own vision model says what the picture shows (ask a question to focus it). detect and classify use the fleet\'s models, when you are joined to a fleet: detect finds objects (YOLO, 80 everyday kinds such as person, car, dog, cup) with boxes in the image\'s pixels; classify names what the picture shows (MobileNet, 1000 ImageNet classes).',
    parameters: { type: 'object', properties: {
      action: { type: 'string', enum: ['describe', 'detect', 'classify'] },
      path: { type: 'string', description: 'Image file in the vault (png, jpg, webp, gif)' },
      question: { type: 'string', description: 'describe: what to look for or ask about the picture' },
      conf: { type: 'number', description: 'detect: lowest confidence to report (default 0.25)' },
      top: { type: 'number', description: 'classify: how many guesses (default 5)' },
    }, required: ['action', 'path'] },
  },
};

/** opts: { look (host/look.cjs createLook), chat(role, req), fleet() → { url, token, device } | null, fetch, log } */
function createVision(opts) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const log = opts.log || (() => {});
  /** One picture through her vault's checks → { vp, b64, mime, size }. */
  function picture(p) {
    const views = [];
    const r = JSON.parse(opts.look.look({ path: p }, views));
    if (!views.length) throw new Error((r.errors && r.errors[0]) || (r.items && r.items[0] && r.items[0].folder ? `${p} is a folder: give one picture` : `${p}: no such image in the vault`));
    return { vp: r.items[0].path, size: r.items[0].size || '', b64: views[0].b64, mime: views[0].mime };
  }
  async function describe(pic, question) {
    const ask = String(question || '').trim() || 'Describe this picture: what it shows, any words in it, and anything notable.';
    let r;
    try { r = await opts.chat('vision', { messages: [{ role: 'user', content: ask, images: [pic.b64], imageTypes: [pic.mime] }] }); }
    catch (e) { throw new Error(e && e.code === 'NONE' ? 'no vision model is set up on the host (the Harbor: models, Vision)' : e && (e.code === 'OFF' || e.code === 'NAPPING') ? 'your models are resting right now' : 'your vision model isn\'t answering right now'); }
    const text = String((r && r.content) || '').trim();
    if (!text) throw new Error('your vision model gave no answer');
    return `${pic.vp}${pic.size ? ` (${pic.size.replace('x', '×')})` : ''}, by your vision model:\n${text}`;
  }
  async function fleetCall(action, pic, a) {
    const f = (() => { try { return opts.fleet && opts.fleet(); } catch { return null; } })();
    if (!f || !f.url || !f.token) throw new Error(`${action} uses the fleet's vision models, and you aren't joined to a fleet here: use describe for your own vision model`);
    const qs = action === 'detect' ? new URLSearchParams({ conf: String(a.conf ?? 0.25) }) : new URLSearchParams({ top: String(a.top ?? 5) });
    let r;
    try { r = await fetchFn(String(f.url).replace(/\/+$/, '') + '/v1/vision/' + action + '?' + qs, { method: 'POST', headers: { Authorization: 'Bearer ' + f.token, 'X-Pandora-Device': String(f.device || 'host'), 'Content-Type': pic.mime }, body: Buffer.from(pic.b64, 'base64'), signal: AbortSignal.timeout(60000) }); }
    catch { throw new Error('the fleet\'s broker isn\'t answering'); }
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'the fleet\'s broker didn\'t let you in' : 'the fleet\'s vision models couldn\'t look at it');
    const j = await r.json();
    log('her.vision', { action });
    if (action === 'classify') return `${pic.vp} (${j.width}×${j.height}), ${j.model} on ${j.device}:\n` + (j.top || []).map((t) => `${t.label}: ${(t.prob * 100).toFixed(1)}%`).join('\n');
    const dets = j.detections || [];
    if (!dets.length) return `${pic.vp} (${j.width}×${j.height}): nothing found at confidence ${a.conf ?? 0.25} or more.`;
    return `${pic.vp} (${j.width}×${j.height}), ${j.model} on ${j.device}, ${dets.length} object${dets.length === 1 ? '' : 's'}:\n` + dets.map((d) => `${d.label} ${(d.confidence * 100).toFixed(0)}% at [${(d.box || []).map(Math.round).join(', ')}]`).join('\n');
  }
  async function vision(a = {}) {
    const action = ['describe', 'detect', 'classify'].includes(a.action) ? a.action : null;
    if (!action) throw new Error('action is describe, detect or classify');
    if (!a.path) throw new Error('path is required: an image in your vault');
    const pic = picture(String(a.path));
    if (action === 'describe') { log('her.vision', { action }); return describe(pic, a.question); }
    return fleetCall(action, pic, a);
  }
  return { vision, def: DEF };
}

module.exports = { createVision, VISION_DEF: DEF };
