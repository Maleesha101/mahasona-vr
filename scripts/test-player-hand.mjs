/* Browser checks for the player's modeled lantern grip and forearm.
 * Keep A-Frame input playing; advance simulation deterministically while the
 * software renderer only draws screenshots.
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
async function shot(page, name) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(output, name + '.png') });
}
async function gripStudio(page, name, yaw) {
  await page.evaluate(yaw => {
    const T = AFRAME.THREE, scene = document.querySelector('a-scene');
    const world = new T.Scene(); world.background = new T.Color('#11151c');
    const assembly = document.getElementById('carried-lamp').object3D.clone(true);
    assembly.position.set(0, 0, 0); assembly.rotation.set(0, yaw, 0); assembly.scale.setScalar(1);
    world.add(assembly);
    world.add(new T.HemisphereLight(0xe2e5ee, 0x46301c, 1.6));
    const key = new T.DirectionalLight(0xffdfb0, 2.2); key.position.set(1, 2, 3); world.add(key);
    const camera = new T.PerspectiveCamera(35, innerWidth / innerHeight, .02, 20);
    camera.position.set(.43, .52, .85); camera.lookAt(.05, .34, .03);
    document.getElementById('hud').style.visibility = 'hidden';
    document.getElementById('vignette').style.visibility = 'hidden';
    world.updateMatrixWorld(true); scene.renderer.render(world, camera);
  }, yaw);
  await page.screenshot({ path: path.join(output, name + '.png') });
  await page.evaluate(() => {
    document.getElementById('hud').style.visibility = '';
    document.getElementById('vignette').style.visibility = '';
  });
}

try {
  await mkdir(output, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: true, args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720'
  ] });
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
  page.setDefaultTimeout(45000);
  page.on('pageerror', error => { if (!/pointer lock|PointerLock/i.test(error.message)) errors.push(error.message); });
  page.on('console', message => {
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded &&
    !document.getElementById('begin-btn').disabled &&
    document.getElementById('player-lantern-hand')?.components['player-lantern-hand']?.model);
  await page.click('#begin-btn');
  await page.waitForFunction(() => MS.playing && MSAudio.ctx?.state === 'running' &&
    getComputedStyle(document.getElementById('title-screen')).display === 'none');
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'); scene.renderer.setAnimationLoop(null);
    const ai = document.getElementById('sohon').components['sohon-ai']; ai.stunUntil = ai.elapsed + 1e6;
    const hand = document.getElementById('player-lantern-hand');
    window.__handModel = hand.components['player-lantern-hand'].model;
    window.__handAssembly = document.getElementById('carried-lamp').object3D;
    window.__handState = function () {
      scene.object3D.updateMatrixWorld(true);
      const T = AFRAME.THREE, component = hand.components['player-lantern-hand'];
      const lantern = document.getElementById('carried-lantern'), cam = document.getElementById('playerCam');
      const grip = hand.object3D.localToWorld(component.gripPoint.clone());
      const ringTop = lantern.object3D.localToWorld(new T.Vector3(0, .999765, 0));
      const center = new T.Vector3(); scene.camera.getWorldPosition(center);
      const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(0, 0), scene.camera);
      let visibleVertices = 0, totalVertices = 0, closestSurfaceToHandle = Infinity;
      component.model.traverse(mesh => {
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.attributes.position;
        for (let i = 0; i < positions.count; i += Math.max(1, Math.floor(positions.count / 250))) {
          const v = new T.Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
          closestSurfaceToHandle = Math.min(closestSurfaceToHandle, v.distanceTo(ringTop));
          v.project(scene.camera);
          totalVertices++;
          if (v.x > -1 && v.x < 1 && v.y > -1 && v.y < 1 && v.z > -1 && v.z < 1) visibleVertices++;
        }
      });
      return { grip: grip.toArray(), ringTop: ringTop.toArray(), contact: grip.distanceTo(ringTop),
        gripCamera: cam.object3D.worldToLocal(grip.clone()).toArray(),
        assemblyPosition: window.__handAssembly.position.toArray(),
        assemblyRotation: window.__handAssembly.rotation.toArray(),
        sameModel: component.model === window.__handModel, count: document.querySelectorAll('[player-lantern-hand]').length,
        visible: hand.object3D.visible && component.model.visible,
        crosshairHits: ray.intersectObject(component.model, true).length,
        visibleVertices, totalVertices, closestSurfaceToHandle,
        yaw: cam.components['look-controls'].yawObject.rotation.y,
        cameraPosition: cam.object3D.position.toArray(), cameraRotation: cam.object3D.rotation.toArray() };
    };
  });

  const geometry = await page.evaluate(() => {
    const T = AFRAME.THREE, el = document.getElementById('player-lantern-hand');
    const c = el.components['player-lantern-hand'], clone = c.model.clone(true);
    clone.updateMatrixWorld(true); const box = new T.Box3().setFromObject(clone);
    let triangles = 0, meshes = 0, finite = true, lights = 0;
    const parts = [], textures = new Set(), geometries = [];
    c.model.traverse(mesh => {
      if (mesh.isLight) lights++;
      if (!mesh.isMesh) return;
      meshes++; parts.push(mesh.name, ...(mesh.userData.parts || [])); geometries.push(mesh.geometry.uuid);
      triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
      for (const attr of [mesh.geometry.attributes.position, mesh.geometry.attributes.normal]) {
        if (!attr || [...attr.array].some(x => !Number.isFinite(x))) finite = false;
      }
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        for (const map of [mat.map, mat.normalMap, mat.bumpMap, mat.roughnessMap, mat.emissiveMap]) if (map) textures.add(map);
      }
    });
    window.__handGeometry = geometries;
    return { triangles, meshes, finite, lights, parts, size: box.getSize(new T.Vector3()).toArray(),
      maps: [...textures].map(t => [t.image?.width, t.image?.height]),
      parent: el.parentElement.id, rigParent: el.closest('a-camera')?.id };
  });
  check('the player has one modeled hand attached to the carried lantern', geometry.parent === 'carried-lamp' && geometry.rigParent === 'playerCam', geometry);
  check('hand and forearm geometry is finite and fully dimensional', geometry.finite && geometry.size.every(x => x > .025) && geometry.size[1] > .12, geometry);
  check('hand geometry stays within its triangle and draw-call budget', geometry.triangles > 200 && geometry.triangles <= 8000 && geometry.meshes <= 5, geometry);
  check('the hand adds no lights or oversized texture maps', geometry.lights === 0 && geometry.maps.every(size => size.every(x => x <= 512)), geometry.maps);
  const initial = await page.evaluate(() => window.__handState());
  check('the hand grips the lantern upper handle rather than floating beside it', initial.contact < .025 && initial.closestSurfaceToHandle < .02, initial);
  check('the hand is visible while keeping the crosshair clear', initial.visible && initial.visibleVertices > 15 && initial.crosshairHits === 0, initial);
  report.initial = initial;
  const oil = await page.evaluate(() => {
    const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
    const hand = document.getElementById('player-lantern-hand').components['player-lantern-hand'];
    // Inspect lighting outside active play; empty oil now starts a fatal encounter.
    const playing = MS.playing; MS.playing = false;
    MS.oil = 100; lamp.tick(0, 0);
    const full = hand.materials.skin.emissiveIntensity;
    MS.oil = 0; lamp.tick(0, 0);
    const low = hand.materials.skin.emissiveIntensity;
    MS.oil = 100; lamp.tick(0, 0);
    MS.playing = playing;
    return { full, low, restored: hand.materials.skin.emissiveIntensity };
  });
  check('lantern oil dims the hand lighting and refill restores it', oil.full > oil.low * 1.5 && oil.low > 0 && Math.abs(oil.restored - oil.full) < 1e-8, oil);
  await shot(page, 'player-hand-night');
  await gripStudio(page, 'player-hand-grip-front', 0);
  await gripStudio(page, 'player-hand-grip-side', Math.PI / 2);

  await page.keyboard.down('KeyW');
  const walking = await page.evaluate(() => {
    const rig = document.getElementById('playerRig'), before = rig.object3D.position.clone();
    for (let i = 0; i < 12; i++) rig.components['player-move'].tick(i * 50, 50);
    return { moved: before.distanceTo(rig.object3D.position), hand: window.__handState() };
  });
  await page.keyboard.up('KeyW');
  check('real W input moves the player while the hand stays on the handle', walking.moved > .5 && walking.hand.contact < .025 &&
    Math.hypot(...walking.hand.gripCamera.map((x, i) => x - initial.gripCamera[i])) < 1e-5, walking);
  await page.mouse.move(850, 530); await page.mouse.down(); await page.mouse.move(940, 510, { steps: 5 }); await page.mouse.up();
  const looked = await page.evaluate(() => {
    const cam = document.getElementById('playerCam'); cam.components['look-controls'].tick(0, 16);
    return window.__handState();
  });
  check('real mouse look stays responsive and preserves the held assembly', Math.abs(looked.yaw - initial.yaw) > .001 && looked.contact < .025 &&
    Math.hypot(...looked.gripCamera.map((x, i) => x - initial.gripCamera[i])) < 1e-5 && looked.crosshairHits === 0, looked);
  const comfort = await page.evaluate(() => {
    const cam = document.getElementById('playerCam'), scene = document.querySelector('a-scene');
    const before = cam.object3D.position.toArray().concat(cam.object3D.rotation.toArray());
    const c = document.getElementById('player-lantern-hand').components['player-lantern-hand'];
    for (let i = 0; i < 120; i++) if (c.tick) c.tick(i * 50, 50);
    scene.object3D.updateMatrixWorld(true);
    return { before, after: cam.object3D.position.toArray().concat(cam.object3D.rotation.toArray()), hand: window.__handState() };
  });
  check('hand updates do not force camera movement or change the grip', JSON.stringify(comfort.before) === JSON.stringify(comfort.after) && comfort.hand.contact < .025, comfort);

  const caughtCamera = await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), rig = document.getElementById('playerRig');
    const demon = document.getElementById('sohon'), ai = demon.components['sohon-ai'];
    const animation = demon.components['mahasona-catch'];
    const { cameraPosition, cameraRotation } = window.__handState();
    demon.object3D.position.copy(rig.object3D.position); demon.object3D.position.x += .8;
    ai.stunUntil = 0; scene.object3D.updateMatrixWorld(true); ai.tick(0, 50);
    for (let i = 0; i < 40; i++) animation.tick(i * 50, 50);
    return { cameraPosition, cameraRotation };
  });
  await page.waitForSelector('#lose-screen', { visible: true });
  const defeat = await page.evaluate(() =>
    ({ over: MS.over, won: MS.won, playing: MS.playing, hand: window.__handState() }));
  check('the completed catch preserves the camera pose and a single hand gripping the lantern',
    defeat.over && !defeat.won && !defeat.playing && defeat.hand.sameModel && defeat.hand.count === 1 &&
    defeat.hand.contact < .025 && JSON.stringify(caughtCamera.cameraPosition) === JSON.stringify(defeat.hand.cameraPosition) &&
    JSON.stringify(caughtCamera.cameraRotation) === JSON.stringify(defeat.hand.cameraRotation), defeat);
  await page.keyboard.press('KeyR');
  await page.evaluate(() => {
    ['altar-0', 'altar-1', 'altar-2'].forEach(id => document.getElementById(id).components.altar.lightAltar());
  });
  await page.click('#banish-btn');
  await page.waitForFunction(() => MS.won);
  const dawn = await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), ai = document.getElementById('sohon').components['sohon-ai'];
    for (let i = 0; i < 240; i++) { scene.components.dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
    return { won: MS.won, complete: MS.dawnComplete, hand: window.__handState() };
  });
  check('the hand survives the complete sunrise with its grip intact', dawn.won && dawn.complete && dawn.hand.sameModel && dawn.hand.count === 1 && dawn.hand.contact < .025, dawn);
  await page.click('#explore-btn');
  await page.keyboard.down('KeyW');
  const morning = await page.evaluate(() => {
    const rig = document.getElementById('playerRig'), before = rig.object3D.position.clone();
    for (let i = 0; i < 12; i++) rig.components['player-move'].tick(i * 50, 50);
    return { exploring: MS.exploring, playing: MS.playing, moved: before.distanceTo(rig.object3D.position), hand: window.__handState() };
  });
  await page.keyboard.up('KeyW');
  check('morning walking keeps the hand and lantern attached without restarting combat', morning.exploring && !morning.playing && morning.moved > .5 && morning.hand.sameModel && morning.hand.contact < .025, morning);
  await page.evaluate(() => { document.getElementById('playerRig').object3D.position.set(0, 0, 13); });
  await shot(page, 'player-hand-morning');
  await page.keyboard.press('KeyR');
  const reset = await page.evaluate(() => {
    const el = document.getElementById('player-lantern-hand'), c = el.components['player-lantern-hand'];
    const ids = []; c.model.traverse(mesh => { if (mesh.isMesh) ids.push(mesh.geometry.uuid); });
    return { playing: MS.playing, won: MS.won, exploring: MS.exploring, altars: MS.altarsLit, oil: MS.oil,
      hand: window.__handState(), sameGeometry: JSON.stringify(ids) === JSON.stringify(window.__handGeometry) };
  });
  check('restarting restores the night without duplicating the hand or its geometry', reset.playing && !reset.won && !reset.exploring && reset.altars === 0 &&
    reset.oil === 100 && reset.hand.sameModel && reset.hand.count === 1 && reset.sameGeometry && reset.hand.contact < .025, reset);
  report.geometry = geometry; report.reset = reset;
  check('player hand flows have no browser, script or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'player-hand-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} player hand checks passed.`);
} catch (error) {
  failures++; console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
