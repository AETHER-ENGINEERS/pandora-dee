/* ---------- what jade.* can do ---------- */
function jadeToolList() { return activeTools().map(t => ({ name: t.function.name, description: String(t.function.description || '').slice(0, 240) })); }
async function jadeBridge(op, a, ctx = {}) {
  if (ctx.off) throw new Error(`jade.${op} is not available here (${ctx.off})`);
  if (ctx.allow && !ctx.allow.has(op)) throw new Error(ctx.allowWhy || `pandora.${op} is off for leaf scripts. Turn on "Let leaf scripts and templates call Pandora's tools" in Config → Tools → Leaf scripts & templates`);
  switch (op) {
    case 'tool': {
      const name = String(a.name || '');
      if (!name) throw new Error('jade.tool needs a tool name');
      if ((name === 'ritual' || name === 'flow') && (ctx.depth || 0) >= FLOW_MAX_DEPTH) throw new Error('rituals call each other too deeply');
      vecGuard(name); if (typeof dcGuard === 'function') dcGuard(name);
      if (!activeTools().some(t => t.function.name === name) && !(name === 'flow' && activeTools().some(t => t.function.name === 'ritual')) && !/^mcp__/.test(name)) throw new Error(`no tool named ${name}. pandora.list() shows them`);
      return await runTool(name, a.args && typeof a.args === 'object' ? a.args : {}, null);
    }
    case 'list': return jadeToolList();
    case 'decide': return await decideData(a);
    case 'ask': return await askOnce(a.prompt, a);
    case 'agent': return await runAgentPrompt(a.message ?? a.prompt, a);
    case 'flow': {
      if ((ctx.depth || 0) >= FLOW_MAX_DEPTH) throw new Error('rituals call each other too deeply');
      const run = await flowRunByName(a.name, a.input, { via: ctx.via || 'script', depth: (ctx.depth || 0) + 1 });
      if (run.status !== 'ok') throw new Error(`ritual "${run.flow}" ${run.status}: ${run.error || ''}`);
      return run.output;
    }
    case 'flows': return flowList().filter(f => !f._bad).map(f => ({ name: f.name, description: f.description || '', enabled: f.enabled !== false, trigger: flowTriggerText(f) }));
    case 'shell': { const r = await runShellLine(a.command, { timeoutMs: 120000, echo: 'script' }); return { code: r.code, stdout: r.out, stderr: r.err }; }
    case 'notify': { const t = String(a.title || 'Pandora'), b = String(a.body || ''); schedNotify(t, b); toast(esc(t) + (b ? ': ' + esc(b.slice(0, 140)) : ''), 'ok'); return true; }
    case 'kv': return await kvOp(a);
    case 'ui.prompt': if (!ctx.ui) throw new Error('jade.prompt / tp.system.prompt only work in a template you insert (nobody is there to answer here)'); return await jvDialog({ title: 'Template', message: a.message, def: a.def });
    case 'ui.suggest': {
      if (!ctx.ui) throw new Error('jade.suggest / tp.system.suggester only work in a template you insert');
      const items = Array.isArray(a.items) ? a.items : []; const texts = items.map(x => typeof x === 'string' ? x : JSON.stringify(x));
      const i = await jvDialog({ title: a.placeholder || 'Choose one', items: texts });
      if (i == null) return null; const vals = Array.isArray(a.values) && a.values.length === items.length ? a.values : items; return vals[i];
    }
    default: throw new Error(`unknown jade call: ${op}`);
  }
}

