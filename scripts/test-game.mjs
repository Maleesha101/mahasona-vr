/*
 * test-game.mjs — headless smoke test (system Chrome via puppeteer-core).
 * Fails (exit 1) on any console error / page error.
 * Usage:  python3 -m http.server 8000 &  node scripts/test-game.mjs
 * Env:    GAME_URL (default http://127.0.0.1:8000)
 */
import puppeteer from 'puppeteer-core';

const URL = process.env.GAME_URL || 'http://127.0.0.1:8000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!ok) failures++;
};

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'
  ]
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !/pointer lock|PointerLock/i.test(m.text())) errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction(
  () => {
    const s = document.querySelector('a-scene');
    return window.AFRAME && s && s.hasLoaded;
  },
  { timeout: 30000 }
);
console.log('scene loaded');
await sleep(1500);
await page.screenshot({ path: 'scripts/shots/title.png' });

const ms = () => page.evaluate(() => {
  const M = window.MS;
  return M ? {
    playing: M.playing, oil: M.oil, altarsLit: M.altarsLit,
    over: M.over, won: M.won, demonDistance: M.demonDistance,
    drumReadyIn: Math.max(0, M.drumReadyAt - performance.now())
  } : null;
});

// --- begin the night ---
await page.click('#begin-btn');
await sleep(600);
let s = await ms();
check('playing after Begin', !!s && s.playing);

// --- indicators: altar beam/halo + pot sparkle visible from the start ---
const glowStart = await page.evaluate(() => ({
  altar: document.getElementById('altar-1').components['altar-glow'].sprite?.visible,
  beam: document.getElementById('altar-1').components['altar-glow'].beam.visible,
  pot: document.getElementById('oil-pot-0').components['pot-glow'].sprite?.visible
}));
check('altar + pot glows visible at start', glowStart.altar && glowStart.beam && glowStart.pot,
  JSON.stringify(glowStart));

// --- diagnostics: camera forward + carried flame geometry ---
const diag = await page.evaluate(() => {
  const cam = document.getElementById('playerCam');
  const flame = document.querySelector('.lamp-flame');
  const q = cam.object3D.getWorldQuaternion(new AFRAME.THREE.Quaternion());
  const fwd = new AFRAME.THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const wp = new AFRAME.THREE.Vector3();
  flame.object3D.getWorldPosition(wp);
  const meshMat = (el) => {
    if (!el) return null;
    const m = el.object3D.getObjectByName('mesh') || el.object3D;
    return m && m.material;
  };
  const gMat = meshMat(document.getElementById('ground'));
  const tMat = meshMat(document.querySelector('#banyan a-cylinder'));
  const sMat = meshMat(document.querySelector('.tex-stone'));
  return {
    quatFwd: [fwd.x.toFixed(2), fwd.y.toFixed(2), fwd.z.toFixed(2)],
    flameGeom: JSON.stringify(flame.getAttribute('geometry')),
    flameScale: JSON.stringify(flame.getAttribute('scale')),
    flameWorld: [wp.x.toFixed(2), wp.y.toFixed(2), wp.z.toFixed(2)],
    groundMap: gMat && gMat.map ? 'yes' : 'no',
    trunkMap: tMat && tMat.map ? 'yes' : 'no',
    stoneMap: sMat && sMat.map ? 'yes' : 'no',
    stars: !!window.MSStars,
    texDebug: window.MSTexDebug || null,
    groundKids: (() => {
      const g = document.getElementById('ground').object3D;
      const named = g.getObjectByName('mesh');
      return {
        childTypes: g.children.map(c => c.type + ':' + (c.name || '-')),
        namedMesh: named ? named.type : 'none',
        namedHasMat: named ? !!named.material : null
      };
    })(),
    texCount: document.querySelectorAll('[class*="tex-"]').length
  };
});
console.log('DIAG', JSON.stringify(diag));

// --- WASD movement (hold W; rig should move north, -z) ---
const pos0 = await page.evaluate(() =>
  document.getElementById('playerRig').getAttribute('position'));
await page.keyboard.down('KeyW');
await sleep(2000);
await page.keyboard.up('KeyW');
const pos1 = await page.evaluate(() =>
  document.getElementById('playerRig').getAttribute('position'));
check('W moves player north (-z, +forward)', pos1.z < pos0.z - 0.5, `${pos0.z} -> ${pos1.z}`);
await page.screenshot({ path: 'scripts/shots/game.png' });

// --- oil drains away from the ambalama refill zone ---
await page.evaluate(() =>
  document.getElementById('playerRig').setAttribute('position', '6 0 -4'));
var oilBefore = (await ms()).oil;
await sleep(4000);
s = await ms();
// delta-based: at very low headless FPS game-time runs slow, so an
// absolute threshold flakes — what matters is oil actually decreasing.
check('oil drains outside refill zone', s.oil < oilBefore - 0.03,
  `oil ${oilBefore.toFixed(1)} -> ${s.oil.toFixed(1)}`);

