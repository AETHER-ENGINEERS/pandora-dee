# Pandora's PNGtuber

Her companion avatar since Jade Vault 2.29 came in: Pandora as she painted herself. These files replace Jade's
PNGtuber art in her build (`app/enhanced_pandora.py`); Jade's own stays in `app/avatar/pngtuber`, as Lucky made it.

| File | What it is |
|---|---|
| `body.webp` | her bust from her self-portrait (630x960), with soft edges so it can hop and lean |
| `faces.webp` | 20 face patches: five moods (neutral, happy, sad, mischief, shy), four frames each |
| `faces.json` | where a patch goes on the body, and the grid's layout |

Frames: 1 eyes open / mouth shut, 2 open / open, 3 shut / shut, 4 shut / open. Neutral at rest is her own face from the
portrait. Her moods follow what she is doing: idle, listening and writing are neutral, thinking is shy, done is happy,
something failed is sad, and while she works she is **mischievous**, where Jade looks mad. Two moods move differently:

- **Sad** keeps her mouth still if she speaks (her face is enough); she still blinks.
- **Mischief** never blinks: a fixed, unbroken gaze, like a cat watching a bird through a window. Only her lips move.

## How they were made

1. Her face was cut from the portrait (`FACE` in the tool) at 512x640.
2. For each mood, two pictures were edited from that face on our own image model: the mood at rest (A) and the mood
   with eyes shut, mid-word (B; for mischief, eyes open). Mostly Qwen-Image-Edit 2511 (8-bit, 16 steps, guidance 4),
   with neutral talking from FLUX.1 Kontext; each set was chosen by the person from several takes. A "B" was edited
   from its own "A" where they had to match (happy, mischief). The prompts asked for natural, even skin and gentle
   expressions, and for her head to stay where it is.
3. `app/tools/make_pandora_pngtuber.cjs` builds the three files. Each picture is first lined up with her face, then
   only her eyes and brows, her mouth (from below the nostrils), or for a blink only her eyelids, are taken from it.
   Her nose and cheeks always stay her own (shy keeps the whole face, for its blush), and so does her broad light and
   colour, so nothing a model added to the light or skin comes through. The in-between frames mix A and B.

```
node app/tools/make_pandora_pngtuber.cjs <portrait> <faces-dir> [out-dir] [look-dir]
```
