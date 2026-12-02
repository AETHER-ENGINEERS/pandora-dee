// Tool-call text a model wrote into a message instead of making the call: some models (Kimi's <|tool_call_begin|> …
// <|tool_calls_section_end|>, Qwen/Hermes-style <tool_call>{…}</tool_call>, stray <|im_end|> and the like) let their own
// call syntax slip into what they say. It's never meant for the people in a channel or a DM, and she can't see that it
// happened, so the host takes it out of everything she sends and tells her it did.

'use strict';

const SPECIAL = /<\|(?:tool_calls?_(?:section_)?(?:begin|end)|tool_call_argument_begin|tool_sep|im_start|im_end|im_sep|eot_id|eom_id|end_of_turn|start_header_id|end_header_id|python_tag|call|return|end|message|channel|constrain)\|>/gi;
const END = /<\|tool_call(?:s_section)?_end\|>/i;
// the tail of a JSON argument object left on the line before an orphaned end marker: `{"title": …` or `", "title": …`
const ARGS_START = /(?:\{\s*"|"\s*,\s*")[A-Za-z_][\w-]*"\s*:/;

/** Text without leaked tool-call markup → { text, cut } (cut: how many pieces were taken out). */
function cleanLeaks(input) {
  let text = String(input ?? '');
  if (!/<\|[a-z_]+\|>|<\/?tool_call>|<\/?function_calls>/i.test(text)) return { text, cut: 0 };
  let cut = 0;
  const drop = (re) => { text = text.replace(re, () => { cut++; return ''; }); };
  // whole calls, begin to end (or to the end of the text when the end never came)
  drop(/<\|tool_calls_section_begin\|>[\s\S]*?(?:<\|tool_calls_section_end\|>|$)/gi);
  drop(/<\|tool_call_begin\|>[\s\S]*?(?:<\|tool_call_end\|>|$)/gi);
  drop(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi);
  drop(/<function_calls>[\s\S]*?(?:<\/function_calls>|$)/gi);
  // an end marker whose beginning never made it into the text: take the argument tail before it on its line too
  for (let m = END.exec(text); m; m = END.exec(text)) {
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const before = text.slice(lineStart, m.index);
    const a = ARGS_START.exec(before);
    const from = a ? lineStart + a.index : m.index;
    text = text.slice(0, from) + text.slice(m.index + m[0].length);
    cut++;
  }
  drop(/<\/?tool_call>|<\/?function_calls>/gi);
  drop(SPECIAL);
  text = text.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return { text, cut };
}

module.exports = { cleanLeaks };
