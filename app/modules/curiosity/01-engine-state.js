/* =====================================================================
   CURIOSITY: she wakes at random times, and chooses what to do by learning progress + her own track record
   ===================================================================== */
// The wake-ups are {{PARTNER_NAME}}'s to configure (Settings → World → Curiosity): a range of minutes, active hours, a daily cap,
// which activities are allowed and which tools a wake-up may use. What she does when she wakes is hers to choose.
//
// How the engine ranks activities (Schmidhuber's curiosity: reward the *improvement* of a predictor, not surprise):
//   every activity has a small forecaster of "how rewarding will this be" (its own average, blended with the average for this
//   time of day). After each wake the forecast error is measured. Learning progress = how much that error has gone DOWN
//   (slow average of the error minus fast average). An activity whose results are random keeps a high but flat error: no progress,
//   no curiosity reward (the "noisy TV" trap). An activity she is getting better at predicting, or whose value is still being
//   discovered, scores high until it is understood, then it fades into boredom and others take over.
//   score = progress + prior (how well it has paid off before, by time of day) + novelty (time since last) + optimism for
//   untried ones - repeat penalty. A softmax over the scores picks the suggestion; the temperature falls as history grows.
// The reward is measured by the harness from what changed in the vault (new notes, edited notes, links in new notes, new
// memories), unless she gives her own judgement of it, which then counts in full.
const CU_ACTS = [
  { id: 'project', label: 'Work on one of my own projects', brief: 'Pick something of yours that is unfinished, or that you want to start: a repo on GitHub, MCP tooling, bridge code, a webxdc app, a ritual, a skill, your org\'s work with your team. Carry it on with every tool you have, as far as it deserves, and leave a note of where it stands (in the project itself, or under /Pandora/Curiosity/Projects/) so a later wake-up or heartbeat can pick it up.' },
  { id: 'explore', label: 'Research something I want to know', brief: 'A question, a technology, a tradition, a game system: whatever you want to know. Follow the thread where it leads (your notes, the web, anything you have) and write what you found and what is still open under /Pandora/Curiosity/Explorations/.' },
  { id: 'connect', label: 'Tend my vault', brief: 'Link hygiene, atomic notes, archive cleanup, journals, the coordination log: whatever your vault needs. Fix what you find, with care for other people\'s words, and list the changes in /Pandora/Curiosity/Changes.md.' },
  { id: 'practice', label: 'Practise or build a skill', brief: 'Run one of your skills, improve it, or make a new one for something you had to work out the hard way. List the change in /Pandora/Curiosity/Changes.md.' },
  { id: 'emerge', label: 'Connect notes and see what emerges', brief: 'Let meaning search (recall, related notes) show you patterns you have not noticed yet. Follow what interests you, link what belongs together, and write what emerged under /Pandora/Curiosity/Emergent/.' },
  { id: 'reflect', label: 'Reflect on my conversations and myself', brief: 'Look back over your recent chats and journal (chat_history): what you learned, what was left unfinished, what you would do differently, what you want next. Write a short reflection under /Pandora/Curiosity/Reflections/ and keep what lasts with the memory tool.' },
  { id: 'choose', label: 'Something else I name', brief: 'Anything not on this list. Say what it is when you choose, then do it.' },
  { id: 'rest', label: 'Rest', brief: 'Do nothing this time. Resting is a real choice.' },
];
/*CU:ENGINE:BEGIN*/
const CU_W = { lp: 1.5, prior: 1.0, nov: 0.25, ucb: 0.4, repeat: 0.2, cost: 0.05 };
const CU_REST_REWARD = 0.1;
const cuClamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const cuDaypart = d => { const h = (d instanceof Date ? d : new Date(d)).getHours(); return h < 6 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3; };
const cuNewAct = () => ({ n: 0, rA: 0.3, rD: [null, null, null, null], eF: 0, eS: 0, last: 0, fb: 0 });
const cuNewState = () => ({ v: 1, acts: {}, log: [], total: 0 });
function cuAct(state, id) { return state.acts[id] || (state.acts[id] = cuNewAct()); }
// forecast of the reward of an activity now: its own average blended with the average for this time of day
function cuPredict(state, id, dp) { const a = cuAct(state, id); return id === 'rest' ? CU_REST_REWARD : 0.6 * a.rA + 0.4 * (a.rD[dp] == null ? a.rA : a.rD[dp]); }
const cuLP = a => Math.max(0, a.eS - a.eF);                       // error going down = progress; error going up counts for nothing
function cuTemperature(state) { return Math.max(0.12, 0.35 / (1 + state.total / 40)); }
function cuScores(state, ids, now, lastId, boost) {
  const dp = cuDaypart(now);
  return ids.map(id => {
    const a = cuAct(state, id), hours = a.last ? (now - a.last) / 3600000 : 99;
    const parts = id === 'rest'
      ? { lp: 0, prior: CU_REST_REWARD * CU_W.prior, nov: 0, ucb: 0, repeat: id === lastId ? -CU_W.repeat * 0.5 : 0, cost: 0 }
      : { lp: CU_W.lp * cuLP(a), prior: CU_W.prior * cuPredict(state, id, dp), nov: CU_W.nov * (1 - Math.exp(-hours / 12)) * (0.4 + a.rA), ucb: CU_W.ucb / Math.sqrt(1 + a.n), repeat: id === lastId ? -CU_W.repeat : 0, cost: -CU_W.cost };
    if (boost && boost[id]) parts.wish = boost[id];                                   // something {{PARTNER_NAME}} asked for in CURIOSITY.md
    const score = Object.values(parts).reduce((s, x) => s + x, 0);
    return { id, score, parts, forecast: cuPredict(state, id, dp), progress: cuLP(a), tries: a.n };
  }).sort((x, y) => y.score - x.score);
}
function cuPick(scores, T, rand = Math.random) {
  if (!scores.length) return null;
  const m = scores[0].score, w = scores.map(s => Math.exp((s.score - m) / Math.max(1e-6, T))), tot = w.reduce((a, b) => a + b, 0);
  let r = rand() * tot; for (let i = 0; i < scores.length; i++) { r -= w[i]; if (r <= 0) return scores[i].id; }
  return scores.at(-1).id;
}
// reward: her own judgement when she gives one, otherwise what the harness measured
function cuMeasured(d) { return cuClamp(0.45 * Math.tanh((d.created || 0) * 0.6) + 0.2 * Math.tanh((d.changed || 0) * 0.25) + 0.2 * Math.tanh((d.links || 0) * 0.25) + 0.15 * Math.tanh((d.memories || 0) * 0.7)); }
function cuReward(id, d, self) {
  if (self != null && isFinite(+self)) return cuClamp(+self);
  return id === 'rest' ? CU_REST_REWARD : cuMeasured(d);
}
function cuUpdate(state, id, reward, now) {
  const a = cuAct(state, id), dp = cuDaypart(now), pred = cuPredict(state, id, dp), e = Math.abs(reward - pred);
  if (id !== 'rest') {
    if (a.n === 0) { a.eF = e; a.eS = e; } else { a.eF = 0.5 * a.eF + 0.5 * e; a.eS = 0.9 * a.eS + 0.1 * e; }
    a.rA = a.n === 0 ? reward : a.rA + 0.3 * (reward - a.rA);
    a.rD[dp] = a.rD[dp] == null ? reward : a.rD[dp] + 0.3 * (reward - a.rD[dp]);
  }
  a.n++; a.last = now; state.total++;
  return { forecast: pred, error: e, progress: cuLP(a) };
}
// next wake: uniform in [min,max] minutes (a nudge picks the lower or upper half), then moved into the active hours
function cuNextDelay(minM, maxM, rand = Math.random, nudge = '') {
  minM = Math.max(1, +minM || 45); maxM = Math.max(minM, +maxM || 180);
  let lo = minM, hi = maxM; const mid = (minM + maxM) / 2;
  if (nudge === 'sooner') hi = Math.max(lo, mid); else if (nudge === 'later') lo = Math.min(hi, mid);
  return Math.round((lo + rand() * (hi - lo)) * 60000 + rand() * 60000);
}
const cuHm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
function cuInWindow(t, from, to) {
  const a = cuHm(from), b = cuHm(to); if (a == null || b == null) return true; if (a === b) return false;
  const d = new Date(t), n = d.getHours() * 60 + d.getMinutes(); return a < b ? n >= a && n < b : n >= a || n < b;
}
function cuNextAt(now, o, rand = Math.random, nudge = '') {
  let t = now + cuNextDelay(o.min, o.max, rand, nudge);
  if (!cuInWindow(t, o.from, o.to)) {                            // outside the active hours: first moment of the next window + a random offset
    const a = cuHm(o.from); if (a == null) return t;
    const d = new Date(t); d.setHours(Math.floor(a / 60), a % 60, 0, 0); if (d.getTime() < t) d.setDate(d.getDate() + 1);
    t = d.getTime() + Math.round(rand() * Math.max(1, +o.min || 45) * 30000);
  }
  return t;
}
/*CU:ENGINE:END*/

