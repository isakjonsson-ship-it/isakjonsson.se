/* Choreographed hover loop for the DealerHub action menu demo.
   A studio pointer glides between rows until the visitor takes over. */
(function () {
  "use strict";

  var root = document.querySelector("[data-vend-hover]");
  if (!root) return;

  var menu = root.querySelector(".vend-menu");
  var cursor = root.querySelector(".vend-cursor");
  var rows = Array.prototype.slice.call(root.querySelectorAll(".vend-row"));
  if (!menu || !cursor || !rows.length) return;

  var SEQUENCE = ["bump", "pole", "edit", "delete"];
  var MOVE_MS = 920;
  var PAUSE_MS = 520;
  var RESUME_MS = 720;
  var EASE = [0.22, 1, 0.36, 1];

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  var index = 0;
  var playing = false;
  var userActive = false;
  var visible = true;
  var raf = 0;
  var timer = 0;
  var resumeTimer = 0;
  var pos = { x: 0, y: 0 };

  function rowById(id) {
    for (var i = 0; i < rows.length; i += 1) {
      if (rows[i].getAttribute("data-row") === id) return rows[i];
    }
    return rows[0];
  }

  function clearHot() {
    rows.forEach(function (row) {
      row.classList.remove("is-hot");
    });
  }

  function setHot(row) {
    clearHot();
    if (row) row.classList.add("is-hot");
  }

  function pointFor(row) {
    var host = root.getBoundingClientRect();
    var box = row.getBoundingClientRect();
    return {
      x: box.left - host.left + Math.min(box.width * 0.68, box.width - 42),
      y: box.top - host.top + box.height * 0.38
    };
  }

  function place(x, y) {
    pos.x = x;
    pos.y = y;
    cursor.style.transform = "translate3d(" + x + "px," + y + "px,0)";
  }

  function bezier(t) {
    var x1 = EASE[0];
    var y1 = EASE[1];
    var x2 = EASE[2];
    var y2 = EASE[3];
    var u = t;
    for (var i = 0; i < 6; i += 1) {
      var x = sample(u, x1, x2) - t;
      var dx = sampleDeriv(u, x1, x2);
      if (Math.abs(x) < 1e-5 || Math.abs(dx) < 1e-5) break;
      u -= x / dx;
    }
    return sample(u, y1, y2);
  }

  function sample(t, a, b) {
    return ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  }

  function sampleDeriv(t, a, b) {
    return 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  }

  function stopMotion() {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    if (timer) {
      window.clearTimeout(timer);
      timer = 0;
    }
  }

  function showCursor() {
    cursor.classList.add("is-visible");
  }

  function hideCursor() {
    cursor.classList.remove("is-visible");
  }

  function restOn(id) {
    var row = rowById(id);
    var point = pointFor(row);
    setHot(row);
    place(point.x, point.y);
    showCursor();
  }

  function rowUnderPoint(x, y) {
    var host = root.getBoundingClientRect();
    var absX = host.left + x;
    var absY = host.top + y;
    for (var i = 0; i < rows.length; i += 1) {
      var box = rows[i].getBoundingClientRect();
      if (absX >= box.left && absX <= box.right && absY >= box.top && absY <= box.bottom) {
        return rows[i];
      }
    }
    return null;
  }

  function glideTo(id, done) {
    var row = rowById(id);
    var target = pointFor(row);
    var start = { x: pos.x, y: pos.y };
    var started = 0;

    function frame(now) {
      if (!started) started = now;
      var t = Math.min(1, (now - started) / MOVE_MS);
      var e = bezier(t);
      place(start.x + (target.x - start.x) * e, start.y + (target.y - start.y) * e);
      setHot(rowUnderPoint(pos.x, pos.y));
      if (t < 1) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      raf = 0;
      setHot(row);
      if (done) done();
    }

    raf = window.requestAnimationFrame(frame);
  }

  function step() {
    if (!playing || userActive || !visible || reduced.matches) return;
    var id = SEQUENCE[index];
    var row = rowById(id);
    if (row.classList.contains("is-hot")) {
      timer = window.setTimeout(function () {
        index = (index + 1) % SEQUENCE.length;
        step();
      }, PAUSE_MS);
      return;
    }
    glideTo(id, function () {
      timer = window.setTimeout(function () {
        index = (index + 1) % SEQUENCE.length;
        step();
      }, PAUSE_MS);
    });
  }

  function startLoop() {
    if (reduced.matches) {
      playing = false;
      root.classList.add("is-live");
      restOn("pole");
      return;
    }
    if (playing || userActive || !visible) return;
    playing = true;
    root.classList.remove("is-live");
    showCursor();
    step();
  }

  function pauseForUser() {
    userActive = true;
    playing = false;
    stopMotion();
    window.clearTimeout(resumeTimer);
    hideCursor();
    clearHot();
    root.classList.add("is-live");
  }

  function scheduleResume() {
    window.clearTimeout(resumeTimer);
    resumeTimer = window.setTimeout(function () {
      userActive = false;
      root.classList.remove("is-live");
      if (reduced.matches) {
        restOn("pole");
        return;
      }
      var current = rowById(SEQUENCE[index]);
      var point = pointFor(current);
      place(point.x, point.y);
      setHot(current);
      showCursor();
      playing = false;
      timer = window.setTimeout(startLoop, 180);
    }, RESUME_MS);
  }

  function onPointerEnter(event) {
    if (event.pointerType === "touch") return;
    if (!finePointer.matches) return;
    pauseForUser();
  }

  function onPointerLeave(event) {
    if (event.pointerType === "touch") return;
    if (!userActive) return;
    scheduleResume();
  }

  function onPointerDown(event) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    pauseForUser();
    var row = event.target.closest(".vend-row");
    if (row && menu.contains(row)) setHot(row);
  }

  function onPointerUp(event) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    scheduleResume();
  }

  root.addEventListener("pointerenter", onPointerEnter);
  root.addEventListener("pointerleave", onPointerLeave);
  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("pointerup", onPointerUp);
  root.addEventListener("pointercancel", onPointerUp);

  rows.forEach(function (row) {
    row.addEventListener("click", function (event) {
      event.preventDefault();
    });
  });

  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function (entries) {
      visible = entries[0] && entries[0].isIntersecting;
      if (!visible) {
        playing = false;
        stopMotion();
        return;
      }
      if (!userActive) startLoop();
    }, { threshold: 0.35 });
    observer.observe(root);
  }

  function onViewportChange() {
    var current = rows.filter(function (row) {
      return row.classList.contains("is-hot");
    })[0] || rowById(SEQUENCE[index]);
    var point = pointFor(current);
    place(point.x, point.y);
  }

  window.addEventListener("resize", onViewportChange);

  var figure = root.closest("[data-case-theme]");
  if (figure && "MutationObserver" in window) {
    var themeWatch = new MutationObserver(onViewportChange);
    themeWatch.observe(figure, { attributes: true, attributeFilter: ["data-case-theme"] });
  }

  function onMotionChange() {
    stopMotion();
    if (reduced.matches) {
      playing = false;
      userActive = false;
      root.classList.add("is-live");
      restOn("pole");
      return;
    }
    if (!userActive) startLoop();
  }

  if (reduced.addEventListener) {
    reduced.addEventListener("change", onMotionChange);
  }

  if (reduced.matches) {
    restOn("pole");
    root.classList.add("is-live");
  } else {
    var first = pointFor(rowById(SEQUENCE[0]));
    place(first.x, first.y + 18);
    startLoop();
  }
})();
