/* ---------------------------------------------------------------------
   Problem typing (best effort): the decision model if it is on, otherwise a few cheap word cues.
   --------------------------------------------------------------------- */
async function thTypeOf(goal) {
  const g = String(goal || '');
  if (typeof S !== 'undefined' && S.ollayaOn && S.ollayaModel && typeof decideData === 'function') {
    try { const o = await Promise.race([decideData({ state: g.slice(0, 1500), question: 'What kind of problem is this?', type: 'choice', options: TH.typeList }), new Promise((_, rj) => setTimeout(() => rj(new Error('slow')), 8000))]); if (o && o.choice) return String(o.choice); } catch {}
  }
  const t = g.toLowerCase();
  if (/\b(code|function|script|bug|test|compile|regex|python|javascript)\b/.test(t)) return 'code';
  if (/\b(note|vault|link|tag|folder)\b/.test(t)) return 'vault lookup';
  if (/\b(sum|calculate|equation|how many|prove|\d+\s*[-+*/]\s*\d+)\b/.test(t)) return 'math';
  if (/\b(plan|schedule|steps|roadmap)\b/.test(t)) return 'planning';
  if (/\b(ssh|phone|text|call|alarm|bluetooth)\b/.test(t)) return 'device action';
  return 'other';
}

/* ---------------------------------------------------------------------
   Auto mode: the harness proposes, verifies and decides; only the result goes back into Pandora's context.
   --------------------------------------------------------------------- */
async function thPropose(tree, node, n) {
  const path = thPath(tree, node.id).slice(1);
  // lines that already failed or scored badly at this depth, anywhere in the tree: say so, so the proposer does not retry them
  const failed = Object.values(tree.nodes).filter(n => n.depth === node.depth + 1 && n.evals.length && (n.status === 'dead' || (n.score != null && n.score < 0.4)))
    .sort((x, y) => (y.parent === node.id) - (x.parent === node.id) || x.id - y.id).slice(0, 3);
  const prompt = `Goal: ${tree.goal}\n` + (path.length ? 'Line so far:\n' + path.map((p, i) => `${i + 1}. ${p.thought}`).join('\n') + '\n' : '') +
    (failed.length ? 'Already tried and failed (do NOT repeat):\n' + failed.map(f => `- ${thCap(f.thought, 160)} → ${thCap((f.evals.find(e => e.veto) || f.evals[0] || {}).evidence || 'failed', 140)}`).join('\n') + '\n' : '') +
    `Propose ${n} genuinely different ${path.length ? 'next steps' : 'approaches'} (not rewordings of one idea). Each must be self-contained and under 600 characters. Reply JSON only: {"thoughts":[{"text":"...","p":0.0-1.0}]} where p is how likely you think it is to work.`;
  const o = await askOnce(prompt, { json: true, temperature: 0.8, system: 'You propose candidate approaches for a search. You do not answer the task yet unless an approach is a complete answer.' });
  tree.spent.tokens += thEstTok(prompt) + thEstTok(JSON.stringify(o));
  const list = Array.isArray(o) ? o : (o && o.thoughts) || [];
  return list.map(t => typeof t === 'string' ? { text: t } : { text: t.text, p: t.p, state: t.state });
}
async function thAuto(tree, n) {
  const t0 = Date.now(), base = tree.spent.ms; let guard = 0, stopped = null;
  while (guard++ < tree.cfg.nodes * 4) {
    tree.spent.ms = base + (Date.now() - t0);
    const d = thSelect(tree); thLogStep(tree, d);
    if (d.action === 'stop') { stopped = d; break; }
    if (d.action === 'check') { await thCheck(tree, d.node); }
    else {
      let thoughts; try { thoughts = await thPropose(tree, thNode(tree, d.node), n); } catch (e) { stopped = { stop: 'proposer_error', why: e.message }; break; }
      try { thExpand(tree, d.node, thoughts); } catch (e) { stopped = { stop: 'cannot_expand', why: e.message }; break; }
    }
    thSave(tree);
  }
  tree.spent.ms = base + (Date.now() - t0);
  return stopped || { stop: 'guard', why: 'the loop limit was reached' };
}

