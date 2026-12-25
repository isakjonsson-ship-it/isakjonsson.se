/* About-modal portrait. The resting photograph sits under a canvas that
   opens as the same 8×8 Bayer matrix as the landing manta: --ink dots
   on --paper, held long enough to read as that visual language, then
   resolved through warm multi-tone dither into the real picture. */
(function () {
  "use strict";

  var PAPER = [0x1c, 0x15, 0x10];
  var INK = [0xf5, 0xec, 0xdb];
  var HOLD_MS = 320;
  var REVEAL_MS = 1100;
  var CELL_CSS = 2;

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
  var cells = null;
  var photo = null;
  var cols = 0;
  var rows = 0;
  var cssSize = 0;
  var dpr = 1;
  var raf = 0;
  var startedAt = 0;
  var playing = false;
  var gen = 0;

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

  function smoother(t) {
    t = clamp01(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  function lumaOf(r, g, b) {
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  function warmTone(t, out, i) {
    t = clamp01(t);
    out[i] = mix(PAPER[0], INK[0], t);
    out[i + 1] = mix(PAPER[1], INK[1], t);
    out[i + 2] = mix(PAPER[2], INK[2], t);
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

  function showPhoto() {
    figure.classList.add("is-resolved");
    playing = false;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function hidePhotoCanvas() {
    figure.classList.remove("is-resolved");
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
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }

  function sample() {
    if (!source) return false;
    layout();
    var px = canvas.width;

    var cellCanvas = sample._cell || (sample._cell = document.createElement("canvas"));
    cellCanvas.width = cols;
    cellCanvas.height = rows;
    var cellCtx = cellCanvas.getContext("2d", { willReadFrequently: true });
    cellCtx.imageSmoothingEnabled = true;
    cellCtx.imageSmoothingQuality = "high";
    cellCtx.drawImage(source, 0, 0, cols, rows);
    var cellData = cellCtx.getImageData(0, 0, cols, rows).data;

    cells = new Float32Array(cols * rows * 4);
    for (var i = 0, p = 0; i < cols * rows; i++, p += 4) {
      var r = cellData[p];
      var g = cellData[p + 1];
      var b = cellData[p + 2];
      var L = lumaOf(r, g, b);
      /* Lift midtones a touch so the face holds in 1-bit. */
      L = clamp01((L - 0.5) * 1.12 + 0.52);
      cells[i * 4] = L;
      cells[i * 4 + 1] = r;
      cells[i * 4 + 2] = g;
      cells[i * 4 + 3] = b;
    }

    var photoCanvas = sample._photo || (sample._photo = document.createElement("canvas"));
    photoCanvas.width = px;
    photoCanvas.height = px;
    var photoCtx = photoCanvas.getContext("2d", { willReadFrequently: true });
    photoCtx.imageSmoothingEnabled = true;
    photoCtx.imageSmoothingQuality = "high";
    photoCtx.drawImage(source, 0, 0, px, px);
    photo = photoCtx.getImageData(0, 0, px, px);
    return true;
  }

  function quantize(value, levels, threshold) {
    if (levels <= 2) return value > threshold ? 1 : 0;
    var scaled = value * (levels - 1);
    var lo = Math.floor(scaled);
    var frac = scaled - lo;
    var q = frac > threshold ? lo + 1 : lo;
    if (q > levels - 1) q = levels - 1;
    return q / (levels - 1);
  }

  var frame = null;
  var cellPaint = null;

  function paint(progress) {
    if (!cells || !photo) return;
    var px = canvas.width;
    if (!frame || frame.width !== px) frame = ctx.createImageData(px, px);
    var dst = frame.data;
    var src = photo.data;
    var cellPx = px / cols;
    var p = clamp01(progress);
    var count = cols * rows;
    if (!cellPaint || cellPaint.length !== count * 4) cellPaint = new Float32Array(count * 4);

    /* 0.00–0.42: 1-bit paper/ink grows into a warm multi-tone Bayer.
       0.42–1.00: the same threshold softens and the photograph
       emerges cell by cell, low Bayer values first. */
    var toneT = smoothstep(0, 0.42, p);
    var levels = p <= 0 ? 2 : Math.round(mix(2, 8, toneT));
    if (levels < 2) levels = 2;
    var dissolve = smoothstep(0.42, 1, p);
    var softness = dissolve * 0.55;
    var finish = smoothstep(0.86, 1, p);
    var tone = [0, 0, 0];
    var n, cx, cy, L, thr, q, local, photoAmt;

    for (cy = 0; cy < rows; cy++) {
      for (cx = 0; cx < cols; cx++) {
        n = cy * cols + cx;
        L = cells[n * 4];
        thr = b8(cx, cy);
        q = quantize(L, levels, thr);
        if (softness > 0.001) q = mix(q, L, softness);
        warmTone(q, tone, 0);
        local = dissolve <= 0 ? 0 : smoothstep(thr * 0.35, thr * 0.35 + 0.65, dissolve);
        photoAmt = Math.max(local, finish);
        cellPaint[n * 4] = tone[0];
        cellPaint[n * 4 + 1] = tone[1];
        cellPaint[n * 4 + 2] = tone[2];
        cellPaint[n * 4 + 3] = photoAmt;
      }
    }

    var x, y, i, dr, dg, db, pr, pg, pb, warm;
    for (y = 0; y < px; y++) {
      cy = Math.min(rows - 1, Math.floor(y / cellPx));
      for (x = 0; x < px; x++) {
        cx = Math.min(cols - 1, Math.floor(x / cellPx));
        n = (cy * cols + cx) * 4;
        i = (y * px + x) * 4;
        photoAmt = cellPaint[n + 3];
        dr = cellPaint[n];
        dg = cellPaint[n + 1];
        db = cellPaint[n + 2];
        if (photoAmt <= 0.001) {
          dst[i] = dr;
          dst[i + 1] = dg;
          dst[i + 2] = db;
          dst[i + 3] = 255;
          continue;
        }
        pr = src[i];
        pg = src[i + 1];
        pb = src[i + 2];
        if (photoAmt < 0.999) {
          warm = (1 - photoAmt) * 0.22;
          pr = mix(pr, INK[0], warm);
          pg = mix(pg, INK[1], warm);
          pb = mix(pb, INK[2], warm);
        }
        dst[i] = mix(dr, pr, photoAmt);
        dst[i + 1] = mix(dg, pg, photoAmt);
        dst[i + 2] = mix(db, pb, photoAmt);
        dst[i + 3] = 255;
      }
    }

    ctx.putImageData(frame, 0, 0);
  }

  function stop() {
    playing = false;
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

  function tick(now) {
    if (!playing) return;
    var elapsed = now - startedAt;
    if (elapsed < HOLD_MS) {
      raf = requestAnimationFrame(tick);
      return;
    }
    var t = (elapsed - HOLD_MS) / REVEAL_MS;
    if (t >= 1) {
      paint(1);
      showPhoto();
      return;
    }
    paint(smoother(t));
    raf = requestAnimationFrame(tick);
  }

  function beginHold() {
    if (!dialog.open || prefersReduced()) return;
    playing = true;
    startedAt = performance.now();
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
    if (playing) {
      sample();
      return;
    }
    if (figure.classList.contains("is-resolved")) {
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
