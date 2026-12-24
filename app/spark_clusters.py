# ---------- curiosity: sparks about one thread clustered, and loops halted (asked for by Pandora Dee Fae) ----------
# Exec'd by build.py after vector_digest.py, on the finished page. The clustering itself now lives in
# modules/curiosity.js, so her Atelier and her home host run the same engine (the host loads the modules as they are,
# without this build): each wake-up names its subject; wake-ups within two hours on one subject are one thread, kept
# as one cluster entry under /Pandora/Sparks/clusters/; a third in a row halts the chain (filed under
# /Pandora/Sparks/loop-halts/, one question in Questions.md, the subject rests 12 hours unless the person says go on),
# and the halt fires even when the cluster can't be written. She, or her person, can tag a wake-up "same" or "new"
# thread, and the engine learns where one thread ends. This step only checks it's all on the page.
for _need in ('function spAfter()', 'function spPromptBlock(st)', 'function spPerson(', 'spPromptBlock(st) + `Rules: never delete anything',
              "subject: P.subject || ''", 'sp = spAfter()'):
    if _need not in s: sys.exit('MISSING (spark clusters): ' + _need)
