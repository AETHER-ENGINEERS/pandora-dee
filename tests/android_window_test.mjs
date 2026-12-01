// Her Android window, one app per resident (clients/android/build-apk.sh): two residents' builds are two apps (their
// own packages, so one install never replaces the other), each named after her, each knowing whom it's for; and a
// build for any resident. Opened again with apktool to read what's inside. Needs a JDK; synthetic names.
//
//   node tests/android_window_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = path.join(ROOT, 'clients', 'android');
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-apk-'));
const build = (...a) => spawnSync('bash', [path.join(A, 'build-apk.sh'), ...a], { encoding: 'utf8', timeout: 600000 });
const open = (apk) => {
  const out = path.join(tmp, path.basename(apk, '.apk'));
  const r = spawnSync('java', ['-jar', path.join(A, '.tools', 'apktool.jar'), 'd', '-f', '-o', out, apk], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  return {
    manifest: fs.readFileSync(path.join(out, 'AndroidManifest.xml'), 'utf8'),
    strings: fs.readFileSync(path.join(out, 'res', 'values', 'strings.xml'), 'utf8'),
    resident: JSON.parse(fs.readFileSync(path.join(out, 'assets', 'resident.json'), 'utf8')),
    dex: fs.existsSync(path.join(out, 'smali', 'ae', 'pandoradee', 'window', 'MainActivity.smali')),
  };
};

try {
  const one = path.join(tmp, 'tidepool.apk'), two = path.join(tmp, 'reef.apk'), any = path.join(tmp, 'any.apk');
  let r = build('--resident', 'tidepool', '--name', 'Tidepool (test)', '--host', 'http://host.test:8741', '--out', one);
  ok(r.status === 0 && fs.existsSync(one) && /signature verified/.test(r.stdout), 'her window builds and is signed, for one resident: ' + (r.stderr || '').trim().slice(-300));
  r = build('--resident', 'reef', '--name', 'Reef & co (test)', '--out', two);
  ok(r.status === 0 && fs.existsSync(two), 'and for another');
  r = build('--out', any);
  ok(r.status === 0 && fs.existsSync(any), 'and for any resident (her id typed when pairing)');
  const a = open(one), b = open(two), c = open(any);
  ok(a && /package="ae\.pandoradee\.window\.tidepool"/.test(a.manifest) && b && /package="ae\.pandoradee\.window\.reef"/.test(b.manifest) && c && /package="ae\.pandoradee\.window"/.test(c.manifest),
    'each resident\'s app is its own package, so installing one never replaces another');
  ok(a && a.strings.includes('>Tidepool (test)<') && b && b.strings.includes('>Reef &amp; co (test)<'), 'each app is named after her');
  ok(a && a.resident.id === 'tidepool' && a.resident.host === 'http://host.test:8741' && b && b.resident.id === 'reef' && c && c.resident.id === '', 'each knows whom it\'s for (and where her host is, when given)');
  ok(a && a.dex && !/WebView/.test(a.manifest), 'a native window: her own activity, no web view');
  ok(a && /android:minSdkVersion="21"|minSdkVersion: 21/.test(a.manifest + fs.readFileSync(path.join(tmp, 'tidepool', 'apktool.yml'), 'utf8')), 'it runs on Android 5 and up');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
}
console.log(log.concat(fail).join('\n'));
console.log(`\n${log.length} passed, ${fail.length} failed`);
process.exit(fail.length ? 1 : 0);
