# Third-party notices

Snap Vanish bundles these models and libraries, unmodified, so everything runs offline. Each keeps its own license.

| Component | Files | License | Source |
|---|---|---|---|
| MediaPipe Tasks Vision 1.2.3 | `extension/vendor/vision_*` | Apache-2.0 | [npm @mediapipe/tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) |
| MediaPipe Hand Landmarker | `extension/models/hand_landmarker.task` | Apache-2.0 | [Google MediaPipe models](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) |
| MediaPipe Selfie Segmenter (landscape) | `extension/models/selfie_segmenter.tflite` | Apache-2.0 | [Google MediaPipe models](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter) |
| ONNX Runtime Web 1.31.1 | `extension/vendor/ort*` | MIT | [npm onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) |
| Longpipe matting (small, medium; weights v0.0.5) | `extension/models/longpipe_*.onnx` | MIT ([LONGPIPE_LICENSE](extension/models/LONGPIPE_LICENSE)) | [Longpipe/longpipe](https://huggingface.co/Longpipe/longpipe) |
| Big-LaMa, int4/int8 quantized | `extension/models/lama.onnx` | Apache-2.0 ([LAMA_LICENSE](extension/models/LAMA_LICENSE)) | [othytenk/lama-int4-int8](https://huggingface.co/othytenk/lama-int4-int8), based on [Carve/LaMa-ONNX](https://huggingface.co/Carve/LaMa-ONNX) |
| MI-GAN pipeline v2 | `extension/models/migan.onnx` | MIT ([MIGAN_LICENSE](extension/models/MIGAN_LICENSE)) | [andraniksargsyan/migan](https://huggingface.co/andraniksargsyan/migan), [Picsart-AI-Research/MI-GAN](https://github.com/Picsart-AI-Research/MI-GAN) |
| Encode Sans (400, 600, 700) | `extension/fonts/`, `meet-addon/fonts/` | SIL OFL 1.1 ([ENCODE_SANS_OFL.txt](extension/fonts/ENCODE_SANS_OFL.txt)) | [@fontsource/encode-sans](https://www.npmjs.com/package/@fontsource/encode-sans) |
| Overpass Mono (400, 600) | `extension/fonts/`, `meet-addon/fonts/` | SIL OFL 1.1 ([OVERPASS_MONO_OFL.txt](extension/fonts/OVERPASS_MONO_OFL.txt)) | [@fontsource/overpass-mono](https://www.npmjs.com/package/@fontsource/overpass-mono) |

Visual design inspired by [Vanish · Every line goes somewhere](https://dribbble.com/shots/27920385-Vanish-Every-line-goes-somewhere) by Pragya Priyam. No artwork or logo from that shot is included; the colours and typefaces are reused as a style reference.

The Meet add-on side panel loads the Google Meet add-ons SDK from `www.gstatic.com` at runtime. It isn't bundled here.
