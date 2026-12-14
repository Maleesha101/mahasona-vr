/* Real UI, movement and encounter checks for difficulty and morning exploration.
 * Render at checkpoints; deterministic ticks avoid software WebGL timing flakes.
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
function diagnose(page) {
  page.on('pageerror', error => { if (!/pointer lock|PointerLock/i.test(error.message)) errors.push(error.message); });
  page.on('console', message => {
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
}
async function draw(page, filename) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.object3D.updateMatrixWorld(true);
    scene.renderer.render(scene.object3D, scene.camera);
  });
  await page.screenshot({ path: path.join(output, filename + '.png') });
}

try {
  await mkdir(output, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: true, args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720'
  ] });

  for (const [level, multiplier] of [['easy', 0.75], ['medium', 1], ['hard', 1.35]]) {
    // Independent contexts keep a previous user's stored preferences from
    // changing the default or masking a broken option in a fresh game.
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport(level === 'hard' ? { width: 390, height: 844 } : { width: 1280, height: 720 });
    page.setDefaultTimeout(45000); diagnose(page);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('a-scene')?.hasLoaded && !document.getElementById('begin-btn').disabled);

    const initial = await page.evaluate(() => ({
      level: MS.difficulty, multiplier: MS.difficultyMultiplier,
      mediumChecked: document.getElementById('difficulty-medium').checked,
      prematureExplore: MS.beginExploration(), exploring: MS.exploring
    }));
    check(`${level}: a fresh game defaults to Medium and cannot explore before winning`,
      initial.level === 'medium' && initial.multiplier === 1 && initial.mediumChecked && !initial.prematureExplore && !initial.exploring, initial);
    await page.click('#difficulty-' + level);
    const selection = await page.evaluate(() => ({ level: MS.difficulty, multiplier: MS.difficultyMultiplier,
      checked: document.querySelector('input[name="difficulty"]:checked')?.value,
      horizontal: document.documentElement.scrollWidth <= innerWidth && document.querySelector('.cover-panel').scrollWidth <= document.querySelector('.cover-panel').clientWidth + 1
    }));
    check(`${level}: radio selection updates difficulty and fits the cover`,
      selection.level === level && selection.multiplier === multiplier && selection.checked === level && selection.horizontal, selection);
    const validation = await page.evaluate(() => {
      const before = [MS.difficulty, MS.difficultyMultiplier];
      for (const value of ['nightmare', '__proto__', null, 42]) MS.setDifficulty(value);
      return { before, after: [MS.difficulty, MS.difficultyMultiplier] };
    });
    check(`${level}: invalid difficulty values cannot alter the selected preset`, JSON.stringify(validation.before) === JSON.stringify(validation.after), validation);
    if (level === 'easy' || level === 'hard') await page.screenshot({ path: path.join(output, 'difficulty-' + level + '.png') });

    await page.click('#begin-btn');
    await page.waitForFunction(() => MS.started && MS.playing && MSAudio.ctx?.state === 'running');
    await page.waitForFunction(() => getComputedStyle(document.getElementById('title-screen')).display === 'none');
    await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      // Stop rendering to advance ticks deterministically, while preserving
      // A-Frame's normal playing lifecycle and mouse/VR input handlers.
      scene.renderer.setAnimationLoop(null);
    });
    const locked = await page.evaluate(() => {
      const before = [MS.difficulty, MS.difficultyMultiplier];
      MS.setDifficulty(MS.difficulty === 'hard' ? 'easy' : 'hard');
      return { before, after: [MS.difficulty, MS.difficultyMultiplier],
        disabled: [...document.querySelectorAll('input[name="difficulty"]')].every(input => input.matches(':disabled')) };
    });
    check(`${level}: a running night locks difficulty`, locked.disabled && JSON.stringify(locked.before) === JSON.stringify(locked.after), locked);

    const movement = await page.evaluate(() => {
      const scene = document.querySelector('a-scene'), demon = document.getElementById('sohon');
      const ai = demon.components['sohon-ai'], rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
      function travel(phase, position, gaze = false) {
        ai.resetEncounter(); MS.playing = true; MS.over = false; MS.won = false;
        MS.oil = 100; MS.altarsLit = 0;
        rig.object3D.position.set(0, 0, 13); cam.object3D.rotation.set(0, gaze ? 0 : Math.PI, 0);
        demon.object3D.position.fromArray(position); ai.phase = phase;
        ai.phaseUntil = ai.nextLurkAt = ai.nextRoarAt = 1e9; ai.waypoint.set(10, 0, -15);
        scene.object3D.updateMatrixWorld(true);
        const start = demon.object3D.position.clone();
        for (let i = 0; i < 20; i++) ai.tick(i * 50, 50);
        return { moved: demon.object3D.position.distanceTo(start), speed: ai.speed, groundSpeed: ai.groundSpeed };
      }
      const stalking = travel('stalk', [0, 0, 3]);
      const roaming = travel('roam', [0, 0, -20]);
      const chasing = travel('chase', [0, 0, 3]);
      const pinned = travel('stalk', [0, 0, 3], true);
      return { stalking, roaming, chasing, pinned };
    });
    check(`${level}: preset scales actual stalking, roaming and chase distances`,
      Math.abs(movement.stalking.moved - 1.35 * multiplier) < 1e-5 &&
      Math.abs(movement.roaming.moved - 0.93 * multiplier) < 1e-5 &&
      Math.abs(movement.chasing.moved - 3.55 * multiplier) < 1e-5, movement);
    check(`${level}: gaze protection still slows movement to one tenth`,
      Math.abs(movement.pinned.moved - movement.stalking.moved * 0.1) < 1e-5, movement.pinned);

    await page.keyboard.press('KeyR');
    const restarted = await page.evaluate(() => ({ level: MS.difficulty, multiplier: MS.difficultyMultiplier,
      playing: MS.playing, won: MS.won, exploring: MS.exploring, dawnComplete: MS.dawnComplete }));
    check(`${level}: restart retains difficulty and starts a fresh night`,
      restarted.level === level && restarted.multiplier === multiplier && restarted.playing && !restarted.won && !restarted.exploring && !restarted.dawnComplete, restarted);
    await page.keyboard.press('KeyF');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const drumKey = await page.evaluate(() => {
      const ai = document.getElementById('sohon').components['sohon-ai'];
      return { readyAt: MS.drumReadyAt, state: ai.state, stunned: ai.stunUntil > ai.elapsed,
        playing: MS.playing, vr: document.querySelector('a-scene').is('vr-mode'), fullscreen: !!document.fullscreenElement };
    });
    check(`${level}: F beats the drum without entering VR or fullscreen`,
      drumKey.readyAt > 0 && drumKey.state === 'stunned' && drumKey.stunned && drumKey.playing && !drumKey.vr && !drumKey.fullscreen, drumKey);

    if (level === 'medium') {
      await page.evaluate(() => {
        const scene = document.querySelector('a-scene'), cam = document.getElementById('playerCam');
        const look = cam.components['look-controls'];
        look.yawObject.rotation.y = .55; look.pitchObject.rotation.x = -.12;
        cam.object3D.rotation.set(-.12, .55, 0);
        MS.time = 42.5; MS.oil = 67.8;
        ['altar-0', 'altar-1', 'altar-2'].forEach(id => document.getElementById(id).components.altar.lightAltar());
      });
      await page.click('#banish-btn');
      await page.waitForFunction(() => MS.won);
      const transition = await page.evaluate(() => {
        const scene = document.querySelector('a-scene'), cam = document.getElementById('playerCam');
        const look = cam.components['look-controls'];
        const premature = MS.beginExploration();
        const ai = document.getElementById('sohon').components['sohon-ai'];
        for (let i = 0; i < 240; i++) { scene.components.dawn.tick(i * 50, 50); ai.tick(i * 50, 50); }
        const canvas = scene.canvas, nativeLock = canvas.requestPointerLock?.bind(canvas);
        window.__morningLockRequests = 0;
        if (nativeLock) canvas.requestPointerLock = function () { window.__morningLockRequests++; return nativeLock(); };
        return { won: MS.won, over: MS.over, playing: MS.playing, dawnComplete: MS.dawnComplete,
          exploring: MS.exploring, premature, visible: document.getElementById('win-screen').style.display,
          demonVisible: document.getElementById('sohon').object3D.visible,
          yaw: look.yawObject.rotation.y, pitch: look.pitchObject.rotation.x, hasLock: !!nativeLock };
      });
      check('winning completes dawn and offers exploration without restarting the night',
        transition.won && transition.over && !transition.playing && transition.dawnComplete && !transition.exploring &&
        !transition.premature && transition.visible === 'flex' && !transition.demonVisible, transition);
      await draw(page, 'morning-win');
      await page.click('#explore-btn');
      const exploring = await page.evaluate(() => {
        const cam = document.getElementById('playerCam'), look = cam.components['look-controls'];
        return { exploring: MS.exploring, playing: MS.playing, won: MS.won, over: MS.over,
          winHidden: getComputedStyle(document.getElementById('win-screen')).display === 'none',
          banner: getComputedStyle(document.getElementById('morning-banner')).display !== 'none',
          yaw: look.yawObject.rotation.y, pitch: look.pitchObject.rotation.x, lockRequests: window.__morningLockRequests,
          combatHidden: ['oil-box', 'altar-box', 'drum-box'].every(id => getComputedStyle(document.getElementById(id)).display === 'none') };
      });
      check('Explore enters safe morning and removes the blocking completion panel',
        exploring.exploring && !exploring.playing && exploring.won && exploring.over && exploring.winHidden && exploring.banner && exploring.combatHidden, exploring);
      check('entering morning preserves look direction and requests pointer lock',
        Math.abs(exploring.yaw - transition.yaw) < 1e-8 && Math.abs(exploring.pitch - transition.pitch) < 1e-8 &&
        (!transition.hasLock || exploring.lockRequests > 0), exploring);

      // Verify mouse look with real input, whether native pointer lock is
      // available in this headless browser or drag look is used as fallback.
      const yawBefore = await page.evaluate(() => document.getElementById('playerCam').components['look-controls'].yawObject.rotation.y);
      await page.mouse.move(850, 550); await page.mouse.down(); await page.mouse.move(950, 520, { steps: 4 }); await page.mouse.up();
      const yawAfter = await page.evaluate(() => document.getElementById('playerCam').components['look-controls'].yawObject.rotation.y);
      check('mouse look remains responsive during morning exploration', Math.abs(yawAfter - yawBefore) > 0.001,
        { before: yawBefore, after: yawAfter });
      const lockBefore = await page.evaluate(() => {
        if (document.pointerLockElement) document.exitPointerLock();
        return window.__morningLockRequests;
      });
      await page.waitForFunction(() => !document.pointerLockElement);
      await page.mouse.click(850, 550);
      check('clicking the morning cemetery requests pointer lock again',
        !transition.hasLock || await page.evaluate(before => window.__morningLockRequests > before, lockBefore));
      await page.evaluate(() => {
        const rig = document.getElementById('playerRig'), cam = document.getElementById('playerCam');
        cam.components['look-controls'].yawObject.rotation.y = 0; cam.components['look-controls'].pitchObject.rotation.x = 0;
        cam.object3D.rotation.set(0, 0, 0); rig.object3D.position.set(0, 0, 13);
        document.querySelector('a-scene').object3D.updateMatrixWorld(true);
      });
      await page.keyboard.down('KeyW');
      const walking = await page.evaluate(() => {
        const rig = document.getElementById('playerRig'), start = rig.object3D.position.clone();
        for (let i = 0; i < 20; i++) rig.components['player-move'].tick(i * 50, 50);
        return { before: start.toArray(), after: rig.object3D.position.toArray(), moved: start.distanceTo(rig.object3D.position) };
      });
      await page.keyboard.up('KeyW');
      check('W walks the player through the morning cemetery', walking.after[2] < walking.before[2] - 1 && walking.moved > 1, walking);

      const preserved = await page.evaluate(() => {
        const scene = document.querySelector('a-scene'), ai = document.getElementById('sohon').components['sohon-ai'];
        const lamp = document.querySelector('[lamp-oil]').components['lamp-oil'];
        const ui = document.getElementById('shakeRig').components['ms-ui'];
        for (let i = 0; i < 120; i++) { ui.tick(i * 50, 50); lamp.tick(i * 50, 50); ai.tick(i * 50, 50); }
        return { time: MS.time, oil: MS.oil, altars: MS.altarsLit, exploring: MS.exploring, won: MS.won,
          demonVisible: document.getElementById('sohon').object3D.visible, demonSpeed: ai.speed,
          fog: scene.object3D.fog.density, sky: scene.getAttribute('background').color, dawnAudio: MSAudio.dawnMode,
          context: MSAudio.ctx.state, drumReadyAt: MS.drumReadyAt };
      });
      check('morning keeps final stats, completed altars and the defeated demon state',
        preserved.time === 42.5 && preserved.oil === 67.8 && preserved.altars === 3 && preserved.won && preserved.exploring && !preserved.demonVisible && preserved.demonSpeed === 0, preserved);
      check('morning lighting and ambience remain active while exploring',
        Math.abs(preserved.fog - .011) < 1e-8 && preserved.sky.toLowerCase() === '#f7a75c' && preserved.dawnAudio && preserved.context === 'running', preserved);
      await page.keyboard.press('KeyF'); await page.keyboard.press('KeyE');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const morningKeys = await page.evaluate(() => ({ drumReadyAt: MS.drumReadyAt, altars: MS.altarsLit,
        exploring: MS.exploring, playing: MS.playing, vr: document.querySelector('a-scene').is('vr-mode'), fullscreen: !!document.fullscreenElement }));
      check('morning F/E keys preserve safe exploration without entering VR or fullscreen',
        morningKeys.drumReadyAt === preserved.drumReadyAt && morningKeys.altars === 3 && morningKeys.exploring &&
        !morningKeys.playing && !morningKeys.vr && !morningKeys.fullscreen, morningKeys);

      await page.evaluate(() => { document.getElementById('playerRig').object3D.position.set(0, 0, 3.1); document.querySelector('a-scene').object3D.updateMatrixWorld(true); });
      await page.keyboard.down('KeyW');
      const collision = await page.evaluate(() => {
        const rig = document.getElementById('playerRig');
        for (let i = 0; i < 30; i++) rig.components['player-move'].tick(i * 50, 50);
        return { radius: Math.hypot(rig.object3D.position.x, rig.object3D.position.z), z: rig.object3D.position.z };
      });
      await page.keyboard.up('KeyW');
      check('morning movement still respects the banyan collider', collision.radius >= 2.55 - 1e-6 && collision.z < 3.0, collision);
      await page.evaluate(() => { document.getElementById('playerRig').object3D.position.set(0, 0, -26.8); });
      await page.keyboard.down('KeyW');
      const boundary = await page.evaluate(() => {
        const rig = document.getElementById('playerRig');
        for (let i = 0; i < 30; i++) rig.components['player-move'].tick(i * 50, 50);
        return Math.hypot(rig.object3D.position.x, rig.object3D.position.z);
      });
      await page.keyboard.up('KeyW');
      check('morning movement remains inside the cemetery boundary', boundary <= 27.000001, boundary);
      await page.evaluate(() => {
        const cam = document.getElementById('playerCam'), look = cam.components['look-controls'];
        document.getElementById('playerRig').object3D.position.set(0, 0, 13);
        look.yawObject.rotation.y = 0; look.pitchObject.rotation.x = 0; look.tick(0, 0);
        document.querySelector('a-scene').object3D.updateMatrixWorld(true);
      });
      await draw(page, 'morning-exploration');

      // The browser confines clicks to the canvas until Escape releases its
      // native pointer lock, exactly as during normal desktop play.
      await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock(); });
      await page.waitForFunction(() => !document.pointerLockElement && !document.getElementById('playerCam').components['look-controls'].pointerLocked);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.screenshot({ path: path.join(output, 'morning-restart-control.png') });
      await page.waitForFunction(() => {
        const button = document.getElementById('morning-restart-btn'), bounds = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
      }, { timeout: 10000 }).catch(async error => {
        console.error('Morning button hit test', await page.evaluate(() => {
          const button = document.getElementById('morning-restart-btn'), bounds = button.getBoundingClientRect();
          const top = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
          return { locked: !!document.pointerLockElement, lookLocked: document.getElementById('playerCam').components['look-controls'].pointerLocked,
            button: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, style: getComputedStyle(button).pointerEvents },
            top: top?.outerHTML.slice(0, 300), ancestors: [button, button.parentElement, button.parentElement.parentElement, document.querySelector('a-scene'), document.querySelector('canvas')].map(el => {
              const style = getComputedStyle(el); return { tag: el.tagName, id: el.id, z: style.zIndex, display: style.display,
                visibility: style.visibility, pointer: style.pointerEvents, position: style.position, transform: style.transform, opacity: style.opacity };
            }) };
        }));
        throw error;
      });
      await page.click('#morning-restart-btn');
      const night = await page.evaluate(() => {
        const scene = document.querySelector('a-scene');
        document.getElementById('shakeRig').components['ms-ui'].tick(0, 16);
        return { playing: MS.playing, won: MS.won, exploring: MS.exploring, dawnComplete: MS.dawnComplete,
          altars: MS.altarsLit, oil: MS.oil, difficulty: MS.difficulty, dawnAudio: MSAudio.dawnMode,
          fog: scene.object3D.fog.density, demonVisible: document.getElementById('sohon').object3D.visible,
          bannerHidden: getComputedStyle(document.getElementById('morning-banner')).display === 'none' };
      });
      check('the morning restart button restores a complete playable night',
        night.playing && !night.won && !night.exploring && !night.dawnComplete && night.altars === 0 && night.oil === 100 &&
        night.difficulty === 'medium' && !night.dawnAudio && night.demonVisible && Math.abs(night.fog - .045) < 1e-8 && night.bannerHidden, night);

      await page.evaluate(() => {
        const rig = document.getElementById('playerRig'), demon = document.getElementById('sohon');
        demon.object3D.position.copy(rig.object3D.position); demon.object3D.position.x += .8;
        demon.components['sohon-ai'].stunUntil = 0;
        document.querySelector('a-scene').object3D.updateMatrixWorld(true);
        demon.components['sohon-ai'].tick(0, 50);
      });
      await page.keyboard.down('KeyW');
      const defeated = await page.evaluate(() => {
        const rig = document.getElementById('playerRig'), before = rig.object3D.position.clone();
        const rejected = !MS.beginExploration();
        const demon = document.getElementById('sohon');
        for (let i = 0; i < 80; i++) {
          rig.components['player-move'].tick(i * 50, 50);
          demon.components['fatal-encounter'].tick(i * 50, 50);
          demon.components['mahasona-model'].tick(i * 50, 50);
        }
        return { rejected, over: MS.over, won: MS.won, exploring: MS.exploring, moved: before.distanceTo(rig.object3D.position),
          loseVisible: getComputedStyle(document.getElementById('lose-screen')).display !== 'none' };
      });
      await page.keyboard.up('KeyW');
      check('being caught still blocks movement and cannot enter morning exploration',
        defeated.rejected && defeated.over && !defeated.won && !defeated.exploring && defeated.moved === 0 && defeated.loseVisible, defeated);
    }
    await context.close();
  }
  check('difficulty and morning flows have no browser, script or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'morning-difficulty-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} morning and difficulty checks passed.`);
} catch (error) {
  failures++; console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
