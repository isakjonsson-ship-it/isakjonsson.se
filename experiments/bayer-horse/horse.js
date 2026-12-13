/* Bayer horse.
   Same grid as the manta: two CSS pixels per Bayer cell, backing store
   not multiplied by devicePixelRatio. One raymarched form, 8×8 Bayer,
   dark paper with a Fresnel rim.

   Transverse gallop, left lead, about 1.55 strides/s — a race gallop
   slowed for weight. Adult proportions: deep chest, heavy quarters, hocks.
   Footfalls: trailing hind, leading hind, trailing fore, leading fore,
   then the collected suspension Muybridge recorded in 1878.
   The camera does not move. The horse gallops on the spot. */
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
  const STRIDE_HZ = 1.55;
  // Extended stride: hind legs back, forelegs reaching. Reads as a gallop when still.
  const STILL_PHASE = 0.36;

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  const FRAG = `
precision highp float;
uniform float t;
uniform vec2  r;
uniform vec3  paper;
uniform vec3  ink;
uniform float reveal;
uniform vec2  clearTo;

#define TAU 6.28318530718
#define STRIDE 1.55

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

float sdTaper(vec3 p, vec3 a, vec3 b, float ra, float rb){
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
  return length(pa - ba * h) - mix(ra, rb, h);
}

float stanceWeight(float u, float duty){
  float a = .055;
  float off = smoothstep(duty - a, duty + a, u);
  float on = smoothstep(1. - a, 1., u);
  return clamp(1. - off + on, 0., 1.);
}

vec2 clampReach(vec2 a, vec2 b, float maxL, float minL){
  vec2 d = b - a;
  float dist = length(d);
  if (dist < 1e-4) return a + vec2(0., -minL);
  float c = clamp(dist, minL, maxL);
  return a + d * (c / dist);
}

// Two-bone joint. sgn > 0 bends toward +x (forward) when the bone points down.
vec2 ikJoint(vec2 a, vec2 b, float l1, float l2, float sgn){
  vec2 delta = b - a;
  float dist = length(delta);
  float maxL = l1 + l2 - .001;
  float minL = abs(l1 - l2) + .001;
  dist = clamp(dist, minL, maxL);
  vec2 dir = delta / max(length(delta), 1e-4);
  float h = (l1 * l1 - l2 * l2 + dist * dist) / (2. * dist);
  float w = sqrt(max(l1 * l1 - h * h, 0.));
  vec2 perp = vec2(-dir.y, dir.x);
  return a + dir * h + perp * (sgn * w);
}

// Columns: stifle, hock, hoof. Hoof y is the fetlock, not the sole.
mat3 hindPose(float u, vec2 hip, float plantX){
  float duty = .30;
  float femur = .40;
  float tibia = .44;
  float cannon = .48;
  float yH = .09;
  float xFront = hip.x + plantX;
  float xBack = hip.x - .50;

  float s = clamp(u / duty, 0., 1.);
  float tiltS = mix(.20, -.58, s);
  vec2 hoofS = vec2(mix(xFront, xBack, s), yH);
  vec2 hockS = hoofS + vec2(-sin(tiltS), cos(tiltS)) * cannon;

  float k = clamp((u - duty) / (1. - duty), 0., 1.);
  float lift = sin(pow(k, .72) * 3.14159265);
  float tiltW = mix(-.58, .20, smoothstep(.42, 1., k)) + lift * 1.05;
  vec2 hoofW = vec2(mix(xBack, xFront, pow(k, .58)), yH + lift * .62);
  vec2 hockW = hoofW + vec2(-sin(tiltW), cos(tiltW)) * cannon;

  float wgt = stanceWeight(u, duty);
  float tilt = mix(tiltW, tiltS, wgt);
  vec2 hoof = mix(hoofW, hoofS, wgt);
  vec2 hock = mix(hockW, hockS, wgt);
  vec2 hockC = clampReach(hip, hock, femur + tibia - .01, abs(femur - tibia) + .02);
  if (length(hockC - hock) > .0001) {
    hock = hockC;
    hoof = hock - vec2(-sin(tilt), cos(tilt)) * cannon;
  }
  vec2 stifle = ikJoint(hip, hock, femur, tibia, 1.);
  return mat3(vec3(stifle, 0.), vec3(hock, 0.), vec3(hoof, 0.));
}

// Columns: elbow, knee, hoof.
mat3 forePose(float u, vec2 shoulder, float reach){
  float duty = .20;
  float hum = .33;
  float forearm = .40;
  float cannon = .46;
  float yH = .09;
  float xFront = shoulder.x + reach;
  float xBack = shoulder.x - .16;

  float s = clamp(u / duty, 0., 1.);
  float tiltS = mix(.50, -.10, s);
  vec2 hoofS = vec2(mix(xFront, xBack, s), yH);
  vec2 kneeS = hoofS + vec2(-sin(tiltS), cos(tiltS)) * cannon;

  float k = clamp((u - duty) / (1. - duty), 0., 1.);
  float lift = sin(pow(k, .78) * 3.14159265);
  float tiltW = mix(-.10, .50, smoothstep(.48, 1., k)) - lift * .92;
  vec2 hoofW = vec2(mix(xBack, xFront, pow(k, .62)), yH + lift * .46);
  vec2 kneeW = hoofW + vec2(-sin(tiltW), cos(tiltW)) * cannon;

  float wgt = stanceWeight(u, duty);
  float tilt = mix(tiltW, tiltS, wgt);
  vec2 hoof = mix(hoofW, hoofS, wgt);
  vec2 knee = mix(kneeW, kneeS, wgt);
  vec2 kneeC = clampReach(shoulder, knee, hum + forearm - .01, abs(hum - forearm) + .02);
  if (length(kneeC - knee) > .0001) {
    knee = kneeC;
    hoof = knee - vec2(-sin(tilt), cos(tilt)) * cannon;
  }
  vec2 elbow = ikJoint(shoulder, knee, hum, forearm, -1.);
  return mat3(vec3(elbow, 0.), vec3(knee, 0.), vec3(hoof, 0.));
}

float gFlex, gRock, gEar, gTailLift, gCycle;
vec2 gRoot, gHip, gShoulder, gWithers, gPoll, gNose, gDock;
vec2 gRHs, gRHh, gRHf, gLHs, gLHh, gLHf;
vec2 gRFe, gRFk, gRFf, gLFe, gLFk, gLFf;

void computePose(){
  gCycle = fract(t * STRIDE);

  // Collected at the suspension (~0.93), long and low through the supports.
  gFlex = .5 + .5 * cos((gCycle - .93) * TAU);
  gRock = .085 * sin((gCycle - .08) * TAU);
  float bob = .055 * cos((gCycle - .93) * TAU);
  gRoot = vec2(.04 * sin((gCycle - .12) * TAU), 1.22 + bob);

  float spread = mix(.09, -.04, gFlex);
  gHip = gRoot + rot(gRock) * vec2(-.52 - spread, .16);
  gShoulder = gRoot + rot(gRock) * vec2(.46 + spread * .7, -.02);
  gWithers = gShoulder + rot(gRock) * vec2(-.08, .30 + .06 * gFlex);
  gDock = gRoot + rot(gRock) * vec2(-.66 - spread, .14);

  // Arched crest when collected, stretched and lower when the forehand reaches.
  float neckAng = mix(.48, .92, gFlex) + gRock * 1.2;
  gPoll = gWithers + vec2(cos(neckAng), sin(neckAng)) * .50;
  float nod = -.14 * sin((gCycle - .58) * TAU);
  float headAng = neckAng - 1.05 + nod;
  gNose = gPoll + vec2(cos(headAng), sin(headAng)) * .52;

  gEar = mix(1.28, 1.50, gFlex);
  gTailLift = mix(-.06, .20, gFlex);

  // Left lead. Local phase 0 is the hoof strike.
  mat3 rh = hindPose(fract(gCycle - .00), gHip, .06);
  mat3 lh = hindPose(fract(gCycle - .15), gHip, .16);
  mat3 rf = forePose(fract(gCycle - .52), gShoulder, .34);
  mat3 lf = forePose(fract(gCycle - .66), gShoulder, .50);
  gRHs = rh[0].xy; gRHh = rh[1].xy; gRHf = rh[2].xy;
  gLHs = lh[0].xy; gLHh = lh[1].xy; gLHf = lh[2].xy;
  gRFe = rf[0].xy; gRFk = rf[1].xy; gRFf = rf[2].xy;
  gLFe = lf[0].xy; gLFk = lf[1].xy; gLFf = lf[2].xy;
}

float sdLeg(vec3 p, vec2 root, vec2 mid, vec2 low, vec2 hoof, float z, float hind){
  vec3 A = vec3(root, z);
  vec3 B = vec3(mid, z);
  vec3 C = vec3(low, z);
  vec3 H = vec3(hoof, z);
  float upR = hind > .5 ? .115 : .088;
  float d = sdTaper(p, A, B, upR, upR * .7);
  d = smin(d, sdTaper(p, B, C, hind > .5 ? .072 : .058, .046), .06);
  d = smin(d, sdTaper(p, C, H, .046, .034), .045);

  vec2 bone = H.xy - C.xy;
  float bl = length(bone);
  vec2 nrm = bl > 1e-4 ? bone / bl : vec2(0., -1.);
  // Fetlock sits just above the hoof and breaks the cannon line.
  vec3 fet = H - vec3(nrm * .02, 0.);
  d = smin(d, length(p - fet) - .042, .035);
  vec3 toe = H + vec3(nrm * .055 + vec2(.02, -.01), 0.);
  d = smin(d, sdTaper(p, H, toe, .04, .055), .03);

  if (hind > .5) d = smin(d, length(p - C + vec3(.055, -.01, 0.)) - .058, .045);
  else d = smin(d, length(p - C - vec3(.04, .01, 0.)) - .044, .04);
  return d;
}

float sdNeckHead(vec3 p){
  vec3 w = vec3(gWithers, 0.);
  vec3 poll = vec3(gPoll, 0.);
  vec3 nose = vec3(gNose, 0.);
  vec2 nd = gPoll - gWithers;
  float nl = length(nd);
  nd = nl > 1e-4 ? nd / nl : vec2(1., 0.);
  vec2 dorsal = vec2(-nd.y, nd.x);
  if (dorsal.y < 0.) dorsal = -dorsal;

  float d = sdTaper(p, w, poll, .20, .125);
  vec3 crestW = w + vec3(dorsal * .09, 0.);
  vec3 crestP = poll + vec3(dorsal * .055, 0.);
  d = smin(d, sdTaper(p, crestW, crestP, .07, .03), .06);

  vec2 hd = gNose - gPoll;
  float hl = length(hd);
  hd = hl > 1e-4 ? hd / hl : vec2(1., 0.);
  vec3 skull = poll + vec3(hd * .16, 0.);
  d = smin(d, sdEllipsoid(p - skull, vec3(.22, .145, .11)), .08);
  vec3 muzzle = poll + vec3(hd * .34, 0.);
  d = smin(d, sdEllipsoid(p - muzzle, vec3(.15, .07, .055)), .055);
  d = smin(d, sdEllipsoid(p - nose, vec3(.07, .05, .045)), .04);

  vec2 ventral = vec2(-hd.y, hd.x);
  if (ventral.y > 0.) ventral = -ventral;
  vec3 jaw = poll + vec3(hd * .30 + ventral * .09, 0.);
  d = smin(d, sdEllipsoid(p - jaw, vec3(.15, .06, .06)), .05);

  // A few mane strands along the crest, lagging the neck.
  float mane = 1e3;
  for (int i = 0; i < 3; i++){
    float f = float(i) / 2.;
    float hang = .03 + .05 * f;
    float lag = sin((gCycle * TAU) - f * 1.1) * .025 * f;
    vec3 a = mix(crestW, crestP, .15 + .7 * f);
    vec3 b = a + vec3(-dorsal * hang + vec2(lag, -hang), (float(i) - 1.) * .025);
    mane = min(mane, sdTaper(p, a, b, .022, .008));
  }
  d = min(d, mane);

  float ears = 1e3;
  for (int i = 0; i < 2; i++){
    float s = i == 0 ? 1. : -1.;
    vec3 base = poll + vec3(dorsal * .03 + hd * .01, s * .05);
    vec3 tip = base + vec3(cos(gEar) * .22, sin(gEar), s * .18) * .2;
    ears = min(ears, sdTaper(p, base, tip, .028, .008));
  }
  d = min(d, ears);
  return d;
}

float sdTail(vec3 p){
  vec3 prev = vec3(gDock, 0.);
  float d = 1e3;
  for (int i = 0; i < 4; i++){
    float f = float(i + 1) / 4.;
    float wag = sin((gCycle - f * .16) * TAU) * .03 * f;
    float y = gTailLift * f * .42 + sin((gCycle - .25 - f) * TAU) * .04 * f;
    vec3 cur = vec3(gDock, 0.) + vec3(-.78 * f, y, wag);
    float r0 = mix(.07, .03, f);
    float r1 = mix(.05, .016, f);
    d = min(d, sdTaper(p, prev, cur, r0, r1));
    // A second, thinner strand so the tail reads as hair.
    vec3 side = cur + vec3(.02 * f, -.03 * f, .04 * f);
    d = min(d, sdTaper(p, prev + vec3(0., -.01, .02), side, r0 * .55, r1 * .7));
    prev = cur;
  }
  return d;
}

float map(vec3 p){
  vec2 local = rot(-gRock) * (p.xy - gRoot);
  vec3 q = vec3(local, p.z);
  float arch = .03 * gFlex;

  float d = sdEllipsoid(q - vec3(-.04, -.02 + arch, 0.), vec3(.64, .30, .26));
  d = smin(d, sdEllipsoid(q - vec3(.42, -.08, 0.), vec3(.32, .34, .22)), .16);
  d = smin(d, sdEllipsoid(q - vec3(-.46, .06 + arch, 0.), vec3(.34, .26, .24)), .16);
  d = smin(d, sdEllipsoid(q - vec3(.08, .24 + arch, 0.), vec3(.20, .09, .12)), .1);
  d = smin(d, sdEllipsoid(q - vec3(.30, .04, 0.), vec3(.20, .18, .18)), .11);

  d = smin(d, sdNeckHead(p), .09);

  d = smin(d, sdLeg(p, gHip, gRHs, gRHh, gRHf, -.13, 1.), .065);
  d = smin(d, sdLeg(p, gHip, gLHs, gLHh, gLHf, .13, 1.), .065);
  d = smin(d, sdLeg(p, gShoulder, gRFe, gRFk, gRFf, -.10, 0.), .06);
  d = smin(d, sdLeg(p, gShoulder, gLFe, gLFk, gLFf, .10, 0.), .06);

  d = min(d, sdTail(p));
  return d;
}

bool sphereSpan(vec3 ro, vec3 rd, vec3 c, float R, out float t0, out float t1){
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + R * R;
  if (h < 0.) return false;
  h = sqrt(h);
  t0 = -b - h;
  t1 = -b + h;
  return t1 > 0.;
}

float burst(float u){
  return smoothstep(.26, .34, u) * (1. - smoothstep(.40, .58, u));
}

float speck(vec3 ro, vec3 rd, vec3 c, float rad, float travel, float didHit){
  float along = dot(c - ro, rd);
  if (along < .15) return 0.;
  if (didHit > .5 && along > travel - .04) return 0.;
  vec3 q = ro + rd * along - c;
  return exp(-dot(q, q) / max(rad * rad, 1e-4));
}

void main(){
  computePose();

  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);
  float portrait = 1. - smoothstep(.82, 1.12, aspect);
  float wide = smoothstep(1.45, 1.95, aspect);

  vec2 cu = uv;
  // Portrait sits just above the title, without floating in the top third.
  // Lift the horse off the title. A wide stage also shifts it to the right.
  cu.y -= .08 + .04 * portrait;
  cu.x -= .10 * (1. - portrait);

  float focal = mix(1.4, 1.22, portrait);
  // Negative elevation puts the camera below the withers: a low, still angle.
  float elev = mix(-.16, -.06, portrait);
  float az = mix(.42, .55, portrait);
  float camD = mix(5.6, 7.4, portrait);
  camD = mix(camD, 5.35, wide);

  vec3 ta = vec3(mix(.28, .06, portrait), mix(1.05, .98, portrait), 0.);
  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  vec3 ro = ta + eye * camD;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0., 1., 0.)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float t0, t1, travel = 0., hit = 0.;
  bool boxed = sphereSpan(ro, rd, vec3(.1, 1.15, 0.), 3.3, t0, t1);
  if (boxed){
    travel = max(t0, 0.);
    for (int i = 0; i < 72; i++){
      if (travel > t1) break;
      float h = map(ro + rd * travel);
      if (h < .0018){ hit = 1.; break; }
      travel += max(h, .0008) * .75;
    }
  }

  float L = .016 + .07 * (1. - sp.y) + .028 * sin(sp.x * 8. + t * .3 + sin(sp.y * 6. - t * .22) * 1.6);

  if (hit > .5){
    vec3 p = ro + rd * travel;
    vec2 e = vec2(.0035, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));
    float ndv = clamp(dot(n, -rd), 0., 1.);
    float rim = pow(1. - ndv, 2.25);
    vec3 key = normalize(vec3(.2, .72, .46));
    float dif = pow(clamp(dot(n, key), 0., 1.), .85);
    vec3 shaft = normalize(vv * .55 + ww * .76 + uu * -.08);
    float graze = pow(clamp(dot(n, shaft), 0., 1.), 2.6);
    L = .16 + .28 * dif + .62 * rim + .12 * graze;
    L = clamp(L, 0., 1.);
  } else if (rd.y < -.02){
    float tg = -ro.y / rd.y;
    if (tg > .4 && tg < 28.){
      vec3 g = ro + rd * tg;
      float oval = g.x * g.x * .20 + g.z * g.z * 1.5;
      float pool = exp(-oval) * .048;
      float contact = exp(-(g.x * g.x * .85 + g.z * g.z * 3.2));
      L += pool * (1. - contact * .72);
    }
  }

  float uRH = fract(gCycle);
  float uLH = fract(gCycle - .15);
  float dust = 0.;
  dust += burst(uRH) * speck(ro, rd, vec3(gRHf.x - .1, .05, -.13), .07, travel, hit);
  dust += burst(uLH) * speck(ro, rd, vec3(gLHf.x - .1, .05, .13), .07, travel, hit);
  L += dust * .16;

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

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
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
  ["t", "r", "paper", "ink", "reveal", "clearTo"].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });

  const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const phaseQuery = (function () {
    const q = new URLSearchParams(location.search).get("phase");
    if (q == null || q === "") return null;
    const n = Number(q);
    if (!isFinite(n)) return null;
    return ((n % 1) + 1) % 1;
  })();

  let paper = [23 / 255, 24 / 255, 26 / 255];
  let ink = [239 / 255, 233 / 255, 220 / 255];
  let clearTo = [-1, -1];
  let time = phaseQuery != null ? phaseQuery / STRIDE_HZ : 0;
  let last = performance.now();
  let frame = 0;
  let raf = 0;
  let revealStart = null;
  let checked = false;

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
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = (w * block) + "px";
    canvas.style.height = (h * block) + "px";
    gl.viewport(0, 0, w, h);
    return true;
  }

  function heldStill() {
    return (reduced && reduced.matches) || phaseQuery != null;
  }

  function revealAt(now) {
    if (heldStill()) return 1;
    if (revealStart === null) revealStart = now;
    return Math.min(1, (now - revealStart) / REVEAL_MS);
  }

  function draw(now) {
    if (now == null) now = performance.now();
    if (frame % THEME_REFRESH === 0) { readTheme(); measureClear(); }
    frame++;
    const shown = heldStill()
      ? (phaseQuery != null ? phaseQuery / STRIDE_HZ : STILL_PHASE / STRIDE_HZ)
      : time;
    gl.uniform1f(U.t, shown);
    gl.uniform2f(U.r, canvas.width, canvas.height);
    gl.uniform3f(U.paper, paper[0], paper[1], paper[2]);
    gl.uniform3f(U.ink, ink[0], ink[1], ink[2]);
    gl.uniform1f(U.reveal, revealAt(now));
    gl.uniform2f(U.clearTo, clearTo[0], clearTo[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!checked) {
      checked = true;
      const err = gl.getError();
      if (err) console.error("WebGL error", err);
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    time += dt;
    last = now;
    draw(now);
    raf = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  function start() {
    stop();
    if (heldStill() || document.visibilityState === "hidden") {
      if (heldStill()) { frame = 0; draw(); }
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function setTheme(name) {
    root.setAttribute("data-theme", name);
    themeBtn.textContent = name === "dark" ? "Dark" : "Light";
    frame = 0;
    readTheme();
    if (!raf) draw();
  }
  themeBtn.addEventListener("click", function () {
    setTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });

  replayBtn.addEventListener("click", function () {
    revealStart = null;
    if (!raf) { frame = 0; draw(); }
  });

  document.addEventListener("visibilitychange", start);
  if (reduced && reduced.addEventListener) reduced.addEventListener("change", start);

  new ResizeObserver(function () {
    if (resize()) { measureClear(); if (!raf) draw(); }
  }).observe(stage);

  resize();
  readTheme();
  measureClear();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureClear);
  start();
})();
