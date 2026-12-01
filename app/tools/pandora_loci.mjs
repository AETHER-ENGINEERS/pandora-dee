// Vault Loci (Jade Vault 2.24, apps/vault-loci) as Pandora's: the same app, with her name where the map speaks of Jade,
// her purple (#BD72F3) for its accents, and her sprite: Pandora redrawn in pixel art, from her own portrait, over the
// poses of Jade's sprite sheet (app/assets/vault-loci/pandora.webp: the same 4x4 frames of 181x278; drawn with an
// editing model, its back row on its own; an earlier recolor of Jade's sprite came from app/tools/loci_recolor.cjs).
// Jade's own package stays as Lucky made it,
// so later versions merge cleanly; this copy is what the build packs (dist/vault-loci-pandora → dist/vault-loci.xdc).
// The app's protocol names (jade@jade.vault, JadeLoci, window.__jade) are left as they are: apps and her Atelier use them.
// Each change must find its place exactly once, so a new version of the app that moves one stops the build, saying which.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const SRC = path.join(ROOT, 'apps', 'vault-loci'), OUT = path.join(ROOT, 'dist', 'vault-loci-pandora');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'app', 'assets', 'vault-loci', 'pandora.webp'), path.join(OUT, 'assets', 'jade.webp'));
// her room: an Atelier, painted anew (Jade's server room stays hers), with the floor, places and lights laid on it below
fs.copyFileSync(path.join(ROOT, 'app', 'assets', 'vault-loci', 'atelier.webp'), path.join(OUT, 'assets', 'vault.webp'));

