# Design concepts

Visual directions for Snap Vanish. All of them use the same controls and the same `extension/popup.js`, so switching is a file copy.

| Concept | Where | Feel | Status |
|---|---|---|---|
| **A · Liquid Glass** | `extension/popup.html`, `meet-addon/sidepanel.html`, HUD in `extension/bridge.js` | Light pastel frosted glass, glossy lavender and mint pills | Replaced by E |
| **B · Pro Camera** | `design-concepts/viewfinder/` | Tactile camera controls: orange shutter, compass dial, ISO rulers | Rejected: reads as camera hardware, not as vanishing |
| **C · Dust** | `design-concepts/dust/` | The UI looks like the effect: dusk-violet dark, drifting ash, ember glow, a title that crumbles into specks, and a Snap button that bursts into dust blowing the way "Dust drifts" points | Proposed |
| **D · Titan** | `design-concepts/titan/` | Cosmic-saga homage built on Dust: Titan-purple starfield, a gold gauntlet-style bezel with six gems that light in sequence when you snap, and dark film-style dust flakes peeling off with ember edges. The HUD lights one gem per sixth of the room learned. | Proposed |
| **E · Vanishing Point** | `design-concepts/vanish/` | A drafting-table system: paper, graphite and one horizon blue, hairline boxes, mono data labels, square corners, bundled Encode Sans and Overpass Mono (SIL OFL). Everything you touch recedes into a vanishing point: Snap draws construction lines from the button's corners and pulls its label into the point, the direction picker is a live one-point-perspective figure, values settle in from depth, switching off makes the settings recede, and the HUD's wireframe room draws itself as the room is learned. Visual style inspired by [Vanish · Every line goes somewhere](https://dribbble.com/shots/27920385-Vanish-Every-line-goes-somewhere) by Pragya Priyam. | **Shipped** in `extension/` and `meet-addon/` |

> Concept D is an homage, not official branding. It uses no studio or film names, logos, character art or quotes, so the repo stays clear of trademark and copyright problems.

Preview by opening the HTML files through a local server. `preview-stub.js` stands in for the extension APIs.

To ship concept C:
1. Copy `dust/popup.html` and `dust/dust.js` into `extension/`.
2. In `extension/popup.html`, change the script tags to `popup.js` and `dust.js`, and drop `preview-stub.js`.
3. Copy `dust/sidepanel.html` over `meet-addon/sidepanel.html`.
4. Port the styles from `dust/hud.html` into `HUD_CSS` in `extension/bridge.js`.
5. Optional: in `popup.js`, wait about 400 ms before `window.close()`, so the dust burst is visible after a successful snap.
