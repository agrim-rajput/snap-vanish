// Concept E "Vanishing Point": every interaction recedes along construction lines into a vanishing point.
// - Snap: lines run from the button's corners to the VP, the label is pulled along them and vanishes, then redraws.
// - Direction: a one-point-perspective figure; the VP moves to the chosen edge and the box re-projects toward it.
// - Values: data cells settle in from depth when they change.
// Works alongside the shared popup.js (which saves the settings).
(() => {
  const NS = 'http://www.w3.org/2000/svg', INK = '#1f1f1f', BLUE = '#1f6fbf';
  const $ = (id) => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dirNow = () => document.querySelector('input[name=direction]:checked')?.value || 'right';
  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent && parent.append(n); return n; };

  // Draw a line from a to b, optionally animating it in from a.
  function ray(svg, a, b, style, ms) {
    const l = el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], ...style }, svg);
    if (ms && !still) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      l.style.strokeDasharray = style['stroke-dasharray'] || `${len}`;
      if (!style['stroke-dasharray']) l.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.3,.7,.2,1)' });
      else l.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms });
    }
    return l;
  }
  const vpMarker = (svg, p, r = 5) => { el('circle', { cx: p[0], cy: p[1], r: r + 2, fill: '#f1efe8', stroke: BLUE, 'stroke-width': 1.5 }, svg); el('circle', { cx: p[0], cy: p[1], r: r - 1.5, fill: BLUE }, svg); };

  // ---------- Fig. 1: one-point perspective toward the chosen vanishing point ----------
  const fig = $('fig');
  function drawFig(animate) {
    const w = fig.clientWidth, h = fig.clientHeight, d = dirNow();
    fig.setAttribute('viewBox', `0 0 ${w} ${h}`);
    fig.replaceChildren();
    const vp = { right: [w - 16, h / 2], left: [16, h / 2], up: [w / 2, 16], down: [w / 2, h - 16] }[d];
    el('line', { x1: 0, y1: vp[1], x2: w, y2: vp[1], stroke: BLUE, 'stroke-width': 1, opacity: 0.8 }, fig); // horizon
    const s = 30, cx = w / 2 - (vp[0] - w / 2) * 0.35, cy = h / 2 + 4 - (vp[1] - h / 2) * 0.35;
    const front = [[cx - s / 2, cy - s / 2], [cx + s / 2, cy - s / 2], [cx + s / 2, cy + s / 2], [cx - s / 2, cy + s / 2]];
    const back = front.map(([x, y]) => [x + (vp[0] - x) * 0.4, y + (vp[1] - y) * 0.4]);
    for (const c of front) ray(fig, c, vp, { stroke: INK, 'stroke-width': 0.6, opacity: 0.35, 'stroke-dasharray': '2 3' }, animate && 260);
    const faces = (pts, sw) => pts.forEach((p, i) => ray(fig, p, pts[(i + 1) % 4], { stroke: INK, 'stroke-width': sw }, animate && 220));
    faces(back, 0.9);
    front.forEach((p, i) => ray(fig, p, back[i], { stroke: INK, 'stroke-width': 1.1 }, animate && 240));
    faces(front, 1.4);
    vpMarker(fig, vp);
    el('text', { x: vp[0] + (d === 'right' ? -10 : 10), y: vp[1] - 10, 'text-anchor': d === 'right' ? 'end' : 'start', fill: BLUE, 'font-family': 'Overpass Mono, monospace', 'font-size': 8.5, 'font-weight': 600, 'letter-spacing': '0.08em' }, fig).textContent = 'VP · ' + d.toUpperCase();
  }

  // ---------- Snap: the label is pulled into the vanishing point ----------
  const rays = $('rays'), snap = $('snap'), label = snap.querySelector('.label');
  function vanish() {
    if (still) return;
    const B = document.body.getBoundingClientRect(), b = snap.getBoundingClientRect(), d = dirNow();
    const r = { l: b.left - B.left, t: b.top - B.top, w: b.width, h: b.height };
    const vp = { right: [B.width - 6, r.t + r.h / 2], left: [6, r.t + r.h / 2], up: [r.l + r.w / 2, 6], down: [r.l + r.w / 2, B.height - 6] }[d];
    rays.replaceChildren();
    rays.setAttribute('viewBox', `0 0 ${B.width} ${B.height}`);
    const corners = [[r.l, r.t], [r.l + r.w, r.t], [r.l + r.w, r.t + r.h], [r.l, r.t + r.h]];
    for (const c of corners) ray(rays, c, vp, { stroke: INK, 'stroke-width': 0.8 }, 240);
    vpMarker(rays, vp, 6);
    if (d === 'right') $('vp1').classList.add('pulse');

    // A copy of the label recedes along the rays and shrinks into the point.
    const lb = label.getBoundingClientRect(), ghost = document.createElement('span');
    ghost.className = 'ghost'; ghost.textContent = label.textContent; ghost.style.color = getComputedStyle(label).color;
    ghost.style.left = lb.left - B.left + 'px'; ghost.style.top = lb.top - B.top + 'px';
    document.body.append(ghost);
    const gx = vp[0] - (lb.left - B.left + lb.width / 2), gy = vp[1] - (lb.top - B.top + lb.height / 2);
    label.style.opacity = 0;
    ghost.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1, filter: 'blur(0)' }, { transform: `translate(${gx}px, ${gy}px) scale(0.04)`, opacity: 0, filter: 'blur(1px)' }],
      { duration: 620, delay: 160, easing: 'cubic-bezier(.55,0,.8,.4)', fill: 'forwards' }).finished.then(() => ghost.remove());
    snap.animate([{ transform: 'none' }, { transform: 'perspective(500px) translateZ(-24px)' }, { transform: 'none' }], { duration: 700, easing: 'ease-in-out' });

    // Every line goes somewhere: then the label redraws and the rays fade.
    setTimeout(() => {
      label.animate([{ opacity: 0, letterSpacing: '0.5em' }, { opacity: 1, letterSpacing: '0.12em' }], { duration: 380, easing: 'ease-out' });
      label.style.opacity = '';
      rays.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).finished.then(() => { rays.replaceChildren(); rays.getAnimations().forEach((a) => a.cancel()); });
      $('vp1').classList.remove('pulse');
    }, 900);
  }
  snap.addEventListener('pointerdown', vanish);

  // ---------- Data cells settle in from depth ----------
  const flick = (n) => { if (still) return; n.classList.remove('flick'); void n.offsetWidth; n.classList.add('flick'); };
  function cells(changed) {
    const sens = String($('sensitivity').value).padStart(2, '0'), time = (+$('duration').value).toFixed(1) + ' S', vp = dirNow().toUpperCase();
    for (const [id, v] of [['cSens', sens], ['cTime', time], ['cVp', vp]]) { const n = $(id); if (n.textContent !== v) { n.textContent = v; changed && flick(n); } }
  }
  document.addEventListener('input', () => requestAnimationFrame(() => cells(true)));
  document.addEventListener('change', (e) => { if (e.target.name === 'direction') drawFig(true); });

  setTimeout(() => { cells(false); drawFig(false); }, 0);
  addEventListener('resize', () => drawFig(false));
})();
