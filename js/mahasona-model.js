/* Original Mahasona visual: metre-scale articulated mesh, procedural PBR maps,
 * cutout fur, and distance detail. No downloaded models, images or animations.
 * Gameplay lives on the parent #sohon; all animation stays inside this rig.
 */
(function () {
  'use strict';
  var T = AFRAME.THREE;

  function random(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
  }

  function canvasTexture(size, painter, color) {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    painter(canvas.getContext('2d'), size, random(731));
    var texture = new T.CanvasTexture(canvas);
    if (color) texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 2;
    return texture;
  }

  function makeMaps() {
    var skin = canvasTexture(512, function (c, s, r) {
      c.fillStyle = '#67594f'; c.fillRect(0, 0, s, s);
      for (var i = 0; i < 11000; i++) {
        var v = 35 + Math.floor(r() * 50);
        c.fillStyle = 'rgba(' + v + ',' + (v - 7) + ',' + (v - 11) + ',0.27)';
        c.beginPath(); c.ellipse(r() * s, r() * s, 0.4 + r() * 2.6, 0.5 + r() * 1.3, r() * 3, 0, 7); c.fill();
      }
      for (var j = 0; j < 55; j++) {
        var x = r() * s, y = r() * s;
        c.strokeStyle = j % 4 ? '#463d37' : '#8a7367';
        c.lineWidth = 0.5 + r() * 1.3;
        c.beginPath(); c.moveTo(x, y);
        c.bezierCurveTo(x + 9, y + 12, x - 8, y + 23, x + 3, y + 35); c.stroke();
      }
      // Healed diagonal scars and raised edges, with no baked directional light.
      for (var k = 0; k < 5; k++) {
        c.strokeStyle = '#3e2828'; c.lineWidth = 5;
        var sx = 60 + k * 83, sy = 70 + r() * 270;
        c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + 62, sy + 108); c.stroke();
        c.strokeStyle = '#a0806c'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(sx + 3, sy); c.lineTo(sx + 64, sy + 106); c.stroke();
      }
    }, true);
    var relief = canvasTexture(512, function (c, s, r) {
      c.fillStyle = '#858585'; c.fillRect(0, 0, s, s);
      for (var i = 0; i < 18000; i++) {
        var v = 65 + Math.floor(r() * 130);
        c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        c.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
      }
    }, false);
    var cloth = canvasTexture(256, function (c, s, r) {
      c.fillStyle = '#252426'; c.fillRect(0, 0, s, s);
      for (var i = 0; i < s; i += 2) {
        c.strokeStyle = i % 4 ? '#353235' : '#17171a'; c.lineWidth = 0.6;
        c.beginPath(); c.moveTo(i, 0); c.lineTo(i, s); c.stroke();
        c.beginPath(); c.moveTo(0, i); c.lineTo(s, i); c.stroke();
      }
      for (var j = 0; j < 220; j++) {
        c.fillStyle = r() > 0.5 ? '#514639' : '#0e1012'; c.globalAlpha = 0.25;
        c.fillRect(r() * s, r() * s, 2 + r() * 10, r() * 9);
      }
      c.globalAlpha = 1;
    }, true);
    var fur = canvasTexture(256, function (c, s, r) {
      c.clearRect(0, 0, s, s);
      for (var i = 0; i < 180; i++) {
        var x = r() * s;
        var shade = 28 + Math.floor(r() * 62);
        c.strokeStyle = 'rgba(' + shade + ',' + (shade - 4) + ',' + (shade - 5) + ',0.95)';
        c.lineWidth = 0.8 + r() * 2.5;
        c.beginPath(); c.moveTo(x, 0);
        c.bezierCurveTo(x - 25, s * 0.3, x + 30, s * 0.66, x + (r() - 0.5) * 40, s * (0.65 + r() * 0.35)); c.stroke();
      }
    }, true);
    return { skin: skin, relief: relief, cloth: cloth, fur: fur };
  }

  // Merge static surfaces at each joint by material. No runtime merge dependency.
  function batch(parent, material) {
    return { parent: parent, material: material, geometries: [] };
  }
  function shape(b, geometry, position, scale, rotation) {
    var transform = new T.Object3D();
    transform.position.set.apply(transform.position, position || [0, 0, 0]);
    transform.scale.set.apply(transform.scale, scale || [1, 1, 1]);
    if (rotation) transform.rotation.set.apply(transform.rotation, rotation);
    transform.updateMatrix();
    geometry.applyMatrix4(transform.matrix);
    b.geometries.push(geometry);
  }
  function ellipsoid(b, p, s, r) {
    shape(b, new T.SphereGeometry(1, 20, 12), p, s, r);
  }
  function finish(b, shadow) {
    if (!b.geometries.length) return null;
    var arrays = { position: [], normal: [], uv: [] };
    b.geometries.forEach(function (g) {
      var geo = g.index ? g.toNonIndexed() : g;
      Object.keys(arrays).forEach(function (name) {
        var a = geo.getAttribute(name);
        for (var i = 0; i < a.array.length; i++) arrays[name].push(a.array[i]);
      });
      if (geo !== g) geo.dispose();
      g.dispose();
    });
    var merged = new T.BufferGeometry();
    Object.keys(arrays).forEach(function (name) {
      merged.setAttribute(name, new T.Float32BufferAttribute(arrays[name], name === 'uv' ? 2 : 3));
    });
    merged.computeBoundingSphere();
    var mesh = new T.Mesh(merged, b.material);
    mesh.castShadow = shadow !== false; mesh.receiveShadow = true;
    b.parent.add(mesh);
    return mesh;
  }
  function joint(parent, name, x, y, z) {
    var g = new T.Group(); g.name = name; g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g;
  }

  // Curved tapered surface, not a stack of cylinders. Asymmetry removes the
  // perfect primitive silhouette; smooth normals retain moonlight highlights.
  function torso() {
    var rings = [[-0.54, 0.26, 0.19], [-0.36, 0.29, 0.20], [-0.18, 0.33, 0.22],
      [0, 0.42, 0.26], [0.20, 0.54, 0.27], [0.35, 0.50, 0.245], [0.44, 0.26, 0.20]];
    var curve = new T.CatmullRomCurve3(rings.map(function (r) { return new T.Vector3(r[1], r[0], r[2]); }));
    var pos = [], uv = [], index = [], segments = 40, rows = 32;
    function mound(x, y, cx, cy, wx, wy) {
      return Math.exp(-Math.pow((x - cx) / wx, 2) - Math.pow((y - cy) / wy, 2));
    }
    for (var y = 0; y <= rows; y++) {
      var profile = curve.getPoint(y / rows);
      for (var i = 0; i <= segments; i++) {
        var a = i / segments * Math.PI * 2;
        var ripple = 1 + Math.sin(a * 5 + y * 0.8) * 0.012;
        var x = Math.sin(a) * profile.x * ripple, py = profile.y;
        var z = Math.cos(a) * profile.z * ripple;
        var front = Math.pow(Math.max(0, Math.cos(a)), 2);
        // Anatomical relief is sculpted into one surface. Muscles blend at
        // their borders rather than intersecting as separate spherical parts.
        var anatomy = 0;
        [-1, 1].forEach(function (side) {
          anatomy += 0.080 * mound(x, py, side * 0.23, 0.18, 0.23, 0.16);
          for (var ab = 0; ab < 3; ab++) anatomy += 0.018 * mound(x, py, side * 0.09, -0.12 - ab * 0.12, 0.08, 0.065);
        });
        anatomy -= 0.013 * mound(x, py, 0, 0.17, 0.035, 0.23);
        z += front * anatomy;
        pos.push(x, py, z);
        uv.push(i / segments, y / rows);
        if (y < rows && i < segments) {
          var k = y * (segments + 1) + i;
          index.push(k, k + 1, k + segments + 1, k + 1, k + segments + 2, k + segments + 1);
        }
      }
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
  }

  function upperArm() {
    var profiles = [[0.18, 0.003, 0.003], [0.14, 0.10, 0.10], [0.04, 0.21, 0.20], [-0.10, 0.22, 0.20],
      [-0.25, 0.165, 0.18], [-0.42, 0.11, 0.12], [-0.49, 0.10, 0.10]];
    var curve = new T.CatmullRomCurve3(profiles.map(function (p) { return new T.Vector3(p[1], p[0], p[2]); }));
    var position = [], uv = [], indices = [], segments = 24, rows = 20;
    for (var j = 0; j <= rows; j++) {
      var p = curve.getPoint(j / rows);
      for (var i = 0; i <= segments; i++) {
        var a = i / segments * Math.PI * 2;
        position.push(Math.sin(a) * p.x, p.y, Math.cos(a) * p.z + j / rows * 0.025);
        uv.push(i / segments, j / rows);
        if (j < rows && i < segments) {
          var k = j * (segments + 1) + i;
          indices.push(k, k + segments + 1, k + 1, k + 1, k + segments + 1, k + segments + 2);
        }
      }
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices); g.computeVertexNormals(); return g;
  }

  function furPatch(parent, material, count, area, seed) {
    var b = batch(parent, material), r = random(seed);
    for (var i = 0; i < count; i++) {
      var p = area(r, i), width = 0.035 + r() * 0.048;
      var length = p.length || (0.18 + r() * 0.23);
      var g = new T.PlaneGeometry(width, length, 1, 3);
      var a = g.getAttribute('position');
      for (var j = 0; j < a.count; j++) {
        var down = 0.5 - a.getY(j) / length;
        a.setX(j, a.getX(j) * (1 - 0.88 * down) + Math.sin(down * 4 + i) * 0.013);
        a.setY(j, a.getY(j) - length * 0.4);
        a.setZ(j, Math.sin(down * 2.6) * 0.045);
      }
      g.computeVertexNormals();
      shape(b, g, p.position, null, [0.05 + r() * 0.35, p.yaw || 0, (r() - 0.5) * 0.65]);
    }
    return finish(b, false);
  }

  function toothGeometry(length, radius, down) {
    var points = [new T.Vector2(radius, 0), new T.Vector2(radius * 0.85, length * 0.30),
      new T.Vector2(radius * 0.40, length * 0.76), new T.Vector2(0.001, length)];
    var g = new T.LatheGeometry(points, 8);
    if (down) g.rotateX(Math.PI);
    // Tip hooks forward instead of a perfectly straight cone.
    var p = g.getAttribute('position');
    for (var i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.pow(Math.abs(p.getY(i)) / length, 2) * length * 0.25);
    g.computeVertexNormals(); return g;
  }

  AFRAME.registerComponent('mahasona-model', {
    schema: { detailDistance: { default: 16 } },

    init: function () {
      var maps = this.maps = makeMaps();
      var materials = this.materials = {
        skin: new T.MeshStandardMaterial({ color: '#b3a49a', map: maps.skin, bumpMap: maps.relief, bumpScale: 0.012, roughness: 0.84 }),
        dark: new T.MeshStandardMaterial({ color: '#817369', map: maps.skin, bumpMap: maps.relief, bumpScale: 0.006, roughness: 0.76 }),
        nose: new T.MeshStandardMaterial({ color: '#151317', bumpMap: maps.relief, bumpScale: 0.002, roughness: 0.38 }),
        mouth: new T.MeshStandardMaterial({ color: '#200b0d', roughness: 0.40 }),
        bone: new T.MeshStandardMaterial({ color: '#c3a66c', roughness: 0.53, map: maps.relief }),
        cloth: new T.MeshStandardMaterial({ color: '#767278', map: maps.cloth, bumpMap: maps.cloth, bumpScale: 0.004, roughness: 0.98, side: T.DoubleSide }),
        sash: new T.MeshStandardMaterial({ color: '#941c25', bumpMap: maps.cloth, bumpScale: 0.003, roughness: 0.90, side: T.DoubleSide }),
        fur: new T.MeshStandardMaterial({ color: '#ffffff', map: maps.fur, alphaTest: 0.47, side: T.DoubleSide, roughness: 0.88 }),
        eye: new T.MeshStandardMaterial({ color: '#a40003', emissive: '#ed0008', emissiveIntensity: 2.8, roughness: 0.25, fog: false, toneMapped: false })
      };
      var root = this.model = new T.Group(); root.name = 'Mahasona';
      var body = joint(root, 'body');
      var chest = joint(body, 'chest', 0, 1.52, -0.015);
      var head = joint(chest, 'head', 0, 0.59, 0.045);
      var jaw = joint(head, 'jaw', 0, -0.035, 0.11);
      var skin = batch(chest, materials.skin);
      shape(skin, torso());
      // Trapezius meets the neck at the back; chest/abdomen are one surface.
      [-1, 1].forEach(function (s) {
        ellipsoid(skin, [s * 0.18, 0.40, -0.04], [0.28, 0.15, 0.20], [0, 0, s * -0.30]);
      });
      ellipsoid(skin, [0, 0.42, 0], [0.205, 0.22, 0.18]);
      finish(skin);
      var headSkin = batch(head, materials.dark);
      ellipsoid(headSkin, [0, 0.105, -0.035], [0.285, 0.285, 0.255]);
      // Wide bear muzzle, round ears and heavy brow; no mask or human skull.
      ellipsoid(headSkin, [-0.105, -0.015, 0.25], [0.145, 0.105, 0.22]);
      ellipsoid(headSkin, [0.105, -0.015, 0.25], [0.145, 0.105, 0.22]);
      [-1, 1].forEach(function (s) {
        ellipsoid(headSkin, [s * 0.235, 0.30, -0.025], [0.093, 0.10, 0.058], [0, 0, s * -0.17]);
        ellipsoid(headSkin, [s * 0.14, 0.18, 0.205], [0.16, 0.067, 0.09], [0, 0, s * 0.20]);
        ellipsoid(headSkin, [s * 0.23, -0.015, 0.10], [0.10, 0.16, 0.16]);
      });
      finish(headSkin);
      var nose = batch(head, materials.nose);
      ellipsoid(nose, [0, 0.025, 0.457], [0.115, 0.073, 0.067]); finish(nose);
      var cavity = batch(head, materials.mouth);
      ellipsoid(cavity, [0, -0.115, 0.24], [0.185, 0.105, 0.17]); finish(cavity);
      var mandible = batch(jaw, materials.dark);
      ellipsoid(mandible, [0, -0.12, 0.16], [0.19, 0.071, 0.235]); finish(mandible);
      var upperTeeth = batch(head, materials.bone), lowerTeeth = batch(jaw, materials.bone);
      for (var t = 0; t < 10; t++) {
        var x = (t - 4.5) * 0.031;
        shape(upperTeeth, toothGeometry(t === 1 || t === 8 ? 0.16 : 0.045 + (t % 3) * 0.008, t === 1 || t === 8 ? 0.028 : 0.014, true), [x, -0.050, 0.39 - Math.abs(x) * 0.27]);
        shape(lowerTeeth, toothGeometry(t === 1 || t === 8 ? 0.083 : 0.035, 0.012, false), [x, -0.072, 0.32 - Math.abs(x) * 0.23]);
      }
      finish(upperTeeth); finish(lowerTeeth);
      var eyeBatch = batch(head, materials.eye);
      [-1, 1].forEach(function (s) {
        ellipsoid(eyeBatch, [s * 0.142, 0.125, 0.259], [0.044, 0.021, 0.018], [0, 0, s * -0.17]);
      });
      this.eyes = finish(eyeBatch, false); this.eyes.name = 'blood-red-eyes';

      var arms = [], elbows = [], legs = [], knees = [];
      [-1, 1].forEach(function (s, side) {
        var arm = joint(chest, side ? 'armR' : 'armL', s * 0.51, 0.25, 0);
        var upper = batch(arm, materials.skin);
        shape(upper, upperArm(), [s * 0.04, 0, 0], null, [0, 0, s * 0.08]);
        finish(upper);
        var elbow = joint(arm, 'elbow', s * 0.08, -0.46, 0.02);
        var fore = batch(elbow, materials.skin);
        ellipsoid(fore, [0, -0.19, 0.025], [0.135, 0.27, 0.14]);
        ellipsoid(fore, [0, -0.46, 0.045], [0.155, 0.19, 0.085]);
        var nails = batch(elbow, materials.bone);
        for (var f = 0; f < 4; f++) {
          var fx = (f - 1.5) * 0.079;
          ellipsoid(fore, [fx, -0.62 - (f % 3) * 0.014, 0.09], [0.036, 0.13, 0.041], [-0.22, 0, (f - 1.5) * -0.06]);
          shape(nails, toothGeometry(0.14, 0.024, true), [fx, -0.71 - (f % 3) * 0.014, 0.115], null, [-0.25, 0, 0]);
        }
        ellipsoid(fore, [s * -0.17, -0.47, 0.11], [0.058, 0.13, 0.058], [0, 0, s * -0.60]);
        shape(nails, toothGeometry(0.10, 0.023, true), [s * -0.205, -0.54, 0.14], null, [-0.3, 0, s * -0.35]);
        finish(fore); finish(nails);
        arms.push(arm); elbows.push(elbow);
        var leg = joint(body, side ? 'legR' : 'legL', s * 0.22, 1.01, 0);
        var thigh = batch(leg, materials.skin);
        ellipsoid(thigh, [0, -0.20, 0], [0.215, 0.33, 0.215]); finish(thigh);
        var knee = joint(leg, 'knee', 0, -0.43, 0);
        var shin = batch(knee, materials.skin);
        ellipsoid(shin, [0, -0.20, -0.015], [0.123, 0.27, 0.135]);
        ellipsoid(shin, [0, -0.47, 0.13], [0.15, 0.10, 0.25]); finish(shin);
        legs.push(leg); knees.push(knee);
      });
      // Traditional wrapped dark cloth, torn geometry at the hem and a red sash.
      var skirt = this.skirt = joint(body, 'wrapped-cloth', 0, 1.03, 0);
      var wrap = batch(skirt, materials.cloth);
      for (var panel = 0; panel < 14; panel++) {
        var a = panel / 14 * Math.PI * 2, h = 0.39 + random(panel + 31)() * 0.27;
        var g = new T.PlaneGeometry(0.17, h, 2, 3), gp = g.getAttribute('position');
        for (var v = 0; v < gp.count; v++) {
          var down = 0.5 - gp.getY(v) / h;
          gp.setY(v, gp.getY(v) - h * 0.42 + (down > 0.9 ? Math.sin(v * 7 + panel) * 0.047 : 0));
          gp.setZ(v, Math.sin(gp.getX(v) * 35 + panel) * 0.018 + down * 0.055);
        }
        g.computeVertexNormals();
        shape(wrap, g, [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.24], null, [0, a, 0]);
      }
      finish(wrap);
      var sash = batch(skirt, materials.sash);
      shape(sash, new T.CylinderGeometry(1, 1, 0.13, 32, 1, true), [0, 0.05, 0], [0.36, 1, 0.255]);
      ellipsoid(sash, [-0.16, 0.04, 0.255], [0.075, 0.075, 0.043]);
      shape(sash, new T.PlaneGeometry(0.11, 0.42, 2, 4), [-0.14, -0.17, 0.29], null, [0.10, 0, -0.16]); finish(sash);

      var headFur = furPatch(head, materials.fur, 130, function (r) {
        var a = r() * Math.PI * 2, y = 0.05 + r() * 0.29;
        return { position: [Math.sin(a) * 0.27, y, Math.cos(a) * 0.21 - 0.05], yaw: a, length: 0.14 + r() * 0.21 };
      }, 72);
      var backFur = furPatch(chest, materials.fur, 130, function (r) {
        var a = Math.PI * (0.52 + r() * 0.96);
        return { position: [Math.sin(a) * (0.28 + r() * 0.24), 0.12 + r() * 0.48, Math.cos(a) * 0.245 - 0.04], yaw: a, length: 0.24 + r() * 0.24 };
      }, 81);
      this.furMeshes = [headFur, backFur];
      this.rig = { body: body, chest: chest, head: head, jaw: jaw, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], elbows: elbows, knees: knees };
      this.el.setObject3D('mahasona', root);
      this.phase = 0; this.breath = 0; this.roar = 0; this.lodTimer = 0;
      this.stepIndex = -1; this.wasMoving = false;
      this.cameraPosition = new T.Vector3(); this.worldPosition = new T.Vector3();
      this.metrics = { triangles: 0, drawCalls: 0, textures: 4 };
      root.traverse(function (o) {
        if (o.isMesh) { this.metrics.drawCalls++; this.metrics.triangles += o.geometry.getAttribute('position').count / 3; }
      }.bind(this));
      this.onReset = function () { this.phase = 0; this.breath = 0; this.roar = 0; this.stepIndex = -1; this.wasMoving = false; this.rig.head.rotation.set(0, 0, 0); this.pose(0, 0, 'lurk', 0); }.bind(this);
      window.addEventListener('ms-reset', this.onReset);
      this.pose(0, 0, 'lurk', 0);
    },

    pose: function (dt, speed, state, attention) {
      var r = this.rig, running = state === 'chase', moving = speed > 0.15;
      this.breath += dt * (running ? 4.2 : 1.7);
      this.phase += dt * speed * (running ? 2.8 : 5.0);
      var contact = Math.floor(this.phase / Math.PI);
      // Footfalls follow the visible gait, not an unrelated audio timer.
      // An active GLB owns its own clip contacts, so the fallback stays silent.
      if (dt > 0 && moving && this.model.visible && window.MS && window.MS.playing &&
          (!this.wasMoving || contact !== this.stepIndex)) {
        window.dispatchEvent(new CustomEvent('ms-demon-step', {
          detail: { foot: contact % 2 ? 'right' : 'left', speed: speed, state: state }
        }));
      }
      this.stepIndex = contact; this.wasMoving = moving;
      var step = Math.sin(this.phase), opposite = Math.sin(this.phase + Math.PI);
      var stride = moving ? (running ? 0.78 : 0.29) : 0;
      var breathe = Math.sin(this.breath);
      this.roar += ((state === 'roar' ? 1 : 0) - this.roar) * Math.min(1, dt * 7);
      r.body.position.y = moving ? Math.abs(Math.cos(this.phase)) * (running ? 0.04 : 0.016) : 0;
      r.chest.rotation.set((running ? 0.15 : 0.035) - this.roar * 0.13, step * stride * 0.08, moving ? step * 0.018 : 0);
      r.chest.scale.set(1 + breathe * 0.009, 1 + breathe * 0.004, 1 + breathe * 0.025);
      r.head.rotation.x = -0.05 + breathe * 0.022 - this.roar * 0.26;
      r.head.rotation.y += (attention - r.head.rotation.y) * Math.min(1, dt * 13);
      r.head.rotation.z = Math.sin(this.breath * 0.4) * 0.025;
      r.jaw.rotation.x = 0.10 + (breathe + 1) * 0.025 + this.roar * 0.67;
      r.armL.rotation.set(-step * stride * 0.75 - this.roar * 0.30, 0, -0.16 - this.roar * 0.16);
      r.armR.rotation.set(step * stride * 0.75 - this.roar * 0.30, 0, 0.16 + this.roar * 0.16);
      r.elbows[0].rotation.x = -0.16 - Math.max(0, opposite) * stride * 0.50;
      r.elbows[1].rotation.x = -0.16 - Math.max(0, step) * stride * 0.50;
      r.legL.rotation.x = step * stride; r.legR.rotation.x = -step * stride;
      r.knees[0].rotation.x = Math.max(0, -step) * stride * 1.5;
      r.knees[1].rotation.x = Math.max(0, step) * stride * 1.5;
      this.skirt.rotation.z = moving ? step * 0.025 : 0;
    },

    tick: function (time, dtMs) {
      if (!this.rig) return;
      var ai = this.el.components['sohon-ai'];
      var active = window.MS && window.MS.playing;
      var dt = Math.min((dtMs || 0) / 1000, 0.05);
      this.pose(dt, active && ai ? ai.speed : 0, active && ai ? ai.state : 'lurk', ai ? ai.headYaw : 0);
      // No pulsing/flashing eyes. Distant detail is hidden, eyes remain visible.
      this.lodTimer -= dt;
      if (this.lodTimer <= 0 && this.el.sceneEl.camera) {
        this.lodTimer = 0.25;
        this.el.sceneEl.camera.getWorldPosition(this.cameraPosition);
        this.el.object3D.getWorldPosition(this.worldPosition);
        var detailed = this.cameraPosition.distanceToSquared(this.worldPosition) < this.data.detailDistance * this.data.detailDistance;
        this.furMeshes.forEach(function (mesh) { mesh.visible = detailed; });
      }
    },

    remove: function () {
      window.removeEventListener('ms-reset', this.onReset);
      this.el.removeObject3D('mahasona');
      if (this.model) this.model.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      Object.keys(this.materials || {}).forEach(function (k) { this.materials[k].dispose(); }.bind(this));
      Object.keys(this.maps || {}).forEach(function (k) { this.maps[k].dispose(); }.bind(this));
    }
  });
})();
