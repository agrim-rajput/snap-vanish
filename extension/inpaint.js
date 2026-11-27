// Worker: AI fill of the room spots the camera has never seen, fully local.
// Primary: Big-LaMa (Apache-2.0, int4/int8) on WebGPU, run on a crop around the hole at 512×512 for detail.
// Fallback without WebGPU: MI-GAN on WASM over the whole frame with a blocky hole (it ghosts on crops).
import * as ort from './vendor/ort.webgpu.min.mjs';
import { holeCrop, dilate, blockify } from './fill-geometry.js';

const url = (p) => new URL(p, location.href).href;
ort.env.wasm.wasmPaths = url('vendor/');
ort.env.wasm.numThreads = 1; // extension frames inside web pages aren't cross-origin isolated, so no threads

const S = 512;
const models = (async () => {
  try {
    if (navigator.gpu && (await navigator.gpu.requestAdapter())) {
      const lama = await ort.InferenceSession.create(url('models/lama.onnx'), { executionProviders: ['webgpu'], extra: { session: { disable_quant_qdq: '1' } } });
      console.info('[Snap Vanish] room fill: LaMa on WebGPU');
      return { lama };
    }
  } catch (err) {
    console.warn('[Snap Vanish] LaMa unavailable, using MI-GAN', err);
  }
  console.info('[Snap Vanish] room fill: MI-GAN on WASM');
  return { migan: await ort.InferenceSession.create(url('models/migan.onnx'), { executionProviders: ['wasm'] }) };
})();

function pixels(src, sx, sy, sw, sh, dw, dh) {
  const c = new OffscreenCanvas(dw, dh), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
  return x.getImageData(0, 0, dw, dh).data;
}

async function runLama(lama, px, hole) {
  const n = S * S, image = new Float32Array(3 * n), mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    mask[i] = hole[i];
    if (!hole[i]) { image[i] = px[i * 4] / 255; image[n + i] = px[i * 4 + 1] / 255; image[2 * n + i] = px[i * 4 + 2] / 255; } // holes stay 0
  }
  const { output } = await lama.run({ image: new ort.Tensor('float32', image, [1, 3, S, S]), mask: new ort.Tensor('float32', mask, [1, 1, S, S]) });
  const o = output.data, out = new ImageData(S, S); // output is already 0..255
  for (let i = 0; i < n; i++) { out.data[i * 4] = o[i]; out.data[i * 4 + 1] = o[n + i]; out.data[i * 4 + 2] = o[2 * n + i]; out.data[i * 4 + 3] = 255; }
  return out;
}

async function runMigan(migan, px, hole, w, h) {
  const n = w * h, image = new Uint8Array(3 * n), mask = new Uint8Array(n); // MI-GAN mask: 255 = keep, 0 = fill
  for (let i = 0; i < n; i++) if (!hole[i]) { mask[i] = 255; image[i] = px[i * 4]; image[n + i] = px[i * 4 + 1]; image[2 * n + i] = px[i * 4 + 2]; }
  const { result } = await migan.run({ image: new ort.Tensor('uint8', image, [1, 3, h, w]), mask: new ort.Tensor('uint8', mask, [1, 1, h, w]) });
  const o = result.data, out = new ImageData(w, h);
  for (let i = 0; i < n; i++) { out.data[i * 4] = o[i]; out.data[i * 4 + 1] = o[n + i]; out.data[i * 4 + 2] = o[2 * n + i]; out.data[i * 4 + 3] = 255; }
  return out;
}

// In: { bmp } full-resolution room, alpha 0 = never seen. Out: { bmp, rect } with rect in 0..1 frame units, or null.
onmessage = async ({ data: { bmp } }) => {
  try {
    const W = bmp.width, H = bmp.height;
    const full = pixels(bmp, 0, 0, W, H, W, H);
    const seen = (i) => full[i * 4 + 3] >= 250;
    const crop = holeCrop(seen, W, H);
    if (!crop) { bmp.close(); return postMessage(null); }
    const m = await models;
    let out, rect;
    if (m.lama) {
      const px = pixels(bmp, crop.x, crop.y, crop.w, crop.h, S, S);
      let hole = new Uint8Array(S * S);
      for (let i = 0; i < S * S; i++) hole[i] = px[i * 4 + 3] < 250 ? 1 : 0;
      hole = dilate(hole, S, S, 3); // LaMa: soft edges must count as hole or it smears your outline in
      out = await runLama(m.lama, px, hole);
      rect = [crop.x / W, crop.y / H, crop.w / W, crop.h / H];
    } else {
      const w = 512, h = Math.round((512 * H) / W), px = pixels(bmp, 0, 0, W, H, w, h);
      let hole = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) hole[i] = px[i * 4 + 3] < 250 ? 1 : 0;
      hole = blockify(hole, w, h, 32);
      out = await runMigan(m.migan, px, hole, w, h);
      rect = [0, 0, 1, 1];
    }
    bmp.close();
    const img = await createImageBitmap(out);
    postMessage({ bmp: img, rect }, [img]);
  } catch (err) {
    console.warn('[Snap Vanish] room fill failed', err);
    postMessage(null);
  }
};
