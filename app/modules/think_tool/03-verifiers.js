/* ---------------------------------------------------------------------
   Verifiers. Each returns { kind, tier, score, evidence, veto?, error? }.
   A verifier that CRASHES is recorded as an error, not as a verdict on the thought.
   --------------------------------------------------------------------- */
async function thRunVerifier(v, tree, node) {
  const base = { kind: v.kind, tier: TH_KIND_TIER[v.kind] };
  try {
    if (v.kind === 'code') {
      const r = await runNodeScript({ code: String(v.source), globals: { THOUGHT: node.thought, GOAL: tree.goal, STEPS: thPath(tree, node.id).slice(1, -1).map(p => p.thought) }, timeoutMs: thClamp(v.timeout, 1, 60, 20) * 1000, bridge: false, noNet: true, readOnly: true, via: 'think' });
      const out = r.out.filter(x => x[0] === 'o').map(x => x[1]).join('').trim(), err = r.out.filter(x => x[0] === 'e').map(x => x[1]).join('').trim();
      if (r.code !== 0) return { ...base, score: 0, veto: true, evidence: `exit ${r.code}: ${thCap(err || out || '(no output)', 400)}` };
      const num = parseFloat(out.split('\n').pop()); const partial = Number.isFinite(num) && num >= 0 && num <= 1 && /^\s*[0-9.]+\s*$/.test(out.split('\n').pop());
      if (partial && num < 0.999) return { ...base, score: num, veto: false, evidence: `printed ${num}: ${thCap(out, 300)}` };
      return { ...base, score: 1, evidence: `passed (exit 0)${out ? ': ' + thCap(out, 300) : ''}` };
    }
    if (v.kind === 'shell') {
      const file = `${TH.dir}/tmp/${tree.id}-${node.id}.txt`; vfs.write(file, node.thought, { mkdirs: true });
      const r = await runShellLine(String(v.cmd).split('{file}').join(file), { timeoutMs: thClamp(v.timeout, 1, 120, 30) * 1000 });
      try { vfs.rm(file); } catch {}
      const text = (r.out + r.err).trim();
      if (r.code !== 0) return { ...base, score: 0, veto: true, evidence: `exit ${r.code}: ${thCap(text || '(no output)', 400)}` };
      if (v.expect && !new RegExp(v.expect).test(r.out)) return { ...base, score: 0, veto: true, evidence: `output did not match /${v.expect}/: ${thCap(text, 300)}` };
      return { ...base, score: 1, evidence: `exit 0${text ? ': ' + thCap(text, 300) : ''}` };
    }
    if (v.kind === 'file') {
      const p = vfs.norm(String(v.path)); const there = vfs.isFile(p);
      if (v.exists === false) return there ? { ...base, score: 0, veto: true, evidence: `${p} exists but should not` } : { ...base, score: 1, evidence: `${p} does not exist, as required` };
      if (!there) return { ...base, score: 0, veto: true, evidence: `${p} does not exist` };
      const text = vfs.read(p);
      if (v.contains != null && !text.includes(String(v.contains))) return { ...base, score: 0, veto: true, evidence: `${p} does not contain "${thCap(v.contains, 80)}"` };
      if (v.regex != null && !new RegExp(String(v.regex)).test(text)) return { ...base, score: 0, veto: true, evidence: `${p} does not match /${thCap(v.regex, 80)}/` };
      return { ...base, score: 1, evidence: `${p} exists${v.contains != null ? ' and contains the text' : v.regex != null ? ' and matches' : ''}` };
    }
    if (v.kind === 'decide') {
      const state = thStateText(tree, node), type = v.type === 'score' ? 'score' : 'yesno';
      const o = await decideData({ state, question: v.question, type, options: type === 'score' ? v.options : undefined });
      let s;
      if (type === 'yesno') { const yes = o.answer === true || /^(yes|true|1)$/i.test(String(o.answer)); const conf = Number.isFinite(+o.confidence) ? +o.confidence : null; s = conf == null ? (yes ? 1 : 0) : (yes ? conf : 1 - conf); }
      else { const pr = Object.entries(o.probabilities || {}).map(([k, p]) => [+k, +p]); const n = Math.max(2, (v.options || []).length); s = pr.length ? pr.reduce((a, [i, p]) => a + i * p, 0) / Math.max(1, n - 1) : (+o.result || 0) / Math.max(1, n - 1); }
      s = thClamp(s, 0, 1, 0);
      return { ...base, score: s, evidence: `${type} judged by ${o.model || 'the decision model'}: ${type === 'yesno' ? (o.answer ? 'yes' : 'no') : 'level ' + o.result}${o.confidence != null ? ' (confidence ' + (+o.confidence).toFixed(2) + ')' : ''}` };
    }
    if (v.kind === 'critique') {
      const o = await askOnce(`${thStateText(tree, node)}\n\nRate how well the candidate achieves the goal. Be strict; name the biggest flaw. Reply JSON: {"score": 0-1, "flaw": "..."}`, { json: true, temperature: 0.2, system: 'You are a strict reviewer.' });
      return { ...base, score: thClamp(o.score, 0, 1, 0), evidence: `self-review: ${thCap(o.flaw || 'no flaw named', 300)}` };
    }
    if (v.kind === 'rubric') {
      const items = v.items.slice(0, 12).map(it => typeof it === 'string' ? { kind: 'decide', question: it, type: 'yesno' } : it);
      let num = 0, den = 0, lines = [], veto = false;
      for (const it of items) {
        const r = await thRunVerifier(thValidateVerifier(it, 0), tree, node); const w = thClamp(it.weight, 0.1, 10, 1);
        if (r.error) { lines.push(`? ${thCap(it.question || it.kind, 50)} (could not be checked)`); continue; }
        num += w * r.score; den += w; if (r.veto) veto = true;
        lines.push(`${r.score >= 0.5 ? '✓' : '✗'} ${thCap(it.question || it.kind, 60)} (${r.score.toFixed(2)})`);
      }
      if (!den) return { ...base, error: true, evidence: 'no rubric item could be checked' };
      if (veto) return { ...base, tier: 1, score: 0, veto: true, evidence: lines.join('; ') + ' [a hard check in the rubric failed]' };
      return { ...base, tier: 2, score: num / den, veto: false, evidence: lines.join('; ') };
    }
  } catch (e) { return { ...base, error: true, evidence: `the verifier could not run: ${thCap(e.message, 200)}` }; }
  return { ...base, error: true, evidence: 'unknown verifier' };
}
async function thCheck(tree, id, extra) {
  const node = thNode(tree, id); const out = [];
  for (const v of tree.verifiers) {
    const r = await thRunVerifier(v, tree, node); out.push(r);
    if (r.veto) break;                           // a hard failure ends the checking: nothing a judge says can undo it
  }
  if (extra) out.push({ kind: 'critique', tier: 4, score: extra.score, evidence: `self-rating: ${thCap(extra.reason || 'no reason given', 300)}` });
  if (!out.length) out.push({ kind: 'critique', tier: 4, score: 0.5, evidence: 'no verifier was set and no rating given; neutral placeholder (this line is unchecked)' });
  tree.spent.checks++;
  thAddEvals(tree, id, out);
  return out;
}

