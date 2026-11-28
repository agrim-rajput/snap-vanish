<div align="center">

<img src="meet-addon/logo.png" width="96" alt="Snap Vanish logo">

# Snap Vanish

**Snap your fingers on a video call, turn to dust, and leave an empty room behind.**<br>
Snap again and you come back. Your mic follows you.

![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Runs locally](https://img.shields.io/badge/runs-100%25%20locally-2ea44f)
![WebGPU](https://img.shields.io/badge/WebGPU-accelerated-8a2be2)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

[Install](#install) · [How it works](#how-it-works) · [Live demo](#live-demo) · [Meet add-on](docs/MEET_ADDON.md) · [Research notes](docs/RESEARCH.md)

</div>

---

## What it does

| | |
|---|---|
| 🫰 **Snap to vanish** | Hand tracking spots a real finger snap with either hand, and the click sound confirms it. It's designed to ignore typing and waving. |
| 💨 **Turn to dust** | You break apart into ash-coloured particles that blow away in the direction you pick. Snap again and they fly back. |
| 🪑 **Empty room, not a blur** | The room behind you is rebuilt from what the camera has really seen. An AI model (LaMa) paints only the spots it has never seen. |
| 🎚️ **Looks like live video** | The empty room follows the camera's brightness, colour and grain every frame, and your shadow on the wall disappears too. |
| 🔇 **Mic follows you** | The mic mutes when you vanish and unmutes when you're back. If you'd muted yourself, you stay muted. |
| 🔒 **Private by design** | Everything runs in your browser. No video, audio or images ever leave your computer. |

Built for **Google Meet**, **Microsoft Teams** and **Zoom** on the web, in Chrome or Edge.

> [!NOTE]
> Early version. It's tested on recorded and synthetic video, but not yet on live calls. Issues and feedback are welcome.

## Install

1. Download `snap-vanish.zip` from the [latest release](../../releases/latest) and unzip it. Or clone this repo and use the `extension` folder.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder (the one containing `manifest.json`).
4. Reload any meeting tab that's already open.

## Use

1. Join a call with your camera on. A note in the corner shows how much of the room has been learned.
2. **Lean fully out of the camera for about 3 seconds.** This gives it the real wall behind you.
3. **Snap.** Press your thumb and middle finger together where the camera can see them, then snap.
4. Snap again to come back.

Backups: the **Snap now** button in the toolbar popup, or **Alt+Shift+S** (change it at `chrome://extensions/shortcuts`).
The popup also has the on/off switch, snap sensitivity, dust duration, and the vanishing point (dust direction).

### The look

A drafting-table design built around vanishing points: paper, graphite and one horizon blue, hairline boxes, square corners, Encode Sans and Overpass Mono. Everything you touch recedes into a vanishing point:

- **Snap now** draws construction lines from the button to the vanishing point and pulls its label in, then redraws it.
- **Vanishing point** (dust direction) is a live one-point-perspective figure; the point moves to the edge you pick.
- Values settle in from depth when they change, and switching the effect off makes the settings recede.
- The lean-out card draws a wireframe of your room edge by edge as it learns it.

Other explored directions are in [design-concepts](design-concepts/).

> [!TIP]
> Turn off the meeting app's own background blur or effects. They would process the empty room a second time.

## How it works

```mermaid
flowchart LR
  cam[Webcam] --> hook[getUserMedia hook]
  hook --> ml[ML frame<br/>hands + person mask]
  hook --> gpu[WebGL2 compositor]
  ml -- mask --> gpu
  ml -- landmarks --> snap{Snap?}
  mic[Mic click] --> snap
  snap -- yes --> dust[Dust particles]
  plate[(Clean room plate)] --> gpu
  lama[LaMa fill for<br/>never-seen spots] --> plate
  gpu --> dust --> out[Video the meeting receives]
```

- **Clean plate:** every pixel you aren't covering is learned into a photo of the room. Glitches are ignored, real changes are adopted after about a third of a second, and your shadow is never learned.
- **Person mask:** [Longpipe](https://huggingface.co/Longpipe/longpipe) on WebGPU. The medium or small model is picked from your GPU's measured speed, with the MediaPipe selfie segmenter as the fallback.
- **AI fill:** [Big-LaMa](https://huggingface.co/othytenk/lama-int4-int8) works on a full-detail crop around where you sit. It only runs when the never-seen area changes, so the empty room never flickers.
- **Realism:** a per-tile gain field follows exposure and white balance, sensor grain is measured and matched, cast shadows are detected and replaced, and the replaced area is fully opaque.
- **Safety net:** while you're gone, anything near you that no longer matches the room is covered too, so a fast hand movement can't poke out.

Full design and model comparison: [docs/RESEARCH.md](docs/RESEARCH.md).

## Live demo

Once GitHub Pages is on for this repo, the webcam preview runs at
`https://agrim-rajput.github.io/snap-vanish/demo/`. It shows exactly what a meeting would receive.

`demo/gl-test.html` is a synthetic-room self-test of the compositor.

## Google Meet add-on

Meet add-ons can't change your camera video, so the effect always needs the extension.
The `meet-addon` folder holds a side-panel page you can install in Meet as an in-meeting panel. Setup: [docs/MEET_ADDON.md](docs/MEET_ADDON.md).

## Project structure

```
extension/    Chrome extension (Manifest V3), with bundled models and runtimes
meet-addon/   Google Meet add-on side panel + deployment manifest
demo/         Browser previews (webcam demo, compositor self-test)
tests/        Node unit tests for snap detection and fill geometry
docs/         Research notes, Meet add-on setup
```

## Development

```bash
npm test        # runs the unit tests (Node 18+)
```

To try changes, reload the extension in `chrome://extensions` and refresh the meeting tab.
The browser console prints which models are in use (`[Snap Vanish] person mask: …`, `room fill: …`).

## Limitations

- If you never lean out, the AI invents the part of the room it has never seen. It looks plausible but isn't your real room, and it's softer than live video.
- If someone walks behind you while you're gone, they're cut off where your outline is.
- Moving the camera makes the room plate stale until it's learned again.
- The meeting app's own mic button may still show as unmuted, but nobody hears you.

## Credits

Built with MediaPipe, ONNX Runtime Web, Longpipe, LaMa and MI-GAN, set in Encode Sans and Overpass Mono. Visual style inspired by [Vanish · Every line goes somewhere](https://dribbble.com/shots/27920385-Vanish-Every-line-goes-somewhere) by Pragya Priyam. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE) for the code in this repository. Bundled models and libraries keep their own licenses.
