/* Proximity atmosphere only. Never modifies camera/headset transforms. */
(function () {
  'use strict';
  AFRAME.registerComponent('fear-effects', {
    init: function () {
      this.scene = this.el.sceneEl;
      this.vignette = document.getElementById('vignette');
      this.fogBase = 0.045;
      this.fogMax = 0.073;
      this.fogColorNight = new AFRAME.THREE.Color('#0a0f1a');
      this.fogColorFear = new AFRAME.THREE.Color('#070b12');
      var self = this;
      this.onReset = function () {
        if (self.vignette) self.vignette.style.opacity = '0';
      };
      window.addEventListener('ms-reset', this.onReset);
    },

    remove: function () { window.removeEventListener('ms-reset', this.onReset); },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS) return;
      var dt = Math.min((dtMs || 0) / 1000, 0.05);
      var target = MS.playing ? Math.max(0, Math.min(1, 1 - (MS.demonDistance - 2) / 26)) : 0;
      MS.fear += (target - MS.fear) * (1 - Math.exp(-dt * 2.1));
      if (!MS.won && this.scene.object3D.fog) {
        this.scene.object3D.fog.density = this.fogBase + (this.fogMax - this.fogBase) * MS.fear;
        this.scene.object3D.fog.color.copy(this.fogColorNight).lerp(this.fogColorFear, MS.fear);
      }
      // Flat DOM overlays do not provide a stereo-correct headset vignette.
      // Desktop shading is steady and smoothed; no heartbeat flashes.
      if (this.vignette) {
        this.vignette.style.opacity = this.scene.is('vr-mode') ? '0' : (MS.fear * 0.48).toFixed(3);
      }
    }
  });
})();
