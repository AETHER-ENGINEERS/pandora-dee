/* =====================================================================
   FLOWS (rituals) — small n8n-style automations. A ritual is a JSON file in /Pandora/Rituals/<name>.ritual.json
   (<name>.flow.json, from Jade Vault, still loads):
     { "name", "description", "enabled", "trigger": {"type": "manual"|"schedule"|"note", "when", "path"},
       "vars": {…}, "timeout": seconds, "steps": [ step, … ] }
   Steps run in order; each one's output is $json for the next. if / switch / each hold nested steps.
   Strings may contain {{ expressions }} (JavaScript, evaluated in a sandbox) with $json, $input, $node,
   $vars, $item, $index, $now, $today, $flow, $run and $date(fmt, date, days).
   Runs: by hand (Flows tab), on a schedule, when a note changes, from the shell (flow run), from
   JavaScript (jade.flow), by Jade (flow tool), from the Schedule tab / crontab, or over the HTTP API.
   ===================================================================== */
const FLOW_DIR = '/Pandora/Rituals', FLOW_EXT = '.ritual.json', FLOW_EXT_OLD = '.flow.json', FLOW_MAX_STEPS = 5000;
const flowExt = p => p.endsWith(FLOW_EXT) ? FLOW_EXT : p.endsWith(FLOW_EXT_OLD) ? FLOW_EXT_OLD : '';
// field: [key, label, kind, placeholder, required]. kinds: tpl, area, code, expr, json, bool, num, sel:<a|b>, tool, flowsel, lines
const FLOW_TYPES = {
  tool:   { label: 'Tool', icon: '🛠', help: 'Call one of Pandora\'s tools. Output: what the tool returns (text).', fields: [['tool', 'Tool', 'tool', '', true], ['args', 'Arguments (JSON; strings may use {{ }})', 'json', '{"query": "{{ $json.topic }}"}'], ['parse', 'Parse the result as JSON', 'bool']] },
  js:     { label: 'JavaScript', icon: 'ƒ', help: 'Runs in the node sandbox: fs, path, fetch, and pandora.* (tools, decide, ask, rituals; jade.* too). $json, $input, $node, $vars, $item are set. Output: the returned value (or what it printed).', fields: [['code', 'Code', 'code', 'const notes = fs.readdirSync(\'/projects\');\nreturn { count: notes.length };', true], ['timeout', 'Time limit (seconds, default 60)', 'num']] },
  shell:  { label: 'Shell', icon: '$', help: 'Runs a command line in the BusyBox shell (pipes, redirects, node, python, sqlite3, ritual, pandora…). Output: {code, stdout, stderr}. A non-zero exit fails the step unless "Allow failure" is on.', fields: [['command', 'Command', 'tpl', 'ls /projects | wc -l', true], ['cwd', 'Folder (default /)', 'tpl', '/'], ['allowFail', 'Allow failure (non-zero exit)', 'bool'], ['timeout', 'Time limit (seconds, default 60)', 'num']] },
  decide: { label: 'Decide', icon: '⚖', help: 'Ollaya decision model: calibrated probabilities. Output: {result, choice|score|answer, confidence, probabilities}.', fields: [['state', 'Text to judge', 'area', '{{ $json }}', true], ['question', 'Question', 'tpl', 'Is this urgent?', true], ['kind', 'Type', 'sel:choice|score|yesno'], ['options', 'Options (one per line; choice and score)', 'lines', 'urgent\nnormal\nlow']] },
  llm:    { label: 'Ask AI', icon: '✦', help: 'One answer from the chat model (no tools, no chat). Output: the text, or parsed JSON when "Expect JSON" is on.', fields: [['prompt', 'Prompt', 'area', 'Summarise in 3 bullets:\n{{ $json }}', true], ['system', 'System prompt (optional)', 'area'], ['json', 'Expect JSON back', 'bool']] },
  agent:  { label: 'Pandora agent', icon: '◆', help: 'A full chat turn: Pandora gets the message, uses her tools and answers in the chat. Output: {reply, chat}. Cannot run while she is busy in a chat (or from her own ritual tool).', fields: [['prompt', 'Message to Pandora', 'area', 'File each line of {{ $json }} into its own leaf.', true], ['chat', 'Chat', 'sel:new|same']] },
  note:   { label: 'Leaf', icon: '✎', help: 'Read or write a leaf. read → its text. write / append / prepend → {path, bytes}.', fields: [['action', 'Action', 'sel:read|append|prepend|write'], ['path', 'Leaf (name or /path)', 'tpl', '/Inbox.md', true], ['content', 'Text (write / append / prepend)', 'area', '- {{ $now }} {{ $json }}']] },
  set:    { label: 'Set fields', icon: '≔', help: 'Build an object. Output: the fields (merged into the incoming object when "Keep" is on).', fields: [['fields', 'Fields (JSON; strings may use {{ }})', 'json', '{"title": "{{ $json.name }}", "when": "{{ $today }}"}', true], ['keep', 'Keep the incoming fields', 'bool']] },
  if:     { label: 'If', icon: '⑂', help: 'Runs "then" or "else". Output: the last output of the branch that ran.', fields: [['condition', 'Condition (JavaScript)', 'expr', '$json.count > 0', true]], branches: [['then', 'Then'], ['else', 'Else']] },
  switch: { label: 'Switch', icon: '☰', help: 'Runs the first case whose "match" equals the value (or one of a list), else "default".', fields: [['value', 'Value (JavaScript)', 'expr', '$json.result', true]], cases: true },
  each:   { label: 'For each', icon: '↻', help: 'Runs its steps once per item ($item, $index; $json starts as the item). Output: the list of results.', fields: [['items', 'List (JavaScript)', 'expr', '$json.split("\\n").filter(Boolean)', true]], branches: [['steps', 'Do']] },
  wait:   { label: 'Wait', icon: '⏸', help: 'Pause (up to 300 s). Output: unchanged.', fields: [['seconds', 'Seconds', 'num', '5', true]] },
  notify: { label: 'Notify me', icon: '🔔', help: 'A phone notification (and a toast in the app). Output: unchanged.', fields: [['title', 'Title', 'tpl', '{{ $flow.name }}'], ['body', 'Message', 'area', '{{ $json }}']] },
  playbook: { label: 'Playbook', icon: '▶', help: 'Runs a saved playbook (approved in the Playbooks tab; no model). Output: its result {ok, recap, vars, log}. A failed playbook fails the step.', fields: [['playbook', 'Playbook', 'pbsel', '', true], ['vars', 'Variables (JSON; only ones the playbook declares)', 'json', '{"city": "{{ $json.city }}"}']] },
  flow:   { label: 'Run ritual', icon: '⇢', help: 'Runs another ritual with an input. Output: that ritual\'s output.', fields: [['flow', 'Ritual', 'flowsel', '', true], ['input', 'Input (JSON or {{ }}; default: $json)', 'json']] },
  stop:   { label: 'Stop', icon: '■', help: 'Ends the ritual (successfully). Output: the value, or $json.', fields: [['value', 'Result (optional; {{ }})', 'tpl']] },
};
const FLOW_COMMON = ['id', 'type', 'name', 'onError', 'retries', 'disabled', 'then', 'else', 'steps', 'cases', 'default', 'note'];

