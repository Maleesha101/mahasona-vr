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
        if (rand() < 0.55) { // pebble edging along the path
          el('a-box', {
            position: (wobble + (rand() < 0.5 ? -1.05 : 1.05) + (rand() - 0.5) * 0.3) + ' 0.07 ' + (z + (rand() - 0.5) * 0.7),
            rotation: '0 ' + (rand() * 360) + ' 0',
            width: 0.22 + rand() * 0.2, height: 0.14, depth: 0.18 + rand() * 0.15,
            class: 'tex-stone',
            material: 'color:#ffffff; roughness:1'
          }, root);
        }
      }
      // branch paths toward the NE / NW altars
      this.pathBranch(root, rand, 0, -6, 15, -11);
      this.pathBranch(root, rand, 0, -6, -15, -9);

      /* ---- organized burial plots: ledger graves in neat rows ---- */
      // (reference-style: kerbed ledger slabs, headstone at the north end,
      //  rows either side of the central path, clear of altars/trees/pots)
      var clearSpots = [
        { x: -15, z: -9, r: 3.6 }, { x: 15, z: -11, r: 3.6 }, { x: -2, z: -20, r: 3.4 }, // altars
        { x: 7.5, z: -17.5, r: 3.2 },                                                     // obelisk monument
        { x: 8, z: 4, r: 2 }, { x: -9, z: 6, r: 2 }, { x: 11, z: -16, r: 2 },             // oil pots
        { x: -20.5, z: -4, r: 2.4 }, { x: 20.5, z: -7, r: 2.4 },                          // bare trees
        { x: -19, z: -18, r: 2.4 }, { x: 19.5, z: -19, r: 2.4 }
      ];
      function segDist(px, pz, x0, z0, x1, z1) {
        var dx = x1 - x0, dz = z1 - z0;
        var t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / (dx * dx + dz * dz)));
        var ex = px - (x0 + dx * t), ez = pz - (z0 + dz * t);
        return Math.sqrt(ex * ex + ez * ez);
      }
      function plotClear(x, z) {
        if (Math.sqrt(x * x + z * z) < 5) return false;                    // banyan
        for (var i = 0; i < clearSpots.length; i++) {
          var c = clearSpots[i], dx = x - c.x, dz = z - c.z;
          if (dx * dx + dz * dz < c.r * c.r) return false;
        }
        if (segDist(x, z, 0, -6, 15, -11) < 1.7) return false;             // branch paths
        if (segDist(x, z, 0, -6, -15, -9) < 1.7) return false;
        return true;
      }

      function gravePlot(x, z) {
        var g = el('a-entity', {
          position: x + ' 0 ' + z,
          rotation: '0 ' + (rand() * 5 - 2.5) + ' 0'
        }, root);
        var gr = Math.round(165 + rand() * 70);
        var col = 'color:rgb(' + gr + ',' + gr + ',' + (gr + 5) + '); roughness:0.95';
        // kerb surround + ledger slab (slightly sloped, like the reference)
        el('a-box', {
          class: 'tex-stone', position: '0 0.08 0',
          width: 1.9, height: 0.16, depth: 3.0,
          material: 'color:#8f9599; roughness:1'
        }, g);
        el('a-box', {
          class: 'tex-stone', position: '0 0.21 0.05',
          rotation: (rand() * 3 - 1.5) + ' 0 0',
          width: 1.5, height: 0.13, depth: 2.6,
          material: col
        }, g);
        // headstone at the north end — four variants
        var v = rand();
        if (v < 0.42) { // rounded-top upright
          var h = 0.95 + rand() * 0.45;
          var hg = el('a-entity', { position: '0 0 -1.62', rotation: '-4 0 ' + (rand() * 4 - 2) }, g);
          el('a-box', {
            class: 'tex-stone', position: '0 ' + (h / 2) + ' 0',
            width: 0.75, height: h, depth: 0.16, material: col
          }, hg);
          el('a-cylinder', {
            class: 'tex-stone', position: '0 ' + h + ' 0', rotation: '0 0 90',
            radius: 0.375, height: 0.16, segments: 12, material: col
          }, hg);
          el('a-box', {
            class: 'tex-stone', position: '0 0.09 0.05', width: 1.0, height: 0.18, depth: 0.5, material: col
          }, hg);
        } else if (v < 0.72) { // cross headstone on a stepped base
          var cg = el('a-entity', { position: '0 0 -1.62', rotation: '-3 0 ' + (rand() * 4 - 2) }, g);
          el('a-box', {
            class: 'tex-stone', position: '0 0.1 0', width: 0.62, height: 0.2, depth: 0.4, material: col
          }, cg);
          el('a-box', {
            class: 'tex-stone', position: '0 0.72 0', width: 0.17, height: 1.15, depth: 0.13, material: col
          }, cg);
          el('a-box', {
            class: 'tex-stone', position: '0 0.98 0', width: 0.66, height: 0.15, depth: 0.13, material: col
          }, cg);
        } else if (v < 0.86) { // small obelisk on stepped base
          var og = el('a-entity', { position: '0 0 -1.62' }, g);
          el('a-box', {
            class: 'tex-stone', position: '0 0.09 0', width: 0.66, height: 0.18, depth: 0.66, material: col
          }, og);
          el('a-box', {
            class: 'tex-stone', position: '0 0.26 0', width: 0.48, height: 0.16, depth: 0.48, material: col
          }, og);
          el('a-cylinder', {
            class: 'tex-stone', position: '0 0.85 0', rotation: '0 45 0',
            geometry: 'primitive: cylinder; radiusTop: 0.07; radiusBottom: 0.17; height: 1.0; segments: 4',
            material: col
          }, og);
          el('a-cone', {
            class: 'tex-stone', position: '0 1.45 0', rotation: '0 45 0',
            geometry: 'primitive: cone; radiusBottom: 0.11; radiusTop: 0.01; height: 0.22; radialSegments: 4',
            material: col
          }, og);
        } // else: flat ledger only (weathered away)
        if (rand() < 0.5) { // moss on the ledge
          el('a-sphere', {
            position: ((rand() - 0.5) * 0.9) + ' 0.3 ' + ((rand() - 0.5) * 1.6),
            scale: '0.4 0.08 0.3',
            material: 'color:#2c4a26; roughness:1'
          }, g);
        }
        if (rand() < 0.18) { // clay offering pot by the headstone
          el('a-sphere', {
            position: '0.68 0.14 -1.35', scale: '1 0.8 1', radius: 0.17,
            material: 'color:#8a5a33; roughness:0.9'
          }, g);
          el('a-cylinder', {
            position: '0.68 0.3 -1.35', radius: 0.08, height: 0.1,
            material: 'color:#75502e; roughness:0.9'
          }, g);
        }
        if (rand() < 0.16) { // pumpkin left by the grave (reference detail)
          var pk = el('a-entity', { position: '-0.95 0 -1.3', rotation: '0 ' + (rand() * 360) + ' 0' }, g);
          el('a-sphere', {
            position: '0 0.2 0', scale: '1 0.82 1', radius: 0.24,
            material: 'color:#c96a1e; roughness:0.7'
          }, pk);
          el('a-cylinder', {
            position: '0 0.42 0', radius: 0.035, height: 0.12,
            material: 'color:#4a5a2a; roughness:1'
          }, pk);
        }
        if (rand() < 0.28) { // marigold dots on the ledger
          for (var mf = 0; mf < 3; mf++) {
            el('a-sphere', {
              position: ((rand() - 0.5) * 0.9) + ' 0.3 ' + (-0.9 + rand() * 1.6),
              radius: 0.045,
              material: 'color:' + (rand() < 0.5 ? '#e8941e' : '#f2c94c') + '; roughness:0.8'
            }, g);
          }
        }
        g.setAttribute('data-collider', x.toFixed(2) + ',' + z.toFixed(2) + ',1.05');
      }

      var plotCols = [4.6, 8.2, 11.8, 15.4, 19.0];
      plotCols.forEach(function (cx) {
        [-cx, cx].forEach(function (x) {
          for (var rz = 8.5; rz >= -21; rz -= 3.6) {
            if (rand() < 0.14) continue; // a few empty plots, as in old yards
            var px = x + (rand() - 0.5) * 0.3, pz = rz + (rand() - 0.5) * 0.3;
            if (!plotClear(px, pz)) continue;
            gravePlot(px, pz);
          }
        });
      });

      /* ---- iron fence perimeter: rail rings + spear posts + gate pillars ---- */
      var fenceR = 27.5;
      [1.45, 0.9].forEach(function (hh) {
        el('a-torus', {
          position: '0 ' + hh + ' 0', rotation: '90 0 0',
          radius: fenceR, tube: 0.03,
          material: 'color:#23262b; roughness:0.6; metalness:0.6'
        }, root);
      });
      var postCount = 36;
      for (var fp = 0; fp < postCount; fp++) {
        var fa = (fp / postCount) * Math.PI * 2;
        var fx = (Math.cos(fa) * fenceR).toFixed(2), fz = (Math.sin(fa) * fenceR).toFixed(2);
        el('a-cylinder', {
          position: fx + ' 0.8 ' + fz, radius: 0.04, height: 1.6,
          material: 'color:#23262b; roughness:0.6; metalness:0.6'
        }, root);
        el('a-cone', {
          position: fx + ' 1.72 ' + fz,
          geometry: 'primitive: cone; radiusBottom: 0.07; radiusTop: 0.01; height: 0.22; radialSegments: 6',
          material: 'color:#23262b; roughness:0.6; metalness:0.6'
        }, root);
      }
      [-1.3, 1.3].forEach(function (gx) { // gate pillars at the south path
        el('a-box', {
          class: 'tex-stone', position: gx + ' 0.9 27.2',
          width: 0.55, height: 1.8, depth: 0.55,
          material: 'color:#8f9599; roughness:1'
        }, root);
        el('a-sphere', {
          class: 'tex-stone', position: gx + ' 1.98 27.2', radius: 0.2,
          material: 'color:#9aa0a4; roughness:1'
        }, root);
      });

      /* ---- bare twisted trees: leafless silhouettes (reference) ---- */
      function bareTree(x, z, s) {
        var t = el('a-entity', {
          class: 'cemetery-tree',
          position: x + ' 0 ' + z, scale: s + ' ' + s + ' ' + s,
          rotation: '0 ' + (rand() * 360) + ' 0'
        }, root);
        var barkMat = 'color:#8a8078; roughness:1';
        el('a-cylinder', { // gnarled trunk, leaning
          class: 'tex-bark', position: '0 2.2 0', rotation: '0 0 6',
          geometry: 'primitive: cylinder; radiusTop: 0.22; radiusBottom: 0.5; height: 4.4',
          material: barkMat
        }, t);
        // main limbs reaching up/out, then bare twigs
        var limbs = [
          [1.25, 4.7, 0.3, -48, 3.0], [-1.15, 4.9, -0.2, 52, 2.7],
          [0.4, 5.3, 1.1, -28, 2.3], [-0.5, 5.1, -1.15, 36, 2.1],
          [0.1, 5.5, -0.4, 10, 2.6]
        ];
        limbs.forEach(function (b) {
          el('a-cylinder', {
            class: 'tex-bark', position: b[0] + ' ' + b[1] + ' ' + b[2],
            rotation: '0 0 ' + b[3],
            geometry: 'primitive: cylinder; radiusTop: 0.045; radiusBottom: 0.13; height: ' + b[4],
            material: barkMat
          }, t);
        });
        var twigs = [
          [2.2, 5.9, 0.5, -70], [-2.0, 6.0, -0.4, 68], [0.9, 6.4, 1.6, -40],
          [-1.0, 6.2, -1.7, 44], [0.3, 6.8, -0.5, -12], [1.6, 6.1, -1.2, -58]
        ];
        twigs.forEach(function (tw) {
          el('a-cylinder', {
            class: 'tex-bark', position: tw[0] + ' ' + tw[1] + ' ' + tw[2],
            rotation: '0 ' + (rand() * 360) + ' ' + tw[3],
            geometry: 'primitive: cylinder; radiusTop: 0.015; radiusBottom: 0.045; height: 1.5',
            material: barkMat
          }, t);
        });
        t.setAttribute('data-collider', x.toFixed(2) + ',' + z.toFixed(2) + ',' + (0.6 * s).toFixed(2));
        return t;
      }
      for (var bi = 0; bi < 10; bi++) { // silhouette ring outside the fence
        var ba = (bi / 10) * Math.PI * 2 + rand() * 0.25;
        var br = 31 + rand() * 3;
        bareTree(Math.cos(ba) * br, Math.sin(ba) * br, 1.2 + rand() * 0.5);
      }
      bareTree(-20.5, -4, 1.15); // a few inside, among the rows
      bareTree(20.5, -7, 1.0);
      bareTree(-19, -18, 1.3);
      bareTree(19.5, -19, 1.05);

      /* ---- grass tufts (ground detail now comes from the cracked-earth texture) ---- */
      for (var t2 = 0; t2 < 60; t2++) {
        var gx = (rand() - 0.5) * 54, gz2 = (rand() - 0.5) * 54;
        if (Math.sqrt(gx * gx + gz2 * gz2) > 28) continue;
        el('a-cylinder', { // tapered cone tuft (a-cone ignores `radius`)
          position: gx + ' 0.22 ' + gz2,
          geometry: 'primitive: cylinder; radiusTop: 0.01; radiusBottom: 0.16; height: 0.45; radialSegments: 5',
          material: 'color:#1d2f1a; roughness:1'
        }, root);
      }
      /* ---- drifting ground mist (soft alpha planes, slow spin) ---- */
      var THREE0 = AFRAME.THREE;
      this.mistPlanes = [];
      if (window.MSTextures && window.MSTextures.mist) {
        for (var mi = 0; mi < 7; mi++) {
          var mm = new THREE0.MeshBasicMaterial({
            map: window.MSTextures.mist, transparent: true, opacity: 0.35,
            depthWrite: false, color: 0x8fa3bf
          });
          var mp = new THREE0.Mesh(new THREE0.PlaneGeometry(15, 15), mm);
          var ma = rand() * Math.PI * 2, mr = 4 + rand() * 18;
          mp.position.set(Math.cos(ma) * mr, 0.35 + rand() * 0.5, Math.sin(ma) * mr);
          mp.rotation.x = -Math.PI / 2;
          mp.rotation.z = rand() * 3.2;
          mp.renderOrder = 2;
          this.el.object3D.add(mp);
          this.mistPlanes.push({ mesh: mp, speed: (rand() - 0.5) * 0.05 });
        }
      }

      /* ---- fireflies (single Points cloud, animated in tick) ---- */
      var FN = 110;
      var fpos = new Float32Array(FN * 3);
      this.ffData = [];
      for (var fi = 0; fi < FN; fi++) {
        var fa = rand() * Math.PI * 2, fr = rand() * 24;
        var fx = Math.cos(fa) * fr, fz = Math.sin(fa) * fr, fy = 0.5 + rand() * 1.9;
        this.ffData.push({ x: fx, y: fy, z: fz, ph: rand() * 6.28, sp: 0.4 + rand() * 0.9 });
        fpos[fi * 3] = fx; fpos[fi * 3 + 1] = fy; fpos[fi * 3 + 2] = fz;
      }
      var fgeo = new THREE0.BufferGeometry();
      this.ffPos = new THREE0.BufferAttribute(fpos, 3);
      fgeo.setAttribute('position', this.ffPos);
      this.ffMat = new THREE0.PointsMaterial({
        color: 0xbfff7a, size: 0.22, transparent: true, opacity: 0.8,
        map: (window.MSTextures && window.MSTextures.glow) || null,
        alphaTest: 0.02,
        blending: THREE0.AdditiveBlending, depthWrite: false
      });
      var flies = new THREE0.Points(fgeo, this.ffMat);
      flies.frustumCulled = false;
      this.el.object3D.add(flies);
    },

    tick: function (time, dtMs) {
      var t = time / 1000;
      var dt = Math.min(dtMs / 1000, 0.05);
      if (this.ffPos) {
        var arr = this.ffPos.array;
        for (var i = 0; i < this.ffData.length; i++) {
          var f = this.ffData[i];
          arr[i * 3] = f.x + Math.sin(t * f.sp + f.ph) * 0.7;
          arr[i * 3 + 1] = f.y + Math.sin(t * f.sp * 1.7 + f.ph * 2.1) * 0.25;
          arr[i * 3 + 2] = f.z + Math.cos(t * f.sp * 0.8 + f.ph) * 0.7;
        }
        this.ffPos.needsUpdate = true;
        if (this.ffMat) this.ffMat.opacity = 0.6 + Math.sin(t * 0.9) * 0.25;
      }
      if (this.mistPlanes) {
        for (var m = 0; m < this.mistPlanes.length; m++) {
          this.mistPlanes[m].mesh.rotation.z += dt * this.mistPlanes[m].speed;
        }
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
