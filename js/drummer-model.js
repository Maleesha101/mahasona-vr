/*
 * drummer-model.js — traditional drummer standing at the Ambalama.
 *
 * Modeled after the supplied reference preview (a bare-chested thovil
 * drummer in a white-and-red turban and multi-strand collar necklace,
 * white dhoti, holding a horizontal geta bera). The preview is a flat
 * .webp image, not a usable/sellable 3D asset, so — like Maha Sohona
 * himself (mahasona-body.js) — this figure is built procedurally from
 * lofts/ellipsoids/tubes at load, using MSCharacterGeometry. No image
 * file is shipped or displayed as the model.
 *
 * To swap in a real artist GLB later, follow docs/MAHASONA-ASSETS.md:
 * keep this entity + `ambalama-drummer` fallback hidden only after a
 * licensed model loads (same pattern as mahasona-gltf.js).
 *
 * Animation is a quiet alternating tap on the drumhead, a slight head
 * nod and breathing — he is ambience at the spawn/refill hut, not an
 * encounter. Gameplay keys, colliders and the refill zone are untouched.
 */
(function () {
  'use strict';
  var T = AFRAME.THREE;

  function canvasTexture(size, paint, srgb) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var ctx = c.getContext('2d'), seed = 918273;
    function random() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    paint(ctx, size, random);
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = 2;
    if (srgb && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function mesh(parent, name, material, geometry, position, rotation, scale) {
    var m = new T.Mesh(geometry, material);
    m.name = name;
    if (position) m.position.set(position[0], position[1], position[2]);
    if (rotation) m.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Low-segment ellipsoid (MSCharacterGeometry.ellipsoid is fixed at
  // 20x12; this background figure does not need that density).
  function ell(parent, name, material, position, scale) {
    return mesh(parent, name, material, new T.SphereGeometry(1, 14, 10), position, null, scale);
  }

  AFRAME.registerComponent('ambalama-drummer', {
    init: function () {
      var G = window.MSCharacterGeometry;
      var self = this;
      this.maps = {
        skin: canvasTexture(256, function (c, s, r) {
          c.fillStyle = '#8a5a38'; c.fillRect(0, 0, s, s);
          for (var i = 0; i < 5000; i++) {
            c.fillStyle = r() < 0.5 ? 'rgba(46,24,10,.08)' : 'rgba(214,160,110,.08)';
            c.beginPath(); c.ellipse(r() * s, r() * s, 0.4 + r() * 1.2, 0.4 + r(), r() * 3, 0, 7); c.fill();
          }
        }, true),
        cloth: canvasTexture(256, function (c, s, r) {
          c.fillStyle = '#e9e4d8'; c.fillRect(0, 0, s, s);
          for (var x = 0; x < s; x += 3) { c.fillStyle = x % 6 ? '#ddd5c4' : '#f4efe2'; c.fillRect(x, 0, 1, s); }
          for (var y = 0; y < s; y += 3) { c.fillStyle = 'rgba(120,105,80,.10)'; c.fillRect(0, y, s, 1); }
        }, true),
        turban: canvasTexture(256, function (c, s, r) {
          // white wrap with the red/black woven stripes of the reference
          c.fillStyle = '#ece5d6'; c.fillRect(0, 0, s, s);
          var bands = ['#b3312a', '#221d1a', '#ece5d6', '#b3312a', '#221d1a'];
          for (var i = 0; i < bands.length; i++) { c.fillStyle = bands[i]; c.fillRect(0, i * 22 + 30, s, 9); }
          for (var n = 0; n < 900; n++) { c.fillStyle = 'rgba(90,75,55,.10)'; c.fillRect(r() * s, r() * s, 2, 1); }
        }, true),
        wood: canvasTexture(256, function (c, s, r) {
          c.fillStyle = '#3a2417'; c.fillRect(0, 0, s, s);
          for (var x = 0; x < s; x += 2) { c.fillStyle = r() < 0.5 ? '#2b1a10' : '#4a2f1d'; c.globalAlpha = 0.5; c.fillRect(x, 0, 1, s); }
          c.globalAlpha = 1;
        }, true)
      };
      var M = this.materials = {
        skin: new T.MeshStandardMaterial({ color: '#ffffff', map: this.maps.skin, roughness: 0.72 }),
        hair: new T.MeshStandardMaterial({ color: '#17120e', roughness: 0.85 }),
        eye: new T.MeshStandardMaterial({ color: '#120d0a', roughness: 0.35 }),
        mouth: new T.MeshStandardMaterial({ color: '#2e1a12', roughness: 0.8 }),
        cloth: new T.MeshStandardMaterial({ color: '#efe9dc', map: this.maps.cloth, roughness: 0.95, side: T.DoubleSide }),
        sash: new T.MeshStandardMaterial({ color: '#6e2a22', roughness: 0.9 }),
        turban: new T.MeshStandardMaterial({ color: '#ffffff', map: this.maps.turban, roughness: 0.92 }),
        turbanWhite: new T.MeshStandardMaterial({ color: '#ece5d6', map: this.maps.cloth, roughness: 0.92 }),
        red: new T.MeshStandardMaterial({ color: '#b3312a', roughness: 0.7 }),
        black: new T.MeshStandardMaterial({ color: '#221d1a', roughness: 0.7 }),
        cream: new T.MeshStandardMaterial({ color: '#e8ddc2', roughness: 0.85 }),
        wood: new T.MeshStandardMaterial({ color: '#ffffff', map: this.maps.wood, roughness: 0.8 }),
        rope: new T.MeshStandardMaterial({ color: '#a8895a', roughness: 1 }),
        drumHead: new T.MeshStandardMaterial({ color: '#d9c9a3', roughness: 0.9 })
      };

      var root = new T.Group(); root.name = 'ambalama-drummer-model';
      var body = G.group(root, 'body');

      /* ---- bare legs + feet below the dhoti ---- */
      [-1, 1].forEach(function (s) {
        var leg = G.group(body, s < 0 ? 'legL' : 'legR', s * 0.11, 0, 0);
        G.loft(leg, 'lower-leg', M.skin,
          [[0.52, 0.072, 0.078], [0.34, 0.062, 0.068], [0.16, 0.048, 0.052], [0.07, 0.042, 0.046]], 12, 8);
        ell(leg, 'bare-foot', M.skin, [0, 0.035, 0.055], [0.052, 0.032, 0.135]);
        [-1, 0, 1].forEach(function (toe) {
          ell(leg, 'toe', M.skin, [toe * 0.03, 0.028, 0.175], [0.017, 0.02, 0.032]);
        });
      });

      /* ---- white dhoti (sarong) with waist sash + front flap ---- */
      var dhoti = G.loft(body, 'white-dhoti', M.cloth,
        [[1.04, 0.195, 0.135], [0.90, 0.225, 0.155], [0.72, 0.24, 0.165], [0.56, 0.25, 0.175], [0.50, 0.252, 0.176]],
        20, 12,
        function (x, y, z, u, v) {
          var fold = Math.sin(u * Math.PI * 2 * 14) * 0.006 * (1 - v * 0.4);
          return [x + Math.sin(u * Math.PI * 2) * fold, y, z + Math.cos(u * Math.PI * 2) * fold];
        });
      dhoti.name = 'white-dhoti';
      mesh(body, 'dhoti-front-flap', M.cloth, new T.BoxGeometry(0.19, 0.46, 0.018),
        [0, 0.76, 0.172], [0.10, 0, 0]);
      mesh(body, 'waist-sash', M.sash, new T.CylinderGeometry(0.205, 0.215, 0.09, 18),
        [0, 1.03, 0], null, [1, 1, 0.72]);

      /* ---- bare torso ---- */
      this.torso = G.loft(body, 'bare-torso', M.skin,
        [[0.98, 0.165, 0.115], [1.14, 0.19, 0.13], [1.30, 0.205, 0.138], [1.42, 0.185, 0.125], [1.49, 0.085, 0.075]],
        20, 14,
        function (x, y, z, u, v) {
          var front = Math.max(0, Math.cos(u * Math.PI * 2));
          return [x, y, z + front * 0.012];
        });

      /* ---- multi-strand collar necklace (red/white/black, as reference) ----
       * Each strand is a tube loop hugging the neck and hanging down the
       * chest to the torso surface — NOT a vertical torus ring, which
       * stood up around his face like a halo. Front points drop lower
       * and sit proud of the chest (torso front z≈0.14–0.15 there). */
      var necklace = G.group(body, 'collar-necklace', 0, 0, 0);
      var strandMats = [M.black, M.cream, M.red, M.cream, M.red];
      strandMats.forEach(function (mat, i) {
        var sx = 0.104 + i * 0.011, out = i * 0.010, drop = 0.145 + i * 0.027;
        var yTop = 1.468 - i * 0.004;
        var pts = [
          [0, yTop, -0.088 - out],
          [-sx, yTop - 0.008, -0.042 - out * 0.4],
          [-sx * 1.16, yTop - 0.022, 0.042 + out],
          [-sx * 1.02, yTop - 0.03 - drop * 0.48, 0.112 + out],
          [0, yTop - 0.035 - drop, 0.142 + out],
          [sx * 1.02, yTop - 0.03 - drop * 0.48, 0.112 + out],
          [sx * 1.16, yTop - 0.022, 0.042 + out],
          [sx, yTop - 0.008, -0.042 - out * 0.4],
          // near (not identical to) the start point: an exactly duplicated
          // point makes the CatmullRom tangent zero -> NaN tube vertices.
          // The small gap sits behind the neck, hidden by the head.
          [sx * 0.3, yTop - 0.002, -0.086 - out]
        ];
        pts.forEach(function (p) { p.push(0.0095); }); // G.tube points are [x,y,z,radius]
        var strand = G.tube(necklace, 'necklace-strand', mat, pts, 6, 44);
        strand.castShadow = false;
      });

      /* ---- head, face, turban ---- */
      var head = this.rigHead = G.group(body, 'head', 0, 1.47, 0.01);
      head.rotation.x = 0.04;
      ell(head, 'skull', M.skin, [0, 0.145, 0], [0.102, 0.128, 0.112]);
      ell(head, 'cheeks-jaw', M.skin, [0, 0.045, 0.028], [0.088, 0.088, 0.098]);
      ell(head, 'nose', M.skin, [0, 0.085, 0.118], [0.024, 0.044, 0.034]);
      ell(head, 'beard', M.hair, [0, -0.015, 0.055], [0.072, 0.058, 0.072]);
      [-1, 1].forEach(function (s) {
        ell(head, 'ear', M.skin, [s * 0.102, 0.10, 0], [0.024, 0.042, 0.03]);
        ell(head, 'eye', M.eye, [s * 0.04, 0.145, 0.104], [0.015, 0.009, 0.007]);
        G.tube(head, 'brow', M.hair, [
          [s * 0.066, 0.172, 0.1, 0.006], [s * 0.04, 0.18, 0.11, 0.007], [s * 0.016, 0.174, 0.112, 0.006]
        ], 6, 8);
      });
      mesh(head, 'mouth', M.mouth, new T.BoxGeometry(0.042, 0.008, 0.006), [0, 0.012, 0.126]);
      G.tube(head, 'moustache', M.hair, [
        [-0.034, 0.032, 0.112, 0.007], [0, 0.028, 0.122, 0.008], [0.034, 0.032, 0.112, 0.007]
      ], 6, 8);
      // turban: striped wrap dome + stacked bands + top knot
      var turban = G.group(head, 'turban', 0, 0.235, -0.008);
      mesh(turban, 'turban-wrap', M.turban, new T.SphereGeometry(1, 18, 12),
        [0, 0.02, 0], [-0.08, 0, 0], [0.122, 0.092, 0.122]);
      var bandMats = [M.turbanWhite, M.red, M.turbanWhite, M.black, M.turbanWhite];
      bandMats.forEach(function (mat, i) {
        mesh(turban, 'turban-band', mat, new T.TorusGeometry(0.118 - i * 0.004, 0.016, 6, 22),
          [0, -0.055 + i * 0.032, 0.004], [Math.PI / 2 - 0.10, 0, 0.03 * (i - 2)]);
      });
      mesh(turban, 'turban-knot', M.turban, new T.SphereGeometry(1, 12, 8),
        [0.03, 0.105, 0.045], null, [0.055, 0.04, 0.055]);

      /* ---- arms posed forward onto the drum; elbows animate ---- */
      var arms = [], elbows = [];
      [-1, 1].forEach(function (s) {
        var arm = G.group(body, s < 0 ? 'armL' : 'armR', s * 0.205, 1.405, 0.01);
        // Splayed wide: upper arms angle out+forward so the hands land
        // near the drum ends (x≈±0.43) on its top-front surface, with
        // the forearms visible above the barrel instead of vanishing
        // behind it (the old pose crossed the hands mid-drum).
        arm.rotation.set(-0.62, 0, s * 0.30);
        G.loft(arm, 'upper-arm', M.skin,
          [[0.01, 0.056, 0.056], [-0.15, 0.05, 0.05], [-0.29, 0.042, 0.045]], 12, 8);
        ell(arm, 'shoulder', M.skin, [0, -0.01, 0], [0.062, 0.07, 0.062]);
        var elbow = G.group(arm, 'elbow', 0, -0.30, 0.01);
        elbow.rotation.set(-0.55, 0, s * 0.20);
        G.loft(elbow, 'forearm', M.skin,
          [[0.01, 0.044, 0.044], [-0.14, 0.039, 0.04], [-0.27, 0.031, 0.034]], 12, 8);
        ell(elbow, 'hand', M.skin, [0, -0.315, 0.015], [0.036, 0.068, 0.046]);
        arms.push(arm); elbows.push(elbow);
      });

      /* ---- geta bera: barrel, skin heads, rims, rope lacing, strap ---- */
      var drum = this.rigDrum = G.group(body, 'geta-bera-drum', 0, 0.93, 0.30);
      drum.rotation.z = Math.PI / 2; // cylinder Y-axis -> horizontal X
      drum.rotation.y = 0.06;
      var barrel = mesh(drum, 'drum-barrel', M.wood,
        new T.CylinderGeometry(0.195, 0.225, 1.04, 20, 1, true));
      barrel.material = M.wood;
      [-1, 1].forEach(function (s) {
        var y = s * 0.52;
        mesh(drum, s < 0 ? 'drum-head-left' : 'drum-head-right', M.drumHead,
          new T.CircleGeometry(s < 0 ? 0.218 : 0.188, 20), [0, y, 0],
          [s < 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0]);
        mesh(drum, 'drum-rim', M.rope, new T.TorusGeometry(s < 0 ? 0.228 : 0.198, 0.018, 6, 24),
          [0, y - s * 0.015, 0], [Math.PI / 2, 0, 0]);
        // rope tensioners just in from each rim
        mesh(drum, 'drum-rope-ring', M.rope, new T.TorusGeometry(s < 0 ? 0.232 : 0.202, 0.011, 6, 24),
          [0, y - s * 0.11, 0], [Math.PI / 2, 0, 0]);
      });
      // longitudinal lacing cords around the barrel (merged into one mesh)
      var cords = [];
      for (var ci = 0; ci < 10; ci++) {
        var a = (ci / 10) * Math.PI * 2;
        var rMid = 0.218;
        var cord = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.78, 5), M.rope);
        cord.position.set(Math.cos(a) * rMid, 0, Math.sin(a) * rMid);
        cord.rotation.y = -a + (ci % 2 ? 0.22 : -0.22); // slight zig-zag lean
        cord.name = 'drum-lacing-cord';
        drum.add(cord); cords.push(cord);
      }
      // strap from his shoulder down to the drum's left end
      G.tube(body, 'drum-strap', M.sash, [
        [-0.13, 1.44, 0.09, 0.012], [-0.30, 1.24, 0.20, 0.011],
        [-0.44, 1.06, 0.27, 0.010], [-0.50, 0.96, 0.30, 0.009]
      ], 8, 20);

      this.model = root;
      this.rig = { body: body, head: head, arms: arms, elbows: elbows, drum: drum, torso: this.torso };
      this.el.setObject3D('ambalama-drummer', root);
    },

    tick: function (time) {
      if (!this.rig) return;
      var t = time / 1000, r = this.rig;
      // Quiet alternating taps: lift each forearm, then let it fall to the head.
      for (var side = 0; side < 2; side++) {
        var pulse = Math.max(0, Math.sin(t * 5.4 + side * Math.PI));
        pulse = pulse * pulse * pulse;
        r.elbows[side].rotation.x = -0.55 - pulse * 0.18 + Math.sin(t * 1.3 + side) * 0.015;
        r.arms[side].rotation.x = -0.62 - pulse * 0.03;
      }
      var breathe = Math.sin(t * 1.5);
      r.torso.scale.set(1 + breathe * 0.008, 1, 1 + breathe * 0.014);
      r.head.rotation.x = 0.04 + Math.sin(t * 5.4) * 0.012 + breathe * 0.006;
      r.head.rotation.y = Math.sin(t * 0.35) * 0.06;
      r.body.rotation.z = Math.sin(t * 2.7) * 0.012;
      r.body.position.y = Math.abs(Math.sin(t * 5.4)) * 0.004;
      r.drum.position.y = 0.93 + Math.sin(t * 10.8) * 0.0025;
    },

    remove: function () {
      this.el.removeObject3D('ambalama-drummer');
      if (this.model) this.model.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      Object.keys(this.maps || {}).forEach(function (k) { this.maps[k].dispose(); });
      Object.keys(this.materials || {}).forEach(function (k) { this.materials[k].dispose(); });
    }
  });
})();
