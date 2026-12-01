# Pandora Dee enhanced: run by build.py (exec, so rep/rd/s are build.py's) after every other step.
# Jade Vault 2.18.2's features are merged in above; this gives them Pandora Dee's words and puts each behind its own
# switch, all off by default. Pandora Dee's own behaviour does not change until one is turned on.

# ---------- her words where people read them ----------
for old, new, *n in [
    ('Kiosk mode: Jade is the home screen', 'Kiosk mode: Pandora is the home screen'),
    ('only runs Jade. She starts when it boots', 'only runs Pandora. She starts when it boots'),
    ('On: the screen is pinned to Jade.', 'On: the screen is pinned to Pandora.'),
    ('Press Home and pick Jade, then', 'Press Home and pick Pandora, then'),
    (">Jade's memory search uses <b>hybrid search</b>", ">Pandora's memory search uses <b>hybrid search</b>"),
    ('for her own collections and your notes. The index is the file <span class="text-yl">Jade/.index/vectors.db</span>', 'for her own collections and your leaves. The index is the file <span class="text-yl">Pandora/.index/vectors.db</span>'),
    ('Also index all my notes (so the embeddings tool can search the whole vault by meaning)', 'Also index all my leaves (so the embeddings tool can search the whole Atelier by meaning)'),
    ('>Talk to Jade without touching the screen', '>Talk to Pandora without touching the screen'),
    ('> Let Jade use the camera, microphone, location, sensors and the phone itself (alarms, sounds, calls, texts)</label>', '> Let Pandora use the camera, microphone, location and sensors (the senses tool and the Talk button)</label>'),
    ('With a transcription model, Jade records each phrase', 'With a transcription model, Pandora records each phrase'),
    ('> Let Jade use her own web browser', '> Let Pandora use her own web browser'),
    ('> Let Jade drive other apps on the phone', '> Let Pandora drive other apps on the phone'),
    ('> Let Jade control the phone', '> Let Pandora control the phone'),
    ('<b>Curiosity wake-ups</b>: Jade wakes at random times', '<b>Curiosity wake-ups</b>: Pandora wakes at random times'),
    ('> Let Jade hand side jobs to a sub-agent', '> Let Pandora hand side jobs to a sub-agent'),
    ('> Let Jade search several lines of reasoning', '> Let Pandora search several lines of reasoning'),
    ('> Let Jade set up Sentry rules', '> Let Pandora set up Sentry rules'),
    ('Each switch above removes that whole set of tools from what Jade is told', 'Each switch above removes that whole set of tools from what Pandora is told'),
    ('/Jade/Config/Sentry.json', '/Pandora/Config/Sentry.json', 2),
    ('. Jade cannot edit the numbers above.', '. Pandora cannot edit the numbers above.'),
    ('SSH hosts: machines Jade can work on', 'SSH hosts: machines Pandora can work on'),
    ('> Let Jade open SSH sessions', '> Let Pandora open SSH sessions'),
    ('">Jade asks for a machine by name.', '">Pandora asks for a machine by name.'),
    ('> Ask me before Jade places a call', '> Ask me before Pandora places a call'),
    ('stops listening while Jade is talking', 'stops listening while Pandora is talking'),
    ('can open and edit them. Jade only keeps the list', 'can open and edit them. Pandora only keeps the list'),
    ('show up when you come back to Jade, or when you tap Rescan', 'show up when you come back to Pandora, or when you tap Rescan'),
    ('Python or scripts, but Jade can still open, move and delete them', 'Python or scripts, but Pandora can still open, move and delete them'),
    ('hand it over, so Jade knows the frame format', 'hand it over, so Pandora knows the frame format'),
    ('placeholder="hey jade, hey choom"', 'placeholder="hey pandora"'),
]:
    rep(old, new, *n)

# ---------- one switch per tool (Jade Vault's senses switch took most of the others with it) ----------
rep_between("WORLD_TOOL_DEFS.filter(t => (S.sensesOn !== false", ".map(f => ({ type: 'function', function: f })), ...mcpToolDefs()]));", "WORLD_TOOL_DEFS.filter(t => enhToolOn(t.name))")
rep("const skillRouted = () => skillActive().length > SKILL_ALL_MAX;", "const skillRouted = () => !!S.skillRouterOn && skillActive().length > SKILL_ALL_MAX;")
rep("  const mode = S.toolRouter || 'auto';", "  const mode = S.toolRouter || 'off';")
# 2.22: USB devices (the usb tool) start off here, with their own switch (Jade Vault has them on, with no box)
rep("...USB_TOOL_DEFS.filter(() => S.usbOn !== false)", "...USB_TOOL_DEFS.filter(() => !!S.usbOn)")

