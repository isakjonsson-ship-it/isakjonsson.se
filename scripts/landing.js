/* Full-screen landing. The page itself does not scroll.
   Work and About me open one overlay at a time. */
(function () {
  "use strict";

  const hero = document.getElementById("hero");
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("gl");
  const workBtn = document.getElementById("work-btn");
  const aboutBtn = document.getElementById("about-btn");
  const work = document.getElementById("work");
  const about = document.getElementById("about");

  if (canvas && stage && typeof window.mountBayerManta === "function") {
    window.mountBayerManta(stage, canvas, hero);
  }

  const shell = document.getElementById("work-shell");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const MORPH_MS = 420;
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  let workPhase = "closed";
  let closeTimer = 0;
  let closeFallback = 0;

  function safeArea() {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const box = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    };
    probe.remove();
    return box;
  }

  function buttonRect() {
    const r = workBtn.getBoundingClientRect();
    const radius = getComputedStyle(workBtn).borderRadius || "0px";
    return { top: r.top, left: r.left, width: r.width, height: r.height, radius: radius };
  }

  function targetRect() {
    const margin = 20;
    const safe = safeArea();
    return {
      top: margin + safe.top,
      left: margin + safe.left,
      width: window.innerWidth - margin * 2 - safe.left - safe.right,
      height: window.innerHeight - margin * 2 - safe.top - safe.bottom,
      radius: "0px"
    };
  }

  function paintShell(rect, animate) {
    const motion = animate && !reduced.matches;
    shell.style.transition = motion
      ? "top " + MORPH_MS + "ms " + EASE + ", left " + MORPH_MS + "ms " + EASE + ", width " + MORPH_MS + "ms " + EASE + ", height " + MORPH_MS + "ms " + EASE + ", border-radius " + MORPH_MS + "ms " + EASE + ", background-color " + MORPH_MS + "ms ease"
      : "none";
    shell.style.top = rect.top + "px";
    shell.style.left = rect.left + "px";
    shell.style.width = rect.width + "px";
    shell.style.height = rect.height + "px";
    shell.style.borderRadius = rect.radius;
  }

  function openWork() {
    if (workPhase === "opening" || workPhase === "open") return;
    window.clearTimeout(closeTimer);
    window.clearTimeout(closeFallback);
    if (about.open) about.close();
    const from = buttonRect();
    workPhase = "opening";
    if (!work.open) work.showModal();
    workBtn.setAttribute("aria-expanded", "true");
    shell.classList.remove("is-open");
    paintShell(from, false);
    shell.getBoundingClientRect();
    const reveal = function () {
      paintShell(targetRect(), true);
      shell.classList.add("is-open");
      workPhase = "open";
    };
    if (reduced.matches) reveal();
    else requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    const closeBtn = work.querySelector("[data-close]");
    if (closeBtn) closeBtn.focus();
  }

  function finishClose() {
    window.clearTimeout(closeFallback);
    workPhase = "closed";
    shell.classList.remove("is-open");
    shell.style.transition = "none";
    if (work.open) work.close();
  }

  function closeWork() {
    if (!work.open || workPhase === "closing") return;
    workPhase = "closing";
    shell.classList.remove("is-open");
    const run = function () {
      const back = buttonRect();
      paintShell(back, true);
      if (reduced.matches) {
        finishClose();
        return;
      }
      const onEnd = function (event) {
        if (event.target !== shell || event.propertyName !== "height") return;
        shell.removeEventListener("transitionend", onEnd);
        finishClose();
      };
      shell.addEventListener("transitionend", onEnd);
      closeFallback = window.setTimeout(function () {
        shell.removeEventListener("transitionend", onEnd);
        finishClose();
      }, MORPH_MS + 80);
    };
    if (reduced.matches) run();
    else closeTimer = window.setTimeout(run, 130);
  }

  aboutBtn.addEventListener("click", function () {
    if (about.open) about.close();
    else {
      if (work.open) closeWork();
      about.showModal();
      aboutBtn.setAttribute("aria-expanded", "true");
      const closeBtn = about.querySelector("[data-close]");
      if (closeBtn) closeBtn.focus();
    }
  });

  about.addEventListener("close", function () {
    aboutBtn.setAttribute("aria-expanded", "false");
    if (!work.open) aboutBtn.focus();
  });

  about.addEventListener("click", function (event) {
    if (event.target === about) about.close();
  });

  about.querySelector("[data-close]").addEventListener("click", function () {
    about.close();
  });

  work.addEventListener("close", function () {
    workBtn.setAttribute("aria-expanded", "false");
    workPhase = "closed";
    if (!about.open) workBtn.focus();
  });

  work.addEventListener("cancel", function (event) {
    event.preventDefault();
    closeWork();
  });

  work.addEventListener("click", function (event) {
    if (event.target === work) closeWork();
  });

  work.querySelector("[data-close]").addEventListener("click", function () {
    closeWork();
  });

  workBtn.addEventListener("click", function () {
    if (work.open) closeWork();
    else openWork();
  });

  function blockPageScroll(event) {
    if (event.target.closest && event.target.closest(".panel, .work-cards")) return;
    event.preventDefault();
  }

  window.addEventListener("wheel", blockPageScroll, { passive: false });
  window.addEventListener("touchmove", blockPageScroll, { passive: false });

  window.addEventListener("keydown", function (event) {
    if (event.target.closest && event.target.closest("dialog")) return;
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "PageDown" || key === "PageUp" || key === " " || key === "Spacebar") {
      if (event.target.closest && event.target.closest("button, a")) return;
      event.preventDefault();
    }
  });
})();
