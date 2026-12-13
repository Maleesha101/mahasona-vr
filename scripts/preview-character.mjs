/* Capture the real articulated character in an isolated, evenly lit studio,
 * then in the unchanged cemetery. No production scene/lighting is modified.
 * Run with the local static server: node scripts/preview-character.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const baseURL = process.env.BASE_URL || process.env.GAME_URL || 'http://127.0.0.1:8000';
const shots = process.env.SHOTS_DIR || path.join(dir, 'shots');
const requestedViews = (process.env.CHARACTER_VIEWS || 'front,threequarter,profile,back').split(',');
const studioOnly = process.argv.includes('--studio-only');
const poseMode = process.env.CHARACTER_POSE || 'idle';
if (!['idle','walk','roar','chase'].includes(poseMode)) throw new Error('CHARACTER_POSE must be idle, walk, roar or chase.');
const poseSuffix = poseMode === 'idle' ? '' : '-' + poseMode;
const executablePath = [process.env.CHROME_PATH,
  process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean).find(existsSync);
if (!executablePath) throw new Error('Install Chrome/Edge, or set CHROME_PATH.');
const errors = [];
let browser;
try {
  await mkdir(shots, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADED !== '1', args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--window-size=800,1000', '--autoplay-policy=no-user-gesture-required'
  ] });
  const page = await browser.newPage();
  await page.setViewport({ width: 800, height: 1000 });
  page.setDefaultTimeout(45000);
  page.on('console', message => {
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
  await page.goto(baseURL, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded &&
    document.getElementById('sohon')?.components['mahasona-model']?.model);

  const metrics = await page.evaluate(poseMode => {
    const T = AFRAME.THREE;
    const scene = document.querySelector('a-scene');
    scene.pause();
    scene.renderer.setAnimationLoop(null);
    const component = document.getElementById('sohon').components['mahasona-model'];
    component.onReset();
    if(poseMode!=='idle') {
      const state=poseMode==='walk'?'stalk':poseMode;
      const speed=state==='stalk'?1.35:state==='chase'?3.55:0;
      for(let frame=0;frame<24;frame++)component.pose(.05,speed,state,0);
    }
    const model = component.model.clone(true);
    // Object3D.clone shares a SkinnedMesh's skeleton. Rebind cloned bones so
    // the studio model has independent hand poses and world transforms.
    const clonedNodes=new Map();
    function mapClones(original,copy){clonedNodes.set(original,copy);original.children.forEach((child,index)=>mapClones(child,copy.children[index]));}
    mapClones(component.model,model);
    component.model.traverse(original=>{
      if(!original.isSkinnedMesh)return;
      const copy=clonedNodes.get(original);
      copy.skeleton=original.skeleton.clone();
      copy.skeleton.bones=original.skeleton.bones.map(bone=>clonedNodes.get(bone));
    });
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    model.traverse(o => { if (o.isMesh) o.visible = true; });
    const stage = new T.Scene();
    const background = document.createElement('canvas'); background.width = 4; background.height = 512;
    const c = background.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#28202b'); g.addColorStop(0.6, '#191720'); g.addColorStop(1, '#0f1118');
    c.fillStyle = g; c.fillRect(0, 0, 4, 512);
    stage.background = new T.CanvasTexture(background);
    stage.add(model);
    const hemi = new T.HemisphereLight('#d0d8ed', '#4d3335', 1.8); stage.add(hemi);
    const key = new T.DirectionalLight('#fff0df', 3.4); key.position.set(-3, 5, 5);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = key.shadow.camera.bottom = -3;
    key.shadow.camera.right = key.shadow.camera.top = 3;
    key.shadow.bias = -0.0003; key.shadow.normalBias = 0.012;
    stage.add(key);
    const rim = new T.DirectionalLight('#8aaeff', 2.8); rim.position.set(3, 3.5, -3); stage.add(rim);
    const fill = new T.DirectionalLight('#ffd5c0', 0.7); fill.position.set(4, 2, 4); stage.add(fill);
    const floor = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({ color: '#24202a', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.012; floor.receiveShadow = true; stage.add(floor);
    const bounds = new T.Box3().setFromObject(model);
    const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
    const camera = new T.PerspectiveCamera(38, 0.8, 0.05, 100);
    const vfov = camera.fov * Math.PI / 180;
    const distance = Math.max(size.y / (2 * Math.tan(vfov / 2)), size.x / (2 * Math.tan(vfov / 2) * camera.aspect)) * 1.12;
    const renderer = scene.renderer;
    renderer.setSize(800, 1000, false); renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = T.SRGBColorSpace;
    document.querySelectorAll('#hud,.screen,#audio-settings,#vignette,.a-enter-vr,.a-enter-ar,.a-loader-title').forEach(el => { el.style.display = 'none'; });
    window.__characterStudio = { renderer, stage, camera, center, distance, model };
    let triangles = 0, finite = true, invalidNormals = 0, meshes = 0, clippedBoundaries = 0;
    const names = [], perMesh = [];
    model.traverse(o => {
      if (!o.isMesh) return;
      meshes++; names.push(o.name);
      clippedBoundaries += o.userData.boundaryClipped || 0;
      const p = o.geometry.getAttribute('position'), n = o.geometry.getAttribute('normal');
      const meshTriangles = (o.geometry.index?.count || p.count) / 3; triangles += meshTriangles; perMesh.push({name:o.name,triangles:meshTriangles});
      for (const value of p.array) if (!Number.isFinite(value)) finite = false;
      if (n) for (let i = 0; i < n.count; i++) {
        const length = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        if (!Number.isFinite(length) || length < 0.5 || length > 1.5) invalidNormals++;
      }
    });
    return { pose:poseMode,height: size.y, width: size.x, depth: size.z, triangles, meshes, finite, invalidNormals, clippedBoundaries, names, perMesh, metrics: component.metrics };
  },poseMode);
  console.log('CHARACTER', JSON.stringify(metrics));
  await writeFile(path.join(shots, 'mahasona-reference-metrics'+poseSuffix+'.json'), JSON.stringify(metrics, null, 2) + '\n');
  for (const [name, angle] of [['front', 0], ['threequarter', 0.55], ['profile', Math.PI / 2], ['back', Math.PI]]) {
    if (!requestedViews.includes(name)) continue;
    await page.evaluate(angle => {
      const s = window.__characterStudio;
      s.camera.position.set(Math.sin(angle) * s.distance, s.center.y + 0.04, Math.cos(angle) * s.distance);
      s.camera.lookAt(s.center.x, s.center.y, s.center.z);
      s.stage.updateMatrixWorld(true);
      s.renderer.render(s.stage, s.camera);
    }, angle);
    await page.screenshot({ path: path.join(shots, `mahasona-reference-${name}${poseSuffix}.png`) });
    console.log('CAPTURE', name);
  }

  if (studioOnly) {
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: studio character views saved; no browser or asset errors.');
  } else {
  await page.setViewport({ width: 1280, height: 720 });
  await page.goto(baseURL, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded &&
    document.getElementById('sohon')?.components['mahasona-model']?.model);
  await page.click('#begin-btn');
  await page.evaluate(async () => { if (MSAudio.ready) await MSAudio.ready; });
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene'), demon = document.getElementById('sohon');
    scene.pause(); scene.renderer.setAnimationLoop(null);
    document.getElementById('playerRig').object3D.position.set(0, 0, 13);
    const cam = document.getElementById('playerCam'), lc = cam.components['look-controls'];
    lc.yawObject.rotation.y = 0; lc.pitchObject.rotation.x = 0; cam.object3D.rotation.set(0, 0, 0);
    demon.object3D.position.set(0, 0, 9.1); demon.object3D.rotation.set(0, -0.16, 0);
    demon.components['mahasona-model'].onReset();
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(shots, 'mahasona-reference-cemetery.png') });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('PASS: all five character views saved; no browser or asset errors.');
  }
} finally {
  if (browser) await browser.close();
}
