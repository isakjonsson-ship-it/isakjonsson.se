/* Collapse the full-viewport jellyfish into the top banner.
   The first downward gesture (or the Let's go button) reveals the page.
   After that, scrolling is left alone. A tap on the banner opens it again. */
(function () {
  "use strict";

  const root = document.documentElement;
  const hero = document.getElementById("hero");
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("gl");
  const cta = document.getElementById("lets-go");
  const expand = document.getElementById("expand");
  const skip = document.querySelector(".skip");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let collapsed = false;
  let ignoreScroll = false;
  let settleUntil = 0;
  let pointerDown = false;
  let dragged = false;
  let startX = 0;
  let startY = 0;
  let touchY = null;
  let holdGesture = false;

  function settleFor() {
    return reduced.matches ? 0 : 720;
  }

  function setCollapsed(next) {
    if (collapsed === next) return;
    collapsed = next;
    hero.classList.toggle("is-collapsed", next);
    root.classList.toggle("is-hero-open", !next);
    cta.tabIndex = next ? -1 : 0;
    cta.setAttribute("aria-hidden", next ? "true" : "false");
    cta.setAttribute("aria-expanded", next ? "false" : "true");
    expand.hidden = !next;
    expand.setAttribute("aria-expanded", next ? "false" : "true");
  }

  function collapse() {
    if (collapsed) return;
    setCollapsed(true);
    settleUntil = performance.now() + settleFor();
  }

  function expandHero() {
    ignoreScroll = true;
    if (window.scrollY > 0) window.scrollTo(0, 0);
    setCollapsed(false);
    window.setTimeout(function () { ignoreScroll = false; }, 90);
  }

  function updateCrop() {
    const px = Math.round(window.innerHeight * 0.14 / 3) * 3;
    hero.style.setProperty("--crop", px + "px");
  }
  updateCrop();
  window.addEventListener("resize", updateCrop);

  if (canvas && stage && typeof window.mountBayerJellyfish === "function") {
    window.mountBayerJellyfish(stage, canvas, hero);
  }

  cta.addEventListener("click", function () {
    collapse();
  });

  expand.addEventListener("click", function (event) {
    event.stopPropagation();
    if (dragged) return;
    expandHero();
    cta.focus({ preventScroll: true });
  });

  hero.addEventListener("pointerdown", function (event) {
    pointerDown = true;
    dragged = false;
    startX = event.clientX;
    startY = event.clientY;
  });

  hero.addEventListener("pointermove", function (event) {
    if (!pointerDown) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 12) dragged = true;
  });

  function endPointer() { pointerDown = false; }
  hero.addEventListener("pointerup", endPointer);
  hero.addEventListener("pointercancel", endPointer);

  hero.addEventListener("click", function (event) {
    if (!collapsed || dragged) return;
    if (event.target.closest("#lets-go, #expand")) return;
    expandHero();
  });

  window.addEventListener("wheel", function (event) {
    if (event.ctrlKey || event.metaKey) return;
    const settling = performance.now() < settleUntil;
    if (!collapsed && event.deltaY > 0) {
      event.preventDefault();
      collapse();
      return;
    }
    if (settling) event.preventDefault();
  }, { passive: false });

  window.addEventListener("touchstart", function (event) {
    if (event.touches.length === 1) {
      touchY = event.touches[0].clientY;
      holdGesture = false;
    }
  }, { passive: true });

  window.addEventListener("touchmove", function (event) {
    if (touchY == null || !event.touches.length) return;
    const dy = touchY - event.touches[0].clientY;
    if (!collapsed && dy > 28) {
      event.preventDefault();
      holdGesture = true;
      collapse();
      return;
    }
    if (holdGesture) event.preventDefault();
  }, { passive: false });

  window.addEventListener("touchend", function () {
    touchY = null;
    holdGesture = false;
  });

  window.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const down = event.key === "ArrowDown" || event.key === "PageDown" || event.key === " " || event.key === "Spacebar";
    if (!down) return;
    if (!collapsed) {
      if (event.target === cta && (event.key === " " || event.key === "Spacebar")) return;
      event.preventDefault();
      collapse();
      return;
    }
    if (performance.now() < settleUntil) event.preventDefault();
  });

  window.addEventListener("scroll", function () {
    if (ignoreScroll || collapsed) return;
    if (window.scrollY > 0) collapse();
  }, { passive: true });

  if (skip) {
    skip.addEventListener("click", function () { collapse(); });
  }

  if (window.scrollY > 0 || location.hash === "#content") collapse();
})();