/* ---------- decisions (Ollaya) as data, not prose ---------- */
async function decideData({ state, question, type = 'choice', options } = {}) {
  if (!S.ollayaOn) throw new Error('Decisions are turned off (Config → Model → Decision models).');
  if (!S.ollayaModel) throw new Error('No decision model is selected (Config → Model → Decision models → Scan).');
  const t = type === 'yesno' ? 'noul' : type;
  const q = { type: t, instructions: String(question || '') };
  const opts = (Array.isArray(options) ? options : typeof options === 'string' ? options.split('\n') : []).map(String).map(x => x.trim()).filter(Boolean);
  if (t === 'choice') { if (opts.length < 2) throw new Error('type "choice" needs at least 2 options'); q.criteria = opts.slice(0, 255); }
  else if (t === 'score') { if (opts.length < 2) throw new Error('type "score" needs 2-10 level descriptions, lowest first'); q.criteria = opts.slice(0, 10); }
  else if (t !== 'noul') throw new Error('type must be choice, score or yesno');
  const body = { model: S.ollayaModel, state: typeof state === 'string' ? state : JSON.stringify(state ?? ''), questions: { q } };
  const r = await ollayaFetch('/v1/systemone', { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await ollayaErr(r));
  const j = await r.json(); const ans = j.answers?.q;
  if (!ans) throw new Error(decName() + ' returned no answer');
  const probs = Array.isArray(ans.probabilities) ? Object.fromEntries(ans.probabilities.map((v, i) => [String(i), +v])) : Object.fromEntries(Object.entries(ans.probabilities || {}).map(([k, v]) => [k, +v]));
  const out = { type: type === 'yesno' ? 'yesno' : t, confidence: ans.confidence != null ? +ans.confidence : null, probabilities: probs, model: j.model || S.ollayaModel };
  if ('choice' in ans) { out.choice = ans.choice; out.result = ans.choice; }
  if ('score' in ans) { out.score = ans.score; out.result = ans.score; if (ans.legend != null) out.legend = ans.legend; }
  if ('noul' in ans) { out.answer = ans.noul; out.result = ans.noul; }
  return out;
}

/* ---------- one question to the chat model, no tools, no chat ---------- */
async function askOnce(prompt, o = {}) {
  if (!S.model) throw new Error('No model is selected (Config → Model provider).');
  prompt = String(prompt ?? '').trim(); if (!prompt) throw new Error('ask needs a prompt');
  const sys = [String(o.system || '').trim(), o.json ? 'Reply with valid JSON only: no prose, no code fences.' : ''].filter(Boolean).join('\n');
  const messages = []; if (sys) messages.push({ role: 'system', content: sys }); messages.push({ role: 'user', content: prompt });
  let r;
  try { r = await postWith(client, { model: S.model, stream: false, think: false, messages, options: { temperature: o.temperature != null ? +o.temperature : 0.3, num_ctx: +S.numCtx } }, { method: 'POST', headers: { 'Content-Type': 'application/json' } }); }
  catch (e) { throw new Error(`could not reach ${providerName()}`); }
  if (!r.ok) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
  const text = String((await r.json()).message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!o.json) return text;
  const t = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch {}
  const m = /[\[{][\s\S]*[\]}]/.exec(t); if (m) { try { return JSON.parse(m[0]); } catch {} }
  throw new Error('the model did not reply with valid JSON: ' + text.slice(0, 200));
}

/* ---------- a full chat turn (shows up in the chat like a typed message) ---------- */
async function runAgentPrompt(message, o = {}) {
  message = String(message ?? '').trim(); if (!message) throw new Error('the message is empty');
  if (running || (typeof apiBusy !== 'undefined' && apiBusy)) throw new Error('Pandora Dee is busy in a chat right now, so an agent step cannot start (it also cannot run from inside her own chat turn)');
  if (!S.model) throw new Error('No model is selected (Config → Model provider).');
  const map = ls.get('agentChats', {}); const key = o.key || '';
  if (o.chat === 'same' && key && map[key] && sessions.some(x => x.id === map[key])) await openSession(map[key]);
  else { newSession(); if (o.title) { cur.title = String(o.title).slice(0, 60); cur._named = true; } if (o.chat === 'same' && key) { map[key] = cur.id; ls.set('agentChats', map); } }
  const sess = cur, n0 = sess.messages.length;
  await send(message, { speaker: o.speaker || 'A flow or script (the app)' });
  const slice = sess.messages.slice(n0);
  const err = slice.find(m => m._error)?._error;
  const asst = slice.filter(m => m.role === 'assistant' && String(m.content || '').trim());
  const fin = [...asst].reverse().find(m => !m.tool_calls?.length) || asst.at(-1);
  const reply = fin ? String(fin.content).replace(/<think>[\s\S]*?<\/think>/g, '').trim() : '';
  if (!reply && err) throw new Error(String(err));
  return { reply, chat: sess.id, title: sess.title };
}

/* ---------- small persistent key/value store for scripts and flows ---------- */
let kvCache = null;
async function kvOp(a) {
  if (!kvCache) kvCache = (await idb.get('jadekv')) || {};
  if (a.op === 'all') return kvCache;
  const k = String(a.k || ''); if (!k) throw new Error('kv needs a key');
  if (a.op === 'get') return kvCache[k] === undefined ? null : kvCache[k];
  if (a.op === 'set') {
    if (a.v === null) delete kvCache[k];
    else { if (JSON.stringify(a.v).length > 200000) throw new Error('kv values are limited to 200 KB'); if (!(k in kvCache) && Object.keys(kvCache).length >= 1000) throw new Error('kv holds at most 1000 keys'); kvCache[k] = a.v; }
    await idb.set('jadekv', kvCache); return true;
  }
  throw new Error('kv: use get, set or all');
}

/* ---------- a small dialog: a text question, or a pick from a list ---------- */
function jvDialog({ title, message = '', def = '', items = null, placeholder = '' }) {
  return new Promise(resolve => {
    const bg = document.createElement('div'); bg.className = 'modal-bg jv-dlg';
    bg.innerHTML = `<div class="frame cut w-full" style="max-width:460px;height:auto"><div class="inner p-4 flex flex-col gap-3">
      <div class="pane-h">${esc(title || 'Pandora')}</div>${message ? `<div class="text-sm leading-relaxed">${esc(message)}</div>` : ''}
      ${items ? `<div class="flex flex-col gap-1" style="max-height:55vh;overflow:auto">${items.map((t, i) => `<button type="button" class="btn jv-dlg-item" data-i="${i}">${esc(t)}</button>`).join('') || '<div class="hint">Nothing to choose from.</div>'}</div>` : `<input class="field" autocomplete="off" value="${esc(def)}" placeholder="${esc(placeholder)}">`}
      <div class="flex justify-end gap-2"><button type="button" class="btn" data-x="cancel">Cancel</button>${items ? '' : '<button type="button" class="btn btn-solid cut cut-sm" data-x="ok">OK</button>'}</div></div></div>`;
    const done = v => { bg.remove(); resolve(v); };
    bg.addEventListener('click', e => {
      if (e.target === bg) return done(null);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'cancel') done(null); else if (b.dataset.x === 'ok') done(bg.querySelector('input').value); else if (b.dataset.i != null) done(+b.dataset.i);
    });
    bg.querySelector('input')?.addEventListener('keydown', e => { if (e.key === 'Enter') done(e.target.value); if (e.key === 'Escape') done(null); });
    document.body.appendChild(bg); setTimeout(() => (bg.querySelector('input') || bg.querySelector('.jv-dlg-item') || bg.querySelector('button'))?.focus(), 30);
  });
}

/* ---------- run one shell command line (cron, flows, jade.shell) ---------- */
async function runShellLine(cmd, o = {}) {
  cmd = String(cmd ?? '').trim(); if (!cmd) throw new Error('the command is empty');
  const sh = new Shell({ cwd: o.cwd ? vfs.norm(o.cwd) : '/' }); sh.timeoutMs = Math.min(Math.max(1000, o.timeoutMs || 60000), 600000);
  if (o.echo) { try { term.write(`\r\x1b[K\x1b[38;2;31;229;165m▍${o.echo}\x1b[0m $ ${cmd.replace(/\n/g, '\r\n  ')}\r\n`); sh.onOutput = (s, err) => termPrint(s, err); } catch {} }
  const r = await Promise.race([sh.run(cmd), sleep(sh.timeoutMs + 2000).then(() => { sh.aborted = true; return { chunks: [{ s: `timed out after ${sh.timeoutMs / 1000}s\n`, err: true }], code: 124 }; })]);
  if (o.echo) { try { if (!termState.busy) redraw(); } catch {} }
  const strip = s => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  return { code: r.code, out: strip(r.chunks.filter(c => !c.err).map(c => c.s).join('')), err: strip(r.chunks.filter(c => c.err).map(c => c.s).join('')) };
}

