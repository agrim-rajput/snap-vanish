// Finger-snap detector. Visual: thumb + middle fingertip pressed together, then the middle finger
// flicks down into the palm within 300 ms. Audio: a sharp high-frequency click within 350 ms confirms it.
var SnapVanishDetector = class {
  constructor() {
    this.sensitivity = 5; // 1..10
    this.aspect = 16 / 9; // landmark x is normalised to width
    this.requireAudio = false;
    this.floor = 0.01;
    this.audioAt = -1e9;
    this.visualAt = -1e9;
    this.cooldownUntil = 0;
    this.pinch = [];
  }

  // peak/rms of the latest high-passed mic window
  audio(t, peak, rms) {
    if (peak > 0.26 - 0.02 * this.sensitivity && peak > this.floor * 8) this.audioAt = t;
    else this.floor = this.floor * 0.97 + rms * 0.03;
  }

  // hands: MediaPipe landmarks, one array of 21 {x, y} per hand. Returns true once per snap.
  video(t, hands) {
    const s = this.sensitivity, pinchMax = 0.25 + 0.03 * s, flick = 0.45 - 0.025 * s;
    (hands || []).forEach((lm, i) => {
      const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * this.aspect, lm[a].y - lm[b].y);
      const size = d(0, 9); // wrist -> middle knuckle
      if (!size) return;
      const gap = d(4, 12) / size; // thumb tip <-> middle tip
      const mid = d(12, 0) / size; // middle tip -> wrist
      const p = this.pinch[i];
      if (gap < pinchMax) this.pinch[i] = { t, mid };
      else if (p && t - p.t < 300 && gap > pinchMax + flick && p.mid - mid > flick / 2) {
        this.visualAt = t;
        this.pinch[i] = null;
      }
    });
    const heard = !this.requireAudio || Math.abs(this.visualAt - this.audioAt) < 350;
    if (t - this.visualAt < 350 && heard && t >= this.cooldownUntil) {
      this.cooldownUntil = t + 1500;
      this.visualAt = -1e9;
      return true;
    }
    return false;
  }
};
if (typeof module === 'object') module.exports = SnapVanishDetector;
