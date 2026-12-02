// Her model router on the host (Jade Vault 2.23, her Atelier's Config → Decision models → Model router): before each
// turn in a chat with her person, her decision model (laya on Ollaya, or the fleet broker's /v1/systemone) reads the
// message and picks which of her listed models answers it. Each model has a note saying what it is good at; the
// decision model chooses between the notes with calibrated probabilities. If the decision fails, is unsure (under her
// routerMin), or the picked model can't be reached, her usual model for her turns answers, as in her Atelier.
//
// The very code her Atelier runs: her built page's MODEL ROUTER section (dist/pandora-dee.html, from its MODEL ROUTER
// heading to its VAULT MAP heading), or app/modules/model_router.js without a built page, loaded unchanged into a Node
// sandbox. Her switch and her list are her Atelier's own settings (routerOn, routerModels, routerDecider, routerMin,
// and her decision model ollayaModel / ollayaHost), so the same list works in both places.
//
// On the host, a "provider" in her list is one of the host's providers (the Harbor's: local, cloud, groq, llamacpp,
// openai, aicord, and any she has added), by id or by label; a line without one uses her turns' own provider. Her
// Ollaya key is the host's (model-secrets.json, 'ollaya'): never shown, never logged. What Ollaya or a model's server
// says when it fails stays on the host (the trace); the chat only learns that her usual model answered.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'dist', 'pandora-dee.html');
const MODULE = path.join(__dirname, '..', 'app', 'modules', 'model_router.js');
const H = (title) => '/* =====================================================================\n   ' + title;

/** Her router's code: from her built page when it has it, else her Atelier's module. → { src, from } or null */
function routerSource(page) {
  let text = null; try { text = fs.readFileSync(page || PAGE, 'utf8').replace(/\r\n/g, '\n'); } catch { text = null; }
  if (text) {
    const i = text.indexOf(H('MODEL ROUTER')), j = i < 0 ? -1 : text.indexOf(H('VAULT MAP'), i);
    if (i >= 0 && j > i) return { src: text.slice(i, j), from: 'page' };
  }
  try { return { src: fs.readFileSync(MODULE, 'utf8').replace(/\r\n/g, '\n'), from: 'module' }; } catch { return null; }
}

/**
 * opts: { page, settings() → her settings, providers() → the host's providers { id: { label, enabled, base } },
 *         main() → { provider, model } her turns' first link, ollayaKey() → her Ollaya key or '', fetch, log, trace }
 * → null when neither her page nor her Atelier's module has the router; else { ready, route, test, parse, format }
 */
