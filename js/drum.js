/*
 * drum.js — press F to beat the drum.
 *
 * A deep invented drum tone (audio.js) shoves Maha Sohona ~4.5 m away
 * and stuns him for ~2.6 s (sohon-ai.applyDrum). Cooldown 6 s; the HUD
 * drum bar (ui.js) reads MS.drumReadyAt.
 *
 * NEXT STEP (see README): a thovil-inspired rhythm mini-game — see the
 * "NEXT STEPS" section. This v1 keeps the single-beat design.
 */
(function () {
  'use strict';

  var COOLDOWN_MS = 6000;

  AFRAME.registerComponent('drum', {
    init: function () {
      this.sohon = document.getElementById('sohon');
      this.rig = document.getElementById('playerRig');
      this.playerPos = new AFRAME.THREE.Vector3();
      var self = this;
      this.onKeyDown = function (e) {
        if (e.code !== 'KeyF') return;
        var MS = window.MS;
        if (!MS || !MS.playing) return;
        var now = performance.now();
        if (now < MS.drumReadyAt) {
          MS.emit('ms-toast', { text: 'The drum rests…' });
          return;
        }
        MS.drumReadyAt = now + COOLDOWN_MS;
        if (window.MSAudio) window.MSAudio.drumHit();
        if (self.sohon && self.sohon.components['sohon-ai']) {
          self.rig.object3D.getWorldPosition(self.playerPos);
          self.sohon.components['sohon-ai'].applyDrum(self.playerPos);
        }
      };
      window.addEventListener('keydown', this.onKeyDown);
    },

    remove: function () { window.removeEventListener('keydown', this.onKeyDown); }
  });
})();
