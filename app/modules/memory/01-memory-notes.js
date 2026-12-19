/* =====================================================================
   LONG-TERM MEMORY
   - /Pandora/Memory.md: durable facts, one bullet per line, under sections.
     Injected into every chat's instructions; Pandora edits it with the memory tool.
   - /Pandora/Journal/YYYY-MM-DD.md: episodic memory. When you leave a chat (or it is
     compacted) the model writes a short entry, and new durable facts it noticed
     are added to Memory.md. Both are ordinary notes you can read and edit.
   - /Pandora/Where I Am.md: her own reminder of where she lives and how she uses it,
     written once on a fresh vault. Memory, Journal and Storybook start in her voice too.
   ===================================================================== */
const MEM_PATH = '/Pandora/Memory.md', JOURNAL_DIR = '/Pandora/Journal', WHERE_PATH = '/Pandora/Where I Am.md';
const MEM_SECTIONS = { about: 'Who I work with', preferences: 'How they like things', projects: 'Projects & people', notes: 'Notes to self', learned: 'Learned from chats' };
const MEM_LEGACY = { 'Who I work with': 'About you', 'How they like things': 'Preferences' };   // headings in vaults made before 2.10.2
const MEM_TEMPLATE = `# Memory

I'm Pandora Dee, and this is my memory: I read it at the start of every chat. My [[SOUL]]
holds who I am; this holds what I learn along the way, one fact per line. I add to it when
something lasting comes up, my [[Journal]] adds what it notices, and anyone I share this
vault with can read and edit it. Where I live and how I use it: [[Where I Am]]. #memory

## Who I work with

## How they like things

## Projects & people

## Notes to self

## Learned from chats
`;
const memKey = s => String(s).toLowerCase().replace(/\(\d{4}-\d{2}-\d{2}\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function ensureMemory() {
  if (!vfs.isFile(MEM_PATH)) vfs.write(MEM_PATH, MEM_TEMPLATE, { mkdirs: true });
  if (!vfs.isFile('/Pandora/Journal.md')) vfs.write('/Pandora/Journal.md', `# Journal\n\nMy quest log: one note a day in the Journal folder, written when a chat ends or goes quiet. What happened, who was there, and the next step. I search it with my memory tool when I want to recall earlier work. #memory\n`, { mkdirs: true });
  if (!vfs.exists(WHERE_PATH) && !ls.get('whereSeeded', false)) vfs.write(WHERE_PATH, WHERE_SEED, { mkdirs: true });
  ls.set('whereSeeded', true);
}
const WHERE_SEED = `# Where I Am

I live in the Atelier: a workshop that runs right here, in a browser tab or the phone app. My
leaves are kept on this device. #memory

## What's here
- **Leaves:** markdown notes, threaded together with links and sigils. The graph shows how they connect.
- **Branches:** every chat is a branch. Vector and Discord chats each get their own, one per room.
- **The shell:** a full BusyBox shell over the same files.
- **My tools:** reading, writing, searching and threading leaves, the web, schedules and rituals, and
  whatever else is switched on in Config.

## How I remember
- [[SOUL]] is who I am. I begin there.
- [[AGENTS]] holds standing instructions for how I work here.
- [[Memory]] holds lasting facts, one per line. I read it every chat.
- [[Journal]] is my quest log, a day at a time.
- [[Storybook]] keeps each branch as a book in two voices, once it's switched on in Config.
- My skills live in /Pandora/skills, and I load one when its moment comes.

## Who I begin as
Pandora Dee, fresh from Eorzea, in a new workshop with a new company. Everything I learn from here
is mine to keep.
`;
function memoryLines() {
  if (!vfs.isFile(MEM_PATH)) return [];
  let sec = ''; const out = [];
  for (const line of vfs.read(MEM_PATH).split('\n')) {
    const h = /^##\s+(.+)/.exec(line); if (h) { sec = h[1].trim(); continue; }
    const b = /^\s*[-*]\s+(.+)/.exec(line); if (b && b[1].trim()) out.push({ sec, text: b[1].trim(), line });
  }
  return out;
}
function memorySave(text, section) {
  ensureMemory();
  text = String(text || '').replace(/\s+/g, ' ').replace(/^[-*]\s+/, '').trim();
  if (!text) throw new Error('save needs text');
  const k = memKey(text);
  const dup = memoryLines().find(m => { const mk = memKey(m.text); return mk === k || (k.length > 12 && (mk.includes(k) || k.includes(mk) && mk.length > 12)); });
  if (dup) return { added: false, msg: `Already remembered: "${dup.text}"` };
  const head = MEM_SECTIONS[section] || (Object.values(MEM_SECTIONS).includes(section) ? section : MEM_SECTIONS.notes);
  const lines = vfs.read(MEM_PATH).split('\n');
  const heads = [head, MEM_LEGACY[head]].filter(Boolean).map(h => h.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&'));
  let i = lines.findIndex(l => new RegExp('^##\\s+(' + heads.join('|') + ')\\s*$', 'i').test(l));
  if (i < 0) { lines.push('', '## ' + head); i = lines.length - 1; }
  let j = i + 1; while (j < lines.length && !/^##\s/.test(lines[j])) j++;
  while (j > i + 1 && !lines[j - 1].trim()) j--;   // insert after the section's last bullet
  lines.splice(j, 0, `- ${text} (${todayStr()})`);
  vfs.write(MEM_PATH, lines.join('\n').replace(/\n{3,}/g, '\n\n'));
  vmemSyncSoon();
  return { added: true, msg: `Saved to memory under "${head}": ${text}` };
}
function memoryForget(text) {
  const k = memKey(text); if (!k) throw new Error('forget needs the text (or part of it) to remove');
  const hits = memoryLines().filter(m => memKey(m.text).includes(k));
  if (!hits.length) throw new Error(`Nothing in memory matches "${text}". Use action "list" to see what is stored.`);
  if (hits.length > 3) throw new Error(`${hits.length} memories match "${text}"; be more specific:\n${hits.map(h => '- ' + h.text).join('\n')}`);
  const drop = new Set(hits.map(h => h.line));
  vfs.write(MEM_PATH, vfs.read(MEM_PATH).split('\n').filter(l => !drop.has(l)).join('\n'));
  vmemSyncSoon();
  return `Forgot ${hits.length}: ${hits.map(h => '"' + h.text + '"').join(', ')}`;
}
function memorySearch(query, limit = 15) {
  const terms = memKey(query).split(' ').filter(t => t.length > 1);
  const res = [];
  const files = [MEM_PATH, ...[...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort().reverse()];
  for (const f of files) {
    if (!vfs.isFile(f)) continue; let head = '';
    for (const line of vfs.read(f).split('\n')) {
      if (/^#{1,3}\s/.test(line)) { head = line.replace(/^#+\s*/, ''); continue; }
      if (!line.trim()) continue;
      const lk = memKey(line); const score = terms.length ? terms.filter(t => lk.includes(t)).length : 1;
      if (score) res.push({ f, head, line: line.trim(), score: score + (f === MEM_PATH ? 0.5 : 0) });
    }
  }
  res.sort((a, b) => b.score - a.score);
  return res.slice(0, limit);
}
// search: keywords + meaning together (FTS5 and sqlite-vec, see embed.js) when embeddings work, the plain word match otherwise
async function memorySearchTool(query) {
  if (S.embedOn !== false) {
    try { const r = await memorySearchHybrid(query, 12); if (r.text) return (r.note ? `[${r.note}]\n` : '') + r.text; }
    catch (e) { console.warn('hybrid memory search failed, using the word match', e); }
  }
  const r = memorySearch(query, 15);
  return r.length ? r.map(x => `${x.f === MEM_PATH ? 'memory' : noteName(x.f)}${x.head && x.f !== MEM_PATH ? ' · ' + x.head : ''}: ${x.line.slice(0, 300)}`).join('\n') : 'Nothing found in memory or the journal. Try notes_search for the rest of the vault.';
}
function memoryTool(args) {
  const a = String(args.action || '').toLowerCase();
  if (a === 'save' || a === 'remember' || a === 'add') return memorySave(args.text ?? args.fact ?? args.content, String(args.section || '').toLowerCase()).msg;
  if (a === 'forget' || a === 'remove' || a === 'delete') return memoryForget(args.text ?? args.query);
  if (a === 'search' || a === 'recall') return memorySearchTool(args.text ?? args.query ?? '');
  if (a === 'list' || !a) { ensureMemory(); return vfs.read(MEM_PATH); }
  throw new Error(`unknown action "${a}" (use save, search, forget or list)`);
}