# ---------- 2.24: Vault Loci, off until switched on (Jade Vault installs it, its skill and its tool on first start) ----------
rep("setTimeout(() => { seedVaultLoci().catch(e => console.warn('Vault Loci not installed', e)); vmSeedSkill(); }, 1800);",
    "setTimeout(() => { if (!S.vaultLociOn) return; seedVaultLoci().catch(e => console.warn('Vault Loci not installed', e)); vmSeedSkill(); }, 1800);")
# her skills are hers: in /Pandora/skills, written by her Atelier
rep("const VM_SKILL_PATH = '/Jade/skills/vault-map/SKILL.md'", "const VM_SKILL_PATH = '/Pandora/skills/vault-map/SKILL.md'")
# the map is her Atelier (app/tools/pandora_loci.mjs paints it so)
rep("Walk the Vault Loci map (the memory palace of this vault you share with the user)", "Walk the Vault Loci map (the memory palace of your Atelier, which you share with the user)")
rep("<!-- vault-map-skill v${VM_SKILL_VER}: written by Jade Vault; delete this line to keep your own edits -->", "<!-- vault-map-skill v${VM_SKILL_VER}: written by Pandora Dee; delete this line to keep your own edits -->")

# ---------- 2.25: the knowledge graph, off until switched on (app/modules/knowledge.js is hers: her paths, her name) ----------
rep('<label class="kg-chk" title="Jade checks her factual claims', '<label class="kg-chk" title="Pandora checks her factual claims')
# in Jade Vault the knowledge line rides in the senses paragraph of the prompt; here senses start off, so it has a line of its own
rep("; knowledge: the knowledge graph (facts, rules, constraints) and a reasoner that proves answers: verify claims, query, check for contradictions' + kgPromptExtra() + '; lisp: Jade Lisp, your own Lisp for DSLs and scripts that call any tool; sched: your 3-tier scheduler for autonomous work (goals worked on in slices); gantt: long-term project plans (Gantt charts). Build tools", ". Build tools")
rep("${S.sensesOn !== false ? '- senses: your", "${S.knowledgeOn ? '- knowledge: the knowledge graph (facts, rules, constraints) and a reasoner that proves answers: verify claims, query, check for contradictions' + kgPromptExtra() + '\\n' : ''}${S.autonomyOn ? '- sched: your 3-tier scheduler for autonomous work (goals worked on in slices); gantt: long-term project plans (Gantt charts)\\n' : ''}${S.lispOn ? '- lisp: Jade Lisp, a small Lisp for DSLs and scripts that call any tool\\n' : ''}${S.sensesOn !== false ? '- senses: your")

# ---------- 2.26: the Queue and Plans (autonomy, Gantt), and Jade Lisp: each off until switched on ----------
rep('<label class="kg-chk" title="Jade works through the queue on her own', '<label class="kg-chk" title="Pandora works through the queue on her own')
# Jade Lisp's files go in her folders (build.py keys them under /Jade/)
_i = s.index('const LISP_SEED = {'); _j = s.index(';\n', _i)
s = s[:_i] + s[_i:_j].replace('{"/Jade/', '{"/Pandora/').replace(', "/Jade/', ', "/Pandora/') + s[_j:]

# ---------- 2.29: the PNGtuber, in her own likeness ----------
# Jade's PNGtuber is Jade; Pandora's is made from the portrait she made of herself (app/assets/pngtuber: her bust and
# her five moods, see app/assets/pngtuber/README.md). As in Jade Vault, Automatic is the PNGtuber, and Settings > Avatar
# still offers the Live2D model.
for _id, _f in (('png-body', 'body.webp'), ('png-faces', 'faces.webp')):
    _o = f'<script type="text/plain" id="{_id}">'; assert s.count(_o) == 1, _o
    _a = s.index(_o) + len(_o); _z = s.index('</script>', _a)
    s = s[:_a] + 'data:image/webp;base64,' + _b64.b64encode(open(os.path.join(D, 'assets', 'pngtuber', _f), 'rb').read()).decode() + s[_z:]
_o = '<script type="application/json" id="png-meta">'; assert s.count(_o) == 1, _o
_a = s.index(_o) + len(_o); _z = s.index('</script>', _a)
s = s[:_a] + open(os.path.join(D, 'assets', 'pngtuber', 'faces.json'), encoding='utf-8').read().strip() + s[_z:]
rep("toast(k === 'png' ? 'Jade is a PNGtuber now.' : 'Jade is Live2D now.', 'ok')", "toast(k === 'png' ? 'Pandora is a PNGtuber now.' : 'Pandora is Live2D now.', 'ok')")
# her moods: while she works she looks mischievous, not cross (her faces have a mischief row where Jade's have mad)
rep("thinking: 'shy', working: 'mad', happy: 'happy', error: 'sad' };", "thinking: 'shy', working: 'mischief', happy: 'happy', error: 'sad' };")
# her stage in her words: the tag by her mood is her name (it still opens her gemstone colours, named in its tooltip),
# and while she works she is tinkering, not "jacked in"
rep("const label = $('#btnTheme'); if (label) label.textContent = theme.name;", "const label = $('#btnTheme'); if (label) { label.textContent = 'Pandora'; label.title = `Her gemstone colours: ${theme.name}. Tap to choose`; }")
rep("""title="Choose Pandora's gemstone colors">Jade</button>""", """title="Choose Pandora's gemstone colors">Pandora</button>""")
rep("label: 'jacked in' }", "label: 'tinkering' }")

