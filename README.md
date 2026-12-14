# MAHA SOHONA

A short first-person horror-survival game in a Sinhala village cemetery.
You are an apprentice ritual healer. Before dawn you must light **three
ritual altars** — while **Maha Sohona**, the great cemetery demon
(*Maha Sohon Yaka*), stalks the gravestones.

> He is fastest when you are **not** looking at him. Stare to pin him —
> but you can't light an altar and watch him at the same time.

Built with [A-Frame](https://aframe.io) 1.7.0. No build step or downloaded
character media: scenery, character meshes and textures are original procedural
assets. The audio system uses the sound assets from `assets/sounds/` alongside
Web Audio effects for the demon, drum, altar and dawn. No dialogue or human
voices.

Mahasona follows the supplied red horned reference: an approximately 2.5 m
muscular body, curled horns, swept black hair, a wide grin, green eyes and a
short black waist wrap. He breathes,
stalks, holds still and roars before short running chases. See
[character details and production GLB integration](docs/MAHASONA-ASSETS.md)
for the visual limitations, asset specifications and integration instructions.
The opening screen uses the supplied Sohona cover illustration and Sinhala
title. Start with the button or Enter; artwork and licensed fonts are local.

## How to run

Any static server works (A-Frame + ES scripts need http, not `file://`):

```bash
python -m http.server 8000 --bind 127.0.0.1
# then open http://localhost:8000
```

Choose **Easy**, **Medium** or **Hard** on the opening screen, then click
**Begin the night**. Click once more if the mouse doesn't look around
(pointer lock), and play with sound on.

Difficulty changes Mahasona's roaming, stalking and chasing speeds: Easy uses
75% of the standard pace, Medium uses 100% (the default), and Hard uses 135%.
Oil, altar, gaze and drum effects still apply. The choice stays fixed during a
night and is retained when restarting; reload to choose a different preset.

After lighting all three altars, let the sunrise finish and choose **Explore
the morning**. Walk and look around the cemetery with the same controls and
collision boundaries. Your completion time, oil and lit altars stay fixed,
Mahasona stays defeated, and the morning ambience continues. Press **R** or
release the mouse with **Esc** and click **New night** to restart.

The carried lantern, Ambalama bench lantern and three altar lanterns use an
original 3D design inspired by the supplied kumiko reference: hexagonal frames,
patterned amber panels, stepped bases, flared roofs and hanging rings. The
carried lantern dims with oil; altar panels illuminate only after lighting them.
A modeled right hand grips the carrying ring, with curled fingers, a thumb and
a short forearm with a sleeve cuff. Hand and lantern stay together when moving
and looking around. This is a camera-attached first-person model; tracked VR controller
hands remain part of the full VR controls work below.
During sunrise, green foliage appears on the cemetery trees and the banyan
canopy becomes greener. Morning exploration keeps those leaves; restarting
restores the dark banyan and leafless tree silhouettes.

Mahasona walks at 1.35 m/s while stalking and 0.93 m/s while roaming, a 1.5×
increase. His wrists turn and his fingers flex at rest and while walking;
he splays his hands during roars and reaches forward during chases. Hand motion
uses two skinned meshes, preserving the existing geometry and mesh count.

## Controls

On phones and tablets, use the left on-screen joystick to move, drag the
scene to look around, and tap **Light** or **Drum** for actions.

**Desktop**

| Key | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Look |
| `E` | Light altar (stand close, look at it) |
| `F` | Beat the drum — shoves the demon back + stuns him (6 s cooldown) |
| `R` | Restart the night (full reset) |

Use the on-screen **Enter VR** button to enter headset mode. A-Frame's default
**F** fullscreen shortcut is disabled so it cannot conflict with the drum.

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
  sounds/                main-branch music, ambience and sound effects
  cover/                 supplied opening artwork as self-contained SVG
  fonts/                 local cover fonts and their OFL license texts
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
  lantern-model.js shared original 3D lantern, patterned panels and oil/altar glow
  player-hand.js  first-person right hand and forearm gripping the lantern ring
  lamp-oil.js     carried lantern: oil drain/refill, glow; oil-pot pickup
  altar.js        look + E interaction, lantern/light, ms-altar-lit event
  character-geometry.js original implicit surfaces, smooth lofts and curved tubes
  mahasona-face.js horned face, modeled grin, eyes, hair and goatee
  mahasona-body.js red muscular body, grasping hands, legs and waist wrap
  mahasona-model.js articulated animation, PBR maps, gait contacts + roar
  mahasona-gltf.js  optional artist-authored GLB + animation clip adapter
  sohon-ai.js     lurk/stalk/roar/chase, look-based freeze, catch = game over
  drum.js         F key, cooldown, pushback+stun via sohon-ai.applyDrum()
  fear-effects.js gentle fog + steady desktop vignette; no camera movement
  audio.js        main-branch music, ambience and spatial sound effects
  daylight-foliage.js instanced tree crowns and banyan greenery during sunrise
  dawn.js         win transition: sky/fog/light/foliage lerp to sunrise (~9 s)
  ui.js           HUD bars/dots, screens, buttons, toasts, prompt, timer
scripts/
  test-game.mjs   Chrome/Edge smoke test (script/asset errors = fail)
  test-cover.mjs  desktop/mobile cover, local fonts and button/Enter start
  test-hand-motion.mjs walking speed, hand skinning, state poses and reset
  test-morning-difficulty.mjs difficulty speeds, dawn exploration and restart
  test-lantern-foliage.mjs lantern geometry/glow and morning greenery/reset
  test-player-hand.mjs first-person grip, visibility, movement and reset
  preview-character.mjs neutral studio turntable and cemetery previews
docs/
  MAHASONA-ASSETS.md character implementation, budgets, external asset guide
```

Milestones were built in order: M1 scene+movement → M2 lamp/oil →
M3 altars → M4 demon → M5 audio/fear → M6 drum/dawn/restart →
M7 polish (title screen, README, swap points).

## Testing

Keep the static server running in one terminal. In another terminal:

```bash
npm ci --prefix scripts                # pinned tooling; system Chrome/Edge
node scripts/test-game.mjs             # gameplay checks + screenshots
npm --prefix scripts run test:cover    # opening screen and real game start
npm --prefix scripts run test:hands    # actual movement and deformed hand vertices
npm --prefix scripts run test:morning  # difficulty, morning movement and restart
npm --prefix scripts run test:lanterns # lanterns, oil/altar glow and green dawn
npm --prefix scripts run test:player-hand # visible grip and hand/lantern alignment
npm --prefix scripts run preview:character # front/side/back/studio captures
```

The portable browser suite checks Begin, movement, oil, pickups, look+E altar
lighting, guide visibility, restart, catches and dawn. Character checks cover
height/geometry budgets, lurking/stalking/roar/chase, gaze protection, drum stun,
camera comfort and the optional GLB fallback. Set
`CHROME_PATH` or `GAME_URL` to override browser/server discovery. Screenshots
are written to `scripts/shots/`. Headless checks do not certify headset frame
rate, audio localization or comfort; test those on the target headset over HTTPS.

## Deploy (GitHub Pages / Netlify) — needed for HTTPS headset testing

VR requires a **secure context** (HTTPS), so `localhost` alone won't cut it
on a headset. The game is fully static — deploy as-is:

**GitHub Pages**
1. In the repository, open **Settings → Pages** and set the source to **GitHub Actions**.
2. Push to `maleesha-main-audio` or run **Deploy to GitHub Pages** from the Actions tab.
3. The workflow publishes the static site to `https://<user>.github.io/<repo>/`.

The site has no build step; GitHub Actions copies `index.html`, `assets/`, `css/`
and `js/` into a Pages artifact and deploys it.

**Docker**

Build and run the Nginx image locally:

```bash
docker build -t maha-sohona .
docker run --rm -p 8080:80 maha-sohona
# then open http://localhost:8080
```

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
- **No dialogue, human voices, real mantras or thovil chants.** Creature calls,
  environmental sounds, music and generic altar bells are nonverbal effects.
- Visual inspiration: the supplied red horned demon interpretation,
  wrapped black clothing, areca-leaf decorations at the ambalama,
  oil lamps, betel-leaf trays, banyan tree, stone paths and night fog.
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
- **The demon passes through gravestones** (he's a spirit) but is clamped
  to the cemetery; the player has simple circle colliders and a world
  radius clamp.
- **Restart is a true state reset** (positions, oil, altars, demon, sky,
  camera yaw/pitch) driven by the `ms-reset` event — no page reload.
- **Dawn takes ~9 seconds**: fog thins and warms, the sky turns amber,
  the moonlight becomes sunrise, he sinks away, birds start. Win screen
  appears at the end with an **Explore the morning** action. Exploration
  enables movement without restarting combat, oil drain or the run timer.
  `R` resets instantly from either the transition or morning exploration.
- **Seeded scenery RNG** so gravestone/path layout is identical every run
  (balance + easier model swapping later).
- Performance: primitives + one shadow-casting light (moon); the carried
  lamp and altar lights don't cast shadows; fog hides the boundary.
- **Graphics pass**: ACES tone mapping, hemisphere fill, canvas-painted
  albedo textures (no image files), star field + moon halo (fade at dawn),
  fireflies and slow ground-mist planes. Still 100% procedural.
- **Reference-based Mahasona**: a solid 3D red figure with curved horns, swept
  hair, expressive eyes, a wide modeled grin, muscular torso, grasping hands
  and a short black wrap. Smooth implicit surfaces and curved lofts replace
  continuous anatomy. Approximately 39.4k triangles, 29 meshes
  and four small shared textures; geometry is generated once at startup.
  Breathing, gait, roar, head attention and synchronized footfalls use the
  existing rig. The supplied cover is isolated from gameplay styles and assets.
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

1. **Production sculpt and models.** Follow [MAHASONA-ASSETS](docs/MAHASONA-ASSETS.md)
   for a licensed/original, textured and skinned GLB. The current procedural
   character is playable but is not a photorealistic sculpt. Other scenery
   swap points remain in `index.html`/`js/scenery.js`/`js/altar.js`. Keep entity
   IDs, gameplay components and the altar `.altar-lantern`/`.altar-light` hooks.
   The lantern's `glow` property must continue responding to altar state.
   Keep its `.flame` transform at the light source for spatial ignition audio.
2. **Optional recorded sound upgrade.** The current sound assets live in
   `assets/sounds/` and are played through `MSAudio`. Replace them only with
   properly licensed nonverbal recordings, retaining mono spatial voices,
   loop boundaries and event connections. Still avoid human dialogue and real
   mantras/chants.
3. **Thovil-inspired drum rhythm mini-game.** Upgrade `F` from a single
   beat to a short call-and-response rhythm (invented pattern): tap in
   time to push him further / stun longer. `drum.js` already owns the
   cooldown and pushback plumbing.
4. **Full VR controls:** thumbstick locomotion on `#playerRig`,
   controller ray for `E`/`F`, lamp attached to a controller instead of
   gaze, haptics pulse on drum beats and when he is close.
5. **Polish:** gravestone epitaph decals, fireflies, rain option,
   a second demon phase
   after the second altar, save-best-time in `localStorage`.