/* ---------- storage ---------- */
const flowSafe = n => String(n || '').trim().replace(/[\\/:*?"<>|#^\[\]]+/g, '-').replace(/\s+/g, ' ').slice(0, 80) || 'Ritual';
// <name>.ritual.json wins over a <name>.flow.json left beside it
function flowFiles() {
  const all = [...vfs.nodes.keys()].filter(p => p.startsWith(FLOW_DIR + '/') && flowExt(p) && vfs.isFile(p));
  return all.filter(p => !(p.endsWith(FLOW_EXT_OLD) && all.includes(p.slice(0, -FLOW_EXT_OLD.length) + FLOW_EXT))).sort((a, b) => a.localeCompare(b));
}
function flowRead(p) {
  const base = vfs.base(p).slice(0, -flowExt(p).length);
  try { const f = JSON.parse(vfs.read(p)); if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error('not a JSON object'); return { ...f, name: String(f.name || base), _path: p }; }
  catch (e) { return { name: base, _path: p, _bad: e.message, steps: [] }; }
}
function flowList() { return flowFiles().map(flowRead); }
function flowFind(name) {
  const k = String(name ?? '').trim().toLowerCase(); if (!k) return null;
  const all = flowList();
  return all.find(f => f.name.toLowerCase() === k) || all.find(f => f._path.toLowerCase() === k || vfs.base(f._path).toLowerCase() === k || vfs.base(f._path).toLowerCase() === k + FLOW_EXT || vfs.base(f._path).toLowerCase() === k + FLOW_EXT_OLD) || null;
}
function flowWalk(steps, fn, path = 'steps') {
  (Array.isArray(steps) ? steps : []).forEach((st, i) => {
    const p = `${path}.${i}`; fn(st, p);
    if (!st || typeof st !== 'object') return;
    for (const k of ['then', 'else', 'steps', 'default']) if (Array.isArray(st[k])) flowWalk(st[k], fn, `${p}.${k}`);
    if (Array.isArray(st.cases)) st.cases.forEach((c, j) => flowWalk(c?.steps, fn, `${p}.cases.${j}.steps`));
  });
}
// a copy without the editor's private keys, with an id on every step
function flowClean(f) {
  const strip = v => Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => [k, strip(x)])) : v;
  const out = strip(f); out.steps = Array.isArray(out.steps) ? out.steps : [];
  const used = new Set(); let n = 0;
  flowWalk(out.steps, st => { if (st && typeof st === 'object' && st.id) { if (used.has(st.id)) delete st.id; else used.add(String(st.id)); } });
  flowWalk(out.steps, st => { if (st && typeof st === 'object' && !st.id) { do n++; while (used.has('s' + n)); st.id = 's' + n; used.add(st.id); } });
  const order = ['name', 'description', 'enabled', 'trigger', 'vars', 'timeout', 'steps'];
  return Object.fromEntries([...order.filter(k => k in out).map(k => [k, out[k]]), ...Object.entries(out).filter(([k]) => !order.includes(k))]);
}
function flowSave(f, oldPath) {
  const clean = flowClean(f); clean.name = String(clean.name || '').trim() || 'Ritual';
  const p = `${FLOW_DIR}/${flowSafe(clean.name)}${FLOW_EXT}`;
  vfs.write(p, JSON.stringify(clean, null, 2) + '\n', { mkdirs: true });
  if (oldPath && oldPath !== p && vfs.isFile(oldPath)) vfs.rm(oldPath);
  flowsChanged(); return { ...clean, _path: p };
}
function flowDelete(f) { if (vfs.isFile(f._path)) vfs.rm(f._path); flowsChanged(); }
function flowToolNames() { return [...new Set([...TOOL_DEFS.map(t => t.name), ...(typeof VEC_TOOL_DEFS !== 'undefined' ? VEC_TOOL_DEFS.map(t => t.name) : []), ...(typeof DC_TOOL_DEFS !== 'undefined' ? DC_TOOL_DEFS.map(t => t.name) : []), ...(typeof WORLD_TOOL_DEFS !== 'undefined' ? WORLD_TOOL_DEFS.map(t => t.name) : []), ...(typeof activeTools === 'function' ? activeTools().map(t => t.function.name) : []), ...mcpToolDefs().map(t => t.function.name)])].filter(n => n !== 'ritual' && n !== 'flow').sort(); }

