/*
 * player-move.js — desktop WASD movement on the camera rig.
 *
 * Rig structure (VR-ready, standard A-Frame pattern):
 *   #playerRig  (position driven here on desktop; headset pose stays on camera)
 *     #shakeRig (proximity atmosphere; no forced camera movement)
 *       a-camera (look-controls; in VR the headset drives it)
 *
 * Movement is yaw-relative to the camera. Simple circle colliders
 * (registered in index.html via data-collider="x,z,radius") push the
 * player out; the world edge is clamped to a radius.
 */
(function () {
  'use strict';
  var UP = null; // lazily THREE.Vector3(0,1,0) via AFRAME.THREE

  AFRAME.registerComponent('player-move', {
    schema: {
      speed: { type: 'number', default: 4.2 },
      worldRadius: { type: 'number', default: 27 }
    },

    init: function () {
      this.keys = {};
      this.colliders = [];
      this.vel = new AFRAME.THREE.Vector3();
      this.tmpFwd = new AFRAME.THREE.Vector3();
      this.tmpRight = new AFRAME.THREE.Vector3();
      this.tmpMove = new AFRAME.THREE.Vector3();
      this.q = new AFRAME.THREE.Quaternion();
      this.touchMove = { forward: 0, right: 0 };
      this.stick = document.getElementById('move-stick');
      this.stickBase = this.stick && this.stick.querySelector('.stick-base');
      this.stickThumb = this.stick && this.stick.querySelector('.stick-thumb');
      this.stickPointerId = null;
      this.cam = this.el.sceneEl.querySelector('a-camera');
      this.collectColliders();

      var self = this;
      this.onKeyDown = function (e) { self.keys[e.code] = true; };
      this.onKeyUp = function (e) { self.keys[e.code] = false; };
      this.onBlur = function () { self.keys = {}; self.resetStick(); };
      this.onStickDown = function (e) {
        if (e.pointerType === 'mouse') return;
        self.stickPointerId = e.pointerId;
        self.updateStick(e);
        e.preventDefault();
      };
      this.onStickMove = function (e) {
        if (e.pointerId !== self.stickPointerId) return;
        self.updateStick(e);
        e.preventDefault();
      };
      this.onStickEnd = function (e) {
        if (e.pointerId !== self.stickPointerId) return;
        self.resetStick();
      };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
      if (this.stickBase) {
        this.stickBase.addEventListener('pointerdown', this.onStickDown);
        window.addEventListener('pointermove', this.onStickMove, { passive: false });
        window.addEventListener('pointerup', this.onStickEnd);
        window.addEventListener('pointercancel', this.onStickEnd);
      }

      this.onReset = function () {
        self.keys = {};
        self.resetStick();
        self.el.setAttribute('position', '0 0 13');
        self.el.setAttribute('rotation', '0 0 0'); // camera looks -Z, toward the banyan
        // reset look-controls too, or you'd restart facing a wall.
        // A-Frame 1.7 look-controls derives camera rotation every tick
        // from yawObject.rotation.y / pitchObject.rotation.x.
        var lc = self.cam && self.cam.components['look-controls'];
        if (lc && lc.yawObject && lc.pitchObject) {
          lc.yawObject.rotation.y = 0;
          lc.pitchObject.rotation.x = 0;
          lc.rotation = { x: 0, y: 0, z: 0 };
          lc.deltaRotation = { x: 0, y: 0, z: 0 };
        }
        if (self.cam) self.cam.setAttribute('rotation', '0 0 0');
      };
      window.addEventListener('ms-reset', this.onReset);
    },

    collectColliders: function () {
      var self = this;
      document.querySelectorAll('[data-collider]').forEach(function (el) {
        var p = el.getAttribute('data-collider').split(',').map(Number);
        self.colliders.push({ x: p[0], z: p[1], r: p[2] || 0.6 });
      });
    },

    remove: function () {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
      window.removeEventListener('ms-reset', this.onReset);
      if (this.stickBase) this.stickBase.removeEventListener('pointerdown', this.onStickDown);
      window.removeEventListener('pointermove', this.onStickMove);
      window.removeEventListener('pointerup', this.onStickEnd);
      window.removeEventListener('pointercancel', this.onStickEnd);
    },

    updateStick: function (event) {
      if (!this.stickBase || !this.stickThumb) return;
      var rect = this.stickBase.getBoundingClientRect();
      var max = (rect.width - this.stickThumb.offsetWidth) / 2;
      if (max <= 0) return;
      var dx = event.clientX - (rect.left + rect.width / 2);
      var dy = event.clientY - (rect.top + rect.height / 2);
      var distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > max) {
        dx *= max / distance;
        dy *= max / distance;
      }
      this.touchMove.right = dx / max;
      this.touchMove.forward = -dy / max;
      this.stickThumb.style.left = (rect.width / 2 + dx) + 'px';
      this.stickThumb.style.top = (rect.height / 2 + dy) + 'px';
    },

    resetStick: function () {
      this.stickPointerId = null;
      this.touchMove.forward = 0;
      this.touchMove.right = 0;
      if (this.stickThumb) {
        this.stickThumb.style.left = '';
        this.stickThumb.style.top = '';
      }
    },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS || !(MS.playing || MS.exploring || (MS.won && !MS.dawnComplete))) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      if (!this.cam) return;
      if (!UP) UP = new AFRAME.THREE.Vector3(0, 1, 0);

      // Camera forward projected onto the ground plane.
      // NOTE: getWorldDirection() on the a-camera entity returned +Z
      // (Object3D default) in testing — derive forward from the world
      // quaternion instead: forward = (0,0,-1) rotated by camera quat.
      this.cam.object3D.getWorldQuaternion(this.q);
      this.tmpFwd.set(0, 0, -1).applyQuaternion(this.q);
      this.tmpFwd.y = 0; this.tmpFwd.normalize();
      this.tmpRight.crossVectors(this.tmpFwd, UP); // fwd x up = right (facing -Z => +X)

      var k = this.keys;
      var f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) +
        this.touchMove.forward;
      var r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) +
        this.touchMove.right;
      this.tmpMove.set(0, 0, 0)
        .addScaledVector(this.tmpFwd, f)
        .addScaledVector(this.tmpRight, r);
      var moveLengthSq = this.tmpMove.lengthSq();
      if (moveLengthSq > 1) this.tmpMove.normalize();

      var pos = this.el.object3D.position;
      pos.addScaledVector(this.tmpMove, this.data.speed * dt);

      // Circle colliders: push out horizontally.
      for (var i = 0; i < this.colliders.length; i++) {
        var c = this.colliders[i];
        var dx = pos.x - c.x, dz = pos.z - c.z;
        var d2 = dx * dx + dz * dz, min = c.r + 0.45;
        if (d2 < min * min && d2 > 0.0001) {
          var d = Math.sqrt(d2);
          pos.x = c.x + (dx / d) * min;
          pos.z = c.z + (dz / d) * min;
        }
      }

      // World edge.
      var rad = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
      if (rad > this.data.worldRadius) {
        pos.x *= this.data.worldRadius / rad;
        pos.z *= this.data.worldRadius / rad;
      }
    }
  });
})();
