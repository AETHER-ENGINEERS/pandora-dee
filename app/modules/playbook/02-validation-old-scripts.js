/* ---------- validation ---------- */
const PB_ID_RE = /^[A-Za-z_]\w*$/, PB_BAD_NAMES = /^(__proto__|constructor|prototype|hasOwnProperty|toString|valueOf)$/;
const PB_ID = { test: x => PB_ID_RE.test(String(x)) && !PB_BAD_NAMES.test(String(x)) };
function pbModule(t) {         // -> { kind: 'control'|'browser'|'tool', name }
  const d = String(t.do || '');
  if (d === 'tool') return { kind: 'tool', name: String(t.tool || '') };
  if (PB_CONTROL.has(d)) return { kind: 'control', name: d };
  if (d.startsWith('browser.') && PB_BROWSER.has(d.slice(8))) return { kind: 'browser', name: d.slice(8) };
  const [tool, ...rest] = d.split('.'); return { kind: 'tool', name: tool, action: rest.join('.') };
}
function pbValidate(pb, toolNames) {
  const errs = []; let count = 0;
  const exprOk = (p, k, e) => { for (const x of [].concat(e)) { if (typeof x !== 'string' || !x.trim()) { errs.push(`${p}: "${k}" must be an expression string`); continue; } try { pbCompile(x.replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1')); } catch (er) { errs.push(`${p}: "${k}": ${er.message}`); } } };
  const walk = (tasks, path, depth) => {
    if (!Array.isArray(tasks) || !tasks.length) { errs.push(`${path}: must be a non-empty list of tasks`); return; }
    if (depth > PB_LIMITS.depth) { errs.push(`${path}: nested too deep (at most ${PB_LIMITS.depth} levels)`); return; }
    tasks.forEach((t, i) => {
      const p = `${path}[${i}]`; count++;
      if (!t || typeof t !== 'object' || Array.isArray(t)) { errs.push(`${p}: a task is an object like {"do":"set","vars":{"x":1}}`); return; }
      const isBlock = t.block != null;
      if (isBlock && t.do != null) { errs.push(`${p}: a task has either "do" or "block", not both`); return; }
      if (!isBlock && t.do == null) { errs.push(`${p}: a task needs "do" (what to run) or "block" (a list of tasks)`); return; }
      if (t.when != null) exprOk(p, 'when', t.when);
      if (t.until != null) exprOk(p, 'until', t.until);
      if (t.failed_when != null) exprOk(p, 'failed_when', t.failed_when);
      if (t.register != null && !PB_ID.test(String(t.register))) errs.push(`${p}: "register" must be a plain name`);
      if (t.loop_var != null && !PB_ID.test(String(t.loop_var))) errs.push(`${p}: "loop_var" must be a plain name`);
      if (t.loop != null && typeof t.loop !== 'string' && !Array.isArray(t.loop)) errs.push(`${p}: "loop" is a list, or an expression string like "items"`);
      if (typeof t.loop === 'string') exprOk(p, 'loop', t.loop.replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1'));
      if (t.retries != null && !(Number.isInteger(+t.retries) && +t.retries >= 0 && +t.retries <= 10)) errs.push(`${p}: retries must be 0 to 10`);
      if (t.delay != null && !(+t.delay >= 0 && +t.delay <= 60)) errs.push(`${p}: delay is seconds, 0 to 60`);
      if (t.timeout != null && !(+t.timeout > 0 && +t.timeout <= 120)) errs.push(`${p}: timeout is seconds, 1 to 120`);
      if (t.tags != null && !(Array.isArray(t.tags) && t.tags.every(x => typeof x === 'string'))) errs.push(`${p}: tags is a list of words`);
      if (isBlock) { walk(t.block, p + '.block', depth + 1); if (t.rescue != null) walk(t.rescue, p + '.rescue', depth + 1); if (t.always != null) walk(t.always, p + '.always', depth + 1); return; }
      if (t.rescue != null || t.always != null) errs.push(`${p}: rescue and always belong on a "block" task`);
      const m = pbModule(t), a = { ...(t.args && typeof t.args === 'object' ? t.args : {}), ...Object.fromEntries(Object.entries(t).filter(([k]) => !PB_KEYS.has(k))) };
      if (t.args != null && (typeof t.args !== 'object' || Array.isArray(t.args))) errs.push(`${p}: "args" must be an object`);
      if (m.kind === 'tool') {
        if (!m.name) { errs.push(`${p}: do "tool" needs "tool": the tool's name`); return; }
        if (m.name === 'browser_script') { errs.push(`${p}: browser_script is gone; its steps are now "browser.<step>" tasks in a playbook`); return; }
        if (PB_BLOCKED.has(m.name)) errs.push(`${p}: ${m.name} puts a model in the loop, so a playbook cannot call it`);
        else if (toolNames && !toolNames.includes(m.name) && !/^mcp__/.test(m.name)) errs.push(`${p}: unknown "do": ${JSON.stringify(t.do)}. It is not a built-in action (${[...PB_CONTROL].filter(x => x !== 'tool').join(', ')}, browser.<${[...PB_BROWSER].join('|')}>) and there is no tool called "${m.name}" (or it is switched off)`);
        return;
      }
      if (m.kind === 'browser') {
        const b = m.name, tgt = !!(a.css || a.text || a.xpath);
        if (PB_NEEDS_TARGET.has(b) && !tgt) errs.push(`${p}: browser.${b} needs a target: css, text or xpath`);
        if (b === 'goto' && !/^https?:\/\//i.test(String(a.url || ''))) errs.push(`${p}: browser.goto needs a url starting with http:// or https://`);
        if (b === 'type' && a.text == null) errs.push(`${p}: browser.type needs text`);
        if (b === 'select' && a.value == null && a.label == null) errs.push(`${p}: browser.select needs value or label`);
        if (b === 'press' && !a.key) errs.push(`${p}: browser.press needs key`);
        if (b === 'eval' && !a.code) errs.push(`${p}: browser.eval needs code`);
        if (b === 'assert' && !tgt && a.url_contains == null && a.title_contains == null) errs.push(`${p}: browser.assert needs a target, url_contains or title_contains (to check variables use the "assert" action)`);
        return;
      }
      switch (m.name) {
        case 'set': if (!a.vars || typeof a.vars !== 'object' || Array.isArray(a.vars) || !Object.keys(a.vars).length) errs.push(`${p}: set needs vars: {"name": value}`); else for (const k of Object.keys(a.vars)) if (!PB_ID.test(k)) errs.push(`${p}: "${k}" is not a plain variable name`); break;
        case 'assert': if (a.that == null) errs.push(`${p}: assert needs "that": an expression or a list of them`); else exprOk(p, 'that', a.that); break;
        case 'fail': break;
        case 'wait': if (!(+a.seconds > 0 || +a.ms > 0)) errs.push(`${p}: wait needs seconds or ms`); break;
        case 'save': if (!a.path) errs.push(`${p}: save needs a path`); if (a.value === undefined) errs.push(`${p}: save needs a value`); break;
        case 'debug': break;
        case 'playbook': if (!a.playbook) errs.push(`${p}: playbook needs "playbook": the name of the playbook to run`); break;
      }
    });
  };
  if (!pb || typeof pb !== 'object') return ['the playbook must be an object with "tasks"'];
  if (pb.steps && !pb.tasks) return ['this is an old browser script ("steps"). Save it as a playbook with "tasks": run the playbook tool with action convert, or write the tasks anew (action help shows the format)'];
  walk(pb.tasks, 'tasks', 1);
  if (count > PB_LIMITS.tasks) errs.push(`more than ${PB_LIMITS.tasks} tasks`);
  if (pb.allow_hosts != null && !(Array.isArray(pb.allow_hosts) && pb.allow_hosts.every(h => typeof h === 'string' && h))) errs.push('allow_hosts must be a list of host names');
  if (pb.vars != null && (typeof pb.vars !== 'object' || Array.isArray(pb.vars))) errs.push('vars must be an object');
  else for (const k of Object.keys(pb.vars || {})) if (!PB_ID.test(k)) errs.push(`vars: "${k}" is not a plain variable name`);
  return errs;
}
function pbSummary(pb) {
  const mods = new Set(), hosts = new Set(); let n = 0;
  const walk = ts => (ts || []).forEach(t => { n++; if (t.block) { walk(t.block); walk(t.rescue); walk(t.always); return; } const m = pbModule(t); mods.add(m.kind === 'browser' ? 'browser.' + m.name : m.name); const a = { ...(t.args || {}), ...t }; if (typeof a.url === 'string') { const h = bsHost(a.url); if (h) hosts.add(h); } });
  walk(pb.tasks);
  const list = [...mods]; return { tasks: n, modules: list, hosts: [...hosts], risky: list.filter(x => PB_RISKY.has(x)) };
}

/* ---------- old browser scripts become playbooks ---------- */
function pbFromLegacy(sc) {
  let uid = 0; const lookup = [];
  const conv = steps => (steps || []).flatMap(s => {
    if (!s || typeof s !== 'object') return [s];
    const { do: d, retry, optional, as, ...r } = s; const out = { ...r };
    if (retry) out.retries = +retry; if (optional) out.ignore_errors = true; if (as && (d === 'extract' || d === 'eval')) out.register = as;
    const tgt = !!(s.css || s.text || s.xpath);
    switch (d) {
      case 'goto': case 'back': case 'reload': case 'click': case 'type': case 'select': case 'check': case 'press': case 'scroll': case 'wait_for': case 'extract': case 'eval': case 'screenshot':
        if (d === 'scroll' && r.to != null && !tgt) { /* same keys */ } return [{ do: 'browser.' + d, ...out }];
      case 'wait': return [{ do: 'wait', ...out }];
      case 'fail': { const { message, ...o } = out; return [{ do: 'fail', msg: message, ...o }]; }
      case 'set': { const { var: v, value, ...o } = out; return [{ do: 'set', vars: { [v]: value }, ...o }]; }
      case 'save': { const { from, ...o } = out; if (from) o.value = `{{ ${from} }}`; return [{ do: 'save', ...o }]; }
      case 'assert': {
        if (s.var != null && !tgt && s.url_contains == null && s.title_contains == null) {
          const v = s.var, that = []; if (s.min != null) that.push(`len(${v} | default('')) >= ${+s.min}`); if (s.contains != null) that.push(`${JSON.stringify(String(s.contains))} in json(${v})`); if (s.equals != null) that.push(`str(${v}) == ${JSON.stringify(String(s.equals))}`);
          const o = { ...out }; for (const k of ['var', 'min', 'contains', 'equals']) delete o[k]; return [{ do: 'assert', that: that.length ? that : [`${v} is defined`], ...o }];
        }
        return [{ do: 'browser.assert', ...out }];
      }
      case 'if': {
        const id = '_c' + (++uid), { then: th, else: el, absent, ...o } = out; const res = [];
        if (s.url_contains != null) { res.push({ do: 'browser.url', register: id + 'u' }); res.push({ when: `${JSON.stringify(String(s.url_contains))} in ${id}u`, block: conv(th) }); if (el) res.push({ when: `${JSON.stringify(String(s.url_contains))} not in ${id}u`, block: conv(el) }); }
        else if (s.title_contains != null) { res.push({ do: 'browser.title', register: id + 't' }); res.push({ when: `${JSON.stringify(String(s.title_contains))} in ${id}t`, block: conv(th) }); if (el) res.push({ when: `${JSON.stringify(String(s.title_contains))} not in ${id}t`, block: conv(el) }); }
        else { const { then: _a, else: _b, ...tg } = s; delete tg.do; delete tg.absent; res.push({ do: 'browser.exists', ...tg, register: id }); res.push({ when: s.absent ? `not ${id}` : id, block: conv(th) }); if (el) res.push({ when: s.absent ? id : `not ${id}`, block: conv(el) }); }
        return res;
      }
      case 'each': { const { in: inV, times, steps: st, as: _as, ...o } = out; const lp = inV ? inV : `range(${Math.min(100, +times || 0)})`; return [{ ...(s.as ? { loop_var: s.as } : {}), loop: lp, block: conv(st), ...o }]; }
      default: return [{ do: d, ...out }];
    }
  });
  const o = { description: sc.description || '', vars: sc.vars || {}, allow_hosts: sc.allow_hosts || [], tasks: conv(sc.steps) };
  if (sc.seconds) o.seconds = sc.seconds; return o;
}
/*PB:ENGINE:END*/

