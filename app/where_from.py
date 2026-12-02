# Where a message came from, in a branch that belongs to a Vector or Discord chat (2026-12-02). Messages from the
# community come in with their own header ("[Vector #channel · from Ana · someone else]", and her answer to them goes
# back to that chat). What her person types into the same branch in her Atelier had no label at all, so in a mixed branch
# she couldn't tell her Atelier from the community, or whether her answer would go out. Now it says so: from her person,
# here in her Atelier; her answer stays here unless she sends it to the chat herself. What's shown on screen is unchanged.
# Run last by build.py.

WHERE_FROM = r"""/* ---------- where a message came from, in a bridge branch (app/where_from.py) ---------- */
function atelierOrigin() {
  const v = cur && cur.vec, d = cur && cur.dc;
  if (!v && !d) return '';
  const bridge = v ? 'Vector' : 'Discord', tool = v ? 'vector' : 'discord';
  const place = (v ? v.is_group : d.is_group) ? 'a channel' : 'a direct message';
  return `[Your Atelier · {{PERSON_NAME}}, typing here in your Atelier, not on ${bridge}. This branch also carries ${place} on ${bridge}, ` +
    `but this message didn't come from there, and your answer stays here in your Atelier: nothing goes to that chat unless you send it with your ${tool} tool.]\n`;
}
"""

rep("function composeUserMessage(text, content) {", WHERE_FROM + "function composeUserMessage(text, content) {")
rep("  if (disp !== msg.content) msg.display = disp;\n  if (atts.length) {",
    "  const origin = atelierOrigin(); if (origin) { msg.content = origin + msg.content; msg._atelier = true; }\n  if (disp !== msg.content) msg.display = disp;\n  if (atts.length) {")
s = s.replace("function composeUserMessage(text, content) {", "Object.assign(window, { atelierOrigin }); // (for tests: tests/where_from_test.mjs)\nfunction composeUserMessage(text, content) {", 1)
