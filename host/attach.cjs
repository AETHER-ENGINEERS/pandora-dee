// Attachments, on the host: her Atelier's (app/modules/attach.js), for a message a client sends her. The files are
// saved in her vault under /attachments/YYYY-MM-DD/ (never over a file that's there, never one of her key files),
// and the message tells her what came, in her Atelier's own words:
//   a text file   its text in the message (up to 8000 characters each, 16000 in all; read gets the rest)
//   a picture     shown to her model with the message (PNG, JPEG, GIF, WebP up to 5 MB, as look shows them; her
//                 Atelier shrinks bigger ones on a canvas, which the host doesn't have: those say so)
//   a PDF         saved; her Atelier reads its text with pdf.js in a browser, which the host doesn't have yet: it says so
//   anything else saved, and named
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const FILE_MAX = 25 * 1024 * 1024;
const FILES_MAX = 10;
const IMAGE_MAX = 5 * 1024 * 1024;
const TEXT_EXT = /\.(md|markdown|txt|text|csv|tsv|json|jsonl|ya?ml|toml|ini|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|sh|bash|zsh|sql|log|srt|vtt|tex|bib|org|rst|env|conf|cfg|svg)$/i;
const IMAGE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const fmtKB = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Text, as her Atelier's isText: no NUL in its start, and valid UTF-8. */
function isText(b) {
  if (b.subarray(0, 8000).includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return true; } catch { return false; }
}

/** opts: { root, isHers(vp), mayWrite() → reason | null, log } */
function createAttach(opts) {
  const root = path.resolve(opts.root);
  const log = opts.log || (() => {});
  const full = (vp) => path.join(root, ...vp.split('/').filter(Boolean));
  /** Where a file goes: /attachments/<today>/<its name>, made unique (her Atelier's attachPath). */
  function place(name) {
    const dir = `/attachments/${today()}`;
    const clean = String(name || 'file').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file';
    const dot = clean.lastIndexOf('.');
    // a name like one of her key files (a .key, an nsec…) never lands in her vault: the host keeps clear of those
    if (opts.isHers && opts.isHers(`${dir}/${clean}`)) throw Object.assign(new Error(`${clean} is named like one of her own key files, so the host doesn't keep it: give it another name.`), { status: 400 });
    let vp = `${dir}/${clean}`, i = 2;
    while (fs.existsSync(full(vp))) { vp = `${dir}/${dot > 0 ? clean.slice(0, dot) + `-${i}` + clean.slice(dot) : clean + `-${i}`}`; i++; }
    return vp;
  }
  /** files: [{ name, type, data (base64) }] → the attachments, saved: [{ name, type, size, path, kind, text? }] */
  function save(files) {
    if (!Array.isArray(files) || !files.length) return [];
    if (files.length > FILES_MAX) throw Object.assign(new Error(`${FILES_MAX} files at most in one message.`), { status: 400 });
    const why = opts.mayWrite && opts.mayWrite(); if (why) throw Object.assign(new Error(why), { status: 409 });
    const out = [];
    for (const f of files) {
      const b = Buffer.from(String((f && f.data) || ''), 'base64');
      if (!b.length) throw Object.assign(new Error(`${(f && f.name) || 'A file'} is empty.`), { status: 400 });
      if (b.length > FILE_MAX) throw Object.assign(new Error(`${f.name} is over 25 MB, so it can't be attached.`), { status: 413 });
      const vp = place(f.name || `pasted-${Date.now()}.${String(f.type || '').split('/')[1] || 'bin'}`);
      fs.mkdirSync(path.dirname(full(vp)), { recursive: true });
      fs.writeFileSync(full(vp), b);
      const name = vp.split('/').pop(), type = String(f.type || '').slice(0, 100), ext = (name.split('.').pop() || '').toLowerCase();
      const a = { name, type, size: b.length, path: vp, kind: 'file' };
      if ((/^image\//.test(type) || IMAGE[ext]) && !/svg/.test(type + ext)) a.kind = 'image';
      else if (/pdf/i.test(type) || ext === 'pdf') a.kind = 'pdf'; // a PDF is never taken for text, whatever its bytes
      else if (TEXT_EXT.test(name) || /^text\/|json|xml|javascript/.test(type) || isText(b)) { a.kind = 'text'; a.text = b.toString('utf8'); }
      out.push(a);
    }
    log('chat.attached', { files: out.length });
    return out;
  }
  /** The pictures to show her model with the message: { images: [base64], imageTypes: [mime], notes: { path: why } } */
  function images(atts) {
    const r = { images: [], imageTypes: [], notes: {} };
    for (const a of atts || []) {
      if (a.kind !== 'image') continue;
      const ext = (a.name.split('.').pop() || '').toLowerCase(); const mime = IMAGE[ext] || (/^image\/(png|jpeg|gif|webp)$/.test(a.type) ? a.type : null);
      let st; try { st = fs.statSync(full(a.path)); } catch { r.notes[a.path] = 'no longer in the vault'; continue; }
      if (!mime) { r.notes[a.path] = 'a picture the host can’t show (PNG, JPEG, GIF and WebP it can)'; continue; }
      if (st.size > IMAGE_MAX) { r.notes[a.path] = `${fmtKB(st.size)} is more than the host can show (5 MB); a window of yours can shrink it`; continue; }
      r.images.push(fs.readFileSync(full(a.path)).toString('base64')); r.imageTypes.push(mime);
    }
    return r;
  }
  /** The words her model reads about a message's attachments (her Atelier's attachmentBlock). */
  function block(atts, notes = {}) {
    if (!atts || !atts.length) return '';
    let budget = 16000; const lines = [`[Attached: ${atts.length} file${atts.length > 1 ? 's' : ''}, saved in the vault]`];
    for (const a of atts) {
      const head = `- ${a.path} (${a.kind === 'pdf' ? 'PDF' : a.type || a.kind}, ${fmtKB(a.size)})`;
      if (a.kind === 'text' && a.text != null) {
        const take = Math.min(a.text.length, Math.max(0, Math.min(8000, budget))); budget -= take;
        lines.push(head + (take < a.text.length ? `: first ${take} of ${a.text.length} characters below; use read for the rest` : ':'));
        if (take) lines.push('```' + (a.name.split('.').pop() || '') + '\n' + a.text.slice(0, take) + '\n```');
      } else if (a.kind === 'image') lines.push(head + (notes[a.path] ? `: image (${notes[a.path]})` : ': attached as an image you can see'));
      else if (a.kind === 'pdf') lines.push(head + ': PDF (its text isn’t read on the host yet; it’s saved there for a window of yours)');
      else lines.push(head + ': binary file');
    }
    return '\n\n' + lines.join('\n');
  }
  return { save, images, block, FILE_MAX, FILES_MAX };
}

module.exports = { createAttach, isText, FILE_MAX };
