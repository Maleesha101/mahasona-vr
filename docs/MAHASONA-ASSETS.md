# Mahasona character and production asset integration

The project uses **A-Frame 1.7.0**, with its bundled Three.js renderer, plain
JavaScript components and Web Audio. There is no build step. Gameplay and VR
head tracking remain on the existing player rig. The character's world position,
stare protection, drum interaction and catch radius remain owned by `sohon-ai`.

No reference image was available in the implementation session. The new design
follows the supplied bear-headed Sri Lankan Mahasona description: muscular
humanoid proportions, black head/neck/back fur, red eyes, fangs, oversized clawed
hands, dark scarred skin, torn black wrapped clothing and a red waist sash.
It is a fictional interpretation, not a claim of one definitive traditional form.

## What is implemented

- An original approximately **2.5 m** character in `js/mahasona-model.js`.
  Smooth curved surfaces, textured skin with pores/scars and bump relief,
  physically based roughness, cutout fur and an articulated jaw/limb hierarchy
  replace the old hovering mask and grey robe. Feet now move in a weighted gait.
- Breathing, slow walking, fast running, head attention and a roaring pose.
  An encounter alternates stalking and motionless lurking. A 1.55-second roar
  warning precedes a four-second chase. Looking at him still slows him; the drum
  retains its knockback and 2.6-second stun. Low oil and lit altars still affect
  speed. Dawn and reset retain their original behavior.
- Original generated WAV breathing, growling and roars through an HRTF
  panner. The listener follows the tracked render camera. Insects and wind
  gradually quiet as he approaches; a compressor softens overlapping peaks.
- Fixed red emissive eyes visible through fog, moonlit skin and ground shadows.
  No added flashing, camera shake or forced camera movement. Desktop shading is
  steady; the flat vignette is disabled in VR.

This is a playable procedural improvement, **not a production photorealistic
sculpt**. The body is assembled from smooth authored surfaces, fur uses cutout
cards, motion uses joint transforms, and voices are synthesized. Anatomical
sculpting, deformation skinning, hand-painted PBR details, natural fur grooming
and recorded creature performances require the external assets below.
The game already includes a complete generated WAV sound library; see
[the implemented sound system](AUDIO.md). Recordings are an optional upgrade.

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
| Textures | One 2K body atlas and one 1K fur/cloth atlas; base color, tangent-space normal, occlusion/roughness/metalness |
| Fur | Alpha-tested cards, limited overlapping layers; no shell fur or strand simulation |
| Eyes | Separate small red emissive material, restrained constant intensity |
| Motion | In-place clips named `Idle`, `Walk`, `Run`, `Roar`, `Stagger` |
| Voice | Licensed/original mono breath, growl and roar recordings with clean loop points |

Bake high-resolution sculpt details into normals and roughness. Keep skin
nonmetallic. Bake cloth and fur motion into the rig; do not add runtime cloth
physics. Bake out root translation and root rotation in every clip: the game AI
moves the entity. `Idle` should contain breathing and occasional head attention;
`Walk` should match about 0.9 m/s and `Run` about 3.55 m/s. `Roar` should fit its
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

The procedural character currently has **24,448 triangles**, **22 mesh batches**
and **four shared textures** (two 512², two 256²). Fur batches disappear beyond
16 m; eyes remain visible. Surfaces are merged by material within each moving
joint. There are no new particles or shadow-casting point lights. The existing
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
It exercises gameplay, character geometry/animation, AI phases, spatial audio,
comfort, dawn/reset and the optional adapter. Browser automation cannot verify
how frightening the experience feels, real headset frame rate, stereo shadows,
audio localization quality or comfort during an actual headset session.

Before release, test over HTTPS on the target headset at its selected refresh
rate, including a close roar, a chase, all three altars and dawn. Inspect GPU
frame time and memory there; a headless desktop smoke test is not a VR
performance certification. Head tracking and the Enter VR button are preserved.
The original game's E/F interaction and locomotion remain keyboard based;
controller support is a separate existing project limitation.