// --- pot pickup hides its glow ---
await page.evaluate(() =>
  document.getElementById('playerRig').setAttribute('position', '8 0 4'));
await sleep(900);
const potTaken = await page.evaluate(() => ({
  available: document.getElementById('oil-pot-0').components['oil-pot'].available,
  glow: document.getElementById('oil-pot-0').components['pot-glow'].sprite?.visible
}));
check('pot pickup hides its glow', potTaken.available === false && potTaken.glow === false,
  JSON.stringify(potTaken));

// --- drum F: cooldown engages ---
await page.keyboard.press('KeyF');
await sleep(200);
s = await ms();
check('drum on cooldown after F', s.drumReadyIn > 4000, `readyIn=${Math.round(s.drumReadyIn)}ms`);

// --- altar: teleport near altar-0, face it, press E ---
await page.evaluate(() => {
  const rig = document.getElementById('playerRig');
  const cam = document.getElementById('playerCam');
  rig.setAttribute('position', '-13.4 0 -9');
  // face the altar (-X from here) via look-controls yaw/pitch —
  // object3D.lookAt() gets overridden by look-controls each frame.
  // A-Frame 1.7 look-controls: camera rotation each tick comes from
  // yawObject.rotation.y / pitchObject.rotation.x.
  const lc = cam.components['look-controls'];
  lc.yawObject.rotation.y = Math.PI / 2;  // forward (-sin yaw, 0, -cos yaw) = -X
  lc.pitchObject.rotation.x = -0.15;      // slight downward toward the lamp bowl
});
await sleep(700);
const diag2 = await page.evaluate(() => {
  const cam = document.getElementById('playerCam');
  const rig = document.getElementById('playerRig');
  const altar = document.getElementById('altar-0');
  const q = cam.object3D.getWorldQuaternion(new AFRAME.THREE.Quaternion());
  const fwd = new AFRAME.THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const cp = new AFRAME.THREE.Vector3(); cam.object3D.getWorldPosition(cp);
  const ap = new AFRAME.THREE.Vector3(-15, 1.3, -9);
  const to = ap.clone().sub(cp);
  const lc = cam.components['look-controls'];
  return {
    fwd: [fwd.x.toFixed(2), fwd.y.toFixed(2), fwd.z.toFixed(2)],
    camPos: [cp.x.toFixed(2), cp.y.toFixed(2), cp.z.toFixed(2)],
    rigPos: JSON.stringify(rig.getAttribute('position')),
    dist: to.length().toFixed(2),
    dot: fwd.dot(to.clone().normalize()).toFixed(3),
    yaw: lc.yaw && lc.yaw.toFixed(2), pitch: lc.pitch && lc.pitch.toFixed(2),
    inRange: altar.components.altar.inRange,
    prompt: document.getElementById('prompt').style.display,
    playing: window.MS.playing
  };
});
console.log('DIAG2', JSON.stringify(diag2));
await page.keyboard.press('KeyE');
await sleep(400);
const litViaE = await page.evaluate(() =>
  document.getElementById('altar-0').components.altar.lit);
check('E lights altar when close + looking', litViaE === true);
s = await ms();
check('altar count = 1', s.altarsLit === 1);
const altarGlowOff = await page.evaluate(() =>
  document.getElementById('altar-0').components['altar-glow'].sprite?.visible);
check('altar glow hides once lit', altarGlowOff === false);
await page.screenshot({ path: 'scripts/shots/altar-lit.png' });

// --- R restart: full reset ---
await page.keyboard.press('KeyR');
await sleep(400);
s = await ms();
check('R resets altars + oil + playing', s.altarsLit === 0 && s.oil > 95 && s.playing);

// --- demon portrait: place him in front of the spawn view ---
await page.evaluate(() => {
  document.getElementById('sohon').setAttribute('position', '1.8 0 6.5');
});
await sleep(500);
await page.screenshot({ path: 'scripts/shots/demon.png' });

// --- demon catch = game over ---
await page.evaluate(() => {
  const rig = document.getElementById('playerRig');
  const p = rig.getAttribute('position');
  const sohon = document.getElementById('sohon');
  sohon.setAttribute('position', `${p.x + 0.8} 0 ${p.z}`);
});
await sleep(1200);
s = await ms();
const loseVisible = await page.evaluate(() =>
  document.getElementById('lose-screen').style.display !== 'none');
check('demon catch => game over + lose screen', s.over && !s.won && loseVisible);

// --- win path: light all 3 altars directly, dawn begins ---
await page.evaluate(() => window.MS.reset());
await sleep(300);
await page.evaluate(() => {
  ['altar-0', 'altar-1', 'altar-2'].forEach((id) =>
    document.getElementById(id).components.altar.lightAltar());
});
await sleep(600);
s = await ms();
check('3 altars => won', s.won && s.over);

await check.length; // (no-op to keep linters quiet)
console.log(errors.length ? `\nCONSOLE ERRORS:\n${errors.join('\n')}` : '\nno console errors');
await browser.close();
process.exit(failures || errors.length ? 1 : 0);
