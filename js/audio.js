/*
 * audio.js — ALL sound is synthesised with the Web Audio API.
 * No audio files. Browser autoplay rules: the context is created/
 * resumed from the "Begin the night" click (ui.js -> MSAudio.ensure()).
 *
 * Layers:
 *   wind      looped noise -> bandpass, slow LFO (drafty cemetery)
 *   crickets  tiny high chirps, irregular bursts
 *   heartbeat two low thumps; rate + volume follow MS.fear (update())
 *   growl     very low saw swell that rises as the demon closes in
 *   drumHit   membrane drum: pitch-dropping sine + noise skin slap
 *   altarChime invented soft bell notes (NOT a real chant/mantra)
 *   dawnAmbience gentle high chirps after the win
 *
 * SWAP POINT: to use real recordings later, replace the synth methods
 * below with HTMLAudioElement/buffer playback — callers (drum.js,
 * altar.js, fear-effects.js) only use the MSAudio.* interface.
 */
(function () {
  'use strict';

  var A = {
    ctx: null, master: null, started: false,
    heartTimer: 0, cricketTimer: 0, birdTimer: 0,
    dawnMode: false
  };

  function noiseBuffer(ctx) {
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  A.ensure = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ctx = A.ctx = new AC();
    A.master = ctx.createGain(); A.master.gain.value = 0.85;
    A.master.connect(ctx.destination);
    A.noise = noiseBuffer(ctx);

    // --- wind ---
    var windSrc = ctx.createBufferSource();
    windSrc.buffer = A.noise; windSrc.loop = true;
    var windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 380; windFilter.Q.value = 0.6;
    var windGain = ctx.createGain(); windGain.gain.value = 0.045;
    var lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    var lfoGain = ctx.createGain(); lfoGain.gain.value = 140;
    lfo.connect(lfoGain); lfoGain.connect(windFilter.frequency);
    var lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
    var lfo2Gain = ctx.createGain(); lfo2Gain.gain.value = 0.018;
    lfo2.connect(lfo2Gain); lfo2Gain.connect(windGain.gain);
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(A.master);
    windSrc.start(); lfo.start(); lfo2.start();
    A.windGain = windGain;

    // --- demon growl (gain driven by fear in update()) ---
    var gOsc = ctx.createOscillator(); gOsc.type = 'sawtooth'; gOsc.frequency.value = 52;
    var g2 = ctx.createOscillator(); g2.type = 'sawtooth'; g2.frequency.value = 55.7;
    var gFilter = ctx.createBiquadFilter(); gFilter.type = 'lowpass'; gFilter.frequency.value = 160;
    var gGain = ctx.createGain(); gGain.gain.value = 0;
    gOsc.connect(gFilter); g2.connect(gFilter);
    gFilter.connect(gGain); gGain.connect(A.master);
    gOsc.start(); g2.start();
    A.growlGain = gGain;

    A.started = true;
  };

  function thump(at, vol) {
    var ctx = A.ctx, t = ctx.currentTime + at;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(58, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + 0.2);
  }

  function chirp(freq, dur, vol, when) {
    var ctx = A.ctx, t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.linearRampToValueAtTime(freq * (0.85 + Math.random() * 0.3), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  A.drumHit = function () {
    if (!A.started) return;
    var ctx = A.ctx, t = ctx.currentTime;
    // membrane
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.32);
    g.gain.setValueAtTime(0.95, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(A.master); o.start(t); o.stop(t + 0.55);
    // skin slap
    var n = ctx.createBufferSource(); n.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    var ng = ctx.createGain();
    ng.gain.setValueAtTime(0.35, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    n.connect(f); f.connect(ng); ng.connect(A.master);
    n.start(t); n.stop(t + 0.12);
  };

  A.altarChime = function () {
    if (!A.started) return;
    var notes = [659.25, 987.77]; // invented soft bells (E5, B5)
    for (var i = 0; i < notes.length; i++) {
      (function (freq, delay) {
        var ctx = A.ctx, t = ctx.currentTime + delay;
        [1, 2.76].forEach(function (partial) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = freq * partial;
          g.gain.setValueAtTime(0.16 / partial, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
          o.connect(g); g.connect(A.master); o.start(t); o.stop(t + 2);
        });
      })(notes[i], i * 0.22);
    }
  };

  A.dawnAmbience = function () { A.dawnMode = true; };

  /* Called every frame by ui.js. dt in seconds. */
  A.update = function (dt) {
    if (!A.started) return;
    var MS = window.MS;
    var fear = MS ? (MS.fear || 0) : 0;
    var playing = MS && MS.playing;

    // heartbeat: ~55 bpm calm -> ~150 bpm terrified
    A.heartTimer -= dt;
    if (playing && fear > 0.04 && A.heartTimer <= 0) {
      var interval = 1.1 - fear * 0.7;
      var vol = 0.25 + fear * 0.75;
      thump(0, vol); thump(0.16, vol * 0.65);
      A.heartTimer = interval;
    }

    // demon growl swells only when he is close AND you cannot see him well
    if (A.growlGain) {
      var target = playing ? Math.max(0, fear - 0.45) * 0.22 : 0;
      A.growlGain.gain.setTargetAtTime(target, A.ctx.currentTime, 0.4);
    }

    // crickets: quiet irregular chirps (quieter when terrified / at dawn)
    A.cricketTimer -= dt;
    if (A.cricketTimer <= 0) {
      A.cricketTimer = 0.4 + Math.random() * 2.2;
      if (playing && !A.dawnMode && fear < 0.7) {
        var base = 4000 + Math.random() * 900;
        var n = 2 + Math.floor(Math.random() * 3);
        for (var i = 0; i < n; i++) chirp(base, 0.05, 0.028, i * 0.09);
      }
    }

    // dawn birds after the win
    if (A.dawnMode) {
      A.birdTimer -= dt;
      if (A.birdTimer <= 0) {
        A.birdTimer = 0.3 + Math.random() * 1.4;
        var f = 2200 + Math.random() * 1600;
        chirp(f, 0.09, 0.035, 0); chirp(f * 1.18, 0.07, 0.025, 0.11);
      }
    }

    // wind dies down at dawn
    if (A.windGain) {
      A.windGain.gain.setTargetAtTime(A.dawnMode ? 0.015 : 0.045, A.ctx.currentTime, 1.5);
    }
  };

  window.MSAudio = A;
})();
