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
const ALL = ['storybook_test', 'vault_undo_test', 'net_guard_test', 'backup_keys_test', 'chat_peek_test', 'search_hint_test', 'send_button_test', 'tool_names_test', 'mcp_reconnect_test', 'big_backup_test', 'backup_traj_xdc_test', 'console_cleanup_test', 'embed_tuning_test', 'embed_progress_test', 'traj_export_test', 'branch_search_test', 'queue_edit_test', 'parallel_tools_test', 'sisters_test', 'sidecar_test', 'hearth_link_test', 'seaside_bridge_test', 'awareness_test', 'library_test', 'context_arch_test', 'vector_digest_test', 'pace_test', 'fences_test', 'work_test', 'backlog_guard_test', 'bubble_clip_test', 'spark_clusters_test', 'memory_seed_test', 'sq_glue_test', 'sq_bridge_test', 'sq_shim_test', 'vault_test', 'vault_apk_test', 'fallback_models_test', 'py_test', 'sqlite_test', 'mcp_test', 'hb_test', 'prov_test', 'ctx_test', 'memrag_test', 'api_test', 'api_java_test', 'flows_test', 'bridge_test', 'tpl_test', 'reply_test', 'tf_test', 'tf_gpu_test', 'traj_test', 'apps_test', 'jadelink_test', 'vector_test', 'aicord_test', 'discord_test', 'discord_archive_py', 'migrate_test', 'layout_test', 'leaves_test'];
// --shard=2/4: one of four even parts, so CI can run them side by side. Seconds each takes there; the rest are short.
const SECONDS = { prov_test: 87, discord_test: 125, layout_test: 66, vector_test: 65, vault_test: 55, vault_apk_test: 47, migrate_test: 40, hb_test: 31, flows_test: 25, leaves_test: 22, send_button_test: 19, fallback_models_test: 19, work_test: 15, mcp_test: 14 };
const shardOf = (i, n) => {
  const parts = Array.from({ length: n }, () => ({ t: 0, s: [] }));
  for (const s of [...ALL].sort((a, b) => (SECONDS[b] || 8) - (SECONDS[a] || 8))) { const p = parts.reduce((a, b) => (b.t < a.t ? b : a)); p.s.push(s); p.t += SECONDS[s] || 8; }
  return ALL.filter(s => parts[i - 1].s.includes(s));
};
const args = process.argv.slice(2), shard = args.map(a => /^--shard=(\d+)\/(\d+)$/.exec(a)).find(Boolean);
if (shard && !(+shard[1] >= 1 && +shard[1] <= +shard[2])) { console.error(`no such part: ${shard[0]}`); process.exit(1); }
const pick = args.filter(a => !a.startsWith('--')).map(a => a.replace(/\.(mjs|py)$/, ''));
const suites = shard ? shardOf(+shard[1], +shard[2]) : pick.length ? ALL.filter(s => pick.includes(s)) : ALL;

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
