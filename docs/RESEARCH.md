# Snap Vanish: research and the best way to build it

Goal: snap with **either hand**, turn to dust that blows away, and leave a video in which you are **completely gone**. Only the real room should remain, with no blur, no transparency, no ghost and no smear. Everything runs locally in Chrome.

Research date: 27 Nov 2026. Sources are listed at the end of each section.

---

## 1. Summary

1. **This is a "diminished reality" problem, not an AI video-generation problem.** The camera is static and you sit in front of a real room. A *real* photo of the room (a clean plate) beats any generative model. The AI model should only paint the few pixels the camera has never seen, and only once.
2. **Realism comes from per-frame matching, not from a better mask.** A frozen plate gives itself away in three ways:
   - Brightness drift, because the camera's auto-exposure changes the moment you leave.
   - No sensor noise, because the plate is too clean.
   - Your shadow is left on the wall.

   All three are fixable with cheap GPU shaders.
3. **No public model detects a snap from video.** A snap's motion lasts about 7 ms, which falls between two 30 fps frames. The reliable design is a two-stage trigger:
   1. Your hand pose *arms* the detector.
   2. The snap's *click sound* fires it.
   3. The pose after the snap *confirms* it.
4. **Nobody ships this.** NVIDIA Broadcast, XSplit and Apple only blur or replace the background. Snap Lens Studio's "Disappearing Effects" uses real-time GAN inpainting, and Snap's own docs call it "more blurry". The realistic Snap lenses use a captured clean plate, which is the same approach recommended here.

---

## 2. Recommended pipeline

```
 ONBOARDING (once per call)
   lock exposure / white balance / focus if the camera allows
   "lean out of frame for 3 s"  -> real clean plate of the whole room

 EVERY FRAME (GPU)
   camera VideoFrame -> ML worker -> person mask (+ hands)
   plate model: ring-buffer median of pixels outside a dilated mask,
                stored exposure-normalised, with confidence + age maps

 ON SNAP
   high-quality mask (optional)  ->  dust particles from the cutout
   AI inpaint ONLY never-seen pixels, once  -> merged into plate (low confidence)

 WHILE VANISHED (GPU, every frame)
   replace-mask = dilated person + your cast shadow + feather band
   plate x per-tile gain field (matches live exposure/light)
         + matched sensor noise + matched softness
   Laplacian-pyramid seam blend into the live frame
   live camera everywhere else (so the room stays alive)
```

---

## 3. Snap detection (either hand)

**Why the current version will miss snaps:**
- A 30 fps camera rarely captures the release.
- Motion blur makes the hand landmarks drop out on exactly the snap frame.
- The audio comes from the meeting's *processed* mic track. Chrome's noise suppression and automatic gain control dull the click.

**Recommended design:**

| Stage | What | Details |
|---|---|---|
| Arm (vision) | Snap-ready pose held at least 2 of the last 4 frames, then armed for 600 ms | Thumb tip to middle tip < 0.35 × hand size. Middle finger bent. Wrist roughly still (rejects waving). Run on **every detected hand and ignore the handedness label**, because mirroring flips it. |
| Fire (audio) | Sharp onset in the **2.5–8 kHz** band while armed | AudioWorklet, 256-sample frames (about 5 ms). Spectral flux or high-frequency content, with an adaptive threshold (median + k·MAD over 1–2 s). Shape gates: rise under 2 ms, decay of −20 dB within 30–60 ms, single event, little energy at 100–1000 Hz (rejects speech plosives and desk thumps). |
| Confirm (vision) | Within 200 ms: thumb–middle gap open and middle finger folded into the palm, **or** a landmark dropout on that hand | Count the dropout as evidence of the snap, not as a failure. |
| Verify (optional) | YAMNet "Finger snapping" (AudioSet class 57) on a window around the onset | MediaPipe AudioClassifier with `categoryAllowlist`. Never trigger on it directly: it has about 1 s of latency and works at 16 kHz. |

**Settings that make a big difference:**
- Request the camera at **60 fps** (`frameRate: {ideal: 60}`). This halves the gap between frames and reduces blur.
- Set HandLandmarker `minTrackingConfidence` and `minHandPresenceConfidence` to about **0.3**, so blurred frames don't lose the hand.
- Open a **separate raw mic track** with `echoCancellation`, `noiseSuppression` and `autoGainControl` all false, and check the result with `getSettings()`.
  - Chrome removed its keyboard "transient suppressor" in August 2024.
  - It is untested whether Chrome lets this raw track coexist with Meet's processed track without changing Meet's settings. Test that first.
  - On macOS, the OS-level mic noise reduction may still be on.
