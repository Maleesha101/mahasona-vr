/* Original nuga / banyan tree: sculpted wood, buttress roots, suspended
 * aerial roots and individual leaf sprigs. Built once; four render batches.
 * The three leaf entities retain the existing daylight-foliage hooks. */
(function () {
  'use strict';
  var T = AFRAME.THREE;

  function random(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
  }

  function canvasMap(size, paint) {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    paint(canvas.getContext('2d'), size, random(86317));
    var map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }

  function barkMap() {
    var map = canvasMap(512, function (c, size, rand) {
      c.fillStyle = '#9a8b70'; c.fillRect(0, 0, size, size);
      for (var i = 0; i < 170; i++) {
        var x = rand() * size, w = 0.8 + rand() * 5;
        c.strokeStyle = i % 3 ? 'rgba(52,43,31,.35)' : 'rgba(220,203,164,.36)';
        c.lineWidth = w; c.beginPath(); c.moveTo(x, -10);
        c.bezierCurveTo(x + 9, 130, x - 12, 320, x + rand() * 10 - 5, 522); c.stroke();
      }
      for (var speck = 0; speck < 18000; speck++) {
        c.fillStyle = rand() < 0.5 ? 'rgba(38,35,25,.10)' : 'rgba(241,225,192,.13)';
        c.fillRect(rand() * size, rand() * size, 0.5 + rand() * 1.5, 1 + rand() * 3.5);
      }
      for (var knot = 0; knot < 7; knot++) {
        c.save(); c.translate(rand() * size, 30 + rand() * 450); c.rotate(rand() * 0.2 - 0.1);
        for (var ring = 6; ring > 0; ring--) {
          c.strokeStyle = ring % 2 ? 'rgba(57,45,29,.28)' : 'rgba(207,187,143,.32)';
          c.lineWidth = 1.4; c.beginPath(); c.ellipse(0, 0, 2 + ring * 1.8, 5 + ring * 4.3, 0, 0, Math.PI * 2); c.stroke();
        }
        c.restore();
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    return map;
  }

  function leafMap() {
    return canvasMap(512, function (c) {
      c.clearRect(0, 0, 512, 512);
      c.strokeStyle = '#657142'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(252, 488); c.quadraticCurveTo(274, 268, 256, 53); c.stroke();
      function leaf(x, y, angle, length, width, shade) {
        c.save(); c.translate(x, y); c.rotate(angle);
        var fill = c.createLinearGradient(-width / 2, 0, width / 2, 0);
        fill.addColorStop(0, '#263f24'); fill.addColorStop(0.48, shade); fill.addColorStop(1, '#344e2c');
        c.fillStyle = fill; c.beginPath(); c.moveTo(0, length * 0.48);
        c.bezierCurveTo(-width * 0.68, length * 0.18, -width * 0.51, -length * 0.28, 0, -length * 0.55);
        c.bezierCurveTo(width * 0.49, -length * 0.28, width * 0.67, length * 0.19, 0, length * 0.48); c.fill();
        c.strokeStyle = 'rgba(177,183,113,.65)'; c.lineWidth = 1.7;
        c.beginPath(); c.moveTo(0, length * 0.43); c.lineTo(0, -length * 0.47); c.stroke();
        c.lineWidth = 0.75; c.strokeStyle = 'rgba(156,169,99,.35)';
        for (var v = 0; v < 6; v++) {
          var yy = length * (0.29 - v * 0.115), span = width * (0.41 - Math.abs(v - 2.2) * 0.045);
          c.beginPath(); c.moveTo(0, yy); c.quadraticCurveTo(-span * 0.55, yy - length * 0.07, -span, yy - length * 0.14);
          c.moveTo(0, yy); c.quadraticCurveTo(span * 0.55, yy - length * 0.07, span, yy - length * 0.14); c.stroke();
        }
        c.restore();
      }
      leaf(198, 370, -0.83, 156, 86, '#627849');
      leaf(326, 340, 0.88, 155, 88, '#56763f');
      leaf(185, 250, -0.95, 158, 90, '#5c7745');
      leaf(333, 218, 0.90, 150, 82, '#6b824d');
      leaf(207, 133, -0.68, 138, 78, '#52703c');
      leaf(308, 111, 0.75, 126, 76, '#627c42');
      leaf(255, 62, -0.06, 107, 64, '#70894b');
    });
  }

  // A broad root web, rather than a round tube laid over the ground.
  function buttress(angle, extent) {
    var positions = [], uv = [], indices = [], rows = 10, radial = 10;
    for (var row = 0; row <= rows; row++) {
      var t = row / rows, a = angle + Math.sin(t * 2.7) * 0.11;
      var r = 0.53 + t * (extent - 0.53), width = 0.035 + Math.pow(1 - t, 1.4) * 0.29;
      var height = 0.045 + Math.pow(1 - t, 2.15) * 1.65;
      for (var j = 0; j <= radial; j++) {
        var phase = j / radial * Math.PI * 2, across = Math.sin(phase) * width;
        positions.push(Math.cos(a) * r - Math.sin(a) * across,
          0.018 + (1 + Math.cos(phase)) * height * 0.5,
          Math.sin(a) * r + Math.cos(a) * across);
        uv.push(j / radial, t);
        if (row < rows && j < radial) {
          var at = row * (radial + 1) + j, next = at + radial + 1;
          indices.push(at, at + 1, next, at + 1, next + 1, next);
        }
      }
    }
    for (var cap = 0; cap < 2; cap++) {
      var first = (cap ? rows : 0) * (radial + 1), center = positions.length / 3;
      var centerX = 0, centerY = 0, centerZ = 0;
      for (var edge = 0; edge < radial; edge++) {
        centerX += positions[(first + edge) * 3]; centerY += positions[(first + edge) * 3 + 1]; centerZ += positions[(first + edge) * 3 + 2];
      }
      positions.push(centerX / radial, centerY / radial, centerZ / radial); uv.push(0.5, cap);
      for (var side = 0; side < radial; side++) {
        if (cap) indices.push(center, first + side, first + side + 1);
        else indices.push(center, first + side + 1, first + side);
      }
    }
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(indices); geo.computeVertexNormals();
    return geo;
  }

  AFRAME.registerComponent('banyan-tree', {
    init: function () {
      var G = window.MSCharacterGeometry, rand = random(194819), self = this;
      this.ready = false;
      this.model = new T.Group(); this.model.name = 'nuga-wood';
      this.maps = { bark: barkMap(), leaves: leafMap() };
      this.materials = { bark: new T.MeshStandardMaterial({
        map: this.maps.bark, bumpMap: this.maps.bark, bumpScale: 0.055,
        color: '#c3bba5', roughness: 1, vertexColors: true
      }), leaves: [] };
      this.foliageMeshes = []; this.leafEntities = [];
      var wood = [], crowns = [], root = this.model, bark = this.materials.bark;
      wood.push(G.loft(root, 'lobed-ancient-trunk', bark,
        [[0,1.13,1.01],[0.4,1.08,0.99],[1.25,0.87,0.85],[2.5,0.73,0.72],[3.7,0.65,0.62],[4.6,0.48,0.45],[5.35,0.27,0.29]], 40, 38,
        function (x, y, z, u, v) {
          var a = u * Math.PI * 2;
          var lobe = 1 + 0.105 * Math.sin(a * 5 + v * 1.3) + 0.055 * Math.sin(a * 9 - v * 4) + 0.022 * Math.sin(a * 21 + y * 2);
          return [x * lobe + 0.12 * Math.sin(y * 0.8), y, z * lobe + 0.09 * Math.sin(y * 1.1)];
        }));
      for (var b = 0; b < 8; b++) {
        var ba = b / 8 * Math.PI * 2 + 0.13 * Math.sin(b * 2.1);
        var web = new T.Mesh(buttress(ba, 1.78 + rand() * 0.18), bark); web.name = 'buttress-root'; root.add(web); wood.push(web);
      }
      for (var column = 0; column < 4; column++) {
        var ca = column * Math.PI * 0.5 + 0.5, cx = Math.cos(ca), cz = Math.sin(ca);
        wood.push(G.tube(root, 'fused-root-column', bark,
          [[cx*0.98,0.13,cz*0.98,0.22],[cx*0.88,1.5,cz*0.90,0.19],[cx*0.74,2.9,cz*0.72,0.16],[cx*0.44,4.2,cz*0.50,0.11]], 8, 16));
      }
      wood.push(G.tube(root, 'central-leader', bark, [[0.10,4.6,-0.02,0.34],[-0.12,5.45,0.18,0.22],[0.25,6.5,-0.03,0.12],[0.1,7.25,0.3,0.012]], 10, 18));
      for (var limb = 0; limb < 8; limb++) {
        var a = limb * Math.PI / 4 + 0.16 * Math.sin(limb * 1.9);
        var dx = Math.cos(a), dz = Math.sin(a), sy = 3.25 + (limb % 3) * 0.46;
        var tipY = 5.9 + Math.sin(limb * 2.4) * 0.38;
        var mainPoints = [[dx*0.30,sy,dz*0.32,0.37],[dx*1.15,sy+0.62,dz*1.20,0.29],
          [dx*2.37,5.18,dz*2.22,0.19],[dx*3.56,tipY,dz*3.50,0.075]];
        wood.push(G.tube(root, 'sweeping-main-limb', bark, mainPoints, 12, 20));
        var limbCurve = new T.CatmullRomCurve3(mainPoints.map(function (point) { return new T.Vector3(point[0], point[1], point[2]); }));
        for (var fork = -1; fork <= 1; fork += 2) {
          var fa = a + fork * (0.25 + rand() * 0.14), fx = Math.cos(fa), fz = Math.sin(fa);
          var endR = 4.12 + rand() * 0.43, endY = 6.45 + rand() * 0.52;
          var forkStart = limbCurve.getPoint(0.62);
          var forkPoints = [[forkStart.x,forkStart.y,forkStart.z,0.15],
            [fx*3.1,5.78,fz*3.02,0.105],[fx*endR,endY,fz*endR,0.021]];
          wood.push(G.tube(root, 'branch-fork', bark, forkPoints, 8, 12));
          var forkCurve = new T.CatmullRomCurve3(forkPoints.map(function (point) { return new T.Vector3(point[0], point[1], point[2]); }));
          var twigStart = forkCurve.getPoint(0.70);
          wood.push(G.tube(root, 'fine-twig', bark,
            [[twigStart.x,twigStart.y,twigStart.z,0.044],[fx*(endR+0.2),endY+0.23,fz*(endR+0.1),0.025],[fx*(endR+0.5),endY+0.5,fz*(endR+0.4),0.006]], 5, 7));
          crowns.push([fx*(endR-0.4), endY+0.27, fz*(endR-0.4), 1.22, 0.85, 1.15]);
        }
        for (var strand = 0; strand < 3; strand++) {
          // Reuse the actual limb curve, including its differing height.
          // Begin just inside its lower surface so no suspended root floats.
          var along = 0.50 + strand * 0.15, branchPoint = limbCurve.getPoint(along);
          var profileAt = along * (mainPoints.length - 1), profileIndex = Math.min(mainPoints.length - 2, Math.floor(profileAt));
          var profileMix = profileAt - profileIndex;
          var branchRadius = T.MathUtils.lerp(mainPoints[profileIndex][3], mainPoints[profileIndex+1][3], profileMix);
          var rx = branchPoint.x, rz = branchPoint.z, top = branchPoint.y - branchRadius * 0.60;
          var bottom = 2.5 + rand() * 0.75;
          wood.push(G.tube(root, 'hanging-aerial-root', bark,
            [[rx,top,rz,0.026],[rx+0.07*Math.sin(limb),top-0.9,rz+0.08,0.020],[rx-0.06,(top+bottom)*0.5,rz+0.10,0.014],[rx-0.02,bottom,rz+0.04,0.005]], 5, 12));
        }
      }
      crowns.push([0.1,7.33,0.2,2.0,0.82,1.8],[-1.8,7.05,0.9,1.5,0.85,1.5],[1.6,7.0,-1.2,1.7,0.8,1.45]);
      var merged = G.merge(root, 'nuga-trunk-branches-and-roots', bark, wood);
      var positions = merged.geometry.attributes.position, colors = new Float32Array(positions.count * 3), color = new T.Color();
      var mossColor = new T.Color('#71805a');
      for (var v = 0; v < positions.count; v++) {
        var y = positions.getY(v), moss = Math.max(0, 1 - y / 1.1) * (0.5 + 0.5 * Math.sin(positions.getX(v) * 4 + positions.getZ(v) * 3));
        color.set('#c8c1ae').lerp(mossColor, moss * 0.6);
        colors[v*3]=color.r; colors[v*3+1]=color.g; colors[v*3+2]=color.b;
      }
      merged.geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
      merged.castShadow = merged.receiveShadow = true;
      this.el.setObject3D('banyan', root);

      this.leafGeometry = new T.PlaneGeometry(1, 1, 1, 2);
      var lp = this.leafGeometry.attributes.position;
      for (var p = 0; p < lp.count; p++) lp.setZ(p, 0.065 * Math.abs(lp.getY(p)) * 2);
      this.leafGeometry.computeVertexNormals();
      var item = new T.Object3D(), tint = new T.Color(), perBatch = 700;
      for (var batch = 0; batch < 3; batch++) {
        var material = new T.MeshStandardMaterial({ map: this.maps.leaves, color: '#bec8a5',
          roughness: 1, side: T.DoubleSide, alphaTest: 0.45, alphaToCoverage: true,
          transparent: false, depthWrite: true, emissive: '#17300e', emissiveIntensity: 0.08 });
        material.forceSinglePass = true; this.materials.leaves.push(material);
        var leaves = new T.InstancedMesh(this.leafGeometry, material, perBatch);
        leaves.name = 'nuga-leaf-sprigs-' + batch; leaves.castShadow = false; leaves.receiveShadow = false;
        for (var instance = 0; instance < perBatch; instance++) {
          var crown = crowns[(instance * 7 + batch * 5) % crowns.length];
          var az = rand() * Math.PI * 2, elevation = rand() * 2 - 1, reach = Math.pow(rand(), 0.36);
          var horizontal = Math.sqrt(1 - elevation * elevation) * reach;
          item.position.set(crown[0] + Math.cos(az) * crown[3] * horizontal,
            crown[1] + elevation * crown[4] * reach,
            crown[2] + Math.sin(az) * crown[5] * horizontal);
          item.rotation.set((rand()-0.5)*2.5, rand()*Math.PI*2, (rand()-0.5)*2.0);
          var size = 0.56 + rand() * 0.48;
          item.scale.set(size, size * (0.84 + rand() * 0.4), size); item.updateMatrix();
          leaves.setMatrixAt(instance, item.matrix);
          tint.setHSL(0.23 + rand() * 0.035, 0.24 + rand() * 0.15, 0.62 + rand() * 0.20);
          leaves.setColorAt(instance, tint);
        }
        leaves.instanceMatrix.needsUpdate = true;
        leaves.computeBoundingBox(); leaves.computeBoundingSphere();
        var hook = document.createElement('a-entity');
        hook.classList.add('tex-leaf', 'banyan-leaves');
        hook.setAttribute('data-nuga-canopy', batch);
        this.el.appendChild(hook); hook.setObject3D('mesh', leaves);
        this.leafEntities.push(hook); this.foliageMeshes.push(leaves);
      }
      var woodTriangles = merged.geometry.attributes.position.count / 3;
      this.metrics = { triangles: woodTriangles + this.leafGeometry.index.count / 3 * perBatch * 3,
        woodTriangles: woodTriangles, drawCalls: 4, leafInstances: perBatch * 3,
        branches: 41, aerialRoots: 24, buttressRoots: 8, textures: 2 };
      this.ready = true;
    },

    remove: function () {
      this.el.removeObject3D('banyan');
      if (this.model) this.model.traverse(function (mesh) { if (mesh.isMesh) mesh.geometry.dispose(); });
      this.foliageMeshes.forEach(function (mesh) { mesh.dispose(); });
      if (this.leafGeometry) this.leafGeometry.dispose();
      this.leafEntities.forEach(function (entity) { if (entity.parentNode) entity.parentNode.removeChild(entity); });
      this.materials.bark.dispose();
      this.materials.leaves.forEach(function (material) { material.dispose(); });
      Object.keys(this.maps).forEach(function (key) { this.maps[key].dispose(); }, this);
      this.ready = false;
    }
  });
})();
