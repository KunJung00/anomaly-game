# People sculptor

Builds the detailed people: the seven playable characters, the six MAP_001 NPCs and the motionless platform figure (AN021). Everything is code; there
are no source models.

```
cd tools/characters/sculpt
npm install
node build.js            # all fourteen, about a minute each on 8 threads
node build.js N03        # one person (01 to 07, N01 to N06, FIG)
node build.js N03 --draft  # coarse and small, for trying things out; never ship a draft
```

It writes the players to `assets/characters/0*.glb` with an identical copy in `public/characters/`, the NPCs to
`assets/characters/npc_*.glb` with a copy in `public/characters/ambient/`, and the figure to
`public/assets/models/station/human_figure.glb`.

| File | What it does |
|---|---|
| `players.js` | The playable characters. **Start here to change how a player looks.** The camera is behind them, so check the back first |
| `people.js` | The NPCs and the platform figure |
| `body.js` | Head, eyes, hands, hair, and how strongly each point follows each bone |
| `clothes.js` | Jackets, trousers, shoes, collars, pockets, buttons |
| `sdf.js` | Distance shapes and noise |
| `mesher.js`, `atlas.js`, `glb.js` | Shape to mesh, UVs and baked textures, file writer |
| `build.js` | Puts it together (threads) |

Rules to keep:

- The skeleton (22 bones) and the clips come from `../generator.js`, so the game code needs no changes. A change to a
  clip there also needs the low-poly characters that use it to be exported again.
- The newspaper and the phone are a morph target on the `Prop` mesh: 0 = folded or tucked away, 1 = in use. The value is
  a track in every clip.
- `tests/unit/characters.test.ts` (players; also fails on a draft) and `tests/unit/ambientCharacters.test.ts` (NPCs) check size, triangle count, clips and height.
