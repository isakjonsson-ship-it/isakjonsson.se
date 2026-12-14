/* Dark-mode Bayer manta ray for the landing hero.
   The fragment shader is the same source as experiments/bayer-manta-ray/index.html,
   drawn on the same Bayer pixel grid. Lighting stays low-key — dark interior,
   Fresnel rim, grazing shaft — so the ray emerges from #000 through Bayer dots.
   The wings are swept crescents. The stroke runs from the leading edge
   back along the chord, with the tips lagging a little.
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
// Deep swept crescents: convex leading edge, concave trailing edge,
// sharp tip hooked slightly back. Span is about 1.8 body lengths.
#define TIP 1.40
#define RATE .64
float bez(float a, float b, float c, float t){
  float u = 1. - t;
  return u * u * a + 2. * u * t * b + t * t * c;
}
vec2 edges(float x){
  float s = clamp(x / TIP, 0., 1.);
  float zf = bez(.82, .62, -1.05, s);          // convex leading sweep
  float zb = bez(-.58, .25, -1.05, s);         // deep concave trailing arc, tip hooked aft
  float gap = .045 * (1. - smoothstep(.9, 1., s));
  zb = min(zb, zf - gap);
  return vec2(zf, zb);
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
  return body;
}

// Low dorsal fin, raked back onto the tail base.
float dorsal(vec3 p){
  vec3 q = p - vec3(0., .16, -.42);
  q.yz = rot(-.75) * q.yz;
  return sdEllipsoid(q, vec3(.03, .12, .22));
}

// Two small rounded pelvic lobes beside the tail base.
float pelvic(vec3 p){
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float sgn = i == 0 ? -1. : 1.;
    vec3 q = p - vec3(sgn * .22, -.01, -.50);
    d = min(d, sdEllipsoid(q, vec3(.16, .035, .14)));
  }
  return d;
}

// Cephalic lobes: long enough to frame the mouth, short enough to stay fins.
float cephalic(vec3 p){
  float d = 1e4;
  for (int i = 0; i < 2; i++){
    float sgn = i == 0 ? -1. : 1.;
    vec3 q = p - vec3(sgn * .24, -.02, .70);
    float z = clamp(q.z, 0., .38);
    float f = z / .38;
    vec3 c = vec3(sgn * (-.02 - .09 * f), -.03 - .08 * f * f, z);
    d = min(d, length(q - c) - mix(.048, .02, f));
  }
  return d;
}

// Thin tail, about one body length, tapering to a point. Gentle curve.
float whip(vec3 p){
  float z0 = -.52;
  float z1 = -2.10;
  float z = clamp(p.z, z1, z0);
  float f = clamp((z0 - z) / (z0 - z1), 0., 1.);
  float env = smoothstep(.04, .22, f);
  float wy = sin(f * 2.4 - t * RATE * .45 - .6) * .16 * env * f;
  float wx = sin(f * 1.3 - t * .18 + .4) * .05 * f * f;
  float rad = mix(.026, .004, pow(f, .7));
  return length(p - vec3(wx, wy - .01 * f, z)) - rad;
}

float sdRay(vec3 p){
  float d = disc(p);
  d = smin(d, dorsal(p), .1);
  d = smin(d, pelvic(p), .12);
  d = smin(d, cephalic(p), .09);
  d = smin(d, whip(p), .08);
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

  // Same vertical travel as the old stroke. The wave runs from the
  // leading edge back along the chord; the tips lag a little.
  float env = smoothstep(.04, .38, u);
  float env2 = env * env;
  vec2 ew = edges(min(abs(p.x), TIP));
  float chord = clamp((ew.x - p.z) / max(ew.x - ew.y, .08), 0., 1.);
  float phase = -t * RATE - chord * 1.15 - u * .7;
  float flap = sin(phase) * .82 + sin(phase * 2. + 1.15) * .18;

  p.y -= flap * .82 * env2;
  p.z += flap * .18 * env2;
  p.y -= cos(phase) * chord * .11 * env;                           // trailing edge follows

  return sdRay(p);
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
  float dist = mix(4.95, 11.6, portrait);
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

  // radial reveal from the centre
  L *= smoothstep(0., 1., reveal * 1.8 - length(uv) * .8);

  float on = step(b8(gl_FragCoord.xy) + .001, clamp(L, 0., 1.));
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
