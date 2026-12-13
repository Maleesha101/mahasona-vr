/* Deterministic movement and rendered-mesh deformation checks.
 * Uses real AI/component ticks without depending on software WebGL frame rate.
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(dir, 'shots');
const url = process.env.BASE_URL || process.env.GAME_URL || 'http://127.0.0.1:8000';
const executablePath = [process.env.CHROME_PATH,
  process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean).find(existsSync);
if (!executablePath) throw new Error('Install Chrome/Edge or set CHROME_PATH.');
let browser, checks = 0, failures = 0;
const errors = [], report = { checks: [] };
function check(name, ok, details) {
  checks++;
  if (!ok) failures++;
  report.checks.push({ name, passed: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ': ' + JSON.stringify(details)}`);
}

try {
  await mkdir(output, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: true, args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--window-size=640,360'
  ] });
  const page = await browser.newPage();
  await page.setViewport({ width: 640, height: 360 });
  page.setDefaultTimeout(45000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded &&
    !document.getElementById('begin-btn').disabled);
  await page.click('#begin-btn');
  await page.evaluate(async () => {
    await MSAudio.ready;
    const scene = document.querySelector('a-scene');
    scene.pause(); scene.renderer.setAnimationLoop(null);
  });

  const movement = await page.evaluate(() => {
    const T = AFRAME.THREE, scene = document.querySelector('a-scene');
    const demon = document.getElementById('sohon'), ai = demon.components['sohon-ai'];
    const rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
    function setup(phase, position, gaze = false) {
      ai.resetEncounter();
      MS.playing = true; MS.over = false; MS.won = false; MS.oil = 100; MS.altarsLit = 0;
      rig.object3D.position.set(0, 0, 13);
      cam.object3D.rotation.set(0, gaze ? 0 : Math.PI, 0);
      demon.object3D.position.fromArray(position); demon.object3D.rotation.set(0, 0, 0);
      ai.phase = phase; ai.phaseUntil = 1e9; ai.nextRoarAt = ai.nextLurkAt = 1e9;
      ai.waypoint.set(10, 0, -15);
      scene.object3D.updateMatrixWorld(true);
    }
    function travel(phase, position, gaze = false) {
      setup(phase, position, gaze);
      const start = demon.object3D.position.clone();
      for (let i = 0; i < 20; i++) ai.tick(i * 50, 50);
      return { moved: start.distanceTo(demon.object3D.position), speed: ai.speed, state: ai.state };
    }
    const stalk = travel('stalk', [0, 0, 3]);
    const roam = travel('roam', [0, 0, -20]);
    const chase = travel('chase', [0, 0, 3]);
    const pinned = travel('stalk', [0, 0, 3], true);
    setup('stalk', [0, 0, 3]);
    const distanceBefore = demon.object3D.position.distanceTo(rig.object3D.position);
    ai.applyDrum(rig.object3D.position.clone());
    const pushed = demon.object3D.position.clone();
    for (let i = 0; i < 20; i++) ai.tick(i * 50, 50);
    const drum = { moved: pushed.distanceTo(demon.object3D.position), state: ai.state,
      pushback: pushed.distanceTo(rig.object3D.position) - distanceBefore };
    ai.resetEncounter();
    return { stalk, roam, chase, pinned, drum };
  });
  check('stalking covers 1.35 m in one simulated second (1.5x)', Math.abs(movement.stalk.moved - 1.35) < 1e-5, movement.stalk);
  check('roaming covers 0.93 m in one simulated second (1.5x)', Math.abs(movement.roam.moved - 0.93) < 1e-5, movement.roam);
  check('chase remains 3.55 m per simulated second', Math.abs(movement.chase.moved - 3.55) < 1e-5, movement.chase);
  check('gaze still slows the faster stalk to one tenth', Math.abs(movement.pinned.moved - movement.stalk.moved * 0.1) < 1e-5 && movement.pinned.state === 'pinned', movement.pinned);
  check('drum keeps its 4.5 m pushback and stops movement during stun', movement.drum.moved < 1e-8 && Math.abs(movement.drum.pushback - 4.5) < 1e-5 && movement.drum.state === 'stunned', movement.drum);

  const hands = await page.evaluate(() => {
    const T = AFRAME.THREE, scene = document.querySelector('a-scene');
    const model = document.getElementById('sohon').components['mahasona-model'];
    const r = model.rig, skins = r.handSkins || [];
    const contract = skins.length === 2 && r.hands?.length === 2 && r.thumbs?.length === 2 &&
      r.fingers?.length === 2 && r.fingers.every(side => side.length === 4) &&
      r.fingerTips?.length === 2 && r.fingerTips.every(side => side.length === 4);
    if (!contract) return { contract: false };
    MS.playing = true; model.model.visible = true;
    const camera = document.getElementById('playerCam').object3D;
    scene.object3D.updateMatrixWorld(true);
    const cameraBefore = camera.matrixWorld.toArray();
    let weightsValid = true, finite = true, triangles = 0;
    model.model.traverse(object => {
      if (!object.isMesh) return;
      const positions = object.geometry.getAttribute('position');
      triangles += (object.geometry.index?.count || positions.count) / 3;
      for (const value of positions.array) if (!Number.isFinite(value)) finite = false;
    });
    for (const skin of skins) {
      const indices = skin.geometry.getAttribute('skinIndex'), weights = skin.geometry.getAttribute('skinWeight');
      if (!skin.isSkinnedMesh || !indices || !weights || !skin.skeleton) { weightsValid = false; continue; }
      for (let i = 0; i < weights.count; i++) {
        let total = 0;
        for (let c = 0; c < 4; c++) {
          const value = weights.array[i * 4 + c], index = indices.array[i * 4 + c];
          if (!Number.isFinite(value) || value < 0 || index < 0 || index >= skin.skeleton.bones.length) weightsValid = false;
          total += value;
        }
        if (Math.abs(total - 1) > 1e-4) weightsValid = false;
      }
    }
    function vertexSnapshot() {
      scene.object3D.updateMatrixWorld(true);
      const values = [];
      for (const skin of skins) {
        skin.skeleton.update();
        const count = skin.geometry.getAttribute('position').count, stride = Math.max(1, Math.floor(count / 180));
        for (let i = 0; i < count; i += stride) {
          const p = new T.Vector3();
          if (skin.getVertexPosition) skin.getVertexPosition(i, p);
          else { p.fromBufferAttribute(skin.geometry.getAttribute('position'), i); skin.applyBoneTransform(i, p); }
          values.push(p.x, p.y, p.z);
        }
      }
      return values;
    }
    function maxDifference(a, b) { return Math.max(...a.map((v, i) => Math.abs(v - b[i]))); }
    function rotations() {
      return r.hands.concat(r.fingers.flat(), r.fingerTips.flat(), r.thumbs).flatMap(bone => [bone.rotation.x, bone.rotation.y, bone.rotation.z]);
    }
    model.onReset(); const restedVertices = vertexSnapshot(), restedRotations = rotations();
    function simulate(state, speed) {
      model.onReset();
      for (let i = 0; i < 35; i++) model.pose(0.05, speed, state, 0);
      return { vertices: vertexSnapshot(), rotations: rotations() };
    }
    const idle = simulate('lurk', 0), walking = simulate('stalk', 1.35), roar = simulate('roar', 0), chase = simulate('chase', 3.55);
    const fingersSpread = Math.max(...r.fingers[0].map(b => b.rotation.x)) - Math.min(...r.fingers[0].map(b => b.rotation.x));
    model.onReset(); const resetVertices = vertexSnapshot(), resetRotations = rotations();
    scene.object3D.updateMatrixWorld(true);
    const cameraAfter = camera.matrixWorld.toArray();
    let events = 0;
    const onStep = () => events++;
    window.addEventListener('ms-demon-step', onStep);
    function stepCount(speed) {
      events = 0; model.onReset();
      for (let i = 0; i < 80; i++) model.pose(0.05, speed, 'stalk', 0);
      return events;
    }
    const oldCadence = stepCount(0.9), newCadence = stepCount(1.35);
    window.removeEventListener('ms-demon-step', onStep);
    model.onReset();
    return { contract, weightsValid, finite, triangles,
      idle: maxDifference(idle.vertices, restedVertices), walk: maxDifference(walking.vertices, restedVertices),
      roar: maxDifference(roar.vertices, restedVertices), chase: maxDifference(chase.vertices, restedVertices),
      chaseVersusRoar: maxDifference(chase.vertices, roar.vertices), fingersSpread,
      reset: maxDifference(resetVertices, restedVertices), resetBones: maxDifference(resetRotations, restedRotations),
      camera: maxDifference(cameraBefore, cameraAfter), oldCadence, newCadence };
  });
  check('both hands have animated wrist, finger and thumb bones', hands.contract, hands);
  check('skin weights are finite, normalized and reference valid bones', hands.contract && hands.weightsValid);
  check('idle breathing visibly deforms hand vertices', hands.idle > 0.0001, hands.idle);
  check('walking, roaring and chasing visibly deform hand vertices', hands.walk > 0.0001 && hands.roar > 0.001 && hands.chase > 0.001 && hands.chaseVersusRoar > 0.001,
    { walking: hands.walk, roaring: hands.roar, chasing: hands.chase, stateDifference: hands.chaseVersusRoar });
  check('fingers have staggered rather than identical curl motion', hands.fingersSpread > 0.001, hands.fingersSpread);
  check('reset restores exact rested hand deformation and bones', hands.reset < 1e-6 && hands.resetBones < 1e-6, { vertices: hands.reset, bones: hands.resetBones });
  check('hand animation never moves the player camera', hands.camera < 1e-10, hands.camera);
  check('faster walking produces 1.5x gait contact cadence', hands.oldCadence > 0 && Math.abs(hands.newCadence / hands.oldCadence - 1.5) < 0.1,
    { previous: hands.oldCadence, faster: hands.newCadence });
  check('animated geometry remains finite and below 40k triangles', hands.finite && hands.triangles < 40000, hands.triangles);
  check('no browser, script or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'hand-motion-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} hand and speed checks passed.`);
} catch (error) {
  failures++;
  console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
