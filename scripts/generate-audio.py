"""Generate the game's original, nonverbal horror sound library.

No network, samples, speech, packages or sound fonts are used. Every WAV is
rendered from seeded noise, oscillators, envelopes and filters with Python's
standard library. Run this script to regenerate, or --check to verify assets.
"""
from __future__ import annotations

import argparse
from array import array
import hashlib
import json
import math
from pathlib import Path
import random
import sys
import wave

RATE = 24000
TAU = math.tau
OUT = Path(__file__).resolve().parents[1] / "assets" / "audio"
SEED = 0x4D414841
FADE = 0.18


class Noise:
    """A small colored-noise bank; states never cross asset boundaries."""
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.low = self.mid = self.slow = 0.0

    def next(self):
        white = self.rng.uniform(-1, 1)
        self.low += 0.018 * (white - self.low)
        self.mid += 0.19 * (white - self.mid)
        self.slow += 0.003 * (white - self.slow)
        return white, self.low, self.mid, self.slow


def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def envelope(t, duration, attack=0.025, release=0.18):
    return smooth(t / attack) * smooth((duration - t) / release)


def growl(duration):
    noise = Noise(SEED + 1)
    result = [array("f")]
    phase = 0.0
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        frequency = 37 + 5 * math.sin(TAU * t / 6) + 3 * math.sin(TAU * t * 1.5)
        phase += TAU * frequency / RATE
        throat = (math.sin(phase + 1.7 * math.sin(phase * 0.5))
                  + 0.42 * math.sin(phase * 2) + 0.22 * math.sin(phase * 4.01))
        pulse = 0.65 + 0.35 * (0.5 + 0.5 * math.sin(TAU * 7 * t))
        effort = 0.58 + 0.22 * math.sin(TAU * t / 3) + 0.12 * math.sin(TAU * t / 2)
        rasp = (mid - low) * (0.5 + 0.5 * abs(math.sin(phase)))
        result[0].append(effort * (0.30 * throat * pulse + 1.05 * rasp + 0.8 * low))
    return result


