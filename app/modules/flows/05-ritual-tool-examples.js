/* ---------- her ritual tool (Jade Vault called it flow: calls to flow still work) ---------- */
const FLOW_TOOL_DEFS = [{ name: 'ritual', description: 'Rituals: automations (like n8n flows), a list of steps that run in order — your tools, JavaScript, shell commands, Ollaya decisions, AI answers, a full chat turn of yours, leaves (notes), if / switch / for-each, wait, notify, other rituals. A ritual runs by hand, on a schedule, when a leaf changes, from the shell (ritual run), from scripts (pandora.ritual) or over the API. Actions: help (the JSON format and every step type: read it before you create or change a ritual), list, get, create, update, delete, run, runs, enable, disable.',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['help', 'list', 'get', 'create', 'update', 'delete', 'run', 'runs', 'enable', 'disable'] },
    name: { type: 'string', description: 'The ritual\'s name (get, update, delete, run, runs, enable, disable)' },
    ritual: { type: 'object', description: 'create / update: the whole ritual as JSON (see help). update replaces the ritual; to rename, give the new name here and the old one in "name"' },
    input: { type: 'object', description: 'run: input data for the ritual (it is $input and the first $json)' },
    limit: { type: 'number', description: 'runs: how many (default 10)' } }, required: ['action'] } }];
