// Concept D "Titan": twinkling stars and drifting flakes behind the UI. On Snap, the six gems light in
// sequence, then the button sheds dark film-style dust flakes that blow the way "Dust drifts" points.
// Works alongside the shared popup.js.
(() => {
  const sky = document.getElementById('sky'), fxc = document.getElementById('burst');
  const ctx = sky.getContext('2d'), fx = fxc.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIRS = { left: [-1, 0], up: [0, -1], down: [0, 1], right: [1, 0] };
  const dir = () => DIRS[document.querySelector('input[name=direction]:checked')?.value] || DIRS.right;
  const FLAKE = ['#4a3a30', '#5e4a3d', '#6b5444', '#8a6a50', '#a3866a', '#c2a688']; // film-dark ash, lifted a little so it reads on the dark sky
  let W = 0, H = 0;
  const fit = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = document.documentElement.scrollWidth; H = document.documentElement.scrollHeight;
    for (const c of [sky, fxc]) { c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; c.style.height = H + 'px'; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  };
  fit(); addEventListener('resize', fit);

  const stars = Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.1 + 0.2, p: Math.random() * 6.28, s: Math.random() * 0.03 + 0.01, warm: Math.random() < 0.2 }));
  const drift = Array.from({ length: 14 }, () => ({ x: Math.random() * W, y: Math.random() * H, w: Math.random() * 2 + 1, a: Math.random() * 6.28, v: Math.random() * 0.25 + 0.08 }));
  let flakes = [];

  // A flake is a small rotating sliver, dark with the odd ember edge, peeling off and curling away.
  function shed(el, n, speed) {
    const r = el.getBoundingClientRect(), [dx, dy] = dir();
    for (let i = 0; i < n; i++) {
      // Peel from the trailing side first, like the effect sweeping across.
      const along = Math.random();
      const sx = dx ? (dx > 0 ? r.left + r.width * along : r.right - r.width * along) : r.left + Math.random() * r.width;
      const sy = dy ? (dy > 0 ? r.top + r.height * along : r.bottom - r.height * along) : r.top + Math.random() * r.height;
      const s = speed * (0.35 + Math.random());
      flakes.push({ x: sx + scrollX, y: sy + scrollY, vx: dx * s + (Math.random() - 0.5) * 1.2, vy: dy * s + (Math.random() - 0.5) * 1.2 - 0.5,
        rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.25, w: Math.random() * 3 + 1.2, h: Math.random() * 1.8 + 0.8,
        life: 1, decay: 0.008 + Math.random() * 0.014, delay: Math.floor(along * 14), c: FLAKE[(Math.random() * FLAKE.length) | 0], ember: Math.random() < 0.28 });
    }
  }

  const snap = document.getElementById('snap');
  snap.addEventListener('pointerdown', () => {
    if (still) return;
    snap.classList.remove('charge'); void snap.offsetWidth; snap.classList.add('charge'); // restart the gem sequence
    setTimeout(() => shed(snap, 320, 2.6), 300); // dust follows the last gem
  });
  document.addEventListener('change', (e) => { if (!still && e.target.name === 'direction') shed(e.target.closest('label'), 36, 1.6); });

  function frame() {
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      s.p += s.s;
      ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(s.p));
      ctx.fillStyle = s.warm ? '#ffe2a8' : '#e6dcff';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
    }
    for (const d of drift) {
      d.x += d.v * 0.7; d.y -= d.v * 0.3; d.a += 0.01;
      if (d.x > W + 6) d.x = -6; if (d.y < -6) d.y = H + 6;
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a); ctx.globalAlpha = 0.35; ctx.fillStyle = '#7a6250'; ctx.fillRect(-d.w / 2, -0.6, d.w, 1.2); ctx.restore();
    }
    fx.clearRect(0, 0, W, H);
    flakes = flakes.filter((f) => f.life > 0);
    for (const f of flakes) {
      if (f.delay > 0) { f.delay--; continue; }
      f.x += f.vx; f.y += f.vy; f.vx *= 0.985; f.vy = f.vy * 0.985 - 0.012; f.rot += f.spin; f.life -= f.decay;
      fx.save(); fx.translate(f.x, f.y); fx.rotate(f.rot); fx.globalAlpha = Math.max(0, f.life);
      fx.fillStyle = f.c; fx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      if (f.ember && f.life > 0.4) { fx.fillStyle = '#f0894a'; fx.fillRect(-f.w / 2, -f.h / 2, f.w * 0.35, f.h); }
      fx.restore();
    }
    ctx.globalAlpha = fx.globalAlpha = 1;
    if (!still) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const sync = () => {
    const d = document.querySelector('input[name=direction]:checked');
    if (d) document.getElementById('dirOut').textContent = d.value;
    document.getElementById('state').textContent = document.getElementById('enabled').checked ? 'Ready when you snap' : 'Paused';
  };
  document.addEventListener('input', () => requestAnimationFrame(sync));
  setTimeout(sync, 0);
})();
