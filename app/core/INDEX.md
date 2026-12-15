# The core, file by file

Made by `app/tools/core_index.py`; run it again after moving or renaming functions.

The page is `app/page/page.html`. Its script is these leaves, in this order; each module is put in where its leaf marks it. What you read here is what ships: `app/build.py` only stitches the files together.

## core/01-start-storage-settings-companion.js

560 lines. Functions: `$`, `$$`, `esc`, `sleep`, `uid`, `fmtK`, `toast`, `idb`, `keepSettings`, `saveSettings`, `jadeHexRgb`, `jadeRgbHex`, `jadeMixHex`, `jadeContrastInk`, `resolveJadeTheme`, `Jade`, `renderJadeThemePicker`, `applyJadeTheme`, `renderJadeAppearancePicker`

## core/02-cron-filesystem-busybox.js

305 lines. Functions: `Cron`, `__bbExec`, `gunzipB64`, `classicGlue`, `bbSpawn`, `bbOnMessage`, `loadMainThreadHost`, `entriesForBb`, `bbRun`, `applyBbEntries`, `loadEmbeddedBusybox`, `concat`

Modules put in here, in order:

- `modules/vfs_disk.js`: `DISK`, `fsize`, `DK`, `DNode`, `VFS`
- `modules/seed.js`: `walk`, `seedFs`
- `modules/rust_core.js`: `NATIVE_NET`, `nb64`, `nunb64`, `netOn`, `netPump`, `nativeEligible`, `nativeFetch`
- `modules/vault_core.js`: `isNote`, `noteName`, `allNotes`, `stripCode`, `nameKey`, `noteLookup`, `resolveNote`, `nodeSig`, `noteParse`, `vaultParseSave`, `nativeParse`, `buildIndex`, `vaultIndex`, `noteTags`, `searchNotes`, `cleanPath`, `findExisting`, `readPath`, `writePath`, `renderTex`

## core/03-shell.js

204 lines. Functions: `tokenize`, `parse`, `globToRe`, `Shell`, `opts`, `inputs`, `splitLines`, `breToJs`, `fmtSize`, `fmtDate`

## core/04-shell-builtins-applets.js

240 lines. Functions: `unifiedDiff`

## core/05-node-terminal-ollama-tools.js

177 lines. Functions: `PROMPT`, `term`, `redraw`, `termPrint`, `termExec`, `termBanner`, `loadOllamaLib`, `setOllamaChip`, `fillModelSelects`, `readFull`, `resultCap`, `truncateHead`, `truncateTail`, `activeTools`

Modules put in here, in order:

- `modules/node_prelude.js`: `__pd`, `__norm`, `__fmt`, `__log`, `__isFile`, `__bigErr`, `__isDir`, `__parent`, `__err`, `__mkp`, `__kids`, `__enc`, `Dirent`, `__Exit`, `__sqliteApi`, `__sqliteModule`, `__track`, `Buffer`, `__mkHttp`, `__core`, `__mkRequire`, `__takeSync`, `__applySync`, `__jcall`
- `modules/providers.js`: `FetchOllama`, `toOpenAIMessages`, `OpenAICompat`, `AICordClient`, `makeClientFor`, `providerMissing`, `withTimeout`, `tryProvider`, `providerName`, `pickModel`, `isQuotaErr`, `restProvider`, `provResting`, `modelResting`, `modelFailover`, `restorePreferredModel`, `providerChain`, `activateProvider`, `connect`, `failover`, `maybeRestorePrimary`, `postWith`, `llmPost`

## core/06-decision-models.js

212 lines. Functions: `decName`, `ollayaBase`, `ollayaHeaders`, `ollayaErr`, `ollayaFetch`, `ollayaScan`, `ollayaDecide`, `ollayaCheck`, `tasksText`, `renderTasks`, `persistTasks`, `webSearch`, `webFetch`, `runTool`

## core/07-sessions-chat-rendering.js

