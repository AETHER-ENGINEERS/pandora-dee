# The core, file by file

Made by `app/tools/core_index.py`; run it again after moving or renaming functions.

The page is `app/page/page.html`. Its script is these leaves, in this order; each module is put in where its leaf marks it. A module made of parts (`modules/flows.js`, say) lists them, one `/*@@leaf modules/flows/01-….js@@*/` line each, and its parts live in the folder of the same name. What you read here is what ships: `app/build.py` only stitches the files together.

## core/01a-start-storage-settings.js

50 lines. Functions: `$`, `$$`, `esc`, `sleep`, `uid`, `fmtK`, `toast`, `idb`, `keepSettings`, `saveSettings`

## core/01b-companion-themes.js

65 lines. Functions: `jadeHexRgb`, `jadeRgbHex`, `jadeMixHex`, `jadeContrastInk`, `resolveJadeTheme`

## core/01c-companion.js

371 lines. Functions: `Jade`

## core/01d-companion-pickers.js

82 lines. Functions: `renderJadeThemePicker`, `applyJadeTheme`, `renderJadeAppearancePicker`

## core/02a-cron.js

138 lines. Functions: `Cron`

## core/02b-filesystem.js

6 lines. No top-level functions.

Modules put in here, in order:

- `modules/vfs_disk.js`: `DISK`, `fsize`, `DK`, `DNode`, `VFS`
- `modules/seed.js`: `walk`, `seedFs`
- `modules/rust_core.js`: `NATIVE_NET`, `nb64`, `nunb64`, `netOn`, `netPump`, `nativeEligible`, `nativeFetch`
- `modules/vault_core.js`: `isNote`, `noteName`, `allNotes`, `stripCode`, `nameKey`, `noteLookup`, `resolveNote`, `nodeSig`, `noteParse`, `vaultParseSave`, `nativeParse`, `buildIndex`, `vaultIndex`, `noteTags`, `searchNotes`, `cleanPath`, `findExisting`, `readPath`, `writePath`, `renderTex`

## core/02c-busybox.js

161 lines. Functions: `__bbExec`, `gunzipB64`, `classicGlue`, `bbSpawn`, `bbOnMessage`, `loadMainThreadHost`, `entriesForBb`, `bbRun`, `applyBbEntries`, `loadEmbeddedBusybox`, `concat`

## core/03-shell.js

204 lines. Functions: `tokenize`, `parse`, `globToRe`, `Shell`, `opts`, `inputs`, `splitLines`, `breToJs`, `fmtSize`, `fmtDate`

## core/04a-shell-builtins.js

85 lines. No top-level functions.

## core/04b-shell-applets.js

155 lines. Functions: `unifiedDiff`

## core/05a-node-terminal.js

68 lines. Functions: `PROMPT`, `term`, `redraw`, `termPrint`, `termExec`, `termBanner`

Modules put in here, in order:

- `modules/node_prelude.js`: `__pd`, `__norm`, `__fmt`, `__log`, `__isFile`, `__bigErr`, `__isDir`, `__parent`, `__err`, `__mkp`, `__kids`, `__enc`, `Dirent`, `__Exit`, `__sqliteApi`, `__sqliteModule`, `__track`, `Buffer`, `__mkHttp`, `__core`, `__mkRequire`, `__takeSync`, `__applySync`, `__jcall`

## core/05b-ollama-providers.js

18 lines. Functions: `loadOllamaLib`, `setOllamaChip`, `fillModelSelects`

Modules put in here, in order:

- `modules/providers.js`: `FetchOllama`, `toOpenAIMessages`, `OpenAICompat`, `AICordClient`, `makeClientFor`, `providerMissing`, `withTimeout`, `tryProvider`, `providerName`, `pickModel`, `isQuotaErr`, `restProvider`, `provResting`, `modelResting`, `modelFailover`, `restorePreferredModel`, `providerChain`, `activateProvider`, `connect`, `failover`, `maybeRestorePrimary`, `postWith`, `llmPost`

## core/05c-tools.js

91 lines. Functions: `readFull`, `resultCap`, `truncateHead`, `truncateTail`, `activeTools`

## core/06-decision-models.js

220 lines. Functions: `decName`, `ollayaBase`, `ollayaHeaders`, `ollayaErr`, `ollayaFetch`, `ollayaScan`, `ollayaDecide`, `ollayaCheck`, `tasksText`, `renderTasks`, `persistTasks`, `webSearch`, `webFetch`, `runTool`, `runToolHere`

## core/07-sessions-chat-rendering.js

299 lines. Functions: `loadSessions`, `saveSession`, `newSession`, `openSession`, `bsText`, `bsEntry`, `bsSnippet`, `branchSearch`, `bsDecorate`, `renderSessions`, `deleteSession`, `deleteAllSessions`, `renameSession`, `chatMarkdown`, `renderChatBar`, `md`, `copyText`, `atBottom`, `scrollDown`, `tidyOldHeader`, `userBlock`, `aiBlock`, `toolCard`, `chatStart`, `renderChat`, `thinkEl`, `errorEl`, `renderEmpty`

