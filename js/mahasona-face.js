/* Original three-dimensional horned face, authored from the user's reference.
 * All forms are geometry: the grin, eyes, hair, ears and horns remain solid
 * from the side and rear. Nothing here moves the player's camera.
 */
(function () {
  'use strict';
  var T = AFRAME.THREE;

  function sphere(parent, name, material, position, scale, segments) {
    var mesh = new T.Mesh(new T.SphereGeometry(1, segments || 16, segments <= 8 ? 4 : 10), material);
    mesh.name = name;
    mesh.position.set.apply(mesh.position, position);
    mesh.scale.set.apply(mesh.scale, scale);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }

  function tooth(parent, material, x, y, z, width, height, yaw) {
    var w = width * 0.5, h = height * 0.5, r = 0.004;
    var outline = new T.Shape();
    outline.moveTo(-w + r, -h);
    outline.lineTo(w - r, -h); outline.quadraticCurveTo(w, -h, w, -h + r);
    outline.lineTo(w, h - r); outline.quadraticCurveTo(w, h, w - r, h);
    outline.lineTo(-w + r, h); outline.quadraticCurveTo(-w, h, -w, h - r);
    outline.lineTo(-w, -h + r); outline.quadraticCurveTo(-w, -h, -w + r, -h);
    var geometry = new T.ExtrudeGeometry(outline, {
      depth: 0.023, steps: 1, curveSegments: 2, bevelEnabled: true,
      bevelThickness: 0.0025, bevelSize: 0.002, bevelSegments: 1
    });
    geometry.translate(0, 0, -0.0115);
    var mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = yaw;
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }

  window.MSBuildMahasonaFace = function (head, jaw, materials, G) {
    var skin = materials.skin, horn = materials.horn || skin;
    var hair = materials.hair, mouth = materials.mouth;
    var teeth = materials.bone || materials.teeth;
    // New owned materials join the same collection used by component cleanup.
    if (!materials.innerEar) {
      materials.innerEar = skin.clone();
      materials.innerEar.color.multiplyScalar(0.52);
      materials.innerEar.roughness = 0.72;
    }
    if (!materials.hairDetail) {
      materials.hairDetail = hair.clone();
      materials.hairDetail.color.set('#24252b');
      materials.hairDetail.roughness = 0.55;
    }

    var faceParts = [
      { p: [0, 0.115, -0.025], s: [0.245, 0.255, 0.205] },
      { p: [0, 0.265, 0.03], s: [0.215, 0.105, 0.175] },
      { p: [0, 0.08, 0.20], s: [0.065, 0.135, 0.095] },
      { p: [0, -0.005, 0.25], s: [0.062, 0.10, 0.095] },
      { p: [0, -0.047, 0.315], s: [0.067, 0.063, 0.072] }
    ];
    [-1, 1].forEach(function (s) {
      faceParts.push(
        { p: [s * 0.185, 0.015, 0.125], s: [0.115, 0.095, 0.12] },
        { p: [s * 0.18, -0.045, 0.105], s: [0.095, 0.115, 0.12] },
        { p: [s * 0.12, 0.19, 0.155], s: [0.14, 0.064, 0.095], r: [0, 0, s * 0.18] },
        { p: [s * 0.061, -0.048, 0.267], s: [0.045, 0.033, 0.067] },
        { p: [s * 0.30, 0.125, -0.025], s: [0.077, 0.12, 0.059], r: [0, s * -0.20, s * -0.12] },
        { p: [s * 0.21, 0.285, -0.035], s: [0.10, 0.085, 0.11] }
      );
    });
    var face = G.sculpt(head, 'sculpted-demon-face', skin,
      [[-0.41, -0.19, -0.27], [0.41, 0.40, 0.44]], 0.040, faceParts, 0.029);

    // Continuous smile opening sits between the upper face and animated jaw.
    var cavity = G.ellipsoid(head, 'grinning-mouth-cavity', mouth,
      [0, -0.105, 0.155], [0.218, 0.095, 0.12]);
    var chin = G.sculpt(jaw, 'sculpted-lower-jaw', skin,
      [[-0.25, -0.27, -0.12], [0.25, -0.015, 0.245]], 0.043, [
        { p: [0, -0.164, 0.065], s: [0.19, 0.077, 0.135] },
        { p: [-0.135, -0.125, 0.025], s: [0.085, 0.09, 0.115] },
        { p: [0.135, -0.125, 0.025], s: [0.085, 0.09, 0.115] }
      ], 0.032);

    var upper = [], lower = [], upperLipPoints = [], lowerLipPoints = [];
    for (var i = 0; i < 10; i++) {
      var x = (i - 4.5) * 0.037, edge = Math.abs(x) / 0.185;
      var z = 0.296 - Math.pow(edge, 1.5) * 0.073;
      var yaw = -x * 1.5;
      upper.push(tooth(head, teeth, x, -0.106 + edge * 0.032, z, 0.035, 0.057 - edge * 0.008, yaw));
      lower.push(tooth(jaw, teeth, x, -0.121 + edge * 0.028, z - 0.11, 0.034, 0.044, yaw));
    }
    for (var lip = 0; lip <= 12; lip++) {
      var lx = (lip / 12 - 0.5) * 0.416, e = Math.abs(lx) / 0.208;
      var lz = 0.301 - Math.pow(e, 1.5) * 0.085;
      upperLipPoints.push([lx, -0.070 + e * 0.030, lz - 0.01, 0.009 + (1 - e) * 0.004]);
      lowerLipPoints.push([lx, -0.155 + e * 0.030, lz - 0.111, 0.012]);
    }
    var upperLip = G.tube(head, 'upper-smile-lip', skin, upperLipPoints, 8, 36);
    var lowerLip = G.tube(jaw, 'lower-smile-lip', skin, lowerLipPoints, 8, 36);
    face = G.merge(head, 'sculpted-demon-face', skin, [face, upperLip]);
    chin = G.merge(jaw, 'sculpted-lower-jaw', skin, [chin, lowerLip]);
    var upperTeeth = G.merge(head, 'upper-grin-teeth', teeth, upper);
    var lowerTeeth = G.merge(jaw, 'lower-grin-teeth', teeth, lower);

    var whites = [], irises = [], pupils = [], glints = [], earInners = [], nostrils = [], browParts = [];
    [-1, 1].forEach(function (s) {
      whites.push(sphere(head, 'eye-white', materials.eye,
        [s * 0.116, 0.125, 0.196], [0.067, 0.052, 0.049], 20));
      irises.push(sphere(head, 'green-iris', materials.iris,
        [s * 0.108, 0.123, 0.239], [0.027, 0.028, 0.012], 14));
      pupils.push(sphere(head, 'dark-pupil', materials.pupil,
        [s * 0.107, 0.123, 0.250], [0.011, 0.017, 0.005], 10));
      glints.push(sphere(head, 'eye-catchlight', materials.eye,
        [s * 0.108 - 0.007, 0.133, 0.255], [0.0055, 0.0055, 0.003], 8));
      earInners.push(sphere(head, 'ear-inner', materials.innerEar,
        [s * 0.312, 0.139, 0.024], [0.041, 0.076, 0.017], 12));
      nostrils.push(sphere(head, 'nostril', mouth,
        [s * 0.041, -0.072, 0.375], [0.018, 0.010, 0.006], 10));
      browParts.push(G.tube(head, 'angled-brow', hair, [
        [s * 0.218, 0.211, 0.235, 0.020],
        [s * 0.166, 0.227, 0.256, 0.029],
        [s * 0.102, 0.205, 0.272, 0.031],
        [s * 0.034, 0.175, 0.257, 0.017]
      ], 9, 18));
    });
    var eyes = G.merge(head, 'ivory-eyes', materials.eye, whites.concat(glints));
    G.merge(head, 'green-irises', materials.iris, irises);
    G.merge(head, 'black-pupils', materials.pupil, pupils);
    G.merge(head, 'inner-ears', materials.innerEar, earInners);
    G.merge(head, 'nostrils', mouth, nostrils);
    G.merge(head, 'black-angled-brows', hair, browParts);

    var horns = [];
    [-1, 1].forEach(function (s) {
      horns.push(G.tube(head, s < 0 ? 'curved-red-horn-left' : 'curved-red-horn-right', horn, [
        [s * 0.210, 0.285, -0.065, 0.087],
        [s * 0.327, 0.328, -0.055, 0.084],
        [s * 0.422, 0.435, -0.025, 0.071],
        [s * 0.432, 0.550, 0.012, 0.052],
        [s * 0.367, 0.624, 0.034, 0.033],
        [s * 0.293, 0.633, 0.041, 0.014],
        [s * 0.263, 0.603, 0.054, 0.0015]
      ], 12, 36));
    });

    var hairParts = [];
    hairParts.push(G.sculpt(head, 'hair-crown', hair,
      [[-0.27, 0.19, -0.27], [0.27, 0.46, 0.18]], 0.045, [
        { p: [0, 0.286, -0.061], s: [0.237, 0.105, 0.191] },
        { p: [0, 0.32, 0.055], s: [0.077, 0.123, 0.092] },
        { p: [-0.15, 0.29, -0.012], s: [0.095, 0.105, 0.14] },
        { p: [0.15, 0.29, -0.012], s: [0.095, 0.105, 0.14] }
      ], 0.024));
    hairParts.push(G.tube(head, 'raised-black-quiff', hair, [
      [0, 0.30, -0.025, 0.112], [0.015, 0.383, -0.047, 0.096],
      [0.035, 0.466, -0.075, 0.061], [0.038, 0.533, -0.063, 0.022],
      [0.019, 0.563, -0.041, 0.001]
    ], 12, 28));
    var coiffure = G.merge(head, 'black-swept-hair', hair, hairParts);
    var strands = [];
    for (var strand = 0; strand < 4; strand++) {
      var offset = (strand - 1.5) * 0.032;
      strands.push(G.tube(head, 'hair-groove', materials.hairDetail, [
        [offset, 0.267, 0.132, 0.003], [offset * 0.83, 0.333, 0.133, 0.0035],
        [offset * 0.53 + 0.017, 0.412, 0.049, 0.0025], [0.037, 0.49, -0.017, 0.001]
      ], 5, 14));
    }
    G.merge(head, 'hair-flow-lines', materials.hairDetail, strands);

    var beard = [];
    [-1, 0, 1].forEach(function (s) {
      beard.push(G.tube(jaw, 'chin-beard-lock', hair, [
        [s * 0.054, -0.195, 0.127, 0.035], [s * 0.038, -0.238, 0.119, 0.029],
        [s * 0.025, -0.278 + Math.abs(s) * 0.026, 0.097, 0.0015]
      ], 8, 10));
    });
    var goatee = G.merge(jaw, 'black-goatee', hair, beard);
    return { eyes: eyes, face: face, jaw: chin, horns: horns, hair: coiffure,
      upperTeeth: upperTeeth, lowerTeeth: lowerTeeth, goatee: goatee, mouth: cavity };
  };
})();