299 lines. Functions: `loadSessions`, `saveSession`, `newSession`, `openSession`, `bsText`, `bsEntry`, `bsSnippet`, `branchSearch`, `bsDecorate`, `renderSessions`, `deleteSession`, `deleteAllSessions`, `renameSession`, `chatMarkdown`, `renderChatBar`, `md`, `copyText`, `atBottom`, `scrollDown`, `tidyOldHeader`, `userBlock`, `aiBlock`, `toolCard`, `chatStart`, `renderChat`, `thinkEl`, `errorEl`, `renderEmpty`

## core/08-agent-loop.js

108 lines. Functions: `systemPrompt`, `setState`, `sendLabel`, `setRunning`, `abort`, `send`, `updateQueueNote`, `editQueued`, `dropQueued`

## core/09-compaction-turn-loop-slash.js

455 lines. Functions: `compactSysNow`, `compactLogDir`, `compactLog`, `compactNotesBlock`, `compactActions`, `bookChapter`, `lastCompaction`, `windowStart`, `userTurnStarts`, `buildApiMessages`, `pairToolNames`, `speakerOf`, `transcriptOf`, `letterEl`, `compactEl`, `compactDue`, `compactHistory`, `toolParallelOK`, `toolGroups`, `agentLoop`, `roundNote`, `safeJson`, `slash`

Modules put in here, in order:

- `modules/vault_ui.js`: `todayStr`, `linkName`, `renderTree`, `renderTagBar`, `hl`, `runVaultSearch`, `searchTag`, `openFile`, `setNoteMode`, `slug`, `splitFrontmatter`, `renderNotePreview`, `scrollToHeading`, `toggleTask`, `setSaveState`, `saveNote`, `flushSave`, `noteBack`, `linkContext`, `renderNoteLinks`, `linkQuery`, `updateLinkSuggest`, `mdWrap`, `mdLine`, `createNoteFromLink`, `openToday`, `startNew`, `uploadFiles`, `buildGraph`, `graphStep`, `graphDraw`, `graphLoop`, `openGraph`, `graphPick`
- `modules/memory.js`: `memKey`, `ensureMemory`, `memoryLines`, `memorySave`, `memoryForget`, `memorySearch`, `memorySearchTool`, `memoryTool`, `bm25Tokens`, `BM25Okapi`, `memoryRank`, `memoryQuery`, `ctxChars`, `chronicleAdd`, `chronicleRecent`, `journalEntries`, `journalWindow`, `mdSections`, `keepTop`, `keepNewest`, `memoryDigest`, `dayOf`, `journalFiles`, `recentChanges`, `ownJournal`, `openThreads`, `coordCurrent`, `chronicleToday`, `lettersWaiting`, `memoryRagBlock`, `memoryContext`, `jMarks`, `journalWhenQuiet`, `journalSession`, `scheduleJournal`
- `modules/storybook.js`: `storyRoom`, `storyBookPath`, `storyBook`, `storySys`, `storySession`, `storyShelf`
- `modules/embed.js`: `vmemWorkerSrc`, `vmemCall`, `vmemOpen`, `vmemPersist`, `vmemHash`, `vmemBlob`, `embedBase`, `embedModel`, `embedPrefix`, `ollamaEmbed`, `vmemEnsureDim`, `fmtLeft`, `embedTuningForm`, `embedProgressText`, `embedProgress`, `vmemPendingCount`, `embedTuning`, `vmemEmbedPending`, `vmemMemoryChunks`, `vmemJournalChunks`, `vmemNoteChunks`, `vmemReconcile`, `vmemSync`, `vmemSyncSoon`, `vmemStatus`, `vmemFtsQuery`, `vmemSearch`, `vmemAdd`, `vmemRemove`, `vmemRebuild`, `vmemCompare`, `journalPrefetch`, `memoryPrefetch`, `memorySearchHybrid`, `embeddingsTool`

## core/10-ui-wiring.js

