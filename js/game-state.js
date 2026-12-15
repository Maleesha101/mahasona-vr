/*
 * game-state.js — single shared state object + reset/win/lose flow.
 *
 * Everything reads/writes window.MS. Components emit/listen for these
 * window CustomEvents:
 *   ms-altar-lit   {index}          an altar was lit
 *   ms-game-over                    demon caught the player
 *   ms-defeat                       defeat screen is ready
 *   ms-win                          all altars lit -> dawn
 *   ms-reset                        full state reset (restart)
 *   ms-explore                      continue walking after dawn
 */
(function () {
  'use strict';

  window.MS = {
    playing: false,          // true only during an active run
    over: false,             // win or lose, run finished
    won: false,
    catching: false,
    deathReason: '',
    ritual: null,           // 'ready' at the third altar, 'chanting' until playback ends
    dawnComplete: false,    // sunrise transition has reached full daylight
    exploring: false,       // safe morning movement after the victory panel
    difficulty: 'medium',
    difficultyMultiplier: 1,
    oil: 100,                // 0..100 player lamp oil
    altarsLit: 0,
    altarsTotal: 3,
    demonDistance: 999,      // metres, updated by sohon-ai every tick
    demonStare: 0,           // 0..1 how directly the player is looking at the demon
    fear: 0,                 // 0..1 derived fear level (fear-effects)
    drumReadyAt: 0,          // timestamp (ms) when drum cooldown ends
    time: 0                  // elapsed run seconds
  };

  var MS = window.MS;
  var DIFFICULTIES = Object.freeze({ easy: 0.75, medium: 1, hard: 1.35 });
  var defeatRun = 0;

  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
  }
  MS.emit = emit;

  // --- HUD refs (filled by ui.js) ---
  MS.ui = {};

  // NOTE: screens are display:flex and #hud is display:none in CSS,
  // so we must set explicit values — '' would fall back to CSS and hide them.
  function show(el, on) { if (el) el.style.display = on ? 'flex' : 'none'; }

  function setPlaying(on) {
    MS.playing = on;
    if (on) { MS.over = false; MS.won = false; MS.catching = false; MS.deathReason = ''; MS.dawnComplete = false; MS.exploring = false; defeatRun++; }
  }

  function setDifficulty(value) {
    if (MS.started || MS.playing || MS.exploring || typeof value !== 'string' ||
        !Object.prototype.hasOwnProperty.call(DIFFICULTIES, value)) return false;
    MS.difficulty = value;
    MS.difficultyMultiplier = DIFFICULTIES[value];
    emit('ms-difficulty-change', { difficulty: value });
    return true;
  }

  function beginExploration() {
    if (!MS.won || !MS.over || !MS.dawnComplete) return false;
    MS.exploring = true;
    if (MS.ui.winScreen) show(MS.ui.winScreen, false);
    emit('ms-explore');
    return true;
  }

  function gameOver(playCatch, reason) {
    if (!MS.playing || MS.over || MS.ritual) return false;
    var run = ++defeatRun;
    var completed = false;
    MS.over = true; MS.playing = false; MS.exploring = false;
    MS.catching = typeof playCatch === 'function';
    MS.deathReason = reason === 'oil-empty' ? 'oil-empty' : 'caught';
    emit('ms-game-over', { reason: MS.deathReason });
    if (document.pointerLockElement) document.exitPointerLock();
    if (MS.ui.hud) MS.ui.hud.style.display = 'none';

    function showDefeat() {
      if (completed || run !== defeatRun || !MS.over || MS.won) return;
      completed = true;
      MS.catching = false;
      show(MS.ui.loseScreen, true);
      emit('ms-defeat');
    }
    if (MS.catching) playCatch(showDefeat);
    else showDefeat();
    return true;
  }

  function catchPlayer(reason) {
    var demon = document.getElementById('sohon');
    var animation = demon && demon.components['mahasona-catch'];
    return gameOver(animation && animation.start.bind(animation), reason);
  }

  function win() {
    if (MS.over || MS.ritual) return;
    MS.over = true; MS.won = true; MS.playing = false;
    MS.exploring = false; MS.dawnComplete = false;
    emit('ms-win'); // dawn.js animates the sky, then shows the win screen
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function reset() {
    defeatRun++;
    MS.ritual = null;
    MS.catching = false;
    MS.deathReason = '';
    MS.oil = 100;
    MS.altarsLit = 0;
    MS.demonDistance = 999;
    MS.demonStare = 0;
    MS.fear = 0;
    MS.drumReadyAt = 0;
    MS.time = 0;
    MS.over = false; MS.won = false;
    MS.exploring = false; MS.dawnComplete = false;
    emit('ms-reset');
    if (MS.ui.loseScreen) show(MS.ui.loseScreen, false);
    if (MS.ui.winScreen) show(MS.ui.winScreen, false);
    if (MS.ui.hud) MS.ui.hud.style.display = 'block'; // HUD is block, screens are flex
    MS.playing = true;
    // Re-lock pointer so the player lands back in the run immediately.
    var canvas = document.querySelector('canvas');
    if (canvas && canvas.requestPointerLock) {
      try {
        var lock = canvas.requestPointerLock();
        if (lock && lock.catch) lock.catch(function () { /* Click canvas to retry. */ });
      } catch (e) { /* Drag look remains available without pointer lock. */ }
    }
  }

  MS.setPlaying = setPlaying;
  MS.gameOver = gameOver;
  MS.catchPlayer = catchPlayer;
  MS.win = win;
  MS.reset = reset;
  MS.setDifficulty = setDifficulty;
  MS.beginExploration = beginExploration;

  MS.banish = function () {
    if (MS.ritual !== 'ready') return;
    MS.ritual = 'chanting';
    emit('ms-banish');
    function complete() {
      if (MS.ritual !== 'chanting') return;
      MS.ritual = null;
      win();
    }
    if (window.MSAudio && window.MSAudio.playMantra) window.MSAudio.playMantra(complete);
    else complete();
  };

  window.addEventListener('ms-altar-lit', function () {
    if (!MS.playing) return;
    MS.altarsLit += 1;
    if (MS.altarsLit === MS.altarsTotal) {
      MS.playing = false;
      MS.ritual = 'ready';
      if (document.pointerLockElement) document.exitPointerLock();
      emit('ms-ritual-ready');
    }
  });

  // R = restart (any time), handled here so every screen shares it.
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyR' && MS.started) MS.reset();
  });
})();
