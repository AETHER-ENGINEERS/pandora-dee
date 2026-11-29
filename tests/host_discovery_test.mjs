// Finding the home host on the house's network (host/discovery.cjs): an installer asks, each host answers with where
// it is and who lives there (names only), and nothing answers a question it doesn't recognize.
import dgram from 'node:dgram';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createDiscovery, findHosts } = require(path.join(ROOT, 'host', 'discovery.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const PORT = 47000 + Math.floor(Math.random() * 600);
const info = () => ({ name: 'Fae (test)', port: 8741, version: '0.1.0', residents: [{ id: 'fae', name: 'Fae (test)', key: 'never-sent' }, { id: 'noe', name: 'Noe (test)' }] });
let d;
try {
  d = createDiscovery({ port: PORT, onlyHere: true, info });
  await new Promise((r) => setTimeout(r, 200));
  const found = await findHosts({ port: PORT, waitMs: 800 });
  const f = found.find((x) => x.address === '127.0.0.1');
  ok(f && f.name === 'Fae (test)' && f.port === 8741 && f.residents.map((r) => r.id).join(',') === 'fae,noe', 'an installer asks, and the host answers with where it is and who lives there');
  ok(f && !JSON.stringify(found).includes('never-sent'), 'names only: nothing else of theirs is in the answer');
  // a question it doesn't know gets no answer
  const odd = await new Promise((resolve) => {
    const s = dgram.createSocket('udp4'); let got = false;
    s.on('message', () => { got = true; });
    s.bind(0, () => { s.send('who are you?', PORT, '127.0.0.1'); setTimeout(() => { s.close(); resolve(got); }, 500); });
  });
  ok(odd === false, 'anything but its own question goes unanswered');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  if (d) d.close();
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