269 lines. Functions: `setTab`, `flashTab`, `setView`, `openDrawer`, `closeDrawer`, `autosize`, `updateShellChip`, `jadeBubble`, `jadeMood`, `toolCaption`, `jadeReply`, `setVoice`, `applyJadeVisibility`, `initJade`, `startRename`, `endRename`, `fillVoices`, `showRange`, `fillOllayaModels`, `decAddr`, `decFill`, `decTry`, `openSettings`, `closeSettings`, `showProvFields`, `readProvFields`, `formCfg`

## core/11-scheduled-prompts.js

221 lines. Functions: `TZ`, `saveSchedules`, `relTime`, `clock`, `scheduleNext`, `schedWhen`, `schedCode`, `specFields`, `addSchedule`, `loadSchedules`, `schedTick`, `drainSchedules`, `runSchedule`, `schedNotify`, `scheduleTool`, `renderSchedules`, `presetFromCron`, `openSchedForm`, `syncSchedForm`

## core/12-mobile-glue.js

197 lines. Functions: `runTermCmd`, `completeTermWord`, `applyLook`, `peekBar`, `peekSession`, `peekUnsend`, `endPeek`, `peekQueue`, `peekSettle`, `hljsLoad`, `hljsBlock`

Modules put in here, in order:

- `modules/steer.js`: `stripComments`, `parseFront`, `ensureSteering`, `readCap`, `agentsFiles`, `listSkills`, `findSkill`, `steering`, `steeringContext`, `skillTool`, `expandSkillCommand`, `renderSkillsSettings`, `openSteer`, `resendFrom`, `updateSlashSuggest`
- `modules/extras.js`: `loadFbDraft`, `renderFbList`, `fillAuxModels`, `pick`, `b64enc`, `b64dec`, `rawDb`, `dbDump`, `dbRestore`, `isText`, `isConfigPath`, `buildBackup`, `backupHead`, `backupFilePieces`, `dbKeys`, `dbGet`, `backupStream`, `backupBlob`, `getDownloads`, `saveTextFile`, `backupPieces`, `isOutOfMemory`, `errText`, `exportBackup`, `readBackupFile`, `readBackupLines`, `importBackup`, `nativeBG`, `bgSync`, `bgState`, `bgFinished`, `nativeKiosk`, `renderKiosk`, `renderBgSettings`, `applyPendingSettings`
- `modules/heartbeat.js`: `ensureHeartbeatFile`, `heartbeatBody`, `hmToMin`, `inActiveHours`, `hbEveryMs`, `hbSetStatus`, `renderHbStatus`, `withModel`, `hbIsAck`, `runHeartbeat`, `hbTick`, `fillModelPicker`, `renderHbSettings`, `readHbSettings`
- `modules/attach.js`: `fmtKB`, `attachPath`, `downscaleImage`, `loadPdfJs`, `pdfText`, `addAttachments`, `renderAttachBar`, `attachmentBlock`, `attachmentChips`, `takeAttachments`, `composeUserMessage`
- `modules/mcp.js`: `mcpSafe`, `mcpToolName`, `ensureMcpFile`, `readMcpConfig`, `writeMcpConfig`, `mcpResolveValue`, `mcpExposureFor`, `McpHttpClient`, `mcpServerValidate`, `mcpConnect`, `mcpReload`, `mcpAllTools`, `mcpFind`, `mcpHasResources`, `mcpConnected`, `mcpTok`, `bm25`, `schemaHint`, `toolSearch`, `mcpCallRaw`, `mcpSaveBlob`, `mcpResultText`, `mcpRunTool`, `mcpToolDefs`, `mcpHandles`, `mcpPromptBlock`, `__fmt`, `text`, `__call`, `__tok`, `searchTools`, `describeTool`, `describeNamespace`, `image`, `store`, `load`, `runCodemode`, `renderMcpPanel`, `renderMcpSettings`, `readMcpSettings`
- `modules/python.js`: `wasmOk`, `mpyAssets`, `mpyClassic`, `runPython`
- `modules/sqlite_glue.js`: `__jvSqlite`
- `modules/sqlite_main.js`: `sqliteModule`, `isSqliteBytes`, `runSqliteCli`, `__jvSqliteBridge`
- `modules/ctxguard.js`: `ctxTurnStart`, `ctxNoteAdd`, `ctxKey`, `ctxRatio`, `ctxLimit`, `ctxReserve`, `ctxTarget`, `msgChars`, `toolsChars`, `estRequest`, `ctxLearn`, `isCtxError`, `clip`, `shrinkMessages`, `fitContext`, `contextReport`, `showContext`
- `modules/traj.js`: `fmtStamp`, `utcOffset`, `longToday`, `fmtWhen`, `fmtDur`, `setWhen`, `TrajDB`, `clone`, `trajRecorder`, `trajRate`, `rateBar`, `trajToOpenAI`, `trajToShareGPT`, `trajKeep`, `exportTrajectories`, `trajStats`, `renderTrajSettings`
- `modules/net.js`: `secretsMap`, `fillSecrets`, `redactSecrets`, `isPrivateHost`, `hostList`, `hostMatches`, `secretHosts`, `scriptSecrets`, `secretsIn`, `checkDestination`, `isTextType`, `httpRequest`, `renderSecrets`, `setSecretHosts`, `bridgeKnown`, `bridgeRedact`, `bridgeErrorNote`, `bridgeTurnDone`, `bridgeMayNote`, `bridgeOut`, `bridgeNamesMe`, `bridgeForLine`, `bridgeTail`, `bridgeAtelierNote`
- `modules/img.js`: `isImagePath`, `resolveFile`, `vaultBlobUrl`, `hydrateMedia`, `openLightbox`, `showImageFile`, `shrinkImage`, `saveImageFile`, `embedRef`, `insertAtCursor`, `isImageFile`, `addImagesToNote`
- `modules/xdc.js`: `XDC_USER`, `XdcDB`, `unzip`, `parseToml`, `xmime`, `xdcInstall`, `xdcInstallBytes`, `xdcInstallFromVault`, `xdcRefresh`, `xdcFind`, `xdcSendUpdate`, `xdcPublic`, `xdcDeliver`, `xdcResolve`, `xdcPage`, `xdcBootSrc`, `post`, `call`, `local`, `mkStore`, `asset`, `openApp`, `closeApp`, `renderApps`, `appMenu`, `zipStore`, `xdcExportToVault`, `xdcBrief`, `appsTool`
- `modules/xdcwake.js`: `restoreChat`, `xdcRealtime`, `xdcPump`, `xdcWakeJade`, `seedJadeLink`
- `modules/sisters.js`: `sisRead`, `sisLoad`, `sisSaveNow`, `sisSave`, `sisNamesSave`, `sisName`, `sisSign`, `sisKey`, `sisAgo`, `sisRooms`, `sisWaiting`, `sisList`, `sisFind`, `sisHop`, `sisWoke`, `sisAsk`, `sisResume`, `sisBusy`, `sisPump`, `sisLetterText`, `sisWake`, `sisWrite`, `sisToPartner`, `sisBadge`, `lettersTool`, `sisNote`, `sisQuiet`, `sisRoundDue`, `sisRoundText`, `sisRoundDone`, `sisBeat`, `sisBeatEvery`
- `modules/library.js`: `libDir`, `libWanted`, `libTool`, `libCall`, `libPath`, `libNote`, `libFlush`, `libQueueAll`, `libRestore`, `libConnect`, `libStatus`
- `modules/vector.js`: `npubShort`, `vecList`, `vecRole`, `vecName`, `vecEnsureName`, `vcall`, `vjson`, `vecConnect`, `vecStop`, `vecSchedule`, `vecRefreshCommunities`, `vecHearsAll`, `vecChannelAllowed`, `vecLearnChannel`, `vecNoteUnheard`, `vecAddressee`, `vecTriggered`, `vecPoll`, `vecIsDm`, `vecIncoming`, `blMax`, `blAwayMs`, `blTime`, `blSplit`, `blIsDense`, `blDenseIn`, `blOver`, `blKey`, `blLine1`, `blClock`, `blHeader`, `blNorm`, `blBridgeSenders`, `blPairs`, `blExplicit`, `blTrusted`, `blLearn`, `blBridged`, `blPairList`, `blEntryFor`
- `modules/discord.js`: `dcList`, `dcShort`, `dcRole`, `dcName`, `dcB64`, `dcCall`, `dcJson`, `dcConnect`, `dcStop`, `dcSchedule`, `dcRefresh`, `dcDirectory`, `dcChannelAllowed`, `dcAddressee`, `dcTriggered`, `dcText`, `dcPoll`, `dcIncoming`, `dcEnqueue`, `bridgeBusy`, `dcPump`, `dcSend`, `dcInboxAdd`, `dcTellPartner`, `dcNotifyPartner`, `dcWake`, `dcScope`, `dcFilterTools`, `dcGuard`, `dcScopedPrompt`, `dcTarget`, `dcWhere`, `discordTool`, `discordHistoryTool`, `renderDcSettings`, `dcInviteUrl`
- `modules/api.js`: `apiNative`, `apiTruthy`, `apiGenToken`, `apiApply`, `apiErr`, `apiPreview`, `apiClean`, `apiSessionInfo`, `apiParams`, `apiChat`, `safeArgs`, `apiStatus`, `apiHistory`, `apiChats`, `apiFlows`, `apiFlowRun`, `apiExampleUrl`, `renderApiSettings`, `apiReadFields`
- `modules/settings_tabs.js`: `setSettingsTab`, `filterSettings`, `showSettingsSection`, `initSettingsTabs`
- `modules/bridge.js`: `vfsStamp`, `nodeBytes`, `vfsChangesSince`, `applyNodeWrites`, `cloneSafe`, `runNodeScript`, `jvGpuShim`, `tfInitWorker`, `tfUsed`, `tfjsSource`, `runNode`, `jadeToolList`, `jadeBridge`, `decideData`, `askOnce`, `runAgentPrompt`, `kvOp`, `jvDialog`, `runShellLine`, `shArgs`, `shShow`, `jadeShell`, `flowShell`
- `modules/cron.js`: `schedIsJob`, `cronMacro`, `schedLabel`, `addScheduleKind`, `cronLog`, `runScheduleKind`, `schedKindSync`, `schedKindFill`, `schedKindSubmit`, `shq`, `crontabLine`, `parseCrontab`, `crontabAdd`, `crontabShell`
- `modules/flows.js`: `flowExt`, `flowSafe`, `flowFiles`, `flowRead`, `flowList`, `flowFind`, `flowWalk`, `flowClean`, `flowSave`, `flowDelete`, `flowToolNames`, `flowValidate`, `jvDate`, `flowExprMain`, `flowExprWorker`, `flowEvalJobs`, `flowCtxView`, `flowResolve`, `FlowStop`, `FlowStepError`, `flowClip`, `flowRecordsLoad`, `flowRecord`, `flowLines`, `flowMatch`, `flowRunByName`, `flowRun`, `flowSeqIn`, `flowSeq`, `flowStep`, `flowExec`, `flowNoteOp`, `flowTriggerText`, `flowWatchPath`, `flowWatchSig`, `flowSigDiff`, `flowsChanged`, `flowsArm`, `flowFire`, `flowTick`
- `modules/templates.js`: `tplDir`, `tplYaml`, `tplPages`, `__tplLib`, `tplCompile`, `tplAllow`, `tplContext`, `tplExec`, `tplMd`, `tplRenderOps`, `tplRunQueued`, `tplBlock`, `tplHydrate`, `tplRender`, `tplList`, `tplInsertFlow`, `tplPut`, `renderTplSettings`, `tplReadFields`
- `modules/replybar.js`: `replyTurnEnd`, `replyTurn`, `replyText`, `replyBar`, `replyRetrySync`, `replyRetry`
- `modules/world.js`: `NA`, `naHas`, `naJson`, `wSleep`, `wStamp`, `wRound`, `worldPerm`, `sensesAllowed`, `worldAssetUrl`, `wXhr`, `wBlobUrl`, `wRunScript`, `senseDevice`, `senseBattery`, `senseWifi`, `senseLocation`, `senseList`, `wStats`, `senseRead`, `wSave`, `wSameBytes`, `wModelCheck`, `wModelFetch`, `openCamera`, `camFrame`, `cameraSnap`, `cameraWatch`, `recordStream`, `cameraClip`, `micStream`, `micRecord`, `micLevel`, `wLoadImage`, `wImageToJpegB64`, `lookQueuePath`, `lookVideo`, `lookDir`, `lookTool`, `worldFlushViews`, `litertLoad`
- `modules/vfs_disk_ui.js`: `diskSync`
- `modules/browser_agent.js`: `browserAgentFactory`
- `modules/browser_tool.js`: `brHas`, `brCall`, `brAgent`, `brJ`, `brSettle`, `brLine`, `brFormat`, `brPage`, `brEls`, `brTarget`, `browserTool`
- `modules/phone_tool.js`: `phoneSdk`, `phoneNeeds`, `phoneAsync`, `phoneEnsure`, `phoneApprove`, `wAudioMime`, `phoneSoundPlay`, `phoneTone`, `phoneSoundStop`, `phoneDays`, `phoneTool`
- `modules/screen_tool.js`: `screenCall`, `screenStatus`, `screenTool`
- `modules/sentry_tool.js`: `syToast`, `syHas`, `syCat`, `syNum`, `syDefault`, `sySystemsOf`, `sentryNormalize`, `sentryRead`, `sentryWrite`, `sentryApply`, `sentryPatch`, `sentryWatch`, `syLog`, `syAck`, `sentryBoot`, `sentryAllows`, `syHelp`, `syCost`, `syListing`, `syOn`, `sentryTool`, `sentryUiRender`
- `modules/ssh_tool.js`: `sshCall`, `sshOp`, `sshHosts`, `sshFind`, `sshPublic`, `sshSaveHost`, `sshSentryOk`, `sshConfirmNeeded`, `sshTool`, `sshUiRender`, `sshUiCommit`
- `modules/think_tool.js`: `thClamp`, `thCap`, `thEstTok`, `thNewTree`, `thNode`, `thPath`, `thBudget`, `thExpand`, `thNodeScore`, `thAddEvals`, `thQ`, `thCandidates`, `thSelect`, `thBest`, `thAdvArray`, `thAdvantages`, `thFeatures`, `thReward`, `thRender`, `thValidateVerifier`, `thStateText`, `thSave`, `thLoad`, `thAppend`, `thGet`, `thAppendMany`, `thLogStep`, `thRunVerifier`, `thCheck`, `thTypeOf`, `thPropose`, `thAuto`, `thinkTool`
- `modules/skill_router.js`: `skillActive`, `skillRouted`, `skillStat`, `vmemSkillChunks`, `searchText`, `skillSearch`, `skillPrefetch`, `skillLines`, `findSkillTool`
- `modules/delegate_tool.js`: `delegateAllowed`, `delegateTool`
- `modules/chat_history.js`: `chDay`, `chMetas`, `chLoad`, `chResolve`, `chCap`, `chEntry`, `chChunks`, `chPurge`, `chIndexSync`, `chEmbed`, `chatHistoryTool`
- `modules/curiosity.js`: `cuClamp`, `cuDaypart`, `cuNewAct`, `cuNewState`, `cuAct`, `cuPredict`, `cuLP`, `cuTemperature`, `cuScores`, `cuPick`, `cuMeasured`, `cuReward`, `cuUpdate`, `cuNextDelay`, `cuHm`, `cuInWindow`, `cuNextAt`, `ensureCuFile`, `cuUserNotes`, `cuState`, `cuSave`, `cuOpts`, `cuEnabledIds`, `cuDay`, `cuToday`, `cuSkipPath`, `cuSnapshot`, `cuDiff`, `spWords`, `spKey`, `spLearned`, `spSame`, `spRun`, `spSlug`, `spDay`, `spTime`, `spItem`, `spPaused`, `spAfter`, `spPromptBlock`
- `modules/autobackup.js`: `abCfg`, `abHex`, `abSha`, `abGzip`, `abGunzip`, `abKey`, `abEncrypt`, `abDecrypt`, `abDecode`, `abReadBackup`, `abMake`, `abCall`, `abSetStatus`, `runAutoBackup`, `abList`, `abRestore`, `abTick`, `backupTool`, `abRenderStatus`, `abFillSettings`, `abReadSettings`, `abWithForm`
- `modules/tool_router.js`: `trHidden`, `trUsedNames`, `trQuery`, `routeTools`, `moreToolsTool`
- `modules/playbook.js`: `pbNeed`, `pbTokens`, `pbParse`, `pbTruthy`, `pbNumLike`, `pbEq`, `pbStr`, `pbRegex`, `pbText`, `pbEval`, `pbCompile`, `pbScope`, `pbExpr`, `pbInterp`, `pbRedact`, `pbHash`, `pbCanon`, `pbModule`, `pbValidate`, `pbSummary`, `pbFromLegacy`, `bsHasTarget`, `bsHost`, `bsHostOk`, `bsDesc`, `bsPageHelpers`, `bsPage`, `bsT`, `bsWaitTarget`, `pbRun`, `pbOutPath`, `pbName`, `pbPath`, `pbMigrate`, `pbLoad`, `pbIsApproved`, `pbApprove`, `pbRunUnattended`, `pbList`, `pbPlan`
- `modules/playbook_ui.js`: `pbEl`, `pbRunUi`, `pbBadge`, `pbSt`, `pbRender`, `pbListHtml`, `pbEditHtml`, `pbRunHtml`, `pbRunNamed`, `pbParseText`, `pbOpen`
- `modules/usb.js`: `usbCall`, `usbB64`, `usbDV`, `usbErr`, `JadeUSBDevice`, `usbMatch`, `usbNativeList`, `usbPicker`, `usbHex`, `usbText`, `usbBytes`, `usbName`, `usbVP`, `usbBrief`, `usbDevices`, `usbFind`, `usbAsk`, `usbTool`
- `modules/migrate.js`: `pandoraPath`, `migrationLog`, `sameBytes`, `migrationAside`, `migrateSettingPaths`, `migrateRuns`, `movingDay`, `migrateBackup`
- `modules/layout.js`: `uiZoom`, `uiClamp`, `uiVw`, `layoutPanes`, `layoutApply`, `layoutResized`, `layoutHandle`, `layoutPx`, `layoutHandles`, `layoutSettings`, `layoutInit`
- `modules/dragscroll.js`: `dragScrollEdges`, `dragScroll`, `dragScrollInit`
- `modules/tidy.js`: `keptWorkshop`, `filesUnder`, `cleanName`, `threadsTo`, `rethread`, `rethreadNote`, `renameLeaf`, `renameWorkshop`, `deleteWorkshop`, `emptyWorkshops`, `tidyWorkshops`, `treeMenu`
- `modules/findbar.js`: `findRegex`, `findScan`, `findCount`, `findScrollTo`, `findGo`, `findReplacement`, `findInsert`, `findReplace`, `findReplaceAll`, `openFind`, `findRefresh`, `closeFind`, `findInit`
- `modules/notes_import.js`: `impName`, `impPath`, `impSigil`, `impIso`, `impFront`, `impText`, `impSaveImage`, `htmlToMd`, `docxToMd`, `isKeepNote`, `keepToMd`, `importNotes`, `importAny`
- `modules/pairing.js`: `SEAS`
- `modules/enhanced.js`: `enhToolOn`, `enhApply`, `enhFillSettings`, `enhReadSettings`
- `modules/people.js`: `relLabels`, `relDossierFrom`, `relDossiers`, `relFind`, `relVars`, `relFill`, `relFillMsgs`, `relFillTools`, `relDossierTemplate`, `relNameFor`

## core/13-boot.js

32 lines. No top-level functions.
