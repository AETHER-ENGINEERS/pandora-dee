/* ---------- the embeddings tool ---------- */
async function embeddingsTool(args) {
  const a = String(args.action || 'status').toLowerCase();
  const colls = args.collection ? String(args.collection).split(/\s*,\s*/).filter(Boolean) : null;   // null = every collection
  if (S.embedOn === false && a !== 'status') throw new Error('Embeddings are switched off (Config → Embeddings).');
  if (a === 'status') {
    const s = await vmemStatus();
    return `sqlite-vec ${s.vec} on SQLite ${s.sqlite}. Embedding model: ${s.model}${s.dim ? ` (${s.dim} numbers per text)` : ' (nothing embedded yet)'} via ${s.host}.\n` +
      (s.collections.length ? s.collections.map(c => `- ${c.name}: ${c.chunks} texts, ${c.embedded} embedded`).join('\n') : 'The index is empty.') + (s.error ? `\nLast problem: ${s.error}` : '');
  }
  if (a === 'search' || a === 'find' || a === 'query') {
    const q = args.query ?? args.text; if (!q) throw new Error('search needs a query');
    const mode = ['hybrid', 'semantic', 'keyword'].includes(args.mode) ? args.mode : 'hybrid';
    const r = await vmemSearch(q, { colls, k: Math.max(1, Math.min(30, +args.k || +args.limit || 8)), mode });
    if (!r.hits.length) return `Nothing found${colls ? ' in ' + colls.join(', ') : ''}${r.note ? ` (${r.note})` : ''}. Use the index action to embed the vault's notes first, or add text with the add action.`;
    return (r.note ? `[${r.note}]\n` : '') + r.hits.map((h, i) => `${i + 1}. [${h.coll}${h.src && h.coll !== 'memory' ? ' · ' + (h.coll === 'notes' || h.coll === 'journal' ? noteName(h.src) : h.src) : ''}${h.head && h.coll === 'notes' ? ' › ' + h.head : ''}] ${h.text.replace(/\s+/g, ' ').slice(0, 400)}  (id ${h.id}${h.distance !== null ? `, similarity ${(1 - h.distance).toFixed(2)}` : ''}${h.kw ? ', keyword match' : ''})`).join('\n');
  }
  if (a === 'add' || a === 'store' || a === 'save') {
    const coll = String(args.collection || '').trim(); if (!coll) throw new Error('add needs a collection name');
    if (VMEM_AUTO.includes(coll) || coll === 'notes') throw new Error(`"${coll}" is filled automatically from the vault; pick another collection name (or use the memory tool to remember a fact).`);
    const texts = Array.isArray(args.texts) ? args.texts : [args.text];
    let n = 0, err = ''; for (const t of texts) { if (!String(t || '').trim()) continue; const r = await vmemAdd(coll, t, String(args.source || ''), String(args.head || '')); if (r.added) n++; if (r.error) err = r.error; }
    return `Stored ${n} text${n === 1 ? '' : 's'} in "${coll}".` + (err ? ` Not embedded yet (${err}); keyword search still finds ${n === 1 ? 'it' : 'them'}.` : '');
  }
  if (a === 'index') {
    const path = args.path ? vfs.norm(String(args.path), '/') : '';
    const r = await vmemSync({ notes: true, notesPath: path });
    const s = await vmemStatus(); const n = s.collections.find(c => c.name === 'notes');
    return `Indexed the vault${path ? ' under ' + path : ''}: ${r.added} new, ${r.removed} removed, ${r.embedded} embedded; "notes" holds ${n ? n.chunks : 0} passages.` + (r.error ? ` Problem: ${r.error}` : '');
  }
  if (a === 'remove' || a === 'delete' || a === 'forget') {
    const n = await vmemRemove({ id: args.id ? +args.id : 0, coll: args.collection, src: args.source || args.path });
    return `Removed ${n} text${n === 1 ? '' : 's'}.`;
  }
  if (a === 'compare' || a === 'similar' || a === 'similarity') {
    if (!args.a || !args.b) throw new Error('compare needs texts a and b'); const d = await vmemCompare(String(args.a), String(args.b));
    return `Cosine similarity ${d.toFixed(3)} (1 = same meaning, near 0 = unrelated) using ${embedModel()}.`;
  }
  throw new Error(`unknown action "${a}" (use search, add, index, remove, compare or status)`);
}
