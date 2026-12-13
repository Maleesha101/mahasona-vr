/*
 * scenery.js — procedural scatter: gravestones, stone path slabs,
 * boundary trees, ground patches, grass tufts.
 *
 * A tiny seeded RNG keeps the layout identical on every load
 * (important for the altar positions / difficulty balance).
 *
 * SWAP POINT (M7): to replace the primitive gravestones/trees with
 * real models later, replace the builders below with <a-entity
 * gltf-model="..."> clones — colliders (data-collider="x,z,r") stay.
 */
(function () {
  'use strict';

  function mulberry(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function el(tag, attrs, parent) {
    var n = document.createElement(tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }

  AFRAME.registerComponent('scenery', {
    init: function () {
      var rand = mulberry(1379);
      var root = this.el;

      /* ---- stone path: ambalama (z=14) north through the banyan to z=-20 ---- */
      for (var z = 14; z >= -20; z -= 1.15) {
        var wobble = Math.sin(z * 0.35) * 0.5;
        el('a-box', {
          position: (wobble + (rand() - 0.5) * 0.3) + ' 0.04 ' + z,
          rotation: '0 ' + (rand() * 24 - 12) + ' 0',
          width: 1.5 + rand() * 0.4, height: 0.08, depth: 0.95,
          material: 'color:#5b5f5c; roughness:1'
        }, root);
      }
      // branch paths toward the NE / NW altars
      this.pathBranch(root, rand, 0, -6, 15, -11);
      this.pathBranch(root, rand, 0, -6, -15, -9);

      /* ---- gravestones ---- */
      var avoid = [
        { x: 0, z: 0, r: 4 }, { x: 0, z: 16, r: 5 },          // tree, ambalama
        { x: -15, z: -9, r: 3 }, { x: 15, z: -11, r: 3 }, { x: -2, z: -20, r: 3 } // altars
      ];
      var placed = 0, guard = 0;
      while (placed < 26 && guard++ < 400) {
        var x = (rand() - 0.5) * 52, gz = (rand() - 0.5) * 52;
        var rad = Math.sqrt(x * x + gz * gz);
        if (rad < 5 || rad > 26) continue;
        if (Math.abs(x - Math.sin(gz * 0.35) * 0.5) < 2.0 && gz > -21 && gz < 15) continue; // keep path clear
        var ok = true;
        for (var a = 0; a < avoid.length; a++) {
          var dx = x - avoid[a].x, dz = gz - avoid[a].z;
          if (dx * dx + dz * dz < avoid[a].r * avoid[a].r) { ok = false; break; }
        }
        if (!ok) continue;
        var h = 0.9 + rand() * 0.5;
        var g = el('a-entity', {
          position: x + ' 0 ' + gz,
          rotation: '0 ' + (rand() * 360) + ' ' + (rand() * 10 - 5)
        }, root);
        el('a-box', {
          position: '0 ' + (h / 2) + ' 0',
          width: 0.75, height: h, depth: 0.16,
          material: 'color:#6d7276; roughness:0.95'
        }, g);
        el('a-cylinder', { // rounded top
          position: '0 ' + h + ' 0', rotation: '0 0 90',
          radius: 0.375, height: 0.16, segments: 12,
          material: 'color:#6d7276; roughness:0.95'
        }, g);
        el('a-box', { // plinth
          position: '0 0.08 0', width: 1.0, height: 0.16, depth: 0.5,
          material: 'color:#555a5e; roughness:1'
        }, g);
        g.setAttribute('data-collider', x.toFixed(2) + ',' + gz.toFixed(2) + ',0.55');
        placed++;
      }

      /* ---- boundary trees: dark silhouettes ringing the cemetery ---- */
      for (var i = 0; i < 22; i++) {
        var ang = (i / 22) * Math.PI * 2 + rand() * 0.2;
        var rr = 30 + rand() * 3;
        var tx = Math.cos(ang) * rr, tz = Math.sin(ang) * rr;
        var tree = el('a-entity', { position: tx + ' 0 ' + tz }, root);
        el('a-cylinder', {
          position: '0 2.5 0',
          geometry: 'primitive: cylinder; radiusTop: 0.5; radiusBottom: 0.85; height: 5',
          material: 'color:#241a12; roughness:1'
        }, tree);
        el('a-sphere', {
          position: '0 6 0', radius: 2.6 + rand(),
          scale: '1 0.88 1',
          material: 'color:#101f13; roughness:1'
        }, tree);
      }

      /* ---- ground patches + grass tufts (cheap detail, no textures) ---- */
      for (var p = 0; p < 30; p++) {
        var px = (rand() - 0.5) * 56, pz = (rand() - 0.5) * 56;
        if (Math.sqrt(px * px + pz * pz) > 29) continue;
        el('a-circle', {
          position: px + ' 0.015 ' + pz, rotation: '-90 0 0',
          radius: 0.8 + rand() * 1.6,
          material: 'color:#141d10; roughness:1'
        }, root);
      }
      for (var t2 = 0; t2 < 60; t2++) {
        var gx = (rand() - 0.5) * 54, gz2 = (rand() - 0.5) * 54;
        if (Math.sqrt(gx * gx + gz2 * gz2) > 28) continue;
        el('a-cylinder', { // tapered cone tuft (a-cone ignores `radius`)
          position: gx + ' 0.22 ' + gz2,
          geometry: 'primitive: cylinder; radiusTop: 0.01; radiusBottom: 0.16; height: 0.45; radialSegments: 5',
          material: 'color:#1d2f1a; roughness:1'
        }, root);
      }
    },

    pathBranch: function (root, rand, x0, z0, x1, z1) {
      var steps = 12;
      for (var i = 0; i <= steps; i++) {
        var t = i / steps;
        el('a-box', {
          position: (x0 + (x1 - x0) * t + (rand() - 0.5) * 0.3) + ' 0.04 ' + (z0 + (z1 - z0) * t),
          rotation: '0 ' + (rand() * 24 - 12) + ' 0',
          width: 1.3, height: 0.08, depth: 0.9,
          material: 'color:#54585a; roughness:1'
        }, root);
      }
    }
  });
})();
