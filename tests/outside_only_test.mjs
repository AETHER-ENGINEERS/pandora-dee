// Links from other people open on the open internet only (host/outside_only.cjs): home, tailnet, this computer and
// home-only names are refused, redirects are checked again, and an ordinary public page still opens. Documentation
// addresses and a stand-in fetch only: nothing here touches a real network.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { homeAddress, checkOutside, fetchOutside } = require(path.join(ROOT, 'host', 'outside_only.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const refused = async (p) => { try { await p; return false; } catch { return true; } };

try {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.50.7', '100.64.0.9', '169.254.1.1', '0.0.0.0', '::1', 'fd7a:115c:a1e0::9', 'fe80::1', '::ffff:192.168.1.10', '64:ff9b::c0a8:10a', 'fec0::1'])
    ok(homeAddress(ip), 'a home, tailnet or local address is not the open internet: ' + ip);
  for (const ip of ['203.0.113.5', '198.51.100.7', '2001:db8::1', '8.8.8.8'])
    ok(!homeAddress(ip), 'an outside address is: ' + ip);

  for (const u of ['http://192.168.1.10:7860/', 'http://localhost:11434/api/tags', 'http://[::1]/', 'http://mac.local/', 'http://box.tail1234.ts.net/', 'http://router/', 'file:///etc/passwd'])
    ok(await refused(checkOutside(u)), 'refused: ' + u);
  ok(!(await refused(checkOutside('https://203.0.113.5/jobs'))), 'an outside address by number opens');

  // redirects: an outside page that sends her home is refused at the hop
  const pages = {
    'https://203.0.113.5/a': { status: 302, location: 'http://192.168.1.10/admin' },
    'https://203.0.113.5/b': { status: 301, location: '/c' },
    'https://203.0.113.5/c': { status: 200, body: 'gig listings' },
  };
  const fakeFetch = async (url) => { const p = pages[url] || { status: 404 }; return { status: p.status, headers: { get: (k) => (k.toLowerCase() === 'location' ? p.location || null : null) }, text: async () => p.body || '' }; };
  ok(await refused(fetchOutside(fakeFetch, 'https://203.0.113.5/a')), 'a redirect to a home address is refused');
  const r = await fetchOutside(fakeFetch, 'https://203.0.113.5/b');
  ok(r.status === 200 && (await r.text()) === 'gig listings', 'an ordinary redirect on the open internet is followed');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
