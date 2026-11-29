// Her context guard, on the host: her Atelier's (app/modules/ctxguard.js), keeping every request inside her model's
// context window.
//   - The whole request is counted: what's said, the tool calls, the tools themselves (their names, descriptions
//     and parameters), and about 800 tokens per picture. Characters per token start at 3.3, as in her Atelier, and
//     are learned when a server says how many tokens a prompt really had.
//   - Room is kept for the reply (15% of the window, 4096 tokens at most). Her compaction setting (compactPct) says
//     how full the rest may get.
//   - When it would still be too long after compaction, old tool results are cut down first, then the earliest
//     turns are left out, and last of all the system prompt is shortened, all as her Atelier does it.
//   - When a server says the prompt is too long, its real limit is learned (per provider and model) and the request
//     is trimmed and tried again. What it said is only read for the numbers: it never reaches her.
// What it learns is kept in her small things (ctxLimits, ctxRatio), the same ones her Atelier keeps.
'use strict';

const RATIO = 3.3;
const isCtxError = (msg) => /prompt (?:is )?too long|(?:max|maximum) context length|context[_ ]length[_ ]exceeded|exceeds? (?:the )?(?:available |maximum )?context|context (?:size|window) (?:exceeded|is too small)|too many (?:input )?tokens|reduce the length of the (?:messages|prompt)|input (?:is )?too long|requested \d[\d,]* tokens/i.test(String(msg || ''));

function clip(s, keep, why) {
  s = String(s || ''); if (s.length <= keep) return s;
  const head = Math.round(keep * 0.7), tail = keep - head;
  return `${s.slice(0, head)}\n[… ${s.length - keep} characters ${why} …]\n${s.slice(-tail)}`;
}

/** opts: { state (her small things), base() → her context size (numCtx), pct() → compactPct, key(role) → 'provider:model' } */
function createCtxGuard(opts) {
  const ls = (k) => { try { const v = opts.state.lsAll().values[k]; return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const lsSet = (k, v) => { try { opts.state.lsSet(k, v, 'her context guard', 'host'); } catch { /* kept for this run only */ } };
  const keyOf = (role) => { try { return (opts.key && opts.key(role)) || role; } catch { return role; } };
  const ratio = (role) => +(ls('ctxRatio')[keyOf(role)] || RATIO);
  function limit(role) {
    const base = Math.max(2048, +(opts.base && opts.base()) || 16384);
    const learned = +(ls('ctxLimits')[keyOf(role)] || 0);
    return learned ? Math.min(base, learned) : base;
  }
  const reserve = (lim) => Math.min(4096, Math.round(lim * 0.15));
  const target = (lim) => Math.max(2048, Math.floor(lim * Math.min(0.95, (+(opts.pct && opts.pct()) || 85) / 100)) - reserve(lim));
  const msgChars = (m) => String(m.content || '').length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0) + 12;
  /** The request's size in tokens, as her Atelier counts it. */
  function estimate(msgs, tools, role = 'chat') {
    let c = 0, img = 0; for (const m of msgs) { c += msgChars(m); img += Array.isArray(m.images) ? m.images.length : 0; }
    return Math.ceil((c + JSON.stringify(tools || []).length) / ratio(role)) + img * 800;
  }
  /** A server said it was too long: learn its real limit (and how it counts), as her Atelier's ctxLearn. */
  function learn(msg, est, role = 'chat') {
    msg = String(msg || ''); const k = keyOf(role);
    const num = (s) => +String(s).replace(/,/g, '');
    const lims = { ...ls('ctxLimits') }, rat = { ...ls('ctxRatio') };
    const overM = /(?:exceed(?:s|ed)?|over)\b[^.;\n]{0,40}?\bby\s+(\d[\d,]*)\s*tokens?/i.exec(msg);
    if (overM && est) { lims[k] = Math.max(2048, Math.floor((Math.min(limit(role), est) - num(overM[1])) * 0.9)); lsSet('ctxLimits', lims); return lims[k]; }
    const maxM = /(?:maximum context length(?: is)?|context (?:length|size|window)(?: is| of)?|n_ctx|max(?:imum)?(?: allowed)?(?: tokens)?)\D{0,24}?(\d[\d,]{2,})/i.exec(msg);
    const prM = /(?:prompt is too long|resulted in|request(?:ed)?|prompt has|prompt tokens?|input (?:is|of|length))\D{0,24}?(\d[\d,]{2,})/i.exec(msg);
    if (prM && est) { const actual = num(prM[1]); if (actual > est) rat[k] = Math.max(0.8, ratio(role) * est / actual * 0.97); }
    if (maxM && num(maxM[1]) >= 1024) lims[k] = num(maxM[1]);
    else if (!prM) lims[k] = Math.max(2048, Math.floor(Math.min(limit(role), est) * 0.7)); // no numbers: assume we were well over
    lsSet('ctxLimits', lims); lsSet('ctxRatio', rat);
    return lims[k] || limit(role);
  }
  /** Make a request fit (her Atelier's shrinkMessages): old tool results cut down, then the earliest turns left out,
   *  then the system prompt shortened. The first messages that are system ones stay first. */
  function shrink(msgs, tools, tgt, role = 'chat') {
    let out = msgs.map((m) => ({ ...m })); const fits = () => estimate(out, tools, role) <= tgt;
    const toolIdx = out.map((m, i) => (m.role === 'tool' ? i : -1)).filter((i) => i >= 0);
    for (const keep of [2000, 800]) {
      for (const i of toolIdx.slice(0, -2)) out[i].content = clip(out[i].content, keep, 'left out to fit the context window; run the tool again if you need them');
      if (fits()) return out;
    }
    for (const keep of [6000, 2000]) {
      for (const i of toolIdx) out[i].content = clip(out[i].content, keep, 'left out to fit the context window; use read with offset/limit or grep for the part you need');
      for (const m of out) if (m.role !== 'system' && m.role !== 'tool' && String(m.content || '').length > keep * 2) m.content = clip(m.content, keep * 2, 'left out to fit the context window');
      if (fits()) return out;
    }
    // whole turns from the front, always at a user message, so a tool call stays with its result
    let h = 0; while (h < out.length && out[h].role === 'system') h++;
    const head = out.slice(0, h); let rest = out.slice(h); let dropped = 0;
    while (estimate([...head, ...rest], tools, role) > tgt) {
      const next = rest.findIndex((m, i) => i > 0 && m.role === 'user');
      if (next <= 0) break;
      dropped += next; rest = rest.slice(next);
    }
    if (dropped) rest = [{ role: 'user', content: `[${dropped} earlier messages were left out to fit the model's context window. Ask the user if you need something from them.]` }, { role: 'assistant', content: 'Understood.' }, ...rest];
    out = [...head, ...rest];
    if (head.length && !fits()) {
      const room = Math.max(2000, Math.floor((tgt - estimate([...head.slice(1), ...rest], tools, role)) * ratio(role)));
      out[0] = { ...head[0], content: clip(head[0].content, room, 'of the system prompt cut to fit the context window') };
    }
    return out;
  }
  /** → { msgs, est, lim, trimmed } for one request. */
  function fit(msgs, tools, role = 'chat') {
    const lim = limit(role), tgt = target(lim);
    let est = estimate(msgs, tools, role), trimmed = false;
    if (est > tgt) { msgs = shrink(msgs, tools, tgt, role); est = estimate(msgs, tools, role); trimmed = true; }
    return { msgs, est, lim, target: tgt, trimmed };
  }
  return { estimate, limit, target, learn, shrink, fit, isCtxError };
}

module.exports = { createCtxGuard, isCtxError, clip };
