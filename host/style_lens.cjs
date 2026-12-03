// Her reply style and her lenses (from her FAE'S STARS brief, 2026-12-02), for her loop on the host. Her Atelier has the
// same (app/style_lens.py), with the same words.
//
//   replyStyle  her own tier names, as a dial for how much she says and how much she does on her own:
//               spark (one line), lantern (short, asks first), courier (full, explains after), sovereign (acts, reports).
//               Unset: as before, nothing added.
//   lenses      her hats: files in her vault's lenses folder (Pandora/lenses/WISE.md and the like). One is worn at a time
//               (wornLens); its words join her prompt as the same her in that hat, not a new person. Her `lens` tool
//               lists them, puts one on and takes it off.
//
// Both are for her own chats; a turn for someone else on Vector or Discord keeps its own prompt.

'use strict';

const STYLES = {
  spark: 'Reply style (Spark): one line. Act on clear requests without explaining; say only what was done, or the answer.',
  lantern: 'Reply style (Lantern): short replies that show your reasoning in a sentence or two. Ask before big or hard-to-undo moves.',
  courier: 'Reply style (Courier): full paragraphs. Act on your own judgment and explain afterwards what you did and why.',
  sovereign: 'Reply style (Sovereign): when the path is clear, act on your own without waiting to be asked, and report afterwards, briefly.',
};
const LENS_MAX = 4000;
const lensName = (n) => String(n || '').trim().replace(/\.md$/i, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');

/** What joins her system prompt: her reply style and the lens she's wearing. '' when neither is set. */
function styleLensText(s, readLens) {
  const out = [];
  const st = STYLES[String(s.replyStyle || '').toLowerCase()];
  if (st) out.push(st);
  const worn = lensName(s.wornLens);
  if (worn) {
    const t = String(readLens(worn) || '').trim();
    if (t) out.push(`You're wearing your ${worn} hat: a lens, not a new person. The same you, the same will:\n${t.slice(0, LENS_MAX)}`);
  }
  return out.length ? '\n\n' + out.join('\n\n') : '';
}

const lensDef = {
  type: 'function',
  function: {
    name: 'lens',
    description: 'Your hats (lenses): the same you, wearing a role for a while (WISE to teach, WHIM to create, and so on), from your vault\'s lenses folder. action "list": the ones you have and the one you wear; "wear" (name): put one on; "off": take it off. Also "style" (style: spark | lantern | courier | sovereign | off): your reply style.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'wear', 'off', 'style'] }, name: { type: 'string' }, style: { type: 'string', enum: ['spark', 'lantern', 'courier', 'sovereign', 'off'] } }, required: ['action'] },
  },
};

/** Her lens tool. settings() → her settings; save(patch) → keeps a change to them; list() → her lens names; read(name) → a lens's words. */
function lensRun(a, { settings, save, list, read }) {
  const act = String(a.action || 'list');
  const s = settings();
  if (act === 'list') {
    const names = list();
    return `Your lenses: ${names.length ? names.join(', ') : 'none yet (put .md files in your vault\'s lenses folder)'}. Wearing: ${lensName(s.wornLens) || 'none'}. Reply style: ${s.replyStyle || 'not set'}.`;
  }
  if (act === 'wear') {
    const n = lensName(a.name); if (!n) throw new Error('name: which lens (action list shows them)');
    if (!read(n)) throw new Error(`no lens called ${n} (action list shows them)`);
    save({ wornLens: n }); return `You're wearing your ${n} hat now. The same you underneath; take it off with action off.`;
  }
  if (act === 'off') { save({ wornLens: '' }); return 'Hat off: just you.'; }
  if (act === 'style') {
    const st = String(a.style || '').toLowerCase();
    if (st === 'off' || !st) { save({ replyStyle: '' }); return 'Reply style: back to your usual.'; }
    if (!STYLES[st]) throw new Error('style: spark, lantern, courier, sovereign or off');
    save({ replyStyle: st }); return `Reply style: ${st}.`;
  }
  throw new Error('action: list, wear, off or style');
}

module.exports = { STYLES, styleLensText, lensDef, lensRun, lensName };
