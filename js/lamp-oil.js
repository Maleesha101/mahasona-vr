/*
 * lamp-oil.js — the player's carried oil lamp.
 *
 * - Oil drains over time (a full lamp lasts about 83 seconds).
 * - Standing < 4 m from the ambalama bench refills slowly.
 * - Clay oil pots (class .oil-pot) give a one-shot top-up and then
 *   respawn after a delay (component `oil-pot` below).
 * - Light intensity and panel glow follow the oil level and go out at zero.
 *   Refill before it empties: zero oil starts Mahasona's fatal attack.
 *   The HUD bar lives in ui.js.
 */
(function () {
  'use strict';

  var DRAIN_PER_SEC = 1.2;
  var REFILL_PER_SEC = 22;    // at the ambalama
  var POT_OIL = 45;           // per clay pot
  var POT_RESPAWN_S = 45;

  AFRAME.registerComponent('lamp-oil', {
    init: function () {
      this.light = this.el.querySelector('#lamp-light');
      this.lantern = this.el.querySelector('[lantern-model]');
      this.hand = this.el.querySelector('[player-lantern-hand]');
      this.rig = document.getElementById('playerRig');
      this.ambalama = new AFRAME.THREE.Vector3(0, 0, 16);
      this.pos = new AFRAME.THREE.Vector3();
      this.flickerT = Math.random() * 10;

      var self = this;
      this.onReset = function () { window.MS.oil = 100; };
      window.addEventListener('ms-reset', this.onReset);
    },

    remove: function () { window.removeEventListener('ms-reset', this.onReset); },

    tick: function (time, dtMs) {
      var MS = window.MS;
      if (!MS) return;
      var dt = Math.min(dtMs / 1000, 0.05);
      this.flickerT += dt;

      if (MS.playing) {
        MS.oil = Math.max(0, MS.oil - DRAIN_PER_SEC * dt);

        // Ambalama refill zone.
        if (this.rig) {
          this.rig.object3D.getWorldPosition(this.pos);
          if (this.pos.distanceTo(this.ambalama) < 4.2 && MS.oil < 100) {
            MS.oil = Math.min(100, MS.oil + REFILL_PER_SEC * dt);
          }
        }
      }

      // Slow, low-amplitude flame drift. No rapid fear-driven flashing.
      // A-Frame's physical point-light falloff needs enough output to reveal
      // skin/fur at encounter distance; the cemetery beyond stays unlit.
      var level = MS.oil / 100;
      var nervous = 0.025 + (1 - level) * 0.06 + (MS.fear || 0) * 0.025;
      var flick = 1 - nervous * (0.5 + 0.5 * Math.sin(this.flickerT * 2.1) *
        Math.sin(this.flickerT * 0.7));
      var glow = level > 0 ? (0.025 + 0.975 * level) * flick : 0;

      if (this.light) this.light.setAttribute('light', 'intensity', 18 * glow);
      var model = this.lantern && this.lantern.components['lantern-model'];
      if (model) model.setGlow(glow);
      var hand = this.hand && this.hand.components['player-lantern-hand'];
      if (hand) hand.setGlow(glow);
      // Extinguish every light surface before the attack starts. Refill at
      // the hut above can prevent depletion; a started attack is irreversible.
      if (MS.playing && MS.oil <= 0) MS.catchPlayer('oil-empty');
    },

    /* Called by oil-pot when the player walks over a pot. */
    addOil: function (n) {
      var MS = window.MS;
      if (MS.over) return false;
      MS.oil = Math.min(100, MS.oil + n);
      return true;
    }
  });

  /* --- clay oil pot pickup ------------------------------------------- */
  AFRAME.registerComponent('oil-pot', {
    init: function () {
      this.rig = document.getElementById('playerRig');
      this.pos = new AFRAME.THREE.Vector3();
      this.myPos = new AFRAME.THREE.Vector3();
      this.available = true;
      this.respawnAt = 0;
      this.el.object3D.getWorldPosition(this.myPos);
    },

    tick: function (time) {
      var MS = window.MS;
      if (!MS) return;

      if (!this.available && MS.playing && time > this.respawnAt) {
        this.available = true;
        this.el.setAttribute('visible', 'true');
      }
      if (!this.available || !MS.playing) return;

      this.rig.object3D.getWorldPosition(this.pos);
      if (this.pos.distanceTo(this.myPos) < 1.4) {
        var lamp = document.querySelector('[lamp-oil]');
        if (lamp) lamp.components['lamp-oil'].addOil(POT_OIL);
        this.available = false;
        this.respawnAt = time + POT_RESPAWN_S * 1000;
        this.el.setAttribute('visible', 'false');
        MS.emit('ms-toast', { text: '+ lamp oil' });
      }
    }
  });
})();
