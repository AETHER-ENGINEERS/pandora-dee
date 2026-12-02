// Vector links (vectorapp.io/go#c/<community>/<channel>) reach her whole, with their ids read out, and work where a chat
// is asked for: on the host (host/golink.cjs, the loop's note, the vector tool's chat) and in her Atelier
// (app/modules/vector.js). A link to a channel she isn't in says an invite is needed. Synthetic ids.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { goLinks, goNote, goTarget } = require(path.join(ROOT, 'host', 'golink.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);

const COM = 'de09' + 'a1'.repeat(30), CH = '0a7c' + 'b2'.repeat(30), MSG = 'c3'.repeat(32);
const LINK = `https://vectorapp.io/go#c/${COM}/${CH}`;
const said = `Come over to the new room: ${LINK} (see you there)`;

// ---- the host ----
let l = goLinks(said);
ok(l.length === 1 && l[0].url === LINK && l[0].community === COM && l[0].channel === CH && !l[0].message, 'a channel link is read whole, with its community and channel');
ok(goLinks(`vector://go#c/${COM}`)[0]?.community === COM && goLinks(`https://web.vectorapp.io/#go/c/${COM}/${CH}/${MSG}`)[0]?.message === MSG && goLinks(`https://vectorapp.io/go#m/${MSG}`)[0]?.message === MSG, 'all three forms, a community, a channel message and a DM message');
ok(goLinks(`https://vectorapp.io/go#c/${COM.slice(0, 40)}`).length === 0 && goLinks(`https://vectorapp.io/go#c/${COM}ff`).length === 0, 'a cut or overlong id is not taken for a link');
ok(goLinks(`https://vectorapp.io/go#c/${COM.toUpperCase()}/${CH}`)[0]?.community === COM, 'ids are read in lower case, as Vector holds them');
let n = goNote(said);
ok(n.includes(LINK) && n.includes(`chat id is ${CH}`) && /invite/.test(n), 'her note names the link whole, its chat id, and that a link is not an invite');
ok(goNote(said, () => 'Atelier › general').includes('You are in it (Atelier › general)') && goNote(said, () => false).includes("isn't one of your channels"), 'when it is known whether she is in it, the note says so');
ok(goNote('no links here') === '', 'no note without a link');
ok(goTarget(LINK) === CH && goTarget(`  ${LINK}  `) === CH, 'a channel link where a chat is asked for is that channel');
let threw = ''; try { goTarget(`https://vectorapp.io/go#c/${COM}`); } catch (e) { threw = e.message; }
ok(/community/.test(threw) && /communities lists them/.test(threw), 'a community link where a chat is asked for says to pick a channel');
ok(goTarget('general') === null && goTarget(`${LINK} please`) === null, 'anything else is left to the usual lookup');
const bt = fs.readFileSync(path.join(ROOT, 'host', 'bridge_tools.cjs'), 'utf8'), rt = fs.readFileSync(path.join(ROOT, 'host', 'runtime.cjs'), 'utf8');
ok(/goTarget\(t\)/.test(bt) && /goNote\(m\.text\)/.test(rt), 'the host uses them: the vector tool\'s chat, and the note with each Vector message');

// ---- her Atelier ----
const src = fs.readFileSync(path.join(ROOT, 'app', 'modules', 'vector.js'), 'utf8');
const a = src.indexOf('// ---- Vector links'), b = src.indexOf('const VEC_ACTIONS');
ok(a > 0 && b > a, 'her Atelier has the same reading');
const box = { VEC: { chans: { [CH]: { label: 'Atelier › general', name: 'general', community: 'Atelier' } }, names: {} }, S: {}, cur: null };
vm.createContext(box); vm.runInContext(src.slice(a, b) + '\n;globalThis.out = { vecGoLinks, vecGoNote, vecQuote, vecTarget };', box);
const A = box.out;
ok(A.vecGoLinks(said)[0]?.channel === CH, 'her Atelier reads the link');
ok(A.vecGoNote(said).includes('You are in it (Atelier › general)'), 'and knows when it is one of her channels');
box.VEC.chans = {};
ok(A.vecGoNote(said).includes("isn't one of your channels"), 'and when it is not');
ok(A.vecTarget(LINK) === CH, 'a channel link works as "to"');
const q = A.vecQuote(`${'x'.repeat(80)} ${LINK} and more words after it`);
ok(q.includes(LINK) && q.endsWith('…'), 'a shortened quote keeps a link whole: ' + q.slice(-40));
ok(A.vecQuote('short') === 'short' && A.vecQuote('y'.repeat(200)).length === 121, 'other quotes are shortened as before');

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
