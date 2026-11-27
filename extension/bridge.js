// Isolated-world bridge: settings + popup/shortcut messages -> page, and creates the local ML iframe.
const TAG = '__snapVanish';
const DEFAULTS = { enabled: true, sensitivity: 5, duration: 3, direction: 'right' };
const toPage = (type, extra) => window.postMessage({ [TAG]: true, from: 'ext', type, ...extra }, location.origin);
const sendSettings = () => chrome.storage.sync.get(DEFAULTS, (settings) => toPage('settings', { settings }));

sendSettings();
chrome.storage.onChanged.addListener(sendSettings);
chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m.type === 'snap') toPage('snap');
  reply(true);
});

// "Lean out" prompt: shown until the room is fully learned, dismissed, or 60 s have passed.
let toast = null, toastDone = false;
function showCoverage(v) {
  if (toastDone) return;
  if (v >= 0.97) { toast?.remove(); toast = null; return; }
  if (!toast) {
    toast = document.createElement('div');
    toast.setAttribute('role', 'status');
    toast.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;display:flex;gap:10px;align-items:center;max-width:360px;padding:10px 12px;border-radius:10px;background:#1d1d1f;color:#fff;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const text = document.createElement('span');
    const close = document.createElement('button');
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss');
    close.style.cssText = 'background:none;border:0;color:#fff;font-size:18px;cursor:pointer;padding:0 4px';
    const done = () => { toastDone = true; toast?.remove(); toast = null; };
    close.onclick = done;
    setTimeout(done, 60000);
    toast.append(text, close);
    document.documentElement.appendChild(toast);
  }
  toast.firstChild.textContent = `Snap Vanish: lean out of the camera for 3 seconds so it can learn the room behind you (${Math.round(v * 100)}% learned).`;
}

window.addEventListener('message', (e) => {
  const m = e.data;
  if (e.source !== window || !m || !m[TAG] || m.from !== 'page') return;
  if (m.type === 'ready') sendSettings();
  if (m.type === 'coverage') showCoverage(m.value);
  if (m.type === 'need-ml' && !document.getElementById('snap-vanish-ml')) {
    // Created from the isolated world so the page's CSP doesn't block the extension frame.
    const f = document.createElement('iframe');
    f.id = 'snap-vanish-ml';
    f.src = chrome.runtime.getURL('ml.html');
    f.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;border:0;pointer-events:none';
    (document.body || document.documentElement).appendChild(f);
  }
});
