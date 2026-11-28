// Concept B extras on top of the shared popup.js: live readouts for the direction dial, ruler value pills,
// and the status light label. Kept in a file (not inline) because Manifest V3 blocks inline scripts.
(() => {
  const $ = (id) => document.getElementById(id);
  const sync = () => {
    for (const r of document.querySelectorAll('input[type=range]')) r.parentElement.style.setProperty('--fill', r.style.getPropertyValue('--fill') || '50%');
    const d = document.querySelector('input[name=direction]:checked');
    if (d) $('dirOut').textContent = d.value;
    $('liveText').textContent = $('enabled').checked ? 'Armed' : 'Off';
    $('armState').textContent = $('enabled').checked ? 'ARMED' : 'OFF';
  };
  document.addEventListener('input', () => requestAnimationFrame(sync));
  setTimeout(sync, 0);
})();
