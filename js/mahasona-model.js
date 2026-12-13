/* Reference-inspired horned Mahasona. All character movement and footfall
 * events remain independent of the player camera and gameplay entity. */
(function () {
  'use strict';
  var T = AFRAME.THREE;
  AFRAME.registerComponent('mahasona-model', {
    schema: { detailDistance: { default: 16 } },
    init: function () {
      var built=window.MSBuildMahasonaBody();
      this.model=built.model;this.maps=built.maps;this.materials=built.materials;
      this.rig=built.rig;this.eyes=built.eyes;this.skirt=built.skirt;this.baseY=built.baseY;
      this.el.setObject3D('mahasona',this.model);
      this.detailMeshes=[];
      this.model.traverse(function(o){if(o.name==='hair-flow-lines'||o.name==='hand-nails')this.detailMeshes.push(o);}.bind(this));
      this.phase=0;this.breath=0;this.roar=0;this.lodTimer=0;this.stepIndex=-1;this.wasMoving=false;
      this.cameraPosition=new T.Vector3();this.worldPosition=new T.Vector3();
      this.metrics={triangles:0,drawCalls:0,textures:Object.keys(this.maps).length};
      this.model.traverse(function(o){if(o.isMesh){this.metrics.drawCalls++;this.metrics.triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.getAttribute('position').count)/3;}}.bind(this));
      this.onReset=function(){this.phase=0;this.breath=0;this.roar=0;this.stepIndex=-1;this.wasMoving=false;this.rig.head.rotation.set(0,0,0);this.pose(0,0,'lurk',0);}.bind(this);
      window.addEventListener('ms-reset',this.onReset);
      this.pose(0,0,'lurk',0);
    },

    pose: function (dt, speed, state, attention) {
      var r = this.rig, running = state === 'chase', moving = speed > 0.15;
      this.breath += dt * (running ? 4.2 : 1.7);
      this.phase += dt * speed * (running ? 2.8 : 5.0);
      var contact = Math.floor(this.phase / Math.PI);
      // Footfalls follow the visible gait, not an unrelated audio timer.
      // An active GLB owns its own clip contacts, so the fallback stays silent.
      if (dt > 0 && moving && this.model.visible && window.MS && window.MS.playing &&
          (!this.wasMoving || contact !== this.stepIndex)) {
        window.dispatchEvent(new CustomEvent('ms-demon-step', {
          detail: { foot: contact % 2 ? 'right' : 'left', speed: speed, state: state }
        }));
      }
      this.stepIndex = contact; this.wasMoving = moving;
      var step = Math.sin(this.phase), opposite = Math.sin(this.phase + Math.PI);
      var stride = moving ? (running ? 0.78 : 0.29) : 0;
      var breathe = Math.sin(this.breath);
      this.roar += ((state === 'roar' ? 1 : 0) - this.roar) * Math.min(1, dt * 7);
      r.body.position.y = this.baseY + (moving ? Math.abs(Math.cos(this.phase)) * (running ? 0.04 : 0.016) : 0);
      r.chest.rotation.set((running ? 0.15 : 0.035) - this.roar * 0.13, step * stride * 0.08, moving ? step * 0.018 : 0);
      r.chest.scale.set(1 + breathe * 0.009, 1 + breathe * 0.004, 1 + breathe * 0.025);
      r.head.rotation.x = -0.05 + breathe * 0.022 - this.roar * 0.26;
      r.head.rotation.y += (attention - r.head.rotation.y) * Math.min(1, dt * 13);
      r.head.rotation.z = Math.sin(this.breath * 0.4) * 0.025;
      r.jaw.rotation.x = 0.005 + (breathe + 1) * 0.008 + this.roar * 0.57;
      r.armL.rotation.set(-step * stride * 0.75 - this.roar * 0.30, 0, -0.16 - this.roar * 0.16);
      r.armR.rotation.set(step * stride * 0.75 - this.roar * 0.30, 0, 0.16 + this.roar * 0.16);
      r.elbows[0].rotation.x = -0.16 - Math.max(0, opposite) * stride * 0.50;
      r.elbows[1].rotation.x = -0.16 - Math.max(0, step) * stride * 0.50;
      r.legL.rotation.x = step * stride; r.legR.rotation.x = -step * stride;
      r.knees[0].rotation.x = Math.max(0, -step) * stride * 1.5;
      r.knees[1].rotation.x = Math.max(0, step) * stride * 1.5;
      this.skirt.rotation.z = moving ? step * 0.025 : 0;
    },

    tick: function (time, dtMs) {
      if (!this.rig) return;
      var ai = this.el.components['sohon-ai'];
      var active = window.MS && window.MS.playing;
      var dt = Math.min((dtMs || 0) / 1000, 0.05);
      this.pose(dt, active && ai ? ai.speed : 0, active && ai ? ai.state : 'lurk', ai ? ai.headYaw : 0);
      // No pulsing/flashing eyes. Distant detail is hidden, eyes remain visible.
      this.lodTimer -= dt;
      if (this.lodTimer <= 0 && this.el.sceneEl.camera) {
        this.lodTimer = 0.25;
        this.el.sceneEl.camera.getWorldPosition(this.cameraPosition);
        this.el.object3D.getWorldPosition(this.worldPosition);
        var detailed = this.cameraPosition.distanceToSquared(this.worldPosition) < this.data.detailDistance * this.data.detailDistance;
        this.detailMeshes.forEach(function (mesh) { mesh.visible = detailed; });
      }
    },

    remove: function () {
      window.removeEventListener('ms-reset', this.onReset);
      this.el.removeObject3D('mahasona');
      if (this.model) this.model.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      Object.keys(this.materials || {}).forEach(function (k) { this.materials[k].dispose(); }.bind(this));
      Object.keys(this.maps || {}).forEach(function (k) { this.maps[k].dispose(); }.bind(this));
    }
  });
})();
