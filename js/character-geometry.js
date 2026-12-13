/* Original compact character modeling tools. Smooth implicit surfaces are
 * polygonized once at startup; no remeshing or shape evaluation runs in tick. */
(function () {
  'use strict';
  var T = AFRAME.THREE, G = {};
  G.group = function (parent, name, x, y, z) {
    var group = new T.Group(); group.name = name;
    group.position.set(x || 0, y || 0, z || 0); parent.add(group); return group;
  };
  function mesh(parent, name, material, geometry) {
    geometry.computeBoundingSphere();
    var result = new T.Mesh(geometry, material); result.name = name;
    result.castShadow = true; result.receiveShadow = true; parent.add(result); return result;
  }
  G.ellipsoid = function (parent, name, material, p, s, r) {
    var geometry = new T.SphereGeometry(1, 20, 12);
    geometry.scale(s[0], s[1], s[2]);
    var result = mesh(parent, name, material, geometry);
    result.position.fromArray(p);
    if (r) result.rotation.set(r[0], r[1], r[2]);
    return result;
  };
  function buffer(position, uv, indices) {
    var geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (indices) geometry.setIndex(indices);
    geometry.computeVertexNormals(); return geometry;
  }
  G.loft = function (parent, name, material, rings, radial, rows, sculpt) {
    radial = radial || 32; rows = rows || 32;
    var curve = new T.CatmullRomCurve3(rings.map(function (r) { return new T.Vector3(r[1], r[0], r[2]); }));
    var position = [], uv = [], indices = [], ascending = rings[rings.length - 1][0] > rings[0][0];
    for (var j = 0; j <= rows; j++) {
      var v = j / rows, profile = curve.getPoint(v);
      var ring = v * (rings.length - 1), a0 = Math.min(rings.length - 2, Math.floor(ring)), mix = ring - a0;
      var zc = (rings[a0][3] || 0) * (1 - mix) + (rings[a0 + 1][3] || 0) * mix;
      for (var i = 0; i <= radial; i++) {
        var u = i / radial, angle = u * Math.PI * 2;
        var p = [Math.sin(angle) * Math.max(0.0001, profile.x), profile.y, Math.cos(angle) * Math.max(0.0001, profile.z) + zc];
        if (sculpt) p = sculpt(p[0], p[1], p[2], u, v) || p;
        position.push(p[0], p[1], p[2]); uv.push(u, v);
        if (j < rows && i < radial) {
          var k = j * (radial + 1) + i, n = k + radial + 1;
          if (ascending) indices.push(k, k + 1, n, k + 1, n + 1, n);
          else indices.push(k, n, k + 1, k + 1, n, n + 1);
        }
      }
    }
    // Closed ends prevent visible holes when a joint bends.
    for (var cap = 0; cap < 2; cap++) {
      var row = cap ? rows : 0, start = row * (radial + 1), center = position.length / 3;
      var cx = 0, cy = 0, cz = 0;
      for (var c = 0; c < radial; c++) { cx += position[(start + c) * 3]; cy += position[(start + c) * 3 + 1]; cz += position[(start + c) * 3 + 2]; }
      position.push(cx / radial, cy / radial, cz / radial); uv.push(0.5, cap);
      for (var edge = 0; edge < radial; edge++) {
        var positiveNormal = ascending ? !!cap : !cap;
        if (positiveNormal) indices.push(center, start + edge, start + edge + 1);
        else indices.push(center, start + edge + 1, start + edge);
      }
    }
    var geometry = buffer(position, uv, indices), normals = geometry.getAttribute('normal');
    // Cylindrical UV seams share a surface normal, although their UV vertices
    // are duplicated. This avoids a visible seam down the chest and limbs.
    for (var seam = 0; seam <= rows; seam++) {
      var first = seam * (radial + 1), last = first + radial;
      var average = new T.Vector3().fromBufferAttribute(normals, first).add(new T.Vector3().fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, average.x, average.y, average.z); normals.setXYZ(last, average.x, average.y, average.z);
    }
    return mesh(parent, name, material, geometry);
  };
  G.tube = function (parent, name, material, points, radial, rows) {
    radial = radial || 12; rows = rows || 40;
    var curve = new T.CatmullRomCurve3(points.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }));
    var position = [], uv = [], indices = [], tangent = new T.Vector3(), normal = new T.Vector3(), binormal = new T.Vector3();
    var up = new T.Vector3();
    for (var j = 0; j <= rows; j++) {
      var t = j / rows, center = curve.getPoint(t);
      tangent.copy(curve.getTangent(t)).normalize();
      if (j === 0) {
        up.set(0, 0, 1); if (Math.abs(tangent.z) > 0.92) up.set(0, 1, 0);
        normal.crossVectors(up, tangent).normalize();
      } else {
        // Parallel transport avoids an abrupt frame flip where a curled
        // finger or horn turns through vertical, which would twist its mesh.
        normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
        if (normal.lengthSq() < 0.01) { up.set(0, 1, 0); if (Math.abs(tangent.y) > 0.92) up.set(1, 0, 0); normal.crossVectors(up, tangent).normalize(); }
      }
      binormal.crossVectors(tangent, normal).normalize();
      var part = t * (points.length - 1), k0 = Math.min(points.length - 2, Math.floor(part)), f = part - k0;
      var radius = Math.max(0.0001, points[k0][3] * (1 - f) + points[k0 + 1][3] * f);
      for (var i = 0; i <= radial; i++) {
        var angle = i / radial * Math.PI * 2, co = Math.cos(angle) * radius, si = Math.sin(angle) * radius;
        position.push(center.x + normal.x * co + binormal.x * si, center.y + normal.y * co + binormal.y * si, center.z + normal.z * co + binormal.z * si);
        uv.push(i / radial, t);
        if (j < rows && i < radial) {
          var k = j * (radial + 1) + i, n = k + radial + 1;
          indices.push(k, k + 1, n, k + 1, n + 1, n);
        }
      }
    }
    for (var cap = 0; cap < 2; cap++) {
      var centerPoint = curve.getPoint(cap), ci = position.length / 3, start = cap ? rows * (radial + 1) : 0;
      position.push(centerPoint.x, centerPoint.y, centerPoint.z); uv.push(0.5, cap);
      for (var e = 0; e < radial; e++) {
        if (cap) indices.push(ci, start + e, start + e + 1);
        else indices.push(ci, start + e + 1, start + e);
      }
    }
    return mesh(parent, name, material, buffer(position, uv, indices));
  };
  G.merge = function (parent, name, material, meshes) {
    var position = [], normal = [], uv = [], names = [];
    parent.updateWorldMatrix(true, false);
    var inverse = new T.Matrix4().copy(parent.matrixWorld).invert();
    meshes.forEach(function (source) {
      if (!source || !source.geometry) return;
      source.updateWorldMatrix(true, false);
      var transform = new T.Matrix4().multiplyMatrices(inverse, source.matrixWorld);
      var original = source.geometry.clone(); original.applyMatrix4(transform);
      var geometry = original.index ? original.toNonIndexed() : original;
      var p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), u = geometry.getAttribute('uv');
      for (var i = 0; i < p.count; i++) {
        position.push(p.getX(i), p.getY(i), p.getZ(i)); normal.push(n.getX(i), n.getY(i), n.getZ(i));
        uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      }
      names.push(source.name);
      if (geometry !== original) geometry.dispose(); original.dispose();
      if (source.parent) source.parent.remove(source); source.geometry.dispose();
    });
    var result = new T.BufferGeometry();
    result.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    result.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    result.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    var output = mesh(parent, name, material, result); output.userData.parts = names; return output;
  };
  G.sculpt = function (parent, name, material, bounds, step, parts, blend) {
    blend = blend || 0.04;
    var min = bounds[0], max = bounds[1];
    var nx = Math.ceil((max[0] - min[0]) / step), ny = Math.ceil((max[1] - min[1]) / step), nz = Math.ceil((max[2] - min[2]) / step);
    var sx = (max[0] - min[0]) / nx, sy = (max[1] - min[1]) / ny, sz = (max[2] - min[2]) / nz;
    var dx = nx + 1, dy = ny + 1, plane = dx * dy, count = plane * (nz + 1);
    var field = new Float32Array(count), gx = new Float32Array(count), gy = new Float32Array(count), gz = new Float32Array(count);
    var prepared = parts.map(function (part) {
      var rotation = new T.Matrix4().makeRotationFromEuler(new T.Euler().fromArray(part.r || [0, 0, 0])).invert().elements;
      return { p: part.p, s: part.s, m: rotation };
    });
    function distance(x, y, z) {
      var value = 1e5;
      for (var i = 0; i < prepared.length; i++) {
        var part = prepared[i], m = part.m, a = x - part.p[0], b = y - part.p[1], c = z - part.p[2];
        var px = (m[0] * a + m[4] * b + m[8] * c) / part.s[0];
        var py = (m[1] * a + m[5] * b + m[9] * c) / part.s[1];
        var pz = (m[2] * a + m[6] * b + m[10] * c) / part.s[2];
        var q = Math.sqrt(px * px + py * py + pz * pz);
        var gradient = Math.sqrt(px * px / (part.s[0] * part.s[0]) + py * py / (part.s[1] * part.s[1]) + pz * pz / (part.s[2] * part.s[2]));
        var d = gradient > 1e-8 ? q * (q - 1) / gradient : -Math.min(part.s[0], part.s[1], part.s[2]);
        var h = Math.max(blend - Math.abs(value - d), 0) / blend;
        value = Math.min(value, d) - h * h * blend * 0.25;
      }
      return value;
    }
    var clipped = 0;
    for (var z = 0; z <= nz; z++) for (var y = 0; y <= ny; y++) for (var x = 0; x <= nx; x++) {
      var at = z * plane + y * dx + x;
      field[at] = distance(min[0] + x * sx, min[1] + y * sy, min[2] + z * sz);
      if ((x === 0 || y === 0 || z === 0 || x === nx || y === ny || z === nz) && field[at] < -1e-5) clipped++;
    }
    for (var z = 0; z <= nz; z++) for (var y = 0; y <= ny; y++) for (var x = 0; x <= nx; x++) {
      var at = z * plane + y * dx + x;
      gx[at] = (field[at + (x < nx ? 1 : 0)] - field[at - (x > 0 ? 1 : 0)]) / (x > 0 && x < nx ? 2 * sx : sx);
      gy[at] = (field[at + (y < ny ? dx : 0)] - field[at - (y > 0 ? dx : 0)]) / (y > 0 && y < ny ? 2 * sy : sy);
      gz[at] = (field[at + (z < nz ? plane : 0)] - field[at - (z > 0 ? plane : 0)]) / (z > 0 && z < nz ? 2 * sz : sz);
    }
    var position = [], normals = [], uv = [];
    var tetra = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];
    var offsets = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
    function vertex(a, b) {
      var f = a.d / (a.d - b.d);
      return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f,
        gx[a.i] + (gx[b.i] - gx[a.i]) * f, gy[a.i] + (gy[b.i] - gy[a.i]) * f, gz[a.i] + (gz[b.i] - gz[a.i]) * f];
    }
    function triangle(a, b, c) {
      var abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      var acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      var vx = aby * acz - abz * acy, vy = abz * acx - abx * acz, vz = abx * acy - aby * acx;
      if (vx * vx + vy * vy + vz * vz < 1e-16) return;
      if (vx * (a[3] + b[3] + c[3]) + vy * (a[4] + b[4] + c[4]) + vz * (a[5] + b[5] + c[5]) < 0) { var temp = b; b = c; c = temp; }
      [a, b, c].forEach(function (p) {
        position.push(p[0], p[1], p[2]);
        var length = Math.sqrt(p[3] * p[3] + p[4] * p[4] + p[5] * p[5]) || 1;
        normals.push(p[3] / length, p[4] / length, p[5] / length);
        uv.push(Math.atan2(p[0], p[2]) / (Math.PI * 2) + 0.5, (p[1] - min[1]) / (max[1] - min[1]));
      });
    }
    for (var z = 0; z < nz; z++) for (var y = 0; y < ny; y++) for (var x = 0; x < nx; x++) {
      var corners = offsets.map(function (o) {
        var i = (z + o[2]) * plane + (y + o[1]) * dx + x + o[0];
        return { i: i, d: field[i], x: min[0] + (x + o[0]) * sx, y: min[1] + (y + o[1]) * sy, z: min[2] + (z + o[2]) * sz };
      });
      var negatives = corners.reduce(function (sum, c) { return sum + (c.d < 0 ? 1 : 0); }, 0);
      if (negatives === 0 || negatives === 8) continue;
      tetra.forEach(function (t) {
        var inside = [], outside = [];
        t.forEach(function (i) { (corners[i].d < 0 ? inside : outside).push(corners[i]); });
        if (inside.length === 1) triangle(vertex(inside[0], outside[0]), vertex(inside[0], outside[1]), vertex(inside[0], outside[2]));
        else if (inside.length === 3) triangle(vertex(outside[0], inside[0]), vertex(outside[0], inside[1]), vertex(outside[0], inside[2]));
        else if (inside.length === 2) {
          var a = vertex(inside[0], outside[0]), b = vertex(inside[0], outside[1]), c = vertex(inside[1], outside[0]), d = vertex(inside[1], outside[1]);
          triangle(a, b, c); triangle(b, d, c);
        }
      });
    }
    var geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    var result = mesh(parent, name, material, geometry); result.userData.boundaryClipped = clipped;
    return result;
  };
  window.MSCharacterGeometry = G;
})();
