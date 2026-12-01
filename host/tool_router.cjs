// The tool router, on the host: her Atelier's (app/modules/tool_router.js). Every tool costs context on every request
// (its name, description and parameters), so her core tools are always sent and the others only when the message
// points at them (their names, their description's words plus a few hint words), when they were used earlier in the
// chat, when a skill she loaded names them, or when she asks for them with more_tools. Once offered in a chat a tool
// stays offered (the tool list is the start of the prompt: a list that changes every turn makes the model read the
// whole chat again). Calls never depend on this: a tool she names that wasn't sent still runs.
// Her setting toolRouter: 'off' (her Atelier's default: every tool every time), 'auto' (route only when it saves
// 6000 characters or more), or 'on'.
'use strict';

const TR_CORE = new Set(['read', 'write', 'edit', 'bash', 'tasks', 'web_search', 'web_fetch', 'notes_search', 'note_links', 'open_note', 'memory', 'skill', 'find_skill', 'decide', 'codemode', 'tool_search', 'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource', 'more_tools',
  // the host's own, always: what she needs to know where she is and what's waiting
  'list', 'chat_history', 'host_info', 'waiting_messages', 'away_notices']);
const TR_MAX = 5, TR_MIN_SAVING = 6000;
const TR_HINTS = {
  phone: 'alarm timer clock call dial sms text message contact clipboard bluetooth volume cast chromecast tv ring sound radio brightness flashlight ringtone',
  screen: 'screen tap swipe click other app accessibility keyboard type scroll screenshot on-screen',
  ssh: 'ssh server remote machine host terminal login session raspberry vps',
  sentry: 'sentry rule trigger watch event reflex notification battery charging when happens automatically',
  browser: 'browser website web page open url click login scrape',
  playbook: 'playbook automate automation repeat routine chore deterministic ansible task recurring',
  flow: 'flow workflow chain automation steps',
  ritual: 'ritual workflow chain automation steps',
  schedule: 'schedule remind reminder daily weekly cron every later alarm recurring',
  litert: 'tflite model classify classification detect inference image tensor',
  senses: 'camera microphone sensor location gps listen photo accelerometer see hear',
  look: 'look camera see photo picture image',
  vision: 'vision picture image photo describe detect objects classify',
  vault_search: 'meaning semantic similar recall remember find notes about',
  apps: 'app apps webxdc xdc install game widget',
  // her Atelier's newest (Jade Vault 2.24 to 2.26), each offered only while switched on (host/atelier_tools.cjs)
  lisp: 'lisp scheme clojure dsl domain specific language macro interpreter s-expression script program eval parse rules language',
  sched: 'schedule scheduler queue autonomous autonomy goal goals background later while away priority interrupt task tasks long running work on my own',
  gantt: 'gantt plan plans project projects milestone milestones timeline roadmap deadline dependencies critical path weeks months long term planning',
  knowledge: 'knowledge graph fact facts verify verification prove proof true false contradiction contradict consistent consistency check claim rule rules logic datalog reasoner who works relation',
  vault_map: 'vault map loci locus palace memory palace avatar walk room place show around remember at where go',
  embeddings: 'embedding vector semantic similar index meaning',
  think: 'think reason deliberate tree verify hard problem puzzle plan',
  delegate: 'delegate sub-agent subagent side job helper research',
  curiosity: 'curiosity wake explore idle',
  backup: 'backup restore server export',
  http_request: 'http api request post put get rest json endpoint download webhook',
  host_shell: 'shell terminal command powershell computer host machine',
  vector: 'vector message dm community nostr',
  discord: 'discord server channel message',
  notify_owner: 'tell notify owner person',
};

const tokens = (s) => (String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 1);
/** Her Atelier's bm25 over a few short texts → [{ d, s }] best first. */
function bm25(docs, query) {
  const q = [...new Set(tokens(query))]; if (!q.length) return [];
  const toks = docs.map((d) => tokens(d.text)); const avg = toks.reduce((a, t) => a + t.length, 0) / (toks.length || 1);
  const df = new Map(); for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  return docs.map((d, i) => {
    let s = 0; const tf = new Map(); for (const w of toks[i]) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of q) { const f = tf.get(w) || 0; if (!f) continue; const idf = Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * toks[i].length / (avg || 1))); }
    return { d, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
}
const schemaHint = (p) => Object.keys((p && p.properties) || {}).join(', ');

