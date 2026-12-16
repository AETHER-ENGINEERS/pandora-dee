// More of her Atelier's tools, on the host (host/PARITY.md): searching the web, her schedules, and her task list.
// Each does what her Atelier's own does (the base page, app/base/pi-netrunner-mobile.html, with app/build.py's layers), in the same shapes, kept in her shared things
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
  decide: def('decide', 'Ask your decision model to judge a piece of text. Returns calibrated probabilities, not prose. Use for triage, routing, classification, severity scores and yes/no checks (e.g. "is this test output a pass?", "which module does this stack trace point to?").',
    {
      state: { type: 'string', description: 'The text to judge: a message, log, diff, error or JSON' },
      question: { type: 'string', description: 'What to decide, as an instruction' },
      type: { type: 'string', enum: ['choice', 'score', 'yesno'], description: 'choice = pick one option; score = pick a level; yesno = true/false' },
      options: { type: 'array', items: { type: 'string' }, description: 'choice: 2+ option labels. score: 2-10 level descriptions, lowest first. Not used for yesno.' },
    }, ['state', 'question', 'type']),
};

const uid = () => Math.random().toString(36).slice(2, 10);
const clock = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'local time'; } })();

/**
 * opts: { state (host/state.cjs), settings() → her Atelier's settings, searchKey() → her Ollama key or '' (never
 *         shown, never logged), ollayaKey() → her Ollaya key or '' (the same), chat(role, req) → her models' answer,
 *         fetch?, log(kind, fields) }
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

  // ---------- decide ----------
  // Her Atelier's decide: Ollaya's calibrated judgement, when she has Ollaya on (her settings: ollayaOn, ollayaHost,
  // ollayaModel). Without Ollaya, her own chat model judges, asked for JSON, and the answer says so. Never the provider's
  // own error text: plain words, as everywhere on the host.
  function decideAsk({ state: st, question, type = 'choice', options } = {}) {
    const t = type === 'yesno' ? 'noul' : type;
    const opt = Array.isArray(options) ? options.map(String).map((x) => x.trim()).filter(Boolean) : [];
    if (!String(question || '').trim()) throw new Error('Say what to decide, as question.');
    if (t === 'choice' && opt.length < 2) throw new Error('type "choice" needs at least 2 options');
    if (t === 'score' && opt.length < 2) throw new Error('type "score" needs 2-10 level descriptions, lowest first');
    if (!['choice', 'score', 'noul'].includes(t)) throw new Error('type must be choice, score or yesno');
    return { t, opt: t === 'score' ? opt.slice(0, 10) : opt.slice(0, 255), q: String(question), st: typeof st === 'string' ? st : JSON.stringify(st ?? '') };
  }
  async function ollaya(d, s) {
    const base = String(s.ollayaHost || 'http://localhost:11435').replace(/\/+$/, '');
    const headers = { 'Content-Type': 'application/json' }; const key = opts.ollayaKey ? opts.ollayaKey() : ''; if (key) headers.Authorization = 'Bearer ' + key;
    const q = { type: d.t, instructions: d.q, ...(d.t !== 'noul' ? { criteria: d.opt } : {}) };
    let r; try { r = await fetchFn(base + '/v1/systemone', { method: 'POST', headers, body: JSON.stringify({ model: s.ollayaModel, state: d.st, questions: { q } }), signal: AbortSignal.timeout(60000) }); }
    catch { throw new Error('Ollaya could not be reached from the host.'); }
    if (!r.ok) throw new Error(`Ollaya said no (HTTP ${r.status}).`);
    const j = await r.json(); const a = j.answers && j.answers.q;
    if (!a) throw new Error('Ollaya gave no answer.');
    const fmtP = (p) => (Array.isArray(p) ? p.map((v, i) => [String(i), v]) : Object.entries(p || {}));
    const probs = fmtP(a.probabilities).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(+v).toFixed(3)}`).join(', ');
    const head = a.type === 'score' || 'score' in a ? `score: ${a.score}${a.legend != null ? ` (${typeof a.legend === 'string' ? a.legend : JSON.stringify(a.legend).slice(0, 200)})` : ''}`
      : 'choice' in a ? `choice: ${a.choice}` : `answer: ${JSON.stringify(a.noul)}`;
    return `${head}${a.confidence != null ? ` | confidence ${(+a.confidence).toFixed(3)}` : ''}${probs ? `\nprobabilities: ${probs}` : ''}\nmodel: ${j.model || s.ollayaModel}`;
  }
  async function byModel(d, why) {
    if (!opts.chat) throw new Error('No decision model here.');
    const ask = d.t === 'noul' ? 'Answer true or false.' : d.t === 'score' ? `Pick the level that fits, by its number (0 is the lowest):\n${d.opt.map((o, i) => `${i}: ${o}`).join('\n')}` : `Choose exactly one of: ${d.opt.join(' | ')}`;
    let r; try { r = await opts.chat('chat', { messages: [{ role: 'system', content: 'You judge a piece of text and answer with JSON only: {"answer": …, "confidence": 0..1}.' }, { role: 'user', content: `${d.q}\n\nThe text:\n${d.st.slice(0, 20000)}\n\n${ask}` }] }); }
    catch { throw new Error('Your decision model could not answer right now.'); }
    const m = /\{[\s\S]*\}/.exec(String(r && r.content || '')); let j; try { j = JSON.parse(m ? m[0] : ''); } catch { throw new Error('The decision came back without an answer: try again.'); }
    let a = j.answer ?? j.choice ?? j.score;
    const conf = j.confidence != null && isFinite(+j.confidence) ? ` | confidence ${Math.max(0, Math.min(1, +j.confidence)).toFixed(3)}` : '';
    if (d.t === 'choice') { a = d.opt.find((o) => o.toLowerCase() === String(a).trim().toLowerCase()); if (!a) throw new Error(`The decision was not one of the options (${d.opt.join(', ')}).`); return `choice: ${a}${conf}\nby: your chat model (Ollaya is ${why})`; }
    if (d.t === 'score') { const n = Math.round(+a); if (!(n >= 0 && n < d.opt.length)) throw new Error('The decision was not one of the levels.'); return `score: ${n} (${d.opt[n]})${conf}\nby: your chat model (Ollaya is ${why})`; }
    const b = a === true || /^(true|yes)$/i.test(String(a).trim()); return `answer: ${b}${conf}\nby: your chat model (Ollaya is ${why})`;
  }
  async function decide(a = {}) {
    const d = decideAsk(a); const s = S();
    if (s.ollayaOn && s.ollayaModel) {
      try { return await ollaya(d, s); }
      catch (e) { log('her.decide', { ollaya: 'unreachable' }); return byModel(d, `not answering (${e.message.replace(/\.$/, '')})`); }
    }
    return byModel(d, 'off');
  }

  return [
    { def: DEFS.decide, run: (a) => decide(a) },
    { def: DEFS.web_search, run: (a) => webSearch(a) },
    { def: DEFS.schedule, run: (a) => schedule(a) },
    { def: DEFS.tasks, run: (a, ctx) => tasks(a, ctx) },
  ];
}

module.exports = { createHerTools };
