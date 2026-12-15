/* Browser validation and visual captures for the original central nuga tree.
 * Render checkpoints while actual component ticks/input remain available.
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
function check(name, passed, details) {
  checks++; if (!passed) failures++;
  report.checks.push({ name, passed: !!passed, details });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ': ' + JSON.stringify(details)}`);
}
async function shot(page, name) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.object3D.updateMatrixWorld(true); scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(output, name + '.png') });
}
async function studio(page, name, cameraPosition, target) {
  await page.evaluate(({ cameraPosition, target }) => {
    const T = AFRAME.THREE, game = document.querySelector('a-scene');
    const scene = new T.Scene(); scene.background = new T.Color('#cbd3c4');
    const tree = document.getElementById('banyan').object3D.clone(true);
    tree.position.set(0, 0, 0); tree.rotation.set(0, 0, 0); scene.add(tree);
    scene.add(new T.HemisphereLight(0xe5efdf, 0x534d32, 2.2));
    const key = new T.DirectionalLight(0xffe5bd, 3); key.position.set(-8, 12, 9); scene.add(key);
    const fill = new T.DirectionalLight(0xb5cdec, .9); fill.position.set(9, 8, -5); scene.add(fill);
    const floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ color: 0x5e6249, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.025; scene.add(floor);
    const camera = new T.PerspectiveCamera(45, innerWidth / innerHeight, .05, 100);
    camera.position.fromArray(cameraPosition); camera.lookAt(...target);
    document.getElementById('hud').style.visibility = 'hidden';
    document.getElementById('vignette').style.visibility = 'hidden';
    scene.updateMatrixWorld(true); game.renderer.render(scene, camera);
    floor.geometry.dispose(); floor.material.dispose();
  }, { cameraPosition, target });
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
    document.getElementById('banyan')?.components['banyan-tree'] &&
    document.querySelectorAll('#banyan .banyan-leaves').length === 3 &&
    document.querySelector('a-scene').components['daylight-foliage']?.ready);
  await page.click('#begin-btn');
  await page.waitForFunction(() => MS.playing && getComputedStyle(document.getElementById('title-screen')).display === 'none');
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'); scene.renderer.setAnimationLoop(null);
    const ai = document.getElementById('sohon').components['sohon-ai']; ai.stunUntil = ai.elapsed + 1e6;
    window.__treeCamera = () => ['playerRig', 'shakeRig', 'playerCam'].map(id => {
      const object = document.getElementById(id).object3D;
      return { id, position: object.position.toArray(), rotation: [object.rotation.x, object.rotation.y, object.rotation.z] };
    });
    window.__treeSnapshot = () => {
      const tree = document.getElementById('banyan'), foliage = scene.components['daylight-foliage'];
      return { blend: foliage.dayUniform.value, count: tree.querySelectorAll('.banyan-leaves').length,
        camera: window.__treeCamera(),
        leaves: [...tree.querySelectorAll('.banyan-leaves')].map(el => {
          const mesh = el.getObject3D('mesh'), m = mesh.material;
          return { geometry: mesh.geometry.uuid, material: m.uuid, map: m.map?.uuid,
            alphaMap: m.alphaMap?.uuid, count: mesh.count, alphaTest: m.alphaTest,
            emissive: m.emissive.toArray(), intensity: m.emissiveIntensity };
        }) };
    };
  });

  const geometry = await page.evaluate(() => {
    const T = AFRAME.THREE, tree = document.getElementById('banyan');
    tree.object3D.updateWorldMatrix(true, true);
    const box = new T.Box3().setFromObject(tree.object3D), size = box.getSize(new T.Vector3());
    let finite = true, meshes = 0, triangles = 0, lights = 0;
    const parts = [], textures = new Map(), leaves = [];
    tree.object3D.traverse(o => {
      if (o.isLight) lights++;
      if (!o.isMesh) return;
      meshes++; parts.push(o.name, ...(o.userData.parts || []));
      triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      for (const attr of [o.geometry.attributes.position, o.geometry.attributes.normal]) {
        if (!attr) { finite = false; continue; }
        for (const n of attr.array) if (!Number.isFinite(n)) finite = false;
      }
      for (const m of [].concat(o.material)) for (const key of ['map', 'alphaMap', 'normalMap', 'bumpMap']) {
        if (m[key]?.image) textures.set(m[key].uuid, [m[key].image.width, m[key].image.height]);
      }
    });
    for (const el of tree.querySelectorAll('.banyan-leaves')) {
      const mesh = el.getObject3D('mesh'), material = mesh.material;
      const image = (material.alphaMap || material.map)?.image;
      const data = image?.getContext?.('2d')?.getImageData(0, 0, image.width, image.height).data;
      let holes = 0, solid = 0;
      if (data) for (let i = 0; i < data.length; i += 4) {
        const alpha = material.alphaMap ? data[i + 1] : data[i + 3];
        if (alpha < 32) holes++; if (alpha > 180) solid++;
      }
      leaves.push({ instanced: mesh.isInstancedMesh, count: mesh.count, alphaTest: material.alphaTest,
        transparent: material.transparent, depthWrite: material.depthWrite, holes, solid });
    }
    return { finite, meshes, triangles, lights, parts, textures: [...textures.values()], leaves,
      size: size.toArray(), minY: box.min.y, collider: tree.getAttribute('data-collider') };
  });
  report.geometry = geometry;
  check('nuga tree is a finite dimensional model with a broad natural crown', geometry.finite &&
    geometry.size[0] >= 9 && geometry.size[0] <= 14 && geometry.size[1] >= 7.2 && geometry.size[1] <= 10 && geometry.size[2] >= 7, geometry.size);
  check('modeled trunk, branches and roots are present', ['trunk', 'branch', 'root'].every(term => geometry.parts.some(name => name.toLowerCase().includes(term))), geometry.parts);
  check('tree fits the VR triangle and mesh budgets', geometry.triangles > 1000 && geometry.triangles <= 30000 && geometry.meshes <= 6, { triangles: geometry.triangles, meshes: geometry.meshes });
  check('the tree has no additional lights and uses bounded local textures', geometry.lights === 0 && geometry.textures.length > 0 && geometry.textures.every(size => size.every(x => x > 0 && x <= 1024)), geometry.textures);
  check('three foliage batches use efficient instancing and opaque cutout leaves', geometry.leaves.length === 3 &&
    geometry.leaves.every(leaf => leaf.instanced && leaf.count > 10 && leaf.alphaTest > 0 && !leaf.transparent && leaf.depthWrite && leaf.holes > 100 && leaf.solid > 100), geometry.leaves);
  check('the existing central tree collision area is preserved', geometry.collider === '0,0,2.1', geometry.collider);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), rig = document.getElementById('playerRig');
    const look = document.getElementById('playerCam').components['look-controls'];
    rig.object3D.position.set(0, 0, 3.2); look.yawObject.rotation.y = 0; look.pitchObject.rotation.x = 0; look.tick(0, 0);
    scene.object3D.updateMatrixWorld(true);
  });
  await page.keyboard.down('KeyW');
  const collision = await page.evaluate(() => {
    const rig = document.getElementById('playerRig');
    for (let i = 0; i < 30; i++) rig.components['player-move'].tick(i * 50, 50);
    return { position: rig.object3D.position.toArray(), radius: Math.hypot(rig.object3D.position.x, rig.object3D.position.z) };
  });
  await page.keyboard.up('KeyW');
  check('real forward input cannot walk through the central trunk', collision.radius >= 2.55 - 1e-6 && collision.position[2] < 3.1, collision);
  await page.evaluate(() => {
    document.getElementById('playerRig').object3D.position.set(0, 0, 13);
    const look = document.getElementById('playerCam').components['look-controls'];
    look.yawObject.rotation.y = 0; look.pitchObject.rotation.x = .07; look.tick(0, 0);
  });
  const night = await page.evaluate(() => window.__treeSnapshot()); report.night = night;
  await shot(page, 'nuga-tree-night');
  check('all three leaf batches are connected to the existing dark-night foliage state', night.blend === 0 && night.leaves.length === 3, night);
  const midpoint = await page.evaluate(() => {
    MS.altarsLit = MS.altarsTotal; MS.win();
    const dawn = document.querySelector('a-scene').components.dawn;
    const ai = document.getElementById('sohon').components['sohon-ai'];
    for (let i = 0; i < 90; i++) { dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
    return window.__treeSnapshot();
  });
  check('sunrise blends the tree foliage gradually without replacing its geometry', midpoint.blend > .3 && midpoint.blend < .7 &&
    midpoint.leaves.every((leaf, i) => leaf.geometry === night.leaves[i].geometry && leaf.count === night.leaves[i].count), midpoint);
  const morning = await page.evaluate(() => {
    const dawn = document.querySelector('a-scene').components.dawn;
    const ai = document.getElementById('sohon').components['sohon-ai'];
    for (let i = 0; i < 100; i++) { dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
    MS.beginExploration();
    document.getElementById('shakeRig').components['ms-ui'].tick(0, 0);
    return window.__treeSnapshot();
  });
  report.morning = morning;
  check('full morning retains green leaf shading and the same cutout silhouettes', morning.blend === 1 &&
    morning.leaves.every((leaf, i) => leaf.alphaMap === night.leaves[i].alphaMap && leaf.alphaTest > 0 && leaf.emissive[1] > leaf.emissive[0] && leaf.emissive[1] > leaf.emissive[2]), morning);
  check('tree daylight updates preserve camera and headset transforms', JSON.stringify(night.camera) === JSON.stringify(morning.camera));
  await shot(page, 'nuga-tree-morning');
  await studio(page, 'nuga-tree-front', [12, 6.3, 17], [0, 4.0, 0]);
  await studio(page, 'nuga-tree-side', [-17, 5.6, 10], [0, 3.7, 0]);
  await studio(page, 'nuga-tree-roots', [4.0, 2.1, 5.0], [0, 1.4, 0]);
  await page.keyboard.press('KeyR');
  const reset = await page.evaluate(() => window.__treeSnapshot()); report.reset = reset;
  check('restart restores the dark tree without duplicating foliage or geometry',
    reset.blend === 0 && reset.count === 3 && reset.leaves.every((leaf, i) =>
      leaf.geometry === night.leaves[i].geometry && leaf.material === night.leaves[i].material &&
      leaf.map === night.leaves[i].map && JSON.stringify(leaf.emissive) === JSON.stringify(night.leaves[i].emissive)));
  check('tree rendering and daylight shaders have no browser or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'banyan-tree-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} banyan tree checks passed.`);
} catch (error) {
  failures++; console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
