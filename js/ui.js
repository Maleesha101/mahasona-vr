/*
 * ui.js — DOM HUD + screens wiring (component `ms-ui`, on #shakeRig).
 *
 * Owns: title/win/lose screens, begin & restart buttons, pointer-lock
 * lifecycle, oil bar, altar dots, drum cooldown bar, toast + context
 * prompt, run timer, and per-frame MSAudio.update().
 */
(function () {
  'use strict';

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function grab(id) { return document.getElementById(id); }

  function setupRitualUI(scene) {
    var modal = grab('ritual-screen'), button = grab('banish-btn');
    var copy = grab('ritual-copy'), progress = grab('ritual-progress');
    button.addEventListener('click', MS.banish);

    // Draw the prompts in the headset and bind actions to either controller.
    var canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 512;
    var pen = canvas.getContext('2d');
    var THREE = AFRAME.THREE;
    var texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    var material = new THREE.MeshBasicMaterial({ map: texture, transparent: true,
      depthTest: false, depthWrite: false, fog: false, toneMapped: false, opacity: 0 });
    var panel = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.725), material);
    panel.visible = false;
    panel.position.z = -1.55;
    panel.renderOrder = 1000;
    scene.camera.add(panel);

    function drawPanel(chanting) {
      pen.fillStyle = '#190f10'; pen.fillRect(0, 0, 1024, 512);
      pen.strokeStyle = '#c49a54'; pen.lineWidth = 4; pen.strokeRect(12, 12, 1000, 488);
      pen.textAlign = 'center'; pen.fillStyle = '#ffdda0'; pen.font = '46px Georgia';
      pen.fillText(grab('ritual-title').textContent, 512, 105);
      pen.font = '32px Georgia';
      if (chanting) pen.fillText(progress.textContent, 512, 265);
      else {
        pen.fillText(copy.children[0].textContent, 512, 180);
        pen.fillText('Complete the final ritual to banish Mahasona', 512, 239);
        pen.fillText('and bring back the light.', 512, 282);
        pen.strokeRect(236, 326, 552, 70);
        pen.fillText(button.textContent, 512, 372);
        pen.font = '24px Georgia'; pen.fillText('Press either trigger', 512, 450);
      }
      texture.needsUpdate = true;
    }
    var xr = scene.renderer.xr;
    function defeated() { return MS.over && !MS.won && !MS.catching; }
    function select() {
      if (MS.ritual === 'ready') MS.banish();
      else if (defeated()) MS.reset();
      else if (MS.won && MS.dawnComplete && !MS.exploring) MS.beginExploration();
    }
    xr.addEventListener('sessionstart', function () {
      xr.getSession().addEventListener('select', select);
    });
    function refresh() {
      var open = !!MS.ritual, chanting = MS.ritual === 'chanting';
      modal.classList.toggle('open', open);
      modal.inert = !open;
      if (open) {
        copy.hidden = chanting;
        progress.hidden = !chanting;
        button.disabled = chanting;
        button.hidden = chanting;
        drawPanel(chanting);
        if (!chanting) button.focus();
      } else if (defeated()) {
        pen.fillStyle = '#190f10'; pen.fillRect(0, 0, 1024, 512);
        pen.textAlign = 'center'; pen.fillStyle = '#ffdda0'; pen.font = '46px Georgia';
        pen.fillText(grab('lose-screen').querySelector('h2').textContent, 512, 160);
        pen.font = '32px Georgia';
        pen.fillText(grab('lose-stats').textContent, 512, 260);
        pen.fillText('Press either trigger to try again', 512, 370);
        texture.needsUpdate = true;
      }
    }
    ['ms-ritual-ready', 'ms-banish', 'ms-win', 'ms-defeat', 'ms-reset'].forEach(function (event) {
      window.addEventListener(event, refresh);
    });
    return function (dt) {
      var target = (MS.ritual || defeated()) && xr.isPresenting ? 1 : 0;
      material.opacity += Math.sign(target - material.opacity) * Math.min(Math.abs(target - material.opacity), dt * 3);
      panel.visible = material.opacity > 0 && xr.isPresenting;
    };
  }

  function lockPointer(canvas) {
    if (!canvas || document.pointerLockElement === canvas) return;
    try {
      var r = canvas.requestPointerLock();
      if (r && r.catch) r.catch(function () { /* cooldown after Esc; click again */ });
    } catch (e) { /* headless / unsupported: desktop drag-look still works */ }
  }

  AFRAME.registerComponent('ms-ui', {
    init: function () {
      var MS = window.MS;
      this.hud = grab('hud');
      this.oilBar = grab('oil-bar');
      this.altarCount = grab('altar-count');
      this.dots = [grab('altar-dot-0'), grab('altar-dot-1'), grab('altar-dot-2')];
      this.drumBar = grab('drum-bar');
      this.drumLabel = grab('drum-label');
      this.promptEl = grab('prompt');
      this.toastEl = grab('toast');
      this.titleScreen = grab('title-screen');
      this.winScreen = grab('win-screen');
      this.loseScreen = grab('lose-screen');
      this.morningBanner = grab('morning-banner');
      this.canvas = document.querySelector('canvas');
      this.promptUntil = 0;
      this.toastUntil = 0;
      this.lastLowWarning = 0;

      var titleMusic = grab('title-music');
      var musicToggle = grab('title-music-toggle');
      var titleMusicMuted = false;
      titleMusic.volume = 0.45;
      function syncMusicToggle() {
        var on = !titleMusicMuted;
        musicToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
        musicToggle.textContent = on ? 'Music: On' : 'Music: Off';
      }
      function playTitleMusic() {
        if (MS.started || titleMusicMuted) return;
        titleMusic.play().then(syncMusicToggle).catch(function () {
          syncMusicToggle();
        });
      }
      window.addEventListener('pointerdown', playTitleMusic);
      window.addEventListener('keydown', function (event) {
        if (event.code !== 'Tab') playTitleMusic();
      });
      musicToggle.addEventListener('click', function (event) {
        event.stopPropagation();
        titleMusicMuted = !titleMusicMuted;
        if (titleMusicMuted) {
          titleMusic.pause();
          syncMusicToggle();
        }
        else playTitleMusic();
      });
      syncMusicToggle();

      MS.ui = { hud: this.hud, winScreen: this.winScreen, loseScreen: this.loseScreen };

      var self = this;

      // --- begin ---
      var beginButton = grab('begin-btn');
      var difficultyOptions = grab('difficulty-options');
      var scene = this.el.sceneEl;
      // The scene may still be selecting its active camera during component init.
      var initRitual = function () { self.updateRitual = setupRitualUI(scene); };
      if (scene.hasLoaded) initRitual();
      else scene.addEventListener('loaded', initRitual, { once: true });
      function syncDifficulty() {
        difficultyOptions.querySelectorAll('input[name="difficulty"]').forEach(function (input) {
          input.checked = input.value === MS.difficulty;
        });
      }
      difficultyOptions.addEventListener('change', function (event) {
        if (event.target.name === 'difficulty') {
          MS.setDifficulty(event.target.value);
          syncDifficulty();
        }
      });
      window.addEventListener('ms-difficulty-change', syncDifficulty);
      syncDifficulty();
      function beginNight() {
        if (MS.started || !scene.hasLoaded) return;
        titleMusic.volume = 0.45;
        setTimeout(function () {
          titleMusic.volume = 0;
          titleMusic.pause();
        }, 350);
        syncMusicToggle();
        if (window.MSAudio) window.MSAudio.ensure();
        MS.started = true;
        difficultyOptions.disabled = true;
        beginButton.disabled = true;
        self.titleScreen.classList.add('cover-leaving');
        self.titleScreen.setAttribute('aria-hidden', 'true');
        setTimeout(function () { self.titleScreen.style.display = 'none'; }, 600);
        self.hud.style.display = 'block';
        MS.setPlaying(true);
        lockPointer(self.canvas);
      }
      beginButton.addEventListener('click', beginNight);
      grab('mobile-light-btn').addEventListener('click', function () { dispatchGameKey('KeyE'); });
      grab('mobile-drum-btn').addEventListener('click', function () { dispatchGameKey('KeyF'); });
      window.addEventListener('keydown', function (event) {
        if ((event.code === 'Enter' || event.code === 'NumpadEnter') && !event.repeat && !MS.started &&
            !beginButton.disabled) {
          event.preventDefault(); beginButton.click();
        }
      });
      function readyToBegin() {
        if (MS.started) return;
        beginButton.disabled = false;
        var status = grab('cover-status');
        if (status) status.textContent = 'Best with headphones. Desktop or VR — Enter VR at the bottom right.';
      }
      // Keep A-Frame's renderer/head tracking lifecycle intact. The existing
      // MS.playing gate keeps all gameplay waiting until the cover is started.
      if (scene.renderStarted) readyToBegin();
      else scene.addEventListener('renderstart', readyToBegin, { once: true });

      // --- restart buttons ---
      [grab('win-restart-btn'), grab('lose-restart-btn')].forEach(function (btn) {
        btn.addEventListener('click', function () { self.doReset(); });
      });
      grab('morning-restart-btn').addEventListener('click', function () { self.doReset(); });
      grab('explore-btn').addEventListener('click', function () {
        if (MS.beginExploration()) lockPointer(self.canvas);
      });

      function syncExplorationUI() {
        self.morningBanner.style.display = MS.exploring ? 'flex' : 'none';
        ['oil-box', 'altar-box', 'drum-box'].forEach(function (id) {
          grab(id).style.display = MS.exploring ? 'none' : '';
        });
        if (MS.exploring) { self.promptEl.style.display = 'none'; self.toastEl.style.opacity = '0'; }
      }
      window.addEventListener('ms-explore', syncExplorationUI);
      syncExplorationUI();

      // click canvas to re-lock pointer after Esc
      if (this.canvas) {
        this.canvas.addEventListener('click', function () {
          if (MS.playing || MS.exploring) lockPointer(self.canvas);
        });
      }

      // --- toasts + prompt (from anywhere via MS.emit) ---
      window.addEventListener('ms-toast', function (e) {
        self.toastEl.textContent = e.detail.text;
        self.toastEl.style.opacity = '1';
        self.toastUntil = performance.now() + 2600;
      });
      window.addEventListener('ms-prompt', function (e) {
        self.promptEl.textContent = e.detail.text;
        self.promptEl.style.display = 'block';
        self.promptUntil = performance.now() + 220; // altar re-emits each frame in range
      });

      // --- end-of-run stats ---
      window.addEventListener('ms-game-over', function () {
        grab('lose-description').textContent = MS.deathReason === 'oil-empty' ?
          'Your lantern went out. Mahasona rushed in, seized you and closed his jaws.' :
          'Mahasona catches you in his claws and closes his jaws. The cemetery keeps its secret another night.';
        grab('lose-stats').textContent =
          'Altars lit: ' + MS.altarsLit + ' / ' + MS.altarsTotal +
          ' · Survived ' + fmtTime(MS.time);
      });
      window.addEventListener('ms-win', function () {
        grab('win-stats').textContent =
          'All three lamps lit in ' + fmtTime(MS.time) +
          ' · Lamp oil remaining: ' + Math.round(MS.oil) + '%';
      });
      window.addEventListener('ms-reset', function () {
        self.hud.style.display = 'block';
        self.promptEl.style.display = 'none';
        self.toastEl.style.opacity = '0';
        self.lastLowWarning = 0;
        syncExplorationUI();
        if (window.MSAudio) window.MSAudio.dawnMode = false;
      });
    },

    doReset: function () {
      window.MS.reset();
    },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      if (MS.playing) MS.time += dt;
      if (this.updateRitual) this.updateRitual(dt);

      if (window.MSAudio) window.MSAudio.update(dt);

      // oil bar
      var oilPct = Math.round(MS.oil);
      this.oilBar.style.width = oilPct + '%';
      this.oilBar.className = MS.oil < 25 ? 'low' : '';

      // low-oil warning (throttled)
      if (MS.playing && MS.oil < 18 && MS.oil > 0 &&
          MS.time - this.lastLowWarning > 12) {
        this.lastLowWarning = MS.time;
        MS.emit('ms-toast', { text: 'Your lamp gutters — find oil at a pot or the ambalama!' });
      }

      // altar dots + count
      this.altarCount.textContent = MS.altarsLit + ' / ' + MS.altarsTotal;
      for (var i = 0; i < this.dots.length; i++) {
        if (this.dots[i]) this.dots[i].className = 'altar-dot' + (i < MS.altarsLit ? ' lit' : '');
      }

      // drum cooldown bar (6 s)
      if (MS.ritual) {
        this.promptEl.style.display = 'none';
        this.toastEl.style.opacity = '0';
        return;
      }
      var now = performance.now();
      var remain = Math.max(0, MS.drumReadyAt - now);
      var ready = remain <= 0;
      this.drumBar.style.width = (ready ? 100 : 100 - (remain / 6000) * 100) + '%';
      this.drumLabel.textContent = ready ? '[F] ready' : 'resting…';

      // prompt expiry
      if (this.promptEl.style.display !== 'none' && now > this.promptUntil) {
        this.promptEl.style.display = 'none';
      }
      // toast expiry
      if (this.toastEl.style.opacity === '1' && now > this.toastUntil) {
        this.toastEl.style.opacity = '0';
      }
    }
  });
})();
