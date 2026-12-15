/* Browser smoke/regression checks using installed Chrome/Edge.
 * Run static server, then npm --prefix scripts ci && npm --prefix scripts test.
 * Env: BASE_URL / GAME_URL, CHROME_PATH, SHOTS_DIR, HEADED=1.
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const baseURL = process.env.BASE_URL || process.env.GAME_URL || 'http://127.0.0.1:8000';
const shots = process.env.SHOTS_DIR || path.join(dir, 'shots');
const candidates = [process.env.CHROME_PATH,
  process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error('Install Chrome or Edge, or set CHROME_PATH to its executable.');
let browser, failures = 0, checks = 0;
const errors = [];
function check(name, ok, detail = '') {
  checks++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`);
}

try {
  await mkdir(shots, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADED !== '1', args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'
  ] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  page.setDefaultTimeout(30000);
  page.on('console', message => {
    // Some headless browsers deny pointer lock; all other errors fail the check.
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push('PAGEERROR: ' + error.message));
  page.on('requestfailed', request => {
    // Chrome may stop this metadata-only media transfer after decoding its
    // header. The real audio metadata/error state is checked below.
    if (request.resourceType() === 'media' && request.url().endsWith('/assets/sounds/mahasona-theme.mp3') &&
        request.failure()?.errorText === 'net::ERR_ABORTED') return;
    errors.push('REQUEST: ' + request.url() + ' ' + request.failure()?.errorText);
  });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  const wait = fn => page.waitForFunction(fn, { polling: 'raf', timeout: 30000 });
  const shot = async name => {
    await page.evaluate(() => {
      const scene=document.querySelector('a-scene');
      if(scene?.hasLoaded&&scene.camera){scene.object3D.updateMatrixWorld(true);scene.renderer.render(scene.object3D,scene.camera);}
    });
    return page.screenshot({ path: path.join(shots, name + '.png') });
  };
  const state = () => page.evaluate(() => ({
    playing: MS.playing, over: MS.over, won: MS.won, oil: MS.oil, altarsLit: MS.altarsLit
  }));
  const protect = () => page.evaluate(() => {
    const ai = document.getElementById('sohon').components['sohon-ai'];
    ai.stunUntil = ai.elapsed + 1e6;
  });
  const reset = async () => {
    await page.keyboard.press('KeyR');
    await wait(() => MS.playing && !MS.over && MS.altarsLit === 0);
  };

  const soundFiles = ['background-music.mp3', 'ghost-approach.mp3',
    'ghost-footsteps.mp3', 'lamp-ignite.mp3', 'morning-ambience.mp3'];
  const soundResponses = soundFiles.map(file => page.waitForResponse(response =>
    response.url().endsWith('/assets/sounds/' + file) && response.ok()));
  await page.goto(baseURL, { waitUntil: 'load' });
  await wait(() => document.querySelector('a-scene')?.hasLoaded && window.MS &&
    document.getElementById('sohon')?.components['mahasona-model']?.model);
  await wait(() => document.getElementById('title-music').readyState >= 1 || document.getElementById('title-music').error);
  const titleMusic = await page.evaluate(() => {
    const audio = document.getElementById('title-music');
    return { duration: audio.duration, ready: audio.readyState, error: audio.error?.code || null };
  });
  check('the local title theme has valid audio metadata', !titleMusic.error && titleMusic.ready >= 1 &&
    Number.isFinite(titleMusic.duration) && titleMusic.duration > 0, JSON.stringify(titleMusic));
  await shot('title');
  await page.click('#begin-btn');
  await wait(() => MS.playing && MS.time > 0.1);
  await Promise.all(soundResponses);
  // Simulate normal frame cadence independently of software WebGL speed.
  // Real keyboard handlers, component ticks and audio still run; render the
  // actual scene at screenshot checkpoints instead of burning CPU every frame.
  await page.evaluate(() => {
    const scene=document.querySelector('a-scene');
    scene.renderer.setAnimationLoop(null);
    window.__gameTestDriver=setInterval(()=>{
      if(scene.isPlaying){scene.object3D.updateMatrixWorld(true);scene.tick(performance.now(),50);}
    },50);
  });
  check('Begin starts game', (await state()).playing);
  await protect();

  const model = await page.evaluate(() => {
    const c = document.getElementById('sohon').components['mahasona-model'];
    const box = new AFRAME.THREE.Box3().setFromObject(c.model);
    let triangles = 0, meshes = 0, shadowCasters = 0, finite = true, invalidNormals = 0, clippedBoundaries = 0;
    const materials = new Set();
    c.model.traverse(o => {
      if (!o.isMesh) return;
      meshes++;
      clippedBoundaries += o.userData.boundaryClipped || 0;
      if (o.castShadow) shadowCasters++;
      triangles += (o.geometry.index?.count || o.geometry.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1);
      const positions = o.geometry.getAttribute('position'), normals = o.geometry.getAttribute('normal');
      for (const value of positions.array) if (!Number.isFinite(value)) finite = false;
      if (normals) for (let i = 0; i < normals.count; i++) {
        const length = Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i));
        if (!Number.isFinite(length) || length < 0.5 || length > 1.5) invalidNormals++;
      }
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m));
    });
    const named = name => c.model.getObjectByName(name);
    const bounds = name => {
      const object = named(name);
      if (!object?.isMesh) return null;
      object.geometry.computeBoundingBox();
      const size = object.geometry.boundingBox.getSize(new AFRAME.THREE.Vector3());
      return { x: size.x, y: size.y, z: size.z };
    };
    const leftHorn = bounds('curved-red-horn-left'), rightHorn = bounds('curved-red-horn-right');
    const face = bounds('sculpted-demon-face');
    const upperTeeth = bounds('upper-grin-teeth'), lowerTeeth = bounds('lower-grin-teeth');
    const green = named('green-irises')?.material?.color;
    const hair = named('black-swept-hair')?.material?.color;
    const features = {
      horns: [leftHorn, rightHorn].every(size => size && size.x > 0.12 && size.y > 0.23 && size.z > 0.025),
      faceVolume: !!face && face.z > 0.15,
      wideGrin: [upperTeeth, lowerTeeth].every(size => size && size.x > 0.20 && size.y > 0.02 && size.z > 0.02),
      ivoryEyes: !!named('ivory-eyes'),
      greenIrises: !!green && green.g > green.r && green.g > green.b,
      blackHair: !!hair && Math.max(hair.r, hair.g, hair.b) < 0.15,
      brows: !!named('black-angled-brows'),
      goatee: !!named('black-goatee')
    };
    return { height: box.max.y - box.min.y, triangles, meshes, shadowCasters, finite, invalidNormals, clippedBoundaries, features,
      pbr: [...materials].some(m => m.isMeshStandardMaterial),
      joints: ['body', 'chest', 'head', 'jaw', 'armL', 'armR', 'legL', 'legR'].every(n => c.rig[n]), metrics: c.metrics };
  });
  check('articulated PBR character is approximately 2.5 m tall', model.joints && model.pbr && model.height > 2.25 && model.height < 2.85,
    `height=${model.height.toFixed(2)}m`);
  check('character geometry stays within VR budget', model.triangles < 40000 && model.shadowCasters > 0, JSON.stringify(model));
  check('sculpted character has finite normals and unclipped surfaces', model.finite && model.invalidNormals === 0 && model.clippedBoundaries === 0);
  check('reference horns, volumetric face, grin, eyes and hair are modeled in 3D', Object.values(model.features).every(Boolean), JSON.stringify(model.features));

  const drummer = await page.evaluate(() => {
    const c = document.getElementById('ambalama-drummer')?.components['ambalama-drummer'];
    if (!c?.model) return {};
    const box = new AFRAME.THREE.Box3().setFromObject(c.model);
    const parts = ['white-dhoti', 'bare-torso', 'collar-necklace', 'turban-wrap', 'geta-bera-drum', 'drum-head-left', 'drum-head-right', 'drum-strap'];
    let triangles = 0, finite = true;
    c.model.traverse(o => {
      if (!o.isMesh) return;
      triangles += (o.geometry.index?.count || o.geometry.attributes.position?.count || 0) / 3;
      for (const value of o.geometry.getAttribute('position').array) if (!Number.isFinite(value)) finite = false;
    });
    c.tick(2000, 16);
    const t0 = c.rig.elbows.map(e => e.rotation.x);
    c.tick(2350, 16);
    const t1 = c.rig.elbows.map(e => e.rotation.x);
    const pos = document.getElementById('ambalama-drummer').object3D.position;
    // Hands must sit wide near the drum ends — not crossed mid-drum.
    // Hand boxes are world-space; convert offsets from the entity origin
    // (2.05, 0.4, 15.35) — the 180° yaw only mirrors local x/z signs.
    c.model.updateMatrixWorld(true);
    const hands = [];
    c.model.traverse(o => { if (o.name === 'hand') hands.push(new AFRAME.THREE.Box3().setFromObject(o).getCenter(new AFRAME.THREE.Vector3())); });
    hands.sort((a, b) => a.x - b.x);
    const handOffsets = hands.map(h => Math.abs(h.x - 2.05));
    const necklaceBox = new AFRAME.THREE.Box3().setFromObject(c.model.getObjectByName('collar-necklace'));
    return {
      height: box.max.y - box.min.y, triangles, finite,
      partsOk: parts.every(n => !!c.model.getObjectByName(n)),
      drumWidth: new AFRAME.THREE.Box3().setFromObject(c.model.getObjectByName('geta-bera-drum')).getSize(new AFRAME.THREE.Vector3()).x,
      animated: Math.max(...t0.map((v, i) => Math.abs(v - t1[i]))) > 0.02,
      grounded: Math.abs(box.min.y - 0.4) < 0.05,
      atAmbalama: Math.abs(pos.x - 2.05) < 0.01 && Math.abs(pos.z - 15.35) < 0.01,
      handsWide: hands.length === 2 && handOffsets.every(x => x > 0.33 && x < 0.55) &&
        hands[0].x < 2.05 && hands[1].x > 2.05 &&
        hands.every(h => h.y > 1.35 && h.y < 1.65),
      hands: hands.map(h => ({ x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2) })),
      // Necklace must hug neck/chest — its top at the back of the neck,
      // never arching up around the face. World y here includes the
      // entity's +0.4 platform offset (local chin≈1.47 → world≈1.87).
      necklaceTop: +necklaceBox.max.y.toFixed(2),
      necklaceOk: necklaceBox.max.y < 1.92 && necklaceBox.min.y > 1.45
    };
  });
  check('ambalama drummer is a grounded human-scale model with drum, turban and dhoti',
    drummer.partsOk && drummer.finite && drummer.grounded && drummer.atAmbalama &&
    drummer.height > 1.6 && drummer.height < 2.0 && drummer.drumWidth > 0.8 && drummer.drumWidth < 1.3 &&
    drummer.triangles > 500 && drummer.triangles < 20000, JSON.stringify(drummer));
  check('ambalama drummer taps the drum (elbows animate)', drummer.animated === true, JSON.stringify(drummer));
  check('drummer hands are wide at the drum ends, not crossed', drummer.handsWide === true, JSON.stringify(drummer.hands));
  check('drummer necklace hugs neck/chest instead of arching over face', drummer.necklaceOk === true, `top=${drummer.necklaceTop}`);
  // Pause before posing the camera directly: look-controls would
  // otherwise overwrite the yaw on the next RAF tick (same trick as the
  // demon portrait below).
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.pause();
    document.getElementById('playerRig').setAttribute('position', '2.05 0 12.6');
    document.getElementById('playerCam').object3D.rotation.set(0, Math.PI, 0);
  });
  await shot('ambalama-drummer');
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.getElementById('playerRig').setAttribute('position', '0 0 13');
    const cam = document.getElementById('playerCam');
    cam.object3D.rotation.set(0, 0, 0);
    const look = cam.components['look-controls'];
    look.yawObject.rotation.y = 0;
    look.pitchObject.rotation.x = 0;
    scene.play();
  });

  const glow = await page.evaluate(() => ({
    altar: document.getElementById('altar-1').components['altar-glow'].sprite?.visible,
    beam: document.getElementById('altar-1').components['altar-glow'].beam?.visible,
    pot: document.getElementById('oil-pot-0').components['pot-glow'].sprite?.visible
  }));
  check('altar guides and oil-pot glow remain visible', glow.altar && glow.beam && glow.pot);
  const zBefore = await page.evaluate(() => document.getElementById('playerRig').object3D.position.z);
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(z => document.getElementById('playerRig').object3D.position.z < z - 0.5, {}, zBefore);
  } finally { await page.keyboard.up('KeyW'); }
  check('W moves in camera-forward direction', await page.evaluate(z => document.getElementById('playerRig').object3D.position.z < z - 0.5, zBefore));
  await shot('game');

  const oil = await page.evaluate(() => {
    const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
    const lantern = document.getElementById('carried-lantern').components['lantern-model'];
    const brightness = () => [
      document.getElementById('lamp-light').getObject3D('light').intensity,
      lantern.glowMaterial.emissiveIntensity,
      lantern.coreMaterial.emissiveIntensity,
      lantern.carriedMaterials.frame.emissiveIntensity
    ];
    document.getElementById('playerRig').object3D.position.set(6, 0, -4);
    MS.oil = 100;
    lamp.tick(0, 0);
    const full = brightness();
    for (let i = 0; i < 20; i++) lamp.tick(i * 50, 50);
    const drained = 100 - MS.oil;
    // Empty-oil attacks are covered separately; inspect zero-light output
    // while gameplay is paused so this material test cannot end the run.
    MS.playing = false; MS.oil = 0;
    lamp.tick(0, 0);
    const empty = brightness(), emptyOil = MS.oil;
    lamp.addOil(45);
    lamp.tick(0, 0);
    const refilled = brightness(), oil = MS.oil; MS.playing = true;
    return { full, drained, empty, emptyOil, refilled, oil };
  });
  check('oil drains at 1.2 per second and powers down the entire lantern at zero',
    Math.abs(oil.drained - 1.2) < 1e-8 && oil.emptyOil === 0 && oil.empty.every(value => value === 0), JSON.stringify(oil));
  check('refilling restores the lantern glow and light output',
    oil.oil === 45 && oil.refilled.every((value, i) => value > 0 && value < oil.full[i]), JSON.stringify(oil));
  await page.evaluate(() => document.getElementById('playerRig').setAttribute('position', '8 0 4'));
  await wait(() => !document.getElementById('oil-pot-0').components['oil-pot'].available);
  await wait(() => document.getElementById('oil-pot-0').components['pot-glow'].sprite.visible === false);
  check('oil pickup hides its guide', true);

  await page.evaluate(() => {
    document.getElementById('playerRig').setAttribute('position', '-13.4 0 -9');
    const look = document.getElementById('playerCam').components['look-controls'];
    look.yawObject.rotation.y = Math.PI / 2;
    look.pitchObject.rotation.x = -0.15;
  });
  await wait(() => document.getElementById('altar-0').components.altar.inRange);
  await page.keyboard.press('KeyE');
  await wait(() => document.getElementById('altar-0').components.altar.lit);
  check('look + E lights altar and updates progress', (await state()).altarsLit === 1);
  await wait(() => document.getElementById('altar-0').components['altar-glow'].sprite.visible === false);
  check('lit altar hides its guide', true);
  await shot('altar-lit');
  await reset();
  check('R resets oil, altars and game state', (await state()).oil > 95);

  // Controlled positions test real AI/model ticks while avoiding random encounter timing.
  await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    demon.setAttribute('position', '0 0 9');
    demon.components['sohon-ai'].phase = 'stalk';
    demon.components['sohon-ai'].stunUntil = 0;
  });
  await wait(() => MS.demonStare > 0.95 && MS.demonDistance < 10);
  const staring = await page.evaluate(() => {
    const ai = document.getElementById('sohon').components['sohon-ai'];
    return { state: ai.state, speed: ai.speed, distance: MS.demonDistance };
  });
  check('staring pins the demon', staring.speed < 0.5, JSON.stringify(staring));
  const cameraSafe = await page.evaluate(() => {
    const parent = document.getElementById('shakeRig').object3D;
    const fear = document.getElementById('shakeRig').components['fear-effects'];
    MS.demonDistance = 2;
    for (let i = 0; i < 120; i++) fear.tick(i * 16, 16);
    return parent.rotation.x === 0 && parent.rotation.y === 0 && parent.rotation.z === 0;
  });
  check('proximity effects never rotate the camera rig', cameraSafe);
  // Freeze the encounter for repeatable, unobstructed close character portraits.
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.pause();
    const demon = document.getElementById('sohon');
    demon.object3D.rotation.y = -0.25;
    demon.components['mahasona-model'].pose(0.05, 0, 'lurk', 0);
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await shot('demon');
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const model = document.getElementById('sohon').components['mahasona-model'];
    for (let i = 0; i < 35; i++) model.pose(0.05, 0, 'roar', 0.12);
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await shot('demon-roar');
  const poseReset = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const model = document.getElementById('sohon').components['mahasona-model'];
    model.onReset();
    const grounded = Math.abs(new AFRAME.THREE.Box3().setFromObject(model.model).min.y) < 0.025;
    const restored = model.roar === 0 && model.phase === 0 && model.rig.head.rotation.y === 0 &&
      grounded && model.rig.legL.rotation.x === 0 && model.rig.jaw.rotation.x < 0.2;
    scene.play();
    return restored;
  });
  check('restart restores relaxed model pose after roar', poseReset);

  const encounter = await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    const ai = demon.components['sohon-ai'];
    const cam = document.getElementById('playerCam');
    const scene = document.querySelector('a-scene');
    ai.resetEncounter();
    demon.object3D.position.set(0, 0, 3);
    cam.object3D.rotation.y = Math.PI;
    scene.object3D.updateMatrixWorld(true);
    const initial = demon.object3D.position.clone();
    ai.tick(0, 50);
    const lurk = demon.object3D.position.distanceTo(initial) < 0.001 && ai.state === 'lurk';
    ai.phase = 'stalk'; ai.nextRoarAt = 1e6; ai.nextLurkAt = 1e6;
    ai.tick(50, 50);
    const stalk = ai.speed;
    cam.object3D.rotation.y = 0;
    scene.object3D.updateMatrixWorld(true);
    ai.tick(100, 50);
    const pinned = ai.state === 'pinned' && ai.speed < stalk * 0.2;
    cam.object3D.rotation.y = Math.PI;
    scene.object3D.updateMatrixWorld(true);
    ai.nextRoarAt = 0; ai.unseenFor = 1;
    let roars = 0;
    const count = () => roars++;
    window.addEventListener('ms-demon-roar', count);
    ai.tick(150, 50);
    const windup = ai.state === 'roar' && ai.speed === 0;
    for (let i = 0; i < 33; i++) ai.tick(200 + i * 50, 50);
    const chase = ai.state === 'chase' && ai.speed > stalk * 2;
    window.removeEventListener('ms-demon-roar', count);
    ai.resetEncounter();
    demon.object3D.position.set(0, 0, 9);
    cam.object3D.rotation.y = 0;
    scene.object3D.updateMatrixWorld(true);
    return { lurk, stalk, pinned, windup, chase, roars };
  });
  check('demon holds still, stalks and reacts to gaze', encounter.lurk && encounter.stalk > 0 && encounter.pinned, JSON.stringify(encounter));
  check('one roar warning precedes an aggressive chase', encounter.windup && encounter.chase && encounter.roars === 1, JSON.stringify(encounter));

  const adapter = await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    const fallback = demon.components['mahasona-model'].model;
    demon.setAttribute('mahasona-gltf', '');
    const adapter = demon.components['mahasona-gltf'];
    const before = fallback.visible;
    adapter.loadModel({ detail: { model: new AFRAME.THREE.Group() } });
    const invalid = fallback.visible;
    const mesh = new AFRAME.THREE.Mesh(new AFRAME.THREE.BoxGeometry(1, 1, 1), new AFRAME.THREE.MeshStandardMaterial());
    mesh.position.set(2, 1, -3);
    demon.object3D.add(mesh);
    mesh.animations = ['idle', 'walk', 'run'].map(name => new AFRAME.THREE.AnimationClip(name, 1,
      [new AFRAME.THREE.NumberKeyframeTrack('.rotation[x]', [0, 1], [0, 0.3])]));
    adapter.loadModel({ detail: { model: mesh } });
    const loaded = !fallback.visible && adapter.model === mesh;
    mesh.updateMatrix();
    mesh.geometry.computeBoundingBox();
    const localBounds = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix);
    const localCenter = localBounds.getCenter(new AFRAME.THREE.Vector3());
    const centered = Math.abs(localCenter.x) < 0.001 && Math.abs(localCenter.z) < 0.001 &&
      Math.abs(localBounds.min.y) < 0.001 && Math.abs(localBounds.max.y - 2.5) < 0.001;
    const ai = demon.components['sohon-ai'];
    ai.state = 'chase'; ai.speed = 3.55;
    adapter.tick(0, 50);
    const running = adapter.current?.getClip().name === 'run';
    adapter.onReset();
    const reset = adapter.current === null && adapter.mixer.time === 0 && Math.abs(mesh.rotation.x) < 0.001;
    demon.removeAttribute('mahasona-gltf');
    const removed = fallback.visible;
    demon.object3D.remove(mesh);
    mesh.geometry.dispose(); mesh.material.dispose();
    ai.resetEncounter();
    return { before, invalid, loaded, centered, running, reset, removed };
  });
  check('GLB adapter preserves fallback and selects chase animation', Object.values(adapter).every(Boolean), JSON.stringify(adapter));

  await reset();
  await page.evaluate(() => document.getElementById('sohon').setAttribute('position', '0 0 9'));
  const beforeDrum = await page.evaluate(() => document.getElementById('sohon').object3D.position.distanceTo(document.getElementById('playerRig').object3D.position));
  await page.keyboard.press('KeyF');
  const drum = await page.evaluate(() => {
    const ai = document.getElementById('sohon').components['sohon-ai'];
    return { playing: MS.playing, stunned: ai.stunUntil > ai.elapsed,
      distance: document.getElementById('sohon').object3D.position.distanceTo(document.getElementById('playerRig').object3D.position),
      readyIn: MS.drumReadyAt - performance.now() };
  });
  check('F pushes demon back and stuns it', drum.stunned && drum.distance > beforeDrum + 3 && drum.readyIn > 3000, JSON.stringify(drum));

  const audio = await page.evaluate(() => {
    const A = window.MSAudio;
    A.update(0.05);
    return { started: A.started, state: A.ctx?.state, growl: !!A.growlGain, master: !!A.master };
  });
  check('main audio system starts with the game', audio.started && audio.state === 'running' && audio.growl && audio.master, JSON.stringify(audio));

  await reset();
  const catchSequence = await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    const player = document.getElementById('playerRig').object3D;
    const camera = document.getElementById('playerCam').object3D;
    const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
    const animation = demon.components['mahasona-catch'];
    const ai = demon.components['sohon-ai'];
    const model = demon.components['mahasona-model'];
    const loseScreen = document.getElementById('lose-screen');
    player.position.set(0, 0, 8);
    camera.rotation.set(0, 0, 0);
    demon.object3D.position.set(0, 0, 5);
    ai.stunUntil = 0;
    ai.nextRoarAt = 1e6;
    ai.setPhase('stalk');
    MS.oil = 45;
    ai.tick(0, 50);
    const refillRestoresGaze = ai.state === 'pinned' && ai.speed < ai.data.stalkSpeed * 0.2;
    MS.oil = 0;
    ai.tick(0, 50);
    const caughtWhileStaring = MS.catching && MS.deathReason === 'oil-empty';
    const started = MS.over && !MS.playing && MS.catching && getComputedStyle(loseScreen).display === 'none';
    const openHand = model.rig.fingers[0][0].rotation.x;
    for (let i = 0; i < 18; i++) animation.tick(i * 50, 50);
    const openJaw = model.rig.jaw.rotation.x;
    const closedHand = model.rig.fingers[0][0].rotation.x;
    for (let i = 0; i < 5; i++) animation.tick(i * 50, 50);
    const closedJaw = model.rig.jaw.rotation.x;
    for (let i = 0; i < 15; i++) animation.tick(i * 50, 50);
    return { refillRestoresGaze, caughtWhileStaring, started, openHand, closedHand, openJaw, closedJaw,
      finished: !MS.catching && animation.fade.material.opacity === 1 && getComputedStyle(loseScreen).display === 'flex' };
  });
  check('oil preserves gaze protection until an empty lamp triggers an immediate catch',
    catchSequence.refillRestoresGaze && catchSequence.caughtWhileStaring, JSON.stringify(catchSequence));
  check('catch ends gameplay and animates a grab and bite before showing defeat',
    catchSequence.started && catchSequence.openJaw > 0.7 && catchSequence.closedJaw < 0.2 &&
    catchSequence.openHand - catchSequence.closedHand > 0.7 && catchSequence.finished, JSON.stringify(catchSequence));
  await reset();
  const catchRestart = await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    const animation = demon.components['mahasona-catch'];
    const ai = demon.components['sohon-ai'];
    const player = document.getElementById('playerRig').object3D.position;
    const lamp = document.getElementById('carried-lamp').object3D;
    const lampHeight = lamp.position.y;
    demon.object3D.position.copy(player).add(new AFRAME.THREE.Vector3(0, 0, 0.8));
    ai.tick(0, 50);
    const started = MS.catching;
    for (let i = 0; i < 12; i++) animation.tick(i * 50, 50);
    const lampDropped = lamp.position.y < lampHeight - 0.5;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
    for (let i = 0; i < 40; i++) animation.tick(i * 50, 50);
    return started && lampDropped && lamp.position.y === lampHeight &&
      !MS.catching && MS.playing && !MS.over && !animation.fade.parent &&
      document.getElementById('playerCam').getAttribute('look-controls').enabled &&
      getComputedStyle(document.getElementById('lose-screen')).display === 'none';
  });
  check('restarting during a catch restores the lantern and look controls', catchRestart);
  await reset();
  await page.evaluate(() => ['altar-0', 'altar-1', 'altar-2'].forEach(id => document.getElementById(id).components.altar.lightAltar()));
  check('third lamp pauses the night for the final ritual', await page.evaluate(() =>
    MS.ritual === 'ready' && !MS.won && !MS.playing && !MSAudio.dawnMode));
  await page.click('#banish-btn');
  await wait(() => MS.won && MS.over);
  check('completed banishment triggers dawn', (await state()).won);
  // Advance actual transitions with bounded ticks so headless FPS does not affect the regression.
  const dawn = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const ai = document.getElementById('sohon').components['sohon-ai'];
    for (let i = 0; i < 240; i++) { scene.components.dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
    return { visible: document.getElementById('sohon').object3D.visible, win: document.getElementById('win-screen').style.display };
  });
  check('dawn hides demon and displays win screen', dawn.visible === false && dawn.win === 'flex');
  await shot('dawn');
  await reset();
  const restored = await page.evaluate(() => {
    const demon = document.getElementById('sohon');
    return { visible: demon.object3D.visible, scale: demon.object3D.scale.x, y: demon.object3D.position.y, dawn: MSAudio.dawnMode };
  });
  check('restart restores demon after complete dawn', restored.visible && restored.scale === 1 && Math.abs(restored.y) < 0.2 && !restored.dawn, JSON.stringify(restored));
  check('no browser, asset or script errors', errors.length === 0, errors.join('\n'));
  console.log(`\n${checks - failures}/${checks} checks passed. Screenshots: ${shots}`);
} catch (error) {
  failures++;
  console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
