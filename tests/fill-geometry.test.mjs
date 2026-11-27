// node test/fill-geometry.test.mjs
import assert from 'node:assert';
import { holeCrop, dilate, blockify } from '../extension/fill-geometry.js';

const W = 1280, H = 720;
// A person-sized unseen region plus a few stray unseen pixels near the corners.
const unseen = new Uint8Array(W * H);
for (let y = 100; y < 720; y++) for (let x = 400; x < 880; x++) unseen[y * W + x] = 1;
unseen[5 * W + 5] = unseen[700 * W + 1270] = unseen[10 * W + 1200] = 1;
const c = holeCrop((i) => !unseen[i], W, H);
assert.ok(c, 'finds a hole');
assert.ok(c.x <= 400 && c.x + c.w >= 880 && c.y <= 100 && c.y + c.h === 720, 'covers the whole hole: ' + JSON.stringify(c));
assert.ok(c.x > 300 && c.x + c.w < 980, 'stray pixels do not stretch the crop: ' + JSON.stringify(c));
assert.strictEqual(holeCrop(() => true, W, H), null, 'nothing to fill');

const h = new Uint8Array(10 * 10); h[55] = 1;
const d = dilate(h, 10, 10, 2);
assert.strictEqual(d.reduce((a, b) => a + b, 0), 25, 'dilate r=2 grows a dot to 5x5');
assert.ok(d[33] && d[77] && !d[22] && !d[88], 'dilate stays within radius');

const b = blockify(h, 10, 10, 4);
assert.strictEqual(b.reduce((a, b) => a + b, 0), 16, 'blockify fills the whole 4x4 block');
assert.ok(b[44] && b[77] && !b[88], 'blockify fills only that block');

console.log('fill-geometry tests passed');
