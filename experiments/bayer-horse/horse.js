/* Bayer horse.
   A matted, stabilized stride of a real horse, dithered with the same
   8×8 Bayer grid as the manta: two CSS pixels per cell, backing store
   not multiplied by devicePixelRatio. The camera does not move. */
(function () {
  "use strict";

  function pixelBlock() {
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
    return Math.max(2, 1 / dpr);
  }
  const REVEAL_MS = 1600;
  const THEME_REFRESH = 30;

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  const FRAG = `
precision highp float;
uniform sampler2D tex;
uniform vec2  r;
uniform vec3  paper;
uniform vec3  ink;
uniform float reveal;
uniform vec2  clearTo;
uniform float va;     // video width / height

float b2(vec2 a){ a = floor(a); return fract(a.x * .5 + a.y * a.y * .75); }
float b4(vec2 a){ return b2(.5 * a) * .25 + b2(a); }
float b8(vec2 a){ return b4(.5 * a) * .25 + b2(a); }

void main(){
  vec2 sp = gl_FragCoord.xy / r;
  vec2 uv = (gl_FragCoord.xy - .5 * r) / r.y;
  float sa = r.x / max(r.y, 1.);
  float portrait = 1. - smoothstep(.82, 1.12, sa);

  // The clip is already tight on the horse. Stay inside the frame on
  // a wide stage; on a phone, sit just within the width.
  float fit = mix(.84, .98, portrait);
  vec2 scale = (sa > va) ? vec2(va / sa, 1.) : vec2(1., sa / va);
  scale *= fit;
  vec2 tuv = (sp - .5) / scale + .5;
  tuv.y -= .04 * portrait;

  float L = .016 + .055 * (1. - sp.y) + .02 * sin(sp.x * 7. + sin(sp.y * 5.) * 1.2);

  if (tuv.x > 0. && tuv.x < 1. && tuv.y > 0. && tuv.y < 1.){
    float h = texture2D(tex, tuv).r;
    vec2 px = vec2(1. / 716., 1. / 476.);
    float hx = texture2D(tex, tuv + vec2(px.x, 0.)).r - texture2D(tex, tuv - vec2(px.x, 0.)).r;
    float hy = texture2D(tex, tuv + vec2(0., px.y)).r - texture2D(tex, tuv - vec2(0., px.y)).r;
    float edge = smoothstep(.04, .32, length(vec2(hx, hy)));
    float body = pow(clamp(h, 0., 1.), .92);
    float hL = clamp(body + edge * .36, 0., 1.);
    float m = smoothstep(.012, .07, h);
    L = mix(L, hL, m);
  }

  // A quiet pool under the hooves, not a ground plane.
  float gx = sp.x - .5;
  float gy = sp.y - mix(.30, .38, portrait);
  L += exp(-(gx * gx * 7. + gy * gy * 22.)) * .04;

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
  const video = document.getElementById("vid");
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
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
  if (!vs || !fs) return;
  const prog = gl.createProgram();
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

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  // 1x1 black until a frame arrives
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

  const U = {};
  ["tex", "r", "paper", "ink", "reveal", "clearTo", "va"].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });
  gl.uniform1i(U.tex, 0);

  const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const poster = new Image();
  poster.src = "poster.jpg";

  let paper = [23 / 255, 24 / 255, 26 / 255];
  let ink = [239 / 255, 233 / 255, 220 / 255];
  let clearTo = [-1, -1];
  let frame = 0;
  let raf = 0;
  let revealStart = null;
  let checked = false;
  let source = null; // "video" or "poster"
  let videoFailed = false;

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

  function wantsStill() {
    return (reduced && reduced.matches) || videoFailed;
  }

  function videoReady() {
    return video.readyState >= 2 && video.videoWidth > 0 && !videoFailed;
  }

  function upload() {
    let el = null;
    if (!wantsStill() && videoReady()) {
      el = video;
      source = "video";
    } else if (poster.complete && poster.naturalWidth > 0) {
      el = poster;
      source = "poster";
    }
    if (!el) return 716 / 476;
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    } catch (err) {
      console.error("Texture upload error", err);
      return 716 / 476;
    }
    const w = el.videoWidth || el.naturalWidth || 716;
    const h = el.videoHeight || el.naturalHeight || 476;
    return w / Math.max(h, 1);
  }

  function revealAt(now) {
    if (wantsStill()) return 1;
    if (revealStart === null) revealStart = now;
    return Math.min(1, (now - revealStart) / REVEAL_MS);
  }

  function draw(now) {
    if (now == null) now = performance.now();
    if (frame % THEME_REFRESH === 0) { readTheme(); measureClear(); }
    frame++;
    const va = upload();
    gl.uniform2f(U.r, canvas.width, canvas.height);
    gl.uniform3f(U.paper, paper[0], paper[1], paper[2]);
    gl.uniform3f(U.ink, ink[0], ink[1], ink[2]);
    gl.uniform1f(U.reveal, revealAt(now));
    gl.uniform2f(U.clearTo, clearTo[0], clearTo[1]);
    gl.uniform1f(U.va, va);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!checked) {
      checked = true;
      const err = gl.getError();
      if (err) console.error("WebGL error", err);
    }
  }

  function tick(now) {
    draw(now);
    raf = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  function start() {
    stop();
    if (wantsStill() || document.visibilityState === "hidden") {
      if (video && !video.paused) video.pause();
      if (wantsStill()) { frame = 0; draw(); }
      return;
    }
    const attempt = video.play();
    if (attempt && attempt.catch) {
      attempt.catch(function () {
        videoFailed = true;
        frame = 0;
        draw();
      });
    }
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
    videoFailed = false;
    if (wantsStill()) { frame = 0; draw(); return; }
    try {
      video.currentTime = 0;
    } catch (e) { /* seek before metadata */ }
    start();
  });

  video.addEventListener("play", function () {
    if (wantsStill()) video.pause();
  });
  video.addEventListener("error", function () {
    videoFailed = true;
    frame = 0;
    if (!raf) draw();
  });
  poster.addEventListener("load", function () {
    if (!raf) draw();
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
