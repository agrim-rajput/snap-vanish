// WebGL2 compositor: learns the empty room (clean plate) and, while you are vanished, replaces you with it.
// Per frame it matches the plate to the live camera (exposure/white-balance gain field + sensor noise),
// also covers your cast shadow, and blends the seam without any transparency inside the replaced area.
// All textures are stored top-row-first ("image space"); only the final pass to the canvas flips Y.
var SnapVanishCompositor = (() => {
  const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

  const HEAD = `#version 300 es
precision highp float;
uniform vec2 uSize;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

  // Low-frequency live/plate ratio. Coarse levels fill tiles that are fully covered by you (pull-push).
  const GAIN = `
uniform sampler2D uGA, uGB;
vec3 ratioAt(vec2 uv, float L, out float w) {
  vec4 a = textureLod(uGA, uv, L), b = textureLod(uGB, uv, L);
  w = a.w;
  return clamp(a.rgb / max(b.rgb, vec3(1e-3)), 0.25, 4.0);
}
vec3 gainAt(vec2 uv) {
  float w;
  vec3 g = ratioAt(uv, 8.0, w);
  if (w < 1e-5) return vec3(1.0);
  for (int L = 7; L >= 3; L--) {
    vec3 r = ratioAt(uv, float(L), w);
    if (w > 1e-5) g = mix(g, r, smoothstep(0.05, 0.4, w));
  }
  return g;
}
`;

  // Mask: temporal hold (grows instantly, shrinks slowly) + cast-shadow channel (only while vanished).
  const MASK = HEAD + GAIN + `
uniform sampler2D uRaw, uPrevT, uDilPrev, uCam, uSnap;
uniform float uVanished;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float raw = texture(uRaw, uv).r;
  vec3 prev = texture(uPrevT, uv).rgb;
  float person = max(raw, prev.r - 0.06);
  float sh = 0.0, change = 0.0;
  if (uVanished > 0.5) {
    float near = smoothstep(0.0, 0.02, textureLod(uDilPrev, uv, 5.5).r);
    vec3 l = textureLod(uCam, uv, 2.0).rgb;
    vec4 s = textureLod(uSnap, uv, 1.5);
    vec3 p = s.rgb / max(s.a, 1e-4) * gainAt(uv);
    float seen = smoothstep(0.5, 0.9, s.a);
    float r = lum(l) / max(lum(p), 1e-3);
    vec3 cl = l / max(lum(l), 1e-3), cp = p / max(lum(p), 1e-3);
    float sameColour = 1.0 - smoothstep(0.06, 0.15, length(cl - cp));
    sh = near * sameColour * smoothstep(0.97, 0.88, r) * step(0.2, r) * seen;
    // Anything near you that no longer matches the room is you (a hand moving faster than the mask updates).
    change = near * seen * smoothstep(0.08, 0.16, length(l - p));
  }
  o = vec4(person, mix(prev.g, sh, 0.25), max(change, prev.b - 0.1), 1.0);
}`;

  const DILATE = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform int uR;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(uSrc, 0) - 1;
  vec3 m = vec3(0.0);
  for (int i = -32; i <= 32; i++) {
    if (abs(i) > uR) continue;
    m = max(m, texelFetch(uSrc, clamp(p + ivec2(uDir) * i, ivec2(0), last), 0).rgb);
  }
  o = vec4(m, 1.0);
}`;

  // Stats (small res): weighted live & plate for the gain field, frame-to-frame noise for grain.
  const STATS1 = HEAD + `
uniform sampler2D uCam, uPrev, uSnap, uDil;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 d = textureLod(uDil, uv, 1.0);
  float free = 1.0 - smoothstep(0.0, 0.05, max(d.r, max(d.g, d.b)));
  vec3 live = textureLod(uCam, uv, 2.0).rgb;
  vec4 s = textureLod(uSnap, uv, 2.0);
  vec3 ref = s.rgb / max(s.a, 1e-4);
  float w = free * smoothstep(0.5, 0.9, s.a) * step(0.03, lum(ref));
  o0 = vec4(live * w, w);
  o1 = vec4(ref * w, w);
  ivec2 px = ivec2(uv * vec2(textureSize(uCam, 0)));
  vec3 c = texelFetch(uCam, px, 0).rgb, pc = texelFetch(uPrev, px, 0).rgb, dd = c - pc;
  float wn = free * step(abs(lum(dd)), 0.06);
  o2 = vec4(dd * dd / (lum(c) + 0.05) * wn, wn);
}`;

  // Robust pass: drop tiles whose ratio disagrees with the global one (scene changes, your shadow).
  const STATS2 = HEAD + `
uniform sampler2D uA, uB;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uA, p, 0), b = texelFetch(uB, p, 0);
  vec4 ga = textureLod(uA, vec2(0.5), 8.0), gb = textureLod(uB, vec2(0.5), 8.0);
  float w = 0.0;
  vec3 live = vec3(0.0), ref = vec3(0.0);
  if (a.w > 1e-4 && ga.w > 1e-6) {
    live = a.rgb / a.w; ref = b.rgb / b.w;
    float r = lum(live) / max(lum(ref), 1e-3), g = lum(ga.rgb) / max(lum(gb.rgb), 1e-4);
    w = a.w * step(abs(log(max(r, 1e-3) / max(g, 1e-3))), 0.25);
  }
  o0 = vec4(live * w, w);
  o1 = vec4(ref * w, w);
}`;

  // Clean plate: running mean of pixels that are not you, with outlier rejection and a confidence in alpha.
  const PLATE = HEAD + `
uniform sampler2D uCam, uPlate, uAux, uDil;
layout(location = 0) out vec4 oPlate;
layout(location = 1) out vec4 oAux;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec3 live = texture(uCam, uv).rgb;
  vec4 pl = texture(uPlate, uv);
  float cnt = texture(uAux, uv).r;
  vec4 d1 = textureLod(uDil, uv, 1.0);
  if (smoothstep(0.0, 0.04, max(d1.r, max(d1.g, d1.b))) > 0.5) { oPlate = pl; oAux = vec4(0.0); return; }
  float near = smoothstep(0.0, 0.02, textureLod(uDil, uv, 5.5).r);
  float diff = length(live - pl.rgb);
  bool outlier = pl.a > 0.5 && diff > 0.1;
  cnt = outlier ? min(cnt + 1.0 / 30.0, 1.0) : 0.0;
  float rate = pl.a < 0.5 ? 0.25 : 0.05;
  if (outlier) rate = cnt >= 0.33 ? 0.3 : 0.0;                                     // real scene change after ~10 frames
  if (near > 0.5 && pl.a > 0.5 && lum(live) < lum(pl.rgb) - 0.02) rate = 0.0;      // never learn your own shadow
  oPlate = vec4(mix(pl.rgb, live, rate), min(pl.a + 0.05, 1.0));
  oAux = vec4(cnt, 0.0, 0.0, 1.0);
}`;

  // Freeze the plate at snap time, premultiplied by confidence so mip levels fill holes correctly.
  const SNAP = HEAD + `
uniform sampler2D uPlate;
out vec4 o;
void main() { vec4 p = texture(uPlate, gl_FragCoord.xy / uSize); o = vec4(p.rgb * p.a, p.a); }`;

  const READ = HEAD + `
uniform sampler2D uPlate;
out vec4 o;
void main() { vec4 p = texture(uPlate, gl_FragCoord.xy / uSize); o = p.a > 0.6 ? vec4(p.rgb, 1.0) : vec4(0.0); } // unseen = blank: no traces of you reach the AI`;

  const COMP = HEAD + GAIN + `
uniform sampler2D uCam, uSnap, uGen, uDil, uDust, uNoise;
uniform float uVanished, uHaveGen, uHaveDust, uSeed;
uniform vec4 uGenRect; // where the AI fill sits in the frame (x, y, w, h in 0..1)
out vec4 o;
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float gauss(vec2 p, float s) {
  return (hash(vec3(p, s)) + hash(vec3(p, s + 17.0)) + hash(vec3(p, s + 43.0)) + hash(vec3(p, s + 71.0)) - 2.0) * 1.732;
}
vec3 roomAt(vec2 uv, float lod) {
  vec4 s = textureLod(uSnap, uv, lod);
  vec3 seen = s.rgb / max(s.a, 1e-4), fill = seen;
  vec2 g = (uv - uGenRect.xy) / uGenRect.zw;
  if (uHaveGen > 0.5 && all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, vec2(1.0)))) fill = textureLod(uGen, g, lod).rgb;
  else for (int L = 1; L <= 11; L++) { vec4 c = textureLod(uSnap, uv, lod + float(L)); if (c.a > 0.35) { fill = c.rgb / c.a; break; } }
  return mix(fill, seen, smoothstep(0.3, 0.7, s.a));
}
void main() {
  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
  vec3 live = texture(uCam, uv).rgb, col = live;
  if (uVanished > 0.5) {
    vec4 d = texture(uDil, uv), dw = textureLod(uDil, uv, 2.5);
    float aS = smoothstep(0.35, 0.65, max(max(d.r, d.b), smoothstep(0.3, 0.6, d.g)));  // opaque inside, ~1 px edge
    float aW = smoothstep(0.05, 0.95, max(max(dw.r, dw.b), smoothstep(0.3, 0.6, dw.g))); // wide band, outside only
    if (aS > 0.0 || aW > 0.0) {
      vec3 g = gainAt(uv), fill = roomAt(uv, 0.0) * g;
      vec4 k = textureLod(uNoise, vec2(0.5), 8.0);
      vec3 sigma = sqrt(max(k.rgb / max(k.a, 1e-6) * 0.5 * (lum(fill) + 0.05), vec3(0.0)));
      float common_ = gauss(gl_FragCoord.xy, uSeed);
      fill += sigma * (0.75 * common_ + 0.66 * vec3(gauss(gl_FragCoord.xy, uSeed + 101.0), gauss(gl_FragCoord.xy, uSeed + 211.0), gauss(gl_FragCoord.xy, uSeed + 307.0)));
      vec3 lowDiff = roomAt(uv, 2.0) * g - textureLod(uCam, uv, 2.0).rgb;
      col = mix(live, fill, aS) + (1.0 - aS) * aW * lowDiff;
    }
  }
  if (uHaveDust > 0.5) { vec4 du = texture(uDust, uv); col = du.rgb + col * (1.0 - du.a); }
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  return class {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL2 with float render targets is required');
      this.gl = gl;
      this.canvas = canvas;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindVertexArray(gl.createVertexArray());
      this.prog = {};
      for (const [k, fs] of Object.entries({ MASK, DILATE, STATS1, STATS2, PLATE, SNAP, READ, COMP })) this.prog[k] = this._program(fs);
      this.res = [];
      this.seed = 0;
      this.W = 0;
    }

    _program(fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const info = gl.getActiveUniform(p, i);
        u[info.name] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
      }
      return { p, u };
    }

    _tex(w, h, fmt, mips = false) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t.w = w; t.h = h;
      this.res.push(t);
      return t;
    }

    _fbo(...texs) {
      const gl = this.gl, f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete');
      f.bufs = texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i);
      f.w = texs[0].w; f.h = texs[0].h;
      this.res.push(f);
      return f;
    }

    _mip(...texs) {
      const gl = this.gl;
      for (const t of texs) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    }

    _draw(name, fbo, textures, uniforms = {}) {
      const gl = this.gl, { p, u } = this.prog[name];
      const w = fbo ? fbo.w : this.W, h = fbo ? fbo.h : this.H;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.drawBuffers(fbo ? fbo.bufs : [gl.BACK]);
      gl.viewport(0, 0, w, h);
      gl.useProgram(p);
      let unit = 0;
      for (const [k, t] of Object.entries(textures)) {
        if (!u[k]) continue;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(u[k].loc, unit++);
      }
      for (const [k, v] of Object.entries({ uSize: [w, h], ...uniforms })) {
        if (!u[k]) continue;
        if (u[k].type === gl.INT) gl.uniform1i(u[k].loc, v);
        else if (Array.isArray(v)) gl[`uniform${v.length}f`](u[k].loc, ...v);
        else gl.uniform1f(u[k].loc, v);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // W×H camera frames; MW×MH person masks.
    resize(W, H, MW, MH) {
      const gl = this.gl;
      for (const r of this.res) (r instanceof WebGLTexture ? gl.deleteTexture(r) : gl.deleteFramebuffer(r));
      this.res = [];
      Object.assign(this, { W, H, MW, MH });
      this.canvas.width = W; this.canvas.height = H;
      const SW = 256, SH = Math.max(1, Math.round((256 * H) / W));
      const { RGBA8, RGBA16F, R8 } = gl;
      this.cam = [this._tex(W, H, RGBA8, true), this._tex(W, H, RGBA8, true)];
      this.raw = this._tex(MW, MH, R8);
      this.temp = [this._tex(MW, MH, RGBA8), this._tex(MW, MH, RGBA8)];
      this.dtmp = this._tex(MW, MH, RGBA8);
      this.dil = this._tex(MW, MH, RGBA8, true);
      this.plate = [this._tex(W, H, RGBA16F), this._tex(W, H, RGBA16F)];
      this.aux = [this._tex(W, H, RGBA8), this._tex(W, H, RGBA8)];
      this.snapT = this._tex(W, H, RGBA16F, true);
      this.s1 = [0, 1, 2].map(() => this._tex(SW, SH, RGBA16F, true));
      this.s2 = [0, 1].map(() => this._tex(SW, SH, RGBA16F, true));
      this.blank = this._tex(1, 1, RGBA8);
      this.tempF = this.temp.map((t) => this._fbo(t));
      this.dtmpF = this._fbo(this.dtmp);
      this.dilF = this._fbo(this.dil);
      this.plateF = [0, 1].map((i) => this._fbo(this.plate[i], this.aux[i]));
      this.snapF = this._fbo(this.snapT);
      this.s1F = this._fbo(...this.s1);
      this.s2F = this._fbo(...this.s2);
      this.gen = this.dust = null;
      this.ci = this.ti = this.pi = 0;
      this.haveSnap = false;
      this.setCoverMargin(this.margin || 0.025);
    }

    // Extra margin around the person mask, as a fraction of the mask width (wider for softer masks).
    setCoverMargin(f) {
      this.margin = f;
      if (this.MW) this.radius = Math.round(this.MW * f);
    }

    setMask(w, h, data) {
      if (w !== this.MW || h !== this.MH) return;
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.raw);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.length));
    }

    // AI fill of never-seen room pixels. rect = [x, y, w, h] in 0..1 of the frame that bmp covers.
    setGen(bmp, rect = [0, 0, 1, 1]) {
      const gl = this.gl;
      this.genRect = rect;
      if (!this.gen || this.gen.w !== bmp.width || this.gen.h !== bmp.height) this.gen = this._tex(bmp.width, bmp.height, gl.RGBA8, true);
      gl.bindTexture(gl.TEXTURE_2D, this.gen);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    snapshot() {
      this._draw('SNAP', this.snapF, { uPlate: this.plate[this.pi] });
      this._mip(this.snapT);
      this.haveSnap = true;
    }

    // RGBA bytes of the learned room at w×h; alpha 255 = seen, 0 = never seen.
    readPlate(w, h) {
      const gl = this.gl, t = this._tex(w, h, gl.RGBA8), f = this._fbo(t);
      this._draw('READ', f, { uPlate: this.plate[this.pi] });
      const out = new Uint8ClampedArray(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
      gl.deleteFramebuffer(f); gl.deleteTexture(t);
      this.res = this.res.filter((r) => r !== t && r !== f);
      return out;
    }

    // frame: VideoFrame/canvas W×H. learn: a person mask has arrived. vanished: replace the person. dust: canvas or null.
    render(frame, { learn, vanished, dust }) {
      const gl = this.gl;
      this.ci ^= 1;
      const cam = this.cam[this.ci], prev = this.cam[this.ci ^ 1];
      gl.bindTexture(gl.TEXTURE_2D, cam);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.generateMipmap(gl.TEXTURE_2D);
      vanished = vanished && this.haveSnap;
      const gain = { uGA: this.s2[0], uGB: this.s2[1] };

      if (learn) {
        this._draw('MASK', this.tempF[this.ti ^ 1], { uRaw: this.raw, uPrevT: this.temp[this.ti], uDilPrev: this.dil, uCam: cam, uSnap: this.snapT, ...gain }, { uVanished: vanished ? 1 : 0 });
        this.ti ^= 1;
        this._draw('DILATE', this.dtmpF, { uSrc: this.temp[this.ti] }, { uDir: [1, 0], uR: this.radius });
        this._draw('DILATE', this.dilF, { uSrc: this.dtmp }, { uDir: [0, 1], uR: this.radius });
        this._mip(this.dil);
      }
      if (vanished) {
        this._draw('STATS1', this.s1F, { uCam: cam, uPrev: prev, uSnap: this.snapT, uDil: this.dil });
        this._mip(...this.s1);
        this._draw('STATS2', this.s2F, { uA: this.s1[0], uB: this.s1[1] });
        this._mip(...this.s2);
      }
      if (learn) {
        this._draw('PLATE', this.plateF[this.pi ^ 1], { uCam: cam, uPlate: this.plate[this.pi], uAux: this.aux[this.pi], uDil: this.dil });
        this.pi ^= 1;
      }
      if (dust) {
        if (!this.dust || this.dust.w !== dust.width || this.dust.h !== dust.height) this.dust = this._tex(dust.width, dust.height, gl.RGBA8);
        gl.bindTexture(gl.TEXTURE_2D, this.dust);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, dust);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      this.seed = (this.seed + 1) % 997;
      this._draw('COMP', null,
        { uCam: cam, uSnap: this.snapT, uGen: this.gen || this.blank, uDil: this.dil, uDust: (dust && this.dust) || this.blank, uNoise: this.s1[2], ...gain },
        { uVanished: vanished ? 1 : 0, uHaveGen: this.gen ? 1 : 0, uHaveDust: dust ? 1 : 0, uSeed: this.seed, uGenRect: this.genRect || [0, 0, 1, 1] });
    }
  };
})();
if (typeof module === 'object') module.exports = SnapVanishCompositor;