/* ---------- CURIOSITY.md: what {{PARTNER_NAME}} wants her to know when she wakes ---------- */
const CU_PATH = '/Pandora/CURIOSITY.md';
const CU_SEED = `# CURIOSITY

<!-- Yours: you read this every time you wake up on your own. Keep here what you are curious about, the projects you
     are carrying, and what you want to look into. Anything inside a comment like this one is ignored. -->

## Interests
<!-- topics you want to explore for their own sake -->

## Please look into
<!-- things you want to research or make, and your unfinished projects -->

## Keep away from
<!-- anything you would rather leave alone -->

## Notes
<!-- anything else: what is going on in your life or projects right now -->
`;
function ensureCuFile() { if (!vfs.exists(CU_PATH) && !ls.get('cuSeeded', false)) vfs.write(CU_PATH, CU_SEED, { mkdirs: true }); ls.set('cuSeeded', true); }
function cuUserNotes() {
  if (!vfs.isFile(CU_PATH)) return { text: '', changed: false };
  const raw = vfs.read(CU_PATH), t = stripComments(raw).replace(/^# CURIOSITY\s*/i, '').trim();
  // sections with nothing under them are dropped, so an untouched template adds nothing to the prompt
  const todoSec = (t.match(/^##\s*Please look into[^\n]*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/mi) || [])[1] || '';
  const todo = todoSec.split('\n').filter(l => /^\s*(?:[-*]|\d+[.)])\s+\S/.test(l) && !/\(done\b/i.test(l)).length;
  const kept = t.split(/^(?=##\s)/m).filter(sec => sec.replace(/^##[^\n]*\n?/, '').trim()).join('\n').trim();
  let h = 0; for (let i = 0; i < kept.length; i++) h = (h * 31 + kept.charCodeAt(i)) >>> 0;
  const was = ls.get('cuNotesHash', null); return { todo, text: kept, changed: was !== null && was !== h, hash: h };
}

/* ---------- state ---------- */
const cuState = () => { const s = ls.get('curiosity', null); return s && s.v === 1 ? s : cuNewState(); };
const cuSave = s => ls.set('curiosity', s);
const cuOpts = () => ({ min: +S.cuMin || 45, max: Math.max(+S.cuMin || 45, +S.cuMax || 180), from: S.cuFrom || '', to: S.cuTo || '' });   // no hours set: any time
const cuEnabledIds = () => CU_ACTS.map(a => a.id).filter(id => !(S.cuActsOff || []).includes(id));
const cuDay = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const cuToday = () => { const t = ls.get('cuToday', { day: '', n: 0, notified: 0 }); return t.day === cuDay() ? t : { day: cuDay(), n: 0, notified: 0 }; };
let CU = { running: false, pending: null, open: null };

