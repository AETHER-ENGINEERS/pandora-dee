/* =====================================================================
   ENHANCED — the switches for what this build adds from Jade Vault (2.18.2 onward, now 2.26.2). Every one starts off; nothing new
   runs, shows a tab or reaches the model until it is turned on in Config. Each tool has its own switch here
   (in Jade Vault the senses switch also took the phone, SSH, think … tools with it).
   ===================================================================== */
function enhToolOn(n) {
  switch (n) {
    case 'senses': return !!S.sensesOn;
    case 'look': case 'litert': case 'onnx': return !!S.lookOn;
    case 'browser': return !!S.browserOn;
    case 'screen': return !!S.screenOn;
    case 'phone': return !!S.phoneOn;
    case 'sentry': return !!S.sentryOn;
    case 'ssh': return !!S.sshOn;
    case 'think': return !!S.thinkOn;
    case 'find_skill': return skillRouted();
    case 'delegate': return !!S.delegateOn;
    case 'chat_history': return !!S.chatHistoryOn && S.memoryOn !== false;
    case 'curiosity': return !!S.curiosityOn;
    case 'backup': return !!S.abOn;
    case 'playbook': return !!S.playbookOn;
    case 'vault_map': return !!S.vaultLociOn;
    case 'knowledge': return !!S.knowledgeOn;
    case 'sched': case 'gantt': return !!S.autonomyOn;
    case 'lisp': return !!S.lispOn;
    default: return false;
  }
}
/** what is visible follows the switches: the Playbooks tab, the playbook schedule kind, the Talk button */
function enhApply() {
  document.body.classList.toggle('pb-on', !!S.playbookOn);
  const opt = document.querySelector('#schedKind option[value="playbook"]'); if (opt) { opt.hidden = opt.disabled = !S.playbookOn; }
  const talk = document.getElementById('btnTalk'); if (talk) talk.hidden = !S.sensesOn;
  if (!S.playbookOn && document.body.dataset.screen === 'playbooks' && typeof setTab === 'function') setTab('chat');
  // Vault Loci (2.24): turned on, its app and its skill are put in place (once; an app she or you removed stays removed)
  // the knowledge graph (2.25): its button in Notes, and (turned on) its files and skill
  const kgb = document.getElementById('btnKnowledge'); if (kgb) kgb.hidden = !S.knowledgeOn;
  if (!S.knowledgeOn && document.body.dataset.screen === 'kg' && typeof setTab === 'function') setTab('files');
  if (S.knowledgeOn && typeof kgEnsure === 'function') { try { kgEnsure(); kgSeedSkill(); } catch {} }
  // the Queue and Plans (2.26): their buttons on Schedule, the scheduler's clock, its skill; Jade Lisp: its files
  for (const id of ['btnPlans', 'btnQueue']) { const b = document.getElementById(id); if (b) b.hidden = !S.autonomyOn; }
  if (!S.autonomyOn && ['gantt', 'auto'].includes(document.body.dataset.screen) && typeof setTab === 'function') setTab('sched');
  if (typeof AUTO !== 'undefined') { if (S.autonomyOn) { try { autoSeedSkill(); if (!AUTO.timer) autoStart(); } catch {} } else { clearInterval(AUTO.timer); AUTO.timer = null; } }
  if (S.lispOn && typeof lispSeed === 'function') { try { lispSeed(); } catch {} }
  if (S.vaultLociOn && typeof seedVaultLoci === 'function') { seedVaultLoci().catch(e => console.warn('Vault Loci not installed', e)); try { vmSeedSkill(); } catch {} }
}
function enhFillSettings() {
  for (const [id, k] of [['sLookOn', 'lookOn'], ['sUsbOn', 'usbOn'], ['sPlaybookOn', 'playbookOn'], ['sChatHistoryOn', 'chatHistoryOn'], ['sSkillRouterOn', 'skillRouterOn'], ['sVaultLociOn', 'vaultLociOn'], ['sKnowledgeOn', 'knowledgeOn'], ['sAutonomyOn', 'autonomyOn'], ['sLispOn', 'lispOn']]) { const e = document.getElementById(id); if (e) e.checked = !!S[k]; }
  const tr = document.getElementById('sToolRouter'); if (tr) tr.value = ['auto', 'on'].includes(S.toolRouter) ? S.toolRouter : 'off';
}
function enhReadSettings() {
  const ck = id => !!document.getElementById(id)?.checked, tr = document.getElementById('sToolRouter')?.value;
  return { lookOn: ck('sLookOn'), usbOn: ck('sUsbOn'), playbookOn: ck('sPlaybookOn'), chatHistoryOn: ck('sChatHistoryOn'), skillRouterOn: ck('sSkillRouterOn'), vaultLociOn: ck('sVaultLociOn'), knowledgeOn: ck('sKnowledgeOn'), autonomyOn: ck('sAutonomyOn'), lispOn: ck('sLispOn'), toolRouter: ['auto', 'on'].includes(tr) ? tr : 'off' };
}
enhApply();
Object.assign(window, { enhToolOn, enhApply, enhFillSettings, enhReadSettings });
