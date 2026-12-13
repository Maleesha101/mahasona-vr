/* File-backed audio integration checks. Run the local server, then:
 * npm --prefix scripts run test:audio
 * Uses real Web Audio rendering, not only event/state assertions.
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const baseURL = process.env.BASE_URL || process.env.GAME_URL || 'http://127.0.0.1:8000';
const output = path.join(dir, 'shots');
const executablePath = [process.env.CHROME_PATH,
  process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean).find(existsSync);
if (!executablePath) throw new Error('Install Chrome/Edge or set CHROME_PATH.');
const expected = ['monster_growl', 'monster_breath', 'monster_roar', 'monster_step_1', 'monster_step_2', 'monster_step_3',
  'cemetery_ambience', 'wind_trees', 'wolf_howl', 'dog_howl', 'horror_music', 'chase_music', 'heartbeat',
  'jumpscare', 'drum', 'altar_chime', 'dawn_birds'];
let browser, checks = 0, failures = 0;
const errors = [], report = { checks: [], waveforms: [], spatial: null, liveOutput: null };
function check(name, ok, details) {
  checks++;
  if (!ok) failures++;
  report.checks.push({ name, passed: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ': ' + JSON.stringify(details)}`);
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  await mkdir(output, { recursive: true });
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADED !== '1', args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--window-size=640,360'
  ] });
  const page = await browser.newPage();
  await page.setViewport({ width: 640, height: 360 });
  page.setDefaultTimeout(45000);
  page.on('console', message => {
    if (message.type() === 'error' && !/pointer lock|PointerLock/i.test(message.text())) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });

  await page.goto(baseURL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.MSAudio && document.querySelector('a-scene')?.hasLoaded);
  check('title does not autoplay sound', await page.evaluate(() => !MSAudio.started || MSAudio.ctx?.state !== 'running'));
  await page.click('#begin-btn');
  await page.waitForFunction(() => MSAudio.loaded || MSAudio.loadError);
  const startup = await page.evaluate(async () => {
    await MSAudio.ready;
    const scene = document.querySelector('a-scene');
    scene.pause();
    window.__audioTestDriver = setInterval(() => MSAudio.update(0.05), 50);
    window.__audioContext = MSAudio.ctx;
    window.__audioBuffers = MSAudio.buffers;
    return { loaded: MSAudio.loaded, error: MSAudio.loadError, state: MSAudio.ctx.state,
      count: Object.keys(MSAudio.buffers).length, sampleRate: MSAudio.ctx.sampleRate, decodedBytes: MSAudio.debug.decodedBytes };
  });
  check('all audio files load and decode after Begin', startup.loaded && !startup.error && startup.state === 'running' && startup.count === 17, startup);

  report.waveforms = await page.evaluate(async expectedIDs => {
    const manifest = await (await fetch('assets/audio/manifest.json')).json();
    return expectedIDs.map(id => {
      const b = MSAudio.buffers[id], metadata = manifest.files[id];
      if (!b || !metadata) return { id, valid: false };
      let energy = 0, peak = 0, finite = true, seam = 0, samples = 0;
      for (let c = 0; c < b.numberOfChannels; c++) {
        const data = b.getChannelData(c);
        for (let i = 0; i < data.length; i++) {
          finite &&= Number.isFinite(data[i]);
          peak = Math.max(peak, Math.abs(data[i])); energy += data[i] * data[i];
        }
        seam = Math.max(seam, Math.abs(data[0] - data[data.length - 1])); samples += data.length;
      }
      const rms = Math.sqrt(energy / samples);
      return { id, duration: b.duration, channels: b.numberOfChannels, peak, rms, seam,
        loop: metadata.loop, valid: finite && rms > 0.001 && peak > 0.05 && peak < 0.92 &&
          Math.abs(b.duration - metadata.duration) < 0.04 && b.numberOfChannels === metadata.channels };
    });
  }, expected);
  check('17 distinct assets contain finite, non-silent audio PCM', report.waveforms.length === 17 && report.waveforms.every(w => w.valid),
    report.waveforms.map(w => ({ id: w.id, rms: +w.rms?.toFixed(4), peak: +w.peak?.toFixed(4) })));
  check('loop boundaries avoid discontinuous clicks', report.waveforms.filter(w => w.loop).every(w => w.seam < 0.035),
    report.waveforms.filter(w => w.loop).map(w => ({ id: w.id, seam: w.seam })));
  check('decoded sample memory remains bounded at the native audio rate', startup.decodedBytes > 0 && startup.decodedBytes < 64 * 1024 * 1024,
    { sampleRate: startup.sampleRate, bytes: startup.decodedBytes });

  // Offline render through the same panner settings verifies actual stereo
  // direction and inverse-distance energy, without requiring physical speakers.
  report.spatial = await page.evaluate(async () => {
    const A = MSAudio;
    async function render(x) {
      const ctx = new OfflineAudioContext(2, 28800, 24000);
      const source = ctx.createBufferSource(); source.buffer = A.buffers.monster_roar;
      const panner = ctx.createPanner();
      panner.panningModel = A.demonPanner.panningModel;
      panner.distanceModel = A.demonPanner.distanceModel;
      panner.refDistance = A.demonPanner.refDistance;
      panner.rolloffFactor = A.demonPanner.rolloffFactor;
      panner.maxDistance = A.demonPanner.maxDistance;
      panner.positionX.value = x; panner.positionY.value = 0; panner.positionZ.value = 0;
      source.connect(panner); panner.connect(ctx.destination); source.start();
      const b = await ctx.startRendering();
      const rms = [0, 1].map(channel => {
        const data = b.getChannelData(channel);
        return Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
      });
      // Low creature bass carries direction mainly through interaural delay,
      // rather than a large level difference. Measure both rendered channels.
      const left = b.getChannelData(0), right = b.getChannelData(1);
      let best = -Infinity, lag = 0;
      for (let offset = -32; offset <= 32; offset++) {
        let sum = 0, leftEnergy = 0, rightEnergy = 0;
        for (let i = 3000; i < 24000; i += 2) {
          sum += left[i] * right[i + offset];
          leftEnergy += left[i] * left[i]; rightEnergy += right[i + offset] * right[i + offset];
        }
        const correlation = sum / Math.sqrt(leftEnergy * rightEnergy);
        if (correlation > best) { best = correlation; lag = offset; }
      }
      return { rms, lag, correlation: best };
    }
    return { left: await render(-4), right: await render(4), far: await render(-16),
      model: A.demonPanner.panningModel, distance: A.demonPanner.distanceModel };
  });
  const spatial = report.spatial;
  check('HRTF render gives audible left/right direction', spatial.model === 'HRTF' && spatial.left.lag > 3 && spatial.right.lag < -3 &&
    spatial.left.rms[0] > spatial.left.rms[1] && spatial.right.rms[1] > spatial.right.rms[0], spatial);
  check('increasing source distance attenuates rendered sound', spatial.distance === 'inverse' && spatial.far.rms[0] < spatial.left.rms[0] * 0.45 && spatial.far.rms[0] > 0, spatial.far);

  async function measureOutput(ms = 350) {
    return page.evaluate(async duration => {
      const a = MSAudio.analyser, data = new Float32Array(a.fftSize);
      let energy = 0, peak = 0, n = 0;
      const until = performance.now() + duration;
      do {
        a.getFloatTimeDomainData(data);
        for (let i = 0; i < data.length; i++) { energy += data[i] * data[i]; peak = Math.max(peak, Math.abs(data[i])); }
        n += data.length;
        await new Promise(resolve => setTimeout(resolve, 45));
      } while (performance.now() < until);
      return { rms: Math.sqrt(energy / n), peak };
    }, ms);
  }
  await delay(700);
  report.liveOutput = await measureOutput();
  check('running soundscape produces audible mixed output', report.liveOutput.rms > 0.0001 && report.liveOutput.peak < 0.99, report.liveOutput);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.getElementById('playerRig').object3D.position.set(0, 0, 13);
    const camera = document.getElementById('playerCam'); camera.object3D.rotation.set(0, Math.PI / 2, 0);
    document.getElementById('sohon').object3D.position.set(-6, 0, 8);
    scene.object3D.updateMatrixWorld(true);
    MSAudio.update(0.05);
  });
  await delay(200);
  const pose = await page.evaluate(() => ({ source: [MSAudio.demonPanner.positionX.value, MSAudio.demonPanner.positionZ.value],
    listener: [MSAudio.ctx.listener.positionZ.value, MSAudio.ctx.listener.forwardX.value] }));
  check('source and listener follow creature position and head orientation', Math.abs(pose.source[0] + 6) < 0.15 &&
    Math.abs(pose.source[1] - 8) < 0.15 && Math.abs(pose.listener[0] - 13) < 0.15 && pose.listener[1] < -0.95, pose);

  const events = await page.evaluate(() => {
    const A = MSAudio, before = { ...A.debug.played };
    MS.demonDistance = 8; MS.demonStare = 1;
    window.dispatchEvent(new CustomEvent('ms-demon-step', { detail: { foot: 'left', speed: 0.9, state: 'stalk' } }));
    window.dispatchEvent(new CustomEvent('ms-demon-step', { detail: { foot: 'right', speed: 3.55, state: 'chase' } }));
    MS.emit('ms-demon-roar'); A.drumHit(); A.altarChime();
    A.playHowl('wolf', { x: -10, y: 2, z: 4 });
    return { before, after: { ...A.debug.played }, roar: A.roarActive };
  });
  const incremented = id => (events.after[id] || 0) > (events.before[id] || 0);
  check('animation steps, roar, howls and ritual actions play loaded buffers',
    ['monster_roar', 'wolf_howl', 'drum', 'altar_chime'].every(incremented) &&
    ['monster_step_1', 'monster_step_2', 'monster_step_3'].some(incremented), events.after);
  const overlap = await measureOutput(700);
  check('overlapping effects remain audible with controlled output peaks', overlap.rms > 0.001 && overlap.peak < 0.99, overlap);

  const gait = await page.evaluate(() => {
    const model = document.getElementById('sohon').components['mahasona-model'];
    let steps = 0; const count = () => steps++;
    window.addEventListener('ms-demon-step', count);
    model.onReset();
    for (let i = 0; i < 80; i++) model.pose(0.05, 0.9, 'stalk', 0);
    const walking = steps;
    for (let i = 0; i < 40; i++) model.pose(0.05, 0, 'lurk', 0);
    const idle = steps;
    model.model.visible = false;
    for (let i = 0; i < 40; i++) model.pose(0.05, 0.9, 'stalk', 0);
    const hiddenFallback = steps;
    model.model.visible = true;
    window.removeEventListener('ms-demon-step', count);
    return { walking, idle, hiddenFallback };
  });
  check('footsteps follow the gait and stop for idle or hidden fallback', gait.walking >= 3 && gait.walking <= 10 && gait.idle === gait.walking && gait.hiddenFallback === gait.idle, gait);

  await page.evaluate(() => {
    const ai = document.getElementById('sohon').components['sohon-ai'];
    ai.phase = 'stalk'; ai.state = 'stalk';
    MS.demonDistance = 26; MS.fear = 0; MS.demonStare = 1;
  });
  const calmBefore = await page.evaluate(() => MSAudio.debug.played.heartbeat || 0);
  await delay(1800);
  const calmAfter = await page.evaluate(() => MSAudio.debug.played.heartbeat || 0);
  await page.evaluate(() => { MS.demonDistance = 3; MS.fear = 0.97; });
  const nearBefore = await page.evaluate(() => MSAudio.debug.played.heartbeat || 0);
  await delay(1800);
  const nearAfter = await page.evaluate(() => MSAudio.debug.played.heartbeat || 0);
  check('heartbeat cadence increases at close range', nearAfter - nearBefore >= 2 && nearAfter - nearBefore > calmAfter - calmBefore,
    { calm: calmAfter - calmBefore, close: nearAfter - nearBefore });

  // A single shared ambient howl panner deliberately serializes calls.
  // Wait until the earlier wolf has released it before playing the dog.
  await page.waitForFunction(() => ![...MSAudio.transients].some(v => v.kind === 'howl'));
  const dog = await page.evaluate(() => {
    const before = MSAudio.debug.played.dog_howl || 0;
    MSAudio.playHowl('dog', { x: 12, y: 1, z: -7 });
    return { before, after: MSAudio.debug.played.dog_howl || 0 };
  });
  const dogOutput = await measureOutput(350);
  check('distant dog howl also plays through the spatial ambience source', dog.after > dog.before && dogOutput.rms > 0.0001, { dog, output: dogOutput });

  await page.evaluate(() => {
    const ai = document.getElementById('sohon').components['sohon-ai'];
    ai.phase = 'chase'; ai.state = 'pinned'; MS.demonState = 'pinned';
    MSAudio.update(0.05);
  });
  await delay(1400);
  const chasing = await page.evaluate(() => ({ chase: MSAudio.loops.chase_music.gain.gain.value,
    horror: MSAudio.loops.horror_music.gain.gain.value, targets: MSAudio.debug.targets }));
  check('chase score crossfades in even while gaze-pinned', chasing.chase > chasing.horror && chasing.chase > 0.01, chasing);
  const transition = await page.evaluate(() => {
    const gain = MSAudio.loops.chase_music.gain.gain;
    const before = gain.value;
    document.getElementById('sohon').components['sohon-ai'].phase = 'stalk';
    MSAudio.update(0.05);
    return { before, immediate: gain.value };
  });
  await delay(1600);
  const stalking = await page.evaluate(() => ({ chase: MSAudio.loops.chase_music.gain.gain.value, horror: MSAudio.loops.horror_music.gain.gain.value }));
  check('leaving chase fades music smoothly back to exploration', Math.abs(transition.before - transition.immediate) < 0.02 && stalking.horror > stalking.chase, { transition, stalking });

  const scareBefore = await page.evaluate(() => MSAudio.debug.played.jumpscare || 0);
  await page.evaluate(() => MS.gameOver());
  const scareOutput = await measureOutput(750);
  const scareAfter = await page.evaluate(() => MSAudio.debug.played.jumpscare || 0);
  check('being caught plays an audible controlled jump-scare', scareAfter > scareBefore && scareOutput.rms > 0.001 && scareOutput.peak < 0.99, scareOutput);

  const resetBefore = await page.evaluate(() => Object.keys(MSAudio.loops).length);
  await page.evaluate(() => { for (let i = 0; i < 12; i++) MS.reset(); MSAudio.ensure(); MSAudio.ensure(); });
  await delay(500);
  const reset = await page.evaluate(() => ({ sameContext: MSAudio.ctx === window.__audioContext,
    sameBuffers: MSAudio.buffers === window.__audioBuffers, loops: Object.keys(MSAudio.loops).length,
    voices: MSAudio.transients.size, active: MSAudio.debug.activeVoices, dawn: MSAudio.dawnMode }));
  check('restarts reuse decoded audio and keep voice counts bounded', reset.sameContext && reset.sameBuffers && reset.loops === resetBefore && reset.voices <= 24 && !reset.dawn, reset);

  await page.evaluate(() => MS.win());
  await delay(1000);
  const dawn = await page.evaluate(() => ({ mode: MSAudio.dawnMode, birds: MSAudio.loops.dawn_birds.gain.gain.value,
    breath: MSAudio.loops.monster_breath.gain.gain.value, chase: MSAudio.loops.chase_music.gain.gain.value }));
  check('dawn fades out threat audio and brings in birds', dawn.mode && dawn.birds > 0.01 && dawn.breath < 0.01 && dawn.chase < 0.01, dawn);

  await page.evaluate(() => MSAudio.setMuted(true));
  await delay(600);
  const muted = await measureOutput(250);
  await page.evaluate(() => MSAudio.setMuted(false));
  await delay(500);
  const unmuted = await measureOutput(250);
  check('mute silences final PCM output and unmute restores sound', muted.rms < 0.00002 && unmuted.rms > 0.0001, { muted, unmuted });

  const ui = await page.evaluate(() => {
    const control = document.getElementById('sound-music');
    if (!control) return { present: false };
    control.value = '0.23'; control.dispatchEvent(new Event('input', { bubbles: true }));
    return { present: true, control: control.value, settings: MSAudio.settings,
      status: document.getElementById('sound-status')?.textContent };
  });
  check('sound controls connect to live settings', ui.present && ui.control === '0.23' && JSON.stringify(ui.settings).includes('0.23'), ui);

  await page.evaluate(async () => { await MSAudio.ctx.suspend(); });
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => MSAudio.ctx.state === 'running', { polling: 50, timeout: 5000 });
  const gestureResume = await page.evaluate(() => ({ sameContext: MSAudio.ctx === window.__audioContext,
    sameBuffers: MSAudio.buffers === window.__audioBuffers, loops: Object.keys(MSAudio.loops).length }));
  check('a new input gesture resumes an interrupted existing context', gestureResume.sameContext && gestureResume.sameBuffers && gestureResume.loops === 8, gestureResume);

  // Switch real browser tabs, rather than mocking document.hidden. Returning
  // must resume the same graph without retaining transient one-shots.
  await page.evaluate(() => MSAudio.drumHit());
  const cover = await browser.newPage();
  await cover.bringToFront();
  await page.waitForFunction(() => document.hidden && MSAudio.ctx.state === 'suspended', { polling: 50, timeout: 5000 });
  const hidden = await page.evaluate(() => ({ state: MSAudio.ctx.state, voices: MSAudio.transients.size }));
  await page.bringToFront();
  await page.waitForFunction(() => !document.hidden && MSAudio.ctx.state === 'running', { polling: 50, timeout: 5000 });
  const visible = await page.evaluate(() => ({ state: MSAudio.ctx.state, same: MSAudio.ctx === window.__audioContext }));
  await cover.close();
  check('background tabs suspend audio and return resumes the same graph', hidden.state === 'suspended' && hidden.voices === 0 && visible.state === 'running' && visible.same,
    { hidden, visible });
  await page.evaluate(() => clearInterval(window.__audioTestDriver));

  // A deliberate isolated loading failure exercises the visible Retry flow.
  // Its one expected console error is kept out of normal playback diagnostics.
  const retryPage = await browser.newPage();
  await retryPage.setViewport({ width: 640, height: 360 });
  let failManifest = true, expectedLoadErrors = 0;
  await retryPage.setRequestInterception(true);
  retryPage.on('request', request => {
    if (failManifest && request.url().endsWith('/assets/audio/manifest.json')) {
      request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 1, files: {} }) });
    } else request.continue();
  });
  retryPage.on('console', message => {
    if (message.type() !== 'error' || /pointer lock|PointerLock/i.test(message.text())) return;
    if (message.text().includes('Horror audio could not load:')) expectedLoadErrors++;
    else errors.push('RETRY PAGE: ' + message.text());
  });
  retryPage.on('pageerror', error => errors.push('RETRY PAGE: ' + error.message));
  await retryPage.goto(baseURL, { waitUntil: 'load' });
  await retryPage.waitForFunction(() => window.MSAudio && document.querySelector('a-scene')?.hasLoaded);
  await retryPage.click('#begin-btn');
  await retryPage.waitForFunction(() => MSAudio.loadError && !MSAudio.loading);
  const failureUI = await retryPage.evaluate(async () => {
    await MSAudio.ready;
    document.querySelector('a-scene').pause();
    document.getElementById('audio-settings').open = true;
    window.__retryContext = MSAudio.ctx;
    return { loaded: MSAudio.loaded, text: document.getElementById('sound-status').textContent,
      retry: !document.getElementById('sound-retry').hidden };
  });
  check('failed asset loading displays an error and offers Retry', !failureUI.loaded && failureUI.retry && /could not load/i.test(failureUI.text) && expectedLoadErrors === 1, failureUI);
  failManifest = false;
  await retryPage.click('#sound-retry');
  await retryPage.waitForFunction(() => MSAudio.loaded && !MSAudio.loading);
  const recovered = await retryPage.evaluate(() => ({ loaded: MSAudio.loaded, same: MSAudio.ctx === window.__retryContext,
    count: Object.keys(MSAudio.buffers).length, ready: /sound ready/i.test(document.getElementById('sound-status').textContent),
    retryHidden: document.getElementById('sound-retry').hidden }));
  check('Retry recovers actual files and updates the status to ready', recovered.loaded && recovered.same && recovered.count === 17 && recovered.ready && recovered.retryHidden, recovered);
  await retryPage.close();
  check('audio loading and playback produce no browser or asset errors', errors.length === 0, errors);
  report.summary = { passed: checks - failures, checks, errors };
  await writeFile(path.join(output, 'audio-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${checks - failures}/${checks} audio checks passed. Report: ${path.join(output, 'audio-report.json')}`);
} catch (error) {
  failures++;
  console.error(error.stack || error);
  if (errors.length) console.error(errors.join('\n'));
} finally {
  if (browser) await browser.close();
}
process.exitCode = failures || errors.length ? 1 : 0;