/* ---------- validation ---------- */
function flowValidate(f) {
  const errs = [];
  if (!f || typeof f !== 'object' || Array.isArray(f)) return ['the ritual must be a JSON object'];
  if (f._bad) return [`the file is not valid JSON: ${f._bad}`];
  if (!String(f.name || '').trim()) errs.push('the ritual needs a "name"');
  if (!Array.isArray(f.steps)) errs.push('"steps" must be a list of steps');
  const tr = f.trigger == null ? { type: 'manual' } : f.trigger;
  if (typeof tr !== 'object') errs.push('"trigger" must be an object like {"type": "manual"}');
  else {
    const t = tr.type || 'manual';
    if (!['manual', 'schedule', 'note'].includes(t)) errs.push('trigger.type must be manual, schedule or note');
    if (t === 'schedule') { try { const spec = Cron.fromText(cronMacro(String(tr.when || ''))); if (spec.once) errs.push('trigger.when must repeat (like "every day at 9am" or a cron line), not one date'); } catch (e) { errs.push('trigger.when: ' + e.message); } }
    if (t === 'note' && !String(tr.path || '').trim()) errs.push('trigger.path: which leaf or workshop to watch');
  }
  if (f.vars != null && (typeof f.vars !== 'object' || Array.isArray(f.vars))) errs.push('"vars" must be an object');
  const ids = new Set(), tools = flowToolNames();
  flowWalk(f.steps, (st, p) => {
    if (!st || typeof st !== 'object' || Array.isArray(st)) { errs.push(`${p}: each step must be an object`); return; }
    const where = `${p} (${st.name || st.id || st.type || '?'})`;
    const T = FLOW_TYPES[st.type]; if (!T) { errs.push(`${where}: unknown type "${st.type}". Types: ${Object.keys(FLOW_TYPES).join(', ')}`); return; }
    if (st.id != null) { if (ids.has(String(st.id))) errs.push(`${where}: the id ${st.id} is used twice`); ids.add(String(st.id)); }
    for (const [k, , kind, , req] of T.fields) {
      const v = st[k];
      if (req && (v == null || (typeof v === 'string' && !v.trim()))) errs.push(`${where}: "${k}" is required`);
      if (kind === 'json' && v != null && typeof v === 'string' && !v.includes('{{')) errs.push(`${where}: "${k}" must be JSON (an object or list), or a {{ }} expression`);
      if (kind === 'num' && v != null && v !== '' && !Number.isFinite(+v)) errs.push(`${where}: "${k}" must be a number`);
      if (kind.startsWith('sel:') && v != null && v !== '' && !kind.slice(4).split('|').includes(v)) errs.push(`${where}: "${k}" must be one of ${kind.slice(4).split('|').join(', ')}`);
    }
    if (st.type === 'tool' && st.tool) { if (st.tool === 'ritual' || st.tool === 'flow') errs.push(`${where}: use a "flow" step (Run ritual) to run another ritual`); else if (!tools.includes(st.tool) && !/^mcp__/.test(st.tool)) errs.push(`${where}: no tool named "${st.tool}"`); }
    if (st.type === 'tool' && st.args != null && (typeof st.args !== 'object' || Array.isArray(st.args))) errs.push(`${where}: "args" must be an object`);
    if (st.type === 'set' && st.fields != null && (typeof st.fields !== 'object' || Array.isArray(st.fields))) errs.push(`${where}: "fields" must be an object`);
    if (st.type === 'switch' && st.cases != null && (!Array.isArray(st.cases) || st.cases.some(c => !c || typeof c !== 'object'))) errs.push(`${where}: "cases" must be a list of {"match": value, "steps": [...]}`);
    for (const k of ['then', 'else', 'steps', 'default']) if (st[k] != null && !Array.isArray(st[k])) errs.push(`${where}: "${k}" must be a list of steps`);
    if (st.onError != null && !['stop', 'continue'].includes(st.onError)) errs.push(`${where}: onError must be "stop" or "continue"`);
    if (st.retries != null && !(Number.isInteger(+st.retries) && +st.retries >= 0 && +st.retries <= 3)) errs.push(`${where}: retries must be 0-3`);
  });
  return errs;
}