/** opts: { mode() → 'auto' | 'on' | 'off', loaded(chatKey) → [names], keep(chatKey, [names]) } */
function createRouter(opts) {
  const isOpt = (t) => { const n = t.function.name; return !TR_CORE.has(n) && !/^mcp__/.test(n); };
  /** The tools to send this round. messages: the chat so far; key: the chat (sticky choices are kept per chat);
   *  skillText: what skills she loaded said; must: tools this chat always needs (her bridge's tools). → { tools, hidden } */
  function route(list, { messages = [], key = 'chat', must = [] } = {}) {
    const mode = (() => { try { return opts.mode() || 'auto'; } catch { return 'auto'; } })();
    if (mode === 'off') return { tools: list, hidden: [] };
    const opt = list.filter(isOpt); if (!opt.length) return { tools: list, hidden: [] };
    if (mode === 'auto' && opt.reduce((a, t) => a + JSON.stringify(t).length, 0) < TR_MIN_SAVING) return { tools: list, hidden: [] };
    const keep = new Set([...(opts.loaded(key) || []), ...must]);
    for (const m of messages.slice(-80)) if (m.role === 'assistant') for (const c of m.tool_calls || []) if (c.function && c.function.name) keep.add(c.function.name);
    const users = messages.filter((m) => m.role === 'user' && !Array.isArray(m.images));
    const q = String((users[users.length - 1] || {}).content || '');
    const skillText = messages.slice(-8).filter((m) => m.role === 'tool' && m.name === 'skill').map((m) => String(m.content || '')).join('\n');
    const lower = ' ' + q.toLowerCase().replace(/[^a-z0-9_ ]+/g, ' ') + ' ';
    for (const t of opt) { const n = t.function.name; if (lower.includes(' ' + n.toLowerCase() + ' ') || (skillText && new RegExp('\\b' + n.replace(/[^a-z0-9_]/gi, '') + '\\b', 'i').test(skillText))) keep.add(n); }
    if (q.trim()) {
      const ranked = bm25(opt.map((t) => ({ name: t.function.name, text: `${t.function.name} ${TR_HINTS[t.function.name] || ''} ${TR_HINTS[t.function.name] || ''} ${t.function.description}` })), q);
      const top = (ranked[0] && ranked[0].s) || 0;
      for (const x of ranked.filter((x) => x.s >= Math.max(0.5 * top, 1.2)).slice(0, TR_MAX)) keep.add(x.d.name);
    }
    const optNames = new Set(opt.map((t) => t.function.name));
    const sticky = [...new Set([...(opts.loaded(key) || []), ...[...keep].filter((n) => optNames.has(n))])];
    opts.keep(key, sticky);
    for (const n of sticky) keep.add(n);
    const tools = list.filter((t) => !isOpt(t) || keep.has(t.function.name));
    const hidden = opt.filter((t) => !keep.has(t.function.name)).map((t) => t.function.name);
    if (hidden.length) tools.push(moreToolsDef(hidden));
    return { tools, hidden };
  }
  /** more_tools: load hidden tools by name, or by a few words about the job. */
  function moreTools(args = {}, list, key) {
    const all = list.filter(isOpt);
    const want = new Set((Array.isArray(args.names) ? args.names : typeof args.names === 'string' ? args.names.split(/[,\s]+/) : []).map((x) => String(x).trim()).filter(Boolean));
    const q = String(args.query || '').trim();
    if (q) for (const x of bm25(all.map((t) => ({ name: t.function.name, text: `${t.function.name} ${TR_HINTS[t.function.name] || ''} ${t.function.description}` })), q).slice(0, 4)) want.add(x.d.name);
    const hits = all.filter((t) => want.has(t.function.name));
    if (!hits.length) return `No tool matches. Not loaded: ${all.map((t) => t.function.name).join(', ')}.`;
    opts.keep(key, [...new Set([...(opts.loaded(key) || []), ...hits.map((t) => t.function.name)])]);
    return `Loaded ${hits.length} tool${hits.length > 1 ? 's' : ''}; call ${hits.length > 1 ? 'them' : 'it'} from your next step:\n` + hits.map((t) => `- ${t.function.name}(${schemaHint(t.function.parameters)}): ${String(t.function.description).slice(0, 220)}`).join('\n');
  }
  return { route, moreTools };
}
const moreToolsDef = (hidden) => ({ type: 'function', function: { name: 'more_tools', description: `More tools exist but are not loaded, to save context: ${hidden.join(', ')}. Call this with names (or a short description of the job) to load them; they are callable from your next step.`, parameters: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' }, description: 'tool names to load' }, query: { type: 'string', description: 'or describe the job, e.g. "set an alarm"' } } } } });

module.exports = { createRouter, TR_CORE, TR_HINTS, bm25 };
