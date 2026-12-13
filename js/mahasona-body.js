/* Original reference-inspired red demon. Geometry is built once; the existing
 * gameplay and animation component owns all movement and audio contacts. */
(function () {
  'use strict';
  var T = AFRAME.THREE;
  function texture(size, paint, color) {
    var canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    var c = canvas.getContext('2d'), seed = 84621;
    function random() { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
    paint(c, size, random);
    var map = new T.CanvasTexture(canvas); map.wrapS = map.wrapT = T.RepeatWrapping; map.anisotropy = 2;
    if (color) map.colorSpace = T.SRGBColorSpace;
    return map;
  }
  function smooth01(value) { value=Math.max(0,Math.min(1,value));return value*value*(3-2*value); }
  function animatedHand(parent, source, side, palmCount, fingerCounts) {
    // Skin the existing geometry rather than adding a draw call per finger.
    // The forearm stays anchored while the wrist blends into the palm.
    var skin=new T.SkinnedMesh(source.geometry,source.material);
    skin.name=source.name;skin.castShadow=true;skin.receiveShadow=true;
    parent.remove(source);parent.add(skin);
    function bone(name,x,y,z,ancestor) {
      var b=new T.Bone();b.name=name;b.position.set(x,y,z);ancestor.add(b);return b;
    }
    var label=side<0?'left':'right';
    var anchor=bone(label+'-forearm',0,0,0,skin);
    var wrist=bone(label+'-wrist',0,-.36,.045,anchor);
    var bones=[anchor,wrist],fingers=[],tips=[];
    for(var f=0;f<4;f++) {
      var proximal=bone(label+'-finger-'+f,(f-1.5)*.082,-.14,.075,wrist);
      var distal=bone(label+'-finger-'+f+'-tip',0,-.12,.05,proximal);
      bones.push(proximal,distal);fingers.push(proximal);tips.push(distal);
    }
    var thumb=bone(label+'-thumb',side*-.145,-.10,.125,wrist);
    var thumbTip=bone(label+'-thumb-tip',side*-.055,0,.065,thumb);
    bones.push(thumb,thumbTip);
    var geometry=skin.geometry,positions=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
    var indices=new Uint16Array(positions.count*4),weights=new Float32Array(positions.count*4);
    var finger=0,end=palmCount+fingerCounts[0];
    for(var i=0;i<positions.count;i++) {
      var at=i*4;
      if(i<palmCount) {
        var x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
        var wristWeight=smooth01((-y-.28)/.14);
        var thumbWeight=smooth01((-side*x-.105)/.085)*smooth01((z-.115)/.11)*smooth01((-.32-y)/.09)*smooth01((y+.59)/.10);
        var tipWeight=smooth01((-side*x-.16)/.075);
        indices[at]=0;indices[at+1]=1;indices[at+2]=10;indices[at+3]=11;
        weights[at]=1-wristWeight;weights[at+1]=wristWeight*(1-thumbWeight);
        weights[at+2]=wristWeight*thumbWeight*(1-tipWeight);weights[at+3]=wristWeight*thumbWeight*tipWeight;
      } else {
        while(i>=end&&finger<3){finger++;end+=fingerCounts[finger];}
        var flex=smooth01((uv.getY(i)-.28)/.32);
        indices[at]=2+finger*2;indices[at+1]=3+finger*2;
        weights[at]=1-flex;weights[at+1]=flex;
      }
    }
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    skin.bind(new T.Skeleton(bones));
    skin.computeBoundingSphere();skin.boundingSphere.radius+=.25;
    return {skin:skin,wrist:wrist,fingers:fingers,tips:tips,thumb:thumb,thumbTip:thumbTip};
  }
  window.MSBuildMahasonaBody = function () {
    var G = window.MSCharacterGeometry;
    var maps = {
      skin: texture(512, function (c, s, r) {
        c.fillStyle = '#ddd2cc'; c.fillRect(0, 0, s, s);
        for (var i = 0; i < 17000; i++) {
          c.fillStyle = r() < 0.5 ? 'rgba(65,31,30,.055)' : 'rgba(255,243,224,.10)';
          c.beginPath(); c.ellipse(r() * s, r() * s, 0.4 + r() * 1.3, 0.4 + r(), r() * 3, 0, 7); c.fill();
        }
      }, true),
      relief: texture(512, function (c, s, r) {
        c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
        for (var i = 0; i < 22000; i++) { var n = 100 + Math.floor(r() * 60); c.fillStyle = 'rgb(' + n + ',' + n + ',' + n + ')'; c.fillRect(r() * s, r() * s, 1, 1); }
      }),
      cloth: texture(256, function (c, s, r) {
        c.fillStyle = '#a7a4a1'; c.fillRect(0, 0, s, s);
        for (var i = 0; i < s; i += 2) { c.strokeStyle = i % 4 ? '#9c9996' : '#b1adaa'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(i, 0); c.lineTo(i, s); c.moveTo(0, i); c.lineTo(s, i); c.stroke(); }
        for (var j = 0; j < 160; j++) { c.fillStyle = 'rgba(21,17,18,.13)'; c.fillRect(r() * s, r() * s, 1 + r() * 5, r() * 9); }
      }, true),
      hair: texture(256, function (c, s, r) {
        c.fillStyle = '#777d86'; c.fillRect(0, 0, s, s);
        for (var i = 0; i < 200; i++) { c.strokeStyle = r() < 0.5 ? '#66717f' : '#a8b0bc'; c.lineWidth = 0.5 + r(); var x = r() * s; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x - 20, s * .3, x + 10, s * .7, x + 14, s); c.stroke(); }
      }, true)
    };
    var materials = {
      skin: new T.MeshStandardMaterial({ color: '#bf302c', map: maps.skin, bumpMap: maps.relief, bumpScale: 0.0035, roughness: 0.60 }),
      horn: new T.MeshStandardMaterial({ color: '#b80d16', map: maps.skin, bumpMap: maps.relief, bumpScale: 0.004, roughness: 0.32 }),
      hair: new T.MeshStandardMaterial({ color: '#080a0e', map: maps.hair, bumpMap: maps.hair, bumpScale: 0.003, roughness: 0.46 }),
      mouth: new T.MeshStandardMaterial({ color: '#200609', roughness: 0.76 }),
      bone: new T.MeshStandardMaterial({ color: '#e0d9bb', roughness: 0.36 }),
      cloth: new T.MeshStandardMaterial({ color: '#1c2029', map: maps.cloth, bumpMap: maps.cloth, bumpScale: 0.003, roughness: 0.96, side: T.DoubleSide }),
      eye: new T.MeshStandardMaterial({ color: '#e6eadf', roughness: 0.24, emissive: '#3b4633', emissiveIntensity: 0.08, fog: false }),
      iris: new T.MeshStandardMaterial({ color: '#5f9a7a', roughness: 0.25, emissive: '#285938', emissiveIntensity: 0.22, fog: false }),
      pupil: new T.MeshStandardMaterial({ color: '#050a08', roughness: 0.15, fog: false })
    };
    var root = new T.Group(); root.name = 'Mahasona-reference';
    var body = G.group(root, 'body'), chest = G.group(body, 'chest', 0, 1.45, -0.015);
    var head = G.group(chest, 'head', 0, 0.50, 0.03), jaw = G.group(head, 'jaw', 0, -0.035, 0.11);
    function mound(x, y, cx, cy, wx, wy) { return Math.exp(-Math.pow((x - cx) / wx, 2) - Math.pow((y - cy) / wy, 2)); }
    G.loft(chest, 'sculpted-muscular-torso', materials.skin,
      [[-.49,.25,.18],[-.34,.27,.20],[-.18,.32,.225],[0,.43,.26],[.16,.51,.27],[.28,.49,.24],[.37,.31,.18],[.47,.17,.145],[.54,.15,.13]], 40, 32,
      function (x,y,z,u,v) {
        var front = Math.pow(Math.max(0, Math.cos(u * Math.PI * 2)), 2), volume = 0;
        [-1,1].forEach(function (s) {
          volume += .14 * mound(x,y,s*.245,.13,.23,.135);
          for (var i=0;i<3;i++) volume += .048 * mound(x,y,s*.095,-.105-i*.112,.088,.052);
          volume += .025 * mound(x,y,s*.28,-.12,.10,.23);
        });
        volume -= .016 * mound(x,y,0,.10,.025,.24);
        volume -= .026 * mound(x,y,0,-.01,.43,.021);
        return [x,y,z+front*volume];
      });
    var arms=[], elbows=[], legs=[], knees=[],hands=[],digits=[],fingerTips=[],thumbs=[],thumbTips=[],handSkins=[];
    [-1,1].forEach(function (s, side) {
      var arm = G.group(chest,side?'armR':'armL',s*.49,.23,.005);
      G.loft(arm,'shaped-upper-arm',materials.skin,[[.19,.015,.015],[.13,.175,.19],[.01,.23,.235],[-.15,.20,.205],[-.30,.145,.16],[-.42,.11,.12],[-.45,.095,.105]],24,20,
        function(x,y,z){return[x+s*.035,y,z+Math.max(0,-y)*.025];});
      var elbow=G.group(arm,'elbow',s*.045,-.39,.01);
      var parts=[
        {p:[0,-.12,.025],s:[.135,.23,.15]}, {p:[s*.018,-.30,.05],s:[.12,.19,.135]},
        {p:[s*.025,-.47,.11],s:[.17,.19,.115]}
      ];
      parts.push({p:[s*-.145,-.46,.17],s:[.076,.115,.077],r:[0,0,s*-.65]},
        {p:[s*-.21,-.46,.245],s:[.067,.07,.063]});
      var hand=G.sculpt(elbow,'sculpted-forearm-and-grasping-hand',materials.skin,[[-.31,-.72,-.16],[.31,.15,.36]],.055,parts,.032);
      var palmCount=hand.geometry.getAttribute('position').count,fingerCounts=[],fingers=[hand];
      for(var f=0;f<4;f++) {
        var fx=(f-1.5)*.082, drop=(f===1||f===2)?.025:0;
        var digit=G.tube(elbow,'curled-finger',materials.skin,[[fx,-.50,.12,.044],[fx,-.62-drop,.155,.041],[fx,-.715-drop,.21,.037],[fx,-.675-drop,.275,.035],[fx,-.605-drop,.276,.027]],8,14);
        fingerCounts.push(digit.geometry.index.count);fingers.push(digit);
      }
      var joined=G.merge(elbow,'sculpted-forearm-and-grasping-hand',materials.skin,fingers);
      var animated=animatedHand(elbow,joined,s,palmCount,fingerCounts);
      hands.push(animated.wrist);digits.push(animated.fingers);fingerTips.push(animated.tips);
      thumbs.push(animated.thumb);thumbTips.push(animated.thumbTip);handSkins.push(animated.skin);
      arms.push(arm); elbows.push(elbow);
      var leg=G.group(body,side?'legR':'legL',s*.21,.97,0);
      G.loft(leg,'sculpted-thigh',materials.skin,[[.04,.13,.15],[-.06,.20,.205],[-.23,.18,.19],[-.38,.12,.135],[-.45,.105,.12]],24,16);
      var knee=G.group(leg,'knee',0,-.42,.015);
      G.loft(knee,'sculpted-calf',materials.skin,[[.02,.105,.115],[-.08,.125,.14],[-.21,.115,.125],[-.34,.077,.083],[-.43,.075,.08]],20,14,
        function(x,y,z){return[x,y,z-.025*Math.sin(Math.max(0,-y)*7)];});
      var footParts=[{p:[0,-.445,.075],s:[.132,.10,.235]},{p:[0,-.452,.235],s:[.16,.072,.12]}];
      for(var toe=0;toe<5;toe++) footParts.push({p:[(toe-2)*.061,-.46,.34-Math.abs(toe-1)*.012],s:[.040,.055,.085-Math.abs(toe-1)*.005]});
      G.sculpt(knee,'bare-foot-and-toes',materials.skin,[[-.23,-.565,-.22],[.23,-.32,.47]],.052,footParts,.018);
      legs.push(leg);knees.push(knee);
    });
    var skirt=G.group(body,'wrapped-cloth',0,.99,0);
    G.loft(skirt,'black-waist-wrap',materials.cloth,[[.035,.30,.225],[-.08,.315,.23],[-.21,.36,.235],[-.31,.365,.24]],28,10,
      function(x,y,z,u,v){var fold=Math.sin(u*Math.PI*20)*.008;return[x+Math.sin(u*6.283)*fold,y+(v>.85?Math.sin(u*69)*.018*(v-.85)/.15:0),z+Math.cos(u*6.283)*fold];});
    var flap=G.loft(skirt,'overlapping-wrap-knot',materials.cloth,[[.055,.31,.235],[.005,.325,.248],[-.045,.315,.24]],24,4);
    var face=window.MSBuildMahasonaFace(head,jaw,materials,G);
    // Fit once in local space. Animation remains on children; #sohon keeps its
    // gameplay scale and position so catches/drum/audio retain metre units.
    root.updateMatrixWorld(true);
    var box=new T.Box3().setFromObject(root), height=box.max.y-box.min.y;
    var factor=2.5/height;
    body.scale.setScalar(factor);body.position.y=-box.min.y*factor;
    var baseY=body.position.y;
    return {model:root,maps:maps,materials:materials,eyes:face.eyes,face:face,skirt:skirt,baseY:baseY,
      rig:{body:body,chest:chest,head:head,jaw:jaw,armL:arms[0],armR:arms[1],legL:legs[0],legR:legs[1],elbows:elbows,knees:knees,
        hands:hands,fingers:digits,fingerTips:fingerTips,thumbs:thumbs,thumbTips:thumbTips,handSkins:handSkins}};
  };
})();
