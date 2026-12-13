# Mahasona character and production asset integration

The project uses **A-Frame 1.7.0**, with its bundled Three.js renderer, plain
JavaScript components and Web Audio. There is no build step. Gameplay and VR
head tracking remain on the existing player rig. The character's world position,
stare protection, drum interaction and catch radius remain owned by `sohon-ai`.

The current character follows the subsequently supplied red horned illustration:
red muscular skin, two curved red horns, swept black hair, large brows and ears,
a long nose, wide toothy grin, green irises, oversized grasping hands, bare feet
and a short black waist wrap. It is a reference-inspired fictional depiction,
not a claim of one definitive traditional form.

## What is implemented

- An original approximately **2.5 m** character with solid modeled facial
  features. `character-geometry.js` builds smooth implicit surfaces, lofts and
  curved tubes; `mahasona-face.js` and `mahasona-body.js` author the appearance.
  `mahasona-model.js` retains the animated rig and audio contact events.
  Skin pores, roughness, horn sheen, hair detail and cloth weave use four
  small original procedural textures. No flat image is used as the 3D model.
- Breathing, slow walking, fast running, head attention and a roaring pose.
  An encounter alternates stalking and motionless lurking. A 1.55-second roar
  warning precedes a four-second chase. Looking at him still slows him; the drum
  retains its knockback and 2.6-second stun. Low oil and lit altars still affect
  speed. Dawn and reset retain their original behavior.
- Walking defaults are **1.35 m/s stalking** and **0.93 m/s roaming**, 1.5 times
  their original speeds. Chase speed remains **3.55 m/s**. Oil, altar and gaze
  multipliers still apply; footstep cadence follows actual movement speed.
- Each hand uses a 12-bone skin on the existing forearm/palm/finger geometry.
  Wrists turn, fingers flex with slightly different phases, thumbs curl,
  roaring opens/splays the hands and chasing reaches forward. State changes
  blend smoothly; restarting restores the rest pose and existing skeletons.
  This adds no triangles or mesh draw calls. Skeleton resources are disposed
  when the character component is removed.
- Original generated WAV breathing, growling and roars through an HRTF
  panner. The listener follows the tracked render camera. Insects and wind
  gradually quiet as he approaches; a compressor softens overlapping peaks.
- Ivory eyes with green irises, black pupils, moonlit skin and ground shadows.
  No added flashing, camera shake or forced camera movement. Desktop shading is
  steady; the flat vignette is disabled in VR.

This is an original stylized procedural model. Facial features, horns, hair,
hands, teeth and clothing can be inspected from the side and rear in the studio
preview. Animation uses articulated parts. A production artist can replace it
with a sculpted, deformation-skinned GLB using the existing adapter below.
The original generated WAV sound library is complete; see [AUDIO.md](AUDIO.md).

The opening design preserves the user's supplied SVG composition and embedded
character illustration in `assets/cover/sohona-cover.svg`. Only that visual
content was imported. Its standalone demo script was not executed or installed.
The original game owns the Begin button, Enter shortcut, pointer lock and audio
unlock. Cover selectors and SVG IDs are isolated from the scene. The cover has
no external runtime requests: Cormorant Garamond and Noto Serif Sinhala subsets
are stored in `assets/fonts/` with their original OFL licenses. User-supplied
artwork is separate from the audio files' CC0 dedication.

Validated with 25 gameplay checks, 26 audio checks and 10 desktop/mobile cover
checks passing. The studio preview also reports finite normals, no clipped
implicit surfaces and the model's actual geometry counts.

## Production assets required

Commission or create an original rigged `mahasona.glb` with the same visual brief.
Alternatively, use assets with an explicit license allowing modification and
distribution inside a web/VR game. A downloaded preview, unattributed image or
marketplace purchase alone is not evidence of redistribution permission. Keep
the author, source, license text, purchase/permission evidence and attribution
requirements with every imported model, texture and recording. No external
character media has been downloaded for this implementation.

Suggested starting budgets, to be measured on the target headset:

| Asset | Delivery specification |
| --- | --- |
| Character | Approximately 2.5 m high, feet at Y=0, +Z forward, Y up |
| Geometry | 25–40k triangles nearby; a separate 8–12k distant variant if needed |
| Rig | At most about 65 bones; animate jaw, head, chest, hands and knees |
| Textures | One 2K body atlas and one 1K hair/cloth atlas; base color, tangent-space normal, occlusion/roughness/metalness |
| Hair | Baked geometry and textures; no shell fur or strand simulation |
| Eyes | Ivory whites, green irises and dark pupils; restrained constant emission |
| Motion | In-place clips named `Idle`, `Walk`, `Run`, `Roar`, `Stagger` |
| Voice | Licensed/original mono breath, growl and roar recordings with clean loop points |

