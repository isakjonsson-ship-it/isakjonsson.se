/* Dark-mode Bayer manta ray for the landing hero.
   The fragment shader is the same source as experiments/bayer-manta-ray/index.html,
   drawn on the same Bayer pixel grid. Lighting stays low-key — dark interior,
   Fresnel rim, grazing shaft — so the ray emerges from #000 through Bayer dots.
   The wing stroke travels from the leading edge back to the tips; the Bayer
   matrix is anchored to the body so the print does not crawl.
   Portrait uses the same horizontal glide, only closer; a short wide stage fits the whole ray. */
(function () {
  "use strict";

  // Two CSS pixels per Bayer cell on every screen. The backing store is
  // not multiplied by devicePixelRatio (capped at 2.5), so a 3× phone is
  // not asked for a full-retina raymarch.
  function pixelBlock() {
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
    return Math.max(2, 1 / dpr);
  }
  const REVEAL_MS = 1600;
  const THEME_REFRESH = 30;

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform float t;        // time (s)
uniform vec2  r;        // canvas size in pixels
uniform vec2  m;        // smoothed pointer, 0..1, origin bottom-left
uniform vec3  paper;
uniform vec3  ink;
uniform float reveal;   // 0..1
uniform vec2  clearTo;  // far corner of the heading, fraction of surface from bottom-left

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// Recursive 8x8 Bayer threshold matrix: b2 -> b4 -> b8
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

// Wing planform in the xz plane. +z is the head.
// Chord stays broad through the inner wing, then closes to a swept point.
#define TIP 2.08
#define RATE .64
vec2 edges(float x){
  float s = clamp(x / TIP, 0., 1.);
  // Broad head, then a long sweep that closes to a pointed tip.
  float zf = mix(.66, -.20, pow(s, 1.28));
  float zb = mix(-.48, -.58, pow(s, 1.10));
  float u = (x - .30) / .13;
  zf += .16 * exp(-u * u);                 // forward corners the lobes grow from
  zf -= .26 * exp(-x * x * 22.);           // open mouth bay on the midline
  float tipZ = -.92;
  float pinch = min(pow(smoothstep(.52, 1., s), .80), .988);
  return vec2(mix(zf, tipZ, pinch), mix(zb, tipZ, pinch));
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

// Five soft ventral slits. Faint on purpose: a hint, not a graphic.
float gillField(vec3 p){
  float x = abs(p.x);
  float slant = p.z + .22 * x;
  float row = (-slant - .04) / .58;
  float band = smoothstep(-.04, .12, row) * (1. - smoothstep(.78, 1.0, row));
  float lateral = smoothstep(.10, .18, x) * (1. - smoothstep(.40, .58, x));
  float belly = 1. - smoothstep(-.035, .018, p.y);
  float slot = abs(fract(row * 5. + .5) - .5);
  float slit = smoothstep(.30, .07, slot);
  return slit * band * lateral * belly;
}

// Cambered wing: thick through the torso, a round leading edge,
// and a paper-thin trailing margin that can follow the stroke.
float disc(vec3 p){
  float x = abs(p.x);
  float d2 = planform(p.xz);
  float depth = clamp(-d2, 0., 1.);
  vec2 e = edges(min(x, TIP));
  float chord = clamp((e.x - p.z) / max(e.x - e.y, .05), 0., 1.);
  float central = exp(-.85 * x * x);

  float halfT = .012 + .10 * smoothstep(0., .10, depth) * (.16 + .84 * central);
  float te = smoothstep(.28, .96, chord);
  halfT *= mix(1., .15, te);
  halfT *= mix(1., .40, smoothstep(.68, 1., x / TIP));
  halfT = max(halfT, .0035);

  float arch = sin(chord * 3.1416) * (.028 + .032 * central);
  float leDrop = exp(-chord * 8.5) * .042;
  float midY = arch - leDrop;

  float keel = exp(-34. * x * x) * smoothstep(.62, .0, p.z) * smoothstep(-1.05, -.2, p.z);
  float leRound = exp(-chord * chord * 11.) * .032;
  float fold = (x - .48) * 2.5;
  float shoulder = exp(-fold * fold) * smoothstep(.12, .48, depth);
  float top = halfT + keel * .1 + leRound - shoulder * .045;
  float bellyArch = exp(-3. * x * x) * sin(chord * 3.1416);
  float bot = halfT * .72 + bellyArch * .022;

  float py = p.y - midY;
  float dV = max(py - top, -py - bot);
  vec2 w = vec2(d2, dV);
  float body = min(max(w.x, w.y), 0.) + length(max(w, 0.));

  body += gillField(vec3(p.x, py, p.z)) * .011;
  return body;
}

// Low dorsal fin, raked back onto the tail base.
float dorsal(vec3 p){
  vec3 q = p - vec3(0., .19, -.48);
  q.yz = rot(-.75) * q.yz;
  return sdEllipsoid(q, vec3(.028, .12, .22));
}

// Medium cephalic lobes. They frame the mouth and stay fins, not horns.
float cephalic(vec3 p){
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float sgn = i == 0 ? -1. : 1.;
    // Forward from the mouth corners, medium length, only a slight droop
    // so both lobes and the slot between them read from above.
    vec3 q = p - vec3(sgn * .30, -.008, .62);
    float z = clamp(q.z, 0., .36);
    float f = z / .36;
    vec3 c = vec3(sgn * (.02 * f), -.006 - .028 * f * f, z);
    vec3 delta = q - c;
    delta.x *= .88;
    delta.y *= 1.22;
    d = min(d, length(delta) - mix(.050, .017, f));
  }
  return d;
}

// Thin whip. Quiet at the root, a small delayed sway toward the thread tip.
float whip(vec3 p){
  float z0 = -.42;
  float z1 = -3.40;
  float z = clamp(p.z, z1, z0);
  float f = clamp((z0 - z) / (z0 - z1), 0., 1.);
  float env = smoothstep(.04, .20, f);
  float wy = sin(f * 3.8 - t * RATE * .55 - .7) * .20 * env * f;
  float wx = sin(f * 1.9 - t * .15 + .4) * .045 * f * f;
  float rad = mix(.024, .0055, pow(f, .52));
  return length(p - vec3(wx, wy - .008 * f, z)) - rad;
}

// Terminal mouth: a wide shallow slot opening forward between the lobes.
float mouthGap(vec3 p){
  vec3 q = vec3(p.x, (p.y + .015) * 1.05, p.z - .42);
  return sdEllipsoid(q, vec3(.18, .046, .13));
}

float sdRay(vec3 p){
  float d = disc(p);
  d = smin(d, dorsal(p), .10);
  d = smin(d, cephalic(p), .07);
  float w = whip(p);
  float along = 1. - smoothstep(-1.65, -.48, p.z);
  d = mix(smin(d, w, .05), min(d, w), along);
  d = -smin(-d, mouthGap(p), .026);
  return d;
}

// Asymmetric stroke: lingers near the raised wing, drops through faster.
float strokeOf(float ph){
  ph += .30 * cos(ph);
  float s0 = sin(ph);
  return s0 >= 0. ? s0 : s0 * .72;
}

// Swim pose. The propulsive wave is chordwise: it leaves the leading edge
// and arrives later at the trailing margin and, later still, at the tip.
vec3 pose(vec3 p){
  float aspect = r.x / max(r.y, 1.);
  float strip = smoothstep(1.65, 2.15, aspect);

  float lead = t * RATE;
  // Body lifts a little while the leading edge is driving down.
  p.y += .058 * strokeOf(lead);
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

  float s = clamp(abs(p.x) / TIP, 0., 1.);
  // Material chord, 0 at the leading edge and 1 at the trailing edge.
  float zF = .66 - 1.05 * pow(s, 1.15);
  float zB = -.46 - .42 * pow(s, 1.12);
  float chordLen = max(zF - zB, .06);
  float chord = clamp((zF - p.z) / chordLen, 0., 1.);
  float chordW = smoothstep(.06, .24, chordLen);

  p.y += .38 * s * s;                                              // resting anhedral
  p.y -= s * s * clamp(p.z + .08, -.45, .65) * .26;                // washout twist

  // Phase delay grows toward the tip and, along the chord, toward the trailing edge.
  // Spanwise travel stays under one wavelength. The thin margin is a beat behind.
  float delay = s * 2.20 + chord * 1.65 * chordW + s * chord * .50;
  float stroke = strokeOf(lead - delay);
  float spanEnv = smoothstep(.05, .38, s);
  spanEnv *= spanEnv;
  // Stiff leading edge, flexible trailing sheet.
  float flex = mix(.28, 1., smoothstep(0., .72, chord) * chordW);

  float amp = stroke * spanEnv * flex;
  p.y -= amp * .90;
  p.z -= amp * .16 * chord * chordW;

  float trail = strokeOf(lead - delay - .72);
  p.y -= trail * .18 * spanEnv * chord * chord * chordW;

  // Tip curls last, pivoted on the leading side so the point and the
  // trailing corner hook through after the rest of the wing.
  float tip = smoothstep(.58, 1., s);
  float curl = strokeOf(lead - (s * 2.55 + 1.05));
  float ang = curl * .58 * tip * tip;
  float piv = zF - .10 * chordLen;
  float c = cos(ang), sn = sin(ang);
  float y = p.y;
  float z = p.z - piv;
  p.y = y * c - z * sn;
  p.z = piv + y * sn + z * c;
  return p;
}

float map(vec3 p){
  return sdRay(pose(p));
}

// Giant-manta shoulder patches: a pale V on either side of a dark midline,
// triangular, with a short posterolateral hook. Soft falloff, no contour.
float shoulderMark(vec3 bp){
  float x = abs(bp.x);
  float z = bp.z;
  // Back of the torso. Low threshold so a tilted shoulder still carries it.
  float dorsal = smoothstep(-.015, .035, bp.y);
  // Chevron just behind the head: apex toward the midline, arms back and out,
  // a dark gap on the spine, a short hook at the outer end. Wide falloff.
  float zC = .44 - .38 * x;
  float arm = exp(-pow((z - zC) / .10, 2.));
  float span = smoothstep(.02, .07, x) * (1. - smoothstep(.18, .40, x));
  float hook = exp(-pow((x - .30) / .07, 2.) - pow((z - .24) / .07, 2.));
  hook *= smoothstep(.18, .26, x);
  return max(arm * span, hook * .55) * dorsal;
}

// Very slow dappled light. Two broad warped layers, low contrast.
float caustics(vec2 uv){
  vec2 q = uv * 1.05 + vec2(t * .034, -t * .022);
  q += vec2(sin(q.y * 1.55 + t * .041), cos(q.x * 1.25 - t * .033)) * .30;
  float a = sin(q.x * 2.15 + .35) * sin(q.y * 1.85 - .25);
  vec2 p2 = uv * 1.85 + vec2(-t * .019, t * .027);
  p2 += vec2(cos(p2.y * 1.7 - t * .029), sin(p2.x * 1.4 + t * .037)) * .24;
  float b = sin(p2.x * 2.7) * sin(p2.y * 2.25 + .7);
  float c = a * .62 + b * .38;
  c = c * .5 + .5;
  return smoothstep(.18, .82, c);
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);
  float portrait = 1. - smoothstep(.88, 1.08, aspect);
  float strip = smoothstep(1.65, 2.15, aspect);

  vec2 cu = uv;
  // Portrait sits a little high so the body clears the experiment title.
  // A slight lift also keeps the banner ray off the lower edge of the strip.
  cu.y -= .16 * portrait * (1. - strip);
  cu.y -= .04 * strip;
  cu.x -= mix(.0, .04, smoothstep(.7, 1.3, aspect)) * (1. - strip) * (1. - portrait);
  cu.y -= mix(.0, .05, smoothstep(.7, 1.3, aspect)) * (1. - strip) * (1. - portrait);

  // Elevated 3/4, about 24° higher than the old low side view, so the
  // dorsal surface of both wings reads. Portrait only comes closer.
  // The banner looks down a little more so the whole planform fits the strip.
  float focal = 1.28;
  float elev = .78;
  float az = -1.0;
  float dist = mix(4.95, 8.6, portrait);
  focal = mix(focal, 1.18, strip);
  elev = mix(elev, .92, strip);
  az = mix(az, -.5, strip);
  dist = mix(dist, 4.15, strip);

  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  vec3 ta = vec3(.02, .0, -.7);
  ta = mix(ta, vec3(.0, .02, -.35), strip);
  vec3 ro = ta + eye * dist;
  vec3 ww = normalize(ta - ro);
  vec3 up = vec3(0., 1., 0.);
  vec3 uu = normalize(cross(ww, up));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float d = 0., hit = 0., closest = 1e3;
  vec3 nearP = ro;
  for (int i = 0; i < 128; i++){
    vec3 pos = ro + rd * d;
    float h = map(pos);
    if (h < closest){ closest = h; nearP = pos; }
    if (h < .0015){ hit = 1.; break; }
    d += max(h, .0008) * .45;
    if (d > dist + 14.) break;
  }

  // Sparse bottom haze on pure black. The top of the frame stays empty.
  float L = .016 + .07 * (1. - sp.y) + .028 * sin(sp.x * 8. + t * .3 + sin(sp.y * 6. - t * .22) * 1.6);

  // One canvas pixel of the subject. Also the scale for the silhouette test.
  float px = (r.y * focal) / max(dist, .001);

  // Bayer phase from the material point, scaled by the screen derivative so
  // an 8x8 cell stays one canvas pixel on the curved wing instead of moire.
  // Computed for every pixel: derivatives are undefined inside a branch.
  vec3 bpSurf = pose(ro + rd * d);
  vec2 uvB = vec2(bpSurf.x, bpSurf.z + bpSurf.y * .22);
  vec2 duB = dFdx(uvB);
  vec2 dvB = dFdy(uvB);
  float detB = duB.x * dvB.y - duB.y * dvB.x;
  vec2 anchored = gl_FragCoord.xy;
  if (abs(detB) > 1e-5){
    anchored = vec2(dvB.y * uvB.x - dvB.x * uvB.y, -duB.y * uvB.x + duB.x * uvB.y) / detB;
    anchored += vec2(1800., 1800.);
  }
  vec2 dcoord = gl_FragCoord.xy;

  if (hit > .5){
    vec3 p = ro + rd * d;
    vec2 e = vec2(.0042, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));

    float ndv = clamp(dot(n, -rd), 0., 1.);
    // Tight Fresnel rim. Power stays high so only the grazing edge goes white.
    float rim = pow(1. - ndv, 2.25);

    // Above-behind key. Coefficient is deliberately small: a facing back
    // stays a dark dither, and only wing crests and the keel climb toward mid-grey.
    vec3 key = normalize(vec3(-.24, .5, -.82));
    float dif = pow(clamp(dot(n, key), 0., 1.), .8);

    // Screen-up shaft, tight, so the rising edge of a wing catches a line of light.
    vec3 shaft = normalize(vv * .58 + ww * .72 + uu * -.1);
    float graze = pow(clamp(dot(n, shaft), 0., 1.), 2.6);

    // Floor keeps the whole animal in the Bayer range. The key never
    // contributes more than .28, so a facing back cannot go solid white.
    L = .17 + .28 * dif + .60 * rim + .12 * graze;

    vec3 bp = pose(p);
    // Pale shoulder V. A lift of the dither, not a drawn outline.
    L += shoulderMark(bp) * .12;
    // Dapples from overhead, dorsal surface only.
    float upFace = smoothstep(.04, .62, n.y);
    L += (caustics(p.xz) - .5) * .075 * upFace;
    // Gill slits catch a little less light.
    L *= mix(1., .82, gillField(bp));

    // Outermost grazing pixels snap to ink so the cut reads as a print.
    float contour = smoothstep(.58, .90, pow(1. - ndv, 4.2));
    L = mix(L, .97, contour);

    // Mouth stays a dark opening even where the rim would light the lip.
    float md = bp.x / .20;
    float my = (bp.y + .015) / .06;
    float mz = (bp.z - .44) / .16;
    L *= mix(1., .07, exp(-(md * md + my * my + mz * mz)));

    L = clamp(L, 0., 1.);
    dcoord = anchored;
  } else if (closest < 0.72 / px){
    // Sub-pixel silhouette: fill holes in the cut without growing a halo.
    dcoord = anchored;
    L = max(L, .95);
  }

  // keep the heading corner clear
  float clearMask = (1. - smoothstep(clearTo.x, clearTo.x + .15, sp.x))
                  * (1. - smoothstep(clearTo.y, clearTo.y + .12, sp.y));
  L *= 1. - clearMask;

  // radial reveal from the centre
  L *= smoothstep(0., 1., reveal * 1.8 - length(uv) * .8);

  float on = step(b8(dcoord) + .001, clamp(L, 0., 1.));
  gl_FragColor = vec4(mix(paper, ink, on), 1.);
}
`;

  function mountBayerManta(stage, canvas, pointerTarget) {
    const listen = pointerTarget || stage;
    const gl = canvas.getContext("webgl", { antialias: false });
    if (!gl) {
      const note = document.createElement("p");
      note.className = "gl-fallback";
      note.textContent = "WebGL stöds inte i den här webbläsaren.";
      stage.appendChild(note);
      return { ok: false };
    }
    gl.getExtension("OES_standard_derivatives");

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error("Shader compile error:", gl.getShaderInfoLog(shader));
        return null;
      }
      return shader;
    }

    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs) return { ok: false };
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("Program link error:", gl.getProgramInfoLog(prog));
      return { ok: false };
    }
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = {};
    ["t", "r", "m", "paper", "ink", "reveal", "clearTo"].forEach(function (name) {
      U[name] = gl.getUniformLocation(prog, name);
    });

    const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const ptr = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let paper = [0, 0, 0];
    let ink = [0.937, 0.914, 0.863];
    let time = 0;
    let last = performance.now();
    let frame = 0;
    let raf = 0;
    let revealStart = null;
    let introDone = false;

    function signalIntro() {
      if (introDone) return;
      introDone = true;
      window.dispatchEvent(new CustomEvent("bayer-manta-ready"));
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

    let bw = 0;
    let bh = 0;
    function resize() {
      const block = pixelBlock();
      const w = Math.max(1, Math.floor(stage.clientWidth / block));
      const h = Math.max(1, Math.floor(stage.clientHeight / block));
      if (w === bw && h === bh) return false;
      bw = w;
      bh = h;
      canvas.width = w;
      canvas.height = h;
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

    function draw(now) {
      if (now === undefined) now = performance.now();
      if (frame % THEME_REFRESH === 0) readTheme();
      frame++;
      ptr.x += (ptr.tx - ptr.x) * 0.05;
      ptr.y += (ptr.ty - ptr.y) * 0.05;
      gl.uniform1f(U.t, time + 1.35);
      gl.uniform2f(U.r, canvas.width, canvas.height);
      gl.uniform2f(U.m, ptr.x, ptr.y);
      gl.uniform3f(U.paper, paper[0], paper[1], paper[2]);
      gl.uniform3f(U.ink, ink[0], ink[1], ink[2]);
      const reveal = revealAt(now);
      gl.uniform1f(U.reveal, reveal);
      gl.uniform2f(U.clearTo, -1, -1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (reveal >= 1) signalIntro();
    }

    function tick(now) {
      time += (now - last) / 1000;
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
      if ((reduced && reduced.matches) || document.visibilityState === "hidden") {
        if (reduced && reduced.matches) {
          frame = 0;
          draw();
        }
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }

    listen.addEventListener("pointermove", function (e) {
      const b = stage.getBoundingClientRect();
      ptr.tx = (e.clientX - b.left) / (b.width || 1);
      ptr.ty = 1 - (e.clientY - b.top) / (b.height || 1);
    });

    document.addEventListener("visibilitychange", start);
    if (reduced && reduced.addEventListener) reduced.addEventListener("change", start);

    new ResizeObserver(function () {
      if (resize() && !raf) draw();
    }).observe(stage);

    resize();
    readTheme();
    start();
    return { ok: true };
  }

  window.mountBayerManta = mountBayerManta;
})();
