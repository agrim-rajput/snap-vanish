const DEFAULTS = { enabled: true, sensitivity: 5, duration: 3, direction: 'right' };
const $ = (id) => document.getElementById(id);
const direction = () => document.querySelector('input[name=direction]:checked')?.value || 'right';

// Values next to sliders, the filled part of each slider track, and dimming when switched off.
const show = () => {
  $('sensitivityOut').textContent = $('sensitivity').value;
  $('durationOut').textContent = $('duration').value;
  for (const r of document.querySelectorAll('input[type=range]')) r.style.setProperty('--fill', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
  document.body.classList.toggle('off', !$('enabled').checked);
};

chrome.storage.sync.get(DEFAULTS, (s) => {
  $('enabled').checked = s.enabled;
  $('sensitivity').value = s.sensitivity;
  $('duration').value = s.duration;
  (document.querySelector(`input[name=direction][value="${s.direction}"]`) || document.querySelector('input[name=direction][value=right]')).checked = true;
  show();
});

document.addEventListener('input', show);
document.addEventListener('change', () =>
  chrome.storage.sync.set({
    enabled: $('enabled').checked,
    sensitivity: +$('sensitivity').value,
    duration: +$('duration').value,
    direction: direction(),
  })
);

$('snap').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'snap' });
    const animates = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => window.close(), animates ? 1100 : 0); // let the label vanish into the point first
  } catch {
    $('msg').textContent = 'Open your Meet, Teams or Zoom tab first.';
  }
});

chrome.commands.getAll((cmds) => {
  const c = cmds.find((c) => c.name === 'snap');
  if (c && c.shortcut) $('key').textContent = c.shortcut;
});