## core/08-agent-loop.js

110 lines. Functions: `systemPrompt`, `setState`, `sendLabel`, `setRunning`, `abort`, `send`, `updateQueueNote`, `editQueued`, `dropQueued`

## core/09a-compaction-book.js

101 lines. Functions: `compactSysNow`, `compactLogDir`, `compactLog`, `compactNotesBlock`, `compactActions`, `bookChapter`, `lastCompaction`, `windowStart`, `userTurnStarts`

## core/09b-model-messages.js

72 lines. Functions: `buildApiMessages`, `pairToolNames`, `speakerOf`, `transcriptOf`

## core/09c-compaction-run.js

96 lines. Functions: `letterEl`, `compactEl`, `compactDue`, `compactHistory`

## core/09d-turn-loop.js

156 lines. Functions: `toolParallelOK`, `toolGroups`, `agentLoop`, `roundNote`, `safeJson`

## core/09e-slash.js

34 lines. Functions: `slash`

## core/09f-notes-memory-modules.js

4 lines. No top-level functions.

Modules put in here, in order:

- `modules/vault_ui.js`, in 4 parts:
  - `modules/vault_ui/01-tree-search.js` (65 lines): `todayStr`, `linkName`, `renderTree`, `renderTagBar`, `hl`, `runVaultSearch`, `searchTag`
  - `modules/vault_ui/02-note-screen.js` (140 lines): `openFile`, `setNoteMode`, `slug`, `splitFrontmatter`, `renderNotePreview`, `scrollToHeading`, `toggleTask`, `setSaveState`, `saveNote`, `flushSave`, `noteBack`, `linkContext`, `renderNoteLinks`
  - `modules/vault_ui/03-editing-links.js` (95 lines): `linkQuery`, `updateLinkSuggest`, `mdWrap`, `mdLine`, `createNoteFromLink`, `openToday`, `startNew`, `uploadFiles`
  - `modules/vault_ui/04-graph.js` (91 lines): `buildGraph`, `graphStep`, `graphDraw`, `graphLoop`, `openGraph`, `graphPick`
- `modules/memory.js`, in 5 parts:
  - `modules/memory/01-memory-notes.js` (132 lines): `memKey`, `ensureMemory`, `memoryLines`, `memorySave`, `memoryForget`, `memorySearch`, `memorySearchTool`, `memoryTool`
  - `modules/memory/02-bm25.js` (57 lines): `bm25Tokens`, `BM25Okapi`, `memoryRank`, `memoryQuery`
  - `modules/memory/03-chronicle.js` (48 lines): `ctxChars`, `chronicleAdd`, `chronicleRecent`, `journalEntries`, `journalWindow`
  - `modules/memory/04-branch-context.js` (165 lines): `mdSections`, `keepTop`, `keepNewest`, `memoryDigest`, `dayOf`, `journalFiles`, `recentChanges`, `ownJournal`, `openThreads`, `coordCurrent`, `chronicleToday`, `lettersWaiting`, `memoryRagBlock`, `memoryContext`
  - `modules/memory/05-journal.js` (64 lines): `jMarks`, `journalWhenQuiet`, `journalSession`, `scheduleJournal`
- `modules/storybook.js`: `storyRoom`, `storyBookPath`, `storyBook`, `storySys`, `storySession`, `storyShelf`
- `modules/embed.js`, in 5 parts:
  - `modules/embed/01-store-embeddings.js` (99 lines): `vmemWorkerSrc`, `vmemCall`, `vmemOpen`, `vmemPersist`, `vmemHash`, `vmemBlob`, `embedBase`, `embedModel`, `embedPrefix`, `ollamaEmbed`, `vmemEnsureDim`
  - `modules/embed/02-progress.js` (82 lines): `fmtLeft`, `embedTuningForm`, `embedProgressText`, `embedProgress`, `vmemPendingCount`, `embedTuning`, `vmemEmbedPending`
  - `modules/embed/03-what-to-index.js` (86 lines): `vmemMemoryChunks`, `vmemJournalChunks`, `vmemNoteChunks`, `vmemReconcile`, `vmemSync`, `vmemSyncSoon`, `vmemStatus`
  - `modules/embed/04-search-memory.js` (103 lines): `vmemFtsQuery`, `vmemSearch`, `vmemAdd`, `vmemRemove`, `vmemRebuild`, `vmemCompare`, `journalPrefetch`, `memoryPrefetch`, `memorySearchHybrid`
  - `modules/embed/05-tool.js` (40 lines): `embeddingsTool`

## core/10a-ui-wiring.js

