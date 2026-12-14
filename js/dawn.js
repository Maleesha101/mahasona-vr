/*
 * dawn.js — the win transition. When the third altar is lit
 * (game-state emits ms-win), dawn breaks over ~9 seconds:
 * sky warms, fog thins and turns amber, trees become green, moonlight becomes sunrise,
 * birds start (audio.js). The demon melts away meanwhile
 * (sohon-ai.js). At the end the win screen appears.
 * On ms-reset everything snaps back to night.
 *
 * Attached to <a-scene> as the `dawn` component.
 */
(function () {
  'use strict';

  var DURATION_S = 9;

  AFRAME.registerComponent('dawn', {
    init: function () {
      this.active = false;
      this.p = 0;
      this.moon = document.getElementById('moon-light');
      this.ambient = document.getElementById('ambient-light');
      this.bgNight = new AFRAME.THREE.Color('#0b1220');
      this.bgDawn = new AFRAME.THREE.Color('#f7a75c');
      this.fogNight = new AFRAME.THREE.Color('#0a0f1a');
      this.fogDawn = new AFRAME.THREE.Color('#d9a06b');
      this.moonNight = new AFRAME.THREE.Color('#9db8ff');
      this.moonDawn = new AFRAME.THREE.Color('#ffb066');
      this.tmp = new AFRAME.THREE.Color();

      var self = this;
      this.onWin = function () {
        self.active = true; self.p = 0;
        if (window.MSAudio) window.MSAudio.dawnAmbience();
      };
      this.onReset = function () {
        self.active = false; self.p = 0;
        self.apply(0);
      };
      window.addEventListener('ms-win', this.onWin);
      window.addEventListener('ms-reset', this.onReset);
    },

    remove: function () {
      window.removeEventListener('ms-win', this.onWin);
      window.removeEventListener('ms-reset', this.onReset);
    },

    apply: function (p) {
      var scene = this.el;
      var foliage = scene.components['daylight-foliage'];
      if (foliage) foliage.apply(p);
      // sky
      this.tmp.copy(this.bgNight).lerp(this.bgDawn, p);
      scene.setAttribute('background', 'color: #' + this.tmp.getHexString());
      // fog thins + warms
      if (scene.object3D.fog) {
        scene.object3D.fog.density = 0.045 + (0.011 - 0.045) * p;
        scene.object3D.fog.color.copy(this.fogNight).lerp(this.fogDawn, p);
      }
      // lights: cold moon -> warm sunrise
      if (this.moon) {
        this.moon.setAttribute('intensity', (0.8 + 1.1 * p).toFixed(2));
        this.tmp.copy(this.moonNight).lerp(this.moonDawn, p);
        this.moon.setAttribute('color', '#' + this.tmp.getHexString());
      }
      if (this.ambient) {
        this.ambient.setAttribute('intensity', (0.6 + 0.85 * p).toFixed(2));
      }
      // stars + moon halo fade as the sky brightens
      if (window.MSStars) window.MSStars.opacity = 0.85 * (1 - p * 0.92);
      if (window.MSGlow) window.MSGlow.opacity = 1 - p * 0.75;
    },

    tick: function (time, dtMs) {
      if (!this.active) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      this.p += dt / DURATION_S;
      if (this.p >= 1) {
        this.p = 1;
        this.apply(1);
        this.active = false;
        var MS = window.MS;
        if (MS && MS.won) {
          MS.dawnComplete = true;
          if (MS.ui.winScreen) MS.ui.winScreen.style.display = 'flex';
        }
        return;
      }
      // ease: slow warm-up, then brightening
      var eased = this.p * this.p * (3 - 2 * this.p); // smoothstep
      this.apply(eased);
    }
  });
})();