def breathing(duration):
    noise = Noise(SEED + 2)
    result = [array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        cycle = (t % 2.4) / 2.4
        # Long coarse inhalation, brief pause, and lower rumbling exhalation.
        inhale = math.sin(math.pi * min(1, cycle / 0.42)) ** 2 if cycle < 0.42 else 0
        exhale = math.sin(math.pi * (cycle - 0.5) / 0.5) ** 2 if cycle >= 0.5 else 0
        grain = 0.72 + 0.28 * math.sin(TAU * 21 * t + math.sin(TAU * 0.4 * t))
        air = (mid - low) * 2.0 + low * 0.7 + (white - mid) * 0.07
        chest = math.sin(TAU * 39 * t + 0.8 * math.sin(TAU * 2.5 * t))
        result[0].append(air * grain * (0.08 + inhale * 0.85 + exhale * 0.55)
                         + exhale * chest * 0.055)
    return result


def roar(duration):
    noise = Noise(SEED + 3)
    result = [array("f")]
    phase = 0
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        pitch = 38 + 44 * math.exp(-((t - 0.30) / 0.35) ** 2) + 9 * math.sin(TAU * 3.8 * t)
        phase += TAU * pitch / RATE
        body = (math.sin(phase + 2.6 * math.sin(phase * 0.5))
                + 0.43 * math.sin(phase * 2.03) + 0.2 * math.sin(phase * 5.01))
        bark = 0.5 + 0.5 * abs(math.sin(TAU * 13 * t + math.sin(TAU * 1.8 * t)))
        attack = envelope(t, duration, 0.055, 0.6)
        decay = 0.88 * math.exp(-t * 0.55) + 0.12
        result[0].append(attack * decay * (body * 0.34 + (mid - low) * 1.8 * bark
                                         + low * 0.9 + (white - mid) * 0.035))
    return result


def footstep(duration, variant):
    noise = Noise(SEED + 10 + variant)
    result = [array("f")]
    phase = 0
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        phase += TAU * (35 + 45 * math.exp(-t * 25) + variant * 2) / RATE
        impact = math.sin(phase) * math.exp(-t * 12)
        gravel = (white - mid) * math.exp(-t * 16) * 0.36
        dirt = mid * math.exp(-t * 9) * 1.2
        # A loose-stone secondary contact gives each step a physical tail.
        heel = max(0, t - 0.073)
        scrape = (mid - low) * math.exp(-heel * 15) * smooth(heel / 0.012) * 0.55
        result[0].append(envelope(t, duration, 0.004, 0.10) * (impact * 0.72 + gravel + dirt + scrape))
    return result


def ambience(duration):
    noises = [Noise(SEED + 21), Noise(SEED + 22)]
    result = [array("f"), array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        for ch in range(2):
            white, low, mid, slow = noises[ch].next()
            base = low * 0.38 + slow * 1.1
            chirp = 0.0
            for k in range(3):
                start = ((t + ch * 0.73 + k * 1.69) % (3.6 + k * 0.8))
                if start < 0.32:
                    gated = max(0, math.sin(TAU * 24 * start)) ** 4
                    chirp += math.sin(TAU * (3210 + k * 470 + ch * 110) * t) * gated * 0.015
            creak_phase = (t + ch * 1.3) % 7.8
            creak = (math.sin(TAU * (143 + 8 * math.sin(TAU * 0.28 * t)) * t)
                     * math.exp(-((creak_phase - 3) / 0.55) ** 2) * 0.026)
            distant = math.sin(TAU * 31.125 * t) * 0.018 * (0.5 + 0.5 * math.sin(TAU * t / 16))
            result[ch].append(base + chirp + creak + distant)
    return result


def wind(duration):
    noises = [Noise(SEED + 31), Noise(SEED + 32)]
    result = [array("f"), array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        for ch in range(2):
            white, low, mid, slow = noises[ch].next()
            gust = (0.48 + 0.24 * math.sin(TAU * t / 6 + ch * 0.4)
                    + 0.18 * math.sin(TAU * t / 4 + ch))
            leaves = 0.4 + 0.6 * max(0, math.sin(TAU * 0.66 * t + ch))
            howl = math.sin(TAU * 221 * t + 3 * math.sin(TAU * t / 12)) * 0.018
            result[ch].append(gust * (low * 1.5 + slow * 1.2 + (mid - low) * 0.48
                                     + (white - mid) * leaves * 0.065) + howl)
    return result


def howl(duration, dog=False):
    noise = Noise(SEED + (42 if dog else 41))
    result = [array("f")]
    phase = 0
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        climb = smooth(t / (0.9 if dog else 1.3))
        fall = smooth((t - duration * 0.57) / (duration * 0.43))
        pitch = (225 if dog else 315) + (115 if dog else 170) * climb - (80 if dog else 140) * fall
        pitch *= 1 + 0.012 * math.sin(TAU * (5.7 if dog else 4.9) * t)
        phase += TAU * pitch / RATE
        tone = (math.sin(phase) + 0.32 * math.sin(phase * 2) + 0.19 * math.sin(phase * 3)
                + 0.045 * math.sin(phase * 5))
        shape = envelope(t, duration, 0.25 if dog else 0.48, 0.8)
        tremolo = 0.9 + 0.1 * math.sin(TAU * (8.2 if dog else 6.1) * t)
        rasp = (mid - low) * (0.06 if dog else 0.035)
        result[0].append(shape * (tone * 0.44 * tremolo + rasp))
    return result


def horror_music(duration):
    noises = [Noise(SEED + 51), Noise(SEED + 52)]
    result = [array("f"), array("f")]
    tones = [(27.5, 0.075), (55, 0.15), (58.2916667, 0.06), (82.4166667, 0.052), (164.833333, 0.028)]
    for i in range(round(duration * RATE)):
        t = i / RATE
        swell = 0.56 + 0.18 * math.sin(TAU * t / 12) + 0.12 * math.sin(TAU * t / 8)
        pulse_time = t % 2
        pulse = math.sin(TAU * 41.25 * t) * math.exp(-pulse_time * 5) * 0.11
        for ch in range(2):
            white, low, mid, slow = noises[ch].next()
            drone = 0
            for k, (frequency, volume) in enumerate(tones):
                motion = 0.10 * math.sin(TAU * t / (8 + k * 4) + ch * 0.8)
                drone += math.sin(TAU * frequency * t + motion + ch * k * 0.37) * volume
            bow = (mid - low) * (0.045 + 0.02 * math.sin(TAU * t / 6 + ch))
            # Intermittent glassy dissonance, slow attacks rather than melodies.
            glass_env = max(0, math.sin(TAU * t / 12 - 0.8 + ch * 0.3)) ** 4
            glass = (math.sin(TAU * 466.1666667 * t + ch * 0.7)
                     + math.sin(TAU * 473.25 * t)) * 0.022 * glass_env
            result[ch].append(drone * swell + pulse + bow + glass)
    return result


def chase_music(duration):
    noises = [Noise(SEED + 61), Noise(SEED + 62)]
    result = [array("f"), array("f")]
    bass_notes = [55, 55, 58.2705, 51.9131, 55, 55, 73.4162, 58.2705]
    ostinato = [220, 233.082, 220, 164.814, 220, 246.942, 233.082, 207.652]
    for i in range(round(duration * RATE)):
        t = i / RATE
        beat = int(t * 2)
        local = t % 0.5
        eighth = int(t * 4)
        note_time = t % 0.25
        kick = math.sin(TAU * (44 * local + 8 * (1 - math.exp(-local * 20)))) * math.exp(-local * 15)
        bass = (math.sin(TAU * bass_notes[beat % 8] * local) * math.exp(-local * 4.8)
                * smooth((0.5 - local) / 0.035) * 0.20)
        string_freq = ostinato[eighth % 8]
        staccato = envelope(note_time, 0.25, 0.012, 0.12) * math.exp(-note_time * 8)
        strings = (math.sin(TAU * string_freq * t) + 0.32 * math.sin(TAU * string_freq * 2 * t)) * staccato * 0.10
        for ch in range(2):
            white, low, mid, slow = noises[ch].next()
            snare = (mid - low) * math.exp(-local * 18) * (0.52 if beat % 2 else 0.12)
            tick = (white - mid) * math.exp(-note_time * 65) * 0.055
            tension = math.sin(TAU * (329.625 + ch * 0.375) * t + 0.4 * math.sin(TAU * t / 4)) * 0.035
            result[ch].append(kick * 0.27 + bass + strings + snare + tick + tension)
    return result


def heartbeat(duration):
    result = [array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        value = 0
        for start, weight, frequency in [(0.015, 1.0, 58), (0.19, 0.65, 47)]:
            d = t - start
            if d > 0:
                value += weight * math.sin(TAU * frequency * d) * math.exp(-d * 24) * smooth(d / 0.013)
        result[0].append(value)
    return result


def jumpscare(duration):
    noise = Noise(SEED + 71)
    result = [array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        hit = math.sin(TAU * (37 * t + 7 * (1 - math.exp(-t * 18)))) * math.exp(-t * 7) * 0.7
        brass = (math.sin(TAU * 113 * t + 2.7 * math.sin(TAU * 71 * t))
                 + 0.4 * math.sin(TAU * 237 * t)) * math.exp(-t * 4) * 0.20
        scrape = (white - low) * math.exp(-t * 5.5) * 0.17
        result[0].append(envelope(t, duration, 0.006, 0.25) * (hit + brass + scrape))
    return result


def drum(duration):
    noise = Noise(SEED + 81)
    result = [array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        white, low, mid, slow = noise.next()
        phase = TAU * (43 * t + 5 * (1 - math.exp(-t * 12)))
        skin = (math.sin(phase) + 0.20 * math.sin(phase * 1.62)) * math.exp(-t * 7)
        result[0].append(envelope(t, duration, 0.003, 0.12) * (skin * 0.75 + mid * math.exp(-t * 40) * 1.1))
    return result


def altar(duration):
    result = [array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        value = 0
        for start, frequency in [(0, 659.25), (0.22, 987.77)]:
            d = t - start
            if d >= 0:
                strike = smooth(d / 0.006)
                value += strike * (math.sin(TAU * frequency * d) * math.exp(-d * 2.5)
                                   + 0.23 * math.sin(TAU * frequency * 2.76 * d) * math.exp(-d * 5)) * 0.25
        result[0].append(value * envelope(t, duration, 0.003, 0.25))
    return result


def birds(duration):
    noises = [Noise(SEED + 91), Noise(SEED + 92)]
    result = [array("f"), array("f")]
    for i in range(round(duration * RATE)):
        t = i / RATE
        for ch in range(2):
            white, low, mid, slow = noises[ch].next()
            value = low * 0.09
            for k in range(3):
                d = (t + k * 0.83 + ch * 0.46) % (2.4 + k * 0.6)
                if d < 0.23:
                    pulse = math.sin(math.pi * d / 0.23) ** 2
                    phase = TAU * ((1800 + k * 350) * d + 240 * d * d)
                    value += math.sin(phase) * pulse * 0.08
            result[ch].append(value)
    return result


ASSETS = [
    ("monster_growl", 6.0, True, growl),
    ("monster_breath", 4.8, True, breathing),
    ("monster_roar", 2.2, False, roar),
    ("monster_step_1", 0.8, False, lambda d: footstep(d, 1)),
    ("monster_step_2", 0.8, False, lambda d: footstep(d, 2)),
    ("monster_step_3", 0.8, False, lambda d: footstep(d, 3)),
    ("cemetery_ambience", 16.0, True, ambience),
    ("wind_trees", 12.0, True, wind),
    ("wolf_howl", 4.0, False, howl),
    ("dog_howl", 3.2, False, lambda d: howl(d, True)),
    ("horror_music", 24.0, True, horror_music),
    ("chase_music", 16.0, True, chase_music),
    ("heartbeat", 0.65, False, heartbeat),
    ("jumpscare", 1.3, False, jumpscare),
    ("drum", 0.8, False, drum),
    ("altar_chime", 2.4, False, altar),
    ("dawn_birds", 12.0, True, birds),
]


def prepare(channels, duration, loop):
    length = round(duration * RATE)
    fade_length = round(FADE * RATE)
    for channel in channels:
        if loop:
            # Render extra material. Tail continues into the beginning before
            # smoothly handing back to the original head: no silent loop gap.
            for i in range(fade_length):
                weight = smooth(i / (fade_length - 1))
                channel[i] = channel[i] * weight + channel[length + i] * (1 - weight)
        del channel[length:]
    dc = [sum(c) / length for c in channels]
    drive = 1.35
    maximum = 0
    for n, channel in enumerate(channels):
        for i in range(length):
            value = math.tanh((channel[i] - dc[n]) * drive)
            if not math.isfinite(value):
                raise ValueError("Nonfinite generated sample")
            channel[i] = value
            maximum = max(maximum, abs(value))
    if maximum < 0.01:
        raise ValueError("Silent or insufficiently audible generated asset")
    factor = 0.78 / maximum
    for channel in channels:
        for i in range(length):
            channel[i] *= factor
            if not loop:
                channel[i] *= smooth(i / (RATE * 0.003)) * smooth((length - 1 - i) / (RATE * 0.015))
        if loop:
            # Tie the two exact endpoint samples to a common, nonzero value.
            # Spread only that tiny correction over 5 ms at each side, preserving
            # the natural noise bed rather than inserting a silent loop gap.
            common = (channel[0] + channel[-1]) * 0.5
            head_delta, tail_delta = common - channel[0], common - channel[-1]
            count = round(RATE * 0.005)
            for i in range(count):
                weight = 1 - smooth(i / (count - 1))
                channel[i] += head_delta * weight
                channel[-1 - i] += tail_delta * weight
    maximum = max(max(abs(v) for v in channel) for channel in channels)
    if maximum > 0.80:
        for channel in channels:
            for i in range(length):
                channel[i] *= 0.78 / maximum
    return channels


def write_wav(path, channels):
    pcm = array("h")
    for frame in zip(*channels):
        pcm.extend(round(max(-0.999, min(0.999, value)) * 32767) for value in frame)
    if sys.byteorder != "little":
        pcm.byteswap()
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(len(channels))
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm.tobytes())


def inspect(path, loop):
    with wave.open(str(path), "rb") as wav:
        frames, channels, rate, width = wav.getnframes(), wav.getnchannels(), wav.getframerate(), wav.getsampwidth()
        data = array("h", wav.readframes(frames))
    if sys.byteorder != "little":
        data.byteswap()
    peak = max(abs(v) for v in data) / 32768
    rms = math.sqrt(sum((v / 32768) ** 2 for v in data) / len(data))
    # A seam should be comparable with ordinary neighbouring samples. Also
    # enforce a conservative absolute jump bound for the loop boundary.
    seam = max(abs(data[c] - data[-channels + c]) / 32768 for c in range(channels))
    step_rms = math.sqrt(sum(((data[i] - data[i - channels]) / 32768) ** 2
                             for i in range(channels, len(data))) / (len(data) - channels))
    assert rate == RATE and width == 2 and channels in (1, 2), f"Invalid PCM: {path}"
    assert 0.015 < rms < 0.6 and 0.1 < peak <= 0.82, f"Unusable levels: {path}: {peak}, {rms}"
    if loop:
        assert seam < max(0.055, step_rms * 5), f"Discontinuous loop: {path}: {seam}"
    else:
        assert data[0] == 0 and data[-1] == 0, f"One-shot endpoints not faded: {path}"
    return {
        "file": path.name, "loop": loop, "duration": frames / rate,
        "channels": channels, "peak": round(peak, 6), "rms": round(rms, 6),
        "loopSeam": round(seam, 6), "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


LICENSE = """Original Mahasona VR procedural audio

All WAV files in this directory were created by scripts/generate-audio.py from
original oscillator, noise, filter, envelope and musical composition code.
No recordings, human voices, spoken words, chants, sample packs, third-party
compositions or external media were used.

The generated WAV audio is dedicated to the public domain under CC0 1.0
Universal: https://creativecommons.org/publicdomain/zero/1.0/
You may copy, modify and distribute these generated audio files, including
inside commercial games, without attribution or royalties.

This dedication covers the generated WAV audio, not the project's existing
code, bundled A-Frame, test dependencies, trademarks or third-party assets.
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify existing files without rewriting them")
    parser.add_argument("--only", choices=[a[0] for a in ASSETS], help="Regenerate just one asset and refresh the complete manifest")
    args = parser.parse_args()
    if not args.check:
        OUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "version": 1, "sampleRate": RATE, "format": "PCM WAV 16-bit",
        "license": "CC0-1.0", "licenseFile": "LICENSE.txt",
        "provenance": "Original seeded procedural DSP and original music; no external samples, speech or human voices.",
        "generator": "scripts/generate-audio.py", "seed": SEED, "files": {},
    }
    for name, duration, loop, synth in ASSETS:
        path = OUT / (name + ".wav")
        if not args.check and (not args.only or args.only == name):
            channels = synth(duration + (FADE if loop else 0))
            write_wav(path, prepare(channels, duration, loop))
        info = inspect(path, loop)
        manifest["files"][name] = info
        print(f"{name:22} {info['duration']:5.2f}s {info['channels']}ch peak={info['peak']:.3f} rms={info['rms']:.3f} seam={info['loopSeam']:.4f}")
    total = sum(f["bytes"] for f in manifest["files"].values())
    decoded = sum(f["duration"] * f["channels"] * RATE * 4 for f in manifest["files"].values())
    assert total < 15_000_000, "WAV download budget exceeded"
    assert decoded < 32_000_000, "Decoded memory budget exceeded"
    manifest["totalBytes"] = total
    manifest["decodedBytes"] = int(decoded)
    if not args.check:
        (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        (OUT / "LICENSE.txt").write_text(LICENSE, encoding="utf-8")
    else:
        existing = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
        assert existing == manifest, "Manifest does not match actual WAVs; regenerate assets"
    print(f"PASS {len(ASSETS)} original audio files; WAV {total / 1_000_000:.2f} MB; decoded {decoded / 1_000_000:.2f} MB")


if __name__ == "__main__":
    main()
