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
// A frosted HUD in a shadow root, so the meeting page's CSS can't restyle it.
const HUD_CSS = `
  :host { all: initial; }
  .hud { position: fixed; left: 50%; bottom: 24px; z-index: 2147483647; display: flex; align-items: center; gap: 12px;
    width: min(380px, calc(100vw - 32px)); padding: 12px 12px 12px 14px; border-radius: 18px; color: #f5f5f7;
    font: 13px/1.38 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased; background: rgba(30, 30, 32, 0.72); backdrop-filter: blur(24px) saturate(180%);
    border: 0.5px solid rgba(255, 255, 255, 0.14); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08);
    transform: translate(-50%, 0) scale(1); opacity: 1; transition: transform 400ms cubic-bezier(.2, .9, .3, 1), opacity 250ms ease; }
  .hud.enter, .hud.leave { transform: translate(-50%, 16px) scale(0.96); opacity: 0; }
  .ring { flex: none; width: 34px; height: 34px; }
  .ring circle { fill: none; stroke-width: 3.5; }
  .ring .track { stroke: rgba(255, 255, 255, 0.16); }
  .ring .bar { stroke: #6e6cff; stroke-linecap: round; transform: rotate(-90deg); transform-origin: center; transition: stroke-dashoffset 600ms ease; }
  .text { flex: 1; min-width: 0; }
  .title { font-weight: 600; letter-spacing: -0.01em; }
  .sub { color: rgba(235, 235, 245, 0.62); font-size: 12px; }
  button { flex: none; width: 26px; height: 26px; border: 0; border-radius: 50%; cursor: pointer; color: rgba(235, 235, 245, 0.7);
    background: rgba(255, 255, 255, 0.1); font: 600 14px/1 system-ui, sans-serif; transition: transform 100ms ease-out, background-color 100ms ease-out; }
  button:active { transform: scale(0.92); background: rgba(255, 255, 255, 0.18); }
  button:focus-visible { outline: 2px solid #6e6cff; outline-offset: 2px; }
  @media (prefers-reduced-transparency: reduce) { .hud { background: #1e1e20; backdrop-filter: none; } }
  @media (prefers-reduced-motion: reduce) { .hud, .ring .bar { transition: opacity 200ms ease; } .hud.enter, .hud.leave { transform: translate(-50%, 0); } }
`;
const CIRC = 2 * Math.PI * 14;
let hud = null, toastDone = false;
function showCoverage(v) {
  if (toastDone) return;
  if (v >= 0.97) return hideHud();
  if (!hud) {
    // Plain DOM calls (no innerHTML): Meet enforces Trusted Types.
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const box = el('div', 'hud enter'), ring = svg('svg', { class: 'ring', viewBox: '0 0 34 34', 'aria-hidden': 'true' });
    const bar = svg('circle', { class: 'bar', cx: 17, cy: 17, r: 14, 'stroke-dasharray': CIRC, 'stroke-dashoffset': CIRC });
    ring.append(svg('circle', { class: 'track', cx: 17, cy: 17, r: 14 }), bar);
    const pct = el('span', '', '0%'), sub = el('div', 'sub', 'Snap Vanish is learning the room behind you · ');
    sub.append(pct);
    const text = el('div', 'text');
    text.append(el('div', 'title', 'Lean out of the camera for 3 seconds'), sub);
    const close = el('button', '', '✕');
    close.setAttribute('aria-label', 'Dismiss');
    close.onclick = () => { toastDone = true; hideHud(); };
    box.setAttribute('role', 'status');
    box.append(ring, text, close);
    root.append(el('style', '', HUD_CSS), box);
    hud = { host, box, bar, pct };
    setTimeout(() => { toastDone = true; hideHud(); }, 60000);
    document.documentElement.appendChild(host);
    requestAnimationFrame(() => requestAnimationFrame(() => hud && hud.box.classList.remove('enter')));
  }
  hud.bar.style.strokeDashoffset = String(CIRC * (1 - v));
  hud.pct.textContent = `${Math.round(v * 100)}%`;
}
function hideHud() {
  if (!hud) return;
  const { host, box } = hud;
  hud = null;
  box.classList.add('leave');
  setTimeout(() => host.remove(), 400);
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