- Add a 1 s refractory period and a "snap 3 times" calibration that sets the per-user audio threshold and hand-size baseline.
- Later upgrade: a tiny 1D-CNN over about 15 frames of landmarks with a "missing" flag per frame. It is optional, because the audio carries the actual event.

Sources: [snap physics, J R Soc Interface 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8596009) · [AudioSet Finger snapping](https://research.google.com/audioset/ontology/finger_snapping.html) · [YAMNet](https://github.com/tensorflow/models/blob/master/research/audioset/yamnet/README.md) · [MediaPipe AudioClassifier web](https://developers.google.com/edge/mediapipe/solutions/audio/audio_classifier/web_js) · [MediaPipe HandLandmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) · [WebRTC transient suppressor removal](https://webrtc.googlesource.com/src/+/90c430cda4c76bee95976b0d7f17eccb1c6585a7) · [Chrome hardware noise suppression](https://developer.chrome.com/blog/disabling-hardware-noise-suppression/) · [snap spectrogram](https://arxiv.org/pdf/2403.09321)

---

## 4. Separating you from the room (segmentation)

Because the person region is filled from a real plate, **over-covering is free**: a generous dilation never leaves hair or a halo behind. The mask must be *stable* and *never too small*. It doesn't need perfect hair alpha.

| Model | License | Notes | Verdict |
|---|---|---|---|
| **Longpipe** (2026) | MIT, official ONNX | EfficientNet-Lite with a high-res U-Net that refines edges at canvas resolution. Has an **optical-flow head for temporal stability**. Five size tiers (3.6–29 MB). WebGPU/WebGL2 SDK. No public FPS numbers. | **Benchmark first** for the live mask |
| MediaPipe selfie segmenter (landscape, multiclass) | Apache-2.0 | What Meet uses. 256×144, very fast. Meet gets clean edges from a **joint bilateral filter** and light-wrapping, not from the model. | **Fallback**, adding JBF/guided-filter upsampling in a shader and a motion-adaptive EMA |
| BiRefNet_lite fp16 WebGPU | MIT | Best open edges and hair. About 1–3 s per frame. Patched WebGPU exports exist; the stock export crashes. | **Optional, once at snap time** for the dust cutout |
| Robust Video Matting | **GPL-3.0** | Great temporal alpha, 35 ms at 720p on WebGPU on an M4, but WebGPU silently output empty masks in one report. | Avoid (license) |
| RMBG-1.4 / 2.0 | **Non-commercial** | | Avoid |
| MODNet | Mixed and unclear | No temporal model, so it flickers | Avoid |
| SAM 2 / EfficientTAM | Apache-2.0 | Masks are binary only, and the models are large | Not needed |
| BackgroundMattingV2 | MIT | Uses a clean plate, which we have. Too heavy for an integrated GPU at 720p | Idea only (plate-difference refinement at the boundary) |

**Mask recipe:**
1. Segment.
2. Joint-bilateral-upsample to full resolution, guided by the frame.
3. Temporal EMA, weighted by motion.
4. Dilate 15–30 px.
5. Add the cast shadow (see section 6).
6. Feather only the outer band.

Sources: [Google Meet web ML blog](https://research.google/blog/background-features-in-google-meet-powered-by-web-ml/) · [Longpipe](https://huggingface.co/Longpipe/longpipe) · [MediaPipe image segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter) · [RVM](https://github.com/PeterL1n/RobustVideoMatting) · [RVM WebGPU empty-mask report](https://dev.to/yue_shu_c621a4a637f22396f/what-to-time-when-benchmarking-in-browser-inference-after-webgpu-returned-empty-masks-3hk4) · [BiRefNet-lite WebGPU](https://huggingface.co/runes/birefnet-lite-webgpu) · [RMBG-2.0 license](https://huggingface.co/briaai/RMBG-2.0) · [BGMv2](https://github.com/PeterL1n/BackgroundMattingV2)

---

## 5. Rebuilding the room behind you

### 5.1 Clean plate (most of the realism)
- For each pixel, keep a small ring buffer (8–16 samples) taken only when the pixel is **outside the dilated mask**. Take the median, or a confidence-weighted mean with outlier rejection.
- **Store samples exposure-normalised.** Divide by the frame's per-channel gain, measured on stable background pixels, so samples from different exposures agree.
- Keep **confidence and age maps**. Only never-seen pixels go to the AI inpainter.
- **Onboarding room capture:** "lean out of frame for 3 seconds". This single step removes most of the never-seen region. Also collect samples whenever you shift in your seat.
- **Scene changes:** pixels *outside* the replacement area that differ from the plate for N frames (a door opening, someone walking past) update the plate quickly. Pixels *inside* the replacement area never do.

### 5.2 AI fill for never-seen pixels
| Model | License | Size | Speed | Verdict |
|---|---|---|---|---|
| **Big-LaMa int4/int8** (`lama_int4_int8_r4.onnx`) | Apache-2.0 | 37 MB, 512 px | About 0.9 s on WebGPU, 4.9 s on 8-thread WASM (M1 Pro, self-reported). Session creation takes 7–9 s. Needs onnxruntime-web ≥1.30 and `disable_quant_qdq`. | **Primary.** Fourier convolutions handle large holes and repeating structure (walls, shelves, chair slats) much better than MI-GAN. |
| MI-GAN (current build) | MIT on HF; some copies are tagged GPL. Check upstream. | 28 MB | 2.6 s on 1-thread WASM (measured here) | **Fallback** when WebGPU is unavailable |
| Big-LaMa fp32 | Apache-2.0 | 208 MB | Slower | No |
| SD / SDXL-turbo / FLUX fill / Moebius | Various | 1–5 GB | Seconds on a top GPU | No. Too big, and they *invent* objects, which hurts realism. |
| ProPainter, E2FGVI, DiffuEraser (video inpainting) | — | — | Minutes per clip on A100 GPUs | No. With a static camera, a fixed plate is temporally stable by construction. |

**How to run it:**
- Inpaint a padded **crop around the hole** at 512 px, not the whole frame, for more detail.
- Run it at snap time and again only when the hole changes. **Do not re-run on a timer**: re-inpainting is what causes flicker.
- Merge the result into the plate at low confidence, so real pixels overwrite it later.

Sources: [LaMa int4/int8 ONNX](https://huggingface.co/othytenk/lama-int4-int8) · [LaMa-ONNX fp32](https://huggingface.co/Carve/LaMa-ONNX) · [MI-GAN](https://github.com/Picsart-AI-Research/MI-GAN) · [MI-GAN + ORT WebGPU write-up](https://dev.to/martindelophy/removing-video-watermarks-entirely-in-the-browser-with-mi-gan-onnx-runtime-web-and-webgpu-1jdi) · [Snap ML Eraser / Disappearing Effects](https://developers.snap.com/lens-studio/4.55.1/references/templates/ml/ml_powered/ml-eraser-disappearing-effects) · [TU Delft diminished-reality thesis](https://repository.tudelft.nl/file/File_c11f944d-9318-400c-a9de-f19933facd05) · [ProPainter](https://raw.githubusercontent.com/sczhou/ProPainter/main/README.md) · [E2FGVI](https://github.com/MCG-NKU/E2FGVI)

---

## 6. Making the empty room indistinguishable from the live video

These are the steps that remove the blur, transparency and frozen look. All run per frame in a WebGL2 or WebGPU shader:

1. **Lock the camera first.**
   - Check `getCapabilities()`.
   - Call `applyConstraints({exposureMode:'manual'})`, then set `exposureTime` in a **separate** call. Do the same for `whiteBalanceMode` and `focusMode`.
   - Check the result with `getSettings()`.
   - Restore `continuous` when you stop, because the setting persists for the camera.
   - Many cheap webcams don't support this, which is why step 2 exists.
2. **Gain field.**
   - On visible background pixels, compute the live/plate ratio per colour channel on a coarse grid (about 32×18 tiles).
   - Spread it into the hole with pull-push diffusion.
   - Multiply the plate by it.
   - This tracks auto-exposure, white-balance drift and lamp or daylight changes, including gradients across the hole.
3. **Matched sensor noise.**
   - Estimate noise variance per intensity from the live-minus-plate residual on the background.
   - Add fresh, slightly correlated noise of that strength every frame.
   - Also match sharpness: soften the plate if the live frame is softer from compression or focus.
   - Without this, the plate looks "frozen" and gives itself away immediately.
4. **Remove your shadow.**
   - Near you, live pixels that are *darker* than the plate with similar colour (ratio below 1, chroma kept) are your cast shadow.
   - Add them to the replacement mask so the gain-corrected plate covers them.
   - No neural network is needed because we have the plate.
5. **Seam.**
   - Use a 2–3 level Laplacian-pyramid blend over a narrow band. Mipmap levels make this cheap on the GPU.
   - There is no visible feather and no transparency, because the plate is fully opaque inside the band.
6. **Chair.** Its visible parts stay live. The parts hidden behind you come from plate history, or from LaMa if never seen.

Sources: [Chrome Image Capture](https://developer.chrome.com/blog/imagecapture) · [mediacapture-image implementation status](https://github.com/w3c/mediacapture-image/blob/main/implementation-status.md) · [illumination compensation for background subtraction](https://research.tue.nl/en/publications/global-illumination-compensation-for-background-subtraction-using/) · [GPU membrane/Poisson solver](https://www.cg.tuwien.ac.at/research/publications/2009/jeschke-09-solver/jeschke-09-solver-paper.pdf)

---

## 7. The dust effect

**How the film did it (Weta):**
- A wave passes over the body, driven by two travelling mattes. The first marks where flakes *form*; the second marks where they *detach* and blow away.
- A glowing edge was tried and dropped because it read as teleporting.
- The dust is dark ash, not sparkles.

**Real-time recipe:**
1. At snap time, freeze your RGBA cutout as a texture (use the BiRefNet edges if available).
2. Use one noise field and two thresholds moving along the wind direction: a *flake* threshold at t and a *detach* threshold at t+Δ.
3. Between the two thresholds, darken the pixels, crack them with Voronoi noise and tint them toward ash.
4. Spawn one particle per 2×2 texel of the cutout (about 60k for a 720p person), plus finer dust children, for 150–300k in total.
5. **GPU simulation:**
   - Use a WebGPU compute shader, or WebGL2 ping-pong RGBA32F textures as the fallback.
   - Forces: curl noise (divergence-free swirl), wind, slight lift, drag, and size and opacity fading over each particle's life.
6. **Rendering:**
   - Draw point sprites or small rotated flake quads.
   - Use premultiplied alpha. Do not use additive blending, because the dust is dark.
   - Stretch the quads along velocity for motion blur.
   - Skip depth sorting.
7. Cap the particle count adaptively on integrated GPUs. 10M particles have been shown at 63 fps on a GTX 1060, and 25k at 60 fps on integrated graphics.
8. **Reappear:** play the same simulation backwards, using a fresh cutout of you taken from the raw camera.

Existing "Thanos snap" libraries (react-thanos-snap, vanish-effect and similar) use html2canvas or Canvas2D on DOM elements and are only useful for ideas. No WebGL or WebGPU video version exists, so this one has to be custom.

Sources: [VFX Voice – Weta on the snap](https://vfxvoice.com/how-the-avengers-super-powers-became-even-more-super/) · [Weta Infinity War article](https://www.wetafx.co.nz/articles/how-wetas-vfx-team-brought-the-most-epic-moments-of-avengers-infinity-war-to-life) · [Codrops dissolve + particles](https://tympanus.net/codrops/2025/02/17/implementing-a-dissolve-effect-with-shaders-and-particles-in-three-js/) · [Codrops WebGPU dust dissolve](https://tympanus.net/codrops/2026/01/28/webgpu-gommage-effect-dissolving-msdf-text-into-dust-and-petals-with-three-js-tsl/) · [TU Wien WebGPU particles](https://www.cg.tuwien.ac.at/research/publications/2023/PETER-2023-PSW/PETER-2023-PSW-.pdf)

---

## 8. Architecture in Chrome

- **Frame path:**
  1. In the page (MAIN world), `MediaStreamTrackProcessor` reads each **`VideoFrame`** and transfers it to the extension iframe. This is cheaper than an ImageBitmap round-trip and is supported cross-origin in Chrome.
  2. The iframe hands it to a **dedicated worker** that runs all ML.
  3. The worker returns only small masks (R8 buffers) plus landmarks.
  4. Compositing and particles run in the page on **WebGL2 or WebGPU**. Output goes through **`MediaStreamTrackGenerator`**.
  5. Drop frames instead of queuing them when the ML stage is behind.
- **Threads:** an extension iframe inside Meet, Teams or Zoom **cannot be cross-origin isolated**, so WASM runs on a single thread. Plan on GPU backends: MediaPipe GPU delegate, and the onnxruntime-web WebGPU EP. WebGPU has been in Chrome since 113 and in workers since 124.
- **Packaging:** bundle every model, because MV3 forbids remote code. The Chrome Web Store limit is 2 GB.
- **Meeting-app conflicts:**
  - Meet, Teams and Zoom run their own blur or background effects *on our output track*. They would re-segment the empty room and the dust, and a second segmenter costs GPU time.
  - Detect this and ask the user to turn those effects off.
  - Meet also moves effects to the cloud on weak machines.
- **Mute so the meeting UI shows it:**
  1. Click the app's own mic button, found by aria-label.
  2. Otherwise send its shortcut (Meet Ctrl+D, Zoom Alt+A, Teams Ctrl+Shift+M).
  3. Use `track.enabled = false` as a last-resort safety net.

  Synthetic key events are often ignored (`isTrusted=false`).
- **Track hygiene:**
  - Apps call `getUserMedia` several times (preview, then in-call) and call `applyConstraints`, `getSettings` and `getCapabilities`. Proxy those calls to the real camera track.
  - Stop the real camera when the app stops our track.

Sources: [extension cross-origin isolation](https://developer.chrome.com/docs/extensions/develop/concepts/cross-origin-isolation) · [ORT WebGPU EP](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html) · [MediaPipe segmenter web](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter/web_js) · [VideoFrame cross-agent-cluster serialization test](https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/tags/merge_pr_37699/webcodecs/videoFrame-serialization.crossAgentCluster.html) · [MV3 remote code](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) · [Meet effects requirements](https://support.google.com/meet/answer/10058482?hl=en) · [fippo/dynamic-getUserMedia](https://github.com/fippo/dynamic-getUserMedia)

---

## 9. Where the current build falls short of the goal

| Current build | Problem | Fix (section) |
|---|---|---|
| Canvas2D compositing, `blur()` on the mask | Soft edge, so a **transparent halo** shows | WebGL2 shader pipeline with a Laplacian seam (§6.5) |
| Plate = accumulated source-over of masked frames | Old exposures mixed together, no confidence map | Exposure-normalised ring-buffer median (§5.1) |
| Push-pull fill while waiting for MI-GAN | **Blurry smear** | Room-capture onboarding plus LaMa, with no smear fallback shown (§5) |
| MI-GAN refreshed every 20 s on 1-thread WASM | Flicker risk and constant CPU load | LaMa int4 on WebGPU at snap time and when the hole changes (§5.2) |
| No exposure or noise matching | Room "freezes" and brightness jumps | Camera lock, gain field and matched noise (§6.1–6.3) |
| Your shadow left behind | Ghost outline | Shadow ratio added to the replacement mask (§6.4) |
| Snap detected at 30 fps on the processed mic | Missed snaps, especially with the left hand or side-on | 60 fps, raw mic track, arm/fire/confirm (§3) |
| Canvas2D CPU dust, about 40k 1-px points | Looks thin, and CPU-bound | GPU particles with curl noise and two-threshold flaking (§7) |
| `track.enabled = false` only | Meeting UI still shows you unmuted | Click the app's own mute button (§8) |
| ImageBitmap copy per frame to the iframe | Extra copies | VideoFrame transfer, MediaStreamTrackGenerator (§8) |

---

## 10. Build plan (in order of impact on realism)

1. **GPU compositor:** a WebGL2 pipeline with the plate model, gain field, matched noise, shadow mask and Laplacian seam, plus the camera lock and a room-capture onboarding step.
2. **Mask:** benchmark Longpipe. Otherwise use MediaPipe with joint bilateral upsampling and a temporal EMA. Dilate generously.
3. **Inpainting:** swap MI-GAN for LaMa int4 on WebGPU (MI-GAN as the WASM fallback), on a crop, at snap time and when the hole changes.
4. **Snap detector v2:** 60 fps, raw-mic AudioWorklet onset detector with shape gates, arm/fire/confirm for both hands, calibration, and an optional YAMNet check.
5. **GPU dust:** WebGL2 ping-pong particles with curl noise, two-threshold flaking and reverse playback.
6. **Integration:** VideoFrame transfer, MediaStreamTrackGenerator, mute through the app's own button, and a warning when the meeting's own effects are on.
7. **Validation:** record test clips of your room and judge the vanished output side by side with the live feed: edges, brightness drift over 60 s, noise, shadow, and snaps with each hand at several angles.

**Limits to be honest about:**
- If the camera never sees part of the room (you never lean out), that patch is AI-generated. It is plausible but not the real room.
- Fast lighting changes *inside* your silhouette area (a shadow passing over the wall behind you) can't be known while you sit there.
- If someone walks behind you while you are "gone", they will be cut where your silhouette is, because they are visible in the live room around the plate.
- If the camera itself moves, the plate is invalid and must be re-learned.

**Unverified items to test first:**
- Longpipe's real FPS.
- LaMa int4 speed on the user's GPU.
- Whether a raw mic track can coexist with Meet's processed one in Chrome.
- Whether this webcam supports the manual exposure and white-balance constraints.
- MI-GAN's upstream license.