function createModelRouter(opts) {
  const got = routerSource(opts.page);
  if (!got) return null;
  const log = opts.log || (() => {}), trace = opts.trace || (() => {});
  const fetchFn = opts.fetch || globalThis.fetch;
  const S = () => { try { return (opts.settings && opts.settings()) || {}; } catch { return {}; } };
  const provs = () => { try { return (opts.providers && opts.providers()) || {}; } catch { return {}; } };
  const main = () => { try { return (opts.main && opts.main()) || {}; } catch { return {}; } };
  const base = () => String(S().ollayaHost || 'http://localhost:11435').replace(/\/+$/, '');

  const noop = () => {};
  const QUIET = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : QUIET), apply: () => QUIET, set: () => true, construct: () => QUIET });
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    setTimeout, clearTimeout, Promise, Date, Math, JSON, performance: globalThis.performance,
    window: {}, document: QUIET, $: () => null, toast: noop, saveSettings: noop, agentLoop: noop,
    // the providers her list may name: the host's own, by id or label
    get PROVIDERS() { return Object.fromEntries(Object.entries(provs()).map(([id, p]) => [id, { label: String((p && p.label) || id) }])); },
    // her turns' provider and model on the host (the "main model" of her Atelier)
    get activeProv() { return main().provider || 'local'; },
    withTimeout: (pr, ms, what) => { let h; return Promise.race([pr, new Promise((_, rej) => { h = setTimeout(() => rej(new Error(`${what} did not answer within ${ms / 1000}s`)), ms); })]).finally(() => clearTimeout(h)); },
    decName: () => 'Ollaya',
    // Ollaya, from the host: her key never shown; what it says when it refuses stays here
    ollayaFetch: async (p, init = {}) => {
      const headers = { 'Content-Type': 'application/json' }; const key = (() => { try { return (opts.ollayaKey && opts.ollayaKey()) || ''; } catch { return ''; } })();
      if (key) headers.Authorization = 'Bearer ' + key;
      try { return await fetchFn(base() + p, { ...init, headers, signal: AbortSignal.timeout(20000) }); }
      catch { throw new Error('Ollaya could not be reached from the host'); }
    },
    ollayaErr: async (r) => `Ollaya said no (HTTP ${r.status})${r.status === 401 ? ': the key does not match' : ''}`,
    // a picked provider the host can't use: not there, switched off, or without an address
    providerMissing: (id) => { const p = provs()[id]; return !p ? 'not one of the host’s providers' : p.enabled === false ? 'switched off on the host' : !p.base ? 'no address set on the host' : ''; },
    makeClientFor: (id) => ({ provider: id }),
    cur: null,
  };
  ctx.globalThis = ctx;
  // her settings as her Atelier's code reads them; her "main model" is her turns' model on the host
  Object.defineProperty(ctx, 'S', { get: () => ({ ...S(), provider: main().provider || 'local', model: main().model || '' }), enumerable: true });
  vm.createContext(ctx);
  vm.runInContext(`${got.src}\n;globalThis.__MR = { routeTurn, routerAsk, routerOpts, routerParse, routerFormat, routerReady, routerDecider, routerState };`, ctx, { filename: 'her-model-router.js' });
  const R = ctx.__MR;

  /** Whether her router is on and has what it needs (her switch, a decision model, two models at least). */
  const ready = () => { try { return !!R.routerReady(ctx.S); } catch { return false; } };

  /**
   * Her router's pick for one turn: { provider, model, note, conf, main } (main: her usual model was picked), or
   * { fallback: 'unsure' | 'failed', conf? } (her usual model answers), or null (the router is off).
   * messages: the turn's messages (her chat so far and the new one).
   */
  async function route({ messages, why }) {
    if (!ready()) return null;
    ctx.cur = { messages: (messages || []).filter((m) => m && (m.role === 'user' || m.role === 'assistant')) };
    let RT; try { RT = await R.routeTurn(); } catch (e) { RT = { error: String((e && e.message) || e) }; } finally { ctx.cur = null; }
    if (!RT) return null;
    if (RT.error) {
      const unsure = /^unsure/.test(RT.error);
      trace('her.router', { why, fallback: unsure ? 'unsure' : 'failed', said: RT.error });
      log('her.router', { fallback: unsure ? 'unsure' : 'failed' });
      return { fallback: unsure ? 'unsure' : 'failed' };
    }
    const pick = { provider: RT.prov, model: RT.model, note: RT.note, conf: RT.conf, main: !!RT.main || (RT.prov === (main().provider || 'local') && RT.model === main().model) };
    trace('her.router', { why, ...pick, ms: RT.ms });
    log('her.router', { provider: pick.provider, main: pick.main });
    return pick;
  }

  /** Settings' "Test routing": which model her router picks for a message (no model is asked to answer). */
  async function test(message) {
    const opts2 = R.routerOpts(ctx.S);
    if (opts2.length < 2) return { error: 'List at least two models first.' };
    if (!R.routerDecider(ctx.S)) return { error: 'Pick a decision model first (her Ollaya model, or a router decider).' };
    const msg = String(message || '').trim() || 'Write a Rust function that parses RFC 3339 timestamps, with tests.';
    try { const p = await R.routerAsk(`Latest message: ${msg.slice(0, 4000)}`, ctx.S); return { provider: p.prov, model: p.model, note: p.note, conf: p.conf, ms: p.ms }; }
    catch (e) { trace('her.router.test', { said: String((e && e.message) || e) }); return { error: 'Her decision model could not pick (see the trace on the host).' }; }
  }

  return {
    ready, route, test, from: got.from,
    /** "provider | model | note" lines → her list, as her Atelier reads them; and back. */
    parse: (text) => JSON.parse(JSON.stringify(R.routerParse(String(text || '')))),
    format: (list) => R.routerFormat(Array.isArray(list) ? list : []),
    /** Her list as the router uses it (each with its provider filled in). */
    options: () => JSON.parse(JSON.stringify(R.routerOpts(ctx.S))),
  };
}

module.exports = { createModelRouter, routerSource };