51 lines. Functions: `setTab`, `flashTab`, `setView`, `openDrawer`, `closeDrawer`, `autosize`, `updateShellChip`

## core/10b-companion-glue.js

218 lines. Functions: `jadeBubble`, `jadeMood`, `toolCaption`, `jadeReply`, `setVoice`, `applyJadeVisibility`, `initJade`, `startRename`, `endRename`, `fillVoices`, `showRange`, `fillOllayaModels`, `decAddr`, `decFill`, `decTry`, `openSettings`, `closeSettings`, `showProvFields`, `readProvFields`, `formCfg`

## core/11-scheduled-prompts.js

221 lines. Functions: `TZ`, `saveSchedules`, `relTime`, `clock`, `scheduleNext`, `schedWhen`, `schedCode`, `specFields`, `addSchedule`, `loadSchedules`, `schedTick`, `drainSchedules`, `runSchedule`, `schedNotify`, `scheduleTool`, `renderSchedules`, `presetFromCron`, `openSchedForm`, `syncSchedForm`

## core/12-mobile-glue.js

204 lines. Functions: `runTermCmd`, `completeTermWord`, `applyLook`, `peekBar`, `peekSession`, `peekUnsend`, `endPeek`, `peekQueue`, `peekSettle`, `hljsLoad`, `hljsBlock`

Modules put in here, in order:

- `modules/steer.js`: `stripComments`, `parseFront`, `ensureSteering`, `readCap`, `agentsFiles`, `listSkills`, `findSkill`, `steering`, `steeringContext`, `skillTool`, `expandSkillCommand`, `renderSkillsSettings`, `openSteer`, `resendFrom`, `updateSlashSuggest`
- `modules/extras.js`, in 4 parts:
  - `modules/extras/01-fallback-compaction-model.js` (43 lines): `loadFbDraft`, `renderFbList`, `fillAuxModels`, `pick`
  - `modules/extras/02-backup.js` (255 lines): `b64enc`, `b64dec`, `rawDb`, `dbDump`, `dbRestore`, `isText`, `isConfigPath`, `buildBackup`, `backupHead`, `backupWants`, `backupExtraRecords`, `restoreExtras`, `backupFilePieces`, `dbKeys`, `dbGet`, `backupStream`, `backupBlob`, `getDownloads`, `saveTextFile`, `backupPieces`, `isOutOfMemory`, `errText`, `exportBackup`, `readBackupFile`, `readBackupLines`, `importBackup`
  - `modules/extras/03-background-mode.js` (46 lines): `nativeBG`, `bgSync`, `bgState`, `bgFinished`, `nativeKiosk`, `renderKiosk`, `renderBgSettings`
  - `modules/extras/04-settings-copy.js` (8 lines): `applyPendingSettings`
- `modules/heartbeat.js`: `ensureHeartbeatFile`, `heartbeatBody`, `hmToMin`, `inActiveHours`, `hbEveryMs`, `hbSetStatus`, `renderHbStatus`, `withModel`, `hbIsAck`, `runHeartbeat`, `hbTick`, `fillModelPicker`, `renderHbSettings`, `readHbSettings`
- `modules/attach.js`: `fmtKB`, `attachPath`, `downscaleImage`, `loadPdfJs`, `pdfText`, `addAttachments`, `renderAttachBar`, `attachmentBlock`, `attachmentChips`, `takeAttachments`, `composeUserMessage`
- `modules/mcp.js`, in 5 parts:
  - `modules/mcp/01-client.js` (127 lines): `mcpSafe`, `mcpToolName`, `ensureMcpFile`, `readMcpConfig`, `writeMcpConfig`, `mcpResolveValue`, `mcpExposureFor`, `McpHttpClient`
  - `modules/mcp/02-servers-tool-search.js` (87 lines): `mcpServerValidate`, `mcpConnect`, `mcpReload`, `mcpAllTools`, `mcpFind`, `mcpHasResources`, `mcpConnected`, `mcpTok`, `bm25`, `schemaHint`, `toolSearch`
  - `modules/mcp/03-calls-declarations.js` (76 lines): `mcpCallRaw`, `mcpSaveBlob`, `mcpResultText`, `mcpRunTool`, `mcpToolDefs`, `mcpHandles`, `mcpPromptBlock`
  - `modules/mcp/04-codemode.js` (79 lines): `__fmt`, `text`, `__call`, `__tok`, `searchTools`, `describeTool`, `describeNamespace`, `image`, `store`, `load`, `runCodemode`
  - `modules/mcp/05-settings-shell.js` (72 lines): `renderMcpPanel`, `renderMcpSettings`, `readMcpSettings`, `mcpShell`
