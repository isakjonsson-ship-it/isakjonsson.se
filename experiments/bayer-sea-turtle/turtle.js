/* Bayer sea turtle.
   One raymarched SDF, ordered-dithered with the same 8x8 Bayer matrix as the
   manta. Two CSS pixels per cell. Lighting is the manta's deep-sea model:
   dark body, tight Fresnel rim, a small above-behind key, a grazing shaft.
   The turtle swims in place. One underwater-flight stroke is 2.75s. */
(function () {
  "use strict";

  // Two CSS pixels per Bayer cell on every screen. The backing store is
  // not multiplied by devicePixelRatio (capped at 2.5).
  function pixelBlock() {
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
    return Math.max(2, 1 / dpr);
  }
  const REVEAL_MS = 1600;
  const THEME_REFRESH = 30;

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  const FRAG = `
precision highp float;
uniform float t;
uniform vec2  r;
uniform vec2  m;
uniform vec3  paper;
uniform vec3  ink;
uniform float reveal;
uniform vec2  clearTo;

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float b2(vec2 a){ a = floor(a); return fract(a.x * .5 + a.y * a.y * .75); }
float b4(vec2 a){ return b2(.5 * a) * .25 + b2(a); }
float b8(vec2 a){ return b4(.5 * a) * .25 + b2(a); }

float smin(float a, float b, float k){
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}

float sdEllipsoid(vec3 p, vec3 rad){
  float k0 = length(p / rad);
  float k1 = length(p / (rad * rad));
  return k0 * (k0 - 1.) / max(k1, 1e-4);
}

float sdTaper(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0., 1.);
  return length(pa - ba * h) - mix(r1, r2, h);
}

// 0 at the top of the stroke, 1 at the bottom. Downstroke takes longer.
float stroke(float u){
  if (u < 0.58) return smoothstep(0., 1., u / 0.58);
  return 1. - smoothstep(0., 1., (u - 0.58) / 0.42);
}

float gauss(float x, float w){
  float u = x / w;
  return exp(-u * u);
}

// Shallow scute seams. Straight in plan, so they arc over the dome.
// Vertebrals (5) and costals (4) are staggered. Marginals ring the rim.
float shellGrooves(vec3 p){
  float top = smoothstep(-0.02, 0.10, p.y);
  float x = abs(p.x);
  float z = p.z;
  float ox = p.x / 0.90;
  float oz = (z - 0.06) / 1.12;
  float oval = ox * ox + oz * oz;

  float vert = gauss(z + 0.62, 0.020) + gauss(z + 0.18, 0.020)
             + gauss(z - 0.24, 0.020) + gauss(z - 0.66, 0.020);
  vert *= 1. - smoothstep(0.20, 0.42, x);

  float cost = gauss(z + 0.40, 0.020) + gauss(z - 0.04, 0.020) + gauss(z - 0.46, 0.020);
  cost *= smoothstep(0.16, 0.32, x) * (1. - smoothstep(0.58, 0.86, x));

  float seamX = 0.30 + 0.08 * (1. - z * z * 0.85);
  float seam = gauss(x - seamX, 0.016) * (1. - smoothstep(0.55, 0.98, abs(z)));

  float marg = gauss(oval - 0.72, 0.050) * (1. - smoothstep(0.78, 1.02, oval));

  float ang = atan(p.x, z - 0.06);
  float sec = 0.26179939;
  float band = mod(ang, sec);
  float edge = min(band, sec - band);
  float radial = gauss(edge, 0.013);
  radial *= smoothstep(0.50, 0.68, oval) * (1. - smoothstep(0.84, 1.02, oval));

  return (vert + cost + seam + marg * 0.80 + radial * 0.40) * 0.022 * top;
}

// Domed carapace, inset plastron, a thin marginal brim.
float sdShell(vec3 p){
  vec3 q = p - vec3(0., 0.045, 0.06);
  float dome = sdEllipsoid(q, vec3(0.90, 0.40, 1.12));
  float carapace = max(dome, -(q.y + 0.015));

  // Soft nuchal notch where the neck leaves the shell.
  float notch = gauss(length(vec2(p.x / 0.20, (p.z - 1.12) / 0.15)), 1.15);
  notch *= smoothstep(0.14, -0.02, p.y);
  carapace += notch * 0.07;

  vec3 b = p - vec3(0., -0.075, 0.04);
  float plastron = sdEllipsoid(b, vec3(0.74, 0.10, 0.98));
  plastron = max(plastron, b.y - 0.012);

  float body = smin(carapace, plastron, 0.04);

  vec2 s = vec2(p.x / 0.98, (p.z - 0.05) / 1.20);
  float ring = (length(s) - 1.0) * 1.02;
  float skirt = length(vec2(ring, p.y - 0.012)) - 0.042;
  skirt = max(skirt, p.y - 0.055);
  skirt = max(skirt, 0.62 - length(s));
  body = smin(body, skirt, 0.05);

  body += shellGrooves(p);
  return body;
}

// Long tapered wing. Local +x is span, +z is the leading edge, y is thickness.
float sdFrontGeom(vec3 p){
  float LEN = 1.72;
  float span = clamp(p.x, 0., LEN);
  float f = span / LEN;
  float f2 = f * f;
  float zc = -0.03 - 0.22 * f2;
  vec3 d = p - vec3(span, 0.0, zc);

  float lead = mix(0.22, 0.022, pow(f, 0.70));
  float trail = mix(0.34, 0.030, pow(f, 0.98));
  float th = mix(0.072, 0.014, pow(f, 0.58));
  float pinch = smoothstep(0.84, 1.0, f);
  lead *= mix(1.0, 0.42, pinch);
  trail *= mix(1.0, 0.48, pinch);
  th *= mix(1.0, 0.55, pinch);

  float zR = d.z >= 0. ? lead : trail;
  zR = max(zR, 1e-3);
  th = max(th, 1e-3);
  float ey = d.y / th;
  float ez = d.z / zR;
  float k0 = sqrt(ey * ey + ez * ez);
  float k1 = sqrt(ey * ey / (th * th) + ez * ez / (zR * zR));
  float cross = k0 * (k0 - 1.) / max(k1, 1e-3);

  float le = (d.z - lead * 0.15) / max(lead, 0.02);
  cross -= 0.010 * exp(-le * le) * (1. - f);

  float axial = 0.;
  if (p.x > LEN) axial = p.x - LEN;
  else if (p.x < 0.) axial = -p.x;
  if (axial > 0.) cross = length(vec2(axial, max(cross, 0.))) + min(cross, 0.);
  return cross;
}

// Short rounded paddle.
float sdRearGeom(vec3 p){
  float LEN = 0.62;
  float span = clamp(p.x, 0., LEN);
  float f = span / LEN;
  vec3 d = p - vec3(span, 0.0, -0.02 * f);
  float chord = mix(0.145, 0.090, f);
  float th = mix(0.046, 0.020, f);
  chord *= mix(1.0, 0.72, smoothstep(0.72, 1.0, f));
  float ey = d.y / th;
  float ez = d.z / chord;
  float k0 = sqrt(ey * ey + ez * ez);
  float k1 = sqrt(ey * ey / (th * th) + ez * ez / (chord * chord));
  float cross = k0 * (k0 - 1.) / max(k1, 1e-3);
  float axial = 0.;
  if (p.x > LEN) axial = p.x - LEN;
  else if (p.x < 0.) axial = -p.x;
  if (axial > 0.) cross = length(vec2(axial, max(cross, 0.))) + min(cross, 0.);
  return cross;
}

// Synchronous underwater flight. side is +1 for the animal's right.
float frontFlipper(vec3 p, float side, float u){
  float down = stroke(u);
  float recovery = smoothstep(0.50, 0.70, u) * (1. - smoothstep(0.88, 0.99, u));
  float load = u < 0.58 ? sin((u / 0.58) * 3.14159) : 0.;
  float up = mix(0.58, -0.48, down);
  float sweep = mix(0.08, 0.46, down);

  vec3 q = p - vec3(side * 0.62, -0.035, 0.58);
  q.x *= side;
  q.xy = rot(-up) * q.xy;
  q.xz = rot(sweep) * q.xz;

  float span = clamp(q.x, 0., 1.72);
  float f = span / 1.72;
  q.y -= load * 0.10 * f * f;
  q.z += load * 0.05 * f * f;

  float ang = (0.05 + recovery * 0.82) * mix(0.10, 1.0, smoothstep(0.12, 0.70, f));
  q.yz = rot(-ang) * q.yz;
  return sdFrontGeom(q);
}

float rearFlipper(vec3 p, float side, float u){
  float rudder = (stroke(u) - 0.5) * 0.38;
  float yaw = cos(u * 6.2831853) * 0.18;
  vec3 q = p - vec3(side * 0.62, -0.02, -0.88);
  q.x *= side;
  q.xz = rot(0.42 + yaw) * q.xz;
  q.xy = rot(0.22 - rudder) * q.xy;
  return sdRearGeom(q);
}

float sdHead(vec3 p){
  float neck = sdTaper(p, vec3(0., 0.00, 1.04), vec3(0., 0.05, 1.55), 0.155, 0.125);
  float rings = sin((p.z - 1.02) * 42.) * 0.005;
  rings *= smoothstep(1.06, 1.16, p.z) * (1. - smoothstep(1.34, 1.48, p.z));
  neck += rings;

  vec3 h = p - vec3(0., 0.07, 1.82);
  float skull = sdEllipsoid(h, vec3(0.205, 0.175, 0.230));
  float snout = sdEllipsoid(h - vec3(0., -0.012, 0.175), vec3(0.125, 0.078, 0.120));
  float beak = sdEllipsoid(h - vec3(0., -0.040, 0.275), vec3(0.062, 0.042, 0.055));
  float jaw = sdEllipsoid(h - vec3(0., -0.075, 0.110), vec3(0.140, 0.052, 0.145));

  float d = smin(skull, snout, 0.055);
  d = smin(d, beak, 0.032);
  d = smin(d, jaw, 0.040);
  d = smin(d, neck, 0.085);

  float mz = h.z - 0.06;
  float mouth = gauss(h.y + 0.055, 0.010) * smoothstep(-0.02, 0.05, mz) * (1. - smoothstep(0.10, 0.20, mz));
  mouth *= 1. - smoothstep(0.05, 0.12, abs(h.x));
  d += mouth * 0.018;

  float plates = gauss(h.x, 0.011) * smoothstep(-0.01, 0.05, h.y) * (1. - smoothstep(0.02, 0.20, h.z));
  plates += gauss(h.z - 0.09, 0.012) * smoothstep(0.0, 0.07, h.y) * (1. - smoothstep(0.05, 0.13, abs(h.x)));
  plates += gauss(h.z + 0.05, 0.013) * smoothstep(0.02, 0.09, h.y);
  d += plates * 0.013;

  vec3 he = vec3(abs(h.x), h.y, h.z);
  float eye = sdEllipsoid(he - vec3(0.158, 0.022, 0.055), vec3(0.044, 0.038, 0.040));
  d = smin(d, eye, 0.025);
  float brow = sdEllipsoid(he - vec3(0.140, 0.072, 0.035), vec3(0.062, 0.022, 0.050));
  d = smin(d, brow, 0.022);
  float pit = length(he - vec3(0.192, 0.020, 0.078)) - 0.016;
  d = max(d, -pit);
  float nos = length(he - vec3(0.026, 0.040, 0.248)) - 0.010;
  d = max(d, -nos);
  return d;
}

float sdTurtle(vec3 p, float u){
  float nod = sin((u - 0.15) * 6.2831853) * 0.08;
  vec3 piv = vec3(0., 0.0, 1.08);
  vec3 hd = p - piv;
  hd.yz = rot(nod) * hd.yz;
  float w = smoothstep(1.02, 1.42, p.z);
  vec3 hp = mix(p, hd + piv, w);

  float d = sdShell(p);
  d = smin(d, sdHead(hp), 0.10);
  d = smin(d, frontFlipper(p, 1., u), 0.13);
  d = smin(d, frontFlipper(p, -1., u), 0.13);
  d = smin(d, rearFlipper(p, 1., u), 0.07);
  d = smin(d, rearFlipper(p, -1., u), 0.07);

  float wag = sin((u + 0.2) * 6.2831853) * 0.05;
  vec3 tp = p - vec3(0., -0.08, -1.05);
  tp.xz = rot(wag) * tp.xz;
  float tail = sdTaper(tp, vec3(0.), vec3(0., -0.02, -0.20), 0.045, 0.012);
  d = smin(d, tail, 0.05);
  return d;
}

float map(vec3 p){
  float aspect = r.x / max(r.y, 1.);
  float strip = smoothstep(1.65, 2.15, aspect);
  float u = fract(t / 2.75 + 0.28);

  // Lift crests late in the downstroke. One heave per stroke, no travel.
  p.y -= cos((u - 0.42) * 6.2831853) * 0.050;

  float roll = .08;
  roll = mix(roll, .03, strip);
  roll += (m.x - .5) * .36;

  float pitch = .04 + cos((u - 0.42) * 6.2831853) * .035;
  pitch = mix(pitch, pitch * .6, strip);
  pitch += (m.y - .5) * .28;

  float yaw = -.04;
  yaw = mix(yaw, .02, strip);
  yaw += (m.x - .5) * .14;

  p.xz = rot(yaw) * p.xz;
  p.xy = rot(roll) * p.xy;
  p.yz = rot(pitch) * p.yz;
  return sdTurtle(p, u);
}

float hash21(vec2 p){
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// A few slow specks. Marine snow sinks; the field drifts downward.
float marineSnow(vec2 su){
  float a = 0.;
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    vec2 scale = vec2(34. + fi * 13., 48. + fi * 17.);
    vec2 g = su * scale + vec2(fi * 5.3, t * (0.022 + fi * 0.009));
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float n = hash21(id + fi * 17.1);
    vec2 j = vec2(hash21(id + 1.7), hash21(id + 6.3)) - 0.5;
    float d = length(f - j * 0.45);
    a += smoothstep(0.07, 0.0, d) * step(0.945, n);
  }
  return a * 0.045;
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);
  float portrait = 1. - smoothstep(.88, 1.08, aspect);
  float strip = smoothstep(1.65, 2.15, aspect);

  vec2 cu = uv;
  // Desktop sits above the title. Portrait stays lower so the shell is not clipped.
  cu.y -= .24 * (1. - portrait) + .05 * portrait;
  cu.y -= .03 * strip;
  cu.x -= .06 * (1. - portrait);

  // Horizontal 3/4, a little above the animal. Portrait steps back so the
  // flippers fit the narrow frame and the shell clears the title.
  float focal = 1.24;
  float elev = .88;
  float az = -.52;
  float dist = mix(5.25, 11.2, portrait);
  focal = mix(focal, 1.20, strip);
  elev = mix(elev, .62, strip);
  az = mix(az, -.58, strip);
  dist = mix(dist, 4.85, strip);

  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  vec3 ta = vec3(.06, .02, .16);
  ta = mix(ta, vec3(0., .04, .02), strip);
  vec3 ro = ta + eye * dist;
  vec3 ww = normalize(ta - ro);
  vec3 up = vec3(0., 1., 0.);
  vec3 uu = normalize(cross(ww, up));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float d = 0., hit = 0.;
  for (int i = 0; i < 120; i++){
    float h = map(ro + rd * d);
    if (h < .0016){ hit = 1.; break; }
    d += max(h, .0008) * .42;
    if (d > dist + 16.) break;
  }

  float L = .016 + .07 * (1. - sp.y) + .028 * sin(sp.x * 8. + t * .3 + sin(sp.y * 6. - t * .22) * 1.6);
  if (hit < .5) L += marineSnow(gl_FragCoord.xy / r.y);

  if (hit > .5){
    vec3 p = ro + rd * d;
    vec2 e = vec2(.0040, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));

    float ndv = clamp(dot(n, -rd), 0., 1.);
    float rim = pow(1. - ndv, 2.25);

    vec3 key = normalize(vec3(-.24, .5, -.82));
    float dif = pow(clamp(dot(n, key), 0., 1.), .8);

    vec3 shaft = normalize(vv * .58 + ww * .72 + uu * -.1);
    float graze = pow(clamp(dot(n, shaft), 0., 1.), 2.6);

    L = .17 + .28 * dif + .60 * rim + .12 * graze;
    L = clamp(L, 0., 1.);
  }

  float clearMask = (1. - smoothstep(clearTo.x, clearTo.x + .15, sp.x))
                  * (1. - smoothstep(clearTo.y, clearTo.y + .12, sp.y));
  L *= 1. - clearMask;
  L *= smoothstep(0., 1., reveal * 1.8 - length(uv) * .8);

  float on = step(b8(gl_FragCoord.xy) + .001, clamp(L, 0., 1.));
  gl_FragColor = vec4(mix(paper, ink, on), 1.);
}
`;

  const stage = document.getElementById("stage");
  const canvas = document.getElementById("gl");
  const heading = document.getElementById("heading");
  const themeBtn = document.getElementById("theme");
  const replayBtn = document.getElementById("replay");
  const root = document.documentElement;

  const gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) {
    stage.insertAdjacentHTML("beforeend", '<p class="corner" style="top:50%;left:50%;transform:translate(-50%,-50%)">WebGL stöds inte i den här webbläsaren.</p>');
    return;
  }

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs) return;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error("Program link error:", gl.getProgramInfoLog(prog));
    return;
  }
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  ["t", "r", "m", "paper", "ink", "reveal", "clearTo"].forEach(n => U[n] = gl.getUniformLocation(prog, n));

  const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const ptr = { x: .5, y: .5, tx: .5, ty: .5 };
  let paper = [0x17 / 255, 0x18 / 255, 0x1a / 255], ink = [0xef / 255, 0xe9 / 255, 0xdc / 255];
  let clearTo = [-1, -1];
  let time = 0, last = performance.now(), frame = 0, raf = 0, revealStart = null;

  let probe;
  function parseColor(css, fallback) {
    if (!probe) {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      probe = c.getContext("2d", { willReadFrequently: true });
    }
    if (!probe) return fallback;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  }

  function readTheme() {
    const cs = getComputedStyle(stage);
    paper = parseColor(cs.backgroundColor, paper);
    ink = parseColor(cs.color, ink);
  }

  function measureClear() {
    const s = stage.getBoundingClientRect();
    if (!s.width || !s.height) { clearTo = [-1, -1]; return; }
    const h = heading.getBoundingClientRect();
    clearTo = [(h.right - s.left + 16) / s.width, (s.bottom - h.top + 16) / s.height];
  }

  let bw = 0, bh = 0;
  function resize() {
    const block = pixelBlock();
    const w = Math.max(1, Math.floor(stage.clientWidth / block));
    const h = Math.max(1, Math.floor(stage.clientHeight / block));
    if (w === bw && h === bh) return false;
    bw = w; bh = h;
    canvas.width = w; canvas.height = h;
    canvas.style.width = (w * block) + "px";
    canvas.style.height = (h * block) + "px";
    gl.viewport(0, 0, w, h);
    return true;
  }

  function revealAt(now) {
    if (reduced && reduced.matches) return 1;
    if (revealStart === null) revealStart = now;
    return Math.min(1, (now - revealStart) / REVEAL_MS);
  }

  function draw(now = performance.now()) {
    if (frame % THEME_REFRESH === 0) { readTheme(); measureClear(); }
    frame++;
    ptr.x += (ptr.tx - ptr.x) * .05;
    ptr.y += (ptr.ty - ptr.y) * .05;
    gl.uniform1f(U.t, time);
    gl.uniform2f(U.r, canvas.width, canvas.height);
    gl.uniform2f(U.m, ptr.x, ptr.y);
    gl.uniform3f(U.paper, paper[0], paper[1], paper[2]);
    gl.uniform3f(U.ink, ink[0], ink[1], ink[2]);
    gl.uniform1f(U.reveal, revealAt(now));
    gl.uniform2f(U.clearTo, clearTo[0], clearTo[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    time += (now - last) / 1000;
    last = now;
    draw(now);
    raf = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  function start() {
    stop();
    if ((reduced && reduced.matches) || document.visibilityState === "hidden") {
      if (reduced && reduced.matches) { frame = 0; draw(); }
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  stage.addEventListener("pointermove", e => {
    const b = stage.getBoundingClientRect();
    ptr.tx = (e.clientX - b.left) / (b.width || 1);
    ptr.ty = 1 - (e.clientY - b.top) / (b.height || 1);
  });

  function setTheme(name) {
    root.setAttribute("data-theme", name);
    themeBtn.textContent = name === "dark" ? "Dark" : "Light";
    frame = 0; readTheme();
    if (!raf) draw();
  }
  themeBtn.addEventListener("click", () => {
    setTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });

  replayBtn.addEventListener("click", () => {
    revealStart = null;
    if (!raf) { frame = 0; draw(); }
  });

  document.addEventListener("visibilitychange", start);
  if (reduced && reduced.addEventListener) reduced.addEventListener("change", start);

  new ResizeObserver(() => { if (resize()) { measureClear(); if (!raf) draw(); } }).observe(stage);

  resize();
  readTheme();
  measureClear();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureClear);
  start();
})();
