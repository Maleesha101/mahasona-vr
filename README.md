# MAHA SOHONA

A short first-person horror-survival game in a Sinhala village cemetery.
You are an apprentice ritual healer. Before dawn you must light **three
ritual altars** — while **Maha Sohona**, the great cemetery demon
(*Maha Sohon Yaka*), stalks the gravestones.

> He is fastest when you are **not** looking at him. Stare to pin him —
> but you can't light an altar and watch him at the same time.

Built with [A-Frame](https://aframe.io) 1.7.0. No build step, no downloaded
art or audio — every visual is a procedural primitive and every sound is
synthesised live with the Web Audio API.

## How to run

Any static server works (A-Frame + ES scripts need http, not `file://`):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Click **Begin the night**, click once more if the mouse doesn't look around
(pointer lock), and play with sound on.

## Controls (desktop)

| Key | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Look |
| `E` | Light altar (stand close, look at it) |
| `F` | Beat the drum — shoves the demon back + stuns him (6 s cooldown) |
| `R` | Restart the night (full reset) |

**Lamp oil** drains constantly. Refill by standing at the **ambalama**
(wayside hut you spawn beside) or by walking over **clay oil pots**.
Low oil doesn't kill you — but *he* gets bolder when your lamp gutters.

## Project structure

```
index.html            scene markup, HUD, screens, styles
assets/
  vendor/aframe.min.js   A-Frame 1.7.0, pinned exact version, vendored
                         locally so the game runs offline + on any host
  models/                ← drop future GLB models here (see NEXT STEPS)
js/
  game-state.js   shared MS state, HUD refs, win/lose/reset flow, R key
  player-move.js  WASD on the camera rig, circle colliders, world bounds
  scenery.js      organized cemetery: ledger-grave rows with kerbs +
                  varied headstones, iron fence, bare twisted trees,
                  paths, fireflies, drifting ground mist
  textures.js     canvas-painted textures (earth/stone/bark/thatch/leaf/
                  cloth) applied via .tex-* classes, moon glow, star field
  indicators.js   far-visible pulsing glow + guide beam over unlit altars
                  and a sparkle over oil pots (fog-exempt sprites)
  lamp-oil.js     carried lamp: oil drain/refill, flicker; oil-pot pickup
  altar.js        look + E interaction, flame/light, ms-altar-lit event
  sohon-ai.js     demon: roam/chase, look-based freeze, catch = game over
  drum.js         F key, cooldown, pushback+stun via sohon-ai.applyDrum()
  fear-effects.js proximity fear: fog density, vignette, camera shake
  audio.js        Web Audio synths: wind, crickets, heartbeat, growl,
                  drum hit, altar chime, dawn birds
  dawn.js         win transition: sky/fog/light lerp to sunrise (~9 s)
  ui.js           HUD bars/dots, screens, buttons, toasts, prompt, timer
scripts/
  test-game.mjs   headless-Chrome smoke test (console errors = fail)
```

Milestones were built in order: M1 scene+movement → M2 lamp/oil →
M3 altars → M4 demon → M5 audio/fear → M6 drum/dawn/restart →
M7 polish (title screen, README, swap points).

## Testing

```bash
npm i --prefix scripts puppeteer-core   # uses your system Chrome
python3 -m http.server 8000 &
node scripts/test-game.mjs             # loads page, fails on console errors,
                                       # screenshots title + gameplay
```

Last run (13 Dec 2026, headless Chrome/swiftshader): **12/12 checks pass,
zero console errors** — begin, WASD direction, oil drain outside the
ambalama refill zone, pot pickup, drum cooldown, look+E altar lighting
(dot ≈ 1.0), altar/pot glow indicators show+hide correctly, R full reset,
demon catch → game-over screen, 3 altars → win. Screenshots in
`scripts/shots/` (title, gameplay, lit altar, demon portrait).

## Deploy (GitHub Pages / Netlify) — needed for HTTPS headset testing

VR requires a **secure context** (HTTPS), so `localhost` alone won't cut it
on a headset. The game is fully static — deploy as-is:

**GitHub Pages**
1. Push this folder to a GitHub repo.
2. Repo → Settings → Pages → Source: *Deploy from a branch* → `main` / root.
3. Your game is live at `https://<user>.github.io/<repo>/`.

**Netlify**
1. Drag this folder onto <https://app.netlify.com/drop>, or connect the repo.
2. No build command, publish directory = project root.
3. Live at `https://<name>.netlify.app`.

Then open that HTTPS URL in the Quest browser (or `adb`/Meta Quest Link).

## Entering VR

The standard A-Frame **Enter VR** button (bottom-right of the viewport)
is enabled. The camera rig follows the usual VR-ready pattern —
movement on `#playerRig`, headset pose on `<a-camera>` — so desktop and
headset share one scene graph.

Current limits (v1): starting the game and the `E`/`F` interactions are
keyboard/mouse, and the carried lamp light follows your gaze. Thumbstick
locomotion, controller ray interaction and a hand-held lamp are listed
under NEXT STEPS. For now: start the run on desktop (or tap *Begin* in the
headset browser), then *Enter VR* to look around in-headset.

## Cultural guidelines (followed strictly)

- Respectful treatment of Sinhala folk belief and Sinhala Buddhism.
  **The Buddha is not depicted**; no rituals, practitioners or religion
  are mocked.
- **No real mantras or thovil chants** — all text and sound are short,
  invented placeholders (the altar chime is generic bell-like tones).
- Visual inspiration only: kolam-mask shapes (the demon's face plate),
  areca-leaf decorations at the ambalama, oil lamps, betel-leaf trays,
  banyan tree, stone paths, thick night fog.
- Sinhala is used sparingly and simply in the UI: මහා සෝහොන ("Maha Sohona")
  on the title screen and උදෑසන තෙක් ("until dawn") on the win screen.

## Decisions made

- **A-Frame pinned to exact 1.7.0 and vendored** into `assets/vendor/`
  (rather than CDN-only) so the game runs offline and deploys identically
  everywhere; swap the `<script src>` back to the CDN URL if you prefer.
- **No frameworks/build step**; plain `<script>` components, one concern
  each, sharing state through a tiny `window.MS` object + DOM CustomEvents
  (`ms-altar-lit`, `ms-win`, `ms-reset`, `ms-toast`, `ms-prompt`).
- **Oil at zero ≠ death.** The lamp gutters but the run continues; the
  demon speeds up as oil falls. Death is only by being caught. This keeps
  the pressure readable and the ambalama/pots meaningful.
- **Staring freezes him** (within ~28 m, roughly fog visibility) — the
  core tension: safety vs. progress.
- **The demon glides through gravestones** (he's a spirit) but is clamped
  to the cemetery; the player has simple circle colliders and a world
  radius clamp.
- **Restart is a true state reset** (positions, oil, altars, demon, sky,
  camera yaw/pitch) driven by the `ms-reset` event — no page reload.
- **Dawn takes ~9 seconds**: fog thins and warms, the sky turns amber,
  the moonlight becomes sunrise, he sinks away, birds start. Win screen
  appears at the end; `R` skips none of it but resets instantly.
- **Seeded scenery RNG** so gravestone/path layout is identical every run
  (balance + easier model swapping later).
- Performance: primitives + one shadow-casting light (moon); the carried
  lamp and altar lights don't cast shadows; fog hides the boundary.
- **Graphics pass**: ACES tone mapping, hemisphere fill, canvas-painted
  albedo textures (no image files), star field + moon halo (fade at dawn),
  fireflies and slow ground-mist planes. Still 100% procedural.
- **Demon detail pass**: hunched forward-lean pose; shoulder/elbow-pivoted
  arms that sway as he glides (sohon-ai), claw fingers, layered tattered
  shroud (dark overskirt + hanging cloth strips + frayed hem), rope belt
  with knot, bone necklace, burial veil, lank hair strands, and a kolam-
  inspired mask face (sunken sockets, angled brow, nose ridge, pointed
  ears, cheek swirls, jaw, full tooth row) over the pulsing glow eyes.
  A subtle emissive lift keeps the layers readable in shadow. The GLB
  swap point in index.html is unchanged — swap this whole primitive
  body for a modelled kolam demon whenever the model exists.
- **A-Frame 1.7 gotchas found by testing** (save yourself the debugging):
  `a-cone`'s `radius` attribute is ignored — use
  `geometry="primitive: cone; radiusBottom: …; radiusTop: …"` (same for
  tapered cylinders: `radiusTop/radiusBottom`, no `radius2`);
  `camera.object3D.getWorldDirection()` on an `a-camera` entity returned
  +Z, so forward vectors are derived from the world quaternion
  `(0,0,-1).applyQuaternion(q)`; look-controls 1.7 derives camera
  rotation each tick from `yawObject`/`pitchObject` (there is no
  `lc.yaw`/`lc.pitch` anymore).

## NEXT STEPS

1. **Replace primitives with real models.** Marked `SWAP POINT` comments
   in `index.html`/`js/scenery.js`/`js/altar.js`/`js/sohon-ai.js`:
   drop GLBs in `assets/models/` and swap the primitive children of
   `#sohon` (kolam-style mask demon), the altars, banyan and ambalama.
   Keep entity ids, the `altar`/`sohon-ai` components, and the
   `.flame`/`.altar-light`/`.demon-eye` hooks.
2. **Real recorded sound.** `js/audio.js` is behind a small `MSAudio`
   interface (`drumHit`, `altarChime`, `update`, …) — replace synth
   bodies with recorded buffers (real drum, night ambience, actor-made
   growl) without touching gameplay code. Still avoid real mantras/chants.
3. **Thovil-inspired drum rhythm mini-game.** Upgrade `F` from a single
   beat to a short call-and-response rhythm (invented pattern): tap in
   time to push him further / stun longer. `drum.js` already owns the
   cooldown and pushback plumbing.
4. **Full VR controls:** thumbstick locomotion on `#playerRig`,
   controller ray for `E`/`F`, lamp attached to a controller instead of
   gaze, haptics pulse on drum beats and when he is close.
5. **Polish:** gravestone epitaph decals, fireflies, rain option,
   difficulty select (oil drain / demon speed), a second demon phase
   after the second altar, save-best-time in `localStorage`.
