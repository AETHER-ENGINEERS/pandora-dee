/* ---------- shell commands: jade, flow, crontab ---------- */
// arguments: one JSON object, key=value pairs, or JSON on stdin
function shArgs(list, stdin) {
  const a = list.filter(x => x !== '');
  if (a.length === 1 && /^\s*[\[{]/.test(a[0])) return JSON.parse(a[0]);
  if (!a.length && String(stdin || '').trim()) { const t = stdin.trim(); return /^[\[{]/.test(t) ? JSON.parse(t) : t; }
  const o = {};
  for (const x of a) {
    const m = /^([\w.$-]+)=([\s\S]*)$/.exec(x); if (!m) throw new Error(`expected key=value or one JSON object, got "${x}"`);
    let v = m[2]; try { if (/^(-?\d+(\.\d+)?|true|false|null|\[[\s\S]*\]|\{[\s\S]*\})$/.test(v)) v = JSON.parse(v); } catch {}
    o[m[1]] = v;
  }
  return o;
}
const shShow = v => typeof v === 'string' ? (v.endsWith('\n') ? v : v + '\n') : JSON.stringify(v, null, 2) + '\n';
const JADE_SHELL_HELP = `pandora — call Pandora from the shell (and from node scripts as pandora.*)
  pandora tools                          list her tools
  pandora tool <name> [json | k=v …]     call a tool, e.g. pandora tool notes_search query=inbox
  pandora decide '<json>'                Ollaya: {"state":"…","question":"…","type":"choice","options":["a","b"]}
  pandora ask "<prompt>" [--json] [-s "<system prompt>"]   one answer from the model, no tools
  pandora agent "<message>"              a full chat turn (shows up in the chat)
  pandora notify "<title>" ["<body>"]    phone notification
  pandora kv get <key> | set <key> <json> | list
Arguments can also come as JSON on stdin: echo '{"query":"x"}' | pandora tool notes_search
In node: await pandora.tool('notes_search', {query:'x'}), pandora.tools.read({path:'/Inbox.md'}), pandora.decide({...}),
  pandora.ask('…'), pandora.agent('…'), pandora.ritual('Name', input), pandora.shell('ls'), pandora.notify('t','b'), pandora.kv.get/set.
Jade Vault's names work too: the jade command, jade.* in node, and jade.flow() for pandora.ritual().
`;
async function jadeShell(c) {
  const [sub, ...rest] = c.argv; const cmd = c.name === 'jade' ? 'jade' : 'pandora';
  try {
    if (!sub || sub === 'help' || sub === '-h' || sub === '--help') { c.o(JADE_SHELL_HELP); return 0; }
    if (sub === 'tools') { for (const t of jadeToolList()) c.o(`${t.name.padEnd(18)} ${t.description.split(/(?<=\.)\s/)[0].slice(0, 100)}\n`); return 0; }
    if (sub === 'tool') { const [name, ...a] = rest; if (!name) throw new Error(`usage: ${cmd} tool <name> [json | key=value …]`); const args = shArgs(a, c.stdin); c.o(shShow(await jadeBridge('tool', { name, args: typeof args === 'object' ? args : {} }, { via: 'shell' }))); return 0; }
    if (sub === 'decide') {
      let a = shArgs(rest.length === 1 || !rest.length ? rest : [], c.stdin);
      if (rest.length > 1) { const [state, question, ...options] = rest; a = { state, question, type: options.length ? 'choice' : 'yesno', options }; }
      c.o(shShow(await decideData(a))); return 0;
    }
    if (sub === 'ask') { const { f, rest: r } = opts(rest, 's:'); const prompt = r.join(' ') || c.stdin; c.o(shShow(await askOnce(prompt, { json: !!f.json, system: typeof f.system === 'string' ? f.system : f.s }))); return 0; }
    if (sub === 'agent') { const r = await runAgentPrompt(rest.join(' ') || c.stdin, {}); c.o(shShow(r.reply)); return 0; }
    if (sub === 'notify') { await jadeBridge('notify', { title: rest[0] || 'Pandora', body: rest.slice(1).join(' ') }, {}); return 0; }
    if (sub === 'kv') {
      const [op, k, ...v] = rest;
      if (op === 'list' || op === 'all') { c.o(shShow(await kvOp({ op: 'all' }))); return 0; }
      if (op === 'get') { c.o(shShow(await kvOp({ op: 'get', k }))); return 0; }
      if (op === 'set') { let val = v.join(' '); try { val = JSON.parse(val); } catch {} await kvOp({ op: 'set', k, v: val }); return 0; }
      if (op === 'rm' || op === 'del') { await kvOp({ op: 'set', k, v: null }); return 0; }
      throw new Error(`usage: ${cmd} kv get <key> | set <key> <json> | rm <key> | list`);
    }
    throw new Error(`unknown subcommand "${sub}". Try: ${cmd} help`);
  } catch (e) { c.e(`${cmd}: ${e.message}\n`); return 1; }
}

const FLOW_SHELL_HELP = `ritual — run and manage rituals (the Rituals tab)
  ritual list                           all rituals, their triggers and last runs
  ritual run <name> [json | k=v …]      run one; the input is $input. Also: echo '{"a":1}' | ritual run Name
         -q                             print only the output
  ritual show <name>                    the ritual as JSON
  ritual runs [name]                    recent runs
  ritual enable|disable <name>
  ritual import <file.json>             add or replace a ritual from a JSON file
  ritual export <name> [file.json]      write it to a file (default: print)
Schedule one: crontab add "every day at 9am" ritual run Name   (or give the ritual a schedule trigger)
Jade Vault's flow command works too (flow run Name …).
`;
async function flowShell(c) {
  const [sub, ...rest0] = c.argv; const cmd = c.name === 'flow' ? 'flow' : 'ritual'; const quiet = rest0.includes('-q'); const rest = rest0.filter(x => x !== '-q');
  try {
    if (!sub || sub === 'help' || sub === '-h' || sub === '--help') { c.o(FLOW_SHELL_HELP); return 0; }
    if (sub === 'list' || sub === 'ls') {
      await flowRecordsLoad(); const all = flowList();
      if (!all.length) { c.o('no rituals yet (Rituals tab, or ask Pandora to build one)\n'); return 0; }
      for (const f of all) { const last = FlowRuns.recent.find(r => r.path === f._path); c.o(`${(f.enabled === false ? '○ ' : '● ') + f.name.padEnd(24)} ${(f._bad ? 'INVALID JSON: ' + f._bad : flowTriggerText(f)).padEnd(34)} ${last ? `${last.status} ${relTime(last.started)}` : 'never run'}\n`); }
      return 0;
    }
    const name = rest[0]; const need = () => { const f = flowFind(name); if (!f) throw new Error(name ? `no ritual named "${name}". ${cmd} list shows them` : 'say which ritual'); if (f._bad) throw new Error(`${f._path} is not valid JSON: ${f._bad}`); return f; };
    if (sub === 'run') {
      const f = need(); let input = null; const a = rest.slice(1);
      if (a.length || String(c.stdin || '').trim()) { try { input = shArgs(a, c.stdin); } catch (e) { throw new Error('input: ' + e.message); } }
      const run = await flowRun(f, input, { via: 'shell' });
      if (!quiet) for (const s of run.steps) c.o(`${s.status === 'ok' ? '✓' : s.status === 'skipped' ? '–' : s.status === 'error' ? '✗' : '…'} ${s.name} (${s.type}${s.ms ? ', ' + s.ms + ' ms' : ''}${s.note ? ', ' + s.note : ''})${s.error ? ': ' + s.error : ''}\n`);
      if (run.status !== 'ok') { c.e(`${cmd}: ${run.flow} ${run.status}: ${run.error}\n`); return 1; }
      c.o(shShow(run.output ?? null)); return 0;
    }
    if (sub === 'show' || sub === 'get') { const f = need(); c.o(JSON.stringify(flowClean(f), null, 2) + '\n'); return 0; }
    if (sub === 'runs') {
      await flowRecordsLoad(); const f = name ? need() : null;
      const list = FlowRuns.recent.filter(r => !f || r.path === f._path).slice(0, 20);
      if (!list.length) { c.o('no runs yet\n'); return 0; }
      for (const r of list) c.o(`${new Date(r.started).toLocaleString()}  ${r.flow.padEnd(22)} ${r.status.padEnd(8)} ${((r.ended - r.started) / 1000).toFixed(1)}s  via ${r.via}${r.error ? '  ' + r.error.slice(0, 100) : ''}\n`);
      return 0;
    }
    if (sub === 'enable' || sub === 'disable') { const f = need(); f.enabled = sub === 'enable'; flowSave(f, f._path); c.o(`${f.name}: ${sub}d\n`); return 0; }
    if (sub === 'import') {
      if (!name) throw new Error(`usage: ${cmd} import <file.json>`);
      const f = JSON.parse(vfs.read(c.P(name))); const errs = flowValidate(f); if (errs.length) throw new Error('not a valid ritual:\n  ' + errs.join('\n  '));
      const old = flowFind(f.name); const saved = flowSave(f, old?._path); c.o(`${old ? 'replaced' : 'added'} ${saved.name} (${saved._path})\n`); return 0;
    }
    if (sub === 'export') { const f = need(); const text = JSON.stringify(flowClean(f), null, 2) + '\n'; if (rest[1]) { vfs.write(c.P(rest[1]), text, { mkdirs: true }); c.o(`wrote ${c.P(rest[1])}\n`); } else c.o(text); return 0; }
    throw new Error(`unknown subcommand "${sub}". Try: ${cmd} help`);
  } catch (e) { c.e(`${cmd}: ${e.message}\n`); return 1; }
}
