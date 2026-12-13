/* Bayer eagle. Same pixel grid and 8x8 Bayer raymarch as the manta:
   one fullscreen triangle, paper/ink from the stage, two CSS pixels per cell.
   The bird holds a soaring glide. Nothing translates, and the camera is fixed. */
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

float sdCapsule(vec3 p, vec3 a, vec3 b, float rad){
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
  return length(pa - ba * h) - rad;
}

// Oscillation that is exactly zero at t = 0, so reduced-motion is the rest pose.
float osc(float w, float phase){
  return sin(t * w + phase) - sin(phase);
}

// Tapered elliptical tube. Radii are half-width / half-height at each end.
float sdTaper(vec3 p, vec3 a, vec3 b, float w0, float w1, float h0, float h1){
  vec3 ab = b - a;
  float L2 = max(dot(ab, ab), 1e-6);
  float f = clamp(dot(p - a, ab) / L2, 0., 1.);
  vec3 tang = ab / sqrt(L2);
  vec3 side = cross(tang, vec3(0., 1., 0.));
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : vec3(1., 0., 0.);
  vec3 up = normalize(cross(side, tang));
  vec3 d = p - (a + ab * f);
  vec2 q = vec2(dot(d, side), dot(d, up));
  vec2 rad = vec2(mix(w0, w1, f), mix(h0, h1, f));
  float k0 = length(q / rad);
  float k1 = length(q / (rad * rad));
  float radial = k0 * (k0 - 1.) / max(k1, 1e-4);
  float along = dot(p - a, tang);
  float seg = sqrt(L2);
  float axial = along < 0. ? -along : (along > seg ? along - seg : 0.);
  if (axial > 0.) return length(vec2(max(radial, 0.), axial));
  return radial;
}

// Inner wing: a broad, nearly parallel plank. Secondaries scallop the
// trailing edge. The outer end tapers into the hand, under the primaries.
#define ARM_FULL 1.08
#define ARM_END  1.34
vec2 armEdge(float x){
  if (x <= ARM_FULL){
    float s = clamp(x / ARM_FULL, 0., 1.);
    float le = .20 - .05 * s + .04 * sin(s * 3.14159);
    float te = -.60 + .05 * s;
    float u = clamp((s - .06) / .90, 0., 1.);
    float f = fract(u * 12.);
    float barb = sqrt(max(sin(f * 3.14159), 0.));
    float gate = smoothstep(0., .12, u) * (1. - smoothstep(.82, 1., u));
    te -= .042 * barb * gate;
    float al = (x - 1.00) / .08;
    le += .045 * exp(-al * al);
    return vec2(le, te);
  }
  float u = clamp((x - ARM_FULL) / (ARM_END - ARM_FULL), 0., 1.);
  float k = u * u * (3. - 2. * u);
  return vec2(mix(.19, -.16, k), mix(-.55, -.16, k));
}

float planform(vec2 p){
  float x = abs(p.x);
  if (x > ARM_END){
    return length(vec2(x - ARM_END, p.y + .16));
  }
  vec2 e = armEdge(x);
  float dx = .016;
  vec2 e1 = armEdge(min(x + dx, ARM_END));
  float dzf = (e1.x - e.x) / dx;
  float dzb = (e1.y - e.y) / dx;
  float dF = (p.y - e.x) / sqrt(1. + dzf * dzf);
  float dB = (e.y - p.y) / sqrt(1. + dzb * dzb);
  return max(dF, dB);
}

float sdArm(vec3 p){
  float x = abs(p.x);
  float d2 = planform(p.xz);
  vec2 e = armEdge(min(x, ARM_END));
  float chord = clamp((e.x - p.z) / max(e.x - e.y, .04), 0., 1.);
  float s = clamp(x / 2.2, 0., 1.);
  // Paper-thin arm, a little thicker at the root where it beds into the body.
  float thick = .018 + .028 * exp(-2.2 * x * x);
  float camber = sin(chord * 3.14159) * (.018 + .02 * exp(-1.6 * x * x));
  float leDrop = exp(-chord * 7.) * .02;
  float midY = camber - leDrop + .02;
  float py = p.y - midY;
  float top = thick + .012 * exp(-chord * chord * 10.);
  float bot = thick * .85;
  float dV = max(py - top, -py - bot);
  vec2 w = vec2(d2, dV);
  float wing = min(max(w.x, w.y), 0.) + length(max(w, 0.));
  // Covert grain: shallow ridges along the feather flow, arm only.
  float flow = sin((x * .55 - p.z) * 32.);
  float mask = smoothstep(.12, .28, x) * (1. - smoothstep(.95, 1.2, x));
  mask *= smoothstep(0., .08, -d2);
  wing += flow * .0065 * mask;
  // Small alula thumb on the leading edge, just inboard of the wrist.
  vec3 aq = vec3(x - 1.02, p.y - .03, p.z - .16);
  wing = smin(wing, sdEllipsoid(aq, vec3(.07, .012, .045)), .03);
  return wing;
}

