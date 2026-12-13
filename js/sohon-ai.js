/*
 * sohon-ai.js — Maha Sohona, the great cemetery demon.
 *
 * Behaviour (per the design brief):
 * - Roams slowly between waypoints far from the player.
 * - Within 26 m he hunts the player directly.
 * - LOOKING AT HIM (camera forward · direction-to-demon > 0.86, < 28 m,
 *   i.e. roughly "in your gaze in the fog") nearly freezes him — but
 *   you cannot light an altar while staring at him. Trade-off!
 * - Low lamp oil makes him bolder/faster; each lit altar weakens him.
 * - The drum (drum.js) shoves him back and stuns him briefly.
 * - Distance < 1.5 m = caught = game over.
 *
 * He glides through gravestones (he is, after all, a spirit) but is
 * clamped inside the cemetery boundary like the player.
 *
 * Model = primitives. SWAP POINT: replace the children of #sohon in
 * index.html with a GLB (kolam-style mask) — this component only
 * moves/rotates the entity, so nothing else needs to change.
 */
(function () {
  'use strict';

  AFRAME.registerComponent('sohon-ai', {
    schema: {
      roamSpeed: { type: 'number', default: 0.9 },
      chaseSpeed: { type: 'number', default: 2.7 },
      catchDistance: { type: 'number', default: 1.5 }
    },

    init: function () {
      this.cam = document.getElementById('playerCam');
      this.rig = document.getElementById('playerRig');
      this.eyes = this.el.querySelectorAll('.demon-eye');
      this.armL = this.el.querySelector('.demon-arm-l');
      this.armR = this.el.querySelector('.demon-arm-r');
      this.spawn = new AFRAME.THREE.Vector3(-10, 0, -14);
      this.waypoint = new AFRAME.THREE.Vector3();
      this.playerPos = new AFRAME.THREE.Vector3();
      this.camPos = new AFRAME.THREE.Vector3();
      this.fwd = new AFRAME.THREE.Vector3();
      this.q = new AFRAME.THREE.Quaternion();
      this.dir = new AFRAME.THREE.Vector3();
      this.stunUntil = 0;      // elapsed ms (this.elapsedTime below)
      this.elapsed = 0;        // ms, accumulated in tick (pause-safe-ish)
      this.groundSpeed = 0;    // measured locomotion for footstep audio (m/s)
      this.bobT = Math.random() * 10;
      this.melting = false;    // dawn: sinking away after the win
      this.pickWaypoint();

      var self = this;
      this.onReset = function () {
        self.el.setAttribute('position', self.spawn.x + ' 0 ' + self.spawn.z);
        self.el.setAttribute('rotation', '0 0 0');
        self.el.setAttribute('scale', '1 1 1');
        self.stunUntil = 0;
        self.groundSpeed = 0;
        self.melting = false;
        self.pickWaypoint();
      };
      this.onWin = function () { self.melting = true; };
      window.addEventListener('ms-reset', this.onReset);
      window.addEventListener('ms-win', this.onWin);
    },

    remove: function () {
      window.removeEventListener('ms-reset', this.onReset);
      window.removeEventListener('ms-win', this.onWin);
    },

    pickWaypoint: function () {
      var a = Math.random() * Math.PI * 2;
      var r = 9 + Math.random() * 15;
      this.waypoint.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    },

    /* Drum hit: shove away from the player + stun. Called by drum.js. */
    applyDrum: function (fromPos) {
      var p = this.el.object3D.position;
      this.dir.subVectors(p, fromPos); this.dir.y = 0;
      if (this.dir.lengthSq() < 0.001) this.dir.set(1, 0, 0);
      this.dir.normalize();
      p.addScaledVector(this.dir, 4.5);
      // clamp inside the cemetery
      var rad = Math.sqrt(p.x * p.x + p.z * p.z);
      if (rad > 26) { p.x *= 26 / rad; p.z *= 26 / rad; }
      this.stunUntil = this.elapsed + 2600;
      this.groundSpeed = 0;
      this.pickWaypoint();
    },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      this.elapsed += dtMs;
      this.bobT += dt;
      var pos = this.el.object3D.position;

      // Dawn melt-away (after win): sink + shrink over a few seconds.
      if (this.melting) {
        pos.y -= dt * 0.7;
        var s = Math.max(0.05, this.el.getAttribute('scale').x - dt * 0.3);
        this.el.setAttribute('scale', s + ' ' + s + ' ' + s);
        if (pos.y < -3.4) this.el.setAttribute('visible', 'false');
        return;
      }
      if (!MS.playing) return;

      this.rig.object3D.getWorldPosition(this.playerPos);
      this.cam.object3D.getWorldPosition(this.camPos);
      var dist = pos.distanceTo(this.playerPos);
      MS.demonDistance = dist;

      // --- are you looking at him? ---
      this.dir.subVectors(pos, this.camPos); this.dir.y = 0;
      var distH = this.dir.length();
      this.dir.normalize();
      // forward from quaternion (getWorldDirection on a-camera proved unreliable)
      this.cam.object3D.getWorldQuaternion(this.q);
      this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.fwd.y = 0; this.fwd.normalize();
      var stare = Math.max(0, this.fwd.dot(this.dir)); // 1 = dead ahead
      MS.demonStare = stare;
      var lookedAt = stare > 0.86 && distH < 28;
      var stunned = this.elapsed < this.stunUntil;

      // --- choose target + speed ---
      var target, speed;
      if (distH < 26) {
        target = this.playerPos;
        // Bolder when your lamp oil is low; weaker per lit altar.
        var oilFactor = MS.oil < 50 ? 1 + (0.5 - MS.oil / 100) * 0.7 : 1.0;
        var altarFactor = 1 - MS.altarsLit * 0.16;
        speed = this.data.chaseSpeed * oilFactor * altarFactor;
      } else {
        target = this.waypoint;
        speed = this.data.roamSpeed * (1 - MS.altarsLit * 0.1);
        if (pos.distanceTo(this.waypoint) < 1.2) this.pickWaypoint();
      }
      if (lookedAt) speed *= 0.1;        // your gaze pins him, mostly
      if (stunned) speed = 0;

      var previousX = pos.x, previousZ = pos.z;
      if (speed > 0) {
        this.dir.subVectors(target, pos); this.dir.y = 0;
        if (this.dir.lengthSq() > 0.0001) {
          this.dir.normalize();
          pos.addScaledVector(this.dir, speed * dt);
          var rad = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
          if (rad > 26) { pos.x *= 26 / rad; pos.z *= 26 / rad; }
        }
      }

      this.groundSpeed = dt > 0 ? Math.hypot(pos.x - previousX, pos.z - previousZ) / dt : 0;

      // --- face what matters: movement dir, or the player when close ---
      var faceTarget = distH < 12 ? this.playerPos : target;
      var toFace = new AFRAME.THREE.Vector3().subVectors(faceTarget, pos);
      if (toFace.lengthSq() > 0.001) {
        var targetYaw = Math.atan2(toFace.x, toFace.z) * 180 / Math.PI;
        var cur = this.el.getAttribute('rotation').y;
        var diff = ((targetYaw - cur + 540) % 360) - 180;
        this.el.setAttribute('rotation', '0 ' + (cur + diff * Math.min(1, dt * 3)) + ' 0');
      }

      // --- hover glide + eye glow pulse (brighter when closer) ---
      pos.y = 0.1 + Math.sin(this.bobT * 1.4) * 0.07;
      // arms sway as he glides (opposite phases, hanging from shoulder pivots)
      var sway = Math.sin(this.bobT * 1.15) * 4;
      if (this.armL) this.armL.setAttribute('rotation', sway.toFixed(1) + ' 0 -14');
      if (this.armR) this.armR.setAttribute('rotation', (-sway).toFixed(1) + ' 0 14');
      var glow = 2.2 + (1 - Math.min(1, distH / 26)) * 2.2 +
                 Math.sin(this.bobT * 5) * 0.35;
      for (var i = 0; i < this.eyes.length; i++) {
        this.eyes[i].setAttribute('material', 'emissiveIntensity', glow.toFixed(2));
      }

      // --- caught! ---
      if (distH < this.data.catchDistance && !stunned) MS.gameOver();
    }
  });
})();