function flowHelp() {
  const types = Object.entries(FLOW_TYPES).map(([k, T]) => `- ${k} (${T.label}): ${T.help}\n  fields: ${T.fields.map(([f, , kind, ph, req]) => `${f}${req ? '*' : ''}${kind.startsWith('sel:') ? ' = ' + kind.slice(4) : kind === 'bool' ? ' (true/false)' : kind === 'num' ? ' (number)' : kind === 'json' ? ' (JSON)' : kind === 'expr' ? ' (JavaScript expression)' : ''}`).join(', ')}${T.branches ? `; nested step lists: ${T.branches.map(b => b[0]).join(', ')}` : ''}${T.cases ? '; cases: [{"match": value or [values], "steps": [...]}], default: [steps]' : ''}`).join('\n');
  return `A ritual is JSON:
{"name": "Inbox triage", "description": "…", "enabled": true,
 "trigger": {"type": "manual"} | {"type": "schedule", "when": "every weekday at 9am" or "0 9 * * 1-5"} | {"type": "note", "path": "/Inbox.md" (a leaf or a workshop)},
 "vars": {"key": "value"}, "timeout": 600,
 "steps": [ {"id": "s1", "type": "…", "name": "Short name", …fields…, "onError": "stop"|"continue", "retries": 0-3, "disabled": false}, … ]}
Steps run top to bottom; each step's output becomes $json for the next. The ritual's output is the last step's output.
Expressions: any text field may contain {{ JavaScript }}. A field that is only one {{ }} keeps the value's type (object, number…); otherwise it is text.
Available: $json (previous output), $input (what the ritual was started with), $node["Step name"] or $node.s1 (any earlier step's output), $vars, $item and $index (inside for-each), $now (ISO time), $today (YYYY-MM-DD), $flow.name, $run.via, and $date(format, date, days) e.g. $date("dddd D MMM", $now, 1).
"condition", "value" and "items" are plain JavaScript expressions (no braces). JavaScript steps get the same names as variables, plus fs, path, fetch and pandora (pandora.tool(name, args), pandora.decide({...}), pandora.ask(prompt), pandora.ritual(name, input), pandora.shell(cmd), pandora.kv.get/set; jade.* is the same) and return their output.
A note trigger starts the ritual with {trigger, path, changed: [paths], removed: [paths], content} a few seconds after the leaf stops changing. A schedule trigger starts it with {trigger, at}.
Step types (* = required):
${types}
Errors: a failing step stops the ritual, unless "onError": "continue" (its output is then {"error": "…"}). "agent" steps cannot run while you are in a chat turn, so do not run such rituals with this tool; tell {{PARTNER_NAME}} to run them from the Rituals tab or a schedule.
Example:
{"name": "Daily digest", "trigger": {"type": "schedule", "when": "every day at 18:00"}, "steps": [
 {"type": "js", "name": "Changed today", "code": "const out = []; for (const f of fs.readdirSync('/', {recursive: true})) { const p = '/' + f; if (p.endsWith('.md') && fs.statSync(p).mtimeMs > Date.now() - 864e5) out.push(p); } return out;"},
 {"type": "if", "condition": "$json.length > 0", "else": [{"type": "stop", "value": "nothing changed"}]},
 {"type": "llm", "name": "Summary", "prompt": "Summarise what changed today in these leaves, one line each:\\n{{ $json.join('\\\\n') }}"},
 {"type": "note", "action": "append", "path": "/Journal/Digest.md", "content": "## {{ $today }}\\n{{ $json }}"},
 {"type": "notify", "title": "Digest ready", "body": "{{ $node['Summary'].slice(0, 120) }}"}]}`;
}
function flowRunText(run) {
  const lines = run.steps.map(s => `${s.status === 'ok' ? '✓' : s.status === 'skipped' ? '–' : s.status === 'error' ? '✗' : '…'} ${s.name} (${s.type}${s.note ? ', ' + s.note : ''}, ${s.ms} ms)${s.error ? ': ' + s.error : ''}`);
  let out = run.output; try { out = typeof out === 'string' ? out : JSON.stringify(out, null, 1); } catch {}
  out = String(out ?? 'null'); if (out.length > 4000) out = out.slice(0, 4000) + `… [${out.length - 4000} more characters]`;
  return `Ritual "${run.flow}" ${run.status}${run.error ? ': ' + run.error : ''} in ${((run.ended - run.started) / 1000).toFixed(1)} s\n${lines.join('\n')}\nOutput: ${out}`;
}
async function flowTool(a = {}) {
  const act = String(a.action || 'list');
  if (a.ritual !== undefined && a.flow === undefined) a = { ...a, flow: a.ritual };   // the ritual tool's word for it
  const get = () => { const f = flowFind(a.name ?? a.flow?.name); if (!f) throw new Error(`no ritual named "${a.name ?? ''}". Use action list.`); return f; };
  const parseFlow = () => { let f = a.flow; if (typeof f === 'string') { try { f = JSON.parse(f); } catch (e) { throw new Error('"ritual" is not valid JSON: ' + e.message); } } if (!f || typeof f !== 'object') throw new Error('give the whole ritual in "ritual" (see action help)'); return f; };
  if (act === 'help') return flowHelp();
  if (act === 'list') { await flowRecordsLoad(); const all = flowList(); if (!all.length) return 'No rituals yet. Use action help, then create.'; return all.map(f => { const last = FlowRuns.recent.find(r => r.path === f._path); return `- ${f.name}${f.enabled === false ? ' (off)' : ''}: ${f._bad ? 'INVALID: ' + f._bad : flowTriggerText(f)} · ${(f.steps || []).length} steps${f.description ? ' · ' + f.description : ''}${last ? ` · last run ${last.status} ${relTime(last.started)}` : ''}`; }).join('\n'); }
  if (act === 'get') { const f = get(); return JSON.stringify(flowClean(f), null, 2); }
  if (act === 'create') {
    const f = parseFlow(); const errs = flowValidate(f); if (errs.length) throw new Error('not saved, fix these:\n- ' + errs.join('\n- '));
    if (flowFind(f.name)) throw new Error(`a ritual named "${f.name}" already exists: use update`);
    const s = flowSave(f); return `Created ritual "${s.name}" (${s._path}) with ${flowCount(s.steps)} steps. Trigger: ${flowTriggerText(s)}. {{PARTNER_NAME}} can see and edit it in the Rituals tab.`;
  }
  if (act === 'update') {
    const old = get(); const f = parseFlow(); if (!f.name) f.name = old.name;
    const errs = flowValidate(f); if (errs.length) throw new Error('not saved, fix these:\n- ' + errs.join('\n- '));
    const clash = flowFind(f.name); if (clash && clash._path !== old._path) throw new Error(`another ritual is already named "${f.name}"`);
    const s = flowSave(f, old._path); return `Updated ritual "${s.name}" (${flowCount(s.steps)} steps). Trigger: ${flowTriggerText(s)}.`;
  }
  if (act === 'delete') { const f = get(); flowDelete(f); return `Deleted ritual "${f.name}".`; }
  if (act === 'enable' || act === 'disable') { const f = get(); f.enabled = act === 'enable'; flowSave(f, f._path); return `${f.name} is ${act}d.`; }
  if (act === 'run') { const f = get(); if (flowHasAgent(f.steps)) throw new Error('this ritual has a Pandora agent step, which cannot run inside your chat turn. Ask {{PARTNER_NAME}} to run it from the Rituals tab.'); const run = await flowRun(f, a.input ?? null, { via: 'jade' }); return flowRunText(run); }
  if (act === 'runs') { await flowRecordsLoad(); const f = a.name ? get() : null; const list = FlowRuns.recent.filter(r => !f || r.path === f._path).slice(0, Math.min(50, +a.limit || 10)); return list.length ? list.map(r => `${new Date(r.started).toLocaleString()} ${r.flow}: ${r.status}${r.error ? ' (' + r.error.slice(0, 160) + ')' : ''} via ${r.via}, ${((r.ended - r.started) / 1000).toFixed(1)} s`).join('\n') : 'No runs yet.'; }
  throw new Error(`unknown action ${act}`);
}
function flowCount(steps) { let n = 0; flowWalk(steps, () => n++); return n; }
function flowHasAgent(steps) { let y = false; flowWalk(steps, st => { if (st?.type === 'agent' && !st.disabled) y = true; }); return y; }