// One emarginated primary. Width holds through the vane, then necks
// down so the slot opens only on the outer half. The tip curls up.
float sdPrimary(vec3 p, vec3 base, float sweep, float len, float curl){
  vec3 dir = vec3(cos(sweep), 0., -sin(sweep));
  vec3 rel = p - base;
  float along = dot(rel, dir);
  float f = clamp(along / len, 0., 1.);
  float em = smoothstep(.46, 1., f);
  float w = mix(.090, .017, em);
  float h = mix(.020, .007, f);
  float c = smoothstep(.30, 1., f);
  vec3 spine = base + dir * (len * f);
  spine.y += (curl) * c * c;
  vec3 side = vec3(sin(sweep), 0., cos(sweep));
  vec3 d = p - spine;
  vec2 q = vec2(dot(d, side), d.y);
  vec2 rad = vec2(w, h);
  float k0 = length(q / rad);
  float k1 = length(q / (rad * rad));
  float radial = k0 * (k0 - 1.) / max(k1, 1e-4);
  float axial = along < 0. ? -along : (along > len ? along - len : 0.);
  if (axial > 0.) return length(vec2(max(radial, 0.), axial));
  return radial;
}

float sdPrimaries(vec3 p){
  vec3 q = p;
  q.x = abs(q.x);
  float d = 1e4;
  for (int i = 0; i < 6; i++){
    float n = float(i) / 5.;
    float bx = 1.22 - n * .06;
    float bz = .10 - n * .55;
    float sweep = .30 + n * .34;
    float len = 1.08;
    if (i == 1) len = 1.12;
    else if (i == 2) len = 1.02;
    else if (i == 3) len = .88;
    else if (i == 4) len = .72;
    else if (i == 5) len = .56;
    // Outer vanes shiver more. Phase differs so adjacent slots breathe.
    float trem = osc(2.2 + n * 1.3, n * 2.1 + .4) * mix(.030, .008, n);
    float curl = mix(.12, .04, n) + trem;
    d = min(d, sdPrimary(q, vec3(bx, 0., bz), sweep, len, curl));
  }
  return d;
}

float sdBody(vec3 p){
  float torso = sdEllipsoid(p - vec3(0., -.01, -.02), vec3(.24, .125, .30));
  float chest = sdEllipsoid(p - vec3(0., -.055, .14), vec3(.16, .10, .18));
  vec3 sh = vec3(abs(p.x) - .10, p.y - .02, p.z - .08);
  float shoulder = sdEllipsoid(sh, vec3(.26, .075, .16));
  float back = sdEllipsoid(p - vec3(0., .045, -.14), vec3(.14, .06, .20));
  float d = smin(torso, chest, .12);
  d = smin(d, shoulder, .11);
  d = smin(d, back, .10);
  return d;
}

float sdBeak(vec3 q){
  // Deep base, short culmen, hook that drops and turns back. Thick enough
  // that a low camera reads a beak rather than a needle.
  float upper = sdTaper(q, vec3(0., .055, .58), vec3(0., .04, .90), .064, .038, .072, .04);
  float hook  = sdTaper(q, vec3(0., .03, .86), vec3(0., -.1, .72), .036, .014, .04, .014);
  upper = smin(upper, hook, .03);
  float lower = sdTaper(q, vec3(0., .01, .60), vec3(0., -.04, .80), .046, .016, .032, .014);
  return smin(upper, lower, .02);
}

