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

// "Lean out" prompt: a drafting-sheet card shown until the room is fully learned, dismissed, or 60 s pass.
// A wireframe room draws itself edge by edge as more of the room is learned. Lives in a shadow root so
// the meeting page's CSS can't restyle it; built with plain DOM calls because Meet enforces Trusted Types.
// Fonts are registered under unique names so they can't clash with the page's own.
const loadFonts = (() => {
  let done = false;
  return () => {
    if (done || !document.fonts || !window.FontFace) return;
    done = true;
    for (const [family, file] of [['SV Encode Sans', 'encode-sans-latin-600-normal.woff2'], ['SV Overpass Mono', 'overpass-mono-latin-600-normal.woff2']]) {
      const f = new FontFace(family, `url(${chrome.runtime.getURL('fonts/' + file)})`, { weight: '600' });
      f.load().then((ok) => document.fonts.add(ok), () => {}); // falls back to system fonts if blocked
    }
  };
})();
const HUD_CSS = `
  :host { all: initial; }
  .hud { position: fixed; left: 50%; bottom: 24px; z-index: 2147483647; display: grid; grid-template-columns: 64px 1fr auto; align-items: center; gap: 12px;
    width: min(420px, calc(100vw - 32px)); padding: 10px; color: #1f1f1f; background: #f1efe8; border: 1px solid #1f1f1f;
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.4); font: 600 13px/1.25 "SV Encode Sans", system-ui, sans-serif; -webkit-font-smoothing: antialiased;
    transform: translate(-50%, 0); opacity: 1; transition: transform 380ms cubic-bezier(.3, .7, .2, 1), opacity 260ms ease; }
  .hud.enter, .hud.leave { transform: translate(-50%, 0) perspective(600px) translateZ(-40px); opacity: 0; }
  .room { width: 64px; height: 44px; border: 1px solid #1f1f1f; background: rgba(255, 255, 255, 0.5); }
  .room svg { width: 100%; height: 100%; display: block; }
  .e { stroke: #1f1f1f; stroke-width: 1; fill: none; transition: opacity 300ms ease; }
  .e.todo { stroke-dasharray: 2 2; opacity: 0.3; }
  .k { font: 600 9px/1 "SV Overpass Mono", ui-monospace, "Cascadia Mono", Consolas, monospace; letter-spacing: 0.1em; text-transform: uppercase; color: #6b6a66; }
  .t { margin-top: 4px; }
  .bar { position: relative; height: 1px; margin-top: 7px; background: #1f1f1f; }
  .fill { position: absolute; left: 0; top: -0.5px; height: 2px; width: 0; background: #1f6fbf; transition: width 500ms ease; }
  .vp { position: absolute; left: 0; top: -4.5px; width: 9px; height: 9px; margin-left: -4.5px; border-radius: 50%; background: #f1efe8; box-shadow: 0 0 0 1.5px #1f6fbf; transition: left 500ms ease; }
  button { width: 28px; height: 28px; border: 1px solid #1f1f1f; background: #f1efe8; color: #1f1f1f; cursor: pointer; font: 600 11px/1 "SV Overpass Mono", ui-monospace, monospace; }
  button:active { background: #1f1f1f; color: #f1efe8; }
  button:focus-visible { outline: 2px solid #1f6fbf; outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .hud, .fill, .vp, .e { transition: opacity 200ms ease; } .hud.enter, .hud.leave { transform: translate(-50%, 0); } }
`;
// One-point room: the back wall (4 edges) plus the 4 edges running out to the frame's corners.
const ROOM_EDGES = ['M22 14 L42 14', 'M42 14 L42 28', 'M42 28 L22 28', 'M22 28 L22 14', 'M0 0 L22 14', 'M64 0 L42 14', 'M64 44 L42 28', 'M0 44 L22 28'];
let hud = null, toastDone = false;
function showCoverage(v) {
  if (toastDone) return;
  if (v >= 0.97) return hideHud();
  if (!hud) {
    loadFonts();
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const box = el('div', 'hud enter'), room = el('div', 'room'), drawing = svg('svg', { viewBox: '0 0 64 44', 'aria-hidden': 'true' });
    const edges = ROOM_EDGES.map((d) => svg('path', { class: 'e todo', d }));
    drawing.append(...edges);
    room.append(drawing);
    const label = el('div', 'k', 'Sheet 01 / Room · 0%'), bar = el('div', 'bar'), fill = el('i', 'fill'), vp = el('b', 'vp');
    bar.append(fill, vp);
    const text = el('div');
    text.append(label, el('div', 't', 'Lean out of the camera for 3 seconds'), bar);
    const close = el('button', '', '✕');
    close.setAttribute('aria-label', 'Dismiss');
    close.onclick = () => { toastDone = true; hideHud(); };
    box.setAttribute('role', 'status');
    box.append(room, text, close);
    root.append(el('style', '', HUD_CSS), box);
    hud = { host, box, edges, label, fill, vp };
    setTimeout(() => { toastDone = true; hideHud(); }, 60000);
    document.documentElement.appendChild(host);
    requestAnimationFrame(() => requestAnimationFrame(() => hud && hud.box.classList.remove('enter')));
  }
  const pct = Math.round(v * 100), learned = Math.round(v * ROOM_EDGES.length);
  hud.edges.forEach((e, i) => e.classList.toggle('todo', i >= learned));
  hud.label.textContent = `Sheet 01 / Room · ${pct}%`;
  hud.fill.style.width = hud.vp.style.left = `${pct}%`;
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
