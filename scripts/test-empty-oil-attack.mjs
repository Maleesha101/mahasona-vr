/* Real browser coverage of immediate empty-oil defeat and catch cancellation.
 * Stop only rendering, retaining A-Frame input; tick actual gameplay components.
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
  checks++; if (!ok) failures++;
  report.checks.push({ name, passed: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ': ' + JSON.stringify(details)}`);
}
async function shot(page, name) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.object3D.updateMatrixWorld(true); scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(output, name + '.png') });
}

try {
  await mkdir(output, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: true, args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720'
  ] });
  for (const level of ['easy', 'medium', 'hard']) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage(); await page.setViewport({ width: 1280, height: 720 });
    page.setDefaultTimeout(45000);
    page.on('pageerror', error => { if (!/pointer lock|PointerLock/i.test(error.message)) errors.push(error.message); });
    page.on('console', message => {
      if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
    });
    page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
    page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded && !document.getElementById('begin-btn').disabled);
    const cover = await page.evaluate(() => {
      const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
      MS.oil = 0; lamp.tick(0, 0);
      const safe = !MS.over && !MS.catching && !MS.playing;
      MS.oil = 100; lamp.tick(0, 0); return safe;
    });
    check(`${level}: empty oil on the cover cannot trigger defeat`, cover);
    await page.click('#difficulty-' + level); await page.click('#begin-btn');
    await page.waitForFunction(() => MS.playing && MSAudio.ctx?.state === 'running' && getComputedStyle(document.getElementById('title-screen')).display === 'none');
    await page.evaluate(() => {
      const T = AFRAME.THREE, scene = document.querySelector('a-scene');
      scene.renderer.setAnimationLoop(null);
      window.__defeats = 0; window.__captures = 0;
      window.addEventListener('ms-game-over', () => window.__captures++);
      window.addEventListener('ms-defeat', () => window.__defeats++);
      window.__view = function () {
        return ['playerRig', 'shakeRig', 'playerCam'].map(id => {
          const o = document.getElementById(id).object3D;
          return { id, position: o.position.toArray(), rotation: [o.rotation.x, o.rotation.y, o.rotation.z] };
        });
      };
      window.__prepare = function (distance, stunned) {
        const rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
        rig.object3D.position.set(0, 0, 8);
        const look = cam.components['look-controls'];
        look.yawObject.rotation.y = .27; look.pitchObject.rotation.x = -.1; look.tick(0, 0);
        scene.object3D.updateMatrixWorld(true);
        const q = cam.object3D.getWorldQuaternion(new T.Quaternion());
        const forward = new T.Vector3(0, 0, -1).applyQuaternion(q); forward.y = 0; forward.normalize();
        const demon = document.getElementById('sohon'), ai = demon.components['sohon-ai'];
        demon.object3D.position.copy(rig.object3D.position).addScaledVector(forward, distance);
        ai.stunUntil = stunned ? ai.elapsed + 1e6 : 0;
        ai.nextRoarAt = 1e9; ai.setPhase('stalk');
        scene.object3D.updateMatrixWorld(true);
        return demon.object3D.position.distanceTo(rig.object3D.position);
      };
      window.__brightness = function () {
        const lantern = document.getElementById('carried-lantern').components['lantern-model'];
        return [document.getElementById('lamp-light').getObject3D('light').intensity,
          lantern.glowMaterial.emissiveIntensity, lantern.coreMaterial.emissiveIntensity,
          lantern.carriedMaterials.frame.emissiveIntensity];
      };
      window.__advance = function (targetSeconds) {
        const animation = document.getElementById('sohon').components['mahasona-catch'];
        while (animation.onComplete && animation.elapsed < targetSeconds - 1e-8)
          animation.tick(0, Math.min(50, (targetSeconds - animation.elapsed) * 1000));
      };
      window.__beforeView = window.__view();
    });
    const started = await page.evaluate(() => {
      const distance = window.__prepare(18, true);
      window.__beforeView = window.__view();
      const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
      MS.oil = .03; lamp.tick(0, 50);
      return { distance, level: MS.difficulty, oil: MS.oil, brightness: window.__brightness(),
        over: MS.over, catching: MS.catching, playing: MS.playing, reason: MS.deathReason,
        panel: getComputedStyle(document.getElementById('lose-screen')).display, captures: window.__captures };
    });
    check(`${level}: the last oil extinguishes every light and starts a fatal attack immediately`,
      started.distance > 15 && started.level === level && started.oil === 0 && started.brightness.every(v => v === 0) &&
      started.over && started.catching && !started.playing && started.reason === 'oil-empty' && started.panel === 'none' && started.captures === 1, started);
    const frozen = await page.evaluate(() => {
      const lamp = document.getElementById('carried-lamp').components['lamp-oil'];
      const ai = document.getElementById('sohon').components['sohon-ai'];
      for (let i = 0; i < 4; i++) { lamp.tick(i * 50, 50); ai.tick(i * 50, 50); }
      const before = MS.oil; lamp.addOil(45);
      document.getElementById('altar-0').components.altar.inRange = true;
      return { before, after: MS.oil, captures: window.__captures, cooldown: MS.drumReadyAt };
    });
    await page.keyboard.down('KeyW'); await page.keyboard.press('KeyF'); await page.keyboard.press('KeyE');
    const blocked = await page.evaluate(() => {
      const rig = document.getElementById('playerRig'), before = rig.object3D.position.clone();
      for (let i = 0; i < 20; i++) rig.components['player-move'].tick(i * 50, 50);
      return { moved: before.distanceTo(rig.object3D.position), altars: MS.altarsLit, cooldown: MS.drumReadyAt,
        view: window.__view(), beforeView: window.__beforeView };
    });
    await page.keyboard.up('KeyW');
    check(`${level}: gaze, stun, refill and gameplay keys cannot cancel the fatal attack`, frozen.before === 0 && frozen.after === 0 &&
      frozen.captures === 1 && blocked.moved === 0 && blocked.altars === 0 && blocked.cooldown === frozen.cooldown, { frozen, blocked });
    const approach = await page.evaluate(() => {
      window.__advance(.3);
      const demon = document.getElementById('sohon'), player = document.getElementById('playerRig');
      return { distance: demon.object3D.position.distanceTo(player.object3D.position), view: window.__view() };
    });
    check(`${level}: Mahasona rushes into view without moving the player camera`, approach.distance < started.distance / 3 &&
      JSON.stringify(approach.view) === JSON.stringify(blocked.beforeView), approach);
    if (level === 'medium') await shot(page, 'empty-oil-rush');
    const firstBite = await page.evaluate(() => {
      window.__advance(.9); return document.getElementById('sohon').components['mahasona-model'].rig.jaw.rotation.x;
    });
    if (level === 'medium') await shot(page, 'empty-oil-bite');
    const bites = await page.evaluate(first => {
      const model = document.getElementById('sohon').components['mahasona-model'];
      window.__advance(1.15); const firstClosed = model.rig.jaw.rotation.x;
      window.__advance(1.28); const secondOpen = model.rig.jaw.rotation.x;
      window.__advance(1.5); const secondClosed = model.rig.jaw.rotation.x;
      return { first, firstClosed, secondOpen, secondClosed };
    }, firstBite);
    check(`${level}: the grab includes two distinct opening and closing bites`, bites.first > .7 && bites.firstClosed < .25 &&
      bites.secondOpen > .4 && bites.secondClosed < .1, bites);
    const finished = await page.evaluate(() => {
      window.__advance(2);
      return { catching: MS.catching, captures: window.__captures, defeats: window.__defeats,
        panel: getComputedStyle(document.getElementById('lose-screen')).display, view: window.__view() };
    });
    check(`${level}: the animation ends with exactly one defeat screen`, !finished.catching && finished.captures === 1 && finished.defeats === 1 &&
      finished.panel === 'flex' && JSON.stringify(finished.view) === JSON.stringify(blocked.beforeView), finished);
    if (level === 'medium') await shot(page, 'empty-oil-defeat');
    await page.keyboard.press('KeyR');
    const reset = await page.evaluate(() => {
      document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 0);
      return { oil: MS.oil, over: MS.over, playing: MS.playing, catching: MS.catching, reason: MS.deathReason, brightness: window.__brightness() };
    });
    check(`${level}: R restores full oil, lighting and the chosen difficulty`, reset.oil === 100 && reset.playing && !reset.over &&
      !reset.catching && !reset.reason && reset.brightness.every(v => v > 0), reset);

    if (level === 'medium') {
      const normal = await page.evaluate(() => {
        window.__prepare(.8, false); MS.oil = 100;
        document.getElementById('sohon').components['sohon-ai'].tick(0, 50);
        window.__staleDefeat = document.getElementById('sohon').components['mahasona-catch'].onComplete;
        window.__advance(.6);
        return { catching: MS.catching, reason: MS.deathReason, panel: getComputedStyle(document.getElementById('lose-screen')).display };
      });
      check('a normal close catch still starts the same grab-and-bite sequence', normal.catching && normal.reason === 'caught' && normal.panel === 'none', normal);
      await page.keyboard.press('KeyR');
      const cancelled = await page.evaluate(() => {
        const animation = document.getElementById('sohon').components['mahasona-catch'];
        for (let i = 0; i < 60; i++) animation.tick(i * 50, 50);
        const clean = MS.playing && !MS.over && !MS.catching && !animation.fade.parent && !animation.light.parent;
        window.__prepare(18, true); MS.oil = 0;
        document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 0);
        const before = window.__defeats; window.__staleDefeat();
        return { clean, currentCatching: MS.catching, sameDefeats: before === window.__defeats,
          hidden: getComputedStyle(document.getElementById('lose-screen')).display === 'none' };
      });
      check('R cancels the animation and an old completion cannot finish a later attack', cancelled.clean && cancelled.currentCatching && cancelled.sameDefeats && cancelled.hidden, cancelled);
      await page.keyboard.press('KeyR');
      const ritual = await page.evaluate(() => {
        ['altar-0', 'altar-1', 'altar-2'].forEach(id => document.getElementById(id).components.altar.lightAltar());
        MS.oil = 0; document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 50);
        return { ready: MS.ritual, over: MS.over, catching: MS.catching, playing: MS.playing };
      });
      check('finishing all altars protects the final ritual from empty-oil attacks', ritual.ready === 'ready' && !ritual.over && !ritual.catching && !ritual.playing, ritual);
      await page.click('#banish-btn');
      await page.evaluate(() => document.getElementById('carried-lamp').components['lamp-oil'].tick(0, 50));
      await page.waitForFunction(() => MS.won, { timeout: 45000 });
      const dawn = await page.evaluate(() => {
        const scene = document.querySelector('a-scene'), ai = document.getElementById('sohon').components['sohon-ai'];
        for (let i = 0; i < 240; i++) { scene.components.dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
        return { won: MS.won, ready: MS.dawnComplete, catching: MS.catching, oil: MS.oil };
      });
      check('the real banishment and sunrise still complete safely with an empty lantern', dawn.won && dawn.ready && !dawn.catching && dawn.oil === 0, dawn);
      await page.click('#explore-btn');
      await page.keyboard.down('KeyW');
      const morning = await page.evaluate(() => {
        const rig = document.getElementById('playerRig'), before = rig.object3D.position.clone();
        for (let i = 0; i < 20; i++) {
          document.getElementById('carried-lamp').components['lamp-oil'].tick(i * 50, 50);
          rig.components['player-move'].tick(i * 50, 50);
        }
        return { exploring: MS.exploring, won: MS.won, catching: MS.catching, moved: before.distanceTo(rig.object3D.position) };
      });
      await page.keyboard.up('KeyW');
      check('morning exploration remains walkable with an empty lantern', morning.exploring && morning.won && !morning.catching && morning.moved > .5, morning);
    }
    await context.close();
  }
  check('fatal encounter flows have no browser, shader or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'empty-oil-attack-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} empty-oil attack checks passed.`);
} catch (error) {
  failures++; console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally { if (browser) await browser.close(); }
process.exitCode = failures || errors.length ? 1 : 0;
