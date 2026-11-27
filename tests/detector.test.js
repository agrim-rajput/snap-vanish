// node test/detector.test.js
const assert = require('assert');
const Detector = require('../extension/detector.js');

const hand = (thumb, middle) => {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7 }));
  lm[0] = { x: 0.5, y: 0.8 };  // wrist
  lm[9] = { x: 0.5, y: 0.6 };  // middle knuckle
  lm[4] = thumb;
  lm[12] = middle;
  return [lm];
};
const PINCH = hand({ x: 0.52, y: 0.45 }, { x: 0.52, y: 0.46 });
const SNAPPED = hand({ x: 0.52, y: 0.45 }, { x: 0.5, y: 0.68 });
const OPEN = hand({ x: 0.4, y: 0.6 }, { x: 0.5, y: 0.42 });

function run(frames, audioAt, requireAudio = true) {
  const d = new Detector();
  d.requireAudio = requireAudio;
  if (audioAt != null) d.audio(audioAt, 0.5, 0.01);
  return frames.some(([t, h]) => d.video(t, h));
}

assert.strictEqual(run([[0, PINCH], [33, PINCH], [66, SNAPPED]], 70), true, 'snap + click triggers');
assert.strictEqual(run([[0, PINCH], [33, SNAPPED], [66, OPEN]], 300), true, 'click shortly after the flick still confirms');
assert.strictEqual(run([[0, PINCH], [33, PINCH], [66, SNAPPED]], null), false, 'no click -> no trigger');
assert.strictEqual(run([[0, PINCH], [33, PINCH], [66, SNAPPED]], null, false), true, 'visual only when no mic');
assert.strictEqual(run([[0, OPEN], [33, SNAPPED], [66, OPEN]], 40), false, 'curling a finger without a pinch (typing) + key click');
assert.strictEqual(run([[0, PINCH], [500, SNAPPED]], 500), false, 'slow release is not a snap');
assert.strictEqual(run([[0, PINCH], [33, PINCH], [66, SNAPPED]], 2000), false, 'click far from the flick');

const d = new Detector(); // cooldown: one snap, one toggle
d.requireAudio = false;
const hits = [[0, PINCH], [33, SNAPPED], [66, PINCH], [99, SNAPPED], [132, OPEN]].filter(([t, h]) => d.video(t, h)).length;
assert.strictEqual(hits, 1, 'cooldown');

console.log('detector tests passed');
