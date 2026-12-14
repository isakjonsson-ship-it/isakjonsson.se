/* Dark-mode Bayer manta ray for the landing hero.
   The raymarch matches experiments/bayer-manta-ray/index.html. Lighting stays
   low-key — dark interior, Fresnel rim, grazing shaft — so the ray emerges
   from #000 through Bayer dots. Portrait uses the same horizontal glide, only
   closer; a short wide stage fits the whole ray.
   The landing adds one block, glowReveal(), driven by the existing reveal
   uniform. It does not change the ray, the light, or the camera. */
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

float sdRay(vec3 p){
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

// One-shot landing reveal. Kept in this function so a rebase of the raymarch
// only has to keep the glowReveal(L) call at the end of main.
// reveal >= 1 returns the resting monochrome frame, unchanged.
vec3 ramp(float h){
  return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
}

vec3 glowReveal(float L){
  vec2 sp = gl_FragCoord.xy / r;
  float lit = clamp(L, 0., 1.);
  float on0 = step(b8(gl_FragCoord.xy) + .001, lit);
  if (reveal >= 1.) return mix(paper, ink, on0);

  // A bowed front climbs the frame. The crest leads, so the bright edge is an arc.
  float bow = sin(sp.x * 3.14159) * .11;
  float yv = sp.y - bow;
  // Steady climb, so the arc is still on the ray through the middle of the intro.
  float travel = clamp(reveal / .84, 0., 1.);
  float front = mix(-.30, 1.46, travel);
  float side = front - yv;

  // Narrow crest, softer bloom. Peak stays under 1 so the Bayer cells still read.
  float edge = exp(-side * side * 170.);
  float bloom = exp(-side * side * 32.);
  float wake = smoothstep(-.01, .04, side) * exp(-max(side, 0.) * 6.0);
  float tint = 1. - smoothstep(.62, .90, reveal);
  float cover = smoothstep(-.04, .22, side);
  cover = mix(cover, 1., smoothstep(.68, .88, reveal));

  float presence = mix(.70, 1., pow(max(sin(sp.x * 3.14159), 0.), .35));
  float glowL = (edge * .34 + bloom * .30 + wake * .05) * tint * presence;
  float tone = clamp(lit * cover + glowL, 0., 1.);

  // Violet, magenta, pink, orange, red, with a little teal at the far left.
  float along = clamp(sp.x, 0., 1.);
  vec3 rgb = ramp(mix(.72, 1.04, along));
  rgb = mix(vec3(.15, .70, .68), rgb, smoothstep(0., .12, along));
  rgb = mix(rgb, vec3(1.), .16 * edge);

  float colorAmt = smoothstep(.04, .48, glowL);
  vec3 pigment = mix(ink, rgb, colorAmt);

  // A one-cell shear on the hairline crest. Wider than that, Bayer
  // neighbours invert and the band stops reading as one colour.
  float fringe = smoothstep(.97, 1., edge) * tint;
  float shift = fringe * 1.05;
  float onG = step(b8(gl_FragCoord.xy) + .001, tone);
  float onR = step(b8(gl_FragCoord.xy + vec2(shift, 0.)) + .001, tone);
  float onB = step(b8(gl_FragCoord.xy + vec2(-shift, fringe * 1.5)) + .001, tone);
  return vec3(
    mix(paper.r, pigment.r, onR),
    mix(paper.g, pigment.g, onG),
    mix(paper.b, pigment.b, onB)
  );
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

  float d = 0., hit = 0.;
  for (int i = 0; i < 128; i++){
    float h = map(ro + rd * d);
    if (h < .0015){ hit = 1.; break; }
    d += max(h, .0008) * .45;
    if (d > dist + 14.) break;
  }

  // Sparse bottom haze on pure black. The top of the frame stays empty.
  float L = .016 + .07 * (1. - sp.y) + .028 * sin(sp.x * 8. + t * .3 + sin(sp.y * 6. - t * .22) * 1.6);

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
    L = clamp(L, 0., 1.);
  }

  // keep the heading corner clear
  float clearMask = (1. - smoothstep(clearTo.x, clearTo.x + .15, sp.x))
                  * (1. - smoothstep(clearTo.y, clearTo.y + .12, sp.y));
  L *= 1. - clearMask;

  gl_FragColor = vec4(glowReveal(L), 1.);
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
    let plainFadeStarted = false;
    const FADE_MS = 280;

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

    function prefersReduced() {
      return !!(reduced && reduced.matches);
    }

    function revealAt(now) {
      // Reduced motion skips the sweep. Pin reveal so a later change of the
      // preference cannot replay it; the intro runs once per page load.
      if (prefersReduced()) {
        if (revealStart === null) revealStart = now - REVEAL_MS;
        return 1;
      }
      if (revealStart === null) revealStart = now;
      return Math.min(1, (now - revealStart) / REVEAL_MS);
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
      if (reveal >= 1 && !prefersReduced()) signalIntro();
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
      if (document.visibilityState === "hidden") {
        if (prefersReduced()) {
          frame = 0;
          draw();
        }
        return;
      }
      if (prefersReduced()) {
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
