/* Optional artist-authored GLB adapter. Add mahasona-gltf="src: ..." to #sohon.
 * Original procedural character stays visible until a usable GLB has loaded.
 * Clips must be in-place, +Z forward, with names documented in MAHASONA-ASSETS.
 */
(function () {
  'use strict';
  AFRAME.registerComponent('mahasona-gltf', {
    schema: { src: { type: 'string', default: '' }, height: { default: 2.5 } },

    init: function () {
      this.actions = {};
      this.current = null;
      this.stepContact = -1; this.wasMoving = false;
      this.onLoaded = this.loadModel.bind(this);
      this.onError = this.restoreFallback.bind(this);
      this.onReset = function () {
        if (this.mixer) { this.mixer.stopAllAction(); this.mixer.setTime(0); this.current = null; }
        this.stepContact = -1; this.wasMoving = false;
      }.bind(this);
      this.el.addEventListener('model-loaded', this.onLoaded);
      this.el.addEventListener('model-error', this.onError);
      window.addEventListener('ms-reset', this.onReset);
    },

    update: function (old) {
      if (old.src !== this.data.src) {
        this.restoreFallback();
        if (this.data.src) this.el.setAttribute('gltf-model', this.data.src);
        else this.el.removeAttribute('gltf-model');
      }
    },

    loadModel: function (event) {
      var T = AFRAME.THREE, model = event.detail.model;
      this.restoreFallback();
      // Measure in the model's local space, independent of #sohon's location.
      var parent = model.parent;
      if (parent) parent.remove(model);
      model.updateMatrixWorld(true);
      var box = new T.Box3().setFromObject(model), size = new T.Vector3();
      box.getSize(size);
      if (parent) parent.add(model);
      if (!Number.isFinite(size.y) || size.y < 0.001) return;
      var factor = this.data.height / size.y;
      model.scale.multiplyScalar(factor);
      model.position.multiplyScalar(factor);
      model.position.x -= (box.min.x + box.max.x) * 0.5 * factor;
      model.position.y -= box.min.y * factor;
      model.position.z -= (box.min.z + box.max.z) * 0.5 * factor;
      model.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.model = model;
      this.mixer = new T.AnimationMixer(model);
      (model.animations || []).forEach(function (clip) {
        this.actions[clip.name.toLowerCase()] = this.mixer.clipAction(clip);
      }.bind(this));
      var fallback = this.el.components['mahasona-model'];
      if (fallback && fallback.model) fallback.model.visible = false;
    },

    restoreFallback: function () {
      if (this.mixer) { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); }
      this.mixer = null; this.model = null; this.current = null; this.actions = {};
      this.stepContact = -1; this.wasMoving = false;
      var fallback = this.el.components['mahasona-model'];
      if (fallback && fallback.model) fallback.model.visible = true;
    },

    tick: function (time, dtMs) {
      if (!this.mixer) return;
      // The catch choreography uses the procedural hand, head and jaw rig.
      var catching = window.MS && window.MS.catching;
      var fallback = this.el.components['mahasona-model'];
      this.model.visible = !catching;
      if (fallback && fallback.model) fallback.model.visible = !!catching;
      if (catching) return;
      var ai = this.el.components['sohon-ai'];
      var active = window.MS && window.MS.playing;
      var state = ai && active ? ai.state : 'lurk';
      var clip = state === 'chase' ? 'run' : state === 'roar' ? 'roar' :
        state === 'stunned' ? 'stagger' : state === 'stalk' || state === 'roam' ? 'walk' : 'idle';
      var next = this.actions[clip] || this.actions.idle;
      if (next && next !== this.current) {
        next.reset().setEffectiveWeight(1).play();
        if (this.current) next.crossFadeFrom(this.current, 0.18, false);
        this.current = next;
      }
      if (this.current) {
        this.current.timeScale = clip === 'walk' ? Math.max(0.2, ai.speed / 0.9) :
          clip === 'run' ? Math.max(0.2, ai.speed / 3.55) : 1;
      }
      this.mixer.update(Math.min((dtMs || 0) / 1000, 0.05));
      var moving = active && ai && ai.speed > 0.15 && (clip === 'walk' || clip === 'run') &&
        this.current && this.current === this.actions[clip];
      if (moving) {
        var duration = this.current.getClip().duration;
        var contact = Math.floor(this.current.time / Math.max(0.05, duration * 0.5));
        if (!this.wasMoving || contact !== this.stepContact) {
          window.dispatchEvent(new CustomEvent('ms-demon-step', {
            detail: { foot: contact % 2 ? 'right' : 'left', speed: ai.speed, state: state }
          }));
        }
        this.stepContact = contact;
      }
      this.wasMoving = !!moving;
    },

    remove: function () {
      this.el.removeEventListener('model-loaded', this.onLoaded);
      this.el.removeEventListener('model-error', this.onError);
      window.removeEventListener('ms-reset', this.onReset);
      this.restoreFallback();
      this.el.removeAttribute('gltf-model');
    }
  });
})();
