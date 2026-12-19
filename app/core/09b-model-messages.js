function buildApiMessages() {
  const c = lastCompaction(), from = c ? c.keepFrom : 0;
  const out = [{ role: 'system', content: systemPrompt() + compactNotesBlock() }];
  // the arguments of each tool call, so a result whose call asked for full=true is sent whole
  const callArgs = new Map(); for (const m of cur.messages.slice(from)) for (const t of m.tool_calls || []) if (t._id) callArgs.set(t._id, t.function?.arguments);
  for (const m of cur.messages.slice(from)) {
    if (m.role === 'compaction') continue;
    if (m.role === 'assistant' && m._error && !m.content && !m.tool_calls) continue;
    const o = { role: m.role, content: m.role === 'user' && m.ts && S.stampOn !== false ? `[${fmtStamp(m.ts)}] ${m.content || ''}` : (m.content || '') };
    if (m.tool_calls) o.tool_calls = m.tool_calls.map(t => ({ function: t.function }));
    if (m.role === 'tool') {
      o.tool_name = m.tool_name;
      // results kept from before the 5 KB rule go to the model as their beginning and end too; the branch keeps them whole
      if (typeof resultCap === 'function') { let a = callArgs.get(m._for); if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } } o.content = resultCap(m.tool_name, a || {}, o.content); }
    }
    if (m.images?.length && !cur._noImages) { if (visionOn() && m._vdesc) o.content = (o.content ? o.content + '\n\n' : '') + visionNote(m); else o.images = m.images; }
    out.push(o);
  }
  return relFillMsgs(pairToolNames(out));
}
// What's sent: a tool call without a name is left out (its result becomes a note), every result names its tool, and a
// result with no call before it becomes a note. Calls and results pair in order, as Ollama pairs them.
function pairToolNames(msgs) {
  const out = []; let pending = [];
  const note = (name, content) => ({ role: 'user', content: `[Result of ${name || 'a tool'}]\n${content ?? ''}` });
  for (const m of msgs) {
    if (m.role === 'tool') {
      const p = pending.shift();
      if (!p || !p.name) { out.push(note(m.tool_name, m.content)); continue; }
      out.push({ ...m, tool_name: m.tool_name || p.name });
      continue;
    }
    pending = [];
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const named = m.tool_calls.filter(t => String(t?.function?.name || '').trim());
      pending = m.tool_calls.map(t => ({ name: String(t?.function?.name || '').trim() }));
      const o = { ...m }; if (named.length) o.tool_calls = named; else delete o.tool_calls;
      out.push(o); continue;
    }
    out.push(m);
  }
  return out;
}
// Who a message in her chat is from, by name (her Partner's note, 2026-12-11): never "USER", and not a bare
// "TO ME" either, which in a group channel would say every message was to her. The bridges set m.speaker; older
// bridge messages carry the name in their header; turns the app starts say so; anything else is {{PARTNER_NAME}} typing.
function speakerOf(m) {
  if (m.speaker) return m.speaker;
  const c = String(m.content || '');
  const h = /^\[(Vector|Discord) [^\]\n]*?· from (.+?) \((?:user id |npub|bridged|unknown)/.exec(c);
  if (h) return `${h[2]} (on ${h[1]})`;
  if (m._hb) return 'Heartbeat check (the app)';
  if (m._look) return 'The app (images I asked to see)';
  if (/^✦ Curiosity/.test(m.display || '')) return 'Curiosity wake-up (the app)';
  if (/^\[Result of /.test(c)) return 'A tool result';
  if (/^\[webxdc app /.test(c)) return 'A webxdc app (the app)';
  return '{{PARTNER_NAME}}';
}
const MY_LABEL = 'Pandora Dee (me)';
function transcriptOf(msgs) {
  return msgs.map(m => {
    if (m.role === 'user') return `${speakerOf(m)}: ${tidyOldHeader(m.display || m.content)}`;
    if (m.role === 'assistant') {
      let s = m.content ? `${MY_LABEL}: ${m.content}` : '';
      for (const t of m.tool_calls || []) s += `\nI called ${t.function.name} ${JSON.stringify(t.function.arguments).slice(0, 700)}`;
      if (m._error) s += `\n(ERROR: ${m._error})`;
      return s.trim();
    }
    if (m.role === 'tool') { const c = String(m.content || ''); return `MY TOOL RESULT ${m.tool_name}${m._err ? ' (error)' : ''}: ${c.length > 1600 ? c.slice(0, 1000) + ' … ' + c.slice(-500) : c}`; }
    return '';
  }).filter(Boolean).join('\n\n');
}