- `modules/python.js`: `wasmOk`, `mpyAssets`, `mpyClassic`, `runPython`
- `modules/sqlite_glue.js`: `__jvSqlite`
- `modules/sqlite_main.js`: `sqliteModule`, `isSqliteBytes`, `runSqliteCli`, `__jvSqliteBridge`
- `modules/ctxguard.js`: `ctxTurnStart`, `ctxNoteAdd`, `ctxKey`, `ctxFor`, `ctxParse`, `ctxLines`, `ctxRatio`, `ctxLimit`, `ctxReserve`, `ctxTarget`, `msgChars`, `toolsChars`, `estRequest`, `ctxLearn`, `isCtxError`, `clip`, `shrinkMessages`, `fitContext`, `contextReport`, `showContext`
- `modules/traj.js`: `fmtStamp`, `utcOffset`, `longToday`, `fmtWhen`, `fmtDur`, `setWhen`, `TrajDB`, `clone`, `trajRecorder`, `trajRate`, `rateBar`, `trajToOpenAI`, `trajToShareGPT`, `trajKeep`, `exportTrajectories`, `trajStats`, `renderTrajSettings`
- `modules/net.js`, in 7 parts:
  - `modules/net/01-request-guards.js` (102 lines): `secretsMap`, `fillSecrets`, `redactSecrets`, `isPrivateHost`, `hostList`, `hostMatches`, `secretHosts`, `scriptSecrets`, `secretsIn`, `checkDestination`, `isTextType`, `httpRequest`
  - `modules/net/02-secrets-config.js` (35 lines): `renderSecrets`, `setSecretHosts`
  - `modules/net/03-redaction.js` (70 lines): `bridgeKnown`, `bridgeRedact`, `bridgeErrorNote`, `bridgeTurnDone`, `bridgeMayNote`, `bridgeOut`
  - `modules/net/04-addressing.js` (67 lines): `bridgeNamesMe`, `bridgeForLine`, `bridgeFree`, `bridgeRoomNote`, `bridgeTail`, `bridgeAtelierNote`
  - `modules/net/05-dm-friends.js` (68 lines): `friendIds`, `friendAllTools`, `bridgeDmScope`, `friendHere`, `friendFolder`, `friendPath`, `friendFile`, `friendFiles`, `friendNote`, `friendApprove`
  - `modules/net/06-pace.js` (141 lines): `paceKey`, `paceOf`, `paceHear`, `paceAdd`, `paceReady`, `paceItem`, `paceBusy`, `paceTick`, `paceEvent`, `paceTool`, `batchText`, `bridgeSpoken`, `bridgeFinal`, `bridgeQuiet`, `quietNote`
  - `modules/net/07-asks.js` (77 lines): `asksRead`, `asksWrite`, `askHours`, `askTell`, `askPartner`, `asksTool`, `askNote`, `askInboxOpen`, `askTurnText`, `askWake`, `asksTick`
- `modules/img.js`: `isImagePath`, `resolveFile`, `vaultBlobUrl`, `hydrateMedia`, `openLightbox`, `showImageFile`, `shrinkImage`, `saveImageFile`, `embedRef`, `insertAtCursor`, `isImageFile`, `addImagesToNote`
- `modules/xdc.js`, in 4 parts:
  - `modules/xdc/01-zip-install-updates.js` (100 lines): `XDC_USER`, `XdcDB`, `unzip`, `parseToml`, `xmime`, `xdcInstall`, `xdcInstallBytes`, `xdcInstallFromVault`, `xdcRefresh`, `xdcFind`, `xdcSendUpdate`, `xdcPublic`, `xdcDeliver`
  - `modules/xdc/02-frame-page.js` (90 lines): `xdcResolve`, `xdcPage`, `xdcBootSrc`, `post`, `call`, `local`, `mkStore`, `asset`
  - `modules/xdc/03-screens.js` (89 lines): `openApp`, `closeApp`, `renderApps`, `appMenu`, `zipStore`, `xdcExportToVault`
  - `modules/xdc/04-apps-tool.js` (41 lines): `xdcBrief`, `appsTool`
