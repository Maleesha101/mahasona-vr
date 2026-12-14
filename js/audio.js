/*
 * audio.js — background music and synthesised effects share a Web Audio context.
 * Browser autoplay rules: the context is created/
 * resumed from the "Begin the night" click (ui.js -> MSAudio.ensure()).
 *
 * Layers:
 *   music     gameplay loop crossfades into morning ambience at sunrise
 *   ritual    distant Yak Bera drumming underneath the gameplay music
 *   approach  head-relative 3D ghost loop, louder at close range
 *   footsteps ground-level 3D loop, cadence follows measured movement
 *   crickets  tiny high chirps, irregular bursts
 *   heartbeat two low thumps; rate + volume follow MS.fear (update())
 *   growl     very low saw swell that rises as the demon closes in
 *   drumHit   membrane drum: pitch-dropping sine + noise skin slap
 *   altarChime invented soft bell notes (NOT a real chant/mantra)
 *   dawnAmbience gentle high chirps after the win
 */
(function () {
  'use strict';

  var A = {
    ctx: null, master: null, started: false,
    heartTimer: 0, cricketTimer: 0, birdTimer: 0,
    dawnMode: false,
    morningAmbience: { volume: 0.50 },
    banishmentMantra: { volume: 1.0, gainBoost: 1.5 },
    ritualDrums: { volume: 0.25 },
    gameOverScream: { volume: 0.70 },
    lampIgnite: { volume: 0.70 },
    ghostApproach: { rangeMeters: 18, minVolume: 0.04, maxVolume: 0.65 },
    ghostFootsteps: {
      rangeMeters: 22, minVolume: 0.03, maxVolume: 0.70,
      minPlaybackRate: 0.75, maxPlaybackRate: 1.50
    }
  };

  function noiseBuffer(ctx) {
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function loadBuffer(ctx, path) {
    return fetch(path).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.arrayBuffer();
    }).then(function (data) { return ctx.decodeAudioData(data); });
  }

  function setupGameOverScream(ctx) {
    var buffer, source;
    var caught = false;
    var gain = ctx.createGain();
    gain.connect(A.master);

    function playIfReady() {
      if (!buffer || !caught) return;
      var voice = ctx.createBufferSource();
      voice.buffer = buffer;
      gain.gain.value = A.gameOverScream.volume;
      voice.connect(gain);
      voice.onended = function () {
        voice.disconnect();
        if (source === voice) source = null;
      };
      source = voice;
      voice.start();
    }

    window.addEventListener('ms-game-over', function () {
      if (caught) return;
      caught = true;
      playIfReady();
    });
    window.addEventListener('ms-reset', function () {
      caught = false;
      if (source) source.stop();
      source = null;
    });
    loadBuffer(ctx, 'assets/sounds/game-over-scream.mp3').then(function (decoded) {
      buffer = decoded;
      playIfReady();
    }).catch(function (error) { console.warn('Game-over scream unavailable:', error); });
  }

  // Update active one-shots in the same camera-relative space as the ghost layers.
  var ignitionVoices = new Set();

  function setupLampIgnition(ctx) {
    var offset = new AFRAME.THREE.Vector3();
    var run = 0;
    var recording = loadBuffer(ctx, 'assets/sounds/lamp-ignite.mp3')
      .catch(function (error) { console.warn('Lamp ignition sound unavailable:', error); });

    window.addEventListener('ms-reset', function () {
      run++;
      ignitionVoices.forEach(function (voice) { voice.source.stop(); });
    });

    window.addEventListener('ms-altar-lit', function (event) {
      var altar = document.getElementById('altar-' + event.detail.index);
      var flame = altar && altar.querySelector('.flame');
      var activationRun = run;
      recording.then(function (buffer) {
        if (!buffer || !flame || activationRun !== run) return;
        var source = ctx.createBufferSource();
        var panner = ctx.createPanner();
        var gain = ctx.createGain();
        source.buffer = buffer;
        panner.panningModel = 'HRTF';
        gain.gain.value = A.lampIgnite.volume;
        source.connect(panner);
        panner.connect(gain);
        gain.connect(A.master);

        var voice = { source: source, update: function () {
          flame.object3D.getWorldPosition(offset);
          altar.sceneEl.camera.worldToLocal(offset);
          panner.positionX.value = offset.x;
          panner.positionY.value = offset.y;
          panner.positionZ.value = offset.z;
        } };
        voice.update();
        ignitionVoices.add(voice);
        source.onended = function () {
          ignitionVoices.delete(voice);
          source.disconnect();
          panner.disconnect();
          gain.disconnect();
        };
        source.start();
      });
    });
  }

  function createGhostLoop(ctx, buffer, emitter, settingsKey, getPlaybackRate) {
    var offset = new AFRAME.THREE.Vector3();
    var panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.rolloffFactor = 0; // The proximity gain handles distance attenuation.
    var gain = ctx.createGain();
    gain.gain.value = 0;
    panner.connect(gain);
    gain.connect(A.master);
    var source = null;
    var stopping = false;

    function fadeOut() {
      if (!source || stopping) return;
      stopping = true;
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      source.stop(ctx.currentTime + 0.12);
    }

    ['ms-reset', 'ms-game-over', 'ms-win', 'ms-ritual-ready'].forEach(function (event) {
      window.addEventListener(event, fadeOut);
    });
    window.addEventListener('ms-banish', function () {
      if (source) {
        stopping = true;
        source.stop(); // Also end a release still in progress after the third lamp.
      }
    });

    return function (playing) {
      var camera = emitter && emitter.sceneEl.camera;
      if (!playing || !camera) { fadeOut(); return; }
      // Express the emitter in the active camera's frame (including headset pose).
      emitter.object3D.getWorldPosition(offset);
      camera.worldToLocal(offset);
      var distance = offset.length();
      var settings = A[settingsKey];
      if (distance >= settings.rangeMeters) { fadeOut(); return; }
      var rate = getPlaybackRate ? getPlaybackRate(emitter, settings) : 1;
      if (rate <= 0) { fadeOut(); return; }
      if (stopping) return; // Finish the release before starting a fresh loop.

      panner.positionX.value = offset.x;
      panner.positionY.value = offset.y;
      panner.positionZ.value = offset.z;
      if (!source) {
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.playbackRate.value = rate;
        source.connect(panner);
        gain.gain.setValueAtTime(0, ctx.currentTime);
        source.onended = function () {
          source.disconnect();
          source = null;
          stopping = false;
        };
        source.start();
      }
      if (getPlaybackRate) source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.12);
      var proximity = 1 - distance / settings.rangeMeters;
      var volume = settings.minVolume + proximity * (settings.maxVolume - settings.minVolume);
      gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.08);
    };
  }

  function footstepRate(ghost, settings) {
    var ai = ghost.components['sohon-ai'];
    if (!ai || !ai.groundSpeed) return 0;
    var fraction = Math.min(1, ai.groundSpeed / Math.max(0.01, ai.data.chaseSpeed));
    return settings.minPlaybackRate + fraction * (settings.maxPlaybackRate - settings.minPlaybackRate);
  }

  function setupMusic(ctx) {
    var crossfadeSeconds = 3;
    var night = { source: null };
    var morning = { source: null };
    var distantDrums = ctx.createBiquadFilter();
    distantDrums.type = 'lowpass';
    distantDrums.frequency.value = 1400;
    distantDrums.Q.value = 0.7;
    distantDrums.connect(A.master);
    var ritual = { source: null, output: distantDrums };

    function start(track, volume, fadeSeconds) {
      if (!track.buffer || track.source) return;
      var source = ctx.createBufferSource();
      var gain = ctx.createGain();
      var now = ctx.currentTime;
      gain.gain.value = fadeSeconds ? 0 : volume;
      if (fadeSeconds) {
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + fadeSeconds);
      }
      source.buffer = track.buffer;
      source.loop = true;
      source.connect(gain);
      gain.connect(track.output || A.master);
      track.source = source;
      track.gain = gain;
      source.onended = function () {
        source.disconnect();
        gain.disconnect();
        if (track.source === source) track.source = null;
      };
      source.start(now);
    }

    function stop(track) {
      if (track.source) track.source.stop();
      track.source = null;
    }

    function sync() {
      var MS = window.MS;
      if (MS.playing) {
        start(night, 0.3, 0);
        start(ritual, A.ritualDrums.volume, 1);
      } else if (!MS.won && !MS.ritual) {
        stop(night);
        stop(ritual);
      }
      if (A.dawnMode && MS.won && MS.altarsLit === MS.altarsTotal) {
        start(morning, A.morningAmbience.volume, crossfadeSeconds);
      }
    }

    function preload(track, path) {
      loadBuffer(ctx, path).then(function (buffer) {
        track.buffer = buffer;
        sync(); // A decode can finish after victory, loss, or a restart.
      }).catch(function (error) { console.warn('Audio unavailable:', path, error); });
    }

    function fadeNight(fraction, seconds) {
      var now = ctx.currentTime;
      [night, ritual].forEach(function (track) {
        if (!track.source) return;
        var gain = track.gain.gain;
        var level = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(level, now);
        gain.linearRampToValueAtTime(level * fraction, now + seconds);
        if (fraction === 0) track.source.stop(now + seconds);
      });
    }
    window.addEventListener('ms-ritual-ready', function () { fadeNight(0.25, 1); });
    window.addEventListener('ms-banish', function () {
      stop(night);
      stop(ritual);
    });
    A.startSunriseMusic = function () {
      fadeNight(0, crossfadeSeconds);
      sync();
    };

    function stopMusic() {
      stop(night);
      stop(ritual);
      stop(morning);
    }
    window.addEventListener('ms-game-over', stopMusic);
    window.addEventListener('ms-reset', stopMusic);
    A.updateMusic = sync;
    preload(night, 'assets/sounds/background-music.mp3');
    preload(ritual, 'assets/sounds/ritual-drums.mp3');
    preload(morning, 'assets/sounds/morning-ambience.mp3');
  }

  function setupMantra(ctx) {
    var peak = 0;
    var recording = loadBuffer(ctx, 'assets/sounds/banishment-mantra.mp3')
      .then(function (buffer) {
        for (var channel = 0; channel < buffer.numberOfChannels; channel++) {
          var samples = buffer.getChannelData(channel);
          for (var i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
        }
        return buffer;
      })
      .catch(function (error) { console.warn('Banishment mantra unavailable:', error); });
    var run = 0, source;
    window.addEventListener('ms-reset', function () {
      run++;
      if (source) source.stop();
      source = null;
    });
    A.playMantra = async function (complete) {
      var activation = run;
      var voice, gain;
      function finish() {
        if (voice) voice.disconnect();
        if (gain) gain.disconnect();
        if (activation !== run) return;
        source = null;
        complete();
      }
      try {
        if (ctx.state !== 'running') await ctx.resume();
        var buffer = await recording;
        if (activation !== run) return;
        if (!buffer || ctx.state !== 'running') { finish(); return; }
        voice = source = ctx.createBufferSource();
        gain = ctx.createGain();
        // Linear gain preserves the chant's dynamics. Leave 1 dB of peak
        // headroom before the master even if a louder recording is supplied.
        var settings = A.banishmentMantra;
        var requestedGain = Math.max(0, settings.volume * settings.gainBoost);
        gain.gain.value = peak ? Math.min(requestedGain, Math.pow(10, -1 / 20) / peak) : 0;
        voice.buffer = buffer;
        voice.connect(gain);
        gain.connect(A.master);
        voice.onended = finish;
        voice.start();
      } catch (error) {
        console.warn('Banishment playback unavailable:', error);
        finish();
      }
    };
  }

  A.ensure = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ctx = A.ctx = new AC();
    A.master = ctx.createGain(); A.master.gain.value = 0.85;
    A.master.connect(ctx.destination);
    A.noise = noiseBuffer(ctx);
    setupLampIgnition(ctx);

    setupMusic(ctx);
    setupMantra(ctx);
    setupGameOverScream(ctx);

    loadBuffer(ctx, 'assets/sounds/ghost-approach.mp3')
      .then(function (buffer) {
        var mouth = document.querySelector('#sohon .demon-mouth');
        A.updateGhostApproach = createGhostLoop(ctx, buffer, mouth, 'ghostApproach');
      })
      .catch(function (error) { console.warn('Ghost approach sound unavailable:', error); });

    loadBuffer(ctx, 'assets/sounds/ghost-footsteps.mp3')
      .then(function (buffer) {
        var ghost = document.getElementById('sohon');
        A.updateGhostFootsteps = createGhostLoop(ctx, buffer, ghost, 'ghostFootsteps', footstepRate);
      })
      .catch(function (error) { console.warn('Ghost footsteps unavailable:', error); });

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

  A.dawnAmbience = function () {
    if (A.dawnMode) return;
    A.dawnMode = true;
    if (A.startSunriseMusic) A.startSunriseMusic();
  };

  /* Called every frame by ui.js. dt in seconds. */
  A.update = function (dt) {
    if (!A.started) return;
    var MS = window.MS;
    var fear = MS ? (MS.fear || 0) : 0;
    var playing = MS && MS.playing;
    A.updateMusic();
    ignitionVoices.forEach(function (voice) { voice.update(); });
    if (A.updateGhostApproach) A.updateGhostApproach(playing);
    if (A.updateGhostFootsteps) A.updateGhostFootsteps(playing);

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

  };

  window.MSAudio = A;
})();
