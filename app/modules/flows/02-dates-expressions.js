/* ---------- dates: $date(fmt, date, days) — moment-style tokens ---------- */
function jvDate(fmt, d, days) {
  fmt = fmt == null || fmt === '' ? 'YYYY-MM-DD' : String(fmt);
  let t = d instanceof Date ? new Date(d.getTime()) : d == null || d === '' ? new Date() : new Date(typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T00:00:00' : d);
  if (isNaN(t.getTime())) t = new Date();
  if (days) t.setDate(t.getDate() + Number(days));
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const p = (n, w = 2) => String(n).padStart(w, '0'); const h = t.getHours(), D = t.getDate();
  const iso = (() => { const x = new Date(Date.UTC(t.getFullYear(), t.getMonth(), D)); const dn = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dn); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 864e5 + 1) / 7); })();
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const map = { YYYY: t.getFullYear(), YY: p(t.getFullYear() % 100), MMMM: MONTHS[t.getMonth()], MMM: MONTHS[t.getMonth()].slice(0, 3), MM: p(t.getMonth() + 1), M: t.getMonth() + 1, Do: ord(D), DD: p(D), D,
    dddd: DAYS[t.getDay()], ddd: DAYS[t.getDay()].slice(0, 3), d: t.getDay(), HH: p(h), H: h, hh: p(h % 12 || 12), h: h % 12 || 12, mm: p(t.getMinutes()), m: t.getMinutes(), ss: p(t.getSeconds()), s: t.getSeconds(),
    A: h < 12 ? 'AM' : 'PM', a: h < 12 ? 'am' : 'pm', ww: p(iso), w: iso, X: Math.floor(t.getTime() / 1000), x: t.getTime() };
  return fmt.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|Do|DD|dddd|ddd|HH|hh|mm|ss|ww|M|D|d|H|h|m|s|A|a|w|X|x/g, (m, lit) => lit !== undefined ? lit : String(map[m]));
}

/* ---------- expressions: evaluated in a small sandboxed worker (no network, no vault, no tools) ---------- */
function flowExprMain() {
  self.fetch = undefined; self.XMLHttpRequest = undefined; self.WebSocket = undefined; self.EventSource = undefined; self.importScripts = undefined;
  const cache = new Map();
  const fn = src => { let f = cache.get(src); if (!f) { f = new Function('$', '$date', 'with ($) { return (' + src + '\n); }'); cache.set(src, f); } return f; };
  const str = v => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const tpl = (s, $) => {
    const one = /^\s*\{\{([\s\S]+?)\}\}\s*$/.exec(s);
    if (one && s.indexOf('{{') === s.lastIndexOf('{{')) return fn(one[1])($, $date);
    return s.replace(/\{\{([\s\S]+?)\}\}/g, (_, e) => str(fn(e)($, $date)));
  };
  self.onmessage = e => {
    const { id, jobs, ctx } = e.data; const out = []; let i = 0;
    try { for (; i < jobs.length; i++) out.push(jobs[i].mode === 'expr' ? fn(jobs[i].src)(ctx, $date) : tpl(jobs[i].src, ctx)); self.postMessage({ id, ok: true, out: JSON.parse(JSON.stringify(out, (k, v) => v === undefined ? null : v)) }); }
    catch (err) { self.postMessage({ id, ok: false, error: (err && err.message) || String(err), src: jobs[i] && jobs[i].src }); }
  };
}
const FlowExpr = { w: null, seq: 0, pend: new Map() };
function flowExprWorker() {
  if (FlowExpr.w) return FlowExpr.w;
  const src = `const $date = ${jvDate.toString()};\n(${flowExprMain.toString()})();`;
  const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  w.onmessage = e => { const p = FlowExpr.pend.get(e.data.id); if (!p) return; FlowExpr.pend.delete(e.data.id); clearTimeout(p.t); e.data.ok ? p.res(e.data.out) : p.rej(new Error(`${e.data.src ? `{{ ${String(e.data.src).trim().slice(0, 80)} }}: ` : ''}${e.data.error}`)); };
  w.onerror = e => { e.preventDefault?.(); const msg = 'expression error: ' + (e.message || 'syntax error'); for (const [id, p] of FlowExpr.pend) { clearTimeout(p.t); p.rej(new Error(msg)); FlowExpr.pend.delete(id); } };
  return (FlowExpr.w = w);
}
function flowEvalJobs(jobs, ctx) {
  if (!jobs.length) return Promise.resolve([]);
  let payload; try { payload = JSON.parse(JSON.stringify(ctx, (k, v) => v === undefined ? null : v)); } catch (e) { return Promise.reject(new Error('the data could not be passed to the expressions: ' + e.message)); }
  return new Promise((res, rej) => {
    const id = ++FlowExpr.seq; const w = flowExprWorker();
    const t = setTimeout(() => {
      try { w.terminate(); } catch {} FlowExpr.w = null;
      for (const [k, p] of FlowExpr.pend) { clearTimeout(p.t); if (k !== id) p.rej(new Error('expression worker restarted')); }
      FlowExpr.pend.clear(); rej(new Error('an expression ran longer than 5 s (an endless loop?)'));
    }, 5000);
    FlowExpr.pend.set(id, { res, rej, t });
    w.postMessage({ id, jobs, ctx: payload });
  });
}
function flowCtxView(ctx) { const d = new Date(); return { ...ctx, $now: d.toISOString(), $today: jvDate('YYYY-MM-DD', d) }; }
async function flowResolve(st, ctx) {
  const T = FLOW_TYPES[st.type]; const jobs = [], sets = [], out = {};
  const add = (src, mode, set) => { jobs.push({ src, mode }); sets.push(set); };
  const walk = (v, set) => {
    if (typeof v === 'string') { if (v.includes('{{')) add(v, 'tpl', set); else set(v); }
    else if (Array.isArray(v)) { const a = v.slice(); set(a); a.forEach((x, i) => walk(x, y => { a[i] = y; })); }
    else if (v && typeof v === 'object') { const o = { ...v }; set(o); for (const k of Object.keys(o)) walk(o[k], y => { o[k] = y; }); }
    else set(v);
  };
  for (const [k, , kind] of T.fields) {
    const v = st[k]; if (v === undefined || v === null) continue;
    if (kind === 'expr') { const src = String(v).trim().replace(/^\{\{([\s\S]*)\}\}$/, '$1').trim(); if (src) add(src, 'expr', x => { out[k] = x; }); }
    else if (kind === 'code' || kind === 'bool' || kind === 'num' || kind.startsWith('sel:') || kind === 'tool' || kind === 'flowsel' || kind === 'pbsel') out[k] = v;
    else walk(v, x => { out[k] = x; });
  }
  const vals = await flowEvalJobs(jobs, flowCtxView(ctx)); vals.forEach((x, i) => sets[i](x));
  return out;
}