- `modules/xdcwake.js`: `restoreChat`, `xdcRealtime`, `xdcPump`, `xdcWakeJade`, `seedJadeLink`
- `modules/sisters.js`: `sisRead`, `sisLoad`, `sisSaveNow`, `sisSave`, `sisNamesSave`, `sisName`, `sisSign`, `sisKey`, `sisAgo`, `sisRooms`, `sisWaiting`, `sisList`, `sisFind`, `sisHop`, `sisWoke`, `sisAsk`, `sisResume`, `sisBusy`, `sisPump`, `sisOwnText`, `sisLetterText`, `sisWake`, `sisWrite`, `sisToPartner`, `sisBadge`, `lettersTool`, `sisNote`, `sisQuiet`, `sisRoundDue`, `sisRoundText`, `sisRoundDone`, `sisBeat`, `sisBeatEvery`
- `modules/library.js`: `libDir`, `libWanted`, `libTool`, `libCall`, `libSafeName`, `libOwnName`, `libPath`, `libNote`, `libFlush`, `libQueueAll`, `libRestore`, `libConnect`, `libStatus`
- `modules/vector.js`, in 7 parts:
  - `modules/vector/01-bridge-polling.js` (164 lines): `npubShort`, `vecList`, `vecRole`, `vecName`, `vecEnsureName`, `vcall`, `vjson`, `vecConnect`, `vecStop`, `vecSchedule`, `vecRefreshCommunities`, `vecHearsAll`, `vecChannelAllowed`, `vecLearnChannel`, `vecNoteUnheard`, `vecAddressee`, `vecTriggered`, `vecPoll`, `vecIsDm`, `vecIncoming`
  - `modules/vector/02-backlog-guard.js` (63 lines): `blMax`, `blAwayMs`, `blTime`, `blSplit`, `blIsDense`, `blDenseIn`, `blOver`, `blKey`, `blLine1`, `blClock`, `blHeader`, `blNorm`, `blBridgeSenders`, `blPairs`
  - `modules/vector/03-backlog-mirror.js` (111 lines): `blExplicit`, `blTrusted`, `blLearn`, `blBridged`, `blPairList`, `blEntryFor`, `blMirrored`, `blMirrorState`, `blRenderMirrorState`, `blCommOf`, `blCommIs`, `blPairedFor`, `blScoped`, `blCopyOk`, `mirrorLearnNote`, `mirrorExpect`, `mirrorSeen`, `mirrorTick`, `mirrorLine`, `blMissingLine`
  - `modules/vector/04-backlog-hold-tool.js` (151 lines): `blDigest`, `blRender`, `blSave`, `blPartSet`, `blMark`, `blAdd`, `blFromVector`, `blFromDiscord`, `blIsMine`, `blAt`, `blGate`, `blHold`, `blSafe`, `backlogTool`, `blPickerFill`, `blSettingsInit`
  - `modules/vector/05-digest-wake.js` (137 lines): `vecWriter`, `vecEnqueue`, `vecPump`, `vecEvent`, `vecInboxAdd`, `vecTellPartner`, `notifyPartnerTool`, `vecWake`
  - `modules/vector/06-scopes-tool.js` (141 lines): `vecScope`, `vecFilterTools`, `vecGuard`, `vecScopedPrompt`, `vecTarget`, `vectorTool`
  - `modules/vector/07-settings.js` (27 lines): `renderVecSettings`
- `modules/discord.js`, in 5 parts:
  - `modules/discord/01-bridge-polling.js` (158 lines): `dcList`, `dcShort`, `dcRole`, `dcName`, `dcB64`, `dcCall`, `dcJson`, `dcConnect`, `dcStop`, `dcSchedule`, `dcRefresh`, `dcDirectory`, `dcChannelAllowed`, `dcAddressee`, `dcTriggered`, `dcText`, `dcPoll`, `dcIncoming`, `dcEnqueue`
  - `modules/discord/02-sending-turns.js` (119 lines): `bridgeBusy`, `dcPump`, `dcSend`, `dcInboxAdd`, `dcTellPartner`, `dcNotifyPartner`, `dcWake`
  - `modules/discord/03-scopes-tool-archive.js` (137 lines): `dcScope`, `dcFilterTools`, `dcGuard`, `dcScopedPrompt`, `dcTarget`, `dcWhere`, `discordTool`, `discordHistoryTool`
  - `modules/discord/04-settings.js` (27 lines): `renderDcSettings`, `dcInviteUrl`
  - `modules/discord/05-apps.js` (41 lines): `appsSaid`, `appsPerson`, `appsSent`, `appsTake`, `appsNote`, `appsList`
- `modules/api.js`: `apiNative`, `apiTruthy`, `apiGenToken`, `apiApply`, `apiErr`, `apiPreview`, `apiClean`, `apiSessionInfo`, `apiParams`, `apiChat`, `safeArgs`, `apiStatus`, `apiHistory`, `apiChats`, `apiFlows`, `apiFlowRun`, `apiExampleUrl`, `renderApiSettings`, `apiReadFields`
- `modules/settings_tabs.js`: `setSettingsTab`, `filterSettings`, `showSettingsSection`, `initSettingsTabs`
- `modules/bridge.js`, in 3 parts:
  - `modules/bridge/01-bridge.js` (156 lines): `vfsStamp`, `nodeBytes`, `vfsChangesSince`, `applyNodeWrites`, `cloneSafe`, `runNodeScript`, `jvGpuShim`, `tfInitWorker`, `tfUsed`, `tfjsSource`, `runNode`
  - `modules/bridge/02-jade-api.js` (144 lines): `jadeToolList`, `jadeBridge`, `decideData`, `askOnce`, `runAgentPrompt`, `kvOp`, `jvDialog`, `runShellLine`
  - `modules/bridge/03-shell-commands.js` (103 lines): `shArgs`, `shShow`, `jadeShell`, `flowShell`
