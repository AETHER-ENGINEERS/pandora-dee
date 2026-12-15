/* =====================================================================
   CRON — 5-field cron (minute hour day-of-month month day-of-week), local time.
   Supports * , - / and names (jan..dec, sun..sat), 7 = Sunday, and the
   shortcuts @hourly @daily @weekly @monthly @yearly.
   ===================================================================== */
const Cron = (() => {
  const SHORT = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' };
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const FIELDS = [
    { name: 'minute', min: 0, max: 59 }, { name: 'hour', min: 0, max: 23 }, { name: 'day of month', min: 1, max: 31 },
    { name: 'month', min: 1, max: 12, names: MON, base: 1 }, { name: 'day of week', min: 0, max: 7, names: DOW, base: 0 },
  ];
  function field(src, f) {
    const set = new Set();
    for (const part of src.toLowerCase().split(',')) {
      const m = /^(\*|[a-z0-9]+(?:-[a-z0-9]+)?)(?:\/(\d+))?$/.exec(part);
      if (!m) throw new Error(`bad ${f.name} "${part}"`);
      const val = (x) => {
        if (f.names) { const i = f.names.indexOf(x); if (i >= 0) return i + f.base; }
        if (!/^\d+$/.test(x)) throw new Error(`bad ${f.name} "${x}"`);
        const n = +x; if (n < f.min || n > f.max) throw new Error(`${f.name} ${n} is out of range ${f.min}-${f.max}`); return n;
      };
      let lo, hi;
      if (m[1] === '*') { lo = f.min; hi = f.max; if (f.name === 'day of week') hi = 6; }
      else if (m[1].includes('-')) { [lo, hi] = m[1].split('-').map(val); if (lo > hi) throw new Error(`${f.name} range ${m[1]} runs backwards`); }
      else { lo = val(m[1]); hi = m[2] ? f.max : lo; }
      const step = m[2] ? +m[2] : 1; if (!step) throw new Error(`${f.name} step must be at least 1`);
      for (let v = lo; v <= hi; v += step) set.add(f.name === 'day of week' && v === 7 ? 0 : v);
    }
    return set;
  }
  function parse(expr) {
    let e = String(expr || '').trim().replace(/\s+/g, ' ');
    if (SHORT[e.toLowerCase()]) e = SHORT[e.toLowerCase()];
    const parts = e.split(' ');
    if (parts.length !== 5) throw new Error(`cron needs 5 fields (minute hour day month weekday), got ${parts.length}`);
    const [min, hour, dom, mon, dow] = parts.map((p, i) => field(p, FIELDS[i]));
    return { expr: e, min, hour, dom, mon, dow, domStar: parts[2] === '*', dowStar: parts[4] === '*' };
  }
  function dayOk(c, d) {
    const a = c.dom.has(d.getDate()), b = c.dow.has(d.getDay());
    if (c.domStar && c.dowStar) return true;
    if (c.domStar) return b; if (c.dowStar) return a;
    return a || b;                                   // classic cron: either day field may match
  }
  function next(expr, from = Date.now()) {
    const c = typeof expr === 'string' ? parse(expr) : expr;
    const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
    for (let i = 0; i < 200000; i++) {
      if (!c.mon.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); continue; }
      if (!dayOk(c, d)) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); continue; }
      if (!c.hour.has(d.getHours())) { d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
      if (!c.min.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1, 0, 0); continue; }
      return d.getTime();
    }
    return null;                                      // e.g. 30 February
  }
  function upcoming(expr, n = 3, from = Date.now()) { const out = []; let t = from; for (let i = 0; i < n; i++) { t = next(expr, t); if (!t) break; out.push(t); } return out; }
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (h, m) => { const d = new Date(2000, 0, 1, h, m); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  function describe(expr) {
    let c; try { c = parse(expr); } catch { return expr; }
    const [mi, ho, dm, mo, dw] = c.expr.split(' ');
    const one = (s) => /^\d+$/.test(s);
    let m;
    if ((m = /^\*\/(\d+)$/.exec(mi)) && ho === '*' && dm === '*' && mo === '*' && dw === '*') return `every ${m[1]} minutes`;
    if (mi === '*' && ho === '*' && dm === '*' && mo === '*' && dw === '*') return 'every minute';
    if (one(mi) && ho === '*' && dm === '*' && mo === '*' && dw === '*') return mi === '0' ? 'every hour' : `every hour at :${pad(mi)}`;
    if (one(mi) && (m = /^\*\/(\d+)$/.exec(ho)) && dm === '*' && mo === '*' && dw === '*') return `every ${m[1]} hours at :${pad(mi)}`;
    if (one(mi) && one(ho) && mo === '*') {
      const t = hm(+ho, +mi);
      if (dm === '*' && dw === '*') return `daily at ${t}`;
      if (dm === '*' && (dw === '1-5' || dw === 'mon-fri')) return `weekdays at ${t}`;
      if (dm === '*' && (dw === '0,6' || dw === '6,0' || dw === 'sat,sun')) return `weekends at ${t}`;
      if (dm === '*' && c.dow.size === 1) return `every ${DOW_LONG[[...c.dow][0]]} at ${t}`;
      if (dm === '*' && dw !== '*' && c.dow.size > 1) return `every ${[...c.dow].sort((a, b) => a - b).map(d => DOW_LONG[d].slice(0, 3)).join(' & ')} at ${t}`;
      if (one(dm) && dw === '*') return `monthly on day ${dm} at ${t}`;
      if ((m = /^\*\/(\d+)$/.exec(dm)) && dw === '*') return `every ${m[1]} days at ${t}`;
    }
    return c.expr;
  }
  // ---------- plain English -> cron (recurring) or a one-time timestamp ----------
  const DAYMAP = { sun: 0, sunday: 0, sundays: 0, mon: 1, monday: 1, mondays: 1, tue: 2, tues: 2, tuesday: 2, tuesdays: 2, wed: 3, weds: 3, wednesday: 3, wednesdays: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4, fri: 5, friday: 5, fridays: 5, sat: 6, saturday: 6, saturdays: 6 };
  const HELP = 'Use plain English like "every day at 9am", "weekdays at 8:30", "every monday at 6pm", "every 30 minutes", "in 20 minutes", "tomorrow at 7pm", or a 5-field cron like "0 9 * * *".';
  function timeOf(t) {
    if (/\b(noon|midday)\b/.test(t)) return [12, 0];
    if (/\bmidnight\b/.test(t)) return [0, 0];
    const m = /(?:^|\s)(?:at\s+)?(\d{1,2})(?:[:.h](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?=\s|$)/.exec(t);
    if (m && (m[2] || m[3] || /\bat\s+\d/.test(t) || /^\d{1,2}$/.test(t.trim()) || /\b(daily|weekdays?|weekends?|day|week)\s+\d/.test(t))) {
      let h = +m[1]; const mi = +(m[2] || 0); const ap = (m[3] || '').replace(/\./g, '');
      if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      if (h <= 23 && mi <= 59) return [h, mi];
    }
    if (/\bmorning\b/.test(t)) return [9, 0];
    if (/\bafternoon\b/.test(t)) return [14, 0];
    if (/\bevening\b/.test(t)) return [18, 0];
    if (/\b(tonight|night|nightly)\b/.test(t)) return [21, 0];
    return null;
  }
  function fromText(text) {
    const raw = String(text ?? '').trim();
    if (!raw) throw new Error('no time was given. ' + HELP);
    if (SHORT[raw.toLowerCase()] || /^[\d*][\d*\/,\-]*(\s+[\d*\/,\-a-z]+){4}$/i.test(raw)) { try { return { cron: parse(raw).expr }; } catch (e) { if (raw.split(/\s+/).length === 5) throw new Error(e.message + '. ' + HELP); } }
    let t = ' ' + raw.toLowerCase().replace(/[,;]/g, ' ').replace(/\b(and|&|the|o'?clock)\b/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    let m;
    if ((m = /\bin\s+(\d+|an?|one)\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?)\b/.exec(t))) {
      const n = /^\d+$/.test(m[1]) ? +m[1] : 1, u = m[2][0];
      if (!n) throw new Error('the delay must be at least 1. ' + HELP);
      return { once: Date.now() + n * (u === 'm' ? 60e3 : u === 'h' ? 3600e3 : 864e5) };
    }
    if (/\b(every|each)\s+minute\b/.test(t)) return { cron: '* * * * *' };
    if ((m = /\b(?:every|each)\s+(\d+)\s*(m|mins?|minutes?)\b/.exec(t))) { const n = +m[1]; if (n < 1) throw new Error('interval must be at least 1 minute'); return { cron: n >= 60 ? '0 * * * *' : `*/${n} * * * *` }; }
    if ((m = /\b(?:every|each)\s+(\d+)\s*(h|hrs?|hours?)\b/.exec(t))) { const n = +m[1]; if (n < 1 || n > 23) throw new Error('hour interval must be 1-23'); return { cron: `0 */${n} * * *` }; }
    if (/\b(hourly|every hour|each hour)\b/.test(t)) return { cron: '0 * * * *' };
    const everyNDays = /\b(?:every|each)\s+(\d+)\s*days?\b/.exec(t);
    const clean = t.replace(/\b(?:every|each|in)\s+\d+\s*\w+/g, ' ').replace(/\bon\s+the\s+\d{1,2}(st|nd|rd|th)?\b|\b\d{1,2}(st|nd|rd|th)\b/g, ' ');
    const tm = timeOf(clean); const [h, mi] = tm || [9, 0];
    const days = new Set(); for (const w of t.split(' ')) if (w in DAYMAP) days.add(DAYMAP[w]);
    let dow = /\bweekdays?\b/.test(t) ? '1-5' : /\bweekends?\b/.test(t) ? '0,6' : days.size ? [...days].sort((a, b) => a - b).join(',') : '';
    const recurring = /\b(every|each|daily|nightly|weekly|monthly|weekdays?|weekends?)\b/.test(t) || /\b(sun|mon|tues|wednes|thurs|fri|satur)days\b/.test(t);
    if (recurring) {
      if (everyNDays) { const n = +everyNDays[1]; if (n < 1 || n > 31) throw new Error('day interval must be 1-31'); return { cron: `${mi} ${h} */${n} * *` }; }
      if (/\b(monthly|every month|each month)\b/.test(t)) { const d = /\b(\d{1,2})(st|nd|rd|th)\b/.exec(t)?.[1] || /\bon\s+(?:the\s+)?(\d{1,2})\b/.exec(t)?.[1] || 1; if (+d < 1 || +d > 31) throw new Error('day of month must be 1-31'); return { cron: `${mi} ${h} ${+d} * *` }; }
      if (/\b(weekly|every week|each week)\b/.test(t) && !dow) dow = '1';
      return { cron: `${mi} ${h} * * ${dow || '*'}` };
    }
    const at = new Date(); at.setSeconds(0, 0);
    if (/\btomorrow\b/.test(t)) { at.setDate(at.getDate() + 1); at.setHours(h, mi, 0, 0); return { once: at.getTime() }; }
    if (days.size === 1) { const d = [...days][0]; at.setDate(at.getDate() + ((d - at.getDay() + 7) % 7)); at.setHours(h, mi, 0, 0); if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 7); return { once: at.getTime() }; }
    if (tm || /\b(today|tonight)\b/.test(t)) { at.setHours(h, mi, 0, 0); if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1); return { once: at.getTime() }; }
    throw new Error(`could not understand the time "${raw}". ` + HELP);
  }
  return { parse, next, upcoming, describe, fromText, HELP };
})();

