/* Dark-mode Bayer manta ray for the landing hero.
   The fragment shader is the same source as experiments/bayer-manta-ray/index.html,
   drawn on the same Bayer pixel grid. Lighting stays low-key — dark interior,
   Fresnel rim, grazing shaft — so the ray emerges from the page colour through
   Bayer dots. The landing adds one block, glowReveal(), driven by the existing
   reveal uniform. With no lab params, that block does not change the ray, the
   light, or the resting frame.

   mountBayerManta(stage, canvas, pointerTarget, options) takes an optional
   options.params object (the lab mutates it in place). With no params, every
   extra uniform stays off and the landing frame is the original shader. */
(function () {
  "use strict";

  // Bayer cell in CSS pixels. Wide screens match the site's 800px dock
  // breakpoint; phones use the smaller cell. The backing store is not
  // multiplied by devicePixelRatio.
  function landingCellSize() {
    var wide = window.matchMedia && window.matchMedia("(min-width: 800px)").matches;
    return wide ? 4 : 3;
  }
  window.mantaCellSize = landingCellSize;

  // Landing look. Paper matches --stage; ink and frame match landing.css.
  // Lighting stays the original low-key values.
  window.mantaLanding = {
    bayer: 8,
    dither: true,
    paper: "#221a14",
    ink: "#f5ecdb",
    frame: "#2d221a",
    contrast: 1,
    gamma: 1,
    keyAz: -163.7,
    keyEl: 30.3,
    key: 0.28,
    floor: 0.17,
    rim: 0.6,
    rimPow: 2.25,
    shaft: 0.12,
    haze: 1,
    exposure: 1,
    distance: 1.1,
    speed: 0.95,
    span: 1.04,
    sweep: 1.2,
    tip: 1.03,
    wing: 1.08,
    disc: 1.35,
    wave: 0.95,
    waveLen: 1.55,
    lobe: 0.55,
    curl: 0,
    width: 1.34,
    length: 1,
    tail: 1.31,
    whip: 1.19,
    anhedral: 1.16
  };
  const REVEAL_MS = 1600;
  const THEME_REFRESH = 30;

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  const FRAG = `
precision highp float;
uniform float t;        // time (s)
uniform vec2  r;        // canvas size in pixels
uniform vec2  m;        // smoothed pointer, 0..1, origin bottom-left
uniform vec3  paper;
uniform vec3  ink;
uniform float reveal;   // 0..1
uniform float spark;    // 0..1 pointer colour, after the intro
uniform vec2  clearTo;  // far corner of the heading, fraction of surface from bottom-left
uniform float uLive;    // 1 only while a lab override is actually off the defaults
uniform float uBayer;   // 2, 4, or 8
uniform float uDither;  // 1 Bayer step, 0 smooth grey
uniform float uContrast;
uniform float uGamma;
uniform float uExposure;
uniform float uFloor;
uniform float uKey;
uniform float uRim;
uniform float uRimPow;
uniform float uShaft;
uniform float uHaze;
uniform vec3  uKeyDir;
uniform float uDist;
uniform float uForm;     // 1 only while a form slider leaves the landing ray
uniform float uSpan;
uniform float uSweep;
uniform float uTip;
uniform float uWing;
uniform float uDisc;
uniform float uWave;
uniform float uWaveLen;
uniform float uLobe;
uniform float uCurl;
uniform float uWidth;
uniform float uLength;
uniform float uTail;
uniform float uWhip;
uniform float uAnhedral;

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// Recursive 8x8 Bayer threshold matrix: b2 -> b4 -> b8
float b2(vec2 a){ a = floor(a); return fract(a.x * .5 + a.y * a.y * .75); }
float b4(vec2 a){ return b2(.5 * a) * .25 + b2(a); }
float b8(vec2 a){ return b4(.5 * a) * .25 + b2(a); }

float sparkHash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float smin(float a, float b, float k){
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}

float sdEllipsoid(vec3 p, vec3 rad){
  float k0 = length(p / rad);
  float k1 = length(p / (rad * rad));
  return k0 * (k0 - 1.) / max(k1, 1e-4);
}

// Wing planform in the xz plane. +z is the head.
// The leading edge carries the roots of the cephalic lobes and a mouth notch.
#define TIP 2.08
#define RATE .64

vec2 edges(float x){
  float s = clamp(x / TIP, 0., 1.);
  float zf = mix(.74, -.58, pow(s, 1.32));
  float zb = mix(-.56, -1.05, pow(s, 1.5));
  float u = (x - .28) / .155;
  float lobe = exp(-u * u);
  zf += .22 * lobe;
  zf -= .12 * exp(-x * x * 16.);
  float mid = (zf + zb) * .5;
  float pinch = smoothstep(.36, 1., s);
  pinch *= pinch;
  float k = pinch * .92;
  return vec2(mix(zf, mid, k), mix(zb, mid, k));
}

float planform(vec2 p){
  float x = abs(p.x);
  if (x > TIP){
    vec2 e = edges(TIP);
    return length(vec2(x - TIP, p.y - (e.x + e.y) * .5));
  }
  vec2 e = edges(x);
  float dx = .02;
  vec2 e1 = edges(min(x + dx, TIP));
  float dzf = (e1.x - e.x) / dx;
  float dzb = (e1.y - e.y) / dx;
  float dF = (p.y - e.x) / sqrt(1. + dzf * dzf);
  float dB = (e.y - p.y) / sqrt(1. + dzb * dzb);
  return max(dF, dB);
}

// Sculpted planform. Only called while a form slider is off the landing ray.
float formTip(){ return TIP * clamp(uSpan, .78, 1.28); }

vec2 edgesF(float x){
  float tip = formTip();
  float s = clamp(x / tip, 0., 1.);
  float zf = mix(.74, -.58, pow(s, 1.32 * clamp(uTip, .65, 1.65)));
  float zb = mix(-.56, -1.05, pow(s, 1.5));
  float sweepT = clamp(1. - clamp(uSweep, .55, 1.35), -.45, .75);
  zf = mix(zf, zb + .1, sweepT);
  float midE = (zf + zb) * .5;
  float halfC = max((zf - zb) * .5 * clamp(uLength, .75, 1.35), .05);
  zf = midE + halfC;
  zb = midE - halfC;
  float u = (x - .28) / .155;
  float lobe = exp(-u * u);
  zf += .22 * lobe;
  zf -= .12 * exp(-x * x * 16.);
  float mid = (zf + zb) * .5;
  float pinch = smoothstep(clamp(.36 * clamp(uWidth, .72, 1.4), .2, .72), 1., s);
  pinch *= pinch;
  float k = pinch * .92;
  return vec2(mix(zf, mid, k), mix(zb, mid, k));
}

float planformF(vec2 p){
  float tip = formTip();
  float x = abs(p.x);
  if (x > tip){
    vec2 e = edgesF(tip);
    return length(vec2(x - tip, p.y - (e.x + e.y) * .5));
  }
  vec2 e = edgesF(x);
  float dx = .02;
  vec2 e1 = edgesF(min(x + dx, tip));
  float dzf = (e1.x - e.x) / dx;
  float dzb = (e1.y - e.y) / dx;
  float dF = (p.y - e.x) / sqrt(1. + dzf * dzf);
  float dB = (e.y - p.y) / sqrt(1. + dzb * dzb);
  return max(dF, dB);
}

// Cambered wing: thick through the torso, paper-thin at the tips,
// with a keel, a round leading edge, and a groove along the wing root.
float disc(vec3 p){
  float x = abs(p.x);
  float d2 = planform(p.xz);
  float depth = clamp(-d2, 0., 1.);
  vec2 e = edges(min(x, TIP));
  float chord = clamp((e.x - p.z) / max(e.x - e.y, .05), 0., 1.);
  float central = exp(-.85 * x * x);

  float halfT = .011 + .10 * smoothstep(0., .1, depth) * (.18 + .82 * central);
  float arch = sin(chord * 3.1416) * (.03 + .034 * central);
  float leDrop = exp(-chord * 8.5) * .045;
  float midY = arch - leDrop;

  float keel = exp(-34. * x * x) * smoothstep(.62, .0, p.z) * smoothstep(-1.05, -.2, p.z);
  float leRound = exp(-chord * chord * 11.) * .03;
  float fold = (x - .48) * 2.5;
  float shoulder = exp(-fold * fold) * smoothstep(.12, .48, depth);
  float top = halfT + keel * .1 + leRound - shoulder * .045;
  float bellyArch = exp(-3. * x * x) * sin(chord * 3.1416);
  float bot = halfT * .72 + bellyArch * .022;

  float py = p.y - midY;
  float dV = max(py - top, -py - bot);
  vec2 w = vec2(d2, dV);
  float body = min(max(w.x, w.y), 0.) + length(max(w, 0.));

  // Five soft gill grooves on the belly, shallow enough to march.
  float gills = exp(-2.5 * x * x)
              * smoothstep(.18, -.06, p.z)
              * smoothstep(-.82, -.28, p.z)
              * smoothstep(.02, -.08, py);
  body += sin((p.z + .16) * 23.) * .012 * gills;
  return body;
}

// Low dorsal fin, raked back onto the tail base.
float dorsal(vec3 p){
  vec3 q = p - vec3(0., .2, -.5);
  q.yz = rot(-.75) * q.yz;
  return sdEllipsoid(q, vec3(.03, .13, .24));
}

float discF(vec3 p){
  float tip = formTip();
  float x = abs(p.x);
  float d2 = planformF(p.xz);
  float depth = clamp(-d2, 0., 1.);
  vec2 e = edgesF(min(x, tip));
  float chord = clamp((e.x - p.z) / max(e.x - e.y, .05), 0., 1.);
  float xw = x / clamp(uWidth, .72, 1.4);
  float central = exp(-.85 * xw * xw);
  float discT = clamp(uDisc, .6, 1.65);
  float wingT = clamp(uWing, .55, 1.7);
  float halfT = discT * (.011 + wingT * .10 * smoothstep(0., .1, depth) * (.18 + .82 * central));
  float arch = sin(chord * 3.1416) * (.03 + .034 * central);
  float leDrop = exp(-chord * 8.5) * .045;
  float midY = arch - leDrop;
  float keel = exp(-34. * xw * xw) * smoothstep(.62, .0, p.z) * smoothstep(-1.05, -.2, p.z);
  float leRound = exp(-chord * chord * 11.) * .03;
  float fold = (x - .48) * 2.5;
  float shoulder = exp(-fold * fold) * smoothstep(.12, .48, depth);
  float top = halfT + keel * .1 + leRound - shoulder * .045;
  float bellyArch = exp(-3. * xw * xw) * sin(chord * 3.1416);
  float bot = halfT * .72 + bellyArch * .022;
  float py = p.y - midY;
  float dV = max(py - top, -py - bot);
  vec2 w = vec2(d2, dV);
  float body = min(max(w.x, w.y), 0.) + length(max(w, 0.));
  float gills = exp(-2.5 * xw * xw)
              * smoothstep(.18, -.06, p.z)
              * smoothstep(-.82, -.28, p.z)
              * smoothstep(.02, -.08, py);
  body += sin((p.z + .16) * 23.) * .012 * gills;
  return body;
}

// Cephalic lobes: long enough to frame the mouth, short enough to stay fins.
float cephalic(vec3 p){
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float sgn = i == 0 ? -1. : 1.;
    vec3 q = p - vec3(sgn * .24, -.025, .68);
    float z = clamp(q.z, 0., .38);
    float f = z / .38;
    vec3 c = vec3(sgn * (-.02 - .09 * f), -.03 - .08 * f * f, z);
    d = min(d, length(q - c) - mix(.048, .02, f));
  }
  return d;
}

float cephalicF(vec3 p){
  float lobe = clamp(uLobe, .55, 1.55);
  float curl = clamp(uCurl, 0., 1.7);
  float spread = .24 * clamp(uWidth, .72, 1.4);
  float headZ = .68 * clamp(uLength, .75, 1.35);
  float lobeLen = .38 * lobe;
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float sgn = i == 0 ? -1. : 1.;
    vec3 q = p - vec3(sgn * spread, -.025, headZ);
    float z = clamp(q.z, 0., lobeLen);
    float f = z / max(lobeLen, .08);
    vec3 c = vec3(sgn * (-.02 - .09 * f * curl), -.03 - .08 * f * f * curl, z);
    float rad = max(mix(.048, .02, f) * lobe, .012);
    d = min(d, length(q - c) - rad);
  }
  return d;
}

// Long whip. Quiet at the root, a delayed wave toward the tip.
float whip(vec3 p){
  float z0 = -.48;
  float z1 = -3.65;
  float z = clamp(p.z, z1, z0);
  float f = clamp((z0 - z) / (z0 - z1), 0., 1.);
  float env = smoothstep(.03, .24, f);
  float wy = sin(f * 3.4 - t * RATE * .62 - 1.15) * .34 * env * f;
  float wx = sin(f * 1.7 - t * .24 + .6) * .14 * f * f;
  float rad = mix(.052, .016, pow(f, .72));
  return length(p - vec3(wx, wy - .02 * f, z)) - rad;
}

float whipF(vec3 p){
  float z0 = -.48;
  float z1 = z0 + (-3.65 - z0) * clamp(uTail, .4, 1.4);
  float thick = clamp(uWhip, .55, 1.7);
  float z = clamp(p.z, z1, z0);
  float f = clamp((z0 - z) / max(z0 - z1, .2), 0., 1.);
  float env = smoothstep(.03, .24, f);
  float wy = sin(f * 3.4 - t * RATE * .62 - 1.15) * .34 * env * f;
  float wx = sin(f * 1.7 - t * .24 + .6) * .14 * f * f;
  float rad = max(mix(.052, .016, pow(f, .72)) * thick, .01);
  return length(p - vec3(wx, wy - .02 * f, z)) - rad;
}

float sdRay(vec3 p){
  if (uForm > .5) {
    float d = discF(p);
    d = smin(d, dorsal(p), .1);
    d = smin(d, cephalicF(p), .09);
    d = smin(d, whipF(p), .09);
    return d;
  }
  float d = disc(p);
  d = smin(d, dorsal(p), .1);
  d = smin(d, cephalic(p), .09);
  d = smin(d, whip(p), .09);
  return d;
}

float map(vec3 p){
  float aspect = r.x / max(r.y, 1.);
  float strip = smoothstep(1.65, 2.15, aspect);

  // Same rate as the wing wave. Positive while the wings are pressed down,
  // so the body lifts a little on the downstroke.
  float wingBeat = sin(t * RATE);
  p.y -= .085 * wingBeat;
  p.y -= .032 * sin(t * .24 + 1.1);
  p.x -= .11 * sin(t * .27);

  // The same calm horizontal 3/4 on every screen. A short wide banner levels it.
  float roll = .18;
  roll = mix(roll, .05, strip);
  roll += .1 * sin(t * .16) * (1. - .8 * strip);
  roll += (m.x - .5) * .52;

  float pitch = .05;
  pitch = mix(pitch, .03, strip);
  pitch += .032 * sin(t * .22 + .45) * (1. - strip);
  pitch += (m.y - .5) * .4;

  float yaw = -.12;
  yaw = mix(yaw, .04, strip);
  yaw += (m.x - .5) * .2;

  p.xz = rot(yaw) * p.xz;
  p.xy = rot(roll) * p.xy;
  p.yz = rot(pitch) * p.yz;

  if (uForm > .5) {
    float tipS = formTip();
    float u = clamp(abs(p.x) / tipS, 0., 1.);
    p.y += .38 * clamp(uAnhedral, .2, 1.55) * u * u;
    p.y -= u * u * clamp(p.z + .08, -.45, .65) * .26;
    float env = smoothstep(.04, .38, u);
    float env2 = env * env;
    float tip = smoothstep(.52, 1., u);
    float freq = clamp(uWaveLen, .7, 1.7);
    float phase = u * (2.85 / freq) - p.z * (.95 / freq) - t * RATE;
    float flap = sin(phase) * .82 + sin(phase * 2. + 1.15) * .18;
    float amp = clamp(uWave, 0., 1.35);
    p.y -= flap * .82 * env2 * amp;
    p.z += flap * .18 * env2 * amp;
    p.y -= cos(phase) * clamp(-p.z, 0., .75) * .11 * env * amp;
    float ang = sin(phase - 1.1) * .78 * tip * tip * amp;
    float piv = mix(.08, -.62, u);
    float c = cos(ang), s = sin(ang);
    float y = p.y;
    float z = p.z - piv;
    p.y = y * c - z * s;
    p.z = piv + y * s + z * c;
    return sdRay(p);
  }

  float u = clamp(abs(p.x) / TIP, 0., 1.);
  p.y += .38 * u * u;                                              // resting anhedral
  p.y -= u * u * clamp(p.z + .08, -.45, .65) * .26;                // washout twist

  // Slow silk wave: long wavelength, calm at the root, deeper at the tip.
  float env = smoothstep(.04, .38, u);
  float env2 = env * env;
  float tip = smoothstep(.52, 1., u);
  float phase = u * 2.85 - p.z * .95 - t * RATE;
  float flap = sin(phase) * .82 + sin(phase * 2. + 1.15) * .18;

  p.y -= flap * .82 * env2;
  p.z += flap * .18 * env2;
  p.y -= cos(phase) * clamp(-p.z, 0., .75) * .11 * env;            // trailing edge lags

  // Tip curl, a beat behind the main wave.
  float ang = sin(phase - 1.1) * .78 * tip * tip;
  float piv = mix(.08, -.62, u);
  float c = cos(ang), s = sin(ang);
  float y = p.y;
  float z = p.z - piv;
  p.y = y * c - z * s;
  p.z = piv + y * s + z * c;

  return sdRay(p);
}

// One-shot landing reveal. Kept in this function so a change to the raymarch
// only has to keep the glowReveal(L) call at the end of main.
// reveal >= 1 returns the resting monochrome frame. A quiet pointer spark
// can still tint a few nearby Bayer cells with the same six colours.
// Six flat colours ride the Bayer cells as they first resolve, then cool to ink.
vec3 pal(float i){
  vec3 c = vec3(.36, .60, .56);
  c = mix(c, vec3(.50, .38, .72), step(.5, i));
  c = mix(c, vec3(.72, .36, .58), step(1.5, i));
  c = mix(c, vec3(.78, .48, .54), step(2.5, i));
  c = mix(c, vec3(.74, .34, .36), step(3.5, i));
  c = mix(c, vec3(.78, .52, .34), step(4.5, i));
  return c;
}

float revealMask(vec2 frag){
  vec2 uv = (frag - .5 * r) / r.y;
  return smoothstep(0., 1., reveal * 1.8 - length(uv) * .8);
}

float cellThr(vec2 frag){
  float thr = b8(frag);
  if (uLive > .5 && uBayer < 6.) thr = uBayer < 3. ? b2(frag) : b4(frag);
  return thr;
}

vec3 glowReveal(float L){
  float lit = clamp(L, 0., 1.);
  float thr = cellThr(gl_FragCoord.xy);
  if (uLive > .5 && uDither < .5) {
    float shown = lit * (reveal >= 1. ? 1. : revealMask(gl_FragCoord.xy));
    return mix(paper, ink, shown);
  }
  if (reveal >= 1.) {
    float on = step(thr + .001, lit);
    if (spark <= .001) return mix(paper, ink, on);

    // Tiny sharp core at the pointer, then a long curved tail that
    // spends most of the radius close to 0% colour. Radius is 30% wider.
    vec2 cell = floor(gl_FragCoord.xy);
    vec2 toPtr = (gl_FragCoord.xy - m * r) / max(r.y, 1.);
    float n = clamp(length(toPtr) / .202, 0., 1.);
    float fall = spark * pow(1. - n, 3.6);
    // Quiet crackle: cells wink and swap swatch a few times a second.
    // The sharp core stays steadier so the pointer still reads as the source.
    float tick = floor(t * 8.);
    float wink = sparkHash(cell + tick * .73);
    float idx = floor(sparkHash(cell + 19.7 + tick * 1.9) * 6.);
    float crackle = mix(.42, 1., wink);
    float live = fall * mix(crackle, 1., pow(1. - n, 2.4));
    vec3 pigment = mix(ink, pal(idx), live);
    return mix(paper, pigment, on);
  }

  // The original radial build. A cell lights in colour when the mask
  // first clears its threshold, then cools to ink as the build moves on.
  float mask = revealMask(gl_FragCoord.xy);
  float shown = lit * mask;
  float on = step(thr + .001, shown);
  float need = thr / max(lit, .02);
  float extra = mask - need;
  float cool = (1. - smoothstep(.48, .84, reveal)) * .42;
  float coloured = on * step(extra, cool);
  // Swatch from the cell's place in the grid. Low Bayer thresholds all sit
  // on even coordinates, so the index is taken on a 2-cell step and still
  // hits every colour as the first dots appear. No blend between swatches.
  float idx = mod(floor(gl_FragCoord.x * .5) + floor(gl_FragCoord.y * .5), 6.);
  vec3 pigment = mix(ink, pal(idx), coloured);

  // One-cell shear of the mask, only on cells that are still in colour,
  // and only where the build-up actually changes across that cell.
  float onR = step(thr + .001, lit * revealMask(gl_FragCoord.xy + vec2(1.05, 0.)));
  float onB = step(thr + .001, lit * revealMask(gl_FragCoord.xy + vec2(-1.05, 1.05)));
  return vec3(
    mix(paper.r, pigment.r, mix(on, onR, coloured)),
    mix(paper.g, pigment.g, on),
    mix(paper.b, pigment.b, mix(on, onB, coloured))
  );
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);
  // The landing card is tall on a phone (~0.6) and nearly square on a
  // desktop (~1.0). Stay close enough that the ray fills the card; the old
  // full-screen portrait pull-back left it small inside the frame.
  float portrait = 1. - smoothstep(.55, 1.15, aspect);
  float strip = smoothstep(1.65, 2.15, aspect);

  vec2 cu = uv;
  // Lift the ray and shift it right so the tail and lower wing stay inside the card.
  cu.y -= .12 * (1. - strip);
  cu.x -= .06 * (1. - strip);
  cu.y -= .04 * strip;

  // Elevated 3/4 so the dorsal surface of both wings reads.
  // The banner looks down a little more so the whole planform fits the strip.
  float focal = 1.28;
  float elev = .78;
  float az = -1.0;
  float dist = mix(5.55, 5.2, portrait);
  focal = mix(focal, 1.18, strip);
  elev = mix(elev, .92, strip);
  az = mix(az, -.5, strip);
  dist = mix(dist, 4.15, strip);
  if (uDist != 1.) dist *= uDist;

  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  vec3 ta = vec3(.02, .0, -.7);
  ta = mix(ta, vec3(.0, .02, -.35), strip);
  vec3 ro = ta + eye * dist;
  vec3 ww = normalize(ta - ro);
  vec3 up = vec3(0., 1., 0.);
  vec3 uu = normalize(cross(ww, up));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float d = 0., hit = 0.;
  for (int i = 0; i < 128; i++){
    float h = map(ro + rd * d);
    if (h < .0015){ hit = 1.; break; }
    if (uForm > .5) {
      float rel = clamp(uWave, 0., 1.35) / max(clamp(uWaveLen, .7, 1.7), .7) / max(clamp(uSpan, .78, 1.28), .78);
      d += max(h, .0008) * (.45 / max(rel, 1.));
    } else {
      d += max(h, .0008) * .45;
    }
    if (d > dist + 14.) break;
  }

  // Sparse bottom haze on pure black. The top of the frame stays empty.
  float L = .016 + .07 * (1. - sp.y) + .028 * sin(sp.x * 8. + t * .3 + sin(sp.y * 6. - t * .22) * 1.6);
  if (uLive > .5 && uHaze != 1.) L *= uHaze;

  if (hit > .5){
    vec3 p = ro + rd * d;
    vec2 e = vec2(.0042, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));

    float ndv = clamp(dot(n, -rd), 0., 1.);
    // Screen-up shaft, tight, so the rising edge of a wing catches a line of light.
    vec3 shaft = normalize(vv * .58 + ww * .72 + uu * -.1);
    float graze = pow(clamp(dot(n, shaft), 0., 1.), 2.6);

    if (uLive > .5) {
      float rim = pow(1. - ndv, uRimPow);
      vec3 key = normalize(uKeyDir);
      float dif = pow(clamp(dot(n, key), 0., 1.), .8);
      L = uFloor + uKey * dif + uRim * rim + uShaft * graze;
    } else {
      // Tight Fresnel rim. Power stays high so only the grazing edge goes white.
      float rim = pow(1. - ndv, 2.25);
      // Above-behind key. Coefficient is deliberately small: a facing back
      // stays a dark dither, and only wing crests and the keel climb toward mid-grey.
      vec3 key = normalize(vec3(-.24, .5, -.82));
      float dif = pow(clamp(dot(n, key), 0., 1.), .8);
      // Floor keeps the whole animal in the Bayer range. The key never
      // contributes more than .28, so a facing back cannot go solid white.
      L = .17 + .28 * dif + .60 * rim + .12 * graze;
    }
    L = clamp(L, 0., 1.);
  }

  // keep the heading corner clear
  float clearMask = (1. - smoothstep(clearTo.x, clearTo.x + .15, sp.x))
                  * (1. - smoothstep(clearTo.y, clearTo.y + .12, sp.y));
  L *= 1. - clearMask;

  if (uLive > .5) {
    if (uExposure != 1.) L = clamp(L * uExposure, 0., 1.);
    if (uGamma != 1.) L = pow(clamp(L, 0., 1.), uGamma);
    if (uContrast != 1.) L = clamp((L - .5) * uContrast + .5, 0., 1.);
  }

  gl_FragColor = vec4(glowReveal(L), 1.);
}
`;

  function mountBayerManta(stage, canvas, pointerTarget, options) {
    const listen = pointerTarget || stage;
    const live = (options && options.params) || null;
    const keepAnimating = !!(options && options.keepAnimating);
    const LOOK = window.mantaLanding;
    const KEY0 = [-0.24, 0.5, -0.82];
    const KEY_AZ = -163.7;
    const KEY_EL = 30.3;

    function num(v, fallback) {
      return typeof v === "number" && isFinite(v) ? v : fallback;
    }

    // The landing call passes no params. The lab only flips uLive when a
    // control actually leaves the values baked into the shader above.
    function shaderTuned() {
      if (!live) return false;
      return live.bayer !== 8
        || live.dither === false
        || num(live.contrast, 1) !== 1
        || num(live.gamma, 1) !== 1
        || num(live.exposure, 1) !== 1
        || num(live.floor, 0.17) !== 0.17
        || num(live.key, 0.28) !== 0.28
        || num(live.rim, 0.6) !== 0.6
        || num(live.rimPow, 2.25) !== 2.25
        || num(live.shaft, 0.12) !== 0.12
        || num(live.haze, 1) !== 1
        || num(live.keyAz, KEY_AZ) !== KEY_AZ
        || num(live.keyEl, KEY_EL) !== KEY_EL;
    }

    var FORM_KEYS = ["span", "sweep", "tip", "wing", "disc", "wave", "waveLen", "lobe", "curl", "width", "length", "tail", "whip", "anhedral"];

    function formValue(name) {
      var base = LOOK[name];
      if (!live) return base;
      return num(live[name], base);
    }

    function formTuned() {
      for (var i = 0; i < FORM_KEYS.length; i++) {
        if (formValue(FORM_KEYS[i]) !== 1) return true;
      }
      return false;
    }

    function keyDir() {
      if (!live || (num(live.keyAz, KEY_AZ) === KEY_AZ && num(live.keyEl, KEY_EL) === KEY_EL)) return KEY0;
      const az = live.keyAz * Math.PI / 180;
      const el = live.keyEl * Math.PI / 180;
      const ce = Math.cos(el);
      return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce];
    }

    function blockSize() {
      if (live && typeof live.cell === "number" && isFinite(live.cell)) {
        return Math.min(8, Math.max(1, live.cell));
      }
      return landingCellSize();
    }
    const gl = canvas.getContext("webgl", { antialias: false });
    if (!gl) {
      const note = document.createElement("p");
      note.className = "gl-fallback";
      note.textContent = "WebGL stöds inte i den här webbläsaren.";
      stage.appendChild(note);
      return { ok: false };
    }

    function compile(type, source) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error("Shader compile error:", gl.getShaderInfoLog(shader));
        return null;
      }
      return shader;
    }

    const UNIFORMS = ["t", "r", "m", "paper", "ink", "reveal", "spark", "clearTo",
      "uLive", "uBayer", "uDither", "uContrast", "uGamma", "uExposure",
      "uFloor", "uKey", "uRim", "uRimPow", "uShaft", "uHaze", "uKeyDir", "uDist",
      "uForm", "uSpan", "uSweep", "uTip", "uWing", "uDisc", "uWave", "uWaveLen",
      "uLobe", "uCurl", "uWidth", "uLength", "uTail", "uWhip", "uAnhedral"
    ];
    const U = {};
    let prog = null;
    let buffer = null;
    let loc = -1;
    let glReady = false;
    let contextLost = false;

    function contextIsLost() {
      return contextLost || (typeof gl.isContextLost === "function" && gl.isContextLost());
    }

    function initGL() {
      if (contextIsLost()) {
        glReady = false;
        return false;
      }
      const vs = compile(gl.VERTEX_SHADER, VERT);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) {
        glReady = false;
        return false;
      }
      prog = gl.createProgram();
      if (!prog) {
        glReady = false;
        return false;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error("Program link error:", gl.getProgramInfoLog(prog));
        glReady = false;
        return false;
      }
      gl.useProgram(prog);

      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      UNIFORMS.forEach(function (name) {
        U[name] = gl.getUniformLocation(prog, name);
      });
      glReady = true;
      return true;
    }

    if (!initGL()) return { ok: false };

    const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const ptr = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let spark = 0;
    let sparkTo = 0;
    let paper = [0, 0, 0];
    let ink = [0.937, 0.914, 0.863];
    let time = 0;
    let last = performance.now();
    let frame = 0;
    let raf = 0;
    let revealStart = null;
    let introDone = false;
    let frameSignaled = false;
    let forceReveal = false;
    let plainFadeStarted = false;
    const FADE_MS = 280;
    let paperCss = "";
    let inkCss = "";

    function signalIntro() {
      if (introDone) return;
      introDone = true;
      window.dispatchEvent(new CustomEvent("bayer-manta-ready"));
    }
    function signalFrame() {
      if (frameSignaled) return;
      frameSignaled = true;
      window.dispatchEvent(new CustomEvent("bayer-manta-frame"));
    }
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

    function readLiveTheme() {
      if (live.paper && live.paper !== paperCss) {
        paperCss = live.paper;
        paper = parseColor(paperCss, paper);
      }
      if (live.ink && live.ink !== inkCss) {
        inkCss = live.ink;
        ink = parseColor(inkCss, ink);
      }
    }

    let bw = 0;
    let bh = 0;
    let usedBlock = 0;
    function resize() {
      if (contextIsLost()) return false;
      const cssBlock = blockSize();
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      const px = Math.max(1, Math.round(cssBlock * dpr));
      const w = Math.max(1, Math.round(stage.clientWidth * dpr / px));
      const h = Math.max(1, Math.round(stage.clientHeight * dpr / px));
      if (w === bw && h === bh && px === usedBlock) return false;
      bw = w;
      bh = h;
      usedBlock = px;
      canvas.width = w;
      canvas.height = h;
      const cssW = (w * px) / dpr;
      const cssH = (h * px) / dpr;
      canvas.style.width = cssW + "px";
      canvas.style.height = cssH + "px";
      canvas.style.left = ((stage.clientWidth - cssW) / 2) + "px";
      canvas.style.top = ((stage.clientHeight - cssH) / 2) + "px";
      gl.viewport(0, 0, w, h);
      return true;
    }

    function prefersReduced() {
      return !!(reduced && reduced.matches);
    }

    function revealAt(now) {
      // Reduced motion skips the sweep. Pin reveal so a later change of the
      // preference cannot replay it; the intro runs once per page load.
      // forceReveal is only the lab's Replay intro button.
      if (prefersReduced() && !forceReveal) {
        if (revealStart === null) revealStart = now - REVEAL_MS;
        return 1;
      }
      if (revealStart === null) revealStart = now;
      const v = Math.min(1, (now - revealStart) / REVEAL_MS);
      if (v >= 1) forceReveal = false;
      return v;
    }

    function plainFade() {
      const t0 = performance.now();
      function step(now) {
        const u = Math.min(1, (now - t0) / FADE_MS);
        const k = u * u * (3 - 2 * u);
        canvas.style.opacity = String(k);
        if (u < 1) requestAnimationFrame(step);
        else signalIntro();
      }
      canvas.style.opacity = "0";
      requestAnimationFrame(step);
    }

    function draw(now) {
      if (!glReady || contextIsLost()) return;
      if (now === undefined) now = performance.now();
      resize();
      if (live && live.paper) readLiveTheme();
      else if (frame % THEME_REFRESH === 0) readTheme();
      frame++;
      ptr.x += (ptr.tx - ptr.x) * 0.07;
      ptr.y += (ptr.ty - ptr.y) * 0.07;
      spark += (sparkTo - spark) * 0.08;
      gl.uniform1f(U.t, time + 1.35);
      gl.uniform2f(U.r, canvas.width, canvas.height);
      gl.uniform2f(U.m, ptr.x, ptr.y);
      gl.uniform3f(U.paper, paper[0], paper[1], paper[2]);
      gl.uniform3f(U.ink, ink[0], ink[1], ink[2]);
      const tuned = shaderTuned();
      const kd = keyDir();
      gl.uniform1f(U.uLive, tuned ? 1 : 0);
      gl.uniform1f(U.uBayer, live ? num(live.bayer, 8) : 8);
      gl.uniform1f(U.uDither, live && live.dither === false ? 0 : 1);
      gl.uniform1f(U.uContrast, live ? num(live.contrast, 1) : 1);
      gl.uniform1f(U.uGamma, live ? num(live.gamma, 1) : 1);
      gl.uniform1f(U.uExposure, live ? num(live.exposure, 1) : 1);
      gl.uniform1f(U.uFloor, live ? num(live.floor, 0.17) : 0.17);
      gl.uniform1f(U.uKey, live ? num(live.key, 0.28) : 0.28);
      gl.uniform1f(U.uRim, live ? num(live.rim, 0.6) : 0.6);
      gl.uniform1f(U.uRimPow, live ? num(live.rimPow, 2.25) : 2.25);
      gl.uniform1f(U.uShaft, live ? num(live.shaft, 0.12) : 0.12);
      gl.uniform1f(U.uHaze, live ? num(live.haze, 1) : 1);
      gl.uniform3f(U.uKeyDir, kd[0], kd[1], kd[2]);
      gl.uniform1f(U.uDist, live ? num(live.distance, LOOK.distance) : LOOK.distance);
      var formed = formTuned();
      gl.uniform1f(U.uForm, formed ? 1 : 0);
      gl.uniform1f(U.uSpan, formValue("span"));
      gl.uniform1f(U.uSweep, formValue("sweep"));
      gl.uniform1f(U.uTip, formValue("tip"));
      gl.uniform1f(U.uWing, formValue("wing"));
      gl.uniform1f(U.uDisc, formValue("disc"));
      gl.uniform1f(U.uWave, formValue("wave"));
      gl.uniform1f(U.uWaveLen, formValue("waveLen"));
      gl.uniform1f(U.uLobe, formValue("lobe"));
      gl.uniform1f(U.uCurl, formValue("curl"));
      gl.uniform1f(U.uWidth, formValue("width"));
      gl.uniform1f(U.uLength, formValue("length"));
      gl.uniform1f(U.uTail, formValue("tail"));
      gl.uniform1f(U.uWhip, formValue("whip"));
      gl.uniform1f(U.uAnhedral, formValue("anhedral"));
      const reveal = revealAt(now);
      gl.uniform1f(U.reveal, reveal);
      gl.uniform1f(U.spark, prefersReduced() ? 0 : spark);
      gl.uniform2f(U.clearTo, -1, -1);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      signalFrame();
      if (reveal >= 1 && !(prefersReduced() && !forceReveal)) signalIntro();
    }

    function tick(now) {
      if (contextIsLost()) {
        raf = 0;
        return;
      }
      let speed = LOOK.speed;
      if (live) speed = live.paused ? 0 : num(live.speed, LOOK.speed);
      time += ((now - last) / 1000) * speed;
      last = now;
      draw(now);
      raf = requestAnimationFrame(tick);
    }

    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    function start() {
      stop();
      if (contextIsLost() || !glReady) return;
      const hidden = document.visibilityState === "hidden";
      if (hidden) {
        if (!keepAnimating) {
          frame = 0;
          draw();
        }
        return;
      }
      if (prefersReduced() && !keepAnimating) {
        frame = 0;
        if (!plainFadeStarted && !introDone) {
          plainFadeStarted = true;
          canvas.style.opacity = "0";
          draw();
          plainFade();
        } else {
          canvas.style.opacity = "1";
          draw();
          signalIntro();
        }
        return;
      }
      canvas.style.opacity = "1";
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }

    function pointAt(e) {
      const b = stage.getBoundingClientRect();
      ptr.tx = (e.clientX - b.left) / (b.width || 1);
      ptr.ty = 1 - (e.clientY - b.top) / (b.height || 1);
    }

    listen.addEventListener("pointermove", function (e) {
      pointAt(e);
      if (!prefersReduced()) sparkTo = 1;
    });
    listen.addEventListener("pointerleave", function () {
      sparkTo = 0;
    });
    listen.addEventListener("pointercancel", function () {
      sparkTo = 0;
    });

    document.addEventListener("visibilitychange", start);
    if (reduced && reduced.addEventListener) reduced.addEventListener("change", start);

    canvas.addEventListener("webglcontextlost", function (event) {
      event.preventDefault();
      contextLost = true;
      glReady = false;
      stop();
    }, false);

    canvas.addEventListener("webglcontextrestored", function () {
      contextLost = false;
      if (!initGL()) return;
      bw = 0;
      bh = 0;
      usedBlock = 0;
      resize();
      if (live) readLiveTheme();
      else readTheme();
      start();
    }, false);

    window.addEventListener("pageshow", function (event) {
      if (!event.persisted) return;
      if (gl.isContextLost()) {
        contextLost = true;
        glReady = false;
        stop();
        return;
      }
      contextLost = false;
      if (!glReady && !initGL()) return;
      bw = 0;
      bh = 0;
      usedBlock = 0;
      resize();
      start();
    });

    new ResizeObserver(function () {
      if (resize() && !raf) draw();
    }).observe(stage);

    function followCell() {
      if (resize() && !raf) draw();
    }
    var cellMq = window.matchMedia("(min-width: 800px)");
    if (cellMq.addEventListener) cellMq.addEventListener("change", followCell);
    window.addEventListener("resize", followCell);

    resize();
    if (live) readLiveTheme();
    else readTheme();
    start();
    return {
      ok: true,
      replay: function () {
        forceReveal = true;
        revealStart = null;
        introDone = false;
      }
    };
  }

  window.mountBayerManta = mountBayerManta;
})();