- `modules/cron.js`: `schedIsJob`, `cronMacro`, `schedLabel`, `addScheduleKind`, `cronLog`, `runScheduleKind`, `schedKindSync`, `schedKindFill`, `schedKindSubmit`, `shq`, `crontabLine`, `parseCrontab`, `crontabAdd`, `crontabShell`
- `modules/flows.js`, in 7 parts:
  - `modules/flows/01-storage-validation.js` (120 lines): `flowExt`, `flowSafe`, `flowFiles`, `flowRead`, `flowList`, `flowFind`, `flowWalk`, `flowClean`, `flowSave`, `flowDelete`, `flowToolNames`, `flowValidate`
  - `modules/flows/02-dates-expressions.js` (77 lines): `jvDate`, `flowExprMain`, `flowExprWorker`, `flowEvalJobs`, `flowCtxView`, `flowResolve`
  - `modules/flows/03-running.js` (159 lines): `FlowStop`, `FlowStepError`, `flowClip`, `flowRecordsLoad`, `flowRecord`, `flowLines`, `flowMatch`, `flowRunByName`, `flowRun`, `flowSeqIn`, `flowSeq`, `flowStep`, `flowExec`, `flowNoteOp`
  - `modules/flows/04-triggers.js` (69 lines): `flowTriggerText`, `flowWatchPath`, `flowWatchSig`, `flowSigDiff`, `flowsChanged`, `flowsArm`, `flowFire`, `flowTick`, `flowNoteCheck`, `flowsInit`
  - `modules/flows/05-ritual-tool-examples.js` (89 lines): `flowHelp`, `flowRunText`, `flowTool`, `flowCount`, `flowHasAgent`
  - `modules/flows/06-panel.js` (51 lines): `flowsPanel`, `flowsBadge`, `flowRunUi`, `flowsRender`, `fStatus`, `flowListHtml`, `flowRunHtml`
  - `modules/flows/07-editor.js` (178 lines): `pathGet`, `pathSet`, `flowEdOpen`, `flowEdHtml`, `flowAddSel`, `flowStepsHtml`, `flowSummary`, `flowFieldHtml`, `flowToolDesc`, `flowStepHtml`, `flowEdSync`, `flowEdErrors`, `flowEdTarget`, `flowEdInput`, `flowEdArr`, `flowEdNew`, `flowEdSave`, `flowStartRun`, `flowsInitUi`
- `modules/templates.js`: `tplDir`, `tplYaml`, `tplPages`, `__tplLib`, `tplCompile`, `tplAllow`, `tplContext`, `tplExec`, `tplMd`, `tplRenderOps`, `tplRunQueued`, `tplBlock`, `tplHydrate`, `tplRender`, `tplList`, `tplInsertFlow`, `tplPut`, `renderTplSettings`, `tplReadFields`
- `modules/replybar.js`: `replyTurnEnd`, `replyTurn`, `replyText`, `replyBar`, `replyRetrySync`, `replyRetry`
- `modules/world.js`, in 8 parts:
  - `modules/world/01-device-sensors.js` (131 lines): `NA`, `naHas`, `naJson`, `wSleep`, `wStamp`, `wRound`, `worldPerm`, `sensesAllowed`, `worldAssetUrl`, `wXhr`, `wBlobUrl`, `wRunScript`, `senseDevice`, `senseBattery`, `senseWifi`, `senseLocation`, `senseList`, `wStats`, `senseRead`
  - `modules/world/02-camera-mic.js` (90 lines): `wSave`, `wSameBytes`, `wModelCheck`, `wModelFetch`, `openCamera`, `camFrame`, `cameraSnap`, `cameraWatch`, `recordStream`, `cameraClip`, `micStream`, `micRecord`, `micLevel`
  - `modules/world/03-look.js` (49 lines): `wLoadImage`, `wImageToJpegB64`, `lookQueuePath`, `lookVideo`, `lookDir`, `lookTool`, `worldFlushViews`
  - `modules/world/04-litert-onnx.js` (178 lines): `litertLoad`, `wDims`, `wDetails`, `wFlat`, `tfliteQuant`, `wImageTensor`, `wTensorData`, `ortLoad`, `ortGpu`, `oxDet`, `oxMeta`, `onnxTool`, `litertGpu`, `litertTool`
  - `modules/world/05-senses-tool.js` (68 lines): `torchAct`, `vibrateAct`, `sensesTool`, `worldTool`
  - `modules/world/06-side-models.js` (71 lines): `visionOn`, `sttServer`, `sideModels`, `sideOnce`, `visionPrepass`, `visionNote`, `wavFromFloat`, `resampleTo`, `transcribeWav`, `transcribeFile`
  - `modules/world/07-hands-free.js` (181 lines): `wkTok`, `wkDist`, `wkWord`, `wakeParse`, `wakeGate`, `wakeChime`, `hfSet`, `hfAvailable`, `hfEngine`, `hfServerEngine`, `hfSoloEnter`, `hfSoloExit`, `hfStart`, `hfStop`, `hfBusy`, `hfLoop`, `hfListen`
  - `modules/world/08-settings.js` (40 lines): `worldFillSettings`, `worldPackCosts`, `worldReadSettings`, `worldScan`
