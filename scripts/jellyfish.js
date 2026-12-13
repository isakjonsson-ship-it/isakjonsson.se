/* Dark-mode Bayer jellyfish for the landing hero.
   Vertex and fragment shaders are the same source as
   experiments/bayer-jellyfish/index.html, drawn on the same 3×3 pixel grid.
   The canvas stays sized to the full-viewport stage (ResizeObserver).
   The hero clips that stage, so the collapsed banner is the top of the
   same frame — the creature does not reframe when the strip gets short. */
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

// Pulsing hollow dome with a wavy rim
float bell(vec3 p){
  float pu = 1. + .08 * sin(t * 2.2);
  vec3 q = p; q.xz /= pu; q.y *= pu;
  vec3 e = q * vec3(1., 1.3, 1.);
  float d = max((length(e) - 1.) / 1.3, -(q.y + .05));                 // upper half only
  d = max(d, -((length(e - vec3(0., -.16, 0.)) - .84) / 1.3));          // hollow inside
  d += .025 * sin(atan(q.z, q.x) * 12. + t * 3.) * smoothstep(.25, -.05, q.y); // frilled rim
  return d;
}

// 8 swaying tentacles + a thicker central oral arm
float tentacles(vec3 p){
  float d = 1e5;
  for (int i = 0; i < 8; i++){
    float fi = float(i);
    float a = fi * .785 + .3;
    float y = clamp(-p.y, 0., 2.8);
    vec2 o = vec2(cos(a), sin(a)) * (.62 - y * .08)
           + vec2(sin(y * 2.3 - t * 2. + fi), cos(y * 2. - t * 1.6 + fi * 1.3)) * .13 * y;
    d = min(d, length(p - vec3(o.x, -y, o.y)) - .05 * (1. - y / 3.1));
  }
  float y = clamp(-p.y, 0., 1.8);
  d = min(d, length(p - vec3(sin(y * 3. - t * 1.5) * .12 * y, -y, cos(y * 2.5 - t * 1.3) * .1 * y))
             - .15 * (1. - y / 2.));
  return d;
}

float map(vec3 p){
  p.y -= .14 * sin(t * .7);                                  // gentle bobbing
  p.xz = rot((m.x - .5) * 1.4 + t * .15) * p.xz;             // slow spin + pointer yaw
  p.yz = rot(.38 + (m.y - .5) * .6) * p.yz;                  // tilt toward camera + pointer pitch
  return min(bell(p), tentacles(p));
}

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;

  vec3 ro = vec3(0., -1.0, 8.2);
  vec3 rd = normalize(vec3(uv, -1.7));

  float d = 0., hit = 0.;
  for (int i = 0; i < 80; i++){
    float h = map(ro + rd * d);
    if (h < .002){ hit = 1.; break; }
    d += h * .8;
    if (d > 13.) break;
  }

  // background haze
  float L = .02 + .1 * (1. - sp.y) + .04 * sin(sp.x * 9. + t * .4 + sin(sp.y * 7. - t * .3) * 2.);

  if (hit > .5){
    vec3 p = ro + rd * d;
    vec2 e = vec2(.003, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy),
                            map(p + e.yxy) - map(p - e.yxy),
                            map(p + e.yyx) - map(p - e.yyx)));
    float dif = max(dot(n, normalize(vec3(-.5, .8, .6))), 0.);
    float rim = pow(1. - max(dot(n, -rd), 0.), 2.);
    L = .12 + .6 * dif + .55 * rim;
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

  function mountBayerJellyfish(stage, canvas, pointerTarget) {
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
    let paper = [0.067, 0.067, 0.067];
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
      gl.uniform1f(U.t, time + 3);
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

  window.mountBayerJellyfish = mountBayerJellyfish;
})();
