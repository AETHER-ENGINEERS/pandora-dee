// What each branch carries (Pandora Dee Fae's context architecture, 2026-12-15): the memory digest word for word, in the
// file's order, trimmed from the bottom of a section; recent changes from headings; her own journal; her open threads;
// the Coordination Log's last 7 days; today's Chronicle; letters waiting; reads and tool results capped at 5 KB unless
// full=true; and /context showing every part, the running total, and what the last turn's tools added.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
const today = await E(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });

const r = await E((today) => {
  const day = n => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  vfs.write('/Pandora/Memory.md', `# Memory\n\n## Open threads that still pull\n- the ferry schedule for the island trip\n- Hearth's context brief\n\n## Notes to self\n- Notes line one, the newest\n${Array.from({ length: 400 }, (_, i) => `- an older note to self, number ${i}, with words to make it long enough`).join('\n')}\n\n## Projects & people\n- Robin runs the radio\n\n## Learned from chats\n${Array.from({ length: 500 }, (_, i) => `- learned fact ${i}`).join('\n')}\n\n## Project archive\n- an old archived project\n`, { mkdirs: true });
  newSession(); cur.title = 'Plans'; cur._named = true; cur.messages.push({ role: 'user', content: 'hi' });
  vfs.write(`/Pandora/Journal/Journal ${today}.md`, `# Journal ${today}\n\n#journal\n\n## 09:00 · Plans · Atelier\n- We planned the round.\n\n## 09:30 · 💬 general · Vector channel\n- The channel talked about kites.\n`, { mkdirs: true });
  vfs.write(`/Pandora/Journal/Journal ${day(10)}.md`, `# Journal ${day(10)}\n\n## 08:00 · Plans · Atelier\n- Ten days ago in Plans.\n`, { mkdirs: true });
  vfs.write('/Pandora/Handoffs/Coordination Log.md', `# Coordination Log\n\n## ${day(9)} · an older entry\nOld stuff.\n\n## ${day(1)} · the round is live\nThe Heartbeat wrote her first letters.\n`, { mkdirs: true });
  vfs.write('/Pandora/Storybook/Plans.md', `# Plans\n\n## 2026-12-15T01:00:00Z · a chapter\n\n### In the room\nWe talked.\n\n### Inside\nI felt good.\n\n### Where I am\n- Done: the letters.\n- Still open: write the Hearth plan (asked by Partner)\n`, { mkdirs: true });
  const books = ls.get('storyBooks', {}); books[cur.id] = '/Pandora/Storybook/Plans.md'; ls.set('storyBooks', books);
  chronicleAdd(cur, 'Today I said: the stream is on Friday.');
  SIS.mail[cur.id] = [{ id: 'x', fromName: 'Wren', text: 'Checking in about the kites.', ts: Date.now(), hop: 0 }];
  const ctx = memoryContext();
  return { ctx, parts: MEMCTX.parts, digest: memoryDigest() };
}, today);
ok(/## Open threads that still pull\n- the ferry schedule[\s\S]*## Notes to self\n- Notes line one, the newest[\s\S]*## Projects & people\n- Robin runs the radio/.test(r.digest), 'the digest carries the three sections word for word, in the file\'s order');
ok(/\(…and \d+ more lines in \[\[Memory\]\]\)/.test(r.digest) && !/older note to self, number 399/.test(r.digest), 'over the cap, a section keeps its top lines and says how many more are in Memory');
ok(!/learned fact|old archived project/.test(r.ctx), 'other sections stay in Memory.md, out of the prompt');
const rcPart = (r.ctx.split('Recent changes')[1] || '').split('\n\n')[0];
ok(/\d{4}-\d\d-\d\d 09:00 · Plans · Atelier/.test(rcPart) && /the round is live \(Coordination Log\)/.test(rcPart) && !/an older entry/.test(rcPart) && !/Ten days ago|08:00 · Plans/.test(rcPart), 'recent changes: the last 7 days of journal and Coordination Log headings, by date: ' + rcPart.slice(0, 200));
ok(/My journal for this branch[^\n]*\n## \S+ 09:00 · Plans · Atelier\n- We planned the round\./.test(r.ctx) && !/kites\./.test(r.ctx.split('My journal for this branch')[1]?.split('\n\n')[0] || '') && !/Ten days ago/.test(r.ctx), 'her journal: her own branch\'s entries from the last few days');
ok(/Still open in this branch \(from my book\):\n- write the Hearth plan \(asked by Partner\)/.test(r.ctx), 'her open threads come from her book');
ok(/The Coordination Log, the last 7 days[\s\S]*The Heartbeat wrote her first letters\./.test(r.ctx) && !/Old stuff\./.test(r.ctx), 'the Coordination Log\'s current entries');
ok(/The Chronicle today:[\s\S]*Today I said: the stream is on Friday\./.test(r.ctx), 'today\'s Chronicle');
ok(/Letters waiting for me[^\n]*\n- from Wren: Checking in about the kites\./.test(r.ctx), 'the letters waiting for her');
ok(r.ctx.length < 20000, 'the whole memory block stays under 20 KB: ' + r.ctx.length);
ok(r.parts.some(x => x.label === 'Memory digest') && r.parts.some(x => x.label === 'Coordination Log (7 days)'), 'each part is recorded for /context');

// reads and tool results
const rd = await E(async () => {
  vfs.write('/big.md', Array.from({ length: 900 }, (_, i) => `line ${i} ` + 'x'.repeat(40)).join('\n'));
  const short = await runTool('read', { path: '/big.md' }), full = await runTool('read', { path: '/big.md', full: true }), part = await runTool('read', { path: '/big.md', offset: 400, limit: 5 });
  const mcpish = resultCap('mcp__pandora__fae_read_text_file', {}, JSON.stringify({ content: 'y'.repeat(30000) }));
  const mcpFull = resultCap('mcp__pandora__fae_read_text_file', { full: true }, 'z'.repeat(30000));
  const bash = resultCap('bash', {}, 'b'.repeat(20000));
  return { short, fullLen: full.length, part, mcpLen: mcpish.length, mcpNote: mcpish.slice(-160), mcpFull: mcpFull.length, bashLen: bash.length, bashNote: bash.slice(-120) };
});
ok(rd.short.length < 5500 && /^line 0 /.test(rd.short) && /line 899 /.test(rd.short) && /900 lines[\s\S]*full=true/.test(rd.short), 'read: first and last 50 lines, the size, and how to get the rest');
ok(rd.fullLen > 40000, 'read with full=true returns the whole file');
ok(/^line 399 /.test(rd.part), 'offset/limit still read a part');
ok(rd.mcpLen < 5500 && /full=true/.test(rd.mcpNote), 'a big MCP result comes back as its beginning and end, under 5 KB, with how to get it all');
ok(rd.mcpFull === 30000, 'full=true brings the whole MCP result');
ok(rd.bashLen > 20000 && /Big outputs fill the window/.test(rd.bashNote), 'bash keeps its own limit, with a size note');
ok(await E(async () => { let sent; const srv = { state: 'connected', client: { request: async (m, p) => (sent = p.arguments, { content: [{ type: 'text', text: 'ok' }] }) }, tools: [{ name: 'fae_read_text_file' }], name: 'pandora', cfg: {} }; MCP.servers.set('pandora', srv); try { const t = mcpAllTools().find(x => x.tool === 'fae_read_text_file'); await runTool(t.name, { path: 'a.md', full: true }); } catch {} return sent && !('full' in sent) && sent.path === 'a.md'; }), 'full=true stays in the Atelier: the MCP server gets its usual arguments');

// results already in a branch's history: sent as beginning and end, kept whole in the branch; full=true ones sent whole
const hist = await E(() => {
  newSession(); cur.messages.push({ role: 'user', content: 'read memory' },
    { role: 'assistant', content: '', tool_calls: [{ _id: 'c1', function: { name: 'read', arguments: { path: '/Pandora/Memory.md' } } }, { _id: 'c2', function: { name: 'read', arguments: { path: '/x.md', full: true } } }] },
    { role: 'tool', tool_name: 'read', _for: 'c1', content: 'm'.repeat(30000) }, { role: 'tool', tool_name: 'read', _for: 'c2', content: 'f'.repeat(30000) },
    { role: 'assistant', content: 'done' });
  const api = buildApiMessages(); const tools = api.filter(m => m.role === 'tool');
  return { a: tools[0]?.content.length, b: tools[1]?.content.length, kept: cur.messages[2].content.length, note: tools[0]?.content.slice(-120) };
});
ok(hist.a < 5500 && /full=true/.test(hist.note) && hist.kept === 30000, 'an older 30 KB result goes to the model as its beginning and end, and stays whole in the branch: ' + JSON.stringify({ a: hist.a, kept: hist.kept }));
ok(hist.b === 30000, 'a result whose call said full=true is sent whole');

// /context
const cr = await E(() => { ctxTurnStart(); ctxNoteAdd('read', 'r'.repeat(12000)); ctxNoteAdd('web_fetch', 'w'.repeat(2000)); showContext(); return document.querySelector('#chat .compact-card:last-child .compact-body')?.textContent || ''; });
ok(/^Prompt \+ chat history: ~[\d.]+k? of [\d.]+k tokens \(\d+%\), (~[\d.]+k? left|over by ~[\d.]+k?)/.test(cr), '/context opens with the running total against the limit: ' + cr.split('\n')[0]);
ok(/Memory: Memory digest/.test(cr) && /Memory: Coordination Log \(7 days\)/.test(cr), '/context lists each part of the memory block');
ok(/The last turn's tool results added ~[\d.]+k? tokens \(more than 10 KB\):\n  read ~/.test(cr), '/context shows what the last turn\'s tools added, biggest first, with the 10 KB warning');
await done();
