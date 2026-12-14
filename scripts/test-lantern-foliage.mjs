/* Browser checks for the original 3D lanterns and reversible dawn foliage.
 * Uses native start/movement input and deterministic component ticks; rendering
 * at checkpoints avoids coupling simulation to software WebGL frame rate.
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
async function shot(page, filename) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(output, filename + '.png') });
}
async function studio(page, filename, yaw) {
  await page.evaluate(yaw => {
    const T = AFRAME.THREE, scene = document.querySelector('a-scene');
    const studio = new T.Scene(); studio.background = new T.Color('#11151c');
    const model = document.getElementById('ambalama-lantern').components['lantern-model'].model.clone(true);
    model.position.set(0, 0, 0); model.rotation.set(0, yaw, 0); model.scale.setScalar(1);
    studio.add(model);
    studio.add(new T.HemisphereLight(0xd4e6f2, 0x342b1c, 2));
    const key = new T.DirectionalLight(0xffdfb0, 3.2); key.position.set(2, 3, 4); studio.add(key);
    const fill = new T.DirectionalLight(0x9dbdff, 1.1); fill.position.set(-3, 1, -2); studio.add(fill);
    const floor = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshStandardMaterial({ color: 0x181b20, roughness: .9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.005; studio.add(floor);
    const camera = new T.PerspectiveCamera(38, innerWidth / innerHeight, .02, 30);
    camera.position.set(1.1, .72, 1.7); camera.lookAt(0, .47, 0);
    document.getElementById('hud').style.visibility = 'hidden';
    document.getElementById('vignette').style.visibility = 'hidden';
    scene.object3D.updateMatrixWorld(true); studio.updateMatrixWorld(true);
    scene.renderer.render(studio, camera);
    floor.geometry.dispose(); floor.material.dispose();
  }, yaw);
  await page.screenshot({ path: path.join(output, filename + '.png') });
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
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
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
    document.getElementById('carried-lantern')?.components['lantern-model']?.model &&
    document.querySelector('a-scene').components['daylight-foliage']?.ready);
  await page.click('#begin-btn');
  await page.waitForFunction(() => MS.playing && MSAudio.ctx?.state === 'running' &&
    getComputedStyle(document.getElementById('title-screen')).display === 'none');
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'); scene.renderer.setAnimationLoop(null);
    const ai = document.getElementById('sohon').components['sohon-ai']; ai.stunUntil = ai.elapsed + 1e6;
    window.__lanterns = [...document.querySelectorAll('[lantern-model]')];
    window.__lanternModels = window.__lanterns.map(el => el.components['lantern-model'].model);
  });

  const models = await page.evaluate(() => {
    const T = AFRAME.THREE;
    return [...document.querySelectorAll('[lantern-model]')].map(el => {
      const c = el.components['lantern-model'], clone = c.model.clone(true);
      clone.position.set(0, 0, 0); clone.rotation.set(0, 0, 0); clone.scale.setScalar(1); clone.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(clone), size = box.getSize(new T.Vector3());
      let triangles = 0, meshes = 0, finite = true;
      const names = [], materials = new Set();
      c.model.traverse(o => {
        if (!o.isMesh) return; meshes++; names.push(o.name);
        triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        for (const attribute of [o.geometry.attributes.position, o.geometry.attributes.normal]) {
          if (!attribute) { finite = false; continue; }
          for (const x of attribute.array) if (!Number.isFinite(x)) finite = false;
        }
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
      });
      const pane = c.glowMaterial;
      return { id: el.id, triangles, meshes, finite, names, size: size.toArray(), minY: box.min.y,
        emissive: pane?.emissiveIntensity, paneMap: !!pane?.map, emissiveMap: !!pane?.emissiveMap,
        textures: [...new Set([...materials].flatMap(m => [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]).filter(Boolean))].map(t => [t.image?.width, t.image?.height]),
        lights: c.model.children.filter(o => o.isLight).length };
    });
  });
  check('all five player, ambalama and altar fixtures use the 3D lantern', models.length === 5 &&
    models.some(m => m.id === 'carried-lantern') && models.some(m => m.id === 'ambalama-lantern'), models);
  check('lanterns have finite, fully dimensional geometry including a raised handle', models.every(m =>
    m.finite && m.size[0] > .4 && m.size[2] > .4 && m.size[1] > .9 && m.size[1] < 1.1 && Math.abs(m.minY) < .015 && m.names.some(n => /handle/.test(n))), models.map(({ id, size, minY }) => ({ id, size, minY })));
  check('ornamental panels use authored surface and emission maps', models.every(m => m.paneMap && m.emissiveMap), models.map(({ id, paneMap, emissiveMap }) => ({ id, paneMap, emissiveMap })));
  check('lantern geometry stays within the VR mesh and triangle budgets without added lights',
    models.every(m => m.meshes <= 8 && m.triangles < 5000 && m.lights === 0), models.map(({ id, meshes, triangles, lights }) => ({ id, meshes, triangles, lights })));
  const shared = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[lantern-model]')].map(el => el.components['lantern-model']);
    const frames = all.map(c => c.model.getObjectByName('lantern-frame'));
    const world = all.filter(c => !c.data.carried).map(c => c.model.getObjectByName('lantern-frame'));
    const carried = all.find(c => c.data.carried)?.model.getObjectByName('lantern-frame');
    return { sharedFrame: frames.every(m => m && m.geometry === frames[0].geometry),
      sharedPanelMap: all.every(c => c.glowMaterial.map === all[0].glowMaterial.map),
      independentEmission: new Set(all.map(c => c.glowMaterial)).size === 5,
      unchangedWorldHousing: world.length === 4 && world.every(m => m.material === world[0].material),
      separateCarriedHousing: !!carried && carried.material !== world[0]?.material && !carried.castShadow && !carried.receiveShadow };
  });
  check('fixtures share geometry and textures while keeping independent brightness', shared.sharedFrame && shared.sharedPanelMap && shared.independentEmission && shared.unchangedWorldHousing && shared.separateCarriedHousing, shared);

  const oil = await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), rig = document.getElementById('playerRig');
    const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
    const visual = document.getElementById('carried-lantern').components['lantern-model'];
    rig.object3D.position.set(0, 0, 8); scene.object3D.updateMatrixWorld(true);
    // Inspect visual response outside active play; zero oil is now fatal in a run.
    const playing = MS.playing; MS.playing = false;
    MS.oil = 100; lamp.tick(0, 0);
    const full = { pane: visual.glowMaterial.emissiveIntensity, light: Number(document.getElementById('lamp-light').getAttribute('intensity')) };
    MS.oil = 0; lamp.tick(0, 0);
    const empty = { pane: visual.glowMaterial.emissiveIntensity, light: Number(document.getElementById('lamp-light').getAttribute('intensity')) };
    lamp.addOil(45); lamp.tick(0, 0);
    MS.playing = playing;
    return { full, empty, refilled: { pane: visual.glowMaterial.emissiveIntensity, light: Number(document.getElementById('lamp-light').getAttribute('intensity')) }, oil: MS.oil };
  });
  check('player panel glow dims with depleted oil and brightens on refill', oil.full.pane > oil.empty.pane * 2 && oil.refilled.pane > oil.empty.pane && oil.refilled.pane < oil.full.pane && oil.oil === 45, oil);
  check('existing player light still follows oil without adding another light', oil.full.light > oil.empty.light * 2 && oil.refilled.light > oil.empty.light && oil.refilled.light < oil.full.light, oil);
  await page.evaluate(() => { MS.oil = 100; document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 0); });
  await studio(page, 'lantern-studio-front', 0);
  await studio(page, 'lantern-studio-side', Math.PI / 2);
  await page.evaluate(() => {
    const rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
    rig.object3D.position.set(0, 0, 13); cam.components['look-controls'].yawObject.rotation.y = 0;
    cam.components['look-controls'].pitchObject.rotation.x = -.15; cam.components['look-controls'].tick(0, 16);
  });
  await shot(page, 'lantern-player-night');

  await page.evaluate(async () => {
    const ctx = MSAudio.ctx;
    const response = await fetch('assets/sounds/lamp-ignite.mp3');
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    window.__ignitionLength = buffer.length;
    window.__bufferStarts = [];
    const create = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = function () {
      const source = create(), connect = source.connect.bind(source), start = source.start.bind(source);
      source.connect = function (target, ...args) { source.__testTarget = target; return connect(target, ...args); };
      source.start = function (...args) {
        const target = source.__testTarget;
        window.__bufferStarts.push({ length: source.buffer?.length, loop: source.loop,
          spatial: target?.panningModel, position: target?.positionX ? [target.positionX.value, target.positionY.value, target.positionZ.value] : null });
        return start(...args);
      };
      return source;
    };
  });
  const darkAltars = await page.evaluate(() => [...document.querySelectorAll('.altar')].map(el => ({
    lit: el.components.altar.lit, pane: el.querySelector('[lantern-model]').components['lantern-model'].glowMaterial.emissiveIntensity,
    light: Number(el.querySelector('.altar-light').getAttribute('intensity')) })));
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
    rig.object3D.position.set(-15, 0, -6.4);
    cam.components['look-controls'].yawObject.rotation.y = 0; cam.components['look-controls'].pitchObject.rotation.x = 0;
    cam.components['look-controls'].tick(0, 16); scene.object3D.updateMatrixWorld(true);
    document.getElementById('altar-0').components.altar.tick();
  });
  await page.keyboard.press('KeyE');
  const altars = await page.evaluate(dark => {
    const get = () => [...document.querySelectorAll('.altar')].map(el => ({
      lit: el.components.altar.lit, pane: el.querySelector('[lantern-model]').components['lantern-model'].glowMaterial.emissiveIntensity,
      light: Number(el.querySelector('.altar-light').getAttribute('intensity')) }));
    return { dark, after: get(), count: MS.altarsLit };
  }, darkAltars);
  check('altar lanterns stay dark until lit, and lighting one leaves the others dark',
    altars.dark.every(a => !a.lit && a.pane === 0 && a.light === 0) && altars.after[0].lit &&
    altars.after[0].pane > 0 && altars.after[0].light > 0 && altars.after.slice(1).every(a => !a.lit && a.pane === 0) && altars.count === 1, altars);
  await page.waitForFunction(() => window.__bufferStarts.some(s => s.length === window.__ignitionLength && !s.loop), { timeout: 15000 });
  const ignition = await page.evaluate(() => ({
    anchors: [...document.querySelectorAll('.altar')].every(el => el.querySelector('.flame')),
    starts: window.__bufferStarts.filter(s => s.length === window.__ignitionLength && !s.loop) }));
  check('real E activation retains the spatial lamp ignition recording and all three emitter anchors',
    ignition.anchors && ignition.starts.some(s => s.spatial === 'HRTF' && s.position?.every(Number.isFinite)), ignition);
  await shot(page, 'lantern-altar-night');
  await page.evaluate(() => { document.getElementById('playerRig').object3D.position.set(0, 0, 13); });

  // Foliage snapshots inspect actual rendered materials and geometry instead of
  // depending on a private transition flag.
  const trees = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    function snapshot() {
      const c = scene.components['daylight-foliage'], crown = c.canopies;
      const banyan = [...document.querySelectorAll('#banyan .tex-leaf')].map(el => {
        const m = el.getObject3D('mesh').material;
        return { color: m.color.toArray(), emissive: m.emissive?.toArray(), intensity: m.emissiveIntensity };
      });
      return { trees: document.querySelectorAll('.cemetery-tree').length,
        leaves: { visible: crown.visible, opacity: crown.material.opacity, count: crown.count,
          color: crown.material.color.toArray(), geometry: crown.geometry.uuid,
          material: crown.material.uuid, texture: crown.material.map.uuid },
        blend: c.dayUniform.value, banyan };
    }
    window.__foliageSnapshot = snapshot;
    return snapshot();
  });
  report.nightTrees = trees;
  check('all fourteen boundary and cemetery trees participate in the foliage system', trees.trees === 14, trees.trees);
  check('night preserves leafless cemetery trees and the original banyan appearance',
    !trees.leaves.visible && trees.leaves.opacity === 0 && trees.blend === 0 && trees.banyan.length === 3, trees);

  const dawn = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.getElementById('altar-1').components.altar.lightAltar();
    document.getElementById('altar-2').components.altar.lightAltar();
    for (let i = 0; i < 90; i++) scene.components.dawn.tick(i * 50, 50);
    return { won: MS.won, playing: MS.playing, complete: MS.dawnComplete, foliage: window.__foliageSnapshot() };
  });
  report.midTrees = dawn.foliage;
  check('lighting all three lanterns enters the original sunrise transition', dawn.won && !dawn.playing && !dawn.complete, dawn);
  check('tree leaves and banyan color blend gradually during sunrise', dawn.foliage.leaves.visible &&
    dawn.foliage.leaves.opacity > .3 && dawn.foliage.leaves.opacity < .7 &&
    dawn.foliage.blend > .3 && dawn.foliage.blend < .7, dawn.foliage);
  const morning = await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), ai = document.getElementById('sohon').components['sohon-ai'];
    for (let i = 0; i < 240; i++) { scene.components.dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
    return { won: MS.won, complete: MS.dawnComplete, foliage: window.__foliageSnapshot(),
      panes: [...document.querySelectorAll('.altar [lantern-model]')].map(el => el.components['lantern-model'].glowMaterial.emissiveIntensity) };
  });
  report.morningTrees = morning.foliage;
  check('sunrise completes with all three lanterns still lit', morning.won && morning.complete && morning.panes.every(x => x > 0), morning);
  check('full morning reveals green leaf crowns with an opaque finish', morning.foliage.leaves.visible &&
    morning.foliage.leaves.opacity === 1 && morning.foliage.leaves.count >= 14 && morning.foliage.blend === 1 &&
    morning.foliage.banyan.every(m => m.emissive[1] > m.emissive[0] && m.emissive[1] > m.emissive[2] && m.intensity > 0), morning.foliage);
  const foliage = await page.evaluate(() => {
    const component = document.querySelector('a-scene').components['daylight-foliage'];
    const image = component.daylightTexture.image;
    const pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
    let red = 0, green = 0, blue = 0;
    for (let i = 0; i < pixels.length; i += 4) { red += pixels[i]; green += pixels[i + 1]; blue += pixels[i + 2]; }
    const crown = component.canopies;
    return { greenToRed: green / red, greenToBlue: green / blue,
      instanced: crown.isInstancedMesh, count: crown.count,
      triangles: (crown.geometry.index ? crown.geometry.index.count : crown.geometry.attributes.position.count) / 3,
      materialCount: Array.isArray(crown.material) ? crown.material.length : 1,
      textureSize: [image.width, image.height], castsShadow: crown.castShadow,
      depthWrite: crown.material.depthWrite, transparent: crown.material.transparent };
  });
  report.foliageAPI = foliage;
  check('daylight leaves have an original visibly green texture', foliage.greenToRed > 1.3 && foliage.greenToBlue > 1.8 && foliage.textureSize.every(x => x <= 512), foliage);
  check('all new crowns share one efficient instanced mesh with no extra shadow pass',
    foliage.instanced && foliage.materialCount === 1 && foliage.triangles < 500 && !foliage.castsShadow && foliage.depthWrite && !foliage.transparent, foliage);
  await page.click('#explore-btn');
  await page.keyboard.down('KeyW');
  const walking = await page.evaluate(() => {
    const rig = document.getElementById('playerRig'), start = rig.object3D.position.clone();
    for (let i = 0; i < 12; i++) rig.components['player-move'].tick(i * 50, 50);
    return { moved: start.distanceTo(rig.object3D.position), exploring: MS.exploring, playing: MS.playing };
  });
  await page.keyboard.up('KeyW');
  check('green morning still allows safe player movement', walking.exploring && !walking.playing && walking.moved > .5, walking);
  await page.evaluate(() => { document.getElementById('playerRig').object3D.position.set(0, 0, 13); });
  await shot(page, 'green-morning-cemetery');
  await page.keyboard.press('KeyR');
  const reset = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 0);
    return { playing: MS.playing, won: MS.won, exploring: MS.exploring, oil: MS.oil, altars: MS.altarsLit,
      count: document.querySelectorAll('[lantern-model]').length,
      sameModels: window.__lanterns.every((el, i) => el.components['lantern-model'].model === window.__lanternModels[i]),
      panes: [...document.querySelectorAll('.altar [lantern-model]')].map(el => el.components['lantern-model'].glowMaterial.emissiveIntensity),
      foliage: window.__foliageSnapshot() };
  });
  check('restart restores full oil, extinguished altar lanterns and active night gameplay',
    reset.playing && !reset.won && !reset.exploring && reset.oil === 100 && reset.altars === 0 && reset.panes.every(x => x === 0), reset);
  check('restarting reuses all five lanterns rather than duplicating models', reset.count === 5 && reset.sameModels, reset);
  report.resetTrees = reset.foliage;
  check('restart restores the dark banyan and leafless night without duplicating foliage',
    !reset.foliage.leaves.visible && reset.foliage.leaves.opacity === 0 && reset.foliage.blend === 0 &&
    JSON.stringify(reset.foliage.banyan) === JSON.stringify(trees.banyan) &&
    reset.foliage.leaves.geometry === trees.leaves.geometry && reset.foliage.leaves.material === trees.leaves.material &&
    reset.foliage.leaves.texture === trees.leaves.texture, reset.foliage);
  check('lantern and foliage flows have no browser, script or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'lantern-foliage-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} lantern and foliage checks passed.`);
} catch (error) {
  failures++; console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
