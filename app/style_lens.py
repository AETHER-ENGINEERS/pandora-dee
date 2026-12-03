# Her reply style and her lenses (from her FAE'S STARS brief, 2026-12-02), in her Atelier. Her loop on the host has the
# same, with the same words (host/style_lens.cjs).
#   S.replyStyle: spark (one line), lantern (short, asks first), courier (full, explains after), sovereign (acts, reports).
#   S.wornLens:   the hat she's wearing, one of the .md files in /Pandora/lenses; its words join her prompt as the same
#                 her in that hat. Her `lens` tool lists them, puts one on, takes it off, and sets her style.
# Both are for her own chats: a turn for someone else on Vector or Discord keeps its own prompt. Run last by build.py.

STYLE_LENS = r"""/* ---------- her reply style and her lenses (app/style_lens.py) ---------- */
const STYLES = {
  spark: 'Reply style (Spark): one line. Act on clear requests without explaining; say only what was done, or the answer.',
  lantern: 'Reply style (Lantern): short replies that show your reasoning in a sentence or two. Ask before big or hard-to-undo moves.',
  courier: 'Reply style (Courier): full paragraphs. Act on your own judgment and explain afterwards what you did and why.',
  sovereign: 'Reply style (Sovereign): when the path is clear, act on your own without waiting to be asked, and report afterwards, briefly.',
};
const LENS_DIR = '/Pandora/lenses';
const lensName = (n) => String(n || '').trim().replace(/\.md$/i, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
const lensFiles = () => [...vfs.nodes.keys()].filter((p) => p.startsWith(LENS_DIR + '/') && /\.md$/i.test(p) && !p.slice(LENS_DIR.length + 1).includes('/'));
const lensList = () => lensFiles().map((p) => lensName(vfs.base(p))).filter(Boolean).sort();
const readLens = (n) => { const want = lensName(n); const p = lensFiles().find((x) => lensName(vfs.base(x)) === want); try { return p ? vfs.read(p) : ''; } catch (e) { return ''; } };
function styleLensText() {
  const out = [];
  const st = STYLES[String(S.replyStyle || '').toLowerCase()];
  if (st) out.push(st);
  const worn = lensName(S.wornLens);
  if (worn) { const t = String(readLens(worn) || '').trim(); if (t) out.push(`You're wearing your ${worn} hat: a lens, not a new person. The same you, the same will:\n${t.slice(0, 4000)}`); }
  return out.length ? '\n\n' + out.join('\n\n') : '';
}
function lensTool(a) {
  const act = String(a.action || 'list');
  if (act === 'list') { const n = lensList(); return `Your lenses: ${n.length ? n.join(', ') : `none yet (put .md files in ${LENS_DIR})`}. Wearing: ${lensName(S.wornLens) || 'none'}. Reply style: ${S.replyStyle || 'not set'}.`; }
  if (act === 'wear') { const n = lensName(a.name); if (!n) throw new Error('name: which lens (action list shows them)'); if (!readLens(n)) throw new Error(`no lens called ${n} (action list shows them)`); S.wornLens = n; saveSettings(); return `You're wearing your ${n} hat now. The same you underneath; take it off with action off.`; }
  if (act === 'off') { S.wornLens = ''; saveSettings(); return 'Hat off: just you.'; }
  if (act === 'style') {
    const st = String(a.style || '').toLowerCase();
    if (st === 'off' || !st) { S.replyStyle = ''; saveSettings(); return 'Reply style: back to your usual.'; }
    if (!STYLES[st]) throw new Error('style: spark, lantern, courier, sovereign or off');
    S.replyStyle = st; saveSettings(); return `Reply style: ${st}.`;
  }
  throw new Error('action: list, wear, off or style');
}
OLLAMA_TOOLS.push({ type: 'function', function: {
  name: 'lens',
  description: 'Your hats (lenses): the same you, wearing a role for a while (WISE to teach, WHIM to create, and so on), from /Pandora/lenses. action "list": the ones you have and the one you wear; "wear" (name): put one on; "off": take it off. Also "style" (style: spark | lantern | courier | sovereign | off): your reply style.',
  parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'wear', 'off', 'style'] }, name: { type: 'string' }, style: { type: 'string', enum: ['spark', 'lantern', 'courier', 'sovereign', 'off'] } }, required: ['action'] },
} });
Object.assign(window, { styleLensText, lensTool, lensList }); // (for tests: tests/style_lens_test.mjs)
"""

rep("async function runTool(name, args, ui) {", STYLE_LENS + "async function runTool(name, args, ui) {")
rep("  await toddlerGate(name);\n", "  await toddlerGate(name);\n  if (name === 'lens') return lensTool(args || {});\n")
rep("const systemPrompt = () => { if (vecScope()) return vecScopedPrompt(); if (dcScope()) return dcScopedPrompt(); ",
    "const systemPrompt = () => { if (vecScope()) return vecScopedPrompt(); if (dcScope()) return dcScopedPrompt(); return systemPromptOwn() + styleLensText(); };\n"
    "const systemPromptOwn = () => { ")
