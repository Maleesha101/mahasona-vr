# Horror sound system

The game includes 17 audible, original PCM WAV assets in `assets/audio/`.
They were rendered locally from seeded oscillators, noise, filters, envelopes
and original music compositions. No external recordings, dialogue, Sinhala
voices, spoken words or chants are used. The generated WAVs are dedicated under
CC0; provenance and scope are recorded in `assets/audio/LICENSE.txt` and the
manifest. The runtime plays these files through Web Audio.

## Sounds and gameplay connections

| Files | Use |
| --- | --- |
| `monster_growl.wav`, `monster_breath.wav` | Continuous creature layers at Mahasona's position; effort increases during pursuit |
| `monster_roar.wav` | Triggered by his roar warning and visible jaw/body animation |
| `monster_step_1.wav` … `monster_step_3.wav` | Heavy earth/gravel footfalls at the character's feet, varied at gait contacts |
| `cemetery_ambience.wav` | Stereo cemetery bed with insects, low air and distant creaking |
| `wind_trees.wav` | Gusts, foliage rustling and a positional tree layer |
| `wolf_howl.wav`, `dog_howl.wav` | Intermittent distant calls from outside the cemetery |
| `horror_music.wav` | Original slow dissonant drone, low pulses and bowed/glassy textures |
| `chase_music.wav` | Original 120 BPM percussion, bass and urgent string-like ostinato; crossfades during chases |
| `heartbeat.wav` | Double heartbeat whose rate increases with proximity |
| `jumpscare.wav` | Restrained impact/stinger for a close unseen encounter or catch, with cooldown |
| `drum.wav`, `altar_chime.wav` | Existing F-key drum and altar-lighting actions |
| `dawn_birds.wav` | Dawn soundscape after all altars are lit |

The procedural character emits `ms-demon-step` at half-cycle foot contacts.
The optional GLB adapter emits contacts from the active walk/run clip instead;
the hidden fallback emits none. Stops, lurks, stun and gaze-pinned creeping do
not produce walking footfalls. `ms-demon-roar`, game-over, win and restart retain
their existing game events. Music follows the encounter phase, including a
chase slowed by the player's gaze.

## Spatial mix and controls

Mono creature and footstep sources use separate HRTF panners with distance
attenuation. The voice follows the head/chest and footsteps follow the feet.
Howls and tree rustle have environmental positions. The listener follows the
actual render camera, including tracked XR position and orientation. Listener
and moving source poses update at 30 Hz; gain ramps run on the audio thread.

Stereo ambience and music provide a surrounding bed. Music fades between
exploration and pursuit, while insects/environment layers retreat near the
creature. Gain ramps, master headroom, a compressor and bounded one-shot voices
control overlapping peaks. These effects never move the player camera.

Open **Sound** in the lower-left corner to adjust Overall, Music, Environment,
Creatures & effects, or Mute. Preferences persist locally. Browser audio is
unlocked by **Begin the night**; the title is silent. A loading status and retry
control handle asset failures. Restart reuses decoded buffers, clears old
one-shots and restores the night mix. Dawn fades the threat and brings in birds.
Hidden tabs suspend audio rather than accumulating queued sounds.

## Assets and performance

The WAV download total is approximately **9.01 MB**. Files use 16-bit PCM at
24 kHz; spatial effects are mono and the environmental/music beds are stereo.
Source-rate Float32 decoded audio occupies approximately **18.02 MB**. Browsers
may resample buffers to their AudioContext rate, for example approximately
36.05 MB at 48 kHz. The runtime reports actual decoded memory in
`MSAudio.debug.decodedBytes`. Assets are fetched/decoded once, not every frame
or every encounter. The generated library works without third-party hosting.

Loop seams use wrap crossfades and endpoint correction; transient endpoints
have short fades. Every asset has measured peak/RMS values and a SHA-256 hash
in `manifest.json`. Generated peaks stay below 0.82 full scale. Runtime bus
gains and compression provide further headroom; actual perceived headset
loudness depends on device volume.

## Reproduction and validation

The files are already generated and integrated. To reproduce them:

```sh
python scripts/generate-audio.py
```

To check the existing files without rewriting them:

```sh
python scripts/generate-audio.py --check
```

With the static server running, use:

```sh
npm --prefix scripts ci
npm --prefix scripts test
npm --prefix scripts run test:audio
```

The audio suite decodes the actual WAVs, checks waveform energy, renders spatial
direction/distance tests, measures the live mixed audio, and exercises event
connections, chase transitions, voice limits, dawn/reset, mute and controls.
Its report is saved under `scripts/shots/`. Headless checks cannot establish
subjective sound quality or headset localization/comfort; listen in the target
headset as part of release testing.

Validated with **26/26 audio checks** and **23/23 gameplay checks** passing.
All 17 WAVs decode to non-silent PCM; normal playback has no browser, script or
asset errors. The intentional failed-load test verifies visible error recovery.
Rendered output verifies directional timing, distance attenuation, mute silence
and mix peaks below clipping. Gesture resume and actual browser-tab suspension
are covered, with no duplicate loops or decoded buffers after restart.