- `modules/vfs_disk_ui.js`: `diskSync`
- `modules/browser_agent.js`: `browserAgentFactory`
- `modules/browser_tool.js`: `brHas`, `brCall`, `brAgent`, `brJ`, `brSettle`, `brLine`, `brFormat`, `brPage`, `brEls`, `brTarget`, `browserTool`
- `modules/phone_tool.js`: `phoneSdk`, `phoneNeeds`, `phoneAsync`, `phoneEnsure`, `phoneApprove`, `wAudioMime`, `phoneSoundPlay`, `phoneTone`, `phoneSoundStop`, `phoneDays`, `phoneTool`
- `modules/screen_tool.js`: `screenCall`, `screenStatus`, `screenTool`
- `modules/sentry_tool.js`: `syToast`, `syHas`, `syCat`, `syNum`, `syDefault`, `sySystemsOf`, `sentryNormalize`, `sentryRead`, `sentryWrite`, `sentryApply`, `sentryPatch`, `sentryWatch`, `syLog`, `syAck`, `sentryBoot`, `sentryAllows`, `syHelp`, `syCost`, `syListing`, `syOn`, `sentryTool`, `sentryUiRender`
- `modules/ssh_tool.js`: `sshCall`, `sshOp`, `sshHosts`, `sshFind`, `sshPublic`, `sshSaveHost`, `sshSentryOk`, `sshConfirmNeeded`, `sshTool`, `sshUiRender`, `sshUiCommit`
- `modules/think_tool.js`, in 5 parts:
  - `modules/think_tool/01-engine.js` (237 lines): `thClamp`, `thCap`, `thEstTok`, `thNewTree`, `thNode`, `thPath`, `thBudget`, `thExpand`, `thNodeScore`, `thAddEvals`, `thQ`, `thCandidates`, `thSelect`, `thBest`, `thAdvArray`, `thAdvantages`, `thFeatures`, `thReward`, `thRender`, `thValidateVerifier`, `thStateText`
  - `modules/think_tool/02-persistence.js` (28 lines): `thSave`, `thLoad`, `thAppend`, `thGet`, `thAppendMany`, `thLogStep`
  - `modules/think_tool/03-verifiers.js` (75 lines): `thRunVerifier`, `thCheck`
  - `modules/think_tool/04-typing-auto.js` (50 lines): `thTypeOf`, `thPropose`, `thAuto`
  - `modules/think_tool/05-tool.js` (94 lines): `thinkTool`
- `modules/skill_router.js`: `skillActive`, `skillRouted`, `skillStat`, `vmemSkillChunks`, `searchText`, `skillSearch`, `skillPrefetch`, `skillLines`, `findSkillTool`
- `modules/delegate_tool.js`: `delegateAllowed`, `delegateTool`
- `modules/work.js`: `workRead`, `workWrite`, `workTurn`, `workTail`, `workAtLimit`, `workSig`, `workWatch`, `workSqueeze`, `workSay`, `workSpeak`, `workWrapUp`, `workPause`, `workLetter`, `workWake`, `workScope`, `workNote`, `workTool`
- `modules/chat_history.js`: `chDay`, `chMetas`, `chLoad`, `chResolve`, `chCap`, `chWho`, `chEntry`, `chChunks`, `chPurge`, `chIndexSync`, `chEmbed`, `chatHistoryTool`
- `modules/curiosity.js`, in 4 parts:
  - `modules/curiosity/01-engine-state.js` (135 lines): `cuClamp`, `cuDaypart`, `cuNewAct`, `cuNewState`, `cuAct`, `cuPredict`, `cuLP`, `cuTemperature`, `cuScores`, `cuPick`, `cuMeasured`, `cuReward`, `cuUpdate`, `cuNextDelay`, `cuHm`, `cuInWindow`, `cuNextAt`, `ensureCuFile`, `cuUserNotes`, `cuState`, `cuSave`, `cuOpts`, `cuEnabledIds`, `cuDay`, `cuToday`
  - `modules/curiosity/02-reward-threads.js` (96 lines): `cuSkipPath`, `cuSnapshot`, `cuDiff`, `spWords`, `spKey`, `spLearned`, `spSame`, `spRun`, `spSlug`, `spDay`, `spTime`, `spItem`, `spPaused`, `spAfter`, `spPromptBlock`, `cuFinish`
  - `modules/curiosity/03-tool-wake.js` (144 lines): `cuMenuText`, `curiosityTool`, `curiosityToolNow`, `cuToolsNow`, `cuToolsText`, `cuToolsFrom`, `curiosityFilterTools`, `cuPrompt`, `runCuriosity`, `cuTick`
  - `modules/curiosity/04-settings.js` (19 lines): `cuRenderStatus`, `cuFillSettings`, `cuReadSettings`
