/*
 * Original hexagonal lantern inspired by the supplied kumiko reference.
 * All geometry and paper/lattice textures are generated here, without third-
 * party media. Five instances share geometry and textures. Oil and altar
 * components own light output; this component only draws the housing/glow.
 * Unit height, feet at Y=0; scale the host entity to the desired metre size.
 */
(function () {
  'use strict';
  var T = AFRAME.THREE;
  var shared;
  var TAU = Math.PI * 2;

  function atlas() {
    var canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 512;
    var ctx = canvas.getContext('2d'), tile = 256, seed = 53091;
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    for (var panel = 0; panel < 4; panel++) {
      ctx.save(); ctx.translate(panel * tile, 0);
      ctx.beginPath(); ctx.rect(0, 0, tile, 512); ctx.clip();
      var paper = ctx.createRadialGradient(128, 245, 12, 128, 245, 310);
      paper.addColorStop(0, '#ffe5ac'); paper.addColorStop(0.65, '#e9ba6a'); paper.addColorStop(1, '#aa743c');
      ctx.fillStyle = paper; ctx.fillRect(0, 0, tile, 512);
      // Fine rice-paper fibres, baked once rather than alpha particles.
      for (var i = 0; i < 5000; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,244,203,.10)' : 'rgba(83,47,17,.07)';
        ctx.fillRect(rand() * tile, rand() * 512, 0.5 + rand(), 1 + rand() * 4);
      }
      ctx.strokeStyle = '#25271c'; ctx.lineWidth = 3.3; ctx.lineJoin = 'round';
      ctx.beginPath();
      if (panel === 0 || panel === 3) {
        // An original triangular kumiko lattice, with a second fine binding.
        for (var x = -520; x < 780; x += 30) {
          ctx.moveTo(x, 0); ctx.lineTo(x + 296, 512);
          ctx.moveTo(x, 0); ctx.lineTo(x - 296, 512);
        }
        for (var y = 0; y < 540; y += 52) { ctx.moveTo(0, y); ctx.lineTo(tile, y); }
      } else if (panel === 1) {
        // Asanoha-like six-point flowers, drafted from straight timber slats.
        for (var row = -1; row < 13; row++) {
          for (var col = -1; col < 7; col++) {
            var cx = col * 48 + (row % 2) * 24, cy = row * 42;
            for (var petal = 0; petal < 6; petal++) {
              var a = petal * Math.PI / 3, b = a + Math.PI / 3;
              var ax = cx + Math.cos(a) * 27, ay = cy + Math.sin(a) * 27;
              var bx = cx + Math.cos(b) * 27, by = cy + Math.sin(b) * 27;
              ctx.moveTo(cx, cy); ctx.lineTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy);
              ctx.moveTo(cx, cy); ctx.lineTo((ax + bx) / 2, (ay + by) / 2);
            }
          }
        }
      } else {
        for (var slat = 8; slat < tile; slat += 9) { ctx.moveTo(slat, 0); ctx.lineTo(slat, 512); }
        [45, 68, 405, 430, 464].forEach(function (yy) { ctx.moveTo(0, yy); ctx.lineTo(tile, yy); });
      }
      ctx.stroke();
      ctx.lineWidth = 8; ctx.strokeStyle = '#51492b'; ctx.strokeRect(4, 4, tile - 8, 504);
      ctx.restore();
    }
    var texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  function weatherMap() {
    var canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    var ctx = canvas.getContext('2d'), seed = 4421;
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    ctx.fillStyle = '#d0cdb8'; ctx.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 7000; i++) {
      var v = Math.floor(135 + rand() * 105);
      ctx.fillStyle = 'rgba(' + v + ',' + v + ',' + Math.floor(v * 0.88) + ',.25)';
      ctx.fillRect(rand() * 256, rand() * 256, 0.5 + rand() * 2, 1 + rand() * 5);
    }
    ctx.strokeStyle = 'rgba(70,71,49,.10)'; ctx.lineWidth = 0.7;
    for (var line = 0; line < 45; line++) {
      var x = rand() * 256;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + rand() * 12 - 6, 256); ctx.stroke();
    }
    var texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 2;
    return texture;
  }

  function part(parts, geometry, position, rotation, scale) {
    var matrix = new T.Matrix4();
    var quaternion = new T.Quaternion().setFromEuler(new T.Euler(rotation ? rotation[0] : 0, rotation ? rotation[1] : 0, rotation ? rotation[2] : 0));
    matrix.compose(new T.Vector3().fromArray(position || [0, 0, 0]), quaternion, new T.Vector3().fromArray(scale || [1, 1, 1]));
    geometry.applyMatrix4(matrix); parts.push(geometry);
  }

  function box(parts, w, h, d, x, y, z, yaw) {
    part(parts, new T.BoxGeometry(w, h, d), [x, y, z], [0, yaw || 0, 0]);
  }

  // Closed six-sided turned sections with bevels and sharply defined facets.
  function profile(points) {
    var positions = [], uvs = [], n = 6;
    function vertex(r, y, k) {
      var a = (k + 0.5) * TAU / n;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    }
    function triangle(a, b, c) {
      positions.push.apply(positions, a.concat(b, c));
      uvs.push(0, 0, 1, 0, 1, 1);
    }
    for (var ring = 0; ring < points.length - 1; ring++) {
      for (var k = 0; k < n; k++) {
        var a = vertex(points[ring][0], points[ring][1], k);
        var b = vertex(points[ring][0], points[ring][1], k + 1);
        var c = vertex(points[ring + 1][0], points[ring + 1][1], k + 1);
        var d = vertex(points[ring + 1][0], points[ring + 1][1], k);
        triangle(a, b, c); triangle(a, c, d);
      }
    }
    for (var cap = 0; cap < n; cap++) {
      var first = points[0], last = points[points.length - 1];
      triangle([0, first[1], 0], vertex(first[0], first[1], cap + 1), vertex(first[0], first[1], cap));
      triangle([0, last[1], 0], vertex(last[0], last[1], cap), vertex(last[0], last[1], cap + 1));
    }
    var geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
  }

  function merge(parts) {
    var positions = [], normals = [], uvs = [];
    parts.forEach(function (source) {
      var geometry = source.index ? source.toNonIndexed() : source;
      positions.push.apply(positions, geometry.getAttribute('position').array);
      normals.push.apply(normals, geometry.getAttribute('normal').array);
      uvs.push.apply(uvs, geometry.getAttribute('uv').array);
      if (geometry !== source) geometry.dispose();
      source.dispose();
    });
    var merged = new T.BufferGeometry();
    merged.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    merged.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    merged.computeBoundingBox(); merged.computeBoundingSphere();
    return merged;
  }

  function buildShared() {
    var frame = [], trim = [], roof = [], handle = [], panels = [], core = [];
    var paper = atlas(), patina = weatherMap();

    // Three separate feet and a layered, chamfered hexagonal base.
    for (var foot = 0; foot < 3; foot++) {
      var fa = foot * TAU / 3;
      box(frame, 0.115, 0.028, 0.075, Math.sin(fa) * 0.16, 0.014, Math.cos(fa) * 0.16, fa);
    }
    frame.push(profile([[0.215, 0.028], [0.255, 0.043], [0.255, 0.062], [0.237, 0.071], [0.237, 0.092]]));
    frame.push(profile([[0.252, 0.118], [0.267, 0.128], [0.267, 0.145], [0.243, 0.157]]));
    frame.push(profile([[0.232, 0.617], [0.25, 0.628], [0.25, 0.647], [0.225, 0.657]]));
    frame.push(profile([[0.22, 0.709], [0.257, 0.715], [0.257, 0.731]]));

    for (var face = 0; face < 6; face++) {
      var angle = face * TAU / 6, px = Math.sin(angle), pz = Math.cos(angle);
      var corner = angle + Math.PI / 6;
      box(frame, 0.03, 0.49, 0.03, Math.sin(corner) * 0.229, 0.389, Math.cos(corner) * 0.229, corner);
      // Recessed upper and lower pane rails give the pattern a physical frame.
      box(frame, 0.215, 0.022, 0.023, px * 0.196, 0.168, pz * 0.196, angle);
      box(frame, 0.215, 0.022, 0.023, px * 0.196, 0.608, pz * 0.196, angle);
      box(trim, 0.191, 0.007, 0.009, px * 0.208, 0.184, pz * 0.208, angle);
      box(trim, 0.191, 0.007, 0.009, px * 0.208, 0.591, pz * 0.208, angle);
      // Lower ventilation grille, and open roof vents with rounded shoulders.
      for (var slat = -3; slat <= 3; slat++) {
        var off = slat * 0.027;
        box(frame, 0.011, 0.046, 0.015, px * 0.209 + Math.cos(angle) * off, 0.101, pz * 0.209 - Math.sin(angle) * off, angle);
      }
      [-0.089, 0.089].forEach(function (off) {
        box(frame, 0.021, 0.067, 0.023, px * 0.185 + Math.cos(angle) * off, 0.684, pz * 0.185 - Math.sin(angle) * off, angle);
      });
      box(trim, 0.17, 0.009, 0.013, px * 0.189, 0.667, pz * 0.189, angle);

      var pane = new T.PlaneGeometry(0.194, 0.414);
      var uv = pane.getAttribute('uv'), variant = [0, 1, 2, 3, 1, 2][face];
      for (var u = 0; u < uv.count; u++) uv.setX(u, (variant + 0.025 + uv.getX(u) * 0.95) / 4);
      part(panels, pane, [px * 0.193, 0.389, pz * 0.193], [0, angle, 0]);
    }

    // Curved stepped eaves are genuine geometry, with raised metal roof seams.
    roof.push(profile([[0.247, 0.727], [0.341, 0.731], [0.348, 0.743], [0.317, 0.746], [0.114, 0.812], [0.088, 0.818]]));
    trim.push(profile([[0.346, 0.735], [0.35, 0.739], [0.35, 0.746], [0.323, 0.749]]));
    roof.push(profile([[0.085, 0.818], [0.085, 0.833], [0.053, 0.838], [0.042, 0.872], [0.014, 0.883]]));
    for (var seam = 0; seam < 6; seam++) {
      var sa = (seam + 0.5) * TAU / 6;
      var start = new T.Vector3(Math.sin(sa) * 0.11, 0.816, Math.cos(sa) * 0.11);
      var end = new T.Vector3(Math.sin(sa) * 0.326, 0.747, Math.cos(sa) * 0.326);
      var midpoint = start.clone().add(end).multiplyScalar(0.5);
      var seamGeometry = new T.CylinderGeometry(0.0035, 0.004, start.distanceTo(end), 5);
      seamGeometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), end.clone().sub(start).normalize()));
      seamGeometry.translate(midpoint.x, midpoint.y, midpoint.z); trim.push(seamGeometry);
    }
    // Oval iron carrying loop in a vertical plane, seated in the finial.
    part(handle, new T.TorusGeometry(0.073, 0.006, 6, 40), [0, 0.918, 0], null, [0.72, 1.035, 1]);
    [-1, 1].forEach(function (side) {
      part(handle, new T.SphereGeometry(0.011, 8, 6), [side * 0.035, 0.851, 0.0]);
    });
    core.push(profile([[0.167, 0.665], [0.167, 0.707]]));

    return {
      geometries: { frame: merge(frame), roof: merge(roof), trim: merge(trim), handle: merge(handle), panels: merge(panels), core: merge(core) },
      paper: paper, patina: patina,
      materials: {
        frame: new T.MeshStandardMaterial({ color: 0x97957c, map: patina, bumpMap: patina, bumpScale: 0.0011, roughness: 0.73, metalness: 0.25 }),
        roof: new T.MeshStandardMaterial({ color: 0x7d826c, map: patina, bumpMap: patina, bumpScale: 0.0007, roughness: 0.7, metalness: 0.32 }),
        trim: new T.MeshStandardMaterial({ color: 0xb09b62, map: patina, roughness: 0.55, metalness: 0.45 }),
        handle: new T.MeshStandardMaterial({ color: 0x4d5b5e, roughness: 0.48, metalness: 0.7 })
      }
    };
  }

  AFRAME.registerComponent('lantern-model', {
    schema: { glow: { type: 'number', default: 1 }, carried: { type: 'boolean', default: false } },
    init: function () {
      if (!shared) shared = buildShared();
      this.model = new T.Group(); this.model.name = 'kumiko-lantern';
      this.glowMaterial = new T.MeshStandardMaterial({ map: shared.paper, emissiveMap: shared.paper,
        color: 0xffe9b8, emissive: 0xffac39, emissiveIntensity: 1.6, roughness: 0.94, metalness: 0,
        side: T.DoubleSide });
      this.coreMaterial = new T.MeshStandardMaterial({ color: 0x72552e, emissive: 0xffad38, emissiveIntensity: 1.3, roughness: 0.95 });
      var self = this;
      this.meshes = {};
      this.carriedMaterials = {};
      this.metrics = { triangles: 0, drawCalls: 0, textures: 2 };
      Object.keys(shared.geometries).forEach(function (key) {
        var material = key === 'panels' ? self.glowMaterial : key === 'core' ? self.coreMaterial : shared.materials[key];
        var mesh = new T.Mesh(shared.geometries[key], material);
        mesh.name = 'lantern-' + key; mesh.castShadow = key !== 'panels' && key !== 'core'; mesh.receiveShadow = true;
        self.meshes[key] = mesh;
        self.model.add(mesh);
        self.metrics.triangles += mesh.geometry.getAttribute('position').count / 3;
        self.metrics.drawCalls++;
      });
      this.el.setObject3D('lantern', this.model);
      this.level = -1;
      this.setCarried(this.data.carried);
      this.setGlow(this.data.glow);
    },
    update: function (oldData) {
      if (!this.glowMaterial) return;
      if (!oldData || oldData.carried !== this.data.carried) this.setCarried(this.data.carried);
      this.setGlow(this.data.glow);
    },
    setCarried: function (carried) {
      var self = this;
      Object.keys(this.meshes).forEach(function (key) {
        var mesh = self.meshes[key];
        mesh.castShadow = !carried && key !== 'panels' && key !== 'core';
        mesh.receiveShadow = !carried;
        if (!shared.materials[key]) return;
        if (carried && !self.carriedMaterials[key]) {
          var source = shared.materials[key];
          // The unchanged 18-intensity gameplay light sits centimetres inside
          // this housing. Limit its close-range reflected exposure instead of
          // lowering illumination on the cemetery. Soft oil-driven emission
          // keeps the near-camera bronze visible outside the light's reach.
          self.carriedMaterials[key] = new T.MeshPhysicalMaterial({
            color: source.color.clone().multiplyScalar(0.0008),
            map: source.map, bumpMap: source.bumpMap, bumpScale: source.bumpScale,
            roughness: 1, metalness: 0, specularIntensity: 0,
            emissive: source.color.clone().multiply(new T.Color(1, 0.86, 0.65)),
            emissiveMap: source.map,
            emissiveIntensity: 0.08 + Math.max(0, self.level) * 0.34
          });
        }
        mesh.material = carried ? self.carriedMaterials[key] : shared.materials[key];
      });
    },
    setGlow: function (level) {
      level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
      if (Math.abs(level - this.level) < 0.0001) return;
      this.level = level;
      // Recessed paper remains physically visible when an altar is unlit.
      this.glowMaterial.color.setRGB(0.24 + level * 0.76, 0.19 + level * 0.68, 0.11 + level * 0.47);
      this.glowMaterial.emissiveIntensity = level * 1.6;
      this.coreMaterial.emissiveIntensity = level * 1.3;
      this.coreMaterial.color.setRGB(0.08 + level * 0.3, 0.065 + level * 0.2, 0.035 + level * 0.08);
      var self = this;
      Object.keys(this.carriedMaterials).forEach(function (key) {
        self.carriedMaterials[key].emissiveIntensity = 0.08 + level * 0.34;
      });
    },
    remove: function () {
      this.el.removeObject3D('lantern');
      // Shared geometry, frame materials and maps are intentionally cached.
      // Removing one altar must not invalidate the player's other lanterns.
      if (this.glowMaterial) this.glowMaterial.dispose();
      if (this.coreMaterial) this.coreMaterial.dispose();
      Object.keys(this.carriedMaterials || {}).forEach(function (key) { this.carriedMaterials[key].dispose(); }.bind(this));
    }
  });
})();
