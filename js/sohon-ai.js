/*
 * Maha Sohona encounter director. Coordinates the original animated model
 * through public state / speed / headYaw fields; movement stays on #sohon.
 * Staring and the drum retain their original protective gameplay roles.
 */
(function () {
  'use strict';
  var TAU = Math.PI * 2;
  function angleDelta(to, from) { return ((to - from + Math.PI * 3) % TAU) - Math.PI; }

  AFRAME.registerComponent('sohon-ai', {
    schema: {
      roamSpeed: { type: 'number', default: 0.93 },
      stalkSpeed: { type: 'number', default: 1.35 },
      chaseSpeed: { type: 'number', default: 3.55 },
      catchDistance: { type: 'number', default: 1.5 }
    },

    init: function () {
      var THREE = AFRAME.THREE;
      this.cam = document.getElementById('playerCam');
      this.rig = document.getElementById('playerRig');
      this.spawn = new THREE.Vector3(-10, 0, -14);
      this.waypoint = new THREE.Vector3();
      this.playerPos = new THREE.Vector3();
      this.camPos = new THREE.Vector3();
      this.fwd = new THREE.Vector3();
      this.q = new THREE.Quaternion();
      this.dir = new THREE.Vector3();
      this.faceDir = new THREE.Vector3();
      this.resetEncounter();
      this.fadingMeshes = [];
      var self = this;
      this.onReset = function () {
        self.fadingMeshes.forEach(function (entry) {
          entry.copies.forEach(function (material) { material.dispose(); });
          entry.mesh.material = entry.original;
        });
        self.fadingMeshes.length = 0;
        self.el.object3D.position.copy(self.spawn);
        self.el.object3D.rotation.set(0, 0, 0);
        self.el.object3D.scale.set(1, 1, 1);
        self.el.setAttribute('visible', true);
        self.resetEncounter();
      };
      this.onWin = function () {
        self.melting = true;
        self.speed = 0;
        self.fade = 1;
        self.el.object3D.traverse(function (mesh) {
          if (!mesh.isMesh || !mesh.material) return;
          var original = mesh.material;
          var copies = [].concat(original).map(function (material) {
            var copy = material.clone();
            copy.transparent = true;
            return copy;
          });
          self.fadingMeshes.push({ mesh: mesh, original: original, copies: copies });
          mesh.material = Array.isArray(original) ? copies : copies[0];
        });
      };
      window.addEventListener('ms-reset', this.onReset);
      window.addEventListener('ms-win', this.onWin);
    },

    resetEncounter: function () {
      this.elapsed = 0;
      this.stunUntil = 0;
      this.melting = false;
      this.phase = 'lurk';
      this.phaseUntil = 3000;
      this.nextRoarAt = 8000;
      this.nextLurkAt = 15000;
      this.unseenFor = 0;
      this.state = 'lurk';
      this.speed = 0;
      this.groundSpeed = 0;
      this.headYaw = 0;
      this.lookedLast = false;
      this.attentionUntil = 0;
      this.pickWaypoint();
      if (window.MS) window.MS.demonState = this.state;
    },

    remove: function () {
      window.removeEventListener('ms-reset', this.onReset);
      window.removeEventListener('ms-win', this.onWin);
    },

    pickWaypoint: function () {
      var a = Math.random() * TAU, r = 10 + Math.random() * 13;
      this.waypoint.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    },

    setPhase: function (phase, duration) {
      this.phase = phase;
      this.phaseUntil = this.elapsed + (duration || 0);
      if (phase === 'roar') {
        this.nextRoarAt = this.elapsed + 16000;
        this.attentionUntil = this.elapsed + 2200;
        window.dispatchEvent(new CustomEvent('ms-demon-roar', {
          detail: { distance: window.MS ? window.MS.demonDistance : 999 }
        }));
      }
    },

    /* Called by drum.js; knockback and stun work in every encounter phase. */
    applyDrum: function (fromPos) {
      var p = this.el.object3D.position;
      this.dir.subVectors(p, fromPos); this.dir.y = 0;
      if (this.dir.lengthSq() < 0.001) this.dir.set(1, 0, 0);
      this.dir.normalize();
      p.addScaledVector(this.dir, 4.5);
      this.clampPosition(p);
      this.stunUntil = this.elapsed + 2600;
      this.setPhase('stalk');
      this.state = 'stunned';
      this.speed = 0;
      this.groundSpeed = 0;
      this.nextRoarAt = Math.max(this.nextRoarAt, this.elapsed + 5000);
      this.pickWaypoint();
    },

    clampPosition: function (p) {
      var radius = Math.sqrt(p.x * p.x + p.z * p.z);
      if (radius > 26) { p.x *= 26 / radius; p.z *= 26 / radius; }
    },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS || !this.cam || !this.rig) return;
      var dt = Math.min((dtMs || 0) / 1000, 0.05);
      var pos = this.el.object3D.position;
      if (this.melting) {
        this.groundSpeed = 0;
        this.speed = 0;
        pos.y -= dt * 0.7;
        var s = Math.max(0.05, this.el.object3D.scale.x - dt * 0.3);
        this.el.object3D.scale.setScalar(s);
        this.fade = Math.max(0, this.fade - dt / 3);
        this.fadingMeshes.forEach(function (entry) {
          entry.copies.forEach(function (mat, index) {
            mat.opacity = (Array.isArray(entry.original) ? entry.original[index] : entry.original).opacity * this.fade;
          }, this);
        }, this);
        if (!this.fade) {
          this.el.setAttribute('visible', false);
          this.melting = false;
        }
        return;
      }
      if (!MS.playing) { this.speed = 0; this.groundSpeed = 0; return; }
      if (MS.oil <= 0) {
        this.speed = this.groundSpeed = 0;
        MS.catchPlayer('oil-empty');
        return;
      }
      // Active simulation time prevents a tab-resume from skipping a warning.
      this.elapsed += dt * 1000;
      this.rig.object3D.getWorldPosition(this.playerPos);
      this.cam.object3D.getWorldPosition(this.camPos);
      this.dir.subVectors(pos, this.camPos); this.dir.y = 0;
      var dist = this.dir.length();
      MS.demonDistance = dist;
      this.dir.normalize();
      this.cam.object3D.getWorldQuaternion(this.q);
      this.fwd.set(0, 0, -1).applyQuaternion(this.q);
      this.fwd.y = 0; this.fwd.normalize();
      var stare = Math.max(0, this.fwd.dot(this.dir));
      MS.demonStare = stare;
      var lookedAt = stare > 0.86 && dist < 28;
      var lampOut = MS.oil <= 0;
      var pinned = lookedAt && !lampOut;
      var stunned = this.elapsed < this.stunUntil;
      this.unseenFor = lookedAt ? 0 : this.unseenFor + dt;
      if (lookedAt && !this.lookedLast) this.attentionUntil = this.elapsed + 1500;
      this.lookedLast = lookedAt;

      // A visible, audible wind-up always precedes a chase burst.
      if (!stunned) {
        if (lampOut && (this.phase === 'roam' || this.phase === 'lurk')) {
          this.setPhase('stalk');
        } else if (!lampOut && dist >= 26) {
          if (this.phase !== 'roam') this.setPhase('roam');
        } else if (this.phase === 'roam') {
          this.setPhase('lurk', 2200);
        } else if (this.phase === 'lurk' && this.elapsed >= this.phaseUntil) {
          this.setPhase('stalk');
        } else if (this.phase === 'roar' && this.elapsed >= this.phaseUntil) {
          this.setPhase('chase', 4000);
        } else if (this.phase === 'chase' && this.elapsed >= this.phaseUntil) {
          this.setPhase('stalk'); this.nextLurkAt = this.elapsed + 4500;
        } else if (this.phase === 'stalk') {
          if (this.elapsed >= this.nextRoarAt && (lampOut || this.unseenFor > 0.7) && dist < 20) {
            this.setPhase('roar', 1550);
          } else if (!lampOut && this.elapsed >= this.nextLurkAt && dist > 7) {
            this.setPhase('lurk', 2600);
            this.nextLurkAt = this.elapsed + 15000;
          }
        }
      }

      var oilFactor = MS.oil < 50 ? 1 + (0.5 - MS.oil / 100) * 0.7 : 1;
      var altarFactor = 1 - MS.altarsLit * 0.16;
      var target = this.phase === 'roam' ? this.waypoint : this.playerPos;
      var speed = this.phase === 'chase' ? this.data.chaseSpeed :
        this.phase === 'stalk' ? this.data.stalkSpeed :
        this.phase === 'roam' ? this.data.roamSpeed : 0;
      speed *= oilFactor * altarFactor * MS.difficultyMultiplier;
      if (pinned) speed *= 0.1;
      if (stunned) speed = 0;
      this.speed = speed;
      this.state = stunned ? 'stunned' :
        pinned && speed > 0 ? 'pinned' : this.phase;
      MS.demonState = this.state;

      var previousX = pos.x, previousZ = pos.z;
      if (this.phase === 'roam' && pos.distanceTo(this.waypoint) < 1.2) this.pickWaypoint();
      if (speed > 0) {
        this.dir.subVectors(target, pos); this.dir.y = 0;
        var remaining = this.dir.length();
        if (remaining > 0.0001) {
          this.dir.multiplyScalar(1 / remaining);
          pos.addScaledVector(this.dir, Math.min(speed * dt, remaining));
          this.clampPosition(pos);
        }
      }
      this.groundSpeed = dt > 0 ? Math.hypot(pos.x - previousX, pos.z - previousZ) / dt : 0;
      pos.y = 0; // footsteps stay grounded; the model supplies weighted gait.

      // Body follows slowly; an independent fast head turn notices the player.
      var faceTarget = dist < 16 ? this.playerPos : target;
      this.faceDir.subVectors(faceTarget, pos); this.faceDir.y = 0;
      if (this.faceDir.lengthSq() > 0.0001) {
        var desiredYaw = Math.atan2(this.faceDir.x, this.faceDir.z);
        var yaw = this.el.object3D.rotation.y;
        var turnRate = this.phase === 'chase' ? 4.5 : 1.7;
        // A lurking figure holds its silhouette until its head turns.
        if (this.state !== 'lurk' && this.state !== 'stunned') {
          yaw += angleDelta(desiredYaw, yaw) * (1 - Math.exp(-dt * turnRate));
          this.el.object3D.rotation.y = yaw;
        }
        var headTarget = (lookedAt || dist < 10 || this.elapsed < this.attentionUntil)
          ? Math.max(-0.85, Math.min(0.85, angleDelta(desiredYaw, yaw)))
          : Math.sin(this.elapsed * 0.00048) * 0.22;
        var headRate = this.elapsed < this.attentionUntil ? 19 : 4;
        this.headYaw += (headTarget - this.headYaw) * (1 - Math.exp(-dt * headRate));
      }

      if (dist < this.data.catchDistance && !stunned) {
        MS.catchPlayer('caught');
      }
    }
  });
})();
