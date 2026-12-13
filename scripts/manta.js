/* Dark-mode Bayer manta ray for the landing hero.
   The fragment shader is the same source as experiments/bayer-manta-ray/index.html,
   drawn on the same 3×3 pixel grid. The stage fills the hero, so the collapsed
   banner is a wide short frame and the shader fits the whole ray inside it. */
(function () {
  "use strict";

  const PIXEL = 3;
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
// The leading edge carries two cephalic lobes and a wide mouth notch.
#define TIP 2.08
vec2 edges(float x){
  float s = clamp(x / TIP, 0., 1.);
  float zf = mix(.72, -.62, pow(s, 1.4));
  float zb = mix(-.48, -.98, pow(s, 1.65));
  float u = (x - .34) / .18;
  float lobe = exp(-u * u);
  zf += .3 * lobe;
  zf -= .12 * exp(-x * x * 20.);
  float mid = (zf + zb) * .5;
  float pinch = smoothstep(.42, 1., s);
  pinch *= pinch;
  float k = pinch * .88;
  return vec2(mix(zf, mid, k), mix(zb, mid, k));
}

float planform(vec2 p){
  float x = abs(p.x);
  if (x > TIP){
    vec2 e = edges(TIP);
    return length(vec2(x - TIP, p.y - (e.x + e.y) * .5));
  }
  vec2 e = edges(x);
  float dx = .025;
  vec2 e1 = edges(x + dx);
  float dzf = (e1.x - e.x) / dx;
  float dzb = (e1.y - e.y) / dx;
  float dF = (p.y - e.x) / sqrt(1. + dzf * dzf);
  float dB = (e.y - p.y) / sqrt(1. + dzb * dzb);
  return max(dF, dB);
}

// Wide swept disc: thick torso, paper-thin wingtips, low dorsal ridge.
float disc(vec3 p){
  float x = abs(p.x);
  float d2 = planform(p.xz);
  float depth = clamp(-d2, 0., 1.);
  float central = exp(-1.35 * x * x);
  float halfT = .012 + .125 * smoothstep(0., .09, depth) * (.2 + .8 * central);
  float ridge = exp(-16. * x * x) * smoothstep(.5, -.08, p.z) * smoothstep(-.85, -.22, p.z);
  float top = halfT + ridge * .1;
  float bot = halfT * .78;
  float dV = max(p.y - top, -bot - p.y);
  vec2 w = vec2(d2, dV);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.));
}

// Small dorsal fin raked back at the tail base.
float dorsal(vec3 p){
  vec3 q = p - vec3(0., .09, -.46);
  q.yz = rot(-.65) * q.yz;
  return sdEllipsoid(q, vec3(.04, .13, .18));
}

// Whip tail, calm at the root and delayed toward the tip.
float whip(vec3 p){
  float z0 = -.4;
  float z1 = -3.15;
  float z = clamp(p.z, z1, z0);
  float f = clamp((z0 - z) / (z0 - z1), 0., 1.);
  float env = f * f;
  float wy = sin(f * 4.6 - t * 1.12 - .9) * .2 * env;
  float wx = sin(f * 2.2 - t * .7) * .1 * env - .85 * f;
  float rad = mix(.048, .011, f);
  return length(p - vec3(wx, wy - .02 * f, z)) - rad;
}

float sdRay(vec3 p){
  float d = disc(p);
  d = smin(d, dorsal(p), .05);
  d = smin(d, whip(p), .06);
  return d;
}

float map(vec3 p){
  // Same rate as the wing wave. Positive while the wings are pressed down,
  // so the body lifts a little on the downstroke, like buoyancy.
  float wingBeat = sin(t * 1.05);
  p.y -= .085 * wingBeat;
  p.y -= .03 * sin(t * .33 + 1.1);                                    // slower float
  p.x -= .11 * sin(t * .36);                                          // gentle lateral sway
  float roll = .11 * sin(t * .25) + (m.x - .5) * .55;                 // bank + pointer
  float pitch = .04 * sin(t * .36 + .5) + (m.y - .5) * .42;
  float yaw = (m.x - .5) * .22;
  p.xz = rot(yaw) * p.xz;
  p.xy = rot(roll) * p.xy;
  p.yz = rot(pitch) * p.yz;

  // Traveling wave: outward along the span, and front-to-back along the chord.
  float u = clamp(abs(p.x) / TIP, 0., 1.);
  float env = smoothstep(.1, .46, u);
  float phase = u * 2.4 - p.z * .8 - t * 1.05;
  float env2 = env * env;
  float flap = sin(phase);
  // Up/down stroke plus a small fore-aft sweep so the tips travel in plan view.
  p.y -= flap * .44 * env2;
  p.z += flap * .12 * env2;
  p.y -= cos(phase) * clamp(-p.z, 0., .5) * .05 * env;
  p.y += .025 * u * u;

  return sdRay(p);
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float aspect = r.x / max(r.y, 1.);

  // Keep the title corner clear. Portrait lifts the ray; landscape matches the tuned frame.
  // A very wide strip (the collapsed banner) drops that bias and fits the whole ray.
  vec2 cu = uv;
  float wide = smoothstep(.62, 1.25, aspect);
  float strip = smoothstep(1.85, 2.6, aspect);
  cu.x -= mix(.0, .07, wide) * (1. - strip);
  cu.y -= mix(.16, .08, wide) * (1. - strip);

  // Low 3/4 side-front: ~30° above the horizon, ~55° off the nose.
  // The body glides across the frame and the wing stroke reads in profile.
  // Portrait (r.x < r.y) zooms in so the ray fills the tall screen.
  // Wide strips fit the ray's height so the wings stay inside the banner.
  float focal = 1.32;
  float elev = .52;
  float az = -.96;
  vec3 eye = normalize(vec3(sin(az) * cos(elev), sin(elev), cos(az) * cos(elev)));
  float fill = mix(1.38, .62, smoothstep(.72, 1.18, aspect));
  float span = mix(5.8, 3.5 * fill * max(aspect, 1.), strip);
  float dist = span * focal / (fill * max(aspect, .28));
  vec3 ta = vec3(.05, .02, -.75);
  vec3 ro = ta + eye * dist;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0., 1., 0.)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(ww * focal + uu * cu.x + vv * cu.y);

  float d = 0., hit = 0.;
  for (int i = 0; i < 110; i++){
    float h = map(ro + rd * d);
    if (h < .002){ hit = 1.; break; }
    d += max(h, .001) * .55;
    if (d > dist + 9.) break;
  }

  // underwater haze
  float L = .016 + .06 * (1. - sp.y) + .03 * sin(sp.x * 8. + t * .33 + sin(sp.y * 6. - t * .24) * 1.6);

  if (hit > .5){
    vec3 p = ro + rd * d;
    vec2 e = vec2(.005, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));
    float dif = max(dot(n, normalize(vec3(-.62, .68, .28))), 0.);
    float rim = pow(1. - max(dot(n, -rd), 0.), 1.15);
    L = .06 + .5 * dif + .92 * rim;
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
      const w = Math.max(1, Math.floor(stage.clientWidth / PIXEL));
      const h = Math.max(1, Math.floor(stage.clientHeight / PIXEL));
      if (w === bw && h === bh) return false;
      bw = w;
      bh = h;
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = (w * PIXEL) + "px";
      canvas.style.height = (h * PIXEL) + "px";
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
      gl.uniform1f(U.reveal, revealAt(now));
      gl.uniform2f(U.clearTo, -1, -1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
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
