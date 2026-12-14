/* Reference-inspired horned Mahasona. All character movement and footfall
 * events remain independent of the player camera and gameplay entity. */
(function () {
  'use strict';
  var T = AFRAME.THREE;
  function smooth(value) {
    value = Math.max(0, Math.min(1, value));
    return value * value * (3 - 2 * value);
  }
  function pulse(value, start, peak, end) {
    return value <= peak ? smooth((value - start) / (peak - start)) :
      1 - smooth((value - peak) / (end - peak));
  }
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
      this.handClock=0;this.handReach=0;this.handGrip=.16;this.handSpread=.025;
      this.fatalPoseActive=false;this.fatalProgress=0;this.fatalPhase='none';
      this.cameraPosition=new T.Vector3();this.worldPosition=new T.Vector3();
      this.metrics={triangles:0,drawCalls:0,textures:Object.keys(this.maps).length};
      this.model.traverse(function(o){if(o.isMesh){this.metrics.drawCalls++;this.metrics.triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.getAttribute('position').count)/3;}}.bind(this));
      this.onReset=function(){this.phase=0;this.breath=0;this.roar=0;this.stepIndex=-1;this.wasMoving=false;this.handClock=0;this.handReach=0;this.handGrip=.16;this.handSpread=.025;this.fatalPoseActive=false;this.fatalProgress=0;this.fatalPhase='none';this.rig.head.rotation.set(0,0,0);this.rig.jaw.rotation.set(0,0,0);this.pose(0,0,'lurk',0);}.bind(this);
      window.addEventListener('ms-reset',this.onReset);
      this.pose(0,0,'lurk',0);
    },

    animateHands: function (dt, speed, state, step, breathe) {
      var r=this.rig,moving=speed>.15;
      this.handClock+=dt;
      var reach=state==='chase'?1:state==='roar'?.65:state==='pinned'?.4:0;
      var grip=state==='chase'?.62:state==='pinned'?.4:state==='roar'?.08:state==='stunned'?.04:moving?.25:.16;
      var spread=state==='roar'?.16:state==='chase'?.065:.025;
      var blend=1-Math.exp(-Math.max(0,dt)*7);
      this.handReach+=(reach-this.handReach)*blend;
      this.handGrip+=(grip-this.handGrip)*blend;
      this.handSpread+=(spread-this.handSpread)*blend;
      for(var side=0;side<2;side++) {
        var sign=side===0?-1:1,phase=this.handClock*.9+side*.85;
        var drift=state==='stunned'?0:Math.sin(phase)*.035;
        r.hands[side].rotation.set(.045+drift+breathe*.012-this.handReach*.18+(state==='stunned'?.16:0),
          sign*(.05+this.handReach*.12+drift*.4),sign*(.035+drift*.4)+(moving?step*sign*.045:0));
        for(var finger=0;finger<4;finger++) {
          var wave=state==='stunned'?0:Math.sin(this.handClock*1.35+finger*.78+side*.9)*.075;
          var curl=this.handGrip+wave+(moving?Math.sin(this.phase+finger*.25+side*Math.PI)*.035:0);
          r.fingers[side][finger].rotation.set(-curl,0,(finger-1.5)*this.handSpread);
          r.fingerTips[side][finger].rotation.set(-curl*.65,0,0);
        }
        r.thumbs[side].rotation.set(-this.handGrip*.3,sign*(.05+this.handGrip*.55),sign*(-.06-this.handGrip*.2));
        r.thumbTips[side].rotation.set(-this.handGrip*.25,0,-sign*this.handGrip*.25);
      }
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
      this.animateHands(dt,speed,state,step,breathe);
      r.armL.rotation.set(-step * stride * 0.75 - this.roar * 0.30 - this.handReach*.55, 0, -0.16 - this.roar * 0.16);
      r.armR.rotation.set(step * stride * 0.75 - this.roar * 0.30 - this.handReach*.55, 0, 0.16 + this.roar * 0.16);
      r.elbows[0].rotation.x = -0.16 - Math.max(0, opposite) * stride * 0.50-this.handReach*.3;
      r.elbows[1].rotation.x = -0.16 - Math.max(0, step) * stride * 0.50-this.handReach*.3;
      r.legL.rotation.x = step * stride; r.legR.rotation.x = -step * stride;
      r.knees[0].rotation.x = Math.max(0, -step) * stride * 1.5;
      r.knees[1].rotation.x = Math.max(0, step) * stride * 1.5;
      this.skirt.rotation.z = moving ? step * 0.025 : 0;
    },

    // A captured player stays in place. The creature reaches, closes its
    // fingers, draws its hands toward its mouth and makes two visible bites.
    // Only existing rig joints move; there are no camera or geometry changes.
    poseFatal: function (progress) {
      var p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
      var r = this.rig;
      var reach = smooth(p / 0.30);
      var grasp = smooth((p - 0.18) / 0.24);
      var pull = smooth((p - 0.35) / 0.24);
      var firstBite = pulse(p, 0.35, 0.48, 0.59);
      var secondBite = pulse(p, 0.61, 0.72, 0.84);
      var mouthOpen = Math.max(firstBite, secondBite);
      var closing = pulse(p, 0.48, 0.59, 0.65) + pulse(p, 0.72, 0.84, 0.90);
      var swallow = p > 0.84 ? Math.sin(smooth((p - 0.84) / 0.16) * Math.PI) : 0;
      this.fatalPoseActive = true;
      this.fatalProgress = p;
      this.fatalPhase = p < 0.175 ? 'approach' : p < 0.42 ? 'grab' : p < 0.84 ? 'bite' : 'swallow';
      this.roar = 0; this.stepIndex = -1; this.wasMoving = false;
      this.handReach = reach; this.handGrip = 0.12 + grasp * 0.78; this.handSpread = 0.10 * (1 - grasp) + 0.025;
      r.body.position.y = this.baseY - 0.10 * reach - 0.018 * closing;
      r.chest.rotation.set(0.035 + 0.18 * reach + 0.06 * closing,
        Math.sin(p * Math.PI * 4) * 0.025 * grasp, 0);
      r.chest.scale.set(1 + swallow * 0.01, 1 - closing * 0.008, 1 + swallow * 0.025);
      r.head.rotation.set(-0.05 + 0.24 * reach - 0.10 * mouthOpen + 0.065 * closing,
        Math.sin(p * Math.PI * 4) * 0.035 * grasp,
        Math.sin(p * Math.PI * 6) * 0.025 * grasp);
      r.jaw.rotation.set(0.018 + mouthOpen * 0.79 + swallow * 0.055, 0, 0);
      var shoulder = -0.10 - reach * 0.65 + pull * 0.45;
      var elbow = -0.13 - reach * 0.10 - pull * 1.35;
      r.armL.rotation.set(shoulder, grasp * 0.12, -0.16 - (1 - grasp) * 0.10);
      r.armR.rotation.set(shoulder, -grasp * 0.12, 0.16 + (1 - grasp) * 0.10);
      for (var side = 0; side < 2; side++) {
        var sign = side === 0 ? -1 : 1;
        r.elbows[side].rotation.x = elbow;
        r.hands[side].rotation.set(-0.10 - grasp * 0.14, sign * grasp * 0.15, sign * 0.04);
        for (var finger = 0; finger < 4; finger++) {
          var curl = this.handGrip + Math.sin(p * Math.PI * 2 + finger * 0.4) * 0.025 * grasp;
          r.fingers[side][finger].rotation.set(-curl, 0, (finger - 1.5) * this.handSpread);
          r.fingerTips[side][finger].rotation.set(-curl * 0.72, 0, 0);
        }
        r.thumbs[side].rotation.set(-this.handGrip * 0.3,
          sign * (0.05 + this.handGrip * 0.55), sign * (-0.06 - this.handGrip * 0.2));
        r.thumbTips[side].rotation.set(-this.handGrip * 0.25, 0, -sign * this.handGrip * 0.25);
      }
      r.legL.rotation.x = 0.06 * reach; r.legR.rotation.x = -0.035 * reach;
      r.knees[0].rotation.x = 0.11 * reach; r.knees[1].rotation.x = 0.09 * reach;
      this.skirt.rotation.z = 0;
    },

    tick: function (time, dtMs) {
      if (!this.rig) return;
      var ai = this.el.components['sohon-ai'];
      var MS = window.MS;
      var active = MS && MS.playing;
      var dt = Math.min((dtMs || 0) / 1000, 0.05);
      if (MS && (MS.caught || (MS.over && !MS.won && this.fatalPoseActive))) {
        this.poseFatal(MS.caught ? MS.attackProgress : 1);
      } else {
        this.fatalPoseActive = false;
        this.pose(dt, active && ai ? ai.speed : 0, active && ai ? ai.state : 'lurk', ai ? ai.headYaw : 0);
      }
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
      if (this.model) this.model.traverse(function (o) { if (o.skeleton) o.skeleton.dispose(); if (o.geometry) o.geometry.dispose(); });
      Object.keys(this.materials || {}).forEach(function (k) { this.materials[k].dispose(); }.bind(this));
      Object.keys(this.maps || {}).forEach(function (k) { this.maps[k].dispose(); }.bind(this));
    }
  });
})();
