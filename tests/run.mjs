// Run Jade Vault's test suites: headless Chromium (Playwright) against the built pages, plus the
// SQLite engine tests. Each suite runs in tests/.work with its fixtures next to it.
//   node tests/run.mjs                 all suites
//   node tests/run.mjs vector_test     just these
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const NM = (process.env.JV_NODE_MODULES || path.join(ROOT, 'node_modules')) + '/';
const WEB = path.join(ROOT, 'dist', 'pandora-dee.html');
const APK = path.join(ROOT, 'android', 'proj', 'assets', 'index.html');
const ALL = ['storybook_test', 'net_guard_test', 'backup_keys_test', 'chat_peek_test', 'search_hint_test', 'send_button_test', 'tool_names_test', 'mcp_reconnect_test', 'big_backup_test', 'console_cleanup_test', 'embed_tuning_test', 'embed_progress_test', 'traj_export_test', 'branch_search_test', 'queue_edit_test', 'parallel_tools_test', 'vector_digest_test', 'spark_clusters_test', 'memory_seed_test', 'sq_glue_test', 'sq_bridge_test', 'sq_shim_test', 'vault_test', 'vault_apk_test', 'fallback_models_test', 'router_test', 'vault_map_test', 'kg_engine_test', 'knowledge_test', 'lisp_engine_test', 'autonomy_test', 'openrouter_test', 'cloud_decide_test', 'model_search_test', 'pngtuber_test', 'bridge_error_text_test', 'golink_test', 'desktop_test', 'home_host_test', 'nap_test', 'switches_test', 'models_test', 'host_import_test', 'host_residents_test', 'host_services_test', 'host_harbor_test', 'host_state_test', 'host_loop_test', 'host_loop_more_test', 'host_jobs_test', 'host_rhythms_test', 'host_sparks_test', 'host_codemode_test', 'host_devices_test', 'host_browser_test', 'host_visits_test', 'host_chat_test', 'host_discovery_test', 'host_her_tools_test', 'host_bridge_tools_test', 'host_vector_sdk_test', 'vector_export_test', 'host_community_test', 'vdbridge_fit_test', 'host_notes_tools_test', 'host_more_tools_test', 'host_tools_round3_test', 'host_journal_ctx_test', 'host_shell_page_test', 'host_vault_api_test', 'host_chat_edit_test', 'host_attach_test', 'host_her_settings_test', 'host_addresses_test', 'leak_cut_test', 'outside_only_test', 'shared_files_test', 'host_wallet_test', 'conn_redact_test', 'via_host_test', 'toddler_lock_test', 'harbor_map_test', 'style_lens_test', 'xdc_play_test', 'vector_parity_test', 'big_vault_test', 'where_from_test', 'bridge_guard_test', 'render_pages_test', 'pair_device_test', 'model_router_test', 'host_embeddings_test', 'host_desktop_tool_test', 'host_atelier_tools_test', 'host_tpl_import_test', 'py_test', 'sqlite_test', 'mcp_test', 'hb_test', 'prov_test', 'ctx_test', 'memrag_test', 'api_test', 'api_java_test', 'flows_test', 'bridge_test', 'tpl_test', 'reply_test', 'tf_test', 'tf_gpu_test', 'traj_test', 'apps_test', 'jadelink_test', 'vector_test', 'aicord_test', 'discord_test', 'discord_archive_py', 'discord_admin_py', 'migrate_test', 'layout_test', 'leaves_test'];
const pick = process.argv.slice(2).map(a => a.replace(/\.(mjs|py)$/, ''));
const suites = pick.length ? ALL.filter(s => pick.includes(s)) : ALL;

for (const f of [WEB, APK, path.join(ROOT, 'dist', 'tw.css')]) if (!fs.existsSync(f)) { console.error(`Missing ${path.relative(ROOT, f)}: run npm run build first.`); process.exit(1); }
const W = path.join(ROOT, 'tests', '.work');
fs.rmSync(W, { recursive: true, force: true }); fs.mkdirSync(path.join(W, 'sq', 'build'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'dist', 'tw.css'), path.join(W, 'tw.css'));
for (const d of ['mpymock', 'xdcfix', 'hbfiles']) fs.symlinkSync(path.join(ROOT, 'tests', 'fixtures', d), path.join(W, d));
fs.symlinkSync(path.join(ROOT, 'pandora-vector'), path.join(W, 'pandora-vector'));
fs.symlinkSync(path.join(ROOT, 'pandora-discord'), path.join(W, 'pandora-discord'));
fs.symlinkSync(path.join(ROOT, 'app', 'modules'), path.join(W, 'vault'));
fs.copyFileSync(path.join(ROOT, 'app', 'vendor', 'sqlite3.min.wasm'), path.join(W, 'sq', 'build', 'sqlite3.min.wasm'));

const env = { ...process.env, JV_NM: NM, JV_WEB: WEB, JV_APK: APK, NODE_PATH: NM };
const run = (name) => new Promise(resolve => {
  const py = name.endsWith('_py') || name === 'sq_shim_test';
  const cmd = py ? ['python3', [path.join(ROOT, 'tests', name + '.py')]] : [process.execPath, [path.join(ROOT, 'tests', name + '.mjs')]];
  const t0 = Date.now(); let out = '';
  const p = spawn(cmd[0], cmd[1], { cwd: W, env });
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  const timer = setTimeout(() => { out += '\n[timeout after 8 minutes]'; p.kill('SIGKILL'); }, 8 * 60 * 1000);
  p.on('close', code => {
    clearTimeout(timer);
    const fails = out.split('\n').filter(l => /^FAIL |\[pageerror\]|\[timeout/.test(l));
    const browser = !py && !name.startsWith('sq_');
    const ok = code === 0 && !fails.length && (!browser || /ALL PASS/.test(out));
    resolve({ name, ok, ms: Date.now() - t0, fails, out, code });
  });
});

let bad = 0;
for (const s of suites) {
  process.stdout.write(`${s.padEnd(16)} `);
  const r = await run(s);
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${(r.ms / 1000).toFixed(0)}s`);
  if (!r.ok) {
    bad++; const lines = r.fails.length ? r.fails : r.out.split('\n').slice(-15);
    console.log(lines.map(l => '    ' + l.slice(0, 300)).join('\n'));
    // On GitHub Actions, also as annotations, so the failure shows on the run's summary page without opening the log.
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=${s} failed::` + lines.slice(0, 15).map(l => l.slice(0, 1400).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, ' ')).join('%0A'));
  }
}
console.log(`\n${suites.length - bad}/${suites.length} suites passed`);
process.exit(bad ? 1 : 0);