const file = path.join(OUT, 'index.html');
let s = fs.readFileSync(file, 'utf8');
const rep = (a, b, n = 1) => {
  const got = s.split(a).length - 1;
  if (got !== n) { console.error(`pandora_loci: expected ${n} of ${JSON.stringify(a.slice(0, 80))}, found ${got}`); process.exit(1); }
  s = s.split(a).join(b);
};
// her words, where the map speaks of Jade
rep("aria-label=\"Top-down map of Jade's vault.", "aria-label=\"Top-down map of Pandora's Atelier.");
rep("<span>Jade's light</span>", "<span>Pandora's light</span>");
rep('aria-label="Chat with Jade"', 'aria-label="Chat with Pandora"');
rep('Say something to Jade. She answers here, and can walk the map while you talk.', 'Say something to Pandora. She answers here, and can walk the map while you talk.', 2);
rep('placeholder="Message Jade&hellip;" aria-label="Message Jade"', 'placeholder="Message Pandora&hellip;" aria-label="Message Pandora"');
rep("'Jade is thinking\\u2026'", "'Pandora is thinking\\u2026'");
rep("{info:'Jade found the '+l.name}", "{info:'Pandora found the '+l.name}");
// a whole section, from one line to the next, found exactly once
const section = (from, to, body) => {
  const i = s.indexOf(from), j = i < 0 ? -1 : s.indexOf(to, i);
  if (i < 0 || j < 0 || s.indexOf(from, i + 1) >= 0) { console.error(`pandora_loci: no single section from ${JSON.stringify(from)} to ${JSON.stringify(to)}`); process.exit(1); }
  s = s.slice(0, i) + body + s.slice(j);
};
// the Atelier's floor, furniture and walls (map px, on the 2576x1438 painting)
section('const WALK=', 'const FWH=', `const WALK=[[225,411,2380,1151],[1183,1127,1393,1199]];
const BLOCK=[[225,386,330,934],[2302,322,2383,934],[1827,966,2214,1191],[2246,1022,2383,1191]];
const OCC=BLOCK.map(b=>[b[0],b[1],b[2],b[3],80]).concat([
  [-300,-300,2900,400,130],[-300,-300,225,1800,130],[2383,-300,2900,1800,130],
  [-300,1151,1183,1800,130],[1393,1151,2900,1800,130],[1183,1199,1393,1800,130]]);
`);
// her eleven places, where they stand in the Atelier (the same names and ids: the tool and her skill use them)
section('const LOCI=[', 'const IDS=', `const LOCI=[
 {name:'Core Vault',glyph:'◉',sub:'Sealed memory',a:[1288,217],s:[1288,443],
  desc:'The iron strongbox in the alcove at the back of the room: the things that matter most. It is a place to remember, not a lock, so nothing secret goes here.',
  items:['Your most important memories','Not a lock: never passwords or keys']},
 {name:'Agent Bay',glyph:'☺',sub:'Who answers you',a:[580,242],s:[580,451],
  desc:'Two armchairs under the portraits, for the ones who answer. Pin here what you know about models, the router and helpers.',
  items:['Models, and who answers what','The router and helpers']},
 {name:'Tool Shed',glyph:'⚙',sub:'What Pandora can reach',a:[958,209],s:[958,451],
  desc:'The pegboard of tools and brushes: skills and servers. Browser, SSH, MCP: everything with a plug on it hangs here.',
  items:['Tools, skills and servers','How-tos']},
 {name:'Workbench',glyph:'▤',sub:'Work in progress',a:[1739,242],s:[1739,451],
  desc:'The long bench of jars and half-finished crafts: what is being made right now, flows, apps and drafts.',
  items:['Work in progress','Projects, flows, drafts']},
 {name:'Archive',glyph:'▦',sub:'Closed chapters',a:[2198,217],s:[2157,451],
  desc:'Chests and trunks in the corner, holding finished conversations and backups. Nothing is thrown away here, only packed.',
  items:['Finished things','Old chats and backups']},
 {name:'The Stacks',glyph:'≡',sub:'Knowledge',a:[145,676],s:[386,676],
  desc:'Tall shelves of books and scrolls, holding what Pandora knows: her leaves, documents and the vector memory.',
  items:['Facts and notes','Documents and references']},
 {name:'Fleet Console',glyph:'⌖',sub:'Other devices',a:[515,1272],s:[515,1127],
  desc:'The window seat looks out on the rest of her places: the host, her windows and phones.',
  items:['Other devices','Machines Pandora can reach']},
 {name:'Comms Desk',glyph:'✉',sub:'Messages in and out',a:[2021,1095],s:[2021,926],
  desc:'The writing desk, with letters, quills and a wax seal. Messenger bridges and Discord come in here.',
  items:['People','Messages and channels']},
 {name:'Schedule Deck',glyph:'◷',sub:'Things on a timer',a:[2318,1127],s:[2318,966],
  desc:'The grandfather clock and the calendar, for everything that wakes Pandora up on its own: heartbeat, schedules, curiosity.',
  items:['Reminders','Routines and things on a timer']},
 {name:'Trajectory Lockers',glyph:'☆',sub:'Every run, filed',a:[2439,644],s:[2254,644],
  desc:'The cabinets along the east wall: each run is filed in a drawer with a thumbs-up or thumbs-down. This is the raw material for tuning.',
  items:['Past runs','Ratings and lessons']},
 {name:'The Gate',glyph:'△',sub:'Outside world',a:[1288,1272],s:[1288,1167],
  desc:'The door: the only way out. Web pages, the browser and everything that is not the Atelier.',
  items:['The outside world','Links and errands']}
];
`);
// candlelight (amber) and her crystal lamps (violet): [x, y, reach, strength, colour]
section('const SCREENS=', '/* ---------- state', `const SCREENS=[[113,129,110,.7],[596,225,110,.7],[282,427,110,.65],[282,837,110,.65],[1034,1127,110,.7],
 [1880,942,110,.75],[2149,950,110,.75],[1795,1167,100,.6],
 [2343,378,130,.8,'189,114,243'],[2343,564,130,.8,'189,114,243'],[2343,877,130,.8,'189,114,243'],[1530,1135,130,.8,'189,114,243']];

`);
rep('const P={x:1300,y:1285,', 'const P={x:1288,y:966,');
// her lights: no neon lanes, corridor strips, beacon or data packets in an Atelier; the strongbox keeps a soft violet glow
section('function lights(', 'function drawDust(', `function lights(c,t,mode){ // mode 'cut' (destination-out) or 'tint' (lighter)
  const G=L.glow,cut=mode==='cut';
  SCREENS.forEach((s,i)=>{if(!visible(s[0],s[1],s[2]))return;const k=s[3]*flick(i,t)*G;
    cut?radial(c,s[0],s[1],s[2]*1.15,'0,0,0',Math.min(1,k)):radial(c,s[0],s[1],s[2],s[4]||'255,176,80',.34*k)});
  const vp=(.75+.25*Math.sin(t*1.6))*G;
  cut?radial(c,1288,260,300,'0,0,0',.6*vp):radial(c,1288,260,300,'189,114,243',.2*vp);
}
function packets(c,t){}
`);
// warm dust motes, her purple glow on the sprite, no scanlines unless asked, and a dusk-violet frame
rep('c.fillStyle=`rgba(190,255,220,', 'c.fillStyle=`rgba(255,225,190,');
rep("c.shadowColor='rgba(60,255,170,.85)'", "c.shadowColor='rgba(189,114,243,.85)'");
rep('glow:1,shadows:true,dust:true,scan:true,labels:true', 'glow:1,shadows:true,dust:true,scan:false,labels:true');
rep('--bg:#040907; --ink:#d8f5e4; --dim:#80b399;', '--bg:#08050b; --ink:#efe2f7; --dim:#a98fbd;');
rep('--glass:rgba(5,15,11,.80);', '--glass:rgba(14,8,18,.80);');
// her purple for the map's accents (Jade's green was the app's own theme)
rep('--jade:#2fe39a; --jade-2:#17a56d;', '--jade:#BD72F3; --jade-2:#8a4fc0;');
rep('<b>JADE VAULT</b>/ LOCI', "<b>PANDORA'S ATELIER</b>/ LOCI");
// and every other green in it, wherever it is written: accents to her purple, the dark glass to dusk violet,
// and her lantern to warm candlelight (a green lantern tinted her sprite green)
for (const [a, b] of [
  ['rgba(47,227,154,', 'rgba(189,114,243,'], ["'47,227,154'", "'189,114,243'"], ['#2fe39a', '#BD72F3'],
  ['rgba(90,255,175,', 'rgba(255,200,140,'],
  ['#d8f5e4', '#efe2f7'], ['#80b399', '#a98fbd'], ['#eafff4', '#f7eefc'], ['#bfe3cf', '#dcc8ea'], ['#a6e8c6', '#d4b6ec'],
  ['rgba(216,245,228,', 'rgba(239,226,247,'],
  ['rgba(5,15,11,', 'rgba(14,8,18,'], ['rgba(4,16,11,', 'rgba(14,8,18,'], ['rgba(3,12,9,', 'rgba(10,6,14,'], ['rgba(2,8,6,', 'rgba(8,4,10,'],
  ['rgba(0,4,3,', 'rgba(4,2,6,'], ['#03150d', '#120a18'], ['#020504', '#050308'],
]) s = s.split(a).join(b);
fs.writeFileSync(file, s);

// the app's description, where people read it
const mf = path.join(OUT, 'manifest.toml');
if (fs.existsSync(mf)) fs.writeFileSync(mf, fs.readFileSync(mf, 'utf8').replace("of Jade's vault", "of Pandora's Atelier").replace(/\bJade\b/g, 'Pandora'));
console.log('dist/vault-loci-pandora: Vault Loci as Pandora\'s');
