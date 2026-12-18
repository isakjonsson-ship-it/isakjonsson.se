/* Full-screen landing. The page itself does not scroll.
   Work and About me open at full size; only opacity and a short lift move. */
(function () {
  "use strict";

  var hero = document.getElementById("hero");
  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var dock = document.getElementById("nav");
  var workBtn = document.getElementById("work-btn");
  var aboutBtn = document.getElementById("about-btn");
  var work = document.getElementById("work");
  var about = document.getElementById("about");
  var shell = document.getElementById("work-shell");
  var panel = document.getElementById("about-panel");
  var buttonsShown = false;

  function showButtons() {
    if (buttonsShown) return;
    buttonsShown = true;
    document.documentElement.classList.add("buttons-ready");
    if (dock) dock.inert = false;
  }

  window.addEventListener("bayer-manta-ready", showButtons);
  window.setTimeout(showButtons, 3000);

  var mounted = null;
  if (canvas && stage && typeof window.mountBayerManta === "function") {
    var look = {};
    var src = window.mantaLanding;
    Object.keys(src).forEach(function (k) {
      if (k === "paper" || k === "ink" || k === "frame") return;
      look[k] = src[k];
    });
    mounted = window.mountBayerManta(stage, canvas, stage, { params: look });
  }
  if (!mounted || mounted.ok === false) showButtons();

  if (document.fonts && document.fonts.load) {
    document.fonts.load("600 16px Inter");
  }

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var workPhase = "closed";
  var workGen = 0;
  var workOpenTimer = 0;
  var workCloseTimer = 0;
  var pendingAbout = false;
  var aboutGen = 0;
  var aboutClosing = false;
  var aboutTimer = 0;
  var aboutEnd = null;
  /* Mirrors --close-ms, plus a frame of slack if transitionend is missed. */
  var CLOSE_FALLBACK_MS = 230;

  function focusDialog(dialog) {
    if (dialog && dialog.focus) dialog.focus({ preventScroll: true });
  }

  function clearWorkTimers() {
    window.clearTimeout(workOpenTimer);
    window.clearTimeout(workCloseTimer);
  }

  function finishClose() {
    clearWorkTimers();
    if (workPhase === "closed" && !work.open) {
      if (pendingAbout) {
        pendingAbout = false;
        openAbout();
      }
      return;
    }
    workPhase = "closed";
    if (work.open) work.close();
    work.classList.remove("is-open");
    if (pendingAbout) {
      pendingAbout = false;
      openAbout();
    }
  }

  function armClose(el, done) {
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== "opacity") return;
      /* Ignore a cancelled open transition; only the fade-out should finish. */
      if (parseFloat(getComputedStyle(el).opacity) > 0.2) return;
      el.removeEventListener("transitionend", onEnd);
      done();
    };
    el.addEventListener("transitionend", onEnd);
    workCloseTimer = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      done();
    }, CLOSE_FALLBACK_MS);
  }

  /* One painted frame at the final size, then the fade. Two frames so WebKit
     rasters the header and cards with the shell before opacity moves. */
  function revealDialog(dialog, gen, still) {
    dialog.classList.remove("is-open");
    if (!dialog.open) dialog.showModal();
    if (reduced.matches) {
      dialog.classList.add("is-open");
      return;
    }
    void dialog.offsetWidth;
    var show = function () {
      if (!still(gen)) return;
      dialog.classList.add("is-open");
    };
    requestAnimationFrame(function () {
      requestAnimationFrame(show);
    });
    return window.setTimeout(show, 64);
  }

  function openWork() {
    if (workPhase === "opening" || workPhase === "open") return;
    clearWorkTimers();
    pendingAbout = false;
    if (about.open) about.close();
    var gen = ++workGen;
    workPhase = "opening";
    workBtn.setAttribute("aria-expanded", "true");
    workOpenTimer = revealDialog(work, gen, function (token) {
      if (token !== workGen || workPhase !== "opening") return false;
      workPhase = "open";
      return true;
    }) || 0;
    if (reduced.matches) workPhase = "open";
    focusDialog(work);
  }

  function closeWork() {
    if (!work.open || workPhase === "closing") return;
    var revealed = work.classList.contains("is-open");
    workPhase = "closing";
    workGen += 1;
    clearWorkTimers();
    workBtn.setAttribute("aria-expanded", "false");
    work.classList.remove("is-open");
    if (reduced.matches || !revealed) {
      finishClose();
      return;
    }
    armClose(shell, finishClose);
  }

  function detachAboutEnd() {
    if (aboutEnd) {
      panel.removeEventListener("transitionend", aboutEnd);
      aboutEnd = null;
    }
    window.clearTimeout(aboutTimer);
  }

  function finishAbout() {
    detachAboutEnd();
    if (!aboutClosing) return;
    aboutClosing = false;
    if (about.open) about.close();
    about.classList.remove("is-open");
  }

  function openAbout() {
    if (about.open) return;
    if (work.open || workPhase === "opening" || workPhase === "closing") {
      pendingAbout = true;
      if (workPhase !== "closing") closeWork();
      return;
    }
    detachAboutEnd();
    var gen = ++aboutGen;
    aboutClosing = false;
    aboutBtn.setAttribute("aria-expanded", "true");
    aboutTimer = revealDialog(about, gen, function (token) {
      return token === aboutGen && about.open && !aboutClosing;
    }) || 0;
    focusDialog(about);
  }

  function closeAbout() {
    if (!about.open || aboutClosing) return;
    var revealed = about.classList.contains("is-open");
    aboutClosing = true;
    aboutGen += 1;
    detachAboutEnd();
    aboutBtn.setAttribute("aria-expanded", "false");
    about.classList.remove("is-open");
    if (reduced.matches || !revealed) {
      finishAbout();
      return;
    }
    aboutEnd = function (event) {
      if (event.target !== panel || event.propertyName !== "opacity") return;
      if (parseFloat(getComputedStyle(panel).opacity) > 0.2) return;
      finishAbout();
    };
    panel.addEventListener("transitionend", aboutEnd);
    aboutTimer = window.setTimeout(finishAbout, CLOSE_FALLBACK_MS);
  }

  aboutBtn.addEventListener("click", function () {
    if (about.open) closeAbout();
    else openAbout();
  });

  about.addEventListener("close", function () {
    detachAboutEnd();
    aboutClosing = false;
    about.classList.remove("is-open");
    aboutBtn.setAttribute("aria-expanded", "false");
    if (!work.open) aboutBtn.focus({ preventScroll: true });
  });

  about.addEventListener("click", function (event) {
    if (event.target === about) closeAbout();
  });

  about.querySelector("[data-close]").addEventListener("click", function () {
    closeAbout();
  });

  about.addEventListener("cancel", function (event) {
    event.preventDefault();
    closeAbout();
  });

  work.addEventListener("close", function () {
    workBtn.setAttribute("aria-expanded", "false");
    workPhase = "closed";
    if (!about.open && !pendingAbout) workBtn.focus({ preventScroll: true });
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
    var key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "PageDown" || key === "PageUp" || key === " " || key === "Spacebar") {
      if (event.target.closest && event.target.closest("button, a")) return;
      event.preventDefault();
    }
  });
})();
