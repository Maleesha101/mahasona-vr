/* Original file-backed horror soundscape. Assets are decoded once and shared
 * by bounded voices. No speech, external samples or chants. Context creation
 * is gesture gated; loops remain silent on the title screen. */
(function () {
  'use strict';
  var ASSET_ROOT = new URL('assets/audio/', document.baseURI);
  var REQUIRED = ['monster_growl', 'monster_breath', 'monster_roar',
    'monster_step_1', 'monster_step_2', 'monster_step_3', 'cemetery_ambience',
    'wind_trees', 'wolf_howl', 'dog_howl', 'horror_music', 'chase_music',
    'heartbeat', 'jumpscare', 'drum', 'altar_chime', 'dawn_birds'];
  var STORAGE_KEY = 'mahasona.audio.v2';
  var DEFAULTS = { master: 0.78, music: 0.48, ambience: 0.65, effects: 0.85, muted: false };
  var MAX_TRANSIENTS = 24;
  var A = {
    ctx: null, master: null, started: false, loaded: false, loading: false,
    ready: null, loadError: null, buffers: {}, loops: {}, buses: {},
    transients: new Set(), settings: Object.assign({}, DEFAULTS),
    dawnMode: false, roarActive: false, lastRoar: -99, lastScare: -99,
    heartTimer: 0, howlTimer: 15, poseTimer: 0, elapsed: 0, chaseBlend: 0,
    surpriseArmed: false, lastStep: -99, stepVariant: 0,
    debug: { played: {}, droppedVoices: 0, activeVoices: 0, maxVoices: 32,
      loopVoices: 0, decodedBytes: 0, assetBytes: 0, decodedCount: 0,
      heartbeatInterval: 1.12, targets: {}, howlPosition: { x: 0, y: 0, z: 0 } }
  };

  function clamp(value) { return Math.max(0, Math.min(1, value)); }
  function emit(name, detail) { window.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); }
  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) {
      ['master', 'music', 'ambience', 'effects'].forEach(function (bus) {
        if (typeof saved[bus] === 'number' && Number.isFinite(saved[bus])) A.settings[bus] = clamp(saved[bus]);
      });
      A.settings.muted = saved.muted === true;
    }
  } catch (e) { /* Storage restrictions must not prevent play. */ }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(A.settings)); } catch (e) { /* optional */ }
    emit('ms-audio-settings', A.settings);
  }
  function smooth(param, value, seconds) { param.setTargetAtTime(value, A.ctx.currentTime, seconds || 0.08); }
  function gain(value, destination) {
    var node = A.ctx.createGain(); node.gain.value = value;
    if (destination) node.connect(destination);
    return node;
  }
  function applySettings() {
    if (!A.started) return;
    smooth(A.master.gain, A.settings.muted ? 0 : A.settings.master, 0.025);
    ['music', 'ambience', 'effects'].forEach(function (bus) { smooth(A.buses[bus].gain, A.settings[bus], 0.05); });
  }
  A.setVolume = function (bus, value) {
    value = Number(value);
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, bus) || bus === 'muted' || !Number.isFinite(value)) return;
    A.settings[bus] = clamp(value); applySettings(); saveSettings();
  };
  A.setMuted = function (muted) { A.settings.muted = !!muted; applySettings(); saveSettings(); };

  function panner(destination, referenceDistance, rolloff) {
    var node = A.ctx.createPanner();
    node.panningModel = 'HRTF'; node.distanceModel = 'inverse';
    node.refDistance = referenceDistance; node.rolloffFactor = rolloff;
    node.maxDistance = 100; node.coneInnerAngle = node.coneOuterAngle = 360;
    node.connect(destination); return node;
  }
  function setPosition(node, x, y, z, now) {
    if (node.positionX) {
      node.positionX.setTargetAtTime(x, now, 0.022);
      node.positionY.setTargetAtTime(y, now, 0.022);
      node.positionZ.setTargetAtTime(z, now, 0.022);
    } else if (node.setPosition) node.setPosition(x, y, z);
  }
  function createGraph() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio is unavailable in this browser.');
    try { A.ctx = new AC({ sampleRate: 24000, latencyHint: 'interactive' }); }
    catch (e) { A.ctx = new AC(); }
    A.master = gain(0);
    A.analyser = A.ctx.createAnalyser(); A.analyser.fftSize = 2048;
    A.master.connect(A.analyser); A.analyser.connect(A.ctx.destination);
    A.limiter = A.ctx.createDynamicsCompressor();
    A.limiter.threshold.value = -9; A.limiter.knee.value = 12;
    A.limiter.ratio.value = 10; A.limiter.attack.value = 0.004; A.limiter.release.value = 0.22;
    A.limiter.connect(A.master); A.mix = gain(0.55, A.limiter);
    ['music', 'ambience', 'effects'].forEach(function (bus) { A.buses[bus] = gain(A.settings[bus], A.mix); });
    A.effectsBus = A.buses.effects;
    A.demonPanner = panner(A.buses.effects, 2.4, 1.15);
    A.footstepPanner = panner(A.buses.effects, 1.8, 1.05);
    A.demonBus = gain(0, A.demonPanner); A.footstepBus = gain(0, A.footstepPanner);
    A.howlPanner = panner(A.buses.ambience, 10, 0.8);
    A.windPanners = [panner(A.buses.ambience, 14, 0.6), panner(A.buses.ambience, 14, 0.6)];
    setPosition(A.windPanners[0], -15, 4, 5, A.ctx.currentTime);
    setPosition(A.windPanners[1], 12, 5, -14, A.ctx.currentTime);
    var THREE = AFRAME.THREE;
    A.listenerPos = new THREE.Vector3(); A.sourcePos = new THREE.Vector3(); A.headPos = new THREE.Vector3();
    A.forward = new THREE.Vector3(); A.up = new THREE.Vector3(); A.listenerQuat = new THREE.Quaternion();
    A.started = true; applySettings(); updateSpatialPose();
  }

  async function loadAssets() {
    var response = await fetch(new URL('manifest.json', ASSET_ROOT));
    if (!response.ok) throw new Error('Audio manifest could not load (HTTP ' + response.status + ').');
    var manifest = await response.json();
    if (!manifest.files) throw new Error('Audio manifest has no files.');
    var decoded = {}, next = 0, bytes = 0;
    // Four concurrent fetch/decode jobs bound startup CPU and temporary memory.
    async function worker() {
      while (next < REQUIRED.length) {
        var id = REQUIRED[next++], info = manifest.files[id];
        if (!info || !info.file || !/^[a-z0-9_]+\.wav$/i.test(info.file)) throw new Error('Missing audio asset: ' + id);
        var result = await fetch(new URL(info.file, ASSET_ROOT));
        if (!result.ok) throw new Error('Audio asset ' + id + ' failed (HTTP ' + result.status + ').');
        var encoded = await result.arrayBuffer(); bytes += encoded.byteLength;
        var buffer = await A.ctx.decodeAudioData(encoded);
        if (!buffer.length || buffer.duration < 0.1) throw new Error('Audio asset is empty: ' + id);
        decoded[id] = buffer;
      }
    }
    // Let every in-flight job settle before a retry can begin; partial failures
    // never leave old decode jobs racing a second ensure() call.
    var outcomes = await Promise.allSettled([worker(), worker(), worker(), worker()]);
    var failed = outcomes.find(function (result) { return result.status === 'rejected'; });
    if (failed) throw failed.reason;
    A.manifest = manifest; A.buffers = decoded;
    A.debug.assetBytes = bytes; A.debug.decodedCount = REQUIRED.length;
    A.debug.decodedBytes = REQUIRED.reduce(function (sum, id) { return sum + decoded[id].length * decoded[id].numberOfChannels * 4; }, 0);
  }

  A.ensure = function () {
    try {
      if (!A.ctx) createGraph();
      // Resume stays synchronous with the gesture; decoding does not delay it.
      if (A.ctx.state !== 'running' && !document.hidden) A.ctx.resume().catch(function () {});
      if (A.loaded || A.loading) return A.ready || Promise.resolve(A);
      A.loading = true; A.loadError = null;
      A.ready = loadAssets().then(function () {
        A.loading = false; A.loaded = true; startLoops();
        A.update(0.05); emit('ms-audio-ready', { files: A.debug.decodedCount }); return A;
      }).catch(function (error) {
        A.loading = false; A.loadError = error.message;
        console.error('Horror audio could not load:', error.message);
        emit('ms-audio-error', { message: error.message });
        return A; // Visible error; the next explicit gesture can retry ensure().
      });
    } catch (error) {
      A.loadError = error.message; emit('ms-audio-error', { message: error.message }); A.ready = Promise.resolve(A);
    }
    return A.ready;
  };

  function recordPlay(id) { A.debug.played[id] = (A.debug.played[id] || 0) + 1; }
  function countVoices() { A.debug.activeVoices = A.debug.loopVoices + A.transients.size; }
  function loop(key, id, destination, offset) {
    var source = A.ctx.createBufferSource(); source.buffer = A.buffers[id]; source.loop = true;
    var envelope = gain(0, destination); source.connect(envelope); source.start(A.ctx.currentTime, offset || 0);
    A.loops[key] = { source: source, gain: envelope, id: id }; A.debug.loopVoices++; recordPlay(id); countVoices();
  }
  function startLoops() {
    if (A.debug.loopVoices) return;
    loop('cemetery_ambience', 'cemetery_ambience', A.buses.ambience);
    loop('wind_left', 'wind_trees', A.windPanners[0]);
    loop('wind_right', 'wind_trees', A.windPanners[1], A.buffers.wind_trees.duration * 0.43);
    loop('horror_music', 'horror_music', A.buses.music); loop('chase_music', 'chase_music', A.buses.music);
    loop('monster_growl', 'monster_growl', A.demonBus); loop('monster_breath', 'monster_breath', A.demonBus);
    loop('dawn_birds', 'dawn_birds', A.buses.ambience);
    A.growlGain = A.loops.monster_growl.gain; A.breathGain = A.loops.monster_breath.gain;
    A.windGain = A.loops.wind_left.gain; A.musicGain = A.loops.horror_music.gain; A.chaseGain = A.loops.chase_music.gain;
  }

  function oneShot(id, options) {
    if (!A.loaded || document.hidden || A.ctx.state !== 'running') return null;
    if (A.transients.size >= MAX_TRANSIENTS) { A.debug.droppedVoices++; return null; }
    options = options || {};
    var source = A.ctx.createBufferSource(); source.buffer = A.buffers[id];
    if (!source.buffer) return null;
    var now = A.ctx.currentTime, volume = options.volume === undefined ? 0.5 : Math.max(0, Math.min(1.2, options.volume));
    source.playbackRate.value = options.rate || 1;
    var duration = source.buffer.duration / source.playbackRate.value;
    var envelope = gain(0, options.destination || A.buses.effects); source.connect(envelope);
    envelope.gain.setValueAtTime(0, now); envelope.gain.linearRampToValueAtTime(volume, now + 0.009);
    envelope.gain.setValueAtTime(volume, now + Math.max(0.01, duration - 0.055)); envelope.gain.linearRampToValueAtTime(0, now + duration);
    var entry = { id: id, source: source, gain: envelope, kind: options.kind || id, stopping: false };
    entry.dispose = function () {
      if (!A.transients.has(entry)) return;
      A.transients.delete(entry); source.onended = null; source.disconnect(); envelope.disconnect();
      if (A.roarEntry === entry) { A.roarEntry = null; A.roarActive = false; }
      countVoices();
    };
    entry.stop = function (seconds) {
      if (entry.stopping) return;
      entry.stopping = true;
      var t = A.ctx.currentTime;
      if (envelope.gain.cancelAndHoldAtTime) envelope.gain.cancelAndHoldAtTime(t);
      else { envelope.gain.cancelScheduledValues(t); envelope.gain.setValueAtTime(envelope.gain.value, t); }
      envelope.gain.linearRampToValueAtTime(0, t + (seconds || 0.04));
      try { source.stop(t + (seconds || 0.04) + 0.005); } catch (e) { /* already ended */ }
    };
    source.onended = entry.dispose; A.transients.add(entry); countVoices(); recordPlay(id);
    source.start(now); source.stop(now + duration + 0.01); return entry;
  }
  function cancel(kind) { A.transients.forEach(function (entry) { if (!kind || entry.kind === kind) entry.stop(0.045); }); }

  function updateSpatialPose() {
    var scene = A.scene || (A.scene = document.querySelector('a-scene'));
    var demon = A.demon || (A.demon = document.getElementById('sohon'));
    if (!scene || !scene.camera || !demon) return;
    var camera = scene.camera;
    if (scene.renderer && scene.renderer.xr && scene.renderer.xr.isPresenting) camera = scene.renderer.xr.getCamera(camera);
    camera.getWorldPosition(A.listenerPos); camera.getWorldQuaternion(A.listenerQuat);
    A.forward.set(0, 0, -1).applyQuaternion(A.listenerQuat); A.up.set(0, 1, 0).applyQuaternion(A.listenerQuat);
    demon.object3D.getWorldPosition(A.sourcePos);
    var visual = demon.components['mahasona-model'];
    if (visual && visual.model.visible && visual.rig && visual.rig.head) visual.rig.head.getWorldPosition(A.headPos);
    else { A.headPos.copy(A.sourcePos); A.headPos.y += 1.95; }
    var listener = A.ctx.listener, now = A.ctx.currentTime;
    setPosition(listener, A.listenerPos.x, A.listenerPos.y, A.listenerPos.z, now);
    setPosition(A.demonPanner, A.headPos.x, A.headPos.y, A.headPos.z, now);
    setPosition(A.footstepPanner, A.sourcePos.x, A.sourcePos.y + 0.1, A.sourcePos.z, now);
    if (listener.forwardX) {
      listener.forwardX.setTargetAtTime(A.forward.x, now, 0.022); listener.forwardY.setTargetAtTime(A.forward.y, now, 0.022);
      listener.forwardZ.setTargetAtTime(A.forward.z, now, 0.022); listener.upX.setTargetAtTime(A.up.x, now, 0.022);
      listener.upY.setTargetAtTime(A.up.y, now, 0.022); listener.upZ.setTargetAtTime(A.up.z, now, 0.022);
    } else if (listener.setOrientation) listener.setOrientation(A.forward.x, A.forward.y, A.forward.z, A.up.x, A.up.y, A.up.z);
  }

  A.roar = function () {
    if (!A.loaded || !window.MS || !MS.playing || A.roarActive || A.ctx.currentTime - A.lastRoar < 5) return;
    updateSpatialPose();
    var entry = oneShot('monster_roar', { volume: 0.80, destination: A.demonBus, kind: 'creature' });
    if (entry) { A.roarActive = true; A.roarEntry = entry; A.lastRoar = A.ctx.currentTime; }
  };
  A.drumHit = function () { oneShot('drum', { volume: 0.66, kind: 'ritual' }); };
  A.altarChime = function () { oneShot('altar_chime', { volume: 0.48, kind: 'ritual' }); };
  A.playHowl = function (kind, position) {
    if (!A.loaded || !window.MS || !MS.playing || A.dawnMode) return null;
    var busy = false;
    A.transients.forEach(function (entry) { if (entry.kind === 'howl' && !entry.stopping) busy = true; });
    if (busy) return null;
    position = position || { x: -23, y: 1.5, z: -18 };
    setPosition(A.howlPanner, position.x, position.y, position.z, A.ctx.currentTime);
    A.debug.howlPosition.x = position.x; A.debug.howlPosition.y = position.y; A.debug.howlPosition.z = position.z;
    return oneShot(kind === 'dog' ? 'dog_howl' : 'wolf_howl', { volume: 0.72, destination: A.howlPanner, kind: 'howl' });
  };
  A.jumpScare = function (caught) {
    if (!A.loaded || A.ctx.currentTime - A.lastScare < (caught ? 1.5 : 14)) return;
    var entry = oneShot('jumpscare', { volume: caught ? 0.64 : 0.43, kind: 'scare' });
    if (entry) { A.lastScare = A.ctx.currentTime; A.surpriseArmed = false; }
  };
  A.dawnAmbience = function () { A.dawnMode = true; cancel('creature'); cancel('heartbeat'); cancel('step'); cancel('howl'); };
  function footstep(event) {
    if (!A.loaded || !window.MS || !MS.playing) return;
    var detail = event.detail || {};
    if (!(detail.speed > 0.15) || detail.state === 'stunned' || detail.state === 'lurk') return;
    if (A.ctx.currentTime - A.lastStep < 0.13) return;
    updateSpatialPose();
    var id = 'monster_step_' + (1 + A.stepVariant++ % 3);
    if (oneShot(id, { volume: detail.state === 'chase' ? 0.70 : 0.52, rate: 0.94 + (A.stepVariant % 3) * 0.045,
      destination: A.footstepBus, kind: 'step' })) A.lastStep = A.ctx.currentTime;
  }
  function setLoop(key, value, seconds) {
    var item = A.loops[key]; if (item) smooth(item.gain.gain, value, seconds || 0.35);
  }

  A.update = function (dt) {
    if (!A.started || !A.loaded || document.hidden || A.ctx.state !== 'running') return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    var MS = window.MS, playing = !!(MS && MS.playing);
    var fear = MS ? clamp(MS.fear || 0) : 0;
    var distance = MS && Number.isFinite(MS.demonDistance) ? MS.demonDistance : 999;
    var proximity = playing ? clamp(1 - (distance - 2) / 26) : 0;
    var demon = A.demon || (A.demon = document.getElementById('sohon'));
    var ai = demon && demon.components['sohon-ai'];
    var chase = playing && ai && ai.phase === 'chase' && ai.state !== 'stunned';
    if (playing) A.elapsed += dt;
    A.poseTimer -= dt;
    if (A.poseTimer <= 0) { A.poseTimer = 1 / 30; updateSpatialPose(); }
    A.chaseBlend += ((chase ? 1 : 0) - A.chaseBlend) * (1 - Math.exp(-dt / 0.65));
    var scareDuck = A.ctx.currentTime - A.lastScare < 1.4 ? 0.46 : 1;
    var music = playing ? 0.40 * Math.sqrt(1 - A.chaseBlend) * scareDuck : 0;
    var chaseMusic = playing ? 0.48 * Math.sqrt(A.chaseBlend) * scareDuck : 0;
    var ambience = playing ? 0.24 * (1 - proximity * 0.70) : A.dawnMode ? 0.045 : 0;
    var wind = playing ? 0.23 * (1 - proximity * 0.30) : A.dawnMode ? 0.045 : 0;
    var breath = playing ? (chase ? 0.56 : 0.39) : 0;
    var growl = playing ? (0.21 + proximity * 0.10 + (chase ? 0.07 : 0)) * (A.roarActive ? 0.35 : 1) : 0;
    A.debug.targets.music = music; A.debug.targets.chase = chaseMusic;
    A.debug.targets.ambience = ambience; A.debug.targets.wind = wind;
    A.debug.targets.breath = breath; A.debug.targets.growl = growl;
    setLoop('horror_music', music, 0.24); setLoop('chase_music', chaseMusic, 0.24);
    setLoop('cemetery_ambience', ambience, 0.9); setLoop('wind_left', wind, 1.1); setLoop('wind_right', wind * 0.65, 1.1);
    setLoop('monster_breath', breath, 0.25); setLoop('monster_growl', growl, 0.35);
    setLoop('dawn_birds', A.dawnMode ? 0.30 : 0, 1.0);
    smooth(A.demonBus.gain, playing ? 1 : 0, 0.12); smooth(A.footstepBus.gain, playing ? 1 : 0, 0.12);
    smooth(A.loops.monster_breath.source.playbackRate, chase ? 1.35 : 1, 0.45);
    A.debug.heartbeatInterval = 1.12 - Math.max(fear, proximity) * 0.69;
    A.heartTimer -= dt;
    if (playing && proximity > 0.08 && A.heartTimer <= 0) {
      oneShot('heartbeat', { volume: 0.12 + proximity * 0.31, rate: 1 + proximity * 0.08, kind: 'heartbeat' });
      A.heartTimer = A.debug.heartbeatInterval;
    }
    if (playing && distance > 8 && A.elapsed > 4) A.surpriseArmed = true;
    if (playing && A.surpriseArmed && distance < 5.5 && MS.demonStare < 0.45) A.jumpScare(false);
    A.howlTimer -= dt;
    if (playing && !A.dawnMode && A.howlTimer <= 0) {
      A.howlTimer = 14 + Math.random() * 14;
      var angle = Math.random() * Math.PI * 2;
      A.playHowl(Math.random() < 0.5 ? 'wolf' : 'dog', { x: Math.cos(angle) * 29, y: 1.5, z: Math.sin(angle) * 29 });
    }
  };

  window.addEventListener('ms-demon-roar', A.roar);
  window.addEventListener('ms-demon-step', footstep);
  window.addEventListener('ms-game-over', function () { cancel('creature'); cancel('heartbeat'); cancel('step'); cancel('howl'); A.jumpScare(true); });
  window.addEventListener('ms-win', A.dawnAmbience);
  window.addEventListener('ms-reset', function () {
    cancel(); A.dawnMode = false; A.roarActive = false; A.roarEntry = null;
    A.lastRoar = A.lastStep = A.lastScare = -99; A.heartTimer = A.poseTimer = A.elapsed = 0;
    A.howlTimer = 12 + Math.random() * 8; A.surpriseArmed = false; A.chaseBlend = 0;
  });
  document.addEventListener('visibilitychange', function () {
    if (!A.ctx) return;
    if (document.hidden) {
      A.resumeOnVisible = A.ctx.state === 'running';
      A.transients.forEach(function (entry) { try { entry.source.stop(); } catch (e) { /* already ended */ } entry.dispose(); });
      A.ctx.suspend().catch(function () {});
    } else if (A.resumeOnVisible) {
      A.poseTimer = 0; A.heartTimer = 0.3; A.ctx.resume().catch(function () { /* A gesture retries. */ });
    }
  });
  // Some headset browsers require a fresh gesture after an audio interruption.
  // Reuse the unlocked graph only; this cannot create a context or reload WAVs.
  function resumeExisting() {
    if (!A.started || !A.loaded || document.hidden || A.resumeAttempt ||
        A.ctx.state === 'running' || A.ctx.state === 'closed') return;
    A.resumeAttempt = A.ctx.resume().catch(function () {
      // A later trusted gesture may succeed after an OS/browser interruption.
    }).finally(function () { A.resumeAttempt = null; });
  }
  window.addEventListener('pointerdown', resumeExisting, true);
  window.addEventListener('keydown', resumeExisting, true);
  window.MSAudio = A;
})();
