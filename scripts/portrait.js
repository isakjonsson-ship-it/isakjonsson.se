/* About-modal portrait. The resting photograph sits under a canvas that
   opens as a coarse 8×8 Bayer dither in the landing manta's own colours:
   ink #f5ecdb on paper #221a14. Precomputed Bayer mips then tighten
   from that coarse grid to a 1px dither by cross-blending adjacent
   levels, and the finest dither dissolves into the photograph. */
(function () {
  "use strict";

  var FALLBACK_INK = [0xf5, 0xec, 0xdb];
  var FALLBACK_PAPER = [0x22, 0x1a, 0x14];
  var HOLD_MS = 280;
  var TIGHTEN_MS = 2000;
  var DISSOLVE_MS = 520;
  var FADE_MS = 180;
  var START_CELLS = 10;
  var MIP_COUNT = 9;
  var FINE_CELL = 1;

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
  var photo = null;
  var levels = null;
  var ink = FALLBACK_INK.slice();
  var paper = FALLBACK_PAPER.slice();
  var cssSize = 0;
  var dpr = 1;
  var raf = 0;
  var startedAt = 0;
  var fadeStartedAt = 0;
  var playing = false;
  var fading = false;
  var phase = "hold";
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

  function parseRgb(css, fallback) {
    var m = String(css || "").match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (!m) return fallback.slice();
    return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3])];
  }

  /* Landing manta reads paper from #stage background and ink from its colour. */
  function readMantaColors() {
    var stage = document.getElementById("stage");
    var cs = stage ? getComputedStyle(stage) : null;
    var look = window.mantaLanding;
    if (cs) {
      paper = parseRgb(cs.backgroundColor, FALLBACK_PAPER);
      ink = parseRgb(cs.color, FALLBACK_INK);
      return;
    }
    if (look && look.paper && look.ink) {
      paper = hexRgb(look.paper, FALLBACK_PAPER);
      ink = hexRgb(look.ink, FALLBACK_INK);
      return;
    }
    paper = FALLBACK_PAPER.slice();
    ink = FALLBACK_INK.slice();
  }

  function hexRgb(hex, fallback) {
    var h = String(hex || "").replace("#", "");
    if (h.length !== 6) return fallback.slice();
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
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
    phase = "done";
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

  function startCell() {
    return Math.max(FINE_CELL + 0.5, cssSize / START_CELLS);
  }

  function buildCellSizes() {
    var start = startCell();
    var sizes = [];
    var i;
    for (i = 0; i < MIP_COUNT; i++) {
      sizes.push(start * Math.pow(FINE_CELL / start, i / (MIP_COUNT - 1)));
    }
    sizes[0] = start;
    sizes[MIP_COUNT - 1] = FINE_CELL;
    return sizes;
  }

  function buildMip(cellCss, px, buf) {
    if (!buf || buf.length !== px * px * 3) buf = new Uint8ClampedArray(px * px * 3);
    var cellPx = Math.max(dpr * FINE_CELL, cellCss * dpr);
    var cols = Math.max(1, Math.ceil(px / cellPx));
    var rows = cols;
    var cx, cy, x, y, x0, x1, y0, y1, i, n, r, g, b, L, on, tone;
    for (cy = 0; cy < rows; cy++) {
      y0 = Math.min(px, Math.floor(cy * cellPx));
      y1 = Math.min(px, Math.floor((cy + 1) * cellPx));
      if (y1 <= y0) y1 = Math.min(px, y0 + 1);
      if (y1 <= y0) continue;
      for (cx = 0; cx < cols; cx++) {
        x0 = Math.min(px, Math.floor(cx * cellPx));
        x1 = Math.min(px, Math.floor((cx + 1) * cellPx));
        if (x1 <= x0) x1 = Math.min(px, x0 + 1);
        if (x1 <= x0) continue;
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
        on = L > b8(cx, cy);
        tone = on ? ink : paper;
        for (y = y0; y < y1; y++) {
          for (x = x0; x < x1; x++) {
            i = (y * px + x) * 3;
            buf[i] = tone[0];
            buf[i + 1] = tone[1];
            buf[i + 2] = tone[2];
          }
        }
      }
    }
    return buf;
  }

  function sample() {
    if (!source) return false;
    layout();
    readMantaColors();
    var px = canvas.width;
    var photoCanvas = sample._photo || (sample._photo = document.createElement("canvas"));
    photoCanvas.width = px;
    photoCanvas.height = px;
    var photoCtx = photoCanvas.getContext("2d", { willReadFrequently: true });
    photoCtx.imageSmoothingEnabled = true;
    photoCtx.imageSmoothingQuality = "high";
    photoCtx.drawImage(source, 0, 0, px, px);
    photo = photoCtx.getImageData(0, 0, px, px).data;
    var sizes = buildCellSizes();
    levels = [];
    for (var i = 0; i < sizes.length; i++) {
      levels.push(buildMip(sizes[i], px));
    }
    return true;
  }

  function writeRgb(dst, n, i, r, g, b) {
    dst[i] = r;
    dst[i + 1] = g;
    dst[i + 2] = b;
    dst[i + 3] = 255;
  }

  function paintLevel(src) {
    var px = canvas.width;
    if (!frame || frame.width !== px) frame = ctx.createImageData(px, px);
    var dst = frame.data;
    var n, i;
    for (n = 0, i = 0; n < px * px; n++, i += 4) {
      writeRgb(dst, n, i, src[n * 3], src[n * 3 + 1], src[n * 3 + 2]);
    }
    ctx.putImageData(frame, 0, 0);
  }

  function paintHold() {
    if (!levels || !levels[0]) return;
    phase = "hold";
    progress = 0;
    paintLevel(levels[0]);
  }

  function paintTighten(t) {
    if (!levels || levels.length < 2) return;
    var px = canvas.width;
    if (!frame || frame.width !== px) frame = ctx.createImageData(px, px);
    var dst = frame.data;
    var u = clamp01(t) * (levels.length - 1);
    var iLevel = Math.min(levels.length - 2, Math.floor(u));
    var f = u - iLevel;
    var inv = 1 - f;
    var a = levels[iLevel];
    var b = levels[iLevel + 1];
    var n, i;
    phase = "tighten";
    progress = clamp01(t);
    if (f <= 0) {
      paintLevel(a);
      return;
    }
    if (f >= 1) {
      paintLevel(b);
      return;
    }
    for (n = 0, i = 0; n < px * px; n++, i += 4) {
      writeRgb(
        dst,
        n,
        i,
        a[n * 3] * inv + b[n * 3] * f,
        a[n * 3 + 1] * inv + b[n * 3 + 1] * f,
        a[n * 3 + 2] * inv + b[n * 3 + 2] * f
      );
    }
    ctx.putImageData(frame, 0, 0);
  }

  function paintDissolve(t) {
    if (!levels || !photo) return;
    var px = canvas.width;
    if (!frame || frame.width !== px) frame = ctx.createImageData(px, px);
    var dst = frame.data;
    var fine = levels[levels.length - 1];
    var k = clamp01(t);
    var inv = 1 - k;
    var n, i;
    phase = "dissolve";
    progress = k;
    if (k <= 0) {
      paintLevel(fine);
      return;
    }
    if (k >= 1) {
      for (n = 0, i = 0; n < px * px; n++, i += 4) {
        writeRgb(dst, n, i, photo[i], photo[i + 1], photo[i + 2]);
      }
    } else {
      for (n = 0, i = 0; n < px * px; n++, i += 4) {
        writeRgb(
          dst,
          n,
          i,
          fine[n * 3] * inv + photo[i] * k,
          fine[n * 3 + 1] * inv + photo[i + 1] * k,
          fine[n * 3 + 2] * inv + photo[i + 2] * k
        );
      }
    }
    ctx.putImageData(frame, 0, 0);
  }

  function paintCurrent() {
    if (phase === "tighten") paintTighten(progress);
    else if (phase === "dissolve") paintDissolve(progress);
    else if (phase === "done") paintDissolve(1);
    else paintHold();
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
    paintHold();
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
    paintDissolve(1);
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
    var afterHold = elapsed - HOLD_MS;
    if (afterHold < TIGHTEN_MS) {
      paintTighten(easeInOut(afterHold / TIGHTEN_MS));
      raf = requestAnimationFrame(tick);
      return;
    }
    var dissolveT = (afterHold - TIGHTEN_MS) / DISSOLVE_MS;
    if (dissolveT >= 1) {
      beginFade();
      return;
    }
    paintDissolve(easeInOut(Math.max(0, dissolveT)));
    raf = requestAnimationFrame(tick);
  }

  function beginHold() {
    if (!dialog.open || prefersReduced()) return;
    playing = true;
    fading = false;
    startedAt = performance.now();
    setCanvasOpacity(1);
    paintHold();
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
      paintHold();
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
      paintCurrent();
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
