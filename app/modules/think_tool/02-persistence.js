/* ---------------------------------------------------------------------
   Persistence: trees survive a restart; episodes and step tuples are appended for later learning.
   --------------------------------------------------------------------- */
function thSave(tree) { try { vfs.write(`${TH.dir}/trees/${tree.id}.json`, JSON.stringify(tree), { mkdirs: true }); } catch {} }
function thLoad(id) {
  if (TH.trees.has(id)) return TH.trees.get(id);
  try { const t = JSON.parse(vfs.read(`${TH.dir}/trees/${id}.json`)); TH.trees.set(id, t); return t; } catch { return null; }
}
function thAppend(path, line, keep = 400) {
  try {
    let old = ''; try { old = vfs.read(path); } catch {}
    let lines = old ? old.split('\n').filter(Boolean) : []; lines.push(line); if (lines.length > keep) lines = lines.slice(-keep);
    vfs.write(path, lines.join('\n') + '\n', { mkdirs: true });
  } catch {}
}
function thGet(a) {
  const id = a.tree || TH.last; if (!id) throw new Error('no tree yet: use start first');
  const t = thLoad(id); if (!t) throw new Error(`no tree called ${id}`); return t;
}
function thAppendMany(path, lines, keep) {
  try {
    let old = ''; try { old = vfs.read(path); } catch {}
    let all = old ? old.split('\n').filter(Boolean) : []; all.push(...lines); if (all.length > keep) all = all.slice(-keep);
    vfs.write(path, all.join('\n') + '\n', { mkdirs: true });
  } catch {}
}
function thLogStep(tree, d) { tree.steps.push({ s: thFeatures(tree), a: d.action === 'stop' ? 'stop' : d.action, node: d.node ?? null }); if (tree.steps.length > 400) tree.steps.shift(); }