float sdHead(vec3 p){
  vec3 pivot = vec3(0., .04, .34);
  float msk = smoothstep(.26, .46, p.z);
  float yaw = osc(.28, .35) * .075 * msk;
  float pit = osc(.20, 1.15) * .04 * msk;
  vec3 r = p - pivot;
  r.xz = rot(yaw) * r.xz;
  r.yz = rot(pit) * r.yz;
  vec3 q = r + pivot;

  float neck  = sdEllipsoid(q - vec3(0., .025, .32), vec3(.105, .095, .12));
  float skull = sdEllipsoid(q - vec3(0., .055, .48), vec3(.15, .115, .13));
  float crown = sdEllipsoid(q - vec3(0., .145, .47), vec3(.095, .055, .10));
  // Brow shelf. This is what makes the head look like an eagle rather than a dove.
  float brow  = sdEllipsoid(q - vec3(0., .155, .575), vec3(.11, .03, .055));
  float d = smin(neck, skull, .10);
  d = smin(d, crown, .07);
  d = smin(d, brow, .045);
  float eye = length(q - vec3(.098, .085, .56)) - .030;
  eye = min(eye, length(q - vec3(-.098, .085, .56)) - .030);
  d = max(d, -eye);
  d = smin(d, sdBeak(q), .04);
  return d;
}

// Seven broad rectrices. Tips scallop; the root tucks into the rump.
float sdTail(vec3 p){
  vec3 pivot = vec3(0., -.02, -.42);
  float msk = 1. - smoothstep(-.7, -.32, p.z);
  vec3 r = p - pivot;
  r.xz = rot(osc(.22, .8) * .09 * msk) * r.xz;
  r.yz = rot(osc(.17, 1.6) * .05 * msk) * r.yz;
  float d = 1e4;
  for (int i = 0; i < 7; i++){
    float n = (float(i) - 3.) / 3.;
    float ang = n * .78;
    float len = .62 * (1. - .2 * n * n);
    float droop = -.12;
    vec3 dir = normalize(vec3(sin(ang), droop, -cos(ang)));
    vec3 a = vec3(sin(ang) * .05, .0, -.02);
    vec3 b = a + dir * len;
    // Broad rectrices. Tips narrow just enough to scallop the fan.
    d = min(d, sdTaper(r, a, b, .07, .04, .016, .007));
  }
  return d;
}

// Feet pulled up into the belly, talons curled, not dangling.
float sdLegs(vec3 p){
  // Compact feet in the belly feathers. Long legs read as stilts from below.
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float s = i == 0 ? -1. : 1.;
    vec3 foot = vec3(s * .085, -.105, -.10);
    d = min(d, sdEllipsoid(p - foot, vec3(.04, .022, .04)));
    d = min(d, sdCapsule(p, foot, foot + vec3(s * .012, -.018, .012), .008));
  }
  return d;
}

