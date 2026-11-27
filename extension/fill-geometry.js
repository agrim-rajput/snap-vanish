// Geometry for the AI room fill. `seen(i)` tells whether pixel i of a w×h image was seen by the camera.

// Rectangle around the never-seen area, padded 15% for context. Stray unseen pixels are ignored:
// only blocks of B px with more than 2% unseen count. Returns null when nothing needs filling.
export function holeCrop(seen, w, h, B = 40) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let by = 0; by < h; by += B) for (let bx = 0; bx < w; bx += B) {
    const ex = Math.min(w, bx + B), ey = Math.min(h, by + B);
    let n = 0;
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) if (!seen(y * w + x)) n++;
    if (n > (ex - bx) * (ey - by) * 0.02) { x0 = Math.min(x0, bx); y0 = Math.min(y0, by); x1 = Math.max(x1, ex); y1 = Math.max(y1, ey); }
  }
  if (x1 <= x0) return null;
  const px = Math.round((x1 - x0) * 0.15), py = Math.round((y1 - y0) * 0.15);
  x0 = Math.max(0, x0 - px); x1 = Math.min(w, x1 + px); y0 = Math.max(0, y0 - py); y1 = Math.min(h, y1 + py);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Grow a w×h hole mask (1 = fill) by r px (square), so soft edges count as hole.
export function dilate(hole, w, h, r) {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && !v; k++) v = hole[y * w + k];
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && !v; k++) v = tmp[k * w + x];
    out[y * w + x] = v;
  }
  return out;
}

// Widen a hole to whole B px blocks, so its outline carries no shape (MI-GAN paints a person into a person-shaped hole).
export function blockify(hole, w, h, B) {
  const out = new Uint8Array(w * h);
  for (let by = 0; by < h; by += B) for (let bx = 0; bx < w; bx += B) {
    let any = 0;
    for (let y = by; y < Math.min(h, by + B) && !any; y++) for (let x = bx; x < Math.min(w, bx + B); x++) if (hole[y * w + x]) { any = 1; break; }
    if (any) for (let y = by; y < Math.min(h, by + B); y++) for (let x = bx; x < Math.min(w, bx + B); x++) out[y * w + x] = 1;
  }
  return out;
}
