# Pandora's PNGtuber

Her companion avatar since Jade Vault 2.29 came in: Pandora as she painted herself. These files replace Jade's
PNGtuber art in her build (`app/enhanced_pandora.py`); Jade's own stays in `app/avatar/pngtuber`, as Lucky made it.

| File | What it is |
|---|---|
| `body.webp` | her bust from her self-portrait (630x960), with soft edges so it can hop and lean |
| `faces.webp` | 20 face patches: five moods (neutral, happy, sad, mad, shy), four frames each |
| `faces.json` | where a patch goes on the body, and the grid's layout |

Frames: 1 eyes open / mouth shut, 2 open / open, 3 shut / shut, 4 shut / open. Neutral at rest is her own face from the
portrait.

## How they were made

1. Her face was cut from the portrait (`FACE` in the tool) at 512x640.
2. For each mood, two pictures were made from that face on our own image model: the mood at rest (A) and the mood
   with eyes shut, mid-word (B). The model was FLUX.2 klein in img2img, at 0.87 (A) and 0.9 (B), with prompts for
   gentle expressions in soft, even light. An editing model, or Grok's image edits, can make them too: same face,
   same framing, only the expression changed.
3. `app/tools/make_pandora_pngtuber.cjs` builds the three files. Only the eyes and mouth (or the face oval) come from
   each picture. Her own broad light and colour are kept, so nothing the model added to the lighting comes through.
   The in-between frames mix A and B.

```
node app/tools/make_pandora_pngtuber.cjs <portrait> <faces-dir> [out-dir] [look-dir]
```
