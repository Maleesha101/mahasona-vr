/*
 * textures.js — procedural canvas textures + `apply-textures` component.
 *
 * No image files: every texture is painted on a <canvas> at load with a
 * seeded RNG (same look every run). `apply-textures` (on <a-scene>)
 * waits for the scene 'loaded' event, then assigns maps to entities
 * tagged with classes: .tex-ground .tex-stone .tex-bark .tex-thatch
 * .tex-leaf .tex-cloth. It also builds the moon glow sprite texture
 * (#moon-glow) and the star field (window.MSStars, faded by dawn.js).
 * Mist alpha texture (MSTextures.mist) is used by scenery.js.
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

  function makeTex(size, painter) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    painter(ctx, size, mulberry(4242 + size));
    var tex = new AFRAME.THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = AFRAME.THREE.RepeatWrapping;
    if ('colorSpace' in tex && AFRAME.THREE.SRGBColorSpace) {
      tex.colorSpace = AFRAME.THREE.SRGBColorSpace;
    }
    tex.anisotropy = 4;
    return tex;
  }

  function speckle(ctx, s, rand, n, colors, maxR) {
    for (var i = 0; i < n; i++) {
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.globalAlpha = 0.25 + rand() * 0.6;
      var r = 1 + rand() * maxR;
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, r, r * (0.4 + rand() * 0.8), rand() * 3.2, 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  var TEX = {};

  // --- dark cemetery earth: damp greens/browns, dry flecks ---
  TEX.ground = makeTex(512, function (ctx, s, rand) {
    // cracked dry earth (reference: parched, plate-cracked soil)
    ctx.fillStyle = '#3a2f33'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rand, 420, ['#453a3e', '#2e262b', '#4d3f3d', '#332a30'], 22);
    speckle(ctx, s, rand, 2200, ['#241c21', '#57484a', '#3d3236'], 2);
    ctx.strokeStyle = '#1e171c'; // crack network: branching random walks
    for (var i = 0; i < 34; i++) {
      var x = rand() * s, y = rand() * s, ang = rand() * 6.28;
      ctx.lineWidth = 1.5 + rand() * 2;
      ctx.globalAlpha = 0.55 + rand() * 0.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      var steps = 5 + Math.floor(rand() * 9);
      for (var j = 0; j < steps; j++) {
        ang += (rand() - 0.5) * 1.1;
        x += Math.cos(ang) * (14 + rand() * 22);
        y += Math.sin(ang) * (14 + rand() * 22);
        ctx.lineTo(x, y);
        if (rand() < 0.3) {
          var ba = ang + (rand() < 0.5 ? 0.9 : -0.9);
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(ba) * 26, y + Math.sin(ba) * 26);
          ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });

  // --- weathered gravestone concrete ---
  TEX.stone = makeTex(512, function (ctx, s, rand) {
    ctx.fillStyle = '#6d7276'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rand, 420, ['#5d6266', '#7a7f82', '#565b5e', '#82868a'], 18);
    speckle(ctx, s, rand, 2400, ['#4e5357', '#8b9094', '#62676b'], 1.8);
    ctx.strokeStyle = '#43484c'; // rain streaks
    for (var i = 0; i < 46; i++) {
      ctx.globalAlpha = 0.15 + rand() * 0.3;
      ctx.lineWidth = 1 + rand() * 3;
      var x = rand() * s;
      ctx.beginPath(); ctx.moveTo(x, rand() * s * 0.4);
      ctx.lineTo(x + (rand() - 0.5) * 10, s * (0.5 + rand() * 0.5)); ctx.stroke();
    }
    ctx.strokeStyle = '#3c4044'; ctx.lineWidth = 1.4; // cracks
    for (var k = 0; k < 6; k++) {
      ctx.globalAlpha = 0.5;
      var cx = rand() * s, cy = rand() * s * 0.5;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (var j = 0; j < 7; j++) { cx += (rand() - 0.5) * 34; cy += rand() * 30; ctx.lineTo(cx, cy); }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35; // moss creeping from the base
    ctx.fillStyle = '#3d5a2e';
    for (var m = 0; m < 90; m++) {
      ctx.beginPath();
      ctx.ellipse(rand() * s, s * 0.72 + rand() * s * 0.28, 3 + rand() * 9, 2 + rand() * 5, 0, 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });

  // --- banyan bark: vertical furrows ---
  TEX.bark = makeTex(512, function (ctx, s, rand) {
    ctx.fillStyle = '#4b3826'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 130; i++) {
      ctx.fillStyle = rand() < 0.55 ? '#2e2115' : '#6b5138';
      ctx.globalAlpha = 0.35 + rand() * 0.5;
      var x = rand() * s, w = 2 + rand() * 7;
      ctx.fillRect(x, 0, w, s);
    }
    speckle(ctx, s, rand, 700, ['#241809', '#7a5f42'], 3);
    ctx.globalAlpha = 0.8; ctx.fillStyle = '#33241280';
    for (var k = 0; k < 5; k++) { // knots
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, 5 + rand() * 7, 8 + rand() * 10, 0, 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });

  // --- thatch roof: layered palm rows ---
  TEX.thatch = makeTex(512, function (ctx, s, rand) {
    ctx.fillStyle = '#66503a'; ctx.fillRect(0, 0, s, s);
    var rowH = 18;
    for (var y = 0; y < s; y += rowH) {
      for (var i = 0; i < 90; i++) {
        ctx.strokeStyle = ['#7a6248', '#57432e', '#86704f', '#4c3a28'][Math.floor(rand() * 4)];
        ctx.globalAlpha = 0.5 + rand() * 0.5;
        ctx.lineWidth = 1 + rand() * 2;
        var x = rand() * s;
        ctx.beginPath(); ctx.moveTo(x, y + rand() * rowH * 0.4);
        ctx.lineTo(x + (rand() - 0.5) * 8, y + rowH * (0.6 + rand() * 0.5)); ctx.stroke();
      }
      ctx.globalAlpha = 0.55; ctx.fillStyle = '#33261a';
      ctx.fillRect(0, y + rowH - 2, s, 2.5);
    }
    ctx.globalAlpha = 1;
  });

  // --- canopy leaves ---
  TEX.leaf = makeTex(512, function (ctx, s, rand) {
    ctx.fillStyle = '#14251a'; ctx.fillRect(0, 0, s, s);
    var cols = ['#1e3a26', '#2a4d33', '#162e1e', '#223d2b', '#33513b'];
    for (var i = 0; i < 1100; i++) {
      ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
      ctx.globalAlpha = 0.5 + rand() * 0.5;
      ctx.save();
      ctx.translate(rand() * s, rand() * s);
      ctx.rotate(rand() * 3.2);
      ctx.beginPath();
      ctx.ellipse(0, 0, 3 + rand() * 7, 1.5 + rand() * 3, 0, 0, 6.3);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  });

  // --- demon shroud cloth: ash-grey, tattered streaks ---
  TEX.cloth = makeTex(512, function (ctx, s, rand) {
    ctx.fillStyle = '#6f6f68'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 160; i++) {
      ctx.fillStyle = rand() < 0.5 ? '#55554e' : '#8a8a80';
      ctx.globalAlpha = 0.2 + rand() * 0.45;
      ctx.fillRect(rand() * s, 0, 1 + rand() * 5, s);
    }
    speckle(ctx, s, rand, 240, ['#4c4c46', '#7d7d74', '#5d5d57'], 9);
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#1c1c1a'; // holes
    for (var h = 0; h < 12; h++) {
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, 2 + rand() * 6, 4 + rand() * 10, 0, 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });

  // --- soft alpha blobs for ground mist planes ---
  TEX.mist = makeTex(256, function (ctx, s, rand) {
    ctx.clearRect(0, 0, s, s);
    for (var i = 0; i < 52; i++) {
      var x = rand() * s, y = rand() * s, r = 22 + rand() * 80;
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.05 + rand() * 0.1).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill();
    }
  });

  // --- radial glow (moon halo sprite) ---
  TEX.glow = makeTex(256, function (ctx, s) {
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });

  window.MSTextures = TEX;

  function cloneTex(tex, rx, ry) {
    var t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return t;
  }

  AFRAME.registerComponent('apply-textures', {
    init: function () {
      this.applied = false;
      var self = this;
      this.el.addEventListener('loaded', function () { self.applyAll(); });
      setTimeout(function () { if (!self.applied) self.applyAll(); }, 2500);
    },

    applyAll: function () {
      if (this.applied) return;
      this.applied = true;
      var THREE = AFRAME.THREE;
      var plan = [
        ['.tex-ground', TEX.ground, 16, 16],
        ['.tex-stone', TEX.stone, 1, 1],
        ['.tex-bark', TEX.bark, 2, 1],
        ['.tex-thatch', TEX.thatch, 3, 2],
        ['.tex-leaf:not(.banyan-leaves)', TEX.leaf, 3, 3],
        ['.tex-cloth', TEX.cloth, 2, 2]
      ];
      // NOTE: an A-Frame entity's object3D is a Group; the actual mesh
      // is its child named 'mesh' — obj.material is undefined on the group.
      function meshOf(el) {
        var o = el.object3D;
        if (!o) return null;
        if (o.isMesh || o.isSprite) return o;
        var named = o.getObjectByName('mesh');
        if (named) return named;
        // A-Frame 1.7 primitives: unnamed Mesh child of the entity group
        for (var i = 0; i < o.children.length; i++) {
          if (o.children[i].isMesh || o.children[i].isSprite) return o.children[i];
        }
        return null;
      }
      this.meshOf = meshOf;
      var dbg = window.MSTexDebug = { elements: 0, meshes: 0, applied: 0 };
      plan.forEach(function (p) {
        document.querySelectorAll(p[0]).forEach(function (el) {
          dbg.elements++;
          var obj = meshOf(el);
          if (!obj || !obj.material) return;
          dbg.meshes++;
          var mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          mat.map = cloneTex(p[1], p[2], p[3]);
          // keep the markup-authored tint (white = full bright, greys = darker layers)
          mat.roughness = 1;
          // subtle emissive lift on the demon so his layered forms still
          // read in shadow (his own point light alone was too local)
          if (el.closest && el.closest('#sohon') && mat.emissive) {
            mat.emissive.set('#2a2118');
            mat.emissiveIntensity = 0.32;
          }
          mat.needsUpdate = true;
          dbg.applied++;
        });
      });

      // moon halo
      var glowEl = document.getElementById('moon-glow');
      var glowMesh = glowEl ? meshOf(glowEl) : null;
      if (glowMesh && glowMesh.material) {
        var gm = glowMesh.material;
        gm.map = TEX.glow;
        gm.color.set('#bcd2ff');
        gm.transparent = true;
        gm.opacity = 1;
        gm.depthWrite = false;
        gm.needsUpdate = true;
        window.MSGlow = gm;
      }

      // star field (faded out by dawn.js)
      if (!window.MSStars && this.el.object3D) {
        var rand = mulberry(777);
        var n = 900, pos = new Float32Array(n * 3);
        for (var i = 0; i < n; i++) {
          var az = rand() * Math.PI * 2;
          var el2 = 0.12 + rand() * 1.3; // elevation-ish
          var r = 140;
          pos[i * 3] = Math.cos(az) * Math.cos(el2) * r;
          pos[i * 3 + 1] = Math.sin(el2) * r;
          pos[i * 3 + 2] = Math.sin(az) * Math.cos(el2) * r;
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        var mat2 = new THREE.PointsMaterial({
          color: 0xcfe0ff, size: 1.6, sizeAttenuation: false,
          transparent: true, opacity: 0.85, fog: false, depthWrite: false
        });
        var stars = new THREE.Points(geo, mat2);
        stars.frustumCulled = false;
        this.el.object3D.add(stars);
        window.MSStars = mat2;
      }
    }
  });
})();
