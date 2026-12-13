/*
 * game-state.js — single shared state object + reset/win/lose flow.
 *
 * Everything reads/writes window.MS. Components emit/listen for these
 * window CustomEvents:
 *   ms-altar-lit   {index}          an altar was lit
 *   ms-game-over                    demon caught the player
 *   ms-win                          all altars lit -> dawn
 *   ms-reset                        full state reset (restart)
 */
(function () {
  'use strict';

  window.MS = {
    playing: false,          // true only during an active run
    over: false,             // win or lose, run finished
    won: false,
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
    if (on) { MS.over = false; MS.won = false; }
  }

  function gameOver() {
    if (MS.over) return;
    MS.over = true; MS.playing = false;
    emit('ms-game-over');
    if (MS.ui.loseScreen) show(MS.ui.loseScreen, true);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function win() {
    if (MS.over) return;
    MS.over = true; MS.won = true; MS.playing = false;
    emit('ms-win'); // dawn.js animates the sky, then shows the win screen
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function reset() {
    MS.oil = 100;
    MS.altarsLit = 0;
    MS.demonDistance = 999;
    MS.demonStare = 0;
    MS.fear = 0;
    MS.drumReadyAt = 0;
    MS.time = 0;
    MS.over = false; MS.won = false;
    emit('ms-reset');
    if (MS.ui.loseScreen) show(MS.ui.loseScreen, false);
    if (MS.ui.winScreen) show(MS.ui.winScreen, false);
    if (MS.ui.hud) MS.ui.hud.style.display = 'block'; // HUD is block, screens are flex
    MS.playing = true;
    // Re-lock pointer so the player lands back in the run immediately.
    var canvas = document.querySelector('canvas');
    if (canvas && canvas.requestPointerLock) canvas.requestPointerLock();
  }

  MS.setPlaying = setPlaying;
  MS.gameOver = gameOver;
  MS.win = win;
  MS.reset = reset;

  window.addEventListener('ms-altar-lit', function () {
    MS.altarsLit += 1;
    if (MS.altarsLit >= MS.altarsTotal) MS.win();
  });

  // R = restart (any time), handled here so every screen shares it.
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyR' && MS.started) MS.reset();
  });
})();
