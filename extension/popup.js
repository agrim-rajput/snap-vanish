const DEFAULTS = { enabled: true, sensitivity: 5, duration: 3, direction: 'right' };
const $ = (id) => document.getElementById(id);
const show = () => {
  $('sensitivityOut').textContent = $('sensitivity').value;
  $('durationOut').textContent = $('duration').value;
};

chrome.storage.sync.get(DEFAULTS, (s) => {
  $('enabled').checked = s.enabled;
  $('sensitivity').value = s.sensitivity;
  $('duration').value = s.duration;
  $('direction').value = s.direction;
  show();
});

document.addEventListener('input', show);
document.addEventListener('change', () =>
  chrome.storage.sync.set({
    enabled: $('enabled').checked,
    sensitivity: +$('sensitivity').value,
    duration: +$('duration').value,
    direction: $('direction').value,
  })
);

$('snap').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'snap' });
    window.close();
  } catch {
    $('msg').textContent = 'Open your Meet, Teams or Zoom tab first.';
  }
});

chrome.commands.getAll((cmds) => {
  const c = cmds.find((c) => c.name === 'snap');
  if (c && c.shortcut) $('key').textContent = c.shortcut;
});
