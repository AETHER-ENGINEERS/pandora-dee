function slash(text) {
  const [cmd, ...rest] = text.slice(1).split(/\s+/); const arg = rest.join(' ');
  if (cmd === 'new') { if (!running) newSession(); return; }
  if (cmd === 'model') { if (arg) { S.model = arg; saveSettings(); fillModelSelects(); toast(`Model set to ${esc(arg)}`, 'ok'); } else toast(`Model: ${esc(S.model || 'none')}. Available: ${esc(models.join(', ') || 'none')}`); return; }
  if (cmd === 'clear') { if (!running && cur) { cur.messages = []; saveSession(); renderChat(); } return; }
  if (cmd === 'rename') { if (arg) renameSession(arg); else startRename(); return; }
  if (cmd === 'delete') { if (cur) deleteSession(cur.id); return; }
  if (cmd === 'copy' || cmd === 'export') { copyText(chatMarkdown()).then?.(() => {}); toast('Chat copied as Markdown', 'ok'); return; }
  if (cmd === 'voice') { setVoice(!S.jadeVoice); return; }
  if (cmd === 'trajectories' || cmd === 'traj') { if (arg === 'export') { toast('Exporting the trajectory log…'); exportTrajectories().then(r => r && toast(`Exported ${r.count} of ${r.of} runs`, 'ok'), e => toast(`Export failed: ${esc(e?.message || String(e))}`, 'err')); return; } openSettings(); setTimeout(() => showSettingsSection('#trajSection'), 60); return; }
  if (cmd === 'inbox') { if (!vfs.isFile(VEC_INBOX)) vecInboxAdd({ from: '', chat: '', text: 'Inbox created.' }); openFile(VEC_INBOX, { mode: 'read' }); return; }
  if (cmd === 'vector') { openSettings(); setTimeout(() => showSettingsSection('#vecSection'), 60); return; }
  if (cmd === 'discord') { openSettings(); setTimeout(() => showSettingsSection('#dcSection'), 60); return; }
  if (cmd === 'context' || cmd === 'ctx') { showContext(); return; }
  if (cmd === 'compact') { if (running) return toast('Wait for the agent to finish first.'); compactHistory({ keepTurns: arg !== '' && Number.isFinite(+arg) ? +arg : +S.compactKeep, reason: 'manual' }); return; }
  if (cmd === 'schedule' || cmd === 'schedules' || cmd === 'cron') { setTab('sched'); return; }
  if (cmd === 'help') { toast('<b>/new</b> new branch · <b>/rename name</b> · <b>/delete</b> this branch · <b>/copy</b> as Markdown · <b>/compact</b> summarise old turns · <b>/context</b> what fills the context · <b>/inbox</b> Vector messages for you · <b>/vector</b> bot settings · <b>/discord</b> Discord bot settings · <b>/trajectories</b> [export] fine-tuning log · <b>/clear</b> messages · <b>/model name</b> · <b>/voice</b> toggle speech · <b>/schedule</b> scheduled prompts · <b>/remember text</b> · <b>/memory</b> open memory · <b>/journal</b> journal this chat now · <b>/skill:name</b> run a skill · <b>/skills</b> · <b>/export</b> [config] · <b>/heartbeat</b> [edit] · <b>/mcp</b> [reconnect] · <b>/soul</b> · <b>/agents</b> · <b>/config</b>'); return; }
  if (cmd === 'remember') { if (!arg) return toast('Usage: /remember something worth keeping'); try { toast(esc(memorySave(arg, 'notes').msg), 'ok'); } catch (e) { toast(esc(e.message), 'err'); } return; }
  if (cmd === 'memory') { ensureMemory(); openFile(MEM_PATH, { mode: 'read' }); return; }
  if (cmd === 'journal') { if (!cur?.messages.length) return toast('Nothing to journal in this chat yet.'); toast('Writing the journal…'); journalSession(cur); return; }
  if (cmd === 'skills') { const all = listSkills(); toast(all.length ? all.map(x => `<b>/skill:${esc(x.name)}</b>${x.off ? ' (off)' : ''}`).join(' · ') : 'No skills yet. Ask Pandora to create one.'); return; }
  if (cmd === 'soul') { ensureSteering(); openFile(SOUL_PATH, { mode: 'edit' }); return; }
  if (cmd === 'agents') { ensureSteering(); openFile(agentsFiles()[0] || AGENTS_PATH, { mode: 'edit' }); return; }
  if (cmd === 'mcp') {
    const [sub, srvName] = rest;
    if (sub === 'reconnect') { const list = srvName ? [MCP.servers.get(srvName)].filter(Boolean) : [...MCP.servers.values()].filter(x => x.cfg.enabled !== false && x.state !== 'invalid'); Promise.all(list.map(mcpConnect)).then(() => toast(list.map(x => `${esc(x.name)}: ${esc(x.state)}`).join(' · ') || 'No servers', 'ok')); return; }
    openSettings(); setTimeout(() => showSettingsSection('#mcpSection'), 60); return;
  }
  if (cmd === 'heartbeat') { if (arg === 'edit') { ensureHeartbeatFile(); openFile(HB_PATH, { mode: 'edit' }); } else runHeartbeat({ manual: true }); return; }
  if (cmd === 'export') { exportBackup(arg === 'config' ? 'config' : 'full'); return; }
  if (cmd === 'config') return openSettings();
  toast(`Unknown command /${esc(cmd)}. Try /help.`, 'err');
}