# ---------- the switches Jade Vault has no box for ----------
rep("""        <p class="hint leading-relaxed">Each switch above removes that whole set of tools from what Pandora is told""", """        <label class="flex items-center gap-2 text-sm" for="sLookOn"><input type="checkbox" id="sLookOn" class="accent-emerald-400 w-4 h-4"> Let Pandora look at images and videos in the Atelier (look) and run models on this device: .tflite (litert) and .onnx (onnx)</label>
        <label class="flex items-center gap-2 text-sm" for="sUsbOn"><input type="checkbox" id="sUsbOn" class="accent-emerald-400 w-4 h-4"> Let Pandora use USB devices you plug in and allow, one at a time (usb)</label>
        <label class="flex items-center gap-2 text-sm" for="sChatHistoryOn"><input type="checkbox" id="sChatHistoryOn" class="accent-emerald-400 w-4 h-4"> Let Pandora search and read your past chats (chat_history; needs memory on)</label>
        <label class="flex items-center gap-2 text-sm" for="sPlaybookOn"><input type="checkbox" id="sPlaybookOn" class="accent-emerald-400 w-4 h-4"> Playbooks: saved automations you approve, run without the model (adds the Playbooks tab, the playbook tool and playbook schedules)</label>
        <label class="flex items-center gap-2 text-sm" for="sAutonomyOn"><input type="checkbox" id="sAutonomyOn" class="accent-emerald-400 w-4 h-4"> Queue and Plans: goals Pandora can work on by herself in short slices, within limits you set (autonomous mode stays off until you turn it on in Queue), and Gantt plans for long projects (Schedule → Queue, Plans)</label>
        <label class="flex items-center gap-2 text-sm" for="sLispOn"><input type="checkbox" id="sLispOn" class="accent-emerald-400 w-4 h-4"> Jade Lisp: a small Lisp for scripts that call her tools and for little languages of your own (puts the interpreter, examples and a skill in her vault)</label>
        <label class="flex items-center gap-2 text-sm" for="sKnowledgeOn"><input type="checkbox" id="sKnowledgeOn" class="accent-emerald-400 w-4 h-4"> Knowledge graph: facts and rules with a reasoner that proves its answers, so Pandora can check her claims (Notes → Knowledge; facts she adds wait for your yes)</label>
        <label class="flex items-center gap-2 text-sm" for="sVaultLociOn"><input type="checkbox" id="sVaultLociOn" class="accent-emerald-400 w-4 h-4"> Vault Loci: a map of the Atelier as a memory palace, which you and Pandora walk together (installs the app in Apps, its skill, and the vault_map tool)</label>
        <label class="flex items-center gap-2 text-sm" for="sSkillRouterOn"><input type="checkbox" id="sSkillRouterOn" class="accent-emerald-400 w-4 h-4"> Skill router: with many skills, put only the ones that match the message in the prompt (find_skill for the rest)</label>
        <div><label class="lbl" for="sToolRouter">Tool router</label><select id="sToolRouter" class="field mt-1"><option value="off">Off: every tool that is on goes to the model</option><option value="auto">Auto: only when it saves a lot of context</option><option value="on">On: send the tools that match the message, more_tools for the rest</option></select></div>
        <p class="hint leading-relaxed">Each switch above removes that whole set of tools from what Pandora is told""")
s = s.replace('/* =====================================================================\n   BOOT', rd('enhanced.js') + '\n/* =====================================================================\n   BOOT', 1)
rep("  $('#sCompactAuto').checked = !!S.compactAuto;", "  enhFillSettings();\n  $('#sCompactAuto').checked = !!S.compactAuto;")
rep("  Object.assign(S, { jadeShow: $('#sJadeShow').checked,", "  Object.assign(S, enhReadSettings());\n  Object.assign(S, { jadeShow: $('#sJadeShow').checked,")
rep("saveSettings(); apiApply(); bgSync();", "saveSettings(); enhApply(); apiApply(); bgSync();")
# the Playbooks tab shows only while playbooks are on; the bar keeps its seven columns until then
rep('[hidden]{display:none!important}\n', '[hidden]{display:none!important}\n' + """body:not(.pb-on) .m-nav [data-tab="playbooks"]{display:none}
body:not(.pb-on) .m-nav{grid-template-columns:repeat(7,1fr)}
body:not(.pb-on) .m-nav .tab{font-size:8.8px;letter-spacing:.04em}
""")
