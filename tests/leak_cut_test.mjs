// Tool-call text a model writes into a message instead of calling (host/leaks.cjs): taken out of everything she sends,
// whole calls and orphaned tails alike, with ordinary words, emoji and code left as they were. Synthetic text only.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { cleanLeaks } = require(path.join(ROOT, 'host', 'leaks.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);

try {
  // the shape seen live: an end marker whose beginning never made it into the text, its argument tail before it
  const live = 'But the core link is proven. /sundropdance", "title": "Test reply on the bridge", "info": "Test reply on the bridge"}<|tool_call_end|><|tool_calls_section_end|>';
  let r = cleanLeaks(live);
  ok(r.text === 'But the core link is proven. /sundropdance', 'an orphaned end marker takes its argument tail with it: ' + JSON.stringify(r.text));
  ok(r.cut >= 2, 'both markers are counted');

  r = cleanLeaks('Logging it now. <|tool_calls_section_begin|><|tool_call_begin|>functions.journal:0<|tool_call_argument_begin|>{"text":"bridge works"}<|tool_call_end|><|tool_calls_section_end|>');
  ok(r.text === 'Logging it now.', 'a whole Kimi-style call goes: ' + JSON.stringify(r.text));

  r = cleanLeaks('On it!\n<tool_call>\n{"name": "journal", "arguments": {"text": "hi"}}\n</tool_call>');
  ok(r.text === 'On it!', 'a whole Hermes-style call goes');

  r = cleanLeaks('Half a call <|tool_call_begin|>functions.x:0<|tool_call_argument_begin|>{"a":');
  ok(r.text === 'Half a call', 'a call cut off before its end still goes');

  r = cleanLeaks('Done.<|im_end|>');
  ok(r.text === 'Done.' && r.cut === 1, 'a stray end-of-message token goes');

  const plain = 'Here is JSON for you: {"title": "x", "info": "y"} and a <b>tag</b> 🎐';
  r = cleanLeaks(plain);
  ok(r.text === plain && r.cut === 0, 'ordinary text, JSON and tags with no markers are left exactly as they were');

  r = cleanLeaks('<|tool_call_begin|>functions.send:0<|tool_call_argument_begin|>{}<|tool_call_end|>');
  ok(r.text === '' && r.cut > 0, 'a message that was only a call comes out empty (the host then sends nothing)');

  r = cleanLeaks('line one\nline two {"k": "v"}<|tool_call_end|>\nline three');
  ok(r.text === 'line one\nline two\nline three', 'only the line with the orphaned marker is touched: ' + JSON.stringify(r.text));
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
