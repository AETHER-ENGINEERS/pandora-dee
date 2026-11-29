// More of her Atelier's tools, on the host (host/PARITY.md): searching the web, her schedules, and her task list.
// Each does what her Atelier's own does (app/modules/main.js), in the same shapes, kept in her shared things
// (host/state.cjs), so every device and the browser Atelier see the same schedules and tasks.
//
//   web_search   the web, through her search setting (Config → Web search): her Ollama key's search, her SearXNG,
//                DuckDuckGo or Wikipedia; "auto" tries them in that order
//   schedule     her scheduled prompts: add (plain English or cron), list, remove, enable, disable
//   tasks        her visible task list for the chat she's in: add, update, remove, list, clear
'use strict';
const { Cron } = require('./cron.cjs');

const def = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const DEFS = {
  web_search: def('web_search', 'Search the web. Returns titles, URLs and snippets. Use for current information, docs, and error messages.',
    { query: { type: 'string', description: 'Search query' }, max_results: { type: 'number', description: 'Max results (default 5, max 10)' } }, ['query']),
  schedule: def('schedule', 'Create, list, pause/resume or delete scheduled prompts and reminders. Use whenever the person wants something to happen at a time or repeatedly. Each run sends the prompt to you as a new message. For add, give "when" in plain English (e.g. "every day at 9am", "weekdays at 8:30", "every 30 minutes", "in 20 minutes", "tomorrow at 7pm") and "prompt" = what to do or say at that time. Do not ask the person for cron syntax.',
    {
      action: { type: 'string', enum: ['add', 'list', 'remove', 'enable', 'disable'] },
      name: { type: 'string', description: 'Short name (add)' },
      when: { type: 'string', description: 'When to run, in plain English or 5-field cron (add)' },
      prompt: { type: 'string', description: 'What to do or say each time (add)' },
      chat: { type: 'string', enum: ['new', 'same'], description: 'add: a new chat each run (default), or the same chat every time' },
      id: { type: 'string', description: 'The schedule\'s id, for remove, enable, disable' },
    }, ['action']),
  tasks: def('tasks', 'Manage the visible task list. Use it to plan multi-step work, then mark tasks in_progress and done as you go. Actions: add (titles), update (id + status and/or title), remove (id), list, clear.',
    {
      action: { type: 'string', enum: ['add', 'update', 'remove', 'list', 'clear'] },
      titles: { type: 'array', items: { type: 'string' }, description: 'For add: one title per task' },
      id: { type: 'number', description: 'Task id for update/remove' },
      status: { type: 'string', enum: ['pending', 'in_progress', 'done'] },
      title: { type: 'string' },
    }, ['action']),
};

const uid = () => Math.random().toString(36).slice(2, 10);
const clock = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'local time'; } })();

/**
 * opts: { state (host/state.cjs), settings() → her Atelier's settings, searchKey() → her Ollama key or '' (never
 *         shown, never logged), fetch?, log(kind, fields) }
 * → [{ def, run(args, ctx) }]: ctx.why says which chat a turn is in ("turn:chat:<id>")
 */
