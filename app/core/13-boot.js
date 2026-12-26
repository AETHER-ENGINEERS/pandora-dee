/* =====================================================================
   BOOT
   ===================================================================== */
(async function boot() {
  setTimeout(() => $('#logo').classList.remove('glitch'), 1200);
  input.value = ls.get('draft', ''); autosize();
  if (!(await vfs.load())) seedFs();
  await undoArm();   // from here on every change to the vault is a step she can undo (modules/vault_undo.js)
  await applyPendingSettings();
  await movingDay();
  layoutInit(); applyLook(); dragScrollInit(); findInit();
  $('#btnFileRename').onclick = () => editing && renameLeaf(editing); $('#btnTidy').onclick = () => tidyWorkshops();
  ensureMemory(); ensureSteering(); ensureHeartbeatFile(); ensureMcpFile(); vmemSyncSoon();
  MCP.cfgText = vfs.isFile(MCP_PATH) ? vfs.read(MCP_PATH) : ''; mcpReload();
  renderTree(); renderTasks(); termBanner(); updateShellChip();
  initJade(); ollayaCheck();
  const bbBoot = loadEmbeddedBusybox();
  await loadSessions();
  const last = ls.get('lastSession', null);
  if (last && sessions.find(s => s.id === last)) await openSession(last); else if (!last && sessions.length) await openSession([...sessions].sort((a, b) => (b.updated || 0) - (a.updated || 0))[0].id); else newSession();   // no pointer (storage lost): reopen the newest chat
  await loadOllamaLib();
  await connect();
  loadSchedules();
  await bbBoot; if (!cur?.messages.length) renderEmpty();
  flowsInit();
  apiApply();
  bgSync();
  setTab('chat');
})();
// console/test hook
Object.assign(window, { HB_DEFAULT_PROMPT, sisAsk, PACE, paceOf, paceAdd, paceReady, paceTick, paceItem, paceEvent, batchText, bridgeSpoken, bridgeFinal, bridgeQuiet, quietNote, asksRead, asksWrite, asksTick, askNote, askTurnText, QUIET_NOTES, bridgeFree, vecGuard, friendFolder, friendIds, bridgeAtelierNote, speakerOf, bridgeNamesMe, bridgeForLine, bridgeTail, vecAddressee, dcAddressee, bridgeRedact, bridgeErrorNote, bridgeMayNote, bridgeTurnDone, bridgeOut, compactSysNow, transcriptOf, voiceTest: { vecName: id => vecName(id), dcName: id => dcName(id), relReset: () => { relNameCache.at = 0; }, vec: () => VEC, dc: () => DC, setS: o => Object.assign(S, o), defaults: () => ({ embedOn: DEFAULTS.embedOn, memoryRag: DEFAULTS.memoryRag }), cur: () => cur, compact: o => compactHistory(o), busy: () => compacting } });
Object.defineProperty(window, 'cur', { get: () => cur }); Object.defineProperty(window, 'humanTurn', { get: () => humanTurn }); Object.defineProperty(window, 'models', { get: () => models }); Object.defineProperty(window, 'sessions', { get: () => sessions }); window.__vmem = { sync: vmemSync, rebuild: vmemRebuild, status: vmemStatus, search: vmemSearch, prefetch: memoryPrefetch, reset: () => { vmemCtx = { q: '', hits: null }; } };
Object.assign(window, { UNDO, vaultUndoTool, undoTurnStart, undoArm, undoRun, CU_NOTES, importNotes, importAny, htmlToMd, docxToMd, zipStore, openFind, closeFind, findGo, findReplace, findReplaceAll, Find, renderTree, openDirs, noteBack, treeMenu, renameLeaf, renameWorkshop, deleteWorkshop, tidyWorkshops, layoutApply, layoutInit, uiZoom, withModel, pandoraPath, movingDay, migrateBackup, MIGRATION_LOG, DC, dcInviteUrl, dcConnect, dcStop, dcIncoming, dcPoll, dcCall, dcWake, dcScope, dcFilterTools, discordTool, dcInboxAdd, DC_INBOX, tfjsSource, replyBar, replyText, replyRetry, replyRetrySync, setNoteMode, renderNotePreview, openSettings, scheduleTool, addSchedule, saveSchedules, renderSchedules, TOOL_DEFS, flowRecordsLoad, flowDelete, flowHelp, cronLog, SchedBusy, crontabShell, jadeShell, flowShell, tplBlock, tplExec, renderTplSettings, schedKindFill, flowRun, flowRunByName, flowList, flowFind, flowSave, flowValidate, flowTool, flowClean, FlowRuns, FlowTrig, flowsRender, FUI, flowNoteCheck, flowTick, flowsArm, runNodeScript, jadeBridge, decideData, askOnce, runShellLine, kvOp, jvDialog, tplHydrate, tplRender, tplCompile, tplPages, TplState, tplInsertFlow, jvDate, addScheduleKind, runScheduleKind, Sched, schedTick, saveSettings, VEC, vecConnect, vecStop, vecPoll, vecIncoming, vectorTool, notifyPartnerTool, vecWake, vecScope, vecFilterTools, vecInboxAdd, VEC_INBOX, XWAKE, xdcPump, compactDue, compactHistory, compactActions, compactNotesBlock, LIB, libNote, libFlush, libRestore, libConnect, libQueueAll, libTool, libDir, bookChapter, storyBookPath: (s) => storyBookPath(s), memoryDigest, recentChanges, ownJournal, openThreads, coordCurrent, chronicleToday, lettersWaiting, MEMCTX, resultCap, ctxNoteAdd, ctxTurnStart, contextReport, showContext, SIS, sisSaveNow, sisBusy, sisBeat, sisName, sisSign, chronicleAdd, chronicleRecent, journalWindow, journalEntries, journalWhenQuiet, sisLoad, sisList, sisFind, sisAsk, sisPump, sisWake, sisWrite, sisToPartner, sisBadge, lettersTool, sisNote, sisRoundDue, sisRoundText, sisRoundDone, SIS_LETTERS, seedJadeLink, xdcSendUpdate, XDC_JADE, setNoteMode, XDC, XdcDB, unzip, zipStore, xdcInstall, xdcInstallBytes, xdcInstallFromVault, xdcRefresh, openApp, closeApp, appsTool, xdcPage, setTab, httpRequest, fillSecrets, redactSecrets, secretsMap, resolveFile, vaultBlobUrl, addImagesToNote, saveImageFile, md, openSettings, TrajDB, exportTrajectories, trajRecorder, trajToOpenAI, trajToShareGPT, trajStats, fmtStamp, renderChat, buildApiMessages, newSession, chatEl, CTX, fitContext, contextReport, ctxLimit, estRequest, shrinkMessages, ctxLearn, isCtxError, sqliteModule, runSqliteCli, isSqliteBytes, idb, mpyAssets, runPython, MCP, mcpReload, mcpToolDefs, mcpAllTools, runCodemode, toolSearch, activeTools, systemPrompt, ls, inActiveHours, hbTick, openSession, runHeartbeat, hbIsAck, heartbeatBody, addAttachments, ATT, HB, buildBackup, importBackup, bgSync, providerChain, connect, toOpenAIMessages, getProv: () => ({ activeProv, models, client: client?.constructor?.name }), listSkills, steering, resendFrom, openFile2: openFile, vfs, openFile, Graph, noteHist, term, vaultIndex, $, memoryContext, journalSession, S, systemPrompt, runTool, userShell, Jade, PROV_REST }); Object.defineProperty(window, 'editing', { get: () => editing }); Object.defineProperty(window, 'running', { get: () => running });