- `modules/autobackup.js`: `abCfg`, `abHex`, `abSha`, `abGzip`, `abGunzip`, `abKey`, `abEncrypt`, `abDecrypt`, `abDecode`, `abReadBackup`, `abMake`, `abCall`, `abSetStatus`, `runAutoBackup`, `abList`, `abRestore`, `abTick`, `backupTool`, `abRenderStatus`, `abFillSettings`, `abReadSettings`, `abWithForm`
- `modules/vault_undo.js`: `undoHash`, `undoSnap`, `undoSig`, `undoSigNow`, `undoOn`, `undoStep`, `undoNew`, `undoSkip`, `undoNote`, `undoUnder`, `undoNoteMissingDirs`, `undoClose`, `undoInstall`, `undoArm`, `undoFreeze`, `undoThaw`, `undoSave`, `undoLabel`, `undoRun`, `undoTurnStart`, `undoPut`, `undoConflicts`, `undoOne`, `redoOne`, `undoWhen`, `undoBytes`, `undoLine`, `undoText`, `undoDiffPath`, `undoDiff`, `undoPick`, `undoFlushOutside`, `vaultUndoTool`
- `modules/sidecar.js`: `sidecarCfg`, `sidecarOn`, `sidecarGenToken`, `sidecarCall`, `sidecarPing`, `sidecarTool`, `sidecarStatusText`, `sidecarRenderStatus`, `sidecarFillSettings`, `sidecarReadSettings`
- `modules/hearth_link.js`: `hearthSha256`, `hearthHmac`, `hearthHex`, `hearthB64url`, `hearthCfg`, `hearthOn`, `hearthPrivate`, `hearthAuth`, `hearthCall`, `hearthSame`, `hearthApply`, `hearthQueue`, `hearthPending`, `hearthFlush`, `hearthHook`, `hearthFetch`, `hearthPull`, `hearthEvent`, `hearthFollow`, `hearthStart`, `hearthTool`, `hearthStatusText`, `hearthFillSettings`, `hearthReadSettings`
- `modules/seaside_bridge.js`: `seasideSlug`, `seasidePlaces`, `seasideCfg`, `seasideOn`, `seasideCall`, `seasideBytes`, `seasideTool`, `seasidePlacesReport`, `seasideJoin`, `seasideLeave`
- `modules/seaside_room.js`: `seasideHearing`, `roomKey`, `seasideRoomLoop`, `seasideRoomsStart`, `seasideRoomBusy`, `seasideRoomPump`, `seasideRoomTurn`, `seasideRoomStatus`
- `modules/tool_router.js`: `trHidden`, `trUsedNames`, `trQuery`, `routeTools`, `moreToolsTool`
- `modules/playbook.js`, in 5 parts:
  - `modules/playbook/01-expressions.js` (188 lines): `pbNeed`, `pbTokens`, `pbParse`, `pbTruthy`, `pbNumLike`, `pbEq`, `pbStr`, `pbRegex`, `pbText`, `pbEval`, `pbCompile`, `pbScope`, `pbExpr`, `pbInterp`, `pbRedact`, `pbHash`, `pbCanon`
  - `modules/playbook/02-validation-old-scripts.js` (120 lines): `pbModule`, `pbValidate`, `pbSummary`, `pbFromLegacy`
  - `modules/playbook/03-page-helpers.js` (59 lines): `bsHasTarget`, `bsHost`, `bsHostOk`, `bsDesc`, `bsPageHelpers`, `bsPage`, `bsT`, `bsWaitTarget`
  - `modules/playbook/04-running.js` (200 lines): `pbRun`, `pbOutPath`
  - `modules/playbook/05-storage-approval.js` (97 lines): `pbName`, `pbPath`, `pbMigrate`, `pbLoad`, `pbIsApproved`, `pbApprove`, `pbRunUnattended`, `pbList`, `pbPlan`, `playbookTool`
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

33 lines. No top-level functions.

## The page's own parts

Styles and markup, put into `app/page/page.html` in this order:

- `page/css/01-layout-chat.css` (168 lines)
- `page/css/02-panels-roomy.css` (166 lines)
- `page/css/03-stage-mobile.css` (126 lines)
- `page/css/04-vault.css` (127 lines)
- `page/css/05-gem-themes.css` (48 lines)
- `page/html/01-app-screens.html` (238 lines)
- `page/html/02-drawer.html` (23 lines)
- `page/html/03-settings-model-app-memory.html` (214 lines)
- `page/html/04-settings-look-tools-connect.html` (168 lines)
- `page/html/05-settings-senses-secrets.html` (126 lines)