float map(vec3 p){
  // A few degrees of bank, slow enough to feel heavy. Pointer adds a little more.
  float roll = osc(.17, .4) * .08 + (m.x - .5) * .20;
  float pitch = osc(.12, 1.05) * .03 + (m.y - .5) * .12;
  // Nose a little off-axis so a low frontal camera still reads as a 3/4.
  p.xz = rot(-.36) * p.xz;
  p.xy = rot(roll) * p.xy;
  p.yz = rot(pitch) * p.yz;

  // Flat arm, tips lifted. Flex is a slow change of dihedral, not a flap.
  float span = clamp(abs(p.x) / 2.25, 0., 1.);
  float flex = osc(.34, .65) * .03;
  float dih = .02 * span + .14 * smoothstep(.48, 1., span);
  dih += flex * smoothstep(.22, 1., span);
  p.y -= dih;

  float d = sdBody(p);
  d = smin(d, sdArm(p), .08);
  d = smin(d, sdPrimaries(p), .032);
  d = smin(d, sdHead(p), .075);
  d = smin(d, sdTail(p), .055);
  d = smin(d, sdLegs(p), .04);
  return d;
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);
  float portrait = 1. - smoothstep(.88, 1.08, aspect);
  float strip = smoothstep(1.65, 2.15, aspect);

  vec2 cu = uv;
  cu.y -= .05 + .13 * portrait * (1. - strip);
  cu.y -= .03 * strip;

  // Static camera, slightly below a horizontal 3/4, so the wings stay
  // the wide shape and the beak reads in profile.
  float focal = 1.18;
  float elev = -.74;
  float az = .32;
  float dist = mix(3.85, 9.5, portrait);
  elev = mix(elev, -.46, strip);
  az = mix(az, .42, strip);
  dist = mix(dist, 2.95, strip);

  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  vec3 ta = vec3(.0, -.02, -.04);
  ta = mix(ta, vec3(0., 0., -.08), strip);
  vec3 ro = ta + eye * dist;
  vec3 ww = normalize(ta - ro);
  vec3 up = vec3(0., 1., 0.);
  vec3 uu = normalize(cross(ww, up));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float d = 0., hit = 0.;
  vec3 hp = ro;
  for (int i = 0; i < 150; i++){
    hp = ro + rd * d;
    float h = map(hp);
    if (h < .0014){ hit = 1.; break; }
    d += max(h, .0008) * .38;
    if (d > dist + 16.) break;
  }

  // Dusk: dark zenith, a faint horizon, almost empty.
  float horizon = smoothstep(.72, .06, sp.y);
  float drift = sin(sp.x * 6.4 + t * .1 + sin(sp.y * 4.1 - t * .07) * 1.15);
  float L = .012 + horizon * .048 + drift * .011 * horizon;

  if (hit > .5){
    vec3 p = hp;
    vec2 e = vec2(.0036, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));

    float ndv = clamp(dot(n, -rd), 0., 1.);
    float rim = pow(max(1. - ndv, 1e-3), 2.25);

    // Overhead key from behind: curled primaries and the crown take it.
    // The camera sits under the bird, so a low front fill keeps the
    // underside in the dither instead of dropping it out.
    vec3 key = normalize(vec3(.22, .78, -.58));
    float dif = pow(max(dot(n, key), 0.), .85);
    vec3 fill = normalize(vec3(-.16, -.62, .76));
    float fil = pow(max(dot(n, fill), 0.), .8);
    vec3 sky = normalize(vec3(-.15, .95, .12));
    float graze = pow(max(dot(n, sky), 0.), 2.4);

    float headP = smoothstep(.38, .56, p.z) * exp(-p.x * p.x * 16.);
    float tailP = (1. - smoothstep(-.82, -.36, p.z)) * exp(-p.x * p.x * 2.6);
    L = .18 + .12 * headP + .10 * tailP + .22 * dif + .30 * fil + .52 * rim + .08 * graze;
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

  const stage   = document.getElementById("stage");
  const canvas  = document.getElementById("gl");
  const heading = document.getElementById("heading");
  const themeBtn  = document.getElementById("theme");
  const replayBtn = document.getElementById("replay");
  const root = document.documentElement;

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) {
    stage.insertAdjacentHTML("beforeend", '<p class="corner" style="top:50%;left:50%;transform:translate(-50%,-50%)">WebGL stöds inte i den här webbläsaren.</p>');
    return;
  }

  function compile(type, src){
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
  const params = new URLSearchParams(location.search);
  const seek = Number(params.get("t"));
  const holdStill = params.get("still") === "1";

  const ptr = { x: .5, y: .5, tx: .5, ty: .5 };
  let paper = [.09, .094, .102], ink = [.937, .914, .863];
  let clearTo = [-1, -1];
  let time = Number.isFinite(seek) ? seek : 0;
  let last = performance.now(), frame = 0, raf = 0;
  let revealStart = params.get("reveal") === "1" || Number.isFinite(seek) ? performance.now() - REVEAL_MS : null;

  let probe;
  function parseColor(css, fallback){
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

  function readTheme(){
    const cs = getComputedStyle(stage);
    paper = parseColor(cs.backgroundColor, paper);
    ink   = parseColor(cs.color, ink);
  }

  function measureClear(){
    const s = stage.getBoundingClientRect();
    if (!s.width || !s.height) { clearTo = [-1, -1]; return; }
    const h = heading.getBoundingClientRect();
    clearTo = [(h.right - s.left + 16) / s.width, (s.bottom - h.top + 16) / s.height];
  }

  let bw = 0, bh = 0;
  function resize(){
    const block = pixelBlock();
    const w = Math.max(1, Math.floor(stage.clientWidth / block));
    const h = Math.max(1, Math.floor(stage.clientHeight / block));
    if (w === bw && h === bh) return false;
    bw = w; bh = h;
    canvas.width = w; canvas.height = h;
    canvas.style.width  = (w * block) + "px";
    canvas.style.height = (h * block) + "px";
    gl.viewport(0, 0, w, h);
    return true;
  }

  function revealAt(now){
    if (reduced && reduced.matches) return 1;
    if (revealStart === null) revealStart = now;
    return Math.min(1, (now - revealStart) / REVEAL_MS);
  }

  function draw(now = performance.now()){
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

  function tick(now){
    time += (now - last) / 1000;
    last = now;
    draw(now);
    raf = requestAnimationFrame(tick);
  }
  function stop(){ cancelAnimationFrame(raf); raf = 0; }

  function start(){
    stop();
    if (holdStill || (reduced && reduced.matches) || document.visibilityState === "hidden") {
      if (holdStill || (reduced && reduced.matches)) { frame = 0; draw(); }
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

  function setTheme(name){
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