/* ---------- examples ---------- */
const FLOW_EXAMPLES = [
  { name: 'Blank ritual', steps: [] },
  { name: 'Inbox triage', description: 'Sorts each line of Inbox.md with the model and files urgent ones', trigger: { type: 'manual' }, steps: [
    { type: 'note', name: 'Inbox', action: 'read', path: '/Inbox.md' },
    { type: 'each', name: 'Each line', items: '$json.split("\\n").filter(l => /^\\s*[-*] /.test(l)).map(l => l.replace(/^\\s*[-*]\\s+/, ""))', steps: [
      { type: 'llm', name: 'Classify', prompt: 'Is this inbox item urgent, normal or someday? Reply with one word.\n\n{{ $item }}' },
      { type: 'if', name: 'Urgent?', condition: '/urgent/i.test($json)', then: [{ type: 'note', name: 'File it', action: 'append', path: '/Urgent.md', content: '- [ ] {{ $item }}' }] }] },
    { type: 'notify', name: 'Done', title: 'Inbox triaged', body: '{{ $node["Each line"].length }} items checked' }] },
  { name: 'Daily digest', description: 'Every evening: what changed today, summarised into a leaf', trigger: { type: 'schedule', when: 'every day at 18:00' }, enabled: false, steps: [
    { type: 'js', name: 'Changed today', code: "const out = [];\nfor (const f of fs.readdirSync('/', { recursive: true })) {\n  const p = '/' + f;\n  if (p.endsWith('.md') && !p.startsWith('/Pandora/') && fs.statSync(p).mtimeMs > Date.now() - 864e5) out.push(p);\n}\nreturn out;" },
    { type: 'if', name: 'Anything?', condition: '$json.length > 0', else: [{ type: 'stop', value: 'nothing changed today' }] },
    { type: 'llm', name: 'Summary', prompt: 'In 3-6 bullets, what did I work on today? These notes changed:\n{{ $json.join("\\n") }}' },
    { type: 'note', name: 'Save', action: 'append', path: '/Journal/Digest.md', content: '## {{ $today }}\n{{ $json }}\n' }] },
  { name: 'Urgent check', description: 'Ollaya decides if a message is urgent; urgent ones notify you', trigger: { type: 'manual' }, steps: [
    { type: 'decide', name: 'Urgent?', state: '{{ typeof $input === "string" ? $input : JSON.stringify($input) }}', question: 'Does this need {{PARTNER_NAME}}\'s attention today?', kind: 'yesno' },
    { type: 'if', name: 'Notify?', condition: '$json.result === true || $json.result === "yes"', then: [{ type: 'notify', title: 'Needs you today', body: '{{ $input }}' }] }] },
  { name: 'Folder backup', description: 'Copies /projects into a dated folder every night', trigger: { type: 'schedule', when: '@daily' }, enabled: false, steps: [
    { type: 'shell', name: 'Copy', command: 'mkdir -p /Backups && cp -r /projects /Backups/projects-$(date +%Y-%m-%d) && ls /Backups' }] },
  { name: 'When Inbox changes', description: 'Runs a few seconds after you edit Inbox.md', trigger: { type: 'note', path: '/Inbox.md' }, enabled: false, steps: [
    { type: 'set', name: 'Count', fields: { lines: '{{ $json.content.split("\\n").filter(l => /^\\s*[-*] /.test(l)).length }}', path: '{{ $json.path }}' } },
    { type: 'notify', title: 'Inbox changed', body: '{{ $json.lines }} items in {{ $json.path }}' }] },
];

