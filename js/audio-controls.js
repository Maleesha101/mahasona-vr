/* Small accessible mixer. Preferences work before audio is unlocked by Begin. */
(function () {
  'use strict';
  var audio = window.MSAudio;
  if (!audio) return;
  var panel = document.getElementById('audio-settings');
  var status = document.getElementById('sound-status');
  var retry = document.getElementById('sound-retry');
  ['master', 'music', 'ambience', 'effects'].forEach(function (bus) {
    var control = document.getElementById('sound-' + bus);
    control.value = audio.settings[bus];
    control.addEventListener('input', function () { audio.setVolume(bus, Number(control.value)); });
  });
  var muted = document.getElementById('sound-muted');
  muted.checked = audio.settings.muted;
  muted.addEventListener('change', function () { audio.setMuted(muted.checked); });
  function ready() { status.textContent = 'Sound ready. Headphones recommended.'; retry.hidden = true; }
  function failed() { status.textContent = 'Sound could not load.'; retry.hidden = false; }
  function loading() {
    if (audio.loaded) { ready(); return; }
    status.textContent = 'Loading sound…'; retry.hidden = true;
    if (audio.ready) audio.ready.then(function () { if (audio.loaded) ready(); else failed(); }).catch(failed);
  }
  window.addEventListener('ms-audio-ready', ready);
  window.addEventListener('ms-audio-error', failed);
  document.getElementById('begin-btn').addEventListener('click', loading);
  retry.addEventListener('click', function () { audio.ensure(); loading(); });
  panel.addEventListener('toggle', function () {
    if (panel.open && document.pointerLockElement) document.exitPointerLock();
  });
})();
