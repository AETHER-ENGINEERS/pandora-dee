const PARALLEL_TOOLS = new Set(['web_search', 'web_fetch']);   // read-only network tools: safe to run together
// every tool that only reads, so calls of these asked for side by side can run at the same time (see toolGroups)
const PARALLEL_READ = new Set([...PARALLEL_TOOLS, 'read', 'notes_search', 'note_links', 'skill', 'find_skill', 'decide', 'tool_search', 'list_mcp_resources', 'list_mcp_resource_templates', 'discord_history']);
const toolParallelOK = (name, args) => PARALLEL_READ.has(name) || (name === 'chat_history' && /^(list|read|search)$/i.test(String(args?.action || 'list')));   // chat_history index builds, so it waits its turn
// Cut one reply's calls into groups, in the model's order: a run of read-only calls is one group, every other call is a group of its own.
function toolGroups(calls) {
  const out = [];
  for (const tc of calls || []) { const par = toolParallelOK(tc.function?.name, tc.function?.arguments || {}); const prev = out.at(-1); if (par && prev?.par) prev.push(tc); else { const g = [tc]; g.par = par; out.push(g); } }
  return out;
}
async function agentLoop() {
  const triedProv = new Set(); ctxTurnStart(); undoTurnStart();
  setRunning(true); abortReq = false; stick = true;
  let runError = null, lastContent = '';
  await skillPrefetch().catch(() => {});   // pick the skills that fit this message when there are many
  await memoryPrefetch();                 // rank the memories for this message by keywords + meaning (the prompt builder is synchronous)
  if (S.compactAuto && compactDue()) {
    // keep at least the last N finished turns plus the prompt that was just sent (more if they fit, see compactHistory)
    await compactHistory({ keepTurns: +S.compactKeep + 1, reason: 'auto' });
  }
  jadeMood('thinking'); jadeBubble('Thinking…');
  const ai = aiBlock(); ai.querySelector('[data-model]').textContent = S.model; (turnMount || chatEl).appendChild(ai); const body = ai.querySelector('[data-body]');
  const runT0 = Date.now(); setWhen(ai, runT0); const TR = trajRecorder(); const runStart = cur.messages.length;
  let turns = 0; const T = workTurn(); let think = S.think; let needCtxCompact = false; let ctxRetry = 0; let fit = { est: 0, lim: ctxLimit() };
  try {
    while (!abortReq) {
      if (needCtxCompact) { needCtxCompact = false; const tight = workSqueeze(T); if (tight) { await workPause(T, tight, body); break; } await compactHistory({ keepTurns: 1, reason: 'context', mount: body }); }
      if (workAtLimit(T, turns)) { await workWrapUp(T, body); break; }   // her number of rounds: asked first, then she answers and the work comes back to her
      turns++; $('#hudTurn').textContent = T.limit ? `${turns} / ${T.limit}` : String(turns); setState('THINKING');
      // steering: queued user messages get injected before the next model call
      if (turns > 1 && queue.length && humanTurn && humanTurn === cur?.id) { const q = queue.splice(0).join('\n\n'); updateQueueNote(); cur.messages.push({ role: 'user', content: q, ts: Date.now() }); body.appendChild(userBlock(q)); }
      await visionPrepass();
      let apiMsgs = buildApiMessages(); const toolsNow = relFillTools(routeTools(activeTools()));
      fit = await fitContext(apiMsgs, toolsNow, body); apiMsgs = fit.msgs;
      let content = '', thinking = '', calls = [], final = null;
      const thinkD = thinkEl('', true); thinkD.hidden = true; body.appendChild(thinkD);
      const textEl = document.createElement('div'); body.appendChild(textEl);
      // a long reply is redrawn less often while it streams (it's parsed whole each time), so typing stays quick
      let raf = 0, painted = 0, over = false; const paint = () => { raf = 0; if (over) return; painted = performance.now(); if (thinking) { thinkD.hidden = false; thinkD.querySelector('.think').textContent = thinking; } if (content) { const n = md(content, false); n.classList.add('caret'); textEl.replaceChildren(n); } scrollDown(); };
      const req = { model: S.model, messages: apiMsgs, tools: toolsNow, stream: true, options: { temperature: +S.temperature, num_ctx: ctxFor() } };
      if (think) req.think = true;
      TR.call(apiMsgs, toolsNow, req);
      const t0 = performance.now();
      // the watchdog (Pandora Dee Fae, 2026-12-20): a model that gives nothing back for that long, thinking included, is treated
      // like one that didn't answer, so another takes over. Silence between turns is never a reason; this is one request.
      const quiet = +(S.quietMin ?? 30); let stalled = false;
      const watch = quiet > 0 ? setTimeout(() => { stalled = true; try { currentIter?.abort?.(); } catch {} try { client?.abort?.(); } catch {} }, quiet * 60000) : 0;
      try {
        currentIter = await client.chat(req);
        for await (const part of currentIter) {
          if (abortReq) break;
          const m = part.message || {};
          if (m.thinking) { thinking += m.thinking; if (Jade.mood !== 'thinking') jadeMood('thinking'); }
          if (m.content) { content += m.content; if (Jade.mood !== 'writing') { jadeMood('writing'); jadeBubble('Writing a reply…'); } }
          if (m.tool_calls?.length) calls.push(...m.tool_calls);
          if (part.done) final = part;
          if (stalled) break;
          if (!raf) { const gap = content.length > 1500 ? Math.min(400, 60 + content.length / 40) : 0, wait = painted + gap - performance.now(); raf = wait > 0 ? setTimeout(() => requestAnimationFrame(paint), wait) : requestAnimationFrame(paint); }
        }
        if (stalled) throw new Error('stalled');
      } catch (e0) {
        (over = true, clearTimeout(raf), cancelAnimationFrame(raf)); clearTimeout(watch);
        const e = stalled ? new Error(`${S.model} did not answer within ${quiet} minutes`) : e0;
        if (!stalled && (abortReq || e.name === 'AbortError')) break;
        const msg = String(e.message || e);
        if (isCtxError(msg) && ctxRetry < 3) {
          ctxRetry++; ctxLearn(msg, fit.est); thinkD.remove(); textEl.remove(); jadeBubble('Too long for the model. Trimming and retrying…');
          toast(`${esc(S.model)} said the request was too long. Fitting it to ~${fmtK(ctxTarget(ctxLimit()))} tokens and retrying.`); turns--; continue;
        }
        if (think && /think/i.test(msg)) { think = false; thinkD.remove(); textEl.remove(); toast('This model does not support thinking mode; continuing without it.'); turns--; continue; }
        if (/image|vision|multimodal|multi-modal/i.test(msg) && apiMsgs.some(m => m.images) && !cur._noImages) { cur._noImages = true; thinkD.remove(); textEl.remove(); toast(`${esc(S.model)} cannot look at images, so they were left out. The files are still in the vault.`); turns--; continue; }
        const quota = isQuotaErr(e, msg);
        // first, another model on the same provider (a cloud model out of its limit → the next one, maybe local)
        if ((quota || /HTTP 5\d\d|overloaded|unavailable|not found|did not answer|timed? ?out/i.test(msg)) && !/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
          const was = S.model, nm = modelFailover(quota);
          if (nm) {
            thinkD.remove(); textEl.remove(); jadeBubble(`${was} ${quota ? 'is out of its limit' : "couldn't answer"}. Going on with ${nm}…`);
            toast(`${esc(was)} ${quota ? 'hit its usage limit and rests for 30 minutes' : 'failed and rests for 5 minutes'}. Continuing on ${esc(nm)}, same provider.`, 'ok'); turns--; continue;
          }
        }
        if ((quota || /Failed to fetch|NetworkError|Load failed|did not answer|HTTP 5\d\d|overloaded|unavailable|timed? ?out/i.test(msg)) && providerChain().length > 1) {
          const from = PROVIDERS[activeProv].label; thinkD.remove(); textEl.remove(); jadeBubble(quota ? `${from} is out of quota. Trying the next provider…` : `Lost ${from}. Trying the next provider…`);
          if (quota) restProvider(activeProv);
          if (await failover(triedProv)) { toast(quota ? `${esc(from)} hit its usage limit, so it rests for 30 minutes. Continuing on ${esc(PROVIDERS[activeProv].label)}.` : `${esc(from)} failed (${esc(msg.slice(0, 80))}). Continuing on ${esc(PROVIDERS[activeProv].label)}.`, 'ok'); turns--; continue; }
        }
        let hint = msg;
        if (isCtxError(msg)) hint = `${msg}\n\nThe request is still too big for this model. Type /context to see what fills it; /compact or /new frees space.`;
        else if (/does not support tools/i.test(msg)) hint = `${S.model} does not support tool calling. Pick a tool-capable model such as qwen3, gpt-oss, llama3.1 or mistral-small.`;
        else if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) hint = activeProv === 'local' ? (RustCore.net ? `Could not reach Ollama at ${S.host}. Make sure it is running and reachable from the phone (on a computer, start it with OLLAMA_HOST=0.0.0.0 and use the computer's address)${providerChain().length > 1 ? '' : ', or add fallback providers in Config'}.` : `Could not reach Ollama at ${S.host}. Make sure it is running with OLLAMA_ORIGINS="*" so this page is allowed to call it${providerChain().length > 1 ? '' : ', or add fallback providers in Config'}.`) : `Could not reach ${providerName()}. Check your internet connection and API key.`;
        body.appendChild(errorEl(hint)); cur.messages.push({ role: 'assistant', content: '', _error: hint, ts: Date.now() }); saveSession(); runError = hint; break;
      }
      (over = true, clearTimeout(raf), cancelAnimationFrame(raf)); currentIter = null; clearTimeout(watch);
      if (!thinking) thinkD.remove(); else { thinkD.querySelector('.think').textContent = thinking; thinkD.open = false; }
      textEl.replaceChildren(...(content ? [md(content)] : []));
      const pe = final?.prompt_eval_count || 0;
      if (pe > fit.est * 1.05 && fit.est > 500) { const rat = ls.get('ctxRatio', {}); rat[ctxKey()] = Math.max(0.8, ctxRatio() * fit.est / pe); ls.set('ctxRatio', rat); }   // only ever makes estimates bigger
      const ctxUsed = Math.max(fit.est, pe) + (final?.eval_count || 0);
      if (S.compactAuto && calls.length && ctxUsed > fit.lim * (+S.compactPct || 85) / 100) needCtxCompact = true;
      if (final) { $('#hudCtx').textContent = `~${fmtK(ctxUsed)} / ${fmtK(fit.lim)}`; if (final.eval_count && final.eval_duration) $('#hudTps').textContent = (final.eval_count / (final.eval_duration / 1e9)).toFixed(1) + ' tok/s'; }
      else $('#hudTps').textContent = (content.length / 4 / ((performance.now() - t0) / 1000)).toFixed(1) + ' tok/s~';
      const asst = { role: 'assistant', content, model: S.model, ts: Date.now() }; if (thinking) asst.thinking = thinking; if (content.trim()) lastContent = content;
      if (calls.length) asst.tool_calls = calls.map(c => ({ function: { name: c.function?.name, arguments: typeof c.function?.arguments === 'string' ? safeJson(c.function.arguments) : (c.function?.arguments || {}) }, _id: uid() }));
      TR.reply(asst, final, fit.est); cur.messages.push(asst); saveSession();
      if (abortReq || !calls.length) break;
      const groups = toolGroups(asst.tool_calls); const roundFrom = cur.messages.length;
      for (let gi = 0; gi < groups.length; gi++) {
        if (abortReq) break;
        const grp = groups[gi];
        if (grp.length > 1) {
          setState(`TOOLS ▸ ${grp.length} AT ONCE`); jadeMood('working'); jadeBubble(toolCaption(grp[0].function.name, grp[0].function.arguments || {}));
          const cards = grp.map(tc => { const c = toolCard(tc.function.name, tc.function.arguments || {}); body.appendChild(c.el); return c; }); scrollDown();
          const res = await Promise.all(grp.map(async (tc, i) => { const name = tc.function.name; try { vecGuard(name); dcGuard(name); return [await runTool(name, tc.function.arguments || {}, cards[i]), false]; } catch (e) { return ['Error: ' + (e.message || e), true]; } }));
          grp.forEach((tc, i) => {
            const [result, isErr] = res[i]; if (isErr || cards[i].el.classList.contains('err')) jadeMood('error', 1800, 'working');
            cards[i].done(result, isErr);
            cur.messages.push({ role: 'tool', tool_name: tc.function.name, content: ctxNoteAdd(tc.function.name, resultCap(tc.function.name, tc.function.arguments, result)), _for: tc._id, _err: isErr || undefined, ts: Date.now() }); TR.tool(tc.function.name, result, isErr);
          });
          saveSession(); scrollDown();
        } else {
          const tc = grp[0];
          const name = tc.function.name, args = tc.function.arguments || {};
          setState('TOOL ▸ ' + String(name).toUpperCase());
          jadeMood('working'); jadeBubble(toolCaption(name, args));
          const card = toolCard(name, args); body.appendChild(card.el); scrollDown();
          let result, isErr = false;
          try { vecGuard(name); dcGuard(name); result = await runTool(name, args, card); } catch (e) { result = 'Error: ' + (e.message || e); isErr = true; }
          if (isErr || card.el.classList.contains('err')) jadeMood('error', 1800, 'working');
          card.done(result, isErr); scrollDown();
          cur.messages.push({ role: 'tool', tool_name: name, content: ctxNoteAdd(name, resultCap(name, args, result)), _for: tc._id, _err: isErr || undefined, ts: Date.now() }); saveSession(); TR.tool(name, result, isErr);
        }
        if (gi === groups.length - 1) { const lv = worldFlushViews(); if (lv) { cur.messages.push(lv); chatEl.appendChild(userBlock(lv.display, cur.messages.length - 1)); scrollDown(); saveSession(); } }
      }
      // her pacing: from halfway through the limit, the round's last result says which round this is
      const lastT = cur.messages.slice(roundFrom).findLast(m => m.role === 'tool'); const rn = roundNote(turns, T.limit);
      if (lastT && rn && typeof lastT.content === 'string') { lastT.content += rn; saveSession(); }
      const stuck = workWatch(T, asst.tool_calls, cur.messages.slice(roundFrom).filter(m => m.role === 'tool')); if (stuck && !abortReq) { await workPause(T, stuck, body); break; }   // the loop breaker
    }
    if (abortReq) { body.appendChild(errorEl('Aborted by operator.')); }
  } finally {
    try {
      const tid = await TR.end(abortReq ? 'aborted' : runError ? 'error' : 'ok', runError);
      setWhen(ai, runT0, fmtDur(Date.now() - runT0));
      const lastA = cur?.messages.slice(runStart).filter(m => m.role === 'assistant').at(-1);
      if (lastA) { lastA.dur = Date.now() - runT0; if (tid) lastA.trajId = tid; }
      if (ai && !ai.querySelector(':scope > .reply-bar')) ai.appendChild(replyBar(lastA || null));
    } catch (e) { console.warn(e); }
    setRunning(false); saveSession();
    if (abortReq) { jadeMood('idle'); jadeBubble('Stopped.', 'Pandora', 2500); }
    else if (runError) { jadeMood('error', 6000); jadeBubble(runError, 'Pandora', 9000); }
    else { jadeMood('happy', 4500); jadeReply(lastContent); }
  }
}
// Tool-round counter for her: '' in the first half of Config → Max tool rounds, then one short line on the round's last result.
function roundNote(n, max) { max = +max || 0; return max && n * 2 >= max ? `\n[Tool round ${n} of ${max} this turn]` : ''; }
const safeJson = s => { try { return JSON.parse(s); } catch { return { _raw: s }; } };

