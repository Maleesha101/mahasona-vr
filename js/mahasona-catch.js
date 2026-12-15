/* First-person defeat sequence. The demon moves into view while the camera
 * stays at the catch position and a headset continues to track normally. */
(function () {
  'use strict';
  var T = AFRAME.THREE;
  var smoothstep = T.MathUtils.smoothstep;
  var duration = 1.8;

  AFRAME.registerComponent('mahasona-catch', {
    init: function () {
      this.player = document.getElementById('playerCam');
      this.lamp = document.getElementById('carried-lamp').object3D;
      this.eye = new T.Vector3();
      this.rotation = new T.Quaternion();
      this.forward = new T.Vector3();
      this.right = new T.Vector3();
      this.mouth = new T.Vector3();
      this.startPosition = new T.Vector3();
      this.targetPosition = new T.Vector3();
      this.fade = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({
        color: 0x000000, fog: false, depthTest: false, depthWrite: false, transparent: true
      }));
      this.fade.position.z = -0.18;
      this.fade.renderOrder = 900;
      this.light = new T.PointLight(0xffbc8f, 0, 4);
      this.light.position.set(-0.38, 0.28, 0);
      this.onReset = this.clear.bind(this);
      window.addEventListener('ms-reset', this.onReset);
    },

    start: function (onComplete) {
      var scene = this.el.sceneEl;
      this.character = this.el.components['mahasona-model'];
      if (!scene.camera || !this.character || !this.character.rig) {
        onComplete();
        return;
      }
      this.onComplete = onComplete;
      this.elapsed = 0;
      this.startPosition.copy(this.el.object3D.position);
      this.lampY = this.lamp.position.y;
      scene.camera.getWorldPosition(this.eye);
      scene.camera.getWorldQuaternion(this.rotation);
      this.forward.set(0, 0, -1).applyQuaternion(this.rotation);
      this.right.set(1, 0, 0).applyQuaternion(this.rotation);
      this.mouth.copy(this.el.object3D.position).sub(this.eye);
      this.entrySide = T.MathUtils.clamp(this.mouth.dot(this.right), -0.52, 0.52);
      this.el.object3D.rotation.y = Math.atan2(-this.forward.x, -this.forward.z);
      this.restoreLook = !scene.is('vr-mode') && this.player.getAttribute('look-controls').enabled;
      if (this.restoreLook) this.player.setAttribute('look-controls', 'enabled', false);
      scene.camera.add(this.fade, this.light);
      this.updateShot();
    },

    updateShot: function () {
      var time = this.elapsed;
      var reach = smoothstep(time, 0, 0.48);
      var grip = smoothstep(time, 0.25, 0.67);
      var pull = smoothstep(time, 0.45, 1.14);
      var firstBite = smoothstep(time, 0.32, 0.86) * (1 - smoothstep(time, 0.96, 1.12));
      var secondBite = 0.58 * smoothstep(time, 1.1, 1.27) * (1 - smoothstep(time, 1.3, 1.43));
      this.character.poseCatch(reach, grip, firstBite + secondBite);

      // Keep the mouth framed as the rig bends and the demon closes in.
      var demon = this.el.object3D;
      this.character.rig.head.localToWorld(this.mouth.set(0, -0.13, 0.28)).sub(demon.position);
      this.targetPosition.copy(this.eye)
        .addScaledVector(this.forward, T.MathUtils.lerp(1.36, 0.26, pull))
        .addScaledVector(this.right, this.entrySide * (1 - reach))
        .sub(this.mouth);
      demon.position.lerpVectors(this.startPosition, this.targetPosition, smoothstep(time, 0, 0.28));
      this.lamp.position.y = this.lampY - 0.88 * grip;
      this.light.intensity = T.MathUtils.lerp(1.6, 0.4, pull);
      this.fade.material.opacity = smoothstep(time, 1.04, 1.62);
    },

    tick: function (time, dtMs) {
      if (!this.onComplete) return;
      this.elapsed += Math.min((dtMs || 0) / 1000, 0.05);
      this.updateShot();
      if (this.elapsed >= duration) {
        var complete = this.onComplete;
        this.onComplete = null;
        this.light.removeFromParent();
        complete();
      }
    },

    clear: function () {
      this.onComplete = null;
      this.fade.removeFromParent();
      this.light.removeFromParent();
      if (this.lampY !== undefined) this.lamp.position.y = this.lampY;
      this.lampY = undefined;
      if (this.restoreLook) this.player.setAttribute('look-controls', 'enabled', true);
      this.restoreLook = false;
    },

    remove: function () {
      window.removeEventListener('ms-reset', this.onReset);
      var complete = this.onComplete;
      this.clear();
      this.fade.geometry.dispose();
      this.fade.material.dispose();
      if (complete) complete();
    }
  });
})();
