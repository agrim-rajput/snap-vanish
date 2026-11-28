// Concept C "Dust": drifting ash in the background, and the Snap button bursting into ember dust
// that blows the way the "Dust drift" setting points. Works alongside the shared popup.js.
(() => {
  const canvases = [document.getElementById('ash'), document.getElementById('burst')];
  const [ctx, fx] = canvases.map((c) => c.getContext('2d'));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIRS = { left: [-1, 0], up: [0, -1], down: [0, 1], right: [1, 0] };
  const dir = () => DIRS[document.querySelector('input[name=direction]:checked')?.value] || DIRS.right;
  let W = 0, H = 0, dpr = 1;
  const fit = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = document.documentElement.scrollWidth; H = document.documentElement.scrollHeight;
    for (const c of canvases) { c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; c.style.height = H + 'px'; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  };
  fit(); addEventListener('resize', fit);

  // Ambient ash: slow, sparse, flickering specks
  const ash = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + 0.3, v: Math.random() * 0.25 + 0.05, p: Math.random() * 6.28 }));
  let burst = [];

  function puff(el, n, speed) {
    const r = el.getBoundingClientRect(), [dx, dy] = dir();
    for (let i = 0; i < n; i++) {
      const s = speed * (0.4 + Math.random());
      burst.push({ x: r.left + Math.random() * r.width + scrollX, y: r.top + Math.random() * r.height + scrollY,
        vx: dx * s + (Math.random() - 0.5) * 1.6, vy: dy * s + (Math.random() - 0.5) * 1.6 - 0.4,
        life: 1, decay: 0.012 + Math.random() * 0.02, r: Math.random() * 1.8 + 0.6, hot: Math.random() < 0.55 });
    }
  }

  document.getElementById('snap').addEventListener('pointerdown', (e) => { if (!still) puff(e.currentTarget, 260, 3.2); });
  document.addEventListener('change', (e) => { if (!still && e.target.name === 'direction') puff(e.target.closest('label'), 40, 1.8); });

  function frame(t) {
    ctx.clearRect(0, 0, W, H);
    for (const a of ash) {
      a.x += a.v * 0.6; a.y -= a.v * 0.35; a.p += 0.02;
      if (a.x > W + 4) a.x = -4; if (a.y < -4) a.y = H + 4;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(a.p);
      ctx.fillStyle = '#cfc6bb'; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.283); ctx.fill();
    }
    fx.clearRect(0, 0, W, H);
    burst = burst.filter((b) => b.life > 0);
    for (const b of burst) {
      b.x += b.vx; b.y += b.vy; b.vx *= 0.985; b.vy = b.vy * 0.985 - 0.01; b.life -= b.decay;
      fx.globalAlpha = Math.max(0, b.life);
      fx.fillStyle = b.hot ? (b.life > 0.6 ? '#ffd19a' : '#f0894a') : '#9d958c';
      fx.beginPath(); fx.arc(b.x, b.y, b.r * (0.6 + b.life * 0.6), 0, 6.283); fx.fill();
    }
    ctx.globalAlpha = fx.globalAlpha = 1;
    if (!still) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Readouts the shared popup.js doesn't know about
  const sync = () => {
    const d = document.querySelector('input[name=direction]:checked');
    if (d) document.getElementById('dirOut').textContent = d.value;
    document.getElementById('state').textContent = document.getElementById('enabled').checked ? 'Ready to vanish' : 'Paused';
  };
  document.addEventListener('input', () => requestAnimationFrame(sync));
  setTimeout(sync, 0);
})();
