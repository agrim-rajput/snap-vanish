// Runs inside the extension's hidden iframe: hand tracking + person mask, fully local.
// Person mask: Longpipe (MIT) on WebGPU, medium tier if this machine runs it under 25 ms, else small;
// MediaPipe selfie segmenter when WebGPU is missing or Longpipe misbehaves.
import { HandLandmarker, ImageSegmenter } from './vendor/vision_bundle.mjs';
import * as ort from './vendor/ort.webgpu.min.mjs';

const url = (p) => new URL(p, location.href).href;
const fileset = { wasmLoaderPath: url('vendor/vision_wasm_internal.js'), wasmBinaryPath: url('vendor/vision_wasm_internal.wasm') };
ort.env.wasm.wasmPaths = url('vendor/');
ort.env.wasm.numThreads = 1; // an extension frame inside a web page can't be cross-origin isolated

async function create(Task, model, extra) {
  for (const delegate of ['GPU', 'CPU']) {
    try {
      return await Task.createFromOptions(fileset, { baseOptions: { modelAssetPath: url(model), delegate }, runningMode: 'VIDEO', ...extra });
    } catch (err) {
      if (delegate === 'CPU') throw err;
      console.warn('[Snap Vanish] GPU delegate failed, using CPU', err);
    }
  }
}

// Bilinear resample of a float [0,1] mask to w×h bytes.
function toBytes(src, sw, sh, w, h) {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, ((y + 0.5) * sh) / h - 0.5), y0 = Math.min(sh - 1, fy | 0), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, ((x + 0.5) * sw) / w - 0.5), x0 = Math.min(sw - 1, fx | 0), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const a = src[y0 * sw + x0] + (src[y0 * sw + x1] - src[y0 * sw + x0]) * tx;
      const b = src[y1 * sw + x0] + (src[y1 * sw + x1] - src[y1 * sw + x0]) * tx;
      out[y * w + x] = (a + (b - a) * ty) * 255;
    }
  }
  return out;
}

async function loadLongpipe() {
  try {
    if (!navigator.gpu || !(await navigator.gpu.requestAdapter())) return null;
    for (const [tier, W, H] of [['medium', 512, 320], ['small', 384, 224]]) {
      const s = await ort.InferenceSession.create(url(`models/longpipe_${tier}.onnx`), { executionProviders: ['webgpu'] });
      const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }), input = new Float32Array(3 * W * H), n = W * H;
      const run = async (img) => {
        x.drawImage(img, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        for (let i = 0; i < n; i++) { input[i] = d[i * 4] / 255; input[n + i] = d[i * 4 + 1] / 255; input[2 * n + i] = d[i * 4 + 2] / 255; }
        const out = await s.run({ rgb: new ort.Tensor('float32', input, [1, 3, H, W]) });
        return { data: out.alpha.data, w: W, h: H };
      };
      const times = [];
      for (let i = 0; i < 6; i++) { const t0 = performance.now(); await run(c); times.push(performance.now() - t0); }
      const ms = times.slice(2).sort((a, b) => a - b)[2];
      if (ms < 25 || tier === 'small') return { name: `longpipe-${tier}`, ms, run };
      await s.release();
    }
  } catch (err) {
    console.warn('[Snap Vanish] Longpipe unavailable, using MediaPipe', err);
  }
  return null;
}

const hands = await create(HandLandmarker, 'models/hand_landmarker.task', { numHands: 2 });
const mp = await create(ImageSegmenter, 'models/selfie_segmenter.tflite', { outputConfidenceMasks: true, outputCategoryMask: false });
const mediapipe = (bmp, t) => {
  const r = mp.segmentForVideo(bmp, t), cm = r.confidenceMasks[0]; // single channel = person confidence
  const m = { data: cm.getAsFloat32Array().slice(), w: cm.width, h: cm.height };
  r.close();
  return m;
};
let longpipe = await loadLongpipe();
let model = longpipe ? longpipe.name : 'mediapipe', frameNo = 0, emptyStrikes = 0;
console.info('[Snap Vanish] person mask:', model, longpipe ? `${longpipe.ms.toFixed(1)} ms` : '');
parent.postMessage({ __snapVanishML: 'ready', model }, '*');

// Generative fill runs in its own worker so hand tracking keeps going while it works.
const inpainter = new Worker('inpaint.js', { type: 'module' });
inpainter.onmessage = ({ data }) => parent.postMessage({ __snapVanishML: 'inpainted', bmp: data && data.bmp, rect: data && data.rect }, '*', data ? [data.bmp] : []);

const mean = (a) => { let s = 0; for (let i = 0; i < a.length; i += 7) s += a[i]; return (s * 7) / a.length; };

addEventListener('message', async (e) => {
  const m = e.data;
  if (e.source !== parent || !m) return;
  if (m.__snapVanishML === 'inpaint') return inpainter.postMessage({ bmp: m.bmp }, [m.bmp]);
  if (m.__snapVanishML !== 'frame') return;
  const { bmp } = m;
  const t = performance.now(), w = bmp.width, h = bmp.height;
  let landmarks = [];
  try {
    // Hands run on every frame (snaps are fast). The Longpipe mask runs on WebGPU in parallel and posts
    // whenever it's done; frames that arrive while it's busy only get hand tracking.
    if (longpipe && !maskBusy) {
      maskBusy = true;
      const job = longpipe.run(bmp); // copies the pixels synchronously, so bmp can be closed below
      const check = ++frameNo % 30 === 0 ? mediapipe(bmp, t) : null;
      job.then((src) => {
        // Safety net: WebGPU backends have been seen to return empty masks. Cross-check now and then.
        if (check) {
          emptyStrikes = mean(src.data) < 0.002 && mean(check.data) > 0.02 ? emptyStrikes + 1 : 0;
          if (emptyStrikes >= 3) { console.warn('[Snap Vanish] Longpipe returned empty masks, switching to MediaPipe'); longpipe = null; model = 'mediapipe'; src = check; }
        }
        postMask(src, w, h, performance.now() - t);
      }).catch((err) => console.warn('[Snap Vanish] mask failed', err)).finally(() => (maskBusy = false));
    } else if (!longpipe) {
      postMask(mediapipe(bmp, t), w, h, performance.now() - t);
    }
    landmarks = hands.detectForVideo(bmp, t).landmarks;
  } catch (err) {
    console.warn('[Snap Vanish] inference failed', err);
  } finally {
    bmp.close();
  }
  parent.postMessage({ __snapVanishML: 'result', hands: landmarks, ms: { hands: performance.now() - t } }, '*');
});

let maskBusy = false;
function postMask(src, w, h, ms) {
  const mask = { w, h, data: toBytes(src.data, src.w, src.h, w, h), model };
  parent.postMessage({ __snapVanishML: 'mask', mask, ms: { mask: ms } }, '*', [mask.data.buffer]);
}
