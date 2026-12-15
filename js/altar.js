/*
 * altar.js — one ritual altar (×3 in the scene).
 *
 * Interaction: stand within 3 m and look at the altar (dot product of
 * camera forward vs. direction to altar > 0.85), then press E.
 * Lighting illuminates the lantern panels + point light, plays a soft chime, toasts
 * progress, and notifies game-state. Third altar => ms-win (dawn).
 *
 * SWAP POINT: replace the stand/tray/lantern children in
 * index.html with a GLB model; keep .altar-lantern / .altar-light hooks
 * and the .flame transform used by audio.js as the ignition sound origin
 * (or adjust the selectors in init below to your model's nodes).
 */
(function () {
  'use strict';

  AFRAME.registerComponent('altar', {
    schema: { index: { type: 'int', default: 0 } },

    init: function () {
      this.lit = false;
      this.inRange = false;
      this.lantern = this.el.querySelector('.altar-lantern');
      this.light = this.el.querySelector('.altar-light');
      this.cam = document.getElementById('playerCam');
      this.rig = document.getElementById('playerRig');
      this.pos = new AFRAME.THREE.Vector3();
      this.camPos = new AFRAME.THREE.Vector3();
      this.fwd = new AFRAME.THREE.Vector3();
      this.toAltar = new AFRAME.THREE.Vector3();
      this.q = new AFRAME.THREE.Quaternion();
      this.touchControls = window.matchMedia &&
        window.matchMedia('(any-pointer: coarse), (hover: none)').matches;
      this.el.object3D.getWorldPosition(this.pos);
      this.pos.y = 1.3; // aim at the lamp bowl height

      var self = this;
      this.onKeyDown = function (e) {
        if (e.code === 'KeyE' && self.inRange && !self.lit) self.lightAltar();
      };
      this.onReset = function () { self.extinguish(); };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('ms-reset', this.onReset);
    },

    remove: function () {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('ms-reset', this.onReset);
    },

    extinguish: function () {
      this.lit = false;
      if (this.lantern) this.lantern.setAttribute('lantern-model', 'glow', 0);
      if (this.light) this.light.setAttribute('intensity', '0');
    },

    lightAltar: function () {
      var MS = window.MS;
      if (!MS || !MS.playing || this.lit) return;
      this.lit = true;
      if (this.lantern) this.lantern.setAttribute('lantern-model', 'glow', 1);
      if (this.light) this.light.setAttribute('intensity', '1.6');
      MS.emit('ms-altar-lit', { index: this.data.index });
      MS.emit('ms-toast', {
        text: 'Altar lit — ' + MS.altarsLit + ' of ' + MS.altarsTotal +
              (MS.altarsLit >= MS.altarsTotal ? '' : '. He falters…')
      });
      if (window.MSAudio) window.MSAudio.altarChime();
    },

    tick: function () {
      var MS = window.MS;
      if (!MS || !MS.playing || this.lit) { this.inRange = false; return; }
      if (!this.cam || !this.rig) return;

      // measure from the CAMERA (eye height), not the rig origin at y=0 —
      // from the ground point the altar looks 30-40° "up" and the dot
      // test wrongly fails at close range.
      this.cam.object3D.getWorldPosition(this.camPos);
      var dist = this.camPos.distanceTo(this.pos);
      this.inRange = false;
      if (dist > 3.2) return;

      // forward from quaternion (getWorldDirection on a-camera proved unreliable)
      this.cam.object3D.getWorldQuaternion(this.q);
      this.fwd.set(0, 0, -1).applyQuaternion(this.q);
      this.toAltar.subVectors(this.pos, this.camPos).normalize();
      if (this.fwd.dot(this.toAltar) > 0.82) {
        this.inRange = true;
        MS.emit('ms-prompt', {
          text: this.touchControls ? 'Tap LIGHT to light the altar' : '[E] Light the altar'
        });
      }
    }
  });
})();
