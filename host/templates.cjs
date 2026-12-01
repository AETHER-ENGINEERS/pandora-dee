// Her live note scripts and her templates, for her windows (host/PARITY.md, "Around her tools"): the very code her
// Atelier runs (app/modules/templates.js), taken from her built page (dist/pandora-dee.html, its NOTE SCRIPTS &
// TEMPLATES section, and its $date for tp.date), loaded unchanged into a Node sandbox over her real files
// (host/vault_fs.cjs: never outside her home, never one of her keys). Each script and template runs as in her Atelier:
// in her shell's node sandbox (host/shell.cjs, a process of its own), with no network and no file writes; her tools
// only when her "Let leaf scripts and templates call Pandora's tools" setting (tplTools) is on.
//
//   GET  /host/vault/templates               → { on, dir, templates: [{ path, name }] }   her templates folder (tplDir)
//   POST /host/vault/template { path, template?, text?, example? }
//        template: one of hers (a path in her templates folder), rendered for the note at `path`
//        text:     the note's own text with its <% %> tags, run for the note at `path` (the editor's {} → "Run the tags")
//        example:  true puts her Atelier's example template in her templates folder (when it isn't there)
//        → { text, cursor }   cursor: where tp.file.cursor() was (-1: nowhere); nothing is written: the window puts the
//          text in its editor, and saves as it always does
//   GET  /host/vault/shown?path=/a/note.md   → { path, markdown, scripts, mtime }   the note as Read view shows it: each
//        ```dataviewjs / ```jade-js block and each inline `$= expr` replaced by what it gave, as Markdown (tables, lists,
//        tasks, headings, what it logged, its error). With her tplOn setting off, the note as it is (scripts: 0, off).
//
// A prompt or a choice from a template (tp.system.prompt, suggester) needs her Atelier's own screen for now: on the host
// it says so in the template's error.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createVaultFs } = require('./vault_fs.cjs');

const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const H = (title) => '/* =====================================================================\n   ' + title;
const LANGS = ['dataviewjs', 'jade-js', 'jadejs'];

