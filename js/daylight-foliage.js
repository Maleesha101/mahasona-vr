/*
 * Original daylight foliage. Bare cemetery trees regain leaves as dawn warms;
 * the existing banyan blends from its authored night texture into green leaves.
 * Built once: all 98 added canopy lobes share one instanced draw call. Dawn
 * owns progress through apply(0..1), so morning exploration needs no extra tick.
 */
(function () {
  'use strict';

  function leafTexture(THREE) {
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    var ctx = canvas.getContext('2d'), seed = 54821;
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    ctx.fillStyle = '#416c24'; ctx.fillRect(0, 0, 512, 512);
    var colors = ['#568e30', '#6c9e39', '#477a27', '#83aa46', '#315e1e', '#5e8e33'];
    for (var i = 0; i < 2700; i++) {
      var x = rand() * 512, y = rand() * 512, length = 3 + rand() * 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI * 2);
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.beginPath(); ctx.ellipse(0, 0, length, length * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(184,204,105,.25)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(-length * 0.7, 0); ctx.lineTo(length * 0.7, 0); ctx.stroke();
      ctx.restore();
    }
    var texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    texture.anisotropy = 2;
    return texture;
  }

  AFRAME.registerComponent('daylight-foliage', {
    init: function () {
      this.ready = false;
      this.progress = 0;
      this.banyanMaterials = [];
      this.banyanOriginals = [];
      this.baseMatrices = [];
      this.dayUniform = { value: 0 };
      var self = this;
      // apply-textures assigns its night maps on loaded. Wait until that
      // listener has run before cloning materials and capturing their maps.
      this.onLoaded = function () {
        self.buildFrame = requestAnimationFrame(function () { self.build(); });
      };
      if (this.el.hasLoaded) this.onLoaded();
      else this.el.addEventListener('loaded', this.onLoaded, { once: true });
    },

    build: function () {
      if (this.ready) return;
      var THREE = AFRAME.THREE, self = this;
      var textures = this.el.components['apply-textures'];
      if (textures && !textures.applied) textures.applyAll();
      this.daylightTexture = leafTexture(THREE);
      this.tmpMatrix = new THREE.Matrix4();
      this.growthMatrix = new THREE.Matrix4();
      this.dayEmission = new THREE.Color('#204d0c');

      // Broad, overlapping crowns cover the tips of the existing bare limbs.
      // A local deterministic variation avoids consuming scenery's layout RNG.
      var crowns = [
        [0.1, 6.8, -0.1, 1.8, 1.15, 1.65],
        [1.9, 6.3, 0.5, 1.55, 1.05, 1.35],
        [-1.8, 6.4, -0.35, 1.65, 1.1, 1.4],
        [0.85, 6.65, 1.65, 1.5, 1.0, 1.35],
        [-0.9, 6.5, -1.65, 1.6, 1.0, 1.35],
        [1.6, 6.2, -1.4, 1.3, 0.95, 1.2],
        [-0.75, 6.35, 1.45, 1.4, 1.0, 1.25]
      ];
      var trees = Array.prototype.slice.call(this.el.querySelectorAll('.cemetery-tree'));
      this.treeCount = trees.length;
      var geometry = new THREE.SphereGeometry(1, 16, 10);
      var positions = geometry.attributes.position;
      for (var p = 0; p < positions.count; p++) {
        var x = positions.getX(p), y = positions.getY(p), z = positions.getZ(p);
        var r = 1 + 0.095 * Math.sin(x * 7.5 + z * 3.2) * Math.sin(y * 8.4 - z * 4.1);
        positions.setXYZ(p, x * r, y * r, z * r);
      }
      geometry.computeVertexNormals();
      this.canopyGeometry = geometry;
      this.canopyMaterial = new THREE.MeshStandardMaterial({
        map: this.daylightTexture, color: '#b5cf8c', roughness: 1,
        emissive: '#173a09', emissiveIntensity: 0.16,
        transparent: true, opacity: 0, depthWrite: false
      });
      var canopies = this.canopies = new THREE.InstancedMesh(geometry, this.canopyMaterial, trees.length * crowns.length);
      canopies.name = 'daylight-cemetery-canopies';
      canopies.castShadow = false;
      canopies.receiveShadow = false;
      canopies.frustumCulled = false; // one batch covers both sides of the cemetery
      canopies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.el.object3D.updateMatrixWorld(true);
      var sceneInverse = new THREE.Matrix4().copy(this.el.object3D.matrixWorld).invert();
      var local = new THREE.Object3D(), color = new THREE.Color(), index = 0;
      trees.forEach(function (tree, treeIndex) {
        var treeMatrix = new THREE.Matrix4().multiplyMatrices(sceneInverse, tree.object3D.matrixWorld);
        crowns.forEach(function (c, crownIndex) {
          var phase = treeIndex * 2.13 + crownIndex * 1.77;
          local.position.set(c[0], c[1] + Math.sin(phase) * 0.13, c[2]);
          local.rotation.set(Math.sin(phase) * 0.1, phase, Math.cos(phase) * 0.1);
          local.scale.set(c[3], c[4], c[5]); local.updateMatrix();
          var matrix = new THREE.Matrix4().multiplyMatrices(treeMatrix, local.matrix);
          self.baseMatrices.push(matrix); canopies.setMatrixAt(index, matrix);
          color.setHSL(0.235 + Math.sin(phase) * 0.018, 0.38, 0.6 + Math.cos(phase) * 0.05);
          canopies.setColorAt(index, color); index++;
        });
      });
      this.el.setObject3D('daylight-canopies', canopies);

      this.el.querySelectorAll('#banyan .tex-leaf').forEach(function (entity) {
        var mesh = entity.getObject3D('mesh');
        if (!mesh || !mesh.material || Array.isArray(mesh.material)) return;
        var original = mesh.material, material = original.clone();
        var state = { mesh: mesh, material: original, nightMap: original.map,
          emissive: original.emissive.clone(), emissiveIntensity: original.emissiveIntensity };
        // The extra daylight sample keeps progress=0 exactly equal to the
        // existing night texture, avoiding a texture swap/pop at sunrise.
        material.onBeforeCompile = function (shader) {
          shader.uniforms.msDayLeafMap = { value: self.daylightTexture };
          shader.uniforms.msDayLeafAmount = self.dayUniform;
          shader.fragmentShader = 'uniform sampler2D msDayLeafMap;\nuniform float msDayLeafAmount;\n' + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
            '#include <map_fragment>\n#ifdef USE_MAP\n' +
            'vec3 msDayLeafColor = texture2D(msDayLeafMap, vMapUv).rgb;\n' +
            'diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * msDayLeafColor, msDayLeafAmount);\n#endif');
        };
        material.customProgramCacheKey = function () { return 'ms-daylight-leaves-v1'; };
        material.needsUpdate = true;
        mesh.material = material;
        self.banyanOriginals.push(state);
        self.banyanMaterials.push(material);
      });
      this.ready = true;
      var dawn = this.el.components.dawn;
      var progress = this.progress;
      if (dawn && dawn.p > 0) progress = dawn.p * dawn.p * (3 - 2 * dawn.p);
      this.apply(progress);
    },

    apply: function (progress) {
      var p = Math.max(0, Math.min(1, Number(progress) || 0));
      this.progress = p;
      this.dayUniform.value = p;
      if (!this.ready) return;
      this.canopies.visible = p > 0;
      this.canopyMaterial.opacity = p;
      var blended = p < 1;
      if (this.canopyMaterial.transparent !== blended) {
        this.canopyMaterial.transparent = blended;
        this.canopyMaterial.depthWrite = !blended;
        this.canopyMaterial.needsUpdate = true;
      }
      // Fade in full-sized crowns with only a gentle outward fill. Reuse
      // matrices; no geometry/texture allocations occur during dawn frames.
      this.growthMatrix.makeScale(0.88 + p * 0.12, 0.88 + p * 0.12, 0.88 + p * 0.12);
      for (var i = 0; i < this.baseMatrices.length; i++) {
        this.tmpMatrix.multiplyMatrices(this.baseMatrices[i], this.growthMatrix);
        this.canopies.setMatrixAt(i, this.tmpMatrix);
      }
      this.canopies.instanceMatrix.needsUpdate = true;
      for (var b = 0; b < this.banyanMaterials.length; b++) {
        var material = this.banyanMaterials[b], original = this.banyanOriginals[b];
        material.map = original.nightMap;
        material.emissive.copy(original.emissive).lerp(this.dayEmission, p);
        material.emissiveIntensity = original.emissiveIntensity * (1 - p) + 0.12 * p;
      }
    },

    remove: function () {
      this.el.removeEventListener('loaded', this.onLoaded);
      if (this.buildFrame) cancelAnimationFrame(this.buildFrame);
      this.el.removeObject3D('daylight-canopies');
      if (this.canopies) this.canopies.dispose();
      if (this.canopyGeometry) this.canopyGeometry.dispose();
      if (this.canopyMaterial) this.canopyMaterial.dispose();
      this.banyanOriginals.forEach(function (original) { original.mesh.material = original.material; });
      this.banyanMaterials.forEach(function (material) { material.dispose(); });
      if (this.daylightTexture) this.daylightTexture.dispose();
      this.ready = false;
    }
  });
})();
