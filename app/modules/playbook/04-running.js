/* ---------- running ---------- */
const PB_RUNS = { recent: [], active: new Map() };       // for the Playbooks tab
async function pbRun(pb, opts = {}) {
  const toolNames = typeof activeTools === 'function' ? activeTools().map(t => t.function.name) : null;
  const errs = pbValidate(pb, toolNames); if (errs.length) throw new Error('the playbook has problems:\n- ' + errs.join('\n- '));
  const secrets = secretsMap(), used = new Set(), depth = opts.depth || 0;
  const vars = { ...(pb.vars || {}), ...(opts.vars || {}) }, scope = pbScope(vars, secrets, used);
  const maxMs = Math.min(PB_LIMITS.maxSeconds, +opts.seconds || +pb.seconds || PB_LIMITS.seconds) * 1000, t0 = Date.now();
  const tagsOn = Array.isArray(opts.tags) && opts.tags.length ? new Set(opts.tags) : null, tagsOff = new Set(opts.skip_tags || []);
  const log = [], recap = { ok: 0, skipped: 0, failed: 0, ignored: 0, rescued: 0 }; let nTasks = 0, failed = null;
  const live = { id: Math.random().toString(36).slice(2, 9), playbook: pb.name || '(unsaved)', started: t0, status: 'running', via: opts.via || 'tool', log };
  if (!depth) PB_RUNS.active.set(live.id, live);
  const hostCheck = u => { if (!bsHostOk(u, pb.allow_hosts)) throw new Error(`${bsHost(u)} is not in this playbook's allow_hosts`); };
  const note = (t, status, ms, msg) => { log.push({ i: nTasks, name: t.name || '', do: t.do || 'block', status, ms, note: pbRedact(msg || '', secrets).slice(0, 200), ...(depth ? { depth } : {}) }); if (status === 'ok' || status === 'skipped' || status === 'failed' || status === 'ignored') recap[status]++; };
  const fatal = m => Object.assign(new Error(m), { fatal: true });
  const tick = () => { if (nTasks > PB_LIMITS.tasks) throw fatal(`more than ${PB_LIMITS.tasks} tasks ran; stopped`); if (Date.now() - t0 > maxMs) throw fatal(`the playbook ran longer than ${maxMs / 1000}s; stopped`); if (opts.signal?.aborted) throw fatal('stopped'); };
  const withTimeout = (p, secs, what) => { let h; return Promise.race([p, new Promise((_, rej) => { h = setTimeout(() => rej(new Error(`${what} took longer than ${secs}s`)), secs * 1000); })]).finally(() => clearTimeout(h)); };
  const tagOk = (t, inherited) => { const tg = t.tags || []; if (tg.some(x => tagsOff.has(x))) return false; return !tagsOn || inherited || tg.some(x => tagsOn.has(x)); };

  async function runList(tasks, inherited) { for (const t of tasks) await runTask(t, inherited); }
  async function runTask(raw, inherited) {
    tick();
    const ok = tagOk(raw, inherited), pass = inherited || (raw.tags || []).some(x => tagsOn && tagsOn.has(x));
    if (raw.block == null && !ok) { nTasks++; note(raw, 'skipped', 0, 'tags'); return; }
    if (raw.block != null && (raw.tags || []).some(x => tagsOff.has(x))) { return; }
    if (raw.loop != null) {
      let items = Array.isArray(raw.loop) ? pbInterp(raw.loop, scope) : pbExpr(String(raw.loop).replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'), scope);
      if (!Array.isArray(items)) throw Object.assign(new Error(`loop needs a list, got ${typeof items}`), { task: nTasks + 1, name: raw.name });
      const lv = raw.loop_var || 'item', results = []; let i = 0;
      if (items.length > PB_LIMITS.loop) throw Object.assign(new Error(`loop has ${items.length} items; at most ${PB_LIMITS.loop} per loop`), { task: nTasks + 1, name: raw.name });
      for (const it of items) { vars[lv] = it; vars.index = i++; const r = await runBody(raw, pass, true); results.push(r); }
      if (raw.register && raw.block == null) vars[raw.register] = results;
      return;
    }
    await runBody(raw, pass, false);
  }
  async function whenOk(raw) { if (raw.when == null) return true; for (const c of [].concat(raw.when)) if (!pbTruthy(pbExpr(String(c).replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'), scope))) return false; return true; }
  async function runBody(raw, inherited, inLoop) {
    let go; try { go = await whenOk(raw); } catch (e) { nTasks++; note(raw, 'failed', 0, e.message); throw Object.assign(new Error(`when: ${e.message}`), { task: nTasks, name: raw.name, kind: raw.do }); }
    if (!go) { nTasks++; note(raw, 'skipped', 0, 'when is false'); return undefined; }
    if (raw.block != null) return await runBlock(raw, inherited);
    return await runOne(raw, inLoop);
  }
  async function runBlock(raw, inherited) {
    let pending = null;
    try { await runList(raw.block, inherited); }
    catch (e) {
      if (e.fatal || !raw.rescue) pending = e;
      else { vars.failed_task = e.name || e.task || ''; vars.error = pbRedact(e.message, secrets); recap.rescued++; try { await runList(raw.rescue, inherited); } catch (e2) { pending = e2; } }
    }
    if (raw.always) { try { await runList(raw.always, inherited); } catch (e3) { if (!pending) pending = e3; } }
    if (pending) throw pending;
  }
  async function runOne(raw, inLoop) {
    nTasks++; const idx = nTasks, t1 = Date.now(); let t;
    try { t = pbInterp(raw, scope, PB_NOINTERP); } catch (e) { note(raw, 'failed', 0, e.message); if (raw.ignore_errors) { recap.ignored++; return undefined; } throw Object.assign(new Error(e.message), { task: idx, name: raw.name, kind: raw.do }); }
    const m = pbModule(t), a = { ...(t.args && typeof t.args === 'object' ? t.args : {}), ...Object.fromEntries(Object.entries(t).filter(([k]) => !PB_KEYS.has(k))) };
    const T = Math.min(120, +t.timeout || (m.kind === 'browser' ? PB_LIMITS.taskTimeout : 60));
    const attempts = 1 + (t.until != null ? Math.min(10, t.retries == null ? 3 : +t.retries) : Math.min(10, +t.retries || 0)), delay = Math.min(60, t.delay != null ? +t.delay : t.until != null ? 1 : 0.5);
    let last, res;
    for (let at = 1; at <= attempts; at++) {
      try {
        tick();
        if (typeof a.url === 'string' && /^https?:/i.test(a.url)) hostCheck(a.url);
        res = await exec(m, t, a, T);
        const scopeR = n => n === 'result' ? res.value : scope(n);
        if (t.failed_when != null && pbTruthy(pbExpr(String(t.failed_when).replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'), scopeR))) throw new Error('failed_when was true');
        if (t.until != null && !pbTruthy(pbExpr(String(t.until).replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'), scopeR))) { last = new Error(`until was still false after ${at} ${at === 1 ? 'try' : 'tries'}`); res = null; if (at < attempts) await wSleep(delay * 1000); continue; }
        last = null; break;
      } catch (e) { last = e; res = null; if (e.fatal) break; if (at < attempts) await wSleep(delay * 1000); }
    }
    if (last) {
      note(raw, t.ignore_errors ? 'ignored' : 'failed', Date.now() - t1, last.message);
      if (t.ignore_errors) { if (t.register) { vars[t.register] = null; vars[t.register + '_error'] = pbRedact(last.message, secrets); } return null; }
      throw Object.assign(new Error(pbRedact(last.message, secrets)), { task: idx, name: raw.name, kind: raw.do, fatal: last.fatal });
    }
    if (t.register && !inLoop) vars[t.register] = res.value;
    note(raw, 'ok', Date.now() - t1, t.no_log ? '(no_log)' : res.note);
    return res.value;
  }

  /* ---- the actions ---- */
  const show = (v, n = 120) => pbRedact(typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v), secrets).slice(0, n);
  async function exec(m, t, a, T) {
    if (m.kind === 'control') return await control(m.name, t, a, T);
    if (m.kind === 'browser') return await browserStep(m.name, t, a, T);
    return await callTool(m, t, a, T);
  }
  async function callTool(m, t, a, T) {
    const args = { ...a }; if (m.action && args.action === undefined) args.action = m.action;
    const sch = (typeof activeTools === 'function' ? activeTools() : []).find(x => x.function.name === m.name)?.function.parameters?.properties || {};
    if (t.timeout != null && sch.timeout && args.timeout === undefined) args.timeout = t.timeout;
    if (typeof vecGuard === 'function') vecGuard(m.name); if (typeof dcGuard === 'function') dcGuard(m.name);
    if (m.name === 'playbook') throw new Error('use the "playbook" action to run another playbook');
    const r = await withTimeout(Promise.resolve(runTool(m.name, args, null)), T, m.name);
    let text = typeof r === 'string' ? r : r == null ? '' : JSON.stringify(r); if (text.length > 200000) text = text.slice(0, 200000) + '\n[cut]';
    let value = text;
    if (t.json) { try { value = JSON.parse(text.slice(text.search(/[\[{]/))); } catch (e) { throw new Error(`${m.name} did not return JSON (${e.message})`); } }
    return { value, note: `${m.name}${m.action ? '.' + m.action : ''}: ${pbRedact(text, secrets).replace(/\s+/g, ' ').slice(0, 100)}` };
  }
  async function control(name, t, a, T) {
    switch (name) {
      case 'set': { for (const [k, v] of Object.entries(a.vars)) vars[k] = v; return { value: a.vars, note: `set ${Object.keys(a.vars).join(', ')}` }; }
      case 'debug': { const v = a.var != null ? vars[a.var] : a.msg; return { value: v, note: show(v) }; }
      case 'fail': throw new Error(String(a.msg ?? a.message ?? 'the playbook chose to fail here'));
      case 'assert': {
        for (const c of [].concat(a.that)) { let v; try { v = pbExpr(String(c).replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'), scope); } catch (e) { throw new Error(`assert: ${e.message}`); } if (!pbTruthy(v)) throw new Error(a.msg ? String(a.msg) : `assertion failed: ${c}`); }
        return { value: true, note: 'ok' };
      }
      case 'wait': { const ms = Math.min(60000, Math.max(0, +a.ms || (+a.seconds || 0) * 1000)); await wSleep(ms); return { value: null, note: `waited ${ms} ms` }; }
      case 'save': {
        const p = pbOutPath(a.path), v = a.value, text = typeof v === 'string' ? v : JSON.stringify(v, null, 1);
        if (a.append && vfs.isFile(p)) vfs.append(p, text + '\n'); else vfs.write(p, text + (a.append ? '\n' : ''), { mkdirs: true }); return { value: p, note: `saved ${p}` };
      }
      case 'playbook': {
        if (depth >= PB_LIMITS.include) throw new Error(`playbooks call each other too deeply (at most ${PB_LIMITS.include} levels)`);
        const child = pbLoad(a.playbook);
        if (!(await pbApprove(child, 'Run this playbook (called from another playbook)?'))) throw new Error(`"${a.playbook}" is not approved`);
        const r = await pbRun(child, { vars: a.vars && typeof a.vars === 'object' ? a.vars : {}, tags: a.tags, depth: depth + 1, seconds: Math.max(1, (maxMs - (Date.now() - t0)) / 1000), via: 'playbook', signal: opts.signal });
        for (const l of r.log) log.push({ ...l, depth: depth + 1 }); nTasks += r.tasks_run;
        if (!r.ok) throw new Error(`playbook "${a.playbook}" failed at task ${r.failed.task}${r.failed.name ? ' (' + r.failed.name + ')' : ''}: ${r.failed.error}`);
        return { value: r.vars, note: `ran ${a.playbook}: ${r.tasks_run} tasks` };
      }
    }
    throw new Error('unknown action ' + name);
  }

  /* ---- browser.* (the page-driving steps) ---- */
  const brReady = () => { if (S.browserOn === false) throw new Error('The browser is turned off in Config → App → Voice & senses'); if (!brHas()) throw new Error('browser tasks need the Android app (they drive its second WebView)'); };
  async function browserStep(b, t, s, T) {
    brReady();
    switch (b) {
      case 'goto': {
        const r = await brCall('open', s.url, 45000); if (r && r.error) throw new Error(r.error);
        await brSettle(Math.min(30000, T * 1000)); const u = await bsPage('return location.href');
        hostCheck(u); return { value: u, note: `at ${u}` };
      }
      case 'back': case 'reload': { const r = await brCall(b); if (r?.ok === false) throw new Error(`nothing to go ${b} to`); await brSettle(); return { value: null, note: b }; }
      case 'click': { await bsWaitTarget(s, T); const r = await bsPage(`var e=H.pick(${bsT(s)}); if(!e) throw new Error('the element went away'); e.scrollIntoView({block:'center'}); e.click(); return H.info(e)`); await brSettle(Math.min(15000, T * 1000)); return { value: null, note: `clicked ${r.tag} "${r.text}"` }; }
      case 'type': {
        await bsWaitTarget(s, T); const text = String(s.text);
        const r = await bsPage(`var e=H.pick(${bsT(s)}); if(!e) throw new Error('the element went away'); e.scrollIntoView({block:'center'}); e.focus();
          if(e.isContentEditable){ e.textContent=${s.append ? 'e.textContent+' : ''}${brJ(text)}; e.dispatchEvent(new Event('input',{bubbles:true})); } else H.setVal(e, ${s.append ? 'String(e.value||"")+' : ''}${brJ(text)});
          ${s.submit ? "H.key(e,'Enter');" : ''} return H.info(e)`);
        if (s.submit) await brSettle(Math.min(15000, T * 1000)); return { value: null, note: `typed into ${r.tag}${used.size ? '' : ' "' + text.slice(0, 40) + '"'}` };
      }
      case 'select': { await bsWaitTarget(s, T); const r = await bsPage(`var e=H.pick(${bsT(s)}); var o=[...e.options].find(function(o){return ${s.value != null ? `o.value===${brJ(String(s.value))}` : `o.text.trim().toLowerCase()===${brJ(String(s.label).toLowerCase())}`}}); if(!o) throw new Error('no such option'); H.setVal(e,o.value); return o.text`); return { value: r, note: `selected "${r}"` }; }
      case 'check': { await bsWaitTarget(s, T); const want = s.on !== false; const r = await bsPage(`var e=H.pick(${bsT(s)}); if(e.checked!==${want}) e.click(); return e.checked`); if (r !== want) throw new Error('could not set the checkbox'); return { value: r, note: `checked=${r}` }; }
      case 'press': { await bsPage(`var e=document.activeElement||document.body; H.key(e,${brJ(String(s.key))}); return true`); await brSettle(Math.min(10000, T * 1000)); return { value: null, note: `pressed ${s.key}` }; }
      case 'scroll': { await bsPage(`${s.to === 'top' ? 'window.scrollTo(0,0)' : s.to === 'bottom' ? 'window.scrollTo(0,document.documentElement.scrollHeight)' : bsHasTarget(s) ? `var e=H.pick(${bsT(s)}); if(e) e.scrollIntoView({block:'center'})` : `window.scrollBy(0,${+s.dy || 400})`}; return true`); await wSleep(250); return { value: null, note: 'scrolled' }; }
      case 'wait_for': {
        if (s.absent) { const end = Date.now() + T * 1000; for (;;) { if ((await bsPage(`return H.find(${bsT(s)}).length`)) === 0) return { value: true, note: `${bsDesc(s)} is gone` }; if (Date.now() > end) throw new Error(`${bsDesc(s)} was still there after ${T}s`); await wSleep(250); } }
        const n = await bsWaitTarget(s, T); return { value: n, note: `${n} match${n === 1 ? '' : 'es'} for ${bsDesc(s)}` };
      }
      case 'exists': { const n = await bsPage(`return H.find(${bsT(s)}).length`); return { value: s.absent ? n === 0 : n > 0, note: `${n} match${n === 1 ? '' : 'es'} for ${bsDesc(s)}` }; }
      case 'url': { const u = await bsPage('return location.href'); return { value: u, note: u }; }
      case 'title': { const x = await bsPage('return document.title'); return { value: x, note: x }; }
      case 'extract': {
        await bsWaitTarget(s, T); const what = s.attr || 'text';
        const v = await bsPage(`var l=H.find(${bsT(s)}); var get=function(e){var w=${brJ(what)}; return w==='text'?String(e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim():w==='value'?e.value:w==='html'?e.innerHTML:w==='href'?e.href:e.getAttribute(w)}; return ${s.all ? 'l.slice(0,500).map(get)' : 'get(l[+' + brJ(s.nth || 0) + '])'}`);
        return { value: v, note: show(v) };
      }
      case 'assert': {
        if (s.url_contains != null) { const u = await bsPage('return location.href'); if (!u.includes(s.url_contains)) throw new Error(`the url ${u} does not contain "${s.url_contains}"`); return { value: true, note: 'url ok' }; }
        if (s.title_contains != null) { const x = await bsPage('return document.title'); if (!x.includes(s.title_contains)) throw new Error(`the title "${x}" does not contain "${s.title_contains}"`); return { value: true, note: 'title ok' }; }
        const end = Date.now() + T * 1000;
        for (;;) {
          const r = await bsPage(`var l=H.find(${bsT(s)}); var e=l[+${brJ(s.nth || 0)}]; return {n:l.length, text:e?String(e.innerText||e.textContent||'').replace(/\\s+/g,' ').trim():null, value:e&&e.value!=null?String(e.value):null}`);
          let bad = '';
          if (s.absent) { if (r.n) bad = `${bsDesc(s)} exists (${r.n}), expected none`; }
          else if (!r.n) bad = `${bsDesc(s)} not found`;
          else if (s.count != null && r.n !== +s.count) bad = `${r.n} match ${bsDesc(s)}, expected ${s.count}`;
          else if (s.equals != null && (r.value ?? r.text) !== String(s.equals) && r.text !== String(s.equals)) bad = `${bsDesc(s)} is "${String(r.value ?? r.text).slice(0, 80)}", expected "${s.equals}"`;
          else if (s.contains != null && !String(r.text).includes(String(s.contains)) && !String(r.value || '').includes(String(s.contains))) bad = `${bsDesc(s)} does not contain "${s.contains}" (it says "${String(r.text).slice(0, 80)}")`;
          else if (s.matches != null && !new RegExp(s.matches).test(String(r.text))) bad = `${bsDesc(s)} does not match /${s.matches}/`;
          if (!bad) return { value: true, note: 'ok' }; if (Date.now() > end) throw new Error(bad); await wSleep(250);
        }
      }
      case 'eval': { const v = await bsPage(s.code, 20000); return { value: v, note: show(v) }; }
      case 'screenshot': {
        const r = await brCall('shot', s.width || 1024); if (r.error) throw new Error(r.error);
        const p = pbOutPath(s.path || `${PB_OUT}/shots/${(pb.name || 'playbook').replace(/[^\w-]/g, '_')}-${Date.now()}.jpg`); vfs.write(p, b64dec(r.b64), { mkdirs: true }); return { value: p, note: `saved ${p}` };
      }
    }
    throw new Error('unknown browser step ' + b);
  }

  try { await runList(pb.tasks, false); }
  catch (e) { failed = { task: e.task || nTasks, name: e.name && typeof e.name === 'string' && e.name !== 'Error' ? e.name : '', kind: e.kind, error: pbRedact(e.message, secrets) }; recap.failed += log.some(l => l.status === 'failed') ? 0 : 1; }
  const clip = v => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 1500 ? s.slice(0, 1500) + '…[cut]' : v; };
  const safeVars = {}; for (const [k, v] of Object.entries(vars)) { let x; try { x = JSON.parse(pbRedact(JSON.stringify(v === undefined ? null : v), secrets)); } catch { x = String(v); } safeVars[k] = clip(x); }
  const out = { ok: !failed, ...(failed ? { failed } : {}), recap, tasks_run: nTasks, seconds: Math.round((Date.now() - t0) / 100) / 10, vars: safeVars, log };
  if (!depth) { PB_RUNS.active.delete(live.id); Object.assign(live, { status: failed ? 'error' : 'ok', ended: Date.now(), error: failed ? failed.error : '', result: out }); PB_RUNS.recent.unshift(live); PB_RUNS.recent.length = Math.min(PB_RUNS.recent.length, 20); if (typeof pbRunUi === 'function') pbRunUi(); }
  return out;
}
function pbOutPath(p) {
  p = vfs.norm(String(p), '/'); if (/^\/Pandora\//i.test(p) && !p.startsWith(PB_OUT + '/') && !p.startsWith('/Pandora/Browser/')) throw new Error(`playbooks can only write under ${PB_OUT}/ inside /Pandora (not ${p}); use the write tool for other places`);
  return p;
}

