// People, on the host: names, not ranks (her Atelier's People layer, app/modules/people.js, Pandora Dee Fae's design).
// Text on its way to her model may carry four variables, filled in just before each request, as her Atelier does:
//   {{PERSON_NAME}}    the person she works with: their dossier's name, else the name they go by on Vector or
//                      Discord, else PERSON_LABEL
//   {{PERSON_LABEL}}   how they are known (their dossier's label, else "Partner")
//   {{PEER_LABEL}}     anyone else, said neutrally ("the person you're talking with")
//   {{COMPANY_LABEL}}  the household ("#OneMoment")
// A dossier is a note in /People/<name>.md in her home, with frontmatter name, label and handles (an npub, a Discord id).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

function labels(S) {
  const d = { personLabel: 'Partner', peerLabel: "the person you're talking with", companyLabel: '#OneMoment' };
  for (const k of Object.keys(d)) { const v = S['rel' + k[0].toUpperCase() + k.slice(1)]; if (typeof v === 'string' && v.trim()) d[k] = v.trim(); }
  return d;
}
function dossierFrom(file, text) {
  const fm = {}; const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ''));
  if (m) for (const line of m[1].split(/\r?\n/)) { const kv = /^\s*([A-Za-z_]+)\s*:\s*(.*)$/.exec(line); if (kv) fm[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, ''); }
  const base = file.replace(/\.(md|markdown)$/i, '');
  const list = (v) => String(v || '').replace(/^\[|\]$/g, '').split(/[,\n]/).map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  const name = fm.name || fm.PERSON_NAME || base;
  return { name, label: fm.label || fm.PERSON_LABEL || '', handles: [...new Set([base, name, ...list(fm.handles), ...list(fm.handle)])] };
}

/** opts: { root (her home), settings() → her Atelier's settings } */
function createPeople(opts) {
  function dossiers() {
    const dir = path.join(opts.root, 'People'); const out = [];
    try { for (const n of fs.readdirSync(dir)) if (/\.(md|markdown)$/i.test(n)) { try { out.push(dossierFrom(n, fs.readFileSync(path.join(dir, n), 'utf8'))); } catch { /* one unreadable note */ } } } catch { /* no People folder */ }
    return out;
  }
  function vars() {
    let S = {}; try { S = opts.settings() || {}; } catch { S = {}; }
    const l = labels(S);
    const want = [S.vecOwner, S.dcOwner, S.vecOwnerName, S.dcOwnerName].map((k) => String(k || '').trim().toLowerCase()).filter(Boolean);
    const d = want.length ? dossiers().find((x) => x.handles.some((h) => want.includes(h.toLowerCase()))) : undefined;
    const PERSON_LABEL = (d && d.label) || l.personLabel;
    const known = String(S.vecOwnerName || S.dcOwnerName || '').trim();
    return { PERSON_NAME: (d && d.name) || known || PERSON_LABEL, PERSON_LABEL, PEER_LABEL: l.peerLabel, COMPANY_LABEL: l.companyLabel };
  }
  const RE = /\{\{(PERSON_NAME|PERSON_LABEL|PEER_LABEL|COMPANY_LABEL)\}\}/g;
  const fill = (t, v) => (typeof t === 'string' && t.includes('{{') ? t.replace(RE, (_, k) => v[k]) : t);
  const deep = (x, v) => (typeof x === 'string' ? fill(x, v) : Array.isArray(x) ? x.map((y) => deep(y, v)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, deep(y, v)])) : x);
  /** A model request (messages and tools), every text filled once. */
  function fillRequest(req) {
    if (!req || !JSON.stringify(req).includes('{{')) return req;
    const v = vars();
    return { ...req, messages: (req.messages || []).map((m) => (typeof m.content === 'string' ? { ...m, content: fill(m.content, v) } : m)), ...(req.tools ? { tools: deep(req.tools, v) } : {}) };
  }
  return { vars, fill: (t) => fill(t, vars()), fillRequest };
}

module.exports = { createPeople };
