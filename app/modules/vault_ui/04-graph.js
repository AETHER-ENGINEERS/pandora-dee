/* ---------- graph ---------- */
const Graph = { nodes: [], edges: [], byId: new Map(), cam: { x: 0, y: 0, k: 1 }, alpha: 0, raf: 0, focus: null, local: false, from: 'files', drag: null };
function buildGraph() {
  const idx = vaultIndex(); const keep = new Set();
  const focus = Graph.local && editing && isNote(editing) ? editing : null;
  if (focus) { keep.add(focus); const lvl1 = [...(idx.out.get(focus) || []), ...(idx.back.get(focus) || [])]; lvl1.forEach(p => keep.add(p)); for (const p of lvl1) [...(idx.out.get(p) || []), ...(idx.back.get(p) || [])].forEach(q => keep.add(q)); }
  const notes = idx.notes.filter(p => !focus || keep.has(p));
  const old = Graph.byId; Graph.byId = new Map(); Graph.nodes = []; Graph.edges = [];
  const add = (id, kind) => { if (Graph.byId.has(id)) return Graph.byId.get(id); const o = old.get(id); const a = Math.random() * 6.283, r = 60 + Math.random() * 180; const n = { id, kind, x: o?.x ?? Math.cos(a) * r, y: o?.y ?? Math.sin(a) * r, vx: 0, vy: 0, deg: 0, label: kind === 'missing' ? id.slice(2) : noteName(id) }; Graph.byId.set(id, n); Graph.nodes.push(n); return n; };
  for (const p of notes) add(p, 'note');
  for (const p of notes) {
    for (const q of idx.out.get(p) || []) if (Graph.byId.has(q)) Graph.edges.push([Graph.byId.get(p), Graph.byId.get(q)]);
    for (const m of idx.missing.get(p) || []) Graph.edges.push([Graph.byId.get(p), add('?:' + m, 'missing')]);
  }
  for (const [a, b] of Graph.edges) { a.deg++; b.deg++; }
  Graph.focus = focus; Graph.alpha = 1;
  $('#graphTitle').textContent = focus ? `Local graph · ${noteName(focus)}` : `Atelier graph · ${notes.length} leaves`;
  $('#btnGraphLocal').hidden = !(editing && isNote(editing)); $('#btnGraphLocal').setAttribute('aria-pressed', String(!!focus));
}
function graphStep() {
  const N = Graph.nodes, a = Graph.alpha;
  for (let i = 0; i < N.length; i++) { const n = N[i]; for (let j = i + 1; j < N.length; j++) { const m = N[j]; let dx = n.x - m.x, dy = n.y - m.y, d2 = dx * dx + dy * dy + 0.01; if (d2 > 160000) continue; const f = 1400 / d2 * a; const d = Math.sqrt(d2); dx /= d; dy /= d; n.vx += dx * f; n.vy += dy * f; m.vx -= dx * f; m.vy -= dy * f; } }
  for (const [s, t] of Graph.edges) { const dx = t.x - s.x, dy = t.y - s.y, d = Math.sqrt(dx * dx + dy * dy) || 1; const f = (d - 70) * 0.02 * a; const fx = dx / d * f, fy = dy / d * f; s.vx += fx; s.vy += fy; t.vx -= fx; t.vy -= fy; }
  for (const n of N) { n.vx -= n.x * 0.006 * a; n.vy -= n.y * 0.006 * a; if (Graph.drag?.node === n) { n.vx = n.vy = 0; continue; } n.vx *= 0.82; n.vy *= 0.82; n.x += Math.max(-20, Math.min(20, n.vx)); n.y += Math.max(-20, Math.min(20, n.vy)); }
  Graph.alpha = Math.max(0, a * 0.985 - 0.0005);
}
function graphDraw() {
  const cv = $('#graphCv'); const dpr = devicePixelRatio || 1; const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const { x: cx, y: cy, k } = Graph.cam; const X = n => w / 2 + (n.x + cx) * k, Y = n => h / 2 + (n.y + cy) * k;
  const hot = Graph.drag?.node || Graph.byId.get(Graph.focus) || Graph.byId.get(editing);
  const nb = new Set(); if (hot) for (const [s, t] of Graph.edges) { if (s === hot) nb.add(t); if (t === hot) nb.add(s); }
  g.lineWidth = 1;
  for (const [s, t] of Graph.edges) { const on = hot && (s === hot || t === hot); g.strokeStyle = on ? 'rgba(255,184,198,.75)' : t.kind === 'missing' ? 'rgba(255,61,79,.22)' : 'rgba(31,229,165,.22)'; g.beginPath(); g.moveTo(X(s), Y(s)); g.lineTo(X(t), Y(t)); g.stroke(); }
  for (const n of Graph.nodes) {
    const r = (n.kind === 'missing' ? 3 : 4 + Math.min(8, Math.sqrt(n.deg) * 2)) * Math.max(0.6, Math.min(1.6, k));
    const isHot = n === hot, isNb = nb.has(n);
    g.beginPath(); g.arc(X(n), Y(n), r, 0, 6.283);
    g.fillStyle = n.kind === 'missing' ? 'rgba(255,61,79,.55)' : isHot ? '#ffb8c6' : isNb ? '#b8ffdf' : '#1fe5a5';
    g.shadowColor = g.fillStyle; g.shadowBlur = isHot ? 16 : 6; g.fill(); g.shadowBlur = 0;
    if (k > 0.7 || isHot || isNb || n.deg >= 4 || Graph.nodes.length < 25) {
      g.font = `${isHot ? 600 : 500} ${Math.round(11 * Math.max(0.85, Math.min(1.3, k)))}px "Chakra Petch", system-ui, sans-serif`; g.textAlign = 'center';
      g.fillStyle = n.kind === 'missing' ? 'rgba(255,61,79,.8)' : isHot ? '#ffb8c6' : 'rgba(227,242,237,.85)'; g.fillText(n.label.length > 28 ? n.label.slice(0, 27) + '…' : n.label, X(n), Y(n) + r + 12);
    }
  }
}
function graphLoop() {
  cancelAnimationFrame(Graph.raf);
  const tick = () => { if ($('[data-panel="graph"]').hidden) return; if (Graph.alpha > 0.002 || Graph.drag) { for (let i = 0; i < 2; i++) graphStep(); } graphDraw(); Graph.raf = requestAnimationFrame(tick); };
  Graph.raf = requestAnimationFrame(tick);
}
function openGraph(local) {
  Graph.from = document.body.dataset.screen || 'files'; Graph.local = !!local; Graph.cam = { x: 0, y: 0, k: 1 };
  buildGraph(); for (let i = 0; i < 120; i++) graphStep(); setTab('graph'); graphLoop();
}
function graphPick(px, py) {
  const cv = $('#graphCv'); const r = cv.getBoundingClientRect(); const { x: cx, y: cy, k } = Graph.cam;
  const gx = (px - r.left - cv.clientWidth / 2) / k - cx, gy = (py - r.top - cv.clientHeight / 2) / k - cy;
  let best = null, bd = (22 / k) ** 2; for (const n of Graph.nodes) { const d = (n.x - gx) ** 2 + (n.y - gy) ** 2; if (d < bd) { bd = d; best = n; } }
  return { node: best, gx, gy };
}
(() => {
  const cv = $('#graphCv'); const pts = new Map(); let pinch = null, moved = 0;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: Graph.cam.k }; Graph.drag = null; return; }
    const { node } = graphPick(e.clientX, e.clientY); Graph.drag = { node, x: e.clientX, y: e.clientY, cam: { ...Graph.cam } }; if (node) Graph.alpha = Math.max(Graph.alpha, 0.3);
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; Graph.cam.k = Math.max(0.2, Math.min(4, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); moved = 99; return; }
    const d = Graph.drag; if (!d) return; moved = Math.max(moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
    if (d.node) { const { gx, gy } = graphPick(e.clientX, e.clientY); d.node.x = gx; d.node.y = gy; Graph.alpha = Math.max(Graph.alpha, 0.25); }
    else { Graph.cam.x = d.cam.x + (e.clientX - d.x) / Graph.cam.k; Graph.cam.y = d.cam.y + (e.clientY - d.y) / Graph.cam.k; }
  });
  const up = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    const d = Graph.drag; Graph.drag = null;
    if (d?.node && moved < 8) { if (d.node.kind === 'missing') createNoteFromLink(d.node.label, null); else openFile(d.node.id); }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); Graph.cam.k = Math.max(0.2, Math.min(4, Graph.cam.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
})();
$('#btnGraph').onclick = () => openGraph(false);
$('#btnNoteGraph').onclick = () => openGraph(true);
$('#btnGraphLocal').onclick = () => { Graph.local = !Graph.local; buildGraph(); for (let i = 0; i < 120; i++) graphStep(); graphLoop(); };
$('#btnGraphFit').onclick = () => { Graph.cam = { x: 0, y: 0, k: 1 }; Graph.alpha = 0.6; };
$('#btnGraphBack').onclick = () => setTab(Graph.from === 'graph' ? 'files' : Graph.from);
vfs.listeners.add(() => { if (!$('[data-panel="graph"]').hidden) { clearTimeout(Graph.rt); Graph.rt = setTimeout(() => { buildGraph(); Graph.alpha = 0.4; }, 300); } });
$('#btnFileBack').onclick = () => noteBack();
