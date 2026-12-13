/*
 * indicators.js — far-distance glow markers so the player can find
 * the altars and oil pots through the fog (Game-design accessibility:
 * the cemetery is big and dark; objectives must be locatable).
 *
 * - `altar-glow` (on each .altar entity): a pulsing ember halo sprite
 *   + a faint vertical guide beam above the unlit altar. Hides the
 *   moment the altar is lit (the real flame takes over).
 * - `pot-glow` (on each .oil-pot entity): a smaller, faster sparkle.
 *   Hides on pickup, returns when the pot respawns.
 *
 * Sprites use the radial glow texture from textures.js with
 * fog:false + additive blending, so they read at long range without
 * looking like UI elements. Deliberately subtle: warm amber, slow
 * pulse, low opacity — wayfinding, not a beacon rave.
 */
(function () {
  'use strict';

  function makeGlowSprite(color, baseScale, opacity) {
    var tex = window.MSTextures && window.MSTextures.glow;
    if (!tex) return null;
    var mat = new AFRAME.THREE.SpriteMaterial({
      map: tex, color: color, transparent: true, opacity: opacity,
      blending: AFRAME.THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    var sp = new AFRAME.THREE.Sprite(mat);
    sp.scale.set(baseScale, baseScale, 1);
    sp.renderOrder = 5;
    return sp;
  }

  /* --- altar indicator: halo + guide beam, visible while unlit --- */
  AFRAME.registerComponent('altar-glow', {
    init: function () {
      this.t = Math.random() * 10;
      this.altar = null; // resolved lazily in tick (init order)
      this.sprite = makeGlowSprite(0xffc06a, 1.3, 0.8);
      if (this.sprite) {
        this.sprite.position.set(0, 2.35, 0);
        this.el.object3D.add(this.sprite);
      }
      // faint vertical beam rising from the lamp bowl
      var beamGeo = new AFRAME.THREE.CylinderGeometry(0.03, 0.1, 2.2, 10, 1, true);
      var beamMat = new AFRAME.THREE.MeshBasicMaterial({
        color: 0xffb45e, transparent: true, opacity: 0.1,
        blending: AFRAME.THREE.AdditiveBlending, depthWrite: false,
        fog: false, side: AFRAME.THREE.DoubleSide
      });
      this.beam = new AFRAME.THREE.Mesh(beamGeo, beamMat);
      this.beam.position.set(0, 2.25, 0);
      this.beam.renderOrder = 4;
      this.el.object3D.add(this.beam);
    },

    tick: function (time, dtMs) {
      var dt = Math.min(dtMs / 1000, 0.05);
      this.t += dt;
      if (!this.altar) this.altar = this.el.components['altar'];
      var lit = this.altar && this.altar.lit;
      if (this.sprite) this.sprite.visible = !lit;
      this.beam.visible = !lit;
      if (lit) return;
      var pulse = Math.sin(this.t * 2.2);
      if (this.sprite) {
        var s = 1.3 * (1 + pulse * 0.16);
        this.sprite.scale.set(s, s, 1);
        this.sprite.position.y = 2.35 + Math.sin(this.t * 1.3) * 0.08;
        this.sprite.material.opacity = 0.62 + pulse * 0.2;
      }
      this.beam.material.opacity = 0.09 + pulse * 0.035;
    }
  });

  /* --- oil pot indicator: small fast sparkle, follows pot availability --- */
  AFRAME.registerComponent('pot-glow', {
    init: function () {
      this.t = Math.random() * 10;
      this.pot = null;
      this.sprite = makeGlowSprite(0xffa64d, 0.55, 0.85);
      if (this.sprite) {
        this.sprite.position.set(0, 0.95, 0);
        this.el.object3D.add(this.sprite);
      }
    },

    tick: function (time, dtMs) {
      var dt = Math.min(dtMs / 1000, 0.05);
      this.t += dt;
      if (!this.pot) this.pot = this.el.components['oil-pot'];
      var available = !this.pot || this.pot.available;
      if (!this.sprite) return;
      this.sprite.visible = available;
      if (!available) return;
      var pulse = Math.sin(this.t * 3.1);
      var s = 0.55 * (1 + pulse * 0.22);
      this.sprite.scale.set(s, s, 1);
      this.sprite.position.y = 0.95 + Math.sin(this.t * 2.0) * 0.05;
      this.sprite.material.opacity = 0.65 + pulse * 0.25;
    }
  });
})();
