/* Live controls for the landing manta. State is one object the shader reads
   every frame. The URL hash stores that object so a link reproduces the look. */
(function () {
  "use strict";

  var ORDER = [
    "cell", "bayer", "dither", "paper", "ink", "frame",
    "contrast", "gamma", "keyAz", "keyEl", "key", "floor", "rim", "rimPow",
    "shaft", "haze", "exposure", "distance", "speed", "paused",
    "span", "sweep", "tip", "wing", "disc", "wave", "waveLen",
    "lobe", "curl", "width", "length", "tail", "whip", "anhedral"
  ];

  var FORM_KEYS = [
    "span", "sweep", "tip", "wing", "disc", "wave", "waveLen",
    "lobe", "curl", "width", "length", "tail", "whip", "anhedral"
  ];

  var RANGES = {
    cell: [1, 8, 1],
    contrast: [0.4, 2.4, 0.01],
    gamma: [0.4, 2.4, 0.01],
    keyAz: [-180, 180, 0.1],
    keyEl: [-80, 80, 0.1],
    key: [0, 1, 0.01],
    floor: [0, 0.6, 0.01],
    rim: [0, 1.2, 0.01],
    rimPow: [0.5, 6, 0.05],
    shaft: [0, 0.6, 0.01],
    haze: [0, 2.5, 0.01],
    exposure: [0.3, 2.4, 0.01],
    distance: [0.62, 1.85, 0.01],
    speed: [0, 2, 0.01],
    span: [0.78, 1.28, 0.01],
    sweep: [0.55, 1.35, 0.01],
    tip: [0.65, 1.65, 0.01],
    wing: [0.55, 1.7, 0.01],
    disc: [0.6, 1.65, 0.01],
    wave: [0, 1.35, 0.01],
    waveLen: [0.7, 1.7, 0.01],
    lobe: [0.55, 1.55, 0.01],
    curl: [0, 1.7, 0.01],
    width: [0.72, 1.4, 0.01],
    length: [0.75, 1.35, 0.01],
    tail: [0.4, 1.4, 0.01],
    whip: [0.55, 1.7, 0.01],
    anhedral: [0.2, 1.55, 0.01]
  };

  var DEFAULTS = {
    cell: 2,
    bayer: 8,
    dither: true,
    paper: "#17181a",
    ink: "#efe9dc",
    frame: "#2a2c2f",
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
    distance: 1,
    speed: 1,
    paused: false,
    span: 1,
    sweep: 1,
    tip: 1,
    wing: 1,
    disc: 1,
    wave: 1,
    waveLen: 1,
    lobe: 1,
    curl: 1,
    width: 1,
    length: 1,
    tail: 1,
    whip: 1,
    anhedral: 1
  };

  var PRESETS = {
    current: { paper: "#17181a", ink: "#efe9dc", frame: "#2a2c2f" },
    invert: { paper: "#efe9dc", ink: "#17181a", frame: "#cfc8ba" },
    night: { paper: "#101418", ink: "#d5e3ec", frame: "#1b2830" },
    press: { paper: "#1c1510", ink: "#f1e2c6", frame: "#3a2e24" },
    bone: { paper: "#f4f0e6", ink: "#1c1915", frame: "#d8d2c6" },
    tide: { paper: "#0e1a20", ink: "#e3f0ea", frame: "#17323a" }
  };

  function quantize(n, step) {
    var inv = Math.round(1 / step);
    if (inv > 1 && Math.abs(inv * step - 1) < 1e-6) return Math.round(n * inv) / inv;
    return Math.round(n / step) * step;
  }

  function format(key, n) {
    if (key === "cell") return String(n);
    if (key === "keyAz" || key === "keyEl") return n.toFixed(1);
    return n.toFixed(2);
  }

  function cloneDefaults() {
    var o = {};
    ORDER.forEach(function (k) { o[k] = DEFAULTS[k]; });
    return o;
  }

  function isHex(v) {
    return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
  }

  function readNumber(key, value) {
    var range = RANGES[key];
    if (!range || typeof value !== "number" || !isFinite(value)) return null;
    var n = Math.min(range[1], Math.max(range[0], value));
    return quantize(n, range[2]);
  }

  var state = cloneDefaults();

  function exportState() {
    var o = {};
    ORDER.forEach(function (k) { o[k] = state[k]; });
    return o;
  }

  function isDefault() {
    return ORDER.every(function (k) { return state[k] === DEFAULTS[k]; });
  }

  function loadHash() {
    var raw = location.hash.replace(/^#/, "");
    if (!raw) return;
    var text = raw;
    try { text = decodeURIComponent(raw); } catch (e) { text = raw; }
    var data;
    try { data = JSON.parse(text); } catch (e2) { return; }
    if (!data || typeof data !== "object") return;
    ORDER.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(data, k)) return;
      var v = data[k];
      if (k === "paper" || k === "ink" || k === "frame") {
        if (isHex(v)) state[k] = v.toLowerCase();
        return;
      }
      if (k === "dither" || k === "paused") {
        if (v === true || v === false) state[k] = v;
        else if (v === 1 || v === 0) state[k] = v === 1;
        return;
      }
      if (k === "bayer") {
        if (v === 2 || v === 4 || v === 8) state[k] = v;
        return;
      }
      var n = readNumber(k, v);
      if (n !== null) state[k] = n;
    });
  }

  loadHash();

  var lastHash = JSON.stringify(exportState());
  if (location.hash) {
    history.replaceState(
      null,
      "",
      isDefault() ? location.pathname + location.search : "#" + encodeURIComponent(lastHash)
    );
  }

  function writeHash() {
    var compact = JSON.stringify(exportState());
    if (compact === lastHash) return;
    lastHash = compact;
    history.replaceState(
      null,
      "",
      isDefault() ? location.pathname + location.search : "#" + encodeURIComponent(compact)
    );
  }

  var themeMeta = document.querySelector('meta[name="theme-color"]');

  function applyColors() {
    var root = document.documentElement;
    root.style.setProperty("--paper", state.paper);
    root.style.setProperty("--ink", state.ink);
    root.style.setProperty("--frame", state.frame);
    if (themeMeta) themeMeta.setAttribute("content", state.frame);
  }

  function setVal(key) {
    var el = document.getElementById("out-" + key);
    if (el) el.textContent = format(key, state[key]);
    var input = document.getElementById("ctrl-" + key);
    if (!input) return;
    if (input.type === "range" || input.type === "color") input.value = state[key];
  }

  function paintRadios(group, current) {
    var buttons = group.querySelectorAll('[role="radio"]');
    var picked = null;
    Array.prototype.forEach.call(buttons, function (btn) {
      var on = btn.getAttribute("data-value") === current;
      btn.setAttribute("aria-checked", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
      if (on) picked = btn;
    });
    if (!picked && buttons[0]) buttons[0].tabIndex = 0;
  }

  var bayerGroup = document.getElementById("bayer-group");
  var ditherGroup = document.getElementById("dither-group");
  var presetGroup = document.getElementById("preset-group");

  function presetId() {
    var found = "";
    Object.keys(PRESETS).forEach(function (id) {
      var p = PRESETS[id];
      if (p.paper === state.paper && p.ink === state.ink && p.frame === state.frame) found = id;
    });
    return found;
  }

  function syncControls() {
    ORDER.forEach(setVal);
    paintRadios(bayerGroup, String(state.bayer));
    paintRadios(ditherGroup, state.dither ? "1" : "0");
    paintRadios(presetGroup, presetId());
    var pause = document.getElementById("pause-btn");
    pause.setAttribute("aria-pressed", state.paused ? "true" : "false");
    pause.textContent = state.paused ? "Play" : "Pause";
    applyColors();
  }

  function bindRadios(group, apply) {
    function buttons() {
      return Array.prototype.slice.call(group.querySelectorAll('[role="radio"]'));
    }
    group.addEventListener("click", function (e) {
      var btn = e.target.closest('[role="radio"]');
      if (!btn || !group.contains(btn)) return;
      apply(btn.getAttribute("data-value"));
      btn.focus();
    });
    group.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowDown" && e.key !== "ArrowLeft" && e.key !== "ArrowUp") return;
      var list = buttons();
      var i = list.indexOf(document.activeElement);
      if (i < 0) i = 0;
      e.preventDefault();
      var dir = (e.key === "ArrowRight" || e.key === "ArrowDown") ? 1 : -1;
      var next = list[(i + dir + list.length) % list.length];
      apply(next.getAttribute("data-value"));
      next.focus();
    });
  }

  syncControls();

  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var api = null;
  if (stage && canvas && typeof window.mountBayerManta === "function") {
    api = window.mountBayerManta(stage, canvas, stage, { params: state });
  }

  document.getElementById("lab-body").addEventListener("input", function (e) {
    var t = e.target;
    var key = t.getAttribute("data-key");
    if (!key) return;
    if (t.type === "range") {
      var n = readNumber(key, Number(t.value));
      if (n === null) return;
      state[key] = n;
      setVal(key);
      writeHash();
      return;
    }
    if (t.type === "color") {
      state[key] = t.value.toLowerCase();
      applyColors();
      paintRadios(presetGroup, presetId());
      writeHash();
    }
  });

  bindRadios(bayerGroup, function (value) {
    state.bayer = Number(value);
    paintRadios(bayerGroup, String(state.bayer));
    writeHash();
  });

  bindRadios(ditherGroup, function (value) {
    state.dither = value === "1";
    paintRadios(ditherGroup, state.dither ? "1" : "0");
    writeHash();
  });

  bindRadios(presetGroup, function (value) {
    var preset = PRESETS[value];
    if (!preset) return;
    state.paper = preset.paper;
    state.ink = preset.ink;
    state.frame = preset.frame;
    setVal("paper");
    setVal("ink");
    setVal("frame");
    applyColors();
    paintRadios(presetGroup, value);
    writeHash();
  });

  var pauseBtn = document.getElementById("pause-btn");
  pauseBtn.addEventListener("click", function () {
    state.paused = !state.paused;
    pauseBtn.setAttribute("aria-pressed", state.paused ? "true" : "false");
    pauseBtn.textContent = state.paused ? "Play" : "Pause";
    writeHash();
  });

  document.getElementById("replay-btn").addEventListener("click", function () {
    if (api && api.replay) api.replay();
  });

  document.getElementById("reset-btn").addEventListener("click", function () {
    ORDER.forEach(function (k) { state[k] = DEFAULTS[k]; });
    syncControls();
    writeHash();
  });

  document.getElementById("reset-form").addEventListener("click", function () {
    FORM_KEYS.forEach(function (k) { state[k] = DEFAULTS[k]; });
    FORM_KEYS.forEach(setVal);
    writeHash();
  });

  var formToggle = document.getElementById("form-toggle");
  var formSliders = document.getElementById("form-sliders");
  var formFold = document.getElementById("form-fold");
  formToggle.addEventListener("click", function () {
    var next = formToggle.getAttribute("aria-expanded") !== "true";
    formToggle.setAttribute("aria-expanded", next ? "true" : "false");
    formSliders.hidden = !next;
    formFold.classList.toggle("is-open", next);
  });

  var copyStatus = document.getElementById("copy-status");
  var copyTimer = 0;

  function markCopied(text) {
    copyStatus.textContent = text;
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(function () { copyStatus.textContent = ""; }, 1600);
  }

  document.getElementById("copy-btn").addEventListener("click", function () {
    var text = JSON.stringify(exportState(), null, 2);
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      markCopied(ok ? "Copied" : "Copy failed");
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { markCopied("Copied"); }, fallback);
    } else {
      fallback();
    }
  });

  var sheet = document.getElementById("lab-panel");
  var toggle = document.getElementById("lab-toggle");
  var toggleText = document.getElementById("toggle-text");
  var fab = document.getElementById("lab-fab");
  var body = document.getElementById("lab-body");
  var mq = window.matchMedia("(min-width: 800px)");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var open = document.documentElement.classList.contains("lab-open");

  function focusEl(el) {
    if (el && el.focus) el.focus({ preventScroll: true });
  }

  function applyChrome() {
    var desktop = mq.matches;
    document.documentElement.classList.toggle("lab-open", open && desktop);
    sheet.classList.toggle("is-open", open);
    var expanded = open ? "true" : "false";
    toggle.setAttribute("aria-expanded", expanded);
    fab.setAttribute("aria-expanded", expanded);
    toggleText.textContent = open ? "Close" : "Open";
    if (desktop) {
      fab.hidden = open;
      sheet.inert = !open;
      body.inert = false;
    } else {
      fab.hidden = true;
      sheet.inert = false;
      body.inert = !open;
    }
  }

  function setOpen(next, fromUser) {
    if (next === open) return;
    if (fromUser && !reduced.matches) {
      sheet.classList.remove("is-spring", "is-ease");
      sheet.classList.add(next ? "is-spring" : "is-ease");
      void sheet.offsetWidth;
    } else {
      sheet.classList.remove("is-spring", "is-ease");
    }
    var wasFab = document.activeElement === fab;
    open = next;
    applyChrome();
    if (!fromUser) return;
    if (open && wasFab) focusEl(toggle);
    else if (!open && mq.matches) focusEl(fab);
    else if (!open) focusEl(toggle);
  }

  applyChrome();

  toggle.addEventListener("click", function () { setOpen(!open, true); });
  fab.addEventListener("click", function () { setOpen(true, true); });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !open) return;
    if (e.target && e.target.type === "color") return;
    setOpen(false, true);
  });

  if (mq.addEventListener) {
    mq.addEventListener("change", function () {
      sheet.classList.remove("is-spring", "is-ease");
      applyChrome();
    });
  }
})();