function createHerTools(opts) {
  const state = opts.state, log = opts.log || (() => {});
  const fetchFn = opts.fetch || globalThis.fetch;
  const S = () => { try { return opts.settings() || {}; } catch { return {}; } };

  // ---------- web_search ----------
  async function webSearch({ query, max_results } = {}) {
    query = String(query || '').trim(); if (!query) throw new Error('Say what to search for.');
    const max = Math.min(Math.max(1, (max_results | 0) || 5), 10);
    const s = S(), key = (opts.searchKey && opts.searchKey()) || '';
    const pick = s.search || 'auto';
    const order = pick === 'auto' ? [key && 'ollama', s.searx && 'searxng', 'ddg', 'wikipedia'].filter(Boolean) : [pick];
    const errors = [];
    const get = async (url, init = {}) => { const r = await fetchFn(url, { ...init, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    for (const p of order) {
      try {
        let res = [];
        if (p === 'ollama') {
          if (!key) throw new Error('no Ollama key is hung up for her');
          const j = await get('https://ollama.com/api/web_search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ query, max_results: max }) });
          res = (j.results || []).map((x) => ({ title: x.title, url: x.url, snippet: String(x.content || '').slice(0, 600) }));
        } else if (p === 'searxng') {
          if (!s.searx) throw new Error('no SearXNG address set');
          const j = await get(String(s.searx).replace(/\/+$/, '') + '/search?format=json&q=' + encodeURIComponent(query));
          res = (j.results || []).slice(0, max).map((x) => ({ title: x.title, url: x.url, snippet: x.content || '' }));
        } else if (p === 'ddg') {
          const j = await get('https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=' + encodeURIComponent(query));
          if (j.AbstractText) res.push({ title: j.Heading || query, url: j.AbstractURL, snippet: j.AbstractText });
          for (const t of (j.RelatedTopics || []).flatMap((x) => x.Topics || [x])) if (t.FirstURL) res.push({ title: String(t.Text || '').split(' - ')[0], url: t.FirstURL, snippet: t.Text || '' });
          res = res.slice(0, max);
        } else if (p === 'wikipedia') {
          const j = await get('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=' + max + '&srsearch=' + encodeURIComponent(query));
          res = ((j.query && j.query.search) || []).map((x) => ({ title: x.title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), snippet: String(x.snippet || '').replace(/<[^>]+>/g, '') }));
        } else throw new Error('not a search she has');
        if (!res.length) throw new Error('no results');
        log('her.search', { with: p, results: res.length });
        return `Results from ${p}:\n\n` + res.map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}\n   ${String(x.snippet || '').replace(/\s+/g, ' ').trim()}`).join('\n\n');
      } catch (e) {
        // only plain words about what failed: a provider's own text never goes back to her (or out to anyone)
        const m = String((e && e.message) || e);
        errors.push(`${p}: ${/^HTTP \d+$|^no |^not /.test(m) ? m : 'did not answer'}`);
      }
    }
    throw new Error('the web search failed (' + errors.join('; ') + '). The search to use is chosen in her Atelier: Config → Web search.');
  }

  // ---------- schedule ----------
  const schedules = () => { const g = state.dbGet('schedules'); return { list: Array.isArray(g.value) ? g.value.slice() : [], rev: g.rev }; };
  const keep = (list, rev) => state.dbSet('schedules', list, rev, 'her schedule tool', 'host');
  const when = (s) => (s.once ? `once · ${clock(s.runAt)}` : Cron.describe(s.cron));
  const show = (s) => `#${s.id} ${s.enabled ? 'on ' : 'off'} "${s.name}" ${s.once ? 'one-time' : s.cron} (${when(s)}) next ${s.nextRun ? clock(s.nextRun) : 'never'}${s.lastRun ? ` | last ${clock(s.lastRun)} ${s.lastStatus || ''}` : ''}\n   prompt: ${String(s.prompt || s.command || s.playbook || s.flow || '').slice(0, 160)}`;
  function next(s, from = Date.now()) {
    if (s.once) { s.nextRun = s.enabled && !s.done ? s.runAt : null; return; }
    try { s.nextRun = Cron.next(s.cron, from); } catch { s.nextRun = null; }
  }
  function schedule(a = {}) {
    const act = a.action || 'list';
    const { list, rev } = schedules();
    const find = () => { const id = String(a.id || '').replace(/^#/, ''); const s = list.find((x) => x && x.id === id); if (!s) throw new Error(`no schedule with id ${a.id}. Use action "list" to see ids.`); return s; };
    if (act === 'list') return list.length ? list.map(show).join('\n') : 'No schedules yet.';
    if (act === 'add') {
      const w = a.when ?? a.cron ?? a.time ?? a.schedule;
      if (w == null || String(w).trim() === '') throw new Error('add needs "when". ' + Cron.HELP);
      const prompt = String(a.prompt || a.message || a.task || a.name || '').trim();
      if (!prompt) throw new Error('the prompt is empty: say what should happen at that time');
      if (list.length >= 30) throw new Error('there are already 30 schedules; delete one first');
      const spec = Cron.fromText(w);
      let f;
      if (spec.once) { if (spec.once < Date.now() - 60e3) throw new Error('that time has already passed'); f = { cron: '', once: true, runAt: spec.once, done: false }; }
      else { if (!Cron.upcoming(spec.cron, 1).length) throw new Error('that schedule never matches a real date'); f = { cron: spec.cron, once: false, runAt: 0, done: false }; }
      const s = { id: uid(), name: String(a.name || prompt).trim().slice(0, 60), ...f, whenText: String(w).trim(), prompt, chat: a.chat === 'same' ? 'same' : 'new', catchUp: true, enabled: true, created: Date.now(), lastRun: 0, lastStatus: '' };
      next(s); list.push(s); keep(list, rev);
      log('her.schedule.added', { id: s.id });
      return `Created schedule:\n${show(s)}\n${s.once ? `It runs once at ${clock(s.runAt)}` : `Next runs: ${Cron.upcoming(s.cron, 3).map(clock).join(', ')}`} (${TZ}). Her host runs it while her loop is here and her schedules are on. Tell the person in one short sentence.`;
    }
    if (act === 'remove') { const s = find(); keep(list.filter((x) => x !== s), rev); log('her.schedule.removed', { id: s.id }); return `Deleted "${s.name}".`; }
    if (act === 'enable' || act === 'disable') {
      const s = find();
      if (act === 'enable' && s.once && s.runAt <= Date.now()) throw new Error('that one-time schedule has already passed; add a new one');
      s.enabled = act === 'enable'; s.done = false; next(s); keep(list, rev);
      return show(s);
    }
    throw new Error(`unknown action ${act}`);
  }

  // ---------- tasks: kept with the chat she's in, as her Atelier keeps them (session.tasks, session.taskSeq) ----------
  const chatOf = (why) => { const m = /(?:^|:)chat:([A-Za-z0-9_-]{4,64})/.exec(String(why || '')); return m ? m[1] : null; };
  const OTHER = 'hostTasks'; // a turn that isn't in one of her chats (a schedule, a bridge): its list by what it's for
  function load(why) {
    const sid = chatOf(why);
    if (sid) { const g = state.dbGet('session:' + sid); if (g.value && Array.isArray(g.value.messages)) return { items: (g.value.tasks || []).slice(), seq: g.value.taskSeq || 0, save: (items, seq) => { const c = state.dbGet('session:' + sid); state.dbSet('session:' + sid, { ...c.value, tasks: items, taskSeq: seq, updated: Date.now() }, c.rev, 'her tasks', 'host'); } }; }
    const k = String(why || 'her').slice(0, 120); const all = state.lsAll().values[OTHER] || {}; const v = all[k] || {};
    return { items: (v.items || []).slice(), seq: v.seq || 0, save: (items, seq) => { const cur = { ...(state.lsAll().values[OTHER] || {}) }; if (items.length) cur[k] = { items, seq, at: Date.now() }; else delete cur[k]; const keys = Object.keys(cur); if (keys.length > 40) for (const x of keys.sort((a, b) => (cur[a].at || 0) - (cur[b].at || 0)).slice(0, keys.length - 40)) delete cur[x]; state.lsSet(OTHER, cur, 'her tasks', 'host'); } };
  }
  function tasks(a = {}, ctx = {}) {
    const t = load(ctx.why); let { items, seq } = t; const act = a.action;
    if (act === 'add') { const titles = Array.isArray(a.titles) ? a.titles : (a.title ? [a.title] : []); if (!titles.length) throw new Error('add needs titles'); for (const x of titles) items.push({ id: ++seq, title: String(x), status: 'pending' }); }
    else if (act === 'update') { const x = items.find((y) => y.id === +a.id); if (!x) throw new Error(`no task #${a.id}`); if (a.status) x.status = a.status; if (a.title) x.title = a.title; }
    else if (act === 'remove') { const i = items.findIndex((y) => y.id === +a.id); if (i < 0) throw new Error(`no task #${a.id}`); items.splice(i, 1); }
    else if (act === 'clear') items = [];
    else if (act !== 'list') throw new Error(`unknown action ${act}`);
    if (act !== 'list') t.save(items, seq);
    if (!items.length) return 'Task list is empty.';
    const mark = { pending: '[ ]', in_progress: '[~]', done: '[x]' };
    return items.map((x) => `${mark[x.status] || '[ ]'} #${x.id} ${x.title}`).join('\n');
  }

  return [
    { def: DEFS.web_search, run: (a) => webSearch(a) },
    { def: DEFS.schedule, run: (a) => schedule(a) },
    { def: DEFS.tasks, run: (a, ctx) => tasks(a, ctx) },
  ];
}

module.exports = { createHerTools };
