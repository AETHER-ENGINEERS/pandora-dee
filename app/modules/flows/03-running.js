/* ---------- running ---------- */
const FlowRuns = { active: new Map(), recent: [], loaded: false };
class FlowStop { constructor(v) { this.value = v; } }
class FlowStepError extends Error {}
function flowClip(v, n = 2000) {
  if (v === undefined) return null;
  let s; try { s = typeof v === 'string' ? v : JSON.stringify(v); } catch { s = String(v); }
  if (s == null) return null;
  return s.length <= n ? (typeof v === 'string' ? v : JSON.parse(s)) : s.slice(0, n) + `… [${s.length - n} more characters]`;
}
async function flowRecordsLoad() { if (FlowRuns.loaded) return; FlowRuns.recent = (await idb.get('flowRuns')) || []; FlowRuns.loaded = true; }
async function flowRecord(run) {
  await flowRecordsLoad();
  const copy = { ...run, input: flowClip(run.input, 4000), output: flowClip(run.output, 8000), steps: run.steps.slice(0, 300) };
  delete copy.stop; delete copy._full;
  FlowRuns.recent = [copy, ...FlowRuns.recent.filter(r => r.id !== run.id)].slice(0, 100);
  try { await idb.set('flowRuns', FlowRuns.recent); } catch {}
}
const flowLines = v => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : v == null ? [] : [v]).map(x => typeof x === 'string' ? x.trim() : JSON.stringify(x)).filter(Boolean);
const flowMatch = (m, v) => Array.isArray(m) ? m.some(x => flowMatch(x, v)) : m === v || String(m) === String(v) || (m && typeof m === 'object' && JSON.stringify(m) === JSON.stringify(v));
async function flowRunByName(name, input, o = {}) { const f = flowFind(name); if (!f) throw new Error(`no ritual named "${name}"`); return flowRun(f, input, o); }
async function flowRun(flow, input = null, o = {}) {
  const run = { id: uid(), flow: flow.name, path: flow._path || null, via: o.via || 'manual', started: Date.now(), ended: 0, status: 'running', input: input ?? null, output: null, error: null, steps: [], stop: false };
  const errs = flowValidate(flow);
  if (errs.length || (o.depth || 0) > FLOW_MAX_DEPTH) {
    run.status = 'error'; run.error = errs.length ? 'the ritual is not valid: ' + errs.join('; ') : 'rituals call each other too deeply'; run.ended = Date.now();
    await flowRecord(run); flowRunUi(run); return run;
  }
  FlowRuns.active.set(run.id, run); flowsBadge(); flowRunUi(run);
  const ctx = { $input: input ?? null, $json: input ?? null, $node: {}, $vars: flow.vars && typeof flow.vars === 'object' ? flow.vars : {}, $flow: { name: flow.name }, $run: { id: run.id, via: run.via }, $item: null, $index: null };
  const st = { run, flow, depth: o.depth || 0, deadline: Date.now() + Math.min(3600, Math.max(5, +flow.timeout || 600)) * 1000, count: 0, signal: { get aborted() { return run.stop; } } };
  try { run.output = await flowSeq(flow.steps || [], ctx, st); run.status = 'ok'; }
  catch (e) {
    if (e instanceof FlowStop) { run.output = e.value; run.status = 'ok'; run.stopped = true; }
    else { run.status = run.stop ? 'stopped' : 'error'; run.error = String(e?.message || e); }
  } finally {
    run.ended = Date.now(); FlowRuns.active.delete(run.id); flowsBadge();
    await flowRecord(run); flowRunUi(run, true); if (FUI.view === 'list') flowsRender();
  }
  return run;
}
async function flowSeqIn(steps, ctx, st) { st.level = (st.level || 0) + 1; try { return await flowSeq(steps, ctx, st); } finally { st.level--; } }
async function flowSeq(steps, ctx, st) {
  let last = ctx.$json;
  for (const step of steps || []) {
    if (st.run.stop) throw new Error('stopped');
    if (Date.now() > st.deadline) throw new Error(`the ritual ran past its time limit (${Math.round((st.deadline - st.run.started) / 1000)} s)`);
    if (++st.count > FLOW_MAX_STEPS) throw new Error('too many steps ran (an endless loop?)');
    last = await flowStep(step, ctx, st);
    ctx.$json = last;
  }
  return last;
}
async function flowStep(step, ctx, st) {
  const label = String(step.name || step.id || step.type);
  const rec = { id: step.id || null, name: label, type: step.type, depth: st.level || 0, status: 'running', started: Date.now(), ms: 0, input: flowClip(ctx.$json, 1500) };
  st.run.steps.push(rec); flowRunUi(st.run);
  const keep = out => { if (step.name) ctx.$node[step.name] = out; if (step.id) ctx.$node[step.id] = out; };
  if (step.disabled) { rec.status = 'skipped'; rec.output = rec.input; keep(ctx.$json); return ctx.$json; }
  const container = ['if', 'switch', 'each'].includes(step.type);
  const tries = container ? 1 : Math.min(3, Math.max(0, step.retries | 0)) + 1; let err;
  for (let a = 0; a < tries; a++) {
    try {
      const out = await flowExec(step, ctx, st, rec);
      rec.status = 'ok'; rec.ms = Date.now() - rec.started; rec.output = flowClip(out, 1500); keep(out); flowRunUi(st.run);
      return out;
    } catch (e) {
      if (e instanceof FlowStop) { rec.status = 'ok'; rec.ms = Date.now() - rec.started; rec.output = flowClip(e.value, 1500); rec.note = 'stopped the ritual'; flowRunUi(st.run); throw e; }
      err = e; if (e instanceof FlowStepError || st.run.stop) break;
      if (a < tries - 1) { rec.note = `retry ${a + 1}`; flowRunUi(st.run); await sleep(800 * (a + 1)); }
    }
  }
  rec.ms = Date.now() - rec.started; rec.status = 'error';
  if (err instanceof FlowStepError) { rec.error = 'a step inside failed'; flowRunUi(st.run); throw err; }
  rec.error = String(err?.message || err);
  if (step.onError === 'continue' && !st.run.stop) { rec.note = 'continued'; const out = { error: rec.error }; keep(out); flowRunUi(st.run); return out; }
  flowRunUi(st.run);
  throw new FlowStepError(`step "${label}" failed: ${rec.error}`);
}
async function flowExec(step, ctx, st, rec) {
  const p = await flowResolve(step, ctx);
  switch (step.type) {
    case 'tool': {
      const name = String(p.tool || '');
      if (name === 'ritual' || name === 'flow') throw new Error('use a "flow" step (Run ritual) to run another ritual');
      if (!activeTools().some(t => t.function.name === name) && !/^mcp__/.test(name)) throw new Error(`the tool "${name}" is not available right now`);
      let r = await runTool(name, p.args && typeof p.args === 'object' ? p.args : {}, null);
      if (p.parse && typeof r === 'string') { try { r = JSON.parse(r); } catch { const m = /[\[{][\s\S]*[\]}]/.exec(r); if (!m) throw new Error('the result is not JSON'); r = JSON.parse(m[0]); } }
      return r;
    }
    case 'js': {
      const r = await runNodeScript({ code: String(p.code || ''), argv: [`/flow/${st.flow.name}`], globals: flowCtxView(ctx), timeoutMs: Math.min(600, Math.max(1, +p.timeout || 60)) * 1000, signal: st.signal, depth: st.depth, via: 'flow' });
      const text = r.out.map(x => x[1]).join(''); const errText = r.out.filter(x => x[0] === 'e').map(x => x[1]).join('').split('\n').filter(l => !/^\s+at\s/.test(l)).join('\n').trim();
      if (text.trim()) rec.log = redactSecrets(text).slice(-3000);
      if (r.code !== 0) throw new Error((errText || `exit code ${r.code}`).slice(-800));
      return r.ret !== undefined ? r.ret : r.out.some(x => x[0] === 'o') ? r.out.filter(x => x[0] === 'o').map(x => x[1]).join('').replace(/\n$/, '') : ctx.$json;
    }
    case 'shell': {
      const r = await runShellLine(p.command, { timeoutMs: Math.min(600, Math.max(1, +p.timeout || 60)) * 1000, cwd: p.cwd || '/', echo: 'flow' });
      rec.log = redactSecrets(r.out + r.err).slice(-3000);
      if (r.code !== 0 && !p.allowFail) throw new Error(`exit ${r.code}${(r.err || r.out).trim() ? ': ' + (r.err || r.out).trim().slice(-500) : ''}`);
      return { code: r.code, stdout: r.out, stderr: r.err };
    }
    case 'decide': return await decideData({ state: p.state, question: p.question, type: p.kind || 'choice', options: flowLines(p.options) });
    case 'llm': return await askOnce(typeof p.prompt === 'string' ? p.prompt : JSON.stringify(p.prompt), { system: p.system, json: !!p.json });
    case 'agent': { if ((st.depth || 0) > 0 && running) throw new Error('Pandora is busy'); return await runAgentPrompt(typeof p.prompt === 'string' ? p.prompt : JSON.stringify(p.prompt), { chat: p.chat === 'same' ? 'same' : 'new', key: `flow:${st.flow.name}:${step.id || ''}`, title: `⚙ ${st.flow.name}` }); }
    case 'note': return flowNoteOp(p);
    case 'set': { const f = p.fields && typeof p.fields === 'object' && !Array.isArray(p.fields) ? p.fields : {}; return p.keep && ctx.$json && typeof ctx.$json === 'object' && !Array.isArray(ctx.$json) ? { ...ctx.$json, ...f } : f; }
    case 'if': { const ok = !!p.condition; rec.note = ok ? 'then' : 'else'; flowRunUi(st.run); const br = ok ? step.then : step.else; return Array.isArray(br) && br.length ? await flowSeqIn(br, ctx, st) : ctx.$json; }
    case 'switch': {
      const cases = Array.isArray(step.cases) ? step.cases : []; const i = cases.findIndex(c => flowMatch(c.match, p.value));
      rec.note = i >= 0 ? `case ${JSON.stringify(cases[i].match)}` : 'default'; flowRunUi(st.run);
      const br = i >= 0 ? cases[i].steps : step.default; return Array.isArray(br) && br.length ? await flowSeqIn(br, ctx, st) : ctx.$json;
    }
    case 'each': {
      let items = p.items;
      if (typeof items === 'string') items = items.split('\n').filter(s => s.trim());
      else if (items && typeof items === 'object' && !Array.isArray(items)) items = Object.entries(items).map(([key, value]) => ({ key, value }));
      if (!Array.isArray(items)) throw new Error('"items" must give a list');
      if (items.length > 1000) throw new Error(`too many items (${items.length}; at most 1000)`);
      const save = { $item: ctx.$item, $index: ctx.$index }, out = [];
      rec.note = `${items.length} item${items.length === 1 ? '' : 's'}`;
      try { for (let i = 0; i < items.length; i++) { ctx.$item = items[i]; ctx.$index = i; ctx.$json = items[i]; out.push(await flowSeqIn(step.steps || [], ctx, st)); } }
      finally { Object.assign(ctx, save); }
      return out;
    }
    case 'wait': { const end = Date.now() + Math.min(300, Math.max(0, +p.seconds || 0)) * 1000; while (Date.now() < end) { if (st.run.stop) throw new Error('stopped'); await sleep(Math.min(250, end - Date.now())); } return ctx.$json; }
    case 'notify': { const t = String(p.title ?? '') || st.flow.name; const b = p.body == null ? '' : typeof p.body === 'string' ? p.body : JSON.stringify(p.body); schedNotify(t, b); toast(`${esc(t)}${b ? ': ' + esc(b.slice(0, 140)) : ''}`, 'ok'); return ctx.$json; }
    case 'flow': {
      const sub = flowFind(p.flow); if (!sub) throw new Error(`no ritual named "${p.flow}"`);
      if (st.depth + 1 > FLOW_MAX_DEPTH) throw new Error('rituals call each other too deeply');
      const r = await flowRun(sub, p.input === undefined ? ctx.$json : p.input, { via: `flow:${st.flow.name}`, depth: st.depth + 1 });
      if (r.status !== 'ok') throw new Error(`ritual "${sub.name}" ${r.status}: ${r.error}`);
      return r.output;
    }
    case 'playbook': {
      const r = await pbRunUnattended(p.playbook, p.vars ?? {}, `flow:${st.flow.name}`);
      if (!r.ok) throw new Error(`playbook "${p.playbook}" failed at ${r.failed?.name || 'task ' + (r.failed?.task ?? '?')}: ${r.failed?.error || 'error'}`);
      return r;
    }
    case 'stop': throw new FlowStop(p.value === undefined || p.value === '' ? ctx.$json : p.value);
  }
  throw new Error(`unknown step type ${step.type}`);
}
function flowNoteOp(p) {
  const act = p.action || 'read'; const raw = String(p.path ?? '').trim(); if (!raw) throw new Error('"path" is empty');
  if (act === 'read') { const r = vfs.isFile(vfs.norm(raw)) ? vfs.norm(raw) : resolveNote(raw, null); if (!r) throw new Error(`no leaf "${raw}"`); return vfs.read(r); }
  let full = vfs.isFile(vfs.norm(raw)) ? vfs.norm(raw) : (resolveNote(raw, null) || vfs.norm(raw.startsWith('/') ? raw : '/' + raw));
  if (!/\.[A-Za-z0-9]+$/.test(full)) full += '.md';
  const text = p.content == null ? '' : typeof p.content === 'string' ? p.content : JSON.stringify(p.content, null, 2);
  const prev = vfs.isFile(full) ? vfs.read(full) : '';
  if (act === 'write') vfs.write(full, text, { mkdirs: true });
  else if (act === 'append') vfs.write(full, prev + (prev && !prev.endsWith('\n') ? '\n' : '') + text + (text.endsWith('\n') ? '' : '\n'), { mkdirs: true });
  else if (act === 'prepend') { const head = prev.slice(0, prev.length - splitFrontmatter(prev).body.length); vfs.write(full, head + text + (text.endsWith('\n') ? '' : '\n') + prev.slice(head.length), { mkdirs: true }); }
  else throw new Error('action must be read, write, append or prepend');
  if (editing === full && typeof openFile === 'function' && !$('#fileEd').matches(':focus')) { try { $('#fileEd').value = vfs.read(full); if ($('#noteBody').dataset.mode !== 'edit') renderNotePreview(); } catch {} }
  return { path: full, bytes: fsize(vfs.nodes.get(full) || { dir: true }) };
}

