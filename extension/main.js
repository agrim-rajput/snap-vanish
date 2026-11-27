// Page (MAIN world): swaps the camera track the meeting gets for a processed one, and mutes the mic on vanish.
(() => {
  if (window.__snapVanishLoaded || !window.MediaDevices || !window.MediaStreamTrackProcessor) return;
  window.__snapVanishLoaded = true;

  const TAG = '__snapVanish';
  const ML_W = 512, DUST_W = 480;
  const ASH = [92, 78, 66]; // dust tint
  const DIRS = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };

  let settings = { enabled: true, sensitivity: 5, duration: 3, direction: 'right' };
  let state = 'visible'; // visible | vanishing | vanished | appearing
  let anim = null, animId = 0, vanishId = 0;
  let mlLive = false, mlAskedAt = 0, pending = false, sentAt = 0, mlReady = false;
  let inpaintBusy = false;
  const detector = new SnapVanishDetector();
  const pipes = new Set();
  let active = null;
  const outAudio = new Set();
  let mutedByUs = [];

  const toExt = (type, extra) => window.postMessage({ [TAG]: true, from: 'page', type, ...extra }, location.origin);
  const mlFrame = () => document.getElementById('snap-vanish-ml');

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m) return;
    if (m.__snapVanishML) {
      const f = mlFrame();
      if (!f || e.source !== f.contentWindow) return;
      if (m.__snapVanishML === 'ready') mlLive = true;
      else if (m.__snapVanishML === 'inpainted') { inpaintBusy = false; if (m.bmp) active ? active.onInpaint(m.bmp, m.rect) : m.bmp.close(); }
      else if (m.__snapVanishML === 'mask') active?.onResult(m);
      else { pending = false; active?.onResult(m); } // hand landmarks for the frame we sent
      return;
    }
    if (e.source !== window || !m[TAG] || m.from !== 'ext') return;
    if (m.type === 'settings') {
      settings = m.settings;
      detector.sensitivity = settings.sensitivity;
      if (!settings.enabled && state !== 'visible') { state = 'visible'; anim = null; setMuted(false); pipes.forEach((p) => p.lock(false)); }
    } else if (m.type === 'snap' && settings.enabled) toggle();
  });
  toExt('ready');

  function toggle() {
    if (!active || !mlReady || (state !== 'visible' && state !== 'vanished')) return;
    const appearing = state === 'vanished';
    state = appearing ? 'appearing' : 'vanishing';
    if (!appearing) {
      vanishId++;
      setMuted(true);
      pipes.forEach((p) => p.lock(true)); // stop auto-exposure from re-brightening the room once you're gone
    }
    anim = { id: ++animId, start: performance.now(), appearing, dur: settings.duration, dir: DIRS[settings.direction] || DIRS.right };
  }

  function tick(t) {
    if (!anim || (t - anim.start) / 1000 < anim.dur) return;
    const { appearing } = anim;
    anim = null;
    state = appearing ? 'visible' : 'vanished';
    if (appearing) { setMuted(false); pipes.forEach((p) => p.lock(false)); }
  }

  // Only re-enable tracks we muted, so a mute the user set in the meeting app stays.
  function setMuted(mute) {
    if (mute) {
      mutedByUs = [...outAudio].filter((t) => t.enabled && t.readyState === 'live');
      mutedByUs.forEach((t) => (t.enabled = false));
    } else {
      mutedByUs.forEach((t) => (t.enabled = true));
      mutedByUs = [];
    }
  }

  // Lock exposure / white balance / focus at their current values (if the webcam supports it), or release them.
  async function setCameraLock(cam, lock) {
    if (cam.readyState !== 'live' || !cam.getCapabilities) return;
    const caps = cam.getCapabilities(), now = cam.getSettings(), base = cam.getConstraints();
    const keep = (extra) => cam.applyConstraints({ ...base, advanced: [...(base.advanced || []), extra] }); // keep the app's resolution etc.
    for (const [mode, value] of [['exposureMode', 'exposureTime'], ['whiteBalanceMode', 'colorTemperature'], ['focusMode', 'focusDistance']]) {
      const want = lock ? 'manual' : 'continuous';
      if (!caps[mode] || !caps[mode].includes(want)) continue;
      try {
        await keep({ [mode]: want });
        if (lock && now[value] != null) await keep({ [mode]: want, [value]: now[value] }); // separate call: some drivers ignore it combined
      } catch (err) {
        console.debug('[Snap Vanish] camera lock not applied', mode, err);
      }
    }
  }

  // ---- audio: clone of the mic, high-passed, used only to confirm the snap click ----
  let actx, analyser, abuf;
  function tapAudio(track) {
    outAudio.add(track);
    if (state === 'vanishing' || state === 'vanished') { track.enabled = false; mutedByUs.push(track); }
    const tap = track.clone(); // stays on while the meeting's track is muted, so a snap can bring you back
    const stop = track.stop.bind(track);
    track.stop = () => { stop(); tap.stop(); outAudio.delete(track); };
    try {
      if (!actx) {
        actx = new AudioContext();
        analyser = new AnalyserNode(actx, { fftSize: 2048 });
        abuf = new Float32Array(analyser.fftSize);
        addEventListener('pointerdown', () => actx.state === 'suspended' && actx.resume(), true);
      }
      actx.createMediaStreamSource(new MediaStream([tap]))
        .connect(new BiquadFilterNode(actx, { type: 'highpass', frequency: 2000 }))
        .connect(analyser);
    } catch (err) {
      console.warn('[Snap Vanish] audio tap failed', err);
    }
  }

  function pollAudio(t) {
    detector.requireAudio = !!analyser && actx.state === 'running' && outAudio.size > 0;
    if (!detector.requireAudio) return;
    analyser.getFloatTimeDomainData(abuf);
    let peak = 0, sum = 0;
    for (const v of abuf) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
    detector.audio(t, peak, Math.sqrt(sum / abuf.length));
  }

  // ---- getUserMedia hook ----
  const gum = MediaDevices.prototype.getUserMedia;
  MediaDevices.prototype.getUserMedia = async function (constraints) {
    const stream = await gum.call(this, constraints);
    try {
      stream.getAudioTracks().forEach(tapAudio);
      for (const cam of stream.getVideoTracks()) {
        const out = makePipe(cam);
        stream.removeTrack(cam);
        stream.addTrack(out);
      }
    } catch (err) {
      console.warn('[Snap Vanish] could not wrap camera, passing it through', err);
    }
    return stream;
  };

  const canvas2d = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true })]; };

  function makePipe(cam) {
    const canvas = document.createElement('canvas');
    const comp = new SnapVanishCompositor(canvas); // throws without WebGL2 -> camera passes through untouched
    const out = canvas.captureStream(0).getVideoTracks()[0];
    let locked = false;
    const lock = (on) => { if (on !== locked) { locked = on; setCameraLock(cam, on); } };
    const outStop = out.stop.bind(out);
    out.stop = () => { outStop(); (locked ? setCameraLock(cam, false) : Promise.resolve()).finally(() => cam.stop()); };
    out.getSettings = () => cam.getSettings();
    out.getCapabilities = () => cam.getCapabilities();
    out.getConstraints = () => cam.getConstraints();
    out.applyConstraints = (c) => cam.applyConstraints(c);
    Object.defineProperty(out, 'label', { get: () => cam.label });

    let W = 0, H = 0, ml, mlx, dust, dx, dustImg, maskSrc, msx, maskImg;
    let haveMask = false, maskAt = 0, warned = false, snapId = 0;
    let parts = null, partsId = 0;
    let checkAt = 0, hole = 1, genHole = -1, inpaintAt = -1e9;

    function resize(w, h) {
      W = w; H = h;
      [ml, mlx] = canvas2d(ML_W, Math.round((ML_W * h) / w));
      comp.resize(w, h, ml.width, ml.height);
      [dust, dx] = canvas2d(DUST_W, Math.round((DUST_W * h) / w));
      dustImg = dx.createImageData(dust.width, dust.height);
      detector.aspect = w / h;
      haveMask = false; snapId = 0; genHole = -1;
    }

    function sendML(frame, t) {
      const f = mlFrame();
      if (!f) {
        mlLive = false;
        if (t - mlAskedAt > 1000) { mlAskedAt = t; toExt('need-ml'); }
        return;
      }
      if (!mlLive || pending) return;
      mlx.drawImage(frame, 0, 0, ml.width, ml.height);
      const bmp = ml.transferToImageBitmap();
      pending = true; sentAt = t;
      f.contentWindow.postMessage({ __snapVanishML: 'frame', bmp }, '*', [bmp]);
    }

    function onResult(m) {
      if (!W) return;
      if (m.hands && detector.video(sentAt, m.hands) && settings.enabled) toggle();
      if (!m.mask) return;
      const { w, h, data, model } = m.mask;
      comp.setCoverMargin(model && model.startsWith('longpipe') ? 0.018 : 0.025); // Longpipe hugs hair tighter
      comp.setMask(w, h, data);
      if (!maskSrc || maskSrc.width !== w || maskSrc.height !== h) { [maskSrc, msx] = canvas2d(w, h); maskImg = new ImageData(w, h); }
      for (let i = 0; i < data.length; i++) maskImg.data[i * 4 + 3] = data[i];
      msx.putImageData(maskImg, 0, 0); // kept for the dust cutout
      if (!haveMask) maskAt = performance.now();
      haveMask = mlReady = true;
    }

    // How much of the room has been seen; ask the AI to fill the rest when that changes.
    function housekeeping(t, force) {
      if (!force && (t - checkAt < 2000 || t - maskAt < 3000)) return;
      checkAt = t;
      const px = comp.readPlate(64, 36);
      let holes = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] === 0) holes++;
      hole = holes / (64 * 36);
      toExt('coverage', { value: 1 - hole });
      const stale = genHole < 0 || Math.abs(hole - genHole) > 0.01;
      if (stale && hole > 0.002 && hole < 0.9 && !inpaintBusy && mlLive && (force || t - inpaintAt > 10000)) requestInpaint(t);
    }

    function requestInpaint(t) {
      const f = mlFrame();
      if (!f) return;
      inpaintBusy = true; inpaintAt = t; genHole = hole;
      // Full-resolution room (alpha 0 = never seen); the worker crops around the hole for detail.
      createImageBitmap(new ImageData(comp.readPlate(W, H), W, H)).then(
        (bmp) => f.contentWindow.postMessage({ __snapVanishML: 'inpaint', bmp }, '*', [bmp]),
        () => (inpaintBusy = false)
      );
    }

    function onInpaint(bmp, rect) {
      if (W) comp.setGen(bmp, rect);
      bmp.close();
    }

    function buildParts(frame) {
      const dw = dust.width, dh = dust.height;
      dx.globalCompositeOperation = 'copy';
      dx.drawImage(frame, 0, 0, dw, dh);
      dx.globalCompositeOperation = 'destination-in';
      dx.drawImage(maskSrc, 0, 0, dw, dh);
      dx.globalCompositeOperation = 'source-over';
      const d = dx.getImageData(0, 0, dw, dh).data;
      const idx = [];
      for (let i = 0; i < dw * dh; i++) if (d[i * 4 + 3] > 60) idx.push(i);
      const n = idx.length, [ux, uy] = anim.dir, dur = anim.dur;
      const P = { n, x: new Float32Array(n), y: new Float32Array(n), col: new Uint8Array(n * 3), delay: new Float32Array(n), life: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), seed: new Float32Array(n) };
      let lo = Infinity, hi = -Infinity;
      for (const i of idx) { const p = (i % dw) * ux + ((i / dw) | 0) * uy; lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
      idx.forEach((i, k) => {
        const x = i % dw, y = (i / dw) | 0;
        P.x[k] = x; P.y[k] = y;
        P.col[k * 3] = d[i * 4]; P.col[k * 3 + 1] = d[i * 4 + 1]; P.col[k * 3 + 2] = d[i * 4 + 2];
        const along = (x * ux + y * uy - lo) / (hi - lo || 1); // downwind side crumbles first
        const patch = hash(x >> 3, y >> 3) * 0.8 + Math.random() * 0.2; // patchy, not a clean wipe
        P.delay[k] = ((1 - along) * 0.65 + patch * 0.35) * 0.6 * dur;
        P.life[k] = 0.4 * dur * (0.6 + 0.4 * Math.random());
        const speed = 40 + Math.random() * 110;
        P.vx[k] = ux * speed + (Math.random() - 0.5) * 40;
        P.vy[k] = uy * speed + (Math.random() - 0.5) * 40 - 15;
        P.seed[k] = Math.random() * 6.28;
      });
      return P;
    }

    function drawDust(frame, t) {
      if (partsId !== anim.id) { parts = buildParts(frame); partsId = anim.id; }
      let e = (t - anim.start) / 1000;
      if (anim.appearing) e = anim.dur - e; // same animation played backwards
      const [ux, uy] = anim.dir, dw = dust.width, dh = dust.height, buf = dustImg.data, P = parts;
      buf.fill(0);
      for (let k = 0; k < P.n; k++) {
        const age = e - P.delay[k];
        let x = P.x[k], y = P.y[k], a = 255, mix = 0;
        if (age > 0) {
          if (age > P.life[k]) continue;
          const f = age / P.life[k];
          x += P.vx[k] * age + ux * 90 * age * age + Math.sin(age * 7 + P.seed[k]) * 3;
          y += P.vy[k] * age + uy * 90 * age * age - 25 * age * age + Math.cos(age * 5 + P.seed[k]) * 3;
          a = 255 * (1 - f);
          mix = Math.min(1, f * 2.5);
        }
        const xi = x | 0, yi = y | 0;
        if (xi < 0 || yi < 0 || xi >= dw || yi >= dh) continue;
        const j = (yi * dw + xi) * 4;
        buf[j] = P.col[k * 3] + (ASH[0] - P.col[k * 3]) * mix;
        buf[j + 1] = P.col[k * 3 + 1] + (ASH[1] - P.col[k * 3 + 1]) * mix;
        buf[j + 2] = P.col[k * 3 + 2] + (ASH[2] - P.col[k * 3 + 2]) * mix;
        buf[j + 3] = a;
      }
      dx.putImageData(dustImg, 0, 0);
      return dust;
    }

    function render(frame) {
      if (frame.displayWidth !== W || frame.displayHeight !== H) resize(frame.displayWidth, frame.displayHeight);
      const t = performance.now(), on = settings.enabled;
      if (on && p === active) { pollAudio(t); sendML(frame, t); }
      const vanished = on && state !== 'visible' && haveMask;
      if (vanished && snapId !== vanishId) {
        comp.snapshot(); // freeze the room as it looked at the snap: the reference for light matching
        snapId = vanishId;
        if (p === active) housekeeping(t, true);
      }
      const showDust = vanished && anim && maskSrc ? drawDust(frame, t) : null;
      comp.render(frame, { learn: on && haveMask, vanished, dust: showDust });
      if (on && haveMask && p === active && state === 'visible') housekeeping(t, false);
      tick(t);
    }

    const p = { onResult, onInpaint, lock };
    pipes.add(p);
    active = p;

    const reader = new MediaStreamTrackProcessor({ track: cam }).readable.getReader();
    (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        try { render(value); } catch (err) { if (!warned) { warned = true; console.warn('[Snap Vanish] render error', err); } }
        finally { value.close(); }
        out.requestFrame();
      }
      pipes.delete(p);
      if (active === p) active = [...pipes].pop() || null;
      outStop();
    })();
    return out;
  }
})();