Bake high-resolution sculpt details into normals and roughness. Keep skin
nonmetallic. Bake cloth and hair motion into the rig; do not add runtime cloth
physics. Bake out root translation and root rotation in every clip: the game AI
moves the entity. `Idle` should contain breathing and occasional head attention;
`Walk` should match about 0.9 m/s at its native clip rate; the adapter scales
playback to the current movement speed (1.5× at the default 1.35 m/s stalking
pace). `Run` should match about 3.55 m/s. `Roar` should fit its
1.55-second warning. Use an invented creature performance, without real ritual
chants or mantras. Skin and cloth maps should have no baked moonlight.

Export self-contained glTF 2.0 binary with embedded textures and clips. For the
first integration, use standard PNG/JPEG textures and uncompressed geometry;
Draco/Meshopt/KTX2 need separately configured decoders and are not part of the
current static runtime. Do not add a second Three.js or A-Frame copy.

## Integrating a GLB

1. Put the licensed/original file at `assets/models/mahasona.glb`, along with
   its license/provenance information.
2. Add the optional adapter to the existing entity in `index.html`:

   ```html
   <a-entity id="sohon" position="-10 0 -14"
     mahasona-model
     mahasona-gltf="src: assets/models/mahasona.glb; height: 2.5"
     sohon-ai></a-entity>
   ```

3. Keep `mahasona-model` as a fallback. `mahasona-gltf.js` hides it only after
   a usable model loads. The adapter scales and grounds the GLB, enables mesh
   shadows and crossfades the named clips using the same AI states. Missing
   state clips fall back to `Idle`. Retain all existing entity IDs and gameplay
   components. Do not add colliders to animated child meshes.
4. Verify the neutral export faces +Z. Correct orientation in the modeling
   application rather than rotating `#sohon`; the AI owns its rotation. Include
   head attention in clips; the generic GLB adapter does not assume bone names
   or retarget procedural head rotations to an unknown skeleton.
5. For recorded voices, replace individual generated files with licensed mono
   audio, update manifest metadata, and retain the `AudioBufferSourceNode`
   loops/one-shots feeding `MSAudio.demonBus`. Retain
   the shared panner, attenuation, lifecycle cleanup and public audio methods.

## Performance and validation

The procedural character currently has **39,364 triangles**, **29 mesh batches**
and **four shared textures** (two 512², two 256²). Fine hair-flow lines disappear beyond
16 m; facial features remain visible. Surfaces are merged by material within each moving
joint, and all implicit geometry is built once rather than during gameplay. There are no new particles or shadow-casting point lights. The existing
moon casts a single 1024² shadow map; the desktop render canvas is capped at
1920×1440. Audio source/listener pose updates are capped at 30 Hz while audio
gain interpolation runs on the audio thread.

Run a static server, then the browser test from the project root:

```sh
python -m http.server 8000 --bind 127.0.0.1
# In a second terminal:
npm --prefix scripts ci
node scripts/test-game.mjs
```

The test discovers system Chrome/Edge, or accepts `CHROME_PATH`; `GAME_URL`
sets a different server URL. Screenshots are written to `scripts/shots/`.
Use `npm --prefix scripts run test:cover` for desktop/mobile opening-screen
checks and `npm --prefix scripts run preview:character` for four studio views
and an in-game portrait.
Use `npm --prefix scripts run test:hands` to measure actual movement distances,
skin weights, hand vertex deformation, pose transitions and reset behavior.

The game suite exercises gameplay, character geometry/animation, AI phases, spatial audio,
comfort, dawn/reset and the optional adapter. Browser automation cannot verify
how frightening the experience feels, real headset frame rate, stereo shadows,
audio localization quality or comfort during an actual headset session.

Before release, test over HTTPS on the target headset at its selected refresh
rate, including a close roar, a chase, all three altars and dawn. Inspect GPU
frame time and memory there; a headless desktop smoke test is not a VR
performance certification. Head tracking and the Enter VR button are preserved.
The original game's E/F interaction and locomotion remain keyboard based;
controller support is a separate existing project limitation.
