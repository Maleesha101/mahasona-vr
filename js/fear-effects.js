/*
 * fear-effects.js — everything that reacts to the demon's proximity:
 *   fog thickens, vignette closes in, camera shake grows.
 * (Lamp flicker is in lamp-oil.js, heartbeat/growl in audio.js —
 *  all driven by the shared MS.fear value computed here.)
 *
 * Attached to #shakeRig (between the movement rig and the camera) so
 * the shake never fights look-controls / VR head tracking.
 */
(function () {
  'use strict';

  AFRAME.registerComponent('fear-effects', {
    init: function () {
      this.scene = this.el.sceneEl;
      this.vignette = document.getElementById('vignette');
      this.t = Math.random() * 100;
      this.fogBase = 0.045;
      this.fogMax = 0.11;
      this.fogColorNight = new AFRAME.THREE.Color('#0a0f1a');
      this.fogColorFear = new AFRAME.THREE.Color('#04060a');

      var self = this;
      this.onReset = function () {
        self.el.setAttribute('rotation', '0 0 0');
        if (self.vignette) self.vignette.style.opacity = '0';
      };
      window.addEventListener('ms-reset', this.onReset);
    },

    remove: function () { window.removeEventListener('ms-reset', this.onReset); },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      this.t += dt;

      // fear: 0 beyond ~28 m, 1 at touching distance. Smoothed.
      var target = MS.playing
        ? Math.max(0, Math.min(1, 1 - (MS.demonDistance - 2) / 26))
        : 0;
      MS.fear += (target - MS.fear) * Math.min(1, dt * 3.2);
      var fear = MS.fear;

      // fog closes in (unless dawn is breaking — dawn.js owns the fog then)
      if (!MS.won && this.scene.object3D.fog) {
        this.scene.object3D.fog.density = this.fogBase + (this.fogMax - this.fogBase) * fear;
        this.scene.object3D.fog.color.copy(this.fogColorNight)
          .lerp(this.fogColorFear, fear);
      }

      // vignette, pulsing slightly with the heartbeat
      if (this.vignette) {
        var pulse = 1 - fear * 0.16 * (0.5 + 0.5 * Math.sin(this.t * (4 + fear * 7)));
        this.vignette.style.opacity = (fear * 0.95 * pulse).toFixed(3);
      }

      // subtle camera shake: position jitter via tiny rotations of shakeRig
      var amp = fear * fear * 1.6; // degrees, grows fast when he is close
      if (amp > 0.001 && MS.playing) {
        var rx = Math.sin(this.t * 11.3) * amp + Math.sin(this.t * 23.7) * amp * 0.5;
        var rz = Math.cos(this.t * 9.1) * amp;
        this.el.setAttribute('rotation', rx.toFixed(3) + ' 0 ' + rz.toFixed(3));
      } else if (this.el.getAttribute('rotation').x !== 0) {
        this.el.setAttribute('rotation', '0 0 0');
      }
    }
  });
})();
