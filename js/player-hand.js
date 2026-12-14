/* Original first-person right hand, posed around the carried lantern's ring.
 * Geometry is built once and stays with the existing camera-attached lantern.
 * This is a visual grip, not controller tracking or a replacement for controls.
 */
(function () {
  'use strict';
  var T = AFRAME.THREE;

  function texture(size, paint) {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    var ctx = canvas.getContext('2d'), seed = 624817;
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    paint(ctx, size, rand);
    var map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 2;
    return map;
  }

  function ellipsoid(parent, name, material, position, size, rotation, segments) {
    var mesh = new T.Mesh(new T.SphereGeometry(1, segments || 16, 10), material);
    mesh.name = name;
    mesh.geometry.scale(size[0], size[1], size[2]);
    mesh.position.fromArray(position);
    if (rotation) mesh.rotation.fromArray(rotation);
    parent.add(mesh);
    return mesh;
  }

  function softSurfaceFill(mesh) {
    var geometry = mesh.geometry, positions = geometry.attributes.position;
    var normals = geometry.attributes.normal, values = new Float32Array(positions.count * 3);
    var normal = new T.Vector3(), point = new T.Vector3(), toLamp = new T.Vector3();
    var lamp = new T.Vector3(0, 0.19, 0), fill = new T.Vector3(-0.35, 0.7, 0.62).normalize();
    for (var i = 0; i < positions.count; i++) {
      normal.fromBufferAttribute(normals, i).normalize();
      point.fromBufferAttribute(positions, i);
      toLamp.copy(lamp).sub(point).normalize();
      // Fixed relative to the camera-attached lantern: soft upper fill and
      // warm light from below describe the fingers without near-field glare.
      var light = Math.min(1, 0.64 + 0.24 * normal.dot(fill) + 0.16 * Math.max(0, normal.dot(toLamp)));
      values[i * 3] = values[i * 3 + 1] = values[i * 3 + 2] = light;
    }
    geometry.setAttribute('color', new T.BufferAttribute(values, 3));
    var material = mesh.material;
    material.vertexColors = true;
    material.onBeforeCompile = function (shader) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif');
    };
    material.customProgramCacheKey = function () { return 'player-hand-soft-surface-fill-v1'; };
    material.needsUpdate = true;
  }

  AFRAME.registerComponent('player-lantern-hand', {
    init: function () {
      var G = window.MSCharacterGeometry;
      this.model = new T.Group(); this.model.name = 'player-lantern-grip';
      this.gripPoint = new T.Vector3(0, 0.4173, 0);
      this.wristPoint = new T.Vector3(0.065, 0.426, 0.102);
      this.fingerContacts = [];
      this.maps = {
        skin: texture(256, function (ctx, size, rand) {
          ctx.fillStyle = '#bba18a'; ctx.fillRect(0, 0, size, size);
          for (var i = 0; i < 6500; i++) {
            ctx.fillStyle = rand() < 0.5 ? 'rgba(56,34,22,.10)' : 'rgba(247,220,188,.12)';
            ctx.beginPath(); ctx.ellipse(rand() * size, rand() * size, 0.25 + rand() * 0.65, 0.25 + rand() * 0.45, rand() * 3, 0, Math.PI * 2); ctx.fill();
          }
          ctx.strokeStyle = 'rgba(86,52,33,.13)'; ctx.lineWidth = 0.7;
          for (var line = 0; line < 18; line++) {
            var x = rand() * size, y = rand() * size;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 8, y + 3, x + 19, y + rand() * 8); ctx.stroke();
          }
        }),
        cloth: texture(128, function (ctx, size, rand) {
          ctx.fillStyle = '#7d8073'; ctx.fillRect(0, 0, size, size);
          for (var x = 0; x < size; x += 2) { ctx.fillStyle = x % 4 ? '#8d8e7e' : '#666d62'; ctx.fillRect(x, 0, 1, size); }
          for (var y = 0; y < size; y += 3) { ctx.fillStyle = 'rgba(25,29,24,.25)'; ctx.fillRect(0, y, size, 1); }
          for (var i = 0; i < 350; i++) { ctx.fillStyle = 'rgba(225,217,192,.10)'; ctx.fillRect(rand() * size, rand() * size, 1, 3); }
        })
      };
      // The gameplay point light is close to the first-person mesh. Low
      // reflected response and restrained oil-driven fill avoid clipped skin.
      this.materials = {
        skin: new T.MeshPhysicalMaterial({ color: new T.Color('#c59065').multiplyScalar(0.0012),
          map: this.maps.skin, bumpMap: this.maps.skin, bumpScale: 0.00012,
          roughness: 1, metalness: 0, specularIntensity: 0,
          emissive: '#c59065', emissiveMap: this.maps.skin, emissiveIntensity: 0.5 }),
        nails: new T.MeshPhysicalMaterial({ color: new T.Color('#cfb59a').multiplyScalar(0.001),
          roughness: 0.9, metalness: 0, specularIntensity: 0,
          emissive: '#bda18a', emissiveIntensity: 0.34 }),
        creases: new T.MeshBasicMaterial({ color: '#59402e' }),
        cloth: new T.MeshPhysicalMaterial({ color: new T.Color('#59614e').multiplyScalar(0.001),
          map: this.maps.cloth, bumpMap: this.maps.cloth, bumpScale: 0.0003,
          roughness: 1, metalness: 0, specularIntensity: 0,
          emissive: '#59614e', emissiveMap: this.maps.cloth, emissiveIntensity: 0.25 })
      };
      var skin = [], nails = [], creases = [], cloth = [];
      var root = this.model, M = this.materials;

      skin.push(ellipsoid(root, 'palm', M.skin, [0.012, 0.446, 0.043], [0.040, 0.020, 0.034], [0, -0.16, -0.10]));
      skin.push(ellipsoid(root, 'thumb-pad', M.skin, [0.040, 0.438, 0.060], [0.024, 0.019, 0.030], [0, -0.35, -0.35]));
      skin.push(ellipsoid(root, 'wrist-transition', M.skin, [0.052, 0.430, 0.082], [0.025, 0.021, 0.031], [0.1, -0.42, 0.2]));
      skin.push(G.tube(root, 'forearm', M.skin, [
        [0.057, 0.430, 0.088, 0.021], [0.079, 0.410, 0.115, 0.023],
        [0.112, 0.365, 0.148, 0.029], [0.156, 0.305, 0.197, 0.034]
      ], 12, 18));

      // The ring is an oval in XY, rotated 15 degrees with the lantern.
      // Each finger follows its local arc, curling around the metal rather
      // than ending in a flat fist above a disconnected handle.
      var yaw = Math.PI / 12, names = ['index', 'middle', 'ring', 'little'];
      [-0.019, -0.006, 0.007, 0.019].forEach(function (x, i) {
        var ringX = x * Math.cos(yaw), ringZ = -x * Math.sin(yaw);
        var arcY = 0.38556 + 0.031733 * Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.0220752, 2)));
        var width = i === 3 ? 0.0071 : i === 0 ? 0.008 : 0.0085;
        var points = [
          [ringX + 0.004, arcY + 0.031, ringZ + 0.032, width],
          [ringX, arcY + 0.024, ringZ + 0.013, width],
          [ringX, arcY + 0.011, ringZ - 0.006, width * 0.97],
          [ringX, arcY - 0.001, ringZ - 0.010, width * 0.92],
          [ringX, arcY - 0.010, ringZ + 0.001, width * 0.85],
          [ringX + 0.001, arcY - 0.003, ringZ + 0.015, width * 0.62]
        ];
        skin.push(G.tube(root, names[i] + '-finger', M.skin, points, 10, 18));
        skin.push(ellipsoid(root, names[i] + '-knuckle', M.skin,
          [ringX + 0.002, arcY + 0.025, ringZ + 0.018], [width * 1.08, width * 0.95, width * 1.2], null, 10));
        nails.push(ellipsoid(root, names[i] + '-nail', M.nails,
          [ringX + 0.001, arcY - 0.0105, ringZ + 0.010], [width * 0.63, 0.00125, width * 0.85], [-0.55, 0, 0], 12));
        this.fingerContacts.push(new T.Vector3(ringX, arcY, ringZ));
        creases.push(G.tube(root, names[i] + '-crease', M.creases, [
          [ringX - width * 0.55, arcY + 0.028, ringZ + 0.024, 0.00032],
          [ringX, arcY + 0.029, ringZ + 0.025, 0.0004],
          [ringX + width * 0.55, arcY + 0.027, ringZ + 0.024, 0.00028]
        ], 5, 6));
      }, this);

      skin.push(G.tube(root, 'opposing-thumb', M.skin, [
        [0.043, 0.447, 0.059, 0.014], [0.035, 0.461, 0.047, 0.012],
        [0.016, 0.460, 0.036, 0.011], [-0.002, 0.444, 0.031, 0.009],
        [-0.010, 0.428, 0.026, 0.006]
      ], 10, 20));
      nails.push(ellipsoid(root, 'thumb-nail', M.nails, [-0.005, 0.436, 0.034], [0.0065, 0.0085, 0.0015], [0.15, 0.2, -0.4], 12));
      creases.push(G.tube(root, 'thumb-fold', M.creases, [
        [0.032, 0.448, 0.076, 0.00045], [0.038, 0.441, 0.077, 0.00055], [0.044, 0.435, 0.072, 0.00035]
      ], 5, 8));

      // A cuff conceals the lower forearm and exits the right edge of the
      // desktop view. No exposed cut end floats beside the lantern.
      cloth.push(G.tube(root, 'woven-sleeve', M.cloth, [
        [0.141, 0.324, 0.183, 0.036], [0.153, 0.305, 0.199, 0.039],
        [0.196, 0.254, 0.245, 0.044], [0.250, 0.200, 0.298, 0.048],
        [0.292, 0.159, 0.343, 0.050]
      ], 12, 20));
      cloth.push(G.tube(root, 'folded-cuff', M.cloth, [
        [0.136, 0.332, 0.177, 0.037], [0.142, 0.323, 0.184, 0.039], [0.151, 0.309, 0.195, 0.039]
      ], 12, 6));

      G.merge(root, 'player-hand-skin', M.skin, skin);
      G.merge(root, 'player-hand-nails', M.nails, nails);
      G.merge(root, 'player-hand-creases', M.creases, creases);
      G.merge(root, 'player-hand-sleeve', M.cloth, cloth);
      this.metrics = { triangles: 0, drawCalls: 0, textures: 2 };
      var self = this;
      root.traverse(function (mesh) {
        if (!mesh.isMesh) return;
        mesh.castShadow = mesh.receiveShadow = false;
        if (mesh.material !== M.creases) softSurfaceFill(mesh);
        self.metrics.triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
        self.metrics.drawCalls++;
      });
      this.el.setObject3D('hand', root);
      this.level = -1;
      this.setGlow(1);
    },

    setGlow: function (level) {
      level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
      if (Math.abs(level - this.level) < 0.0001) return;
      this.level = level;
      this.materials.skin.emissiveIntensity = 0.17 + level * 0.33;
      this.materials.nails.emissiveIntensity = 0.13 + level * 0.21;
      this.materials.cloth.emissiveIntensity = 0.12 + level * 0.13;
    },

    remove: function () {
      this.el.removeObject3D('hand');
      if (this.model) this.model.traverse(function (mesh) { if (mesh.isMesh) mesh.geometry.dispose(); });
      var self = this;
      Object.keys(this.materials || {}).forEach(function (key) { self.materials[key].dispose(); });
      Object.keys(this.maps || {}).forEach(function (key) { self.maps[key].dispose(); });
    }
  });
})();