/** Her templates' code, and her $date, as her built page has them (null: an older page, or none built). */
function pageSource(file) {
  let t; try { t = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { return null; }
  const i = t.indexOf(H('NOTE SCRIPTS & TEMPLATES')); if (i < 0) return null;
  const j = t.indexOf('/* =====================================================================\n', i + 10); if (j < 0) return null;
  const a = t.indexOf('/* ---------- dates: $date'), b = a < 0 ? -1 : t.indexOf('/* ---------- expressions:', a);
  if (a < 0 || b < 0) return null;
  return t.slice(a, b) + '\n;\n' + t.slice(i, j);
}

/** The scripts in a note: its fenced blocks (```dataviewjs, ```jade-js) and inline `$= expr` outside fences. */
function findScripts(text) {
  const lines = String(text).split('\n'); const parts = []; let buf = [], i = 0;
  const flush = () => { if (buf.length) { parts.push({ t: 'md', text: buf.join('\n') }); buf = []; } };
  while (i < lines.length) {
    const m = /^(\s*)(`{3,}|~{3,})\s*([\w-]+)?\s*$/.exec(lines[i]);
    if (m) {
      const fence = m[2], lang = (m[3] || '').toLowerCase();
      let k = i + 1; while (k < lines.length && !new RegExp(`^\\s*${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`).test(lines[k])) k++;
      if (LANGS.includes(lang)) { flush(); parts.push({ t: 'block', code: lines.slice(i + 1, k).join('\n') }); }
      else buf.push(...lines.slice(i, Math.min(k + 1, lines.length)));
      i = k + 1; continue;
    }
    buf.push(lines[i]); i++;
  }
  flush();
  return parts;
}
const cellMd = (s) => String(s ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
/** What a block's dv calls drew (her Atelier's ops), as Markdown a window can draw. */
function opsToMd(ops) {
  const out = [];
  for (const o of ops || []) {
    if (o.t === 'table') {
      const h = o.h && o.h.length ? o.h : [''];
      out.push(`| ${h.map(cellMd).join(' | ')} |\n|${h.map(() => ' --- |').join('')}\n${(o.r || []).length ? o.r.map((r) => `| ${h.map((_, k) => cellMd(r[k])).join(' | ')} |`).join('\n') : `| *no results* |${h.slice(1).map(() => ' |').join('')}`}`);
    } else if (o.t === 'list') out.push((o.items || []).map((x) => `- ${String(x).replace(/\n/g, ' ')}`).join('\n') || '*nothing*');
    else if (o.t === 'tasks') {
      const groups = new Map(); for (const t of o.items || []) { const k = o.group ? t.path : ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
      out.push([...groups].map(([p, ts]) => `${p ? `**${p.split('/').pop().replace(/\.(md|markdown)$/i, '')}**\n\n` : ''}${ts.map((t) => `- [${t.done ? 'x' : ' '}] ${String(t.text).replace(/\n/g, ' ')}`).join('\n')}`).join('\n\n'));
    } else if (o.t === 'h') out.push(`${'#'.repeat(Math.min(6, Math.max(1, o.n | 0 || 2)))} ${o.text}`);
    else if (o.t === 'p' || o.t === 'el') out.push(String(o.text ?? ''));
    else if (o.t === 'span') out.push(String(o.text ?? ''));
  }
  return out.join('\n\n');
}
const fence = (s) => { const n = Math.max(3, ...[...String(s).matchAll(/`{3,}/g)].map((m) => m[0].length + 1)); return '`'.repeat(n); };

/**
 * opts: { root, isHers(vp), mayWrite() → reason | null, notes (host/notes.cjs), page (her built page),
 *         runNode(o) (her shell's node sandbox, host/shell.cjs), settings() → her settings, log }
 * → null when her built page has no templates (an older page, or none built); else the API below
 */
function createTemplates(opts) {
  const log = opts.log || (() => {});
  const src = pageSource(opts.page || PAGE);
  if (!src) return null;
  const S = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const vfs = createVaultFs({ root: opts.root, isHers: opts.isHers, mayWrite: opts.mayWrite, log });
  const noteName = (p) => vfs.base(p).replace(/\.(md|markdown)$/i, '');
  const noop = () => {};
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    setTimeout, clearTimeout, Promise, Date, Math, JSON, Map, Set, Array, Object, String, Number, RegExp, Error,
    vfs, Vault: {}, window: {}, document: null, $: () => null, toast: noop, esc: (s) => String(s), redactSecrets: (s) => String(s),
    vaultIndex: () => opts.notes.index(), noteName, isNote: (p) => /\.(md|markdown)$/i.test(p),
    splitFrontmatter: (text) => { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); return m ? { fm: m[1], body: text.slice(m[0].length) } : { fm: '', body: text }; },
    fsize: (n) => (n.dir ? 0 : (n.size != null ? n.size : n.data.length)),
    // her Atelier's sandbox for these, on the host: her shell's node sandbox, its own process
    runNodeScript: async (o) => {
      if (!opts.runNode) throw new Error('her node sandbox is not on this host (her built page has it)');
      // a prompt or a choice needs her Atelier's screen: the host has none
      return opts.runNode({ ...o, ui: false });
    },
  };
  Object.defineProperty(ctx, 'S', { get: S, enumerable: true });
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${src}\n;globalThis.__TP = { TplState, tplDir, tplList, tplRender, tplBlock, TPL_EXAMPLE };`, ctx, { filename: 'her-templates.js' });
  const T = ctx.__TP;
  const fail = (status, error) => Object.assign(new Error(error), { status });
  /** A path in her vault, as her windows give it: never through .., never hidden, never one of her keys. */
  const vpOf = (p, what = 'note') => {
    const s = String(p ?? '').replace(/\\/g, '/'); if (!s.trim() || s.includes('\0')) throw fail(400, `Give the ${what}'s path.`);
    const parts = s.split('/').filter((x) => x && x !== '.');
    if (parts.includes('..')) throw fail(400, 'That path leaves her vault.');
    if (parts.some((x) => x.startsWith('.'))) throw fail(404, 'Nothing there.');
    const vp = '/' + parts.join('/'); if (opts.isHers && opts.isHers(vp)) throw fail(404, 'Nothing there.');
    return vp;
  };
  const fresh = () => vfs.changed(); // her files may have changed since (her tools, a window, her Atelier)

  function list() {
    fresh();
    const dir = T.tplDir();
    return { on: S().tplOn !== false, dir, templates: T.tplList().map((p) => ({ path: p, name: p.slice(dir.length + 1).replace(/\.(md|markdown)$/i, '') })) };
  }
  async function render(b = {}) {
    fresh();
    if (b.example) {
      const p = `${T.tplDir()}/Daily note.md`;
      if (!vfs.exists(p)) { vfs.write(p, T.TPL_EXAMPLE, { mkdirs: true }); log('her.template.example', {}); }
      return { path: p, made: true };
    }
    const at = vpOf(b.path);
    let text, templatePath = '';
    if (typeof b.template === 'string' && b.template.trim()) {
      templatePath = vpOf(b.template, 'template'); const dir = T.tplDir();
      if (!templatePath.startsWith((dir === '/' ? '' : dir) + '/')) throw fail(400, `A template is a note in ${dir}.`);
      if (!vfs.isFile(templatePath)) throw fail(404, `There's no template ${templatePath}.`);
      text = vfs.read(templatePath);
    } else if (typeof b.text === 'string') text = b.text;
    else throw fail(400, 'Send a template, or the note\'s text with its <% %> tags.');
    if (Buffer.byteLength(text) > 2 * 1024 * 1024) throw fail(413, 'A template is 2 MB at most.');
    let out;
    try { out = await T.tplRender(text, at, { templatePath, ui: false }); }
    catch (e) { log('her.template.failed', {}); throw fail(422, `Template error: ${String((e && e.message) || e).slice(0, 600)}`); }
    const CUR = '\u0001CURSOR\u0001'; const cursor = out.indexOf(CUR);
    log('her.template', { template: !!templatePath });
    return { text: out.split(CUR).join(''), cursor };
  }
  async function shown(q) {
    fresh();
    const at = vpOf(q.get ? q.get('path') : q.path);
    if (!vfs.isFile(at)) throw fail(404, 'Nothing there.');
    const st = vfs.stat(at); if (st.size > 2 * 1024 * 1024) throw fail(413, 'A window shows notes up to 2 MB.');
    const text = vfs.read(at); const mtime = Math.round(st.mtime);
    if (S().tplOn === false || !/\.(md|markdown)$/i.test(at)) return { path: at, markdown: text, scripts: 0, off: S().tplOn === false, mtime };
    const parts = findScripts(text); let n = 0; const out = [];
    for (const p of parts) {
      if (p.t === 'block') {
        n++;
        const r = await T.tplBlock(p.code, at, false);
        const bits = [opsToMd(r.ops)];
        if (r.out && r.out.trim()) { const f = fence(r.out); bits.push(`${f}\n${r.out.trim()}\n${f}`); }
        if (r.error) bits.push(`> ⚠ ${String(r.error).split('\n').join('\n> ')}`);
        if (!r.ops.length && !(r.out || '').trim() && !r.error) bits.push('*(the script showed nothing: use dv.table, dv.list, dv.paragraph or console.log)*');
        out.push(bits.filter(Boolean).join('\n\n'));
        continue;
      }
      // inline `$= expr`, outside code fences (a fenced block of another language stays as it is)
      const segs = []; let inFence = false;
      for (const line of p.text.split('\n')) { if (/^\s*(`{3,}|~{3,})/.test(line)) inFence = !inFence; segs.push({ line, code: inFence || /^\s*(`{3,}|~{3,})/.test(line) }); }
      const lines = [];
      for (const s of segs) {
        if (s.code || !/`\$=\s*[^`]+`/.test(s.line)) { lines.push(s.line); continue; }
        let line = s.line;
        for (const m of [...s.line.matchAll(/`\$=\s*([^`]+)`/g)]) {
          n++;
          const r = await T.tplBlock(m[1], at, true);
          line = line.replace(m[0], r.error ? `⚠ ${String(r.error).split('\n')[0].slice(0, 120)}` : String(r.value ?? ''));
        }
        lines.push(line);
      }
      out.push(lines.join('\n'));
    }
    if (n) log('her.scripts', { scripts: n });
    return { path: at, markdown: out.join('\n'), scripts: n, mtime };
  }

  /** One call: → { status, body }, or null when it isn't one of these. */
  async function handle(p, method, query, readJson) {
    try {
      if (p === '/host/vault/templates' && method === 'GET') return { status: 200, body: list() };
      if (p === '/host/vault/template' && method === 'POST') { let b; try { b = await readJson(); } catch { throw fail(400, 'Send { path, template } or { path, text } as JSON.'); } return { status: 200, body: await render(b || {}) }; }
      if (p === '/host/vault/shown' && method === 'GET') return { status: 200, body: await shown(query) };
      return null;
    } catch (e) {
      if (!e.status) { log('her.templates.failed', {}); return { status: 500, body: { error: 'The host couldn’t run that.' } }; }
      return { status: e.status, body: { error: e.message } };
    }
  }
  return { handle, list, render, shown, findScripts, opsToMd };
}

module.exports = { createTemplates, pageSource, findScripts, opsToMd };