/*@@include modules/vfs_disk.js@@*/
const vfs = new VFS();

/*@@include modules/seed.js@@*/
/*@@include modules/rust_core.js@@*/
/*@@include modules/vault_core.js@@*/
/* =====================================================================
   BUSYBOX WASM (runs in a module worker via @bjorn3/browser_wasi_shim)
   ===================================================================== */
/* BusyBox 1.37 (Emscripten build) is embedded in this page as gzip+base64.
   Every command gets a fresh BusyBox instance (≈ms) seeded from the VFS; the FS is copied back after.
   Host: a classic blob worker (preferred: real timeouts), else the main thread. */
const BB_CORE = `
async function __bbExec(BusyBoxModule, MOD, d) {
  const { args, stdin, entries, cwd } = d;
  const SYS = new Set(['/dev', '/proc']);
  const inp = new TextEncoder().encode(stdin || ''); let ip = 0; const out = [], err = [];
  const M = await BusyBoxModule({
    noInitialRun: true, thisProgram: 'busybox',
    instantiateWasm(imports, cb) { WebAssembly.instantiate(MOD, imports).then(i => cb(i, MOD)); return {}; },
    stdin: () => ip < inp.length ? inp[ip++] : null,
    stdout: c => { if (c != null) out.push(c); }, stderr: c => { if (c != null) err.push(c); },
    print: () => {}, printErr: () => {},
  });
  const FS = M.FS; const defaults = new Set();
  // stdio is already open, so Emscripten's /dev, /proc and /home can go: they would leak into
  // the agent's filesystem and make grep -r / find hang on /dev/urandom
  const nuke = (q) => { let st; try { st = FS.lstat(q); } catch { return; } if (FS.isDir(st.mode)) { let kids = []; try { kids = FS.readdir(q); } catch {} for (const n of kids) if (n !== '.' && n !== '..') nuke(q + '/' + n); try { FS.rmdir(q); } catch {} } else { try { FS.unlink(q); } catch {} } };
  if (!entries.some(([p]) => p === '/home' || p.startsWith('/home/'))) nuke('/home');
  for (const q of ['/proc/self/fd', '/proc/self', '/proc']) { try { FS.rmdir(q); } catch {} }
  nuke('/dev');
  if (!entries.some(([p]) => p === '/tmp' || p.startsWith('/tmp/'))) { try { FS.rmdir('/tmp'); } catch {} }
  const scan = (dir) => { for (const n of FS.readdir(dir)) { if (n === '.' || n === '..') continue; const q = (dir === '/' ? '' : dir) + '/' + n; if (SYS.has(q)) continue; defaults.add(q); if (FS.isDir(FS.stat(q).mode)) scan(q); } };
  scan('/');
  const orig = new Set();
  for (const [p, n] of entries) { if (p === '/') continue; orig.add(p); if (n.dir) { try { FS.mkdirTree(p); } catch {} } else { try { FS.mkdirTree(p.slice(0, p.lastIndexOf('/')) || '/'); } catch {} FS.writeFile(p, n.data); } }
  const alias = [];
  if (entries.some(([p]) => p === '/Pandora') && !entries.some(([p]) => p === '/Jade' || p.startsWith('/Jade/'))) {
    try { FS.mkdir('/Jade'); for (const n of FS.readdir('/Pandora')) if (n !== '.' && n !== '..') { FS.symlink('/Pandora/' + n, '/Jade/' + n); alias.push('/Jade/' + n); if (n === 'Rituals') { FS.symlink('/Pandora/Rituals', '/Jade/Flows'); alias.push('/Jade/Flows'); } } } catch {}
  }
  try { FS.mkdirTree(cwd); } catch {} FS.chdir(cwd);
  let code = 0;
  try { code = M.callMain(args) ?? 0; } catch (x) { code = typeof x?.status === 'number' ? x.status : 134; if (typeof x?.status !== 'number') err.push(...new TextEncoder().encode(String(x?.message || x) + '\\n')); }
  for (const q of alias) { try { FS.unlink(q); } catch {} }
  if (alias.length) { try { FS.chdir('/'); FS.rmdir('/Jade'); } catch {} }
  const res = [['/', { dir: true }]];
  const walk = (dir) => { for (const n of FS.readdir(dir)) { if (n === '.' || n === '..') continue; const q = (dir === '/' ? '' : dir) + '/' + n; if (SYS.has(q)) continue; let st; try { st = FS.lstat(q); } catch { continue; } if (FS.isDir(st.mode)) { res.push([q, { dir: true }]); walk(q); } else if (FS.isFile(st.mode)) res.push([q, { data: FS.readFile(q) }]); } };
  walk('/');
  // drop Emscripten's own empty default dirs unless the VFS had them or something was written inside
  const keep = res.filter(([p, n]) => !(n.dir && defaults.has(p) && !orig.has(p) && !res.some(([q]) => q.startsWith(p + '/') && !(defaults.has(q) && !orig.has(q)))));
  return { ok: true, out: new Uint8Array(out), err: new Uint8Array(err), code, entries: keep };
}`;
const BB_WORKER_TAIL = `
let __MOD = null;
self.onmessage = async (e) => {
  const d = e.data;
  if (d.type === 'init') {
    try { __MOD = await WebAssembly.compile(d.wasm); self.postMessage({ type: 'ready' }); }
    catch (x) { self.postMessage({ type: 'fail', error: 'WebAssembly compile in worker: ' + (x?.message || x) }); }
    return;
  }
  try { const r = await __bbExec(BusyBoxModule, __MOD, d); r.id = d.id; self.postMessage(r); }
  catch (x) { self.postMessage({ id: d.id, ok: false, error: String(x?.message || x) }); }
};`;
const bb = { module: null, applets: new Set(), name: '', glue: '', wasm: null, host: '', mainFns: null };
let bbWorker = null, bbWorkerUrl = null, bbSeq = 0; const bbPending = new Map();
async function gunzipB64(id) {
  const b64 = document.getElementById(id).textContent.replace(/\s+/g, '');
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// Emscripten glue as a classic script: no ES export, no import.meta (blob/opaque origins can't resolve it anyway)
const classicGlue = () => bb.glue.replace(/export\s+default\s+BusyBoxModule\s*;?\s*$/, '').replace(/import\.meta\.url/g, '"about:blank"');
function bbSpawn() {
  bbWorkerUrl ??= URL.createObjectURL(new Blob([classicGlue() + '\n' + BB_CORE + '\n' + BB_WORKER_TAIL], { type: 'text/javascript' }));
  let w;
  const ready = new Promise((res, rej) => {
    try { w = new Worker(bbWorkerUrl); } catch (e) { return rej(new Error(`new Worker() refused: ${e.message}`)); }
    const t = setTimeout(() => rej(new Error('worker did not answer within 10s')), 10000);
    w.onmessage = e => { if (e.data.type === 'ready') { clearTimeout(t); w.onmessage = bbOnMessage; res(); } else if (e.data.type === 'fail') { clearTimeout(t); rej(new Error(e.data.error)); } };
    w.onerror = e => { clearTimeout(t); e.preventDefault?.(); rej(new Error(e.message ? `${e.message}${e.lineno ? ` (line ${e.lineno})` : ''}` : 'worker script was blocked or failed to load')); };
    w.onmessageerror = () => { clearTimeout(t); rej(new Error('worker message could not be cloned')); };
    w.postMessage({ type: 'init', wasm: bb.wasm });
  });
  bbWorker = { get w() { return w; }, ready };
}
function bbOnMessage(e) { const p = bbPending.get(e.data.id); if (p) { bbPending.delete(e.data.id); p(e.data); } }
async function loadMainThreadHost() {
  // 1) Function constructor (needs eval permission)  2) blob <script> tag (needs blob: in script-src)
  const src = classicGlue() + '\n' + BB_CORE;
  try { const f = new Function(src + '\nreturn { BusyBoxModule, __bbExec };'); return f(); } catch (e1) {
    const url = URL.createObjectURL(new Blob([src + '\nwindow.__bbHost = { BusyBoxModule, __bbExec };'], { type: 'text/javascript' }));
    await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = url; sc.onload = res; sc.onerror = () => rej(new Error(`eval blocked (${e1.message}) and blob scripts blocked`)); document.head.appendChild(sc); });
    if (!window.__bbHost) throw new Error('glue loaded but did not define BusyBoxModule');
    return window.__bbHost;
  }
}
const BB_MAX = 16e6;   // bigger files stay on disk and are not copied into the shell
// A file the vault lists but storage cannot read (removed or renamed by another app, a case-only rename) is left out
// of the run and marked, so the run cannot delete it and the command still works; a rescan then drops it if it is gone.
const entriesForBb = () => {
  const out = []; let bad = 0;
  for (const [p, n] of vfs.entries()) {
    if (n.dir) { out.push([p, { dir: true }]); continue; }
    if (vfs.diskOn && fsize(n) > BB_MAX) continue;
    let d; try { d = n.data; if (n._unread) n._unread = false; } catch (e) { n._unread = true; bad++; console.warn('shell: skipped unreadable file', p, e.message); continue; }
    out.push([p, { data: d }]);
  }
  if (bad) setTimeout(() => { try { vfs.rescan?.(true); } catch {} }, 0);
  return out;
};
async function bbRun(args, stdin = '', timeoutMs = 30000, cwd = '/') {
  if (bb.host === 'main') {
    try { return await Promise.race([bb.mainFns.__bbExec(bb.mainFns.BusyBoxModule, bb.module, { args, stdin, entries: entriesForBb(), cwd }), sleep(timeoutMs).then(() => ({ ok: false, timeout: true, error: `timed out after ${timeoutMs / 1000}s` }))]); }
    catch (e) { return { ok: false, error: String(e?.message || e) }; }
  }
  if (!bbWorker) bbSpawn();
  try { await bbWorker.ready; } catch (e) { bbWorker = null; return { ok: false, error: e.message }; }
  const id = ++bbSeq; const w = bbWorker.w;
  return new Promise(resolve => {
    const t = setTimeout(() => { bbPending.delete(id); w.terminate(); if (bbWorker?.w === w) bbWorker = null; for (const [, r] of bbPending) r({ ok: false, error: 'worker restarted' }); bbPending.clear(); resolve({ ok: false, timeout: true, error: `timed out after ${timeoutMs / 1000}s` }); }, timeoutMs);
    bbPending.set(id, r => { clearTimeout(t); resolve(r); });
    w.postMessage({ id, args, stdin, entries: entriesForBb(), cwd });
  });
}
function applyBbEntries(entries, base) {
  const same = (a, b) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
  if (!base) {
    const next = new Map(); let changed = false;
    for (const [p, n] of entries) {
      const old = vfs.nodes.get(p);
      if (n.dir) next.set(p, old?.dir ? old : (changed = true, { dir: true, mtime: Date.now() }));
      else { const s = old && !old.dir && fsize(old) === n.data.length && same(old.data, n.data); if (!s) changed = true; next.set(p, s ? old : { data: n.data, mtime: Date.now() }); }
    }
    for (const [p, o] of vfs.nodes) if (!o.dir && (o._unread || (vfs.diskOn && fsize(o) > BB_MAX)) && !next.has(p)) next.set(p, o);
    if (changed || next.size !== vfs.nodes.size) vfs.replace([...next.entries()]);
    return;
  }
  const seen = new Set(); let changed = false;
  for (let [p, n] of entries) {
    p = pandoraPath(p); seen.add(p); const b = base.get(p), cur = vfs.nodes.get(p);
    if (n.dir) { if (!cur) { vfs.mkdirp(p); changed = true; } continue; }
    if (b && !b.dir && fsize(b) === n.data.length && same(b.data, n.data)) continue;               // the command did not touch it: keep what is there now
    if (cur && !cur.dir && fsize(cur) === n.data.length && same(cur.data, n.data)) continue;
    vfs.write(p, n.data, { mkdirs: true }); changed = true;
  }
  for (const [p, b] of base) if (p !== '/' && !seen.has(p) && vfs.nodes.get(p) === b && !b._unread && !(vfs.diskOn && !b.dir && fsize(b) > BB_MAX)) { if (vfs.exists(p)) vfs.rm(p, true); changed = true; }   // the command removed it (and nobody changed it since)
  if (changed) vfs.changed();
}
async function loadEmbeddedBusybox() {
  const fail = [];
  try {
    const [wasm, glue] = await Promise.all([gunzipB64('bb-wasm'), gunzipB64('bb-glue')]);
    bb.wasm = wasm; bb.glue = dec.decode(glue); bb.module = await WebAssembly.compile(wasm); bb.name = 'BusyBox 1.37 (embedded)';
  } catch (e) { bb.module = null; updateShellChip(); toast(`BusyBox WASM could not be unpacked: ${esc(e.message)}. Using JS applets.`, 'err'); return; }
  const tryList = async () => { const r = await bbRun(['--list'], '', 20000); if (!r.ok) throw new Error(r.error); bb.applets = new Set(dec.decode(r.out).split(/\s+/).filter(Boolean)); if (!bb.applets.size) throw new Error('busybox --list returned nothing'); };
  try { bb.host = 'worker'; await tryList(); }
  catch (e) {
    fail.push('worker: ' + e.message); console.warn('BusyBox worker host failed', e);
    try { bb.mainFns = await loadMainThreadHost(); bb.host = 'main'; await tryList(); toast('BusyBox WASM is running on the main thread (workers are blocked here), so long commands can briefly freeze the page.'); }
    catch (e2) { fail.push('main thread: ' + e2.message); console.warn('BusyBox main-thread host failed', e2); bb.module = null; bb.host = ''; toast(`BusyBox WASM failed to start. ${esc(fail.join(' · '))}. Using JS applets.`, 'err'); }
  }
  updateShellChip();
}
function concat(chunks) { const n = chunks.reduce((a, c) => a + c.length, 0); const m = new Uint8Array(n); let o = 0; for (const c of chunks) { m.set(c, o); o += c.length; } return m; }

