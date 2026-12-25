/* About-modal portrait. The resting photograph sits under a canvas that
   opens as the same 8×8 Bayer matrix as the landing manta: --ink dots
   on --paper. After a brief hold, every pixel continuously lerps from
   that crisp dither toward the photograph, ordered by its Bayer value. */
(function () {
  "use strict";

  var PAPER = [0x1c, 0x15, 0x10];
  var INK = [0xf5, 0xec, 0xdb];
  var HOLD_MS = 250;
  var REVEAL_MS = 1100;
  var FADE_MS = 180;
  var CELL_CSS = 2;
  var FEATHER_START = 0.45;
  var FEATHER_WIDTH = 0.55;

  var dialog = document.getElementById("about");
  var figure = document.querySelector(".about-portrait");
  if (!dialog || !figure) return;

  var img = figure.querySelector("img");
  var canvas = figure.querySelector("canvas");
  if (!img || !canvas) return;

  var ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  if (!ctx) return;

  var reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var desktop = window.matchMedia ? window.matchMedia("(min-width: 800px)") : null;

  var source = null;
  var dither = null;
  var photo = null;
  var bayer = null;
  var cols = 0;
  var rows = 0;
  var cssSize = 0;
  var dpr = 1;
  var raf = 0;
  var startedAt = 0;
  var fadeStartedAt = 0;
  var playing = false;
  var fading = false;
  var progress = 0;
  var gen = 0;
  var frame = null;

  function prefersReduced() {
    return !!(reduced && reduced.matches);
  }

  function fract(v) {
    return v - Math.floor(v);
  }

  /* Same recursive 8×8 Bayer as scripts/manta.js. */
  function b2(x, y) {
    x = Math.floor(x);
    y = Math.floor(y);
    return fract(x * 0.5 + y * y * 0.75);
  }

  function b4(x, y) {
    return b2(0.5 * x, 0.5 * y) * 0.25 + b2(x, y);
  }

  function b8(x, y) {
    return b4(0.5 * x, 0.5 * y) * 0.25 + b2(x, y);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp01((x - edge0) / (edge1 - edge0 || 1));
    return t * t * (3 - 2 * t);
  }

  function easeInOut(t) {
    t = clamp01(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function lumaOf(r, g, b) {
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  function portraitSize() {
    return desktop && desktop.matches ? 148 : 128;
  }

  function ensureSource(done) {
    if (source) {
      done();
      return;
    }
    if (img.complete && img.naturalWidth) {
      source = img;
      done();
      return;
    }
    var onReady = function () {
      img.removeEventListener("load", onReady);
      img.removeEventListener("error", onFail);
      source = img;
      done();
    };
    var onFail = function () {
      img.removeEventListener("load", onReady);
      img.removeEventListener("error", onFail);
      showPhoto();
    };
    img.addEventListener("load", onReady);
    img.addEventListener("error", onFail);
  }

  function setCanvasOpacity(value) {
    canvas.style.opacity = String(value);
  }

  function showPhoto() {
    figure.classList.add("is-resolved");
    playing = false;
    fading = false;
    progress = 1;
    setCanvasOpacity(0);
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function hidePhotoCanvas() {
    figure.classList.remove("is-resolved");
    setCanvasOpacity(1);
  }

  function layout() {
    cssSize = figure.clientWidth || portraitSize();
    dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
    cols = Math.max(1, Math.round(cssSize / CELL_CSS));
    rows = cols;
    var px = Math.max(1, Math.round(cssSize * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    canvas.style.width = cssSize + "px";
    canvas.style.height = cssSize + "px";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function sample() {
    if (!source) return false;
    layout();
    var px = canvas.width;
    var count = px * px;

    var photoCanvas = sample._photo || (sample._photo = document.createElement("canvas"));
    photoCanvas.width = px;
    photoCanvas.height = px;
    var photoCtx = photoCanvas.getContext("2d", { willReadFrequently: true });
    photoCtx.imageSmoothingEnabled = true;
    photoCtx.imageSmoothingQuality = "high";
    photoCtx.drawImage(source, 0, 0, px, px);
    photo = photoCtx.getImageData(0, 0, px, px).data;

    dither = new Uint8ClampedArray(count * 3);
    bayer = new Float32Array(count);

    var x, y, cx, cy, x0, x1, y0, y1, i, n, r, g, b, L, thr, on, tone;
    for (cy = 0; cy < rows; cy++) {
      y0 = Math.round(cy * px / rows);
      y1 = Math.round((cy + 1) * px / rows);
      for (cx = 0; cx < cols; cx++) {
        x0 = Math.round(cx * px / cols);
        x1 = Math.round((cx + 1) * px / cols);
        r = 0;
        g = 0;
        b = 0;
        n = 0;
        for (y = y0; y < y1; y++) {
          for (x = x0; x < x1; x++) {
            i = (y * px + x) * 4;
            r += photo[i];
            g += photo[i + 1];
            b += photo[i + 2];
            n += 1;
          }
        }
        if (!n) n = 1;
        L = lumaOf(r / n, g / n, b / n);
        /* Lift midtones a touch so the face holds in 1-bit. */
        L = clamp01((L - 0.5) * 1.12 + 0.52);
        thr = b8(cx, cy);
        on = L > thr;
        tone = on ? INK : PAPER;
        for (y = y0; y < y1; y++) {
          for (x = x0; x < x1; x++) {
            i = y * px + x;
            dither[i * 3] = tone[0];
            dither[i * 3 + 1] = tone[1];
            dither[i * 3 + 2] = tone[2];
            bayer[i] = thr;
          }
        }
      }
    }
    return true;
  }

  function paint(p) {
    if (!dither || !photo || !bayer) return;
    var px = canvas.width;
    if (!frame || frame.width !== px) frame = ctx.createImageData(px, px);
    var dst = frame.data;
    var t = clamp01(p);
    var i, n, localT, inv, edge0, dr, dg, db;
    progress = t;

    if (t <= 0) {
      for (n = 0, i = 0; n < px * px; n++, i += 4) {
        dst[i] = dither[n * 3];
        dst[i + 1] = dither[n * 3 + 1];
        dst[i + 2] = dither[n * 3 + 2];
        dst[i + 3] = 255;
      }
      ctx.putImageData(frame, 0, 0);
      return;
    }

    for (n = 0, i = 0; n < px * px; n++, i += 4) {
      edge0 = bayer[n] * FEATHER_START;
      localT = smoothstep(edge0, edge0 + FEATHER_WIDTH, t);
      inv = 1 - localT;
      dr = dither[n * 3];
      dg = dither[n * 3 + 1];
      db = dither[n * 3 + 2];
      dst[i] = dr * inv + photo[i] * localT;
      dst[i + 1] = dg * inv + photo[i + 1] * localT;
      dst[i + 2] = db * inv + photo[i + 2] * localT;
      dst[i + 3] = 255;
    }
    ctx.putImageData(frame, 0, 0);
  }

  function stop() {
    playing = false;
    fading = false;
    gen += 1;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function resetHold() {
    stop();
    hidePhotoCanvas();
    if (prefersReduced()) {
      showPhoto();
      return;
    }
    if (!sample()) return;
    paint(0);
  }

  function fadeTick(now) {
    if (!fading) return;
    var t = clamp01((now - fadeStartedAt) / FADE_MS);
    setCanvasOpacity(1 - easeInOut(t));
    if (t >= 1) {
      showPhoto();
      return;
    }
    raf = requestAnimationFrame(fadeTick);
  }

  function beginFade() {
    paint(1);
    fading = true;
    playing = true;
    fadeStartedAt = performance.now();
    setCanvasOpacity(1);
    raf = requestAnimationFrame(fadeTick);
  }

  function tick(now) {
    if (!playing || fading) return;
    var elapsed = now - startedAt;
    if (elapsed < HOLD_MS) {
      raf = requestAnimationFrame(tick);
      return;
    }
    var t = (elapsed - HOLD_MS) / REVEAL_MS;
    if (t >= 1) {
      beginFade();
      return;
    }
    paint(easeInOut(t));
    raf = requestAnimationFrame(tick);
  }

  function beginHold() {
    if (!dialog.open || prefersReduced()) return;
    playing = true;
    fading = false;
    startedAt = performance.now();
    setCanvasOpacity(1);
    paint(0);
    raf = requestAnimationFrame(tick);
  }

  var visObserver = null;

  function whenVisible(cb) {
    if (visObserver) {
      visObserver.disconnect();
      visObserver = null;
    }
    if (dialog.classList.contains("is-open")) {
      cb();
      return;
    }
    visObserver = new MutationObserver(function () {
      if (!dialog.open) {
        visObserver.disconnect();
        visObserver = null;
        return;
      }
      if (!dialog.classList.contains("is-open")) return;
      visObserver.disconnect();
      visObserver = null;
      cb();
    });
    visObserver.observe(dialog, { attributes: true, attributeFilter: ["class"] });
  }

  function play() {
    if (prefersReduced()) {
      showPhoto();
      return;
    }
    ensureSource(function () {
      if (!dialog.open) return;
      stop();
      hidePhotoCanvas();
      if (!sample()) return;
      var token = gen;
      paint(0);
      whenVisible(function () {
        if (token !== gen) return;
        beginHold();
      });
    });
  }

  var wasOpen = false;

  function onOpenChange() {
    var open = !!dialog.open;
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) play();
    else resetHold();
  }

  var observer = new MutationObserver(onOpenChange);
  observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  dialog.addEventListener("toggle", onOpenChange);

  if (reduced && reduced.addEventListener) {
    reduced.addEventListener("change", function () {
      if (!dialog.open) {
        resetHold();
        return;
      }
      if (prefersReduced()) showPhoto();
      else play();
    });
  }

  function onResize() {
    if (!dialog.open) {
      layout();
      return;
    }
    if (prefersReduced()) return;
    if (playing && !fading) {
      sample();
      paint(progress);
      return;
    }
    if (figure.classList.contains("is-resolved") || fading) {
      layout();
      return;
    }
    resetHold();
  }

  window.addEventListener("resize", onResize);
  if (desktop && desktop.addEventListener) desktop.addEventListener("change", onResize);

  hidePhotoCanvas();
  layout();
  wasOpen = !!dialog.open;
  ensureSource(function () {
    if (dialog.open) play();
    else resetHold();
  });
})();
