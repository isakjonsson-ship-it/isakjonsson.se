/* Full-screen landing. The page itself does not scroll.
   Work and About me share one modal shell. About keeps the shared size.
   On a wide screen, Work hugs the case grid. Only a short fade moves.
   Below 800px the same shells sit as bottom sheets and slide from the foot. */
(function () {
  "use strict";

  var stage = document.getElementById("stage");
  var slot = document.getElementById("stage-slot");
  var canvas = document.getElementById("gl");
  var dock = document.getElementById("nav");
  var buttonsShown = false;
  var introArmed = false;
  var introStarted = false;
  var introSettled = false;
  var holdTimer = 0;
  var uiTimer = 0;
  var settleTimer = 0;
  var settleFrame = 0;
  var buttonFrame = 0;
  var HOLD_MS = 520;
  var DESKTOP_HOLD_MS = 1000;
  var SETTLE_MS = 1050;
  var UI_DELAY_MS = 220;
  var BUTTON_GAP = 16;
  var BUTTON_MS = 720;
  var STAGGER_MS = 85;
  var INTRO_FALLBACK_MS = 3000;
  /* Desktop holds the fullscreen manta for a second. The fallback has to
     outlast that hold and the settle that follows. */
  var DESKTOP_INTRO_FALLBACK_MS = 4500;

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var desktop = window.matchMedia("(min-width: 800px)");

  function showButtons() {
    if (buttonsShown) return;
    buttonsShown = true;
    document.documentElement.classList.add("buttons-ready");
    if (dock) dock.inert = false;
  }

  function skipIntro() {
    return reduced.matches
      || document.documentElement.hasAttribute("data-open-modal")
      || !document.documentElement.classList.contains("is-intro");
  }

  function viewportBox() {
    return {
      top: 0,
      left: 0,
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight
    };
  }

  function pinStage(box, radius) {
    if (!stage) return;
    stage.style.position = "fixed";
    stage.style.top = box.top + "px";
    stage.style.left = box.left + "px";
    stage.style.width = box.width + "px";
    stage.style.height = box.height + "px";
    stage.style.borderRadius = radius;
    stage.style.zIndex = "4";
  }

  function clearStagePin() {
    if (!stage) return;
    stage.style.position = "";
    stage.style.top = "";
    stage.style.left = "";
    stage.style.width = "";
    stage.style.height = "";
    stage.style.borderRadius = "";
    stage.style.zIndex = "";
    stage.classList.remove("is-flying");
  }

  function revealHeader() {
    document.documentElement.classList.add("ui-in");
  }

  function dockIsClear() {
    if (!stage || !dock) return true;
    var stageBox = stage.getBoundingClientRect();
    var dockBox = dock.getBoundingClientRect();
    return stageBox.bottom <= dockBox.top - BUTTON_GAP
      || stageBox.right <= dockBox.left - BUTTON_GAP
      || stageBox.left >= dockBox.right + BUTTON_GAP
      || stageBox.top >= dockBox.bottom + BUTTON_GAP;
  }

  function revealButtons() {
    if (buttonFrame) {
      cancelAnimationFrame(buttonFrame);
      buttonFrame = 0;
    }
    showButtons();
  }

  function watchButtonClear() {
    if (introSettled || buttonsShown) return;
    if (dockIsClear()) {
      revealButtons();
      return;
    }
    buttonFrame = requestAnimationFrame(watchButtonClear);
  }

  function finishIntro() {
    if (introSettled) return;
    introSettled = true;
    window.clearTimeout(holdTimer);
    window.clearTimeout(uiTimer);
    window.clearTimeout(settleTimer);
    if (settleFrame) {
      cancelAnimationFrame(settleFrame);
      settleFrame = 0;
    }
    if (buttonFrame) {
      cancelAnimationFrame(buttonFrame);
      buttonFrame = 0;
    }
    clearStagePin();
    document.documentElement.classList.remove("is-intro");
    document.documentElement.classList.remove("is-settling");
    document.documentElement.classList.add("is-settled");
    document.documentElement.classList.add("ui-in");
    showButtons();
  }

  function startSettle() {
    if (introStarted || introSettled) return;
    if (skipIntro() || !stage || !slot) {
      finishIntro();
      return;
    }
    introStarted = true;
    pinStage(viewportBox(), "0px");
    stage.classList.add("is-flying");
    document.documentElement.classList.add("is-settling");
    void stage.offsetWidth;
    var target = slot.getBoundingClientRect();
    settleFrame = requestAnimationFrame(function () {
      settleFrame = 0;
      if (introSettled) return;
      pinStage({
        top: target.top,
        left: target.left,
        width: target.width,
        height: target.height
      }, "17px");
    });
    uiTimer = window.setTimeout(revealHeader, UI_DELAY_MS);
    watchButtonClear();
    /* Keep the intro class until the rising buttons have landed. */
    settleTimer = window.setTimeout(finishIntro, SETTLE_MS + BUTTON_MS + STAGGER_MS);
  }

  function armIntro() {
    if (introArmed || introSettled) return;
    if (skipIntro()) {
      introArmed = true;
      finishIntro();
      return;
    }
    introArmed = true;
    holdTimer = window.setTimeout(startSettle, desktop.matches ? DESKTOP_HOLD_MS : HOLD_MS);
  }

  window.addEventListener("resize", function () {
    if (!introStarted || introSettled || !stage || !slot) return;
    var target = slot.getBoundingClientRect();
    pinStage({
      top: target.top,
      left: target.left,
      width: target.width,
      height: target.height
    }, "17px");
  });

  window.addEventListener("bayer-manta-frame", armIntro);
  window.setTimeout(function () {
    if (!introSettled) finishIntro();
  }, desktop.matches ? DESKTOP_INTRO_FALLBACK_MS : INTRO_FALLBACK_MS);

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
  if (!mounted || mounted.ok === false) finishIntro();
  else if (skipIntro()) finishIntro();

  if (document.fonts && document.fonts.load) {
    document.fonts.load("600 16px \"DM Sans\"");
  }
  /* A little past the close duration, in case transitionend never fires. */
  var pending = null;
  /* Pointer and touch should not leave a visible ring on the trigger. */
  var keyboardFocus = false;

  function closeFallbackMs() {
    return desktop.matches ? 230 : 320;
  }

  var modals = Array.prototype.map.call(
    document.querySelectorAll("dialog.overlay"),
    function (dialog) {
      return {
        dialog: dialog,
        button: document.querySelector('[aria-controls="' + dialog.id + '"]'),
        shell: dialog.querySelector(".modal"),
        phase: "closed",
        gen: 0,
        timer: 0,
        fallback: 0,
        expanded: false
      };
    }
  );

  function safeArea() {
    var probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    var cs = getComputedStyle(probe);
    var box = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    };
    probe.remove();
    return box;
  }

  function roundRect(rect) {
    var top = Math.round(rect.top);
    var left = Math.round(rect.left);
    return {
      top: top,
      left: left,
      width: Math.round(rect.left + rect.width) - left,
      height: Math.round(rect.top + rect.height) - top,
      radius: rect.radius || "0px"
    };
  }

  /* Lay the cases out at `width` and return the shell height that
     holds the header plus the case grid, plus a couple of pixels of slack. */
  function workHeight(shell, width) {
    var head = shell.querySelector(".modal-head");
    var cases = shell.querySelector(".cases");
    if (!head || !cases) return 0;
    var prevWidth = shell.style.width;
    var prevHeight = shell.style.height;
    shell.style.width = width + "px";
    shell.style.height = "2400px";
    var shellCss = getComputedStyle(shell);
    var headCss = getComputedStyle(head);
    var height = (parseFloat(shellCss.borderTopWidth) || 0)
      + (parseFloat(shellCss.borderBottomWidth) || 0)
      + (parseFloat(shellCss.paddingTop) || 0)
      + (parseFloat(shellCss.paddingBottom) || 0)
      + head.getBoundingClientRect().height
      + (parseFloat(headCss.marginBottom) || 0)
      + cases.getBoundingClientRect().height;
    shell.style.width = prevWidth;
    shell.style.height = prevHeight;
    return Math.ceil(height) + 2;
  }

  function aboutHeight(shell, width) {
    var head = shell.querySelector(".modal-head");
    var copy = shell.querySelector(".about-copy");
    if (!head || !copy) return 0;
    var prevWidth = shell.style.width;
    var prevHeight = shell.style.height;
    shell.style.width = width + "px";
    shell.style.height = "2400px";
    var shellCss = getComputedStyle(shell);
    var headCss = getComputedStyle(head);
    var height = (parseFloat(shellCss.borderTopWidth) || 0)
      + (parseFloat(shellCss.borderBottomWidth) || 0)
      + (parseFloat(shellCss.paddingTop) || 0)
      + (parseFloat(shellCss.paddingBottom) || 0)
      + head.getBoundingClientRect().height
      + (parseFloat(headCss.marginBottom) || 0)
      + copy.getBoundingClientRect().height;
    shell.style.width = prevWidth;
    shell.style.height = prevHeight;
    return Math.ceil(height) + 2;
  }

  function targetRect(modal) {
    if (!desktop.matches) {
      return {
        top: 0,
        left: 0,
        width: window.innerWidth,
        height: 0,
        radius: "40px 40px 0 0",
        sheet: true
      };
    }
    var safe = safeArea();
    var innerW = window.innerWidth - safe.left - safe.right;
    var innerH = window.innerHeight - safe.top - safe.bottom;
    var gutterX = Math.max(48, Math.round(innerW * 0.055));
    var gutterY = Math.max(40, Math.round(innerH * 0.06));
    var width = Math.min(1320, innerW - gutterX * 2);
    var height = Math.min(860, innerH - gutterY * 2);
    if (width < 640) width = Math.max(320, innerW - 48);
    if (height < 420) height = Math.max(280, innerH - 32);
    var rect = {
      top: safe.top + Math.round((innerH - height) / 2),
      left: safe.left + Math.round((innerW - width) / 2),
      width: width,
      height: height,
      radius: "22px"
    };
    if (modal && modal.shell && modal.dialog && modal.dialog.id === "about") {
      var aboutWidth = Math.round(width);
      var aboutFitted = aboutHeight(modal.shell, aboutWidth);
      if (aboutFitted < 240) return rect;
      var aboutInset = Math.max(28, Math.round(innerH * 0.035));
      var aboutMax = Math.max(280, innerH - aboutInset * 2);
      var aboutH = Math.min(Math.max(aboutFitted, height), aboutMax);
      rect.width = aboutWidth;
      rect.height = aboutH;
      rect.left = safe.left + Math.round((innerW - aboutWidth) / 2);
      rect.top = safe.top + Math.round((innerH - aboutH) / 2);
      return rect;
    }
    if (!modal || !modal.shell || !modal.dialog || modal.dialog.id !== "work") return rect;
    /* Same width as About. Height drops to the case grid, and the
       vertical inset stays tight enough that a two-row grid can fit. */
    var workWidth = Math.round(width);
    var fitted = workHeight(modal.shell, workWidth);
    if (fitted < 240) return rect;
    var workInset = Math.max(28, Math.round(innerH * 0.035));
    var maxH = Math.max(280, innerH - workInset * 2);
    var nextH = Math.min(fitted, maxH);
    rect.width = workWidth;
    rect.height = nextH;
    rect.left = safe.left + Math.round((innerW - workWidth) / 2);
    rect.top = safe.top + Math.round((innerH - nextH) / 2);
    return rect;
  }

  function place(el, rect) {
    var box = roundRect(rect);
    el.style.position = "fixed";
    el.style.right = "auto";
    el.style.maxWidth = "none";
    el.style.margin = "0";
    el.style.left = box.left + "px";
    el.style.width = box.width + "px";
    el.style.borderRadius = box.radius;
    if (rect.sheet) {
      var expanded = el.classList.contains("is-expanded");
      el.style.top = "auto";
      el.style.bottom = "0";
      el.style.height = expanded ? "97dvh" : "86dvh";
      el.style.maxHeight = expanded ? "97dvh" : "86dvh";
      return;
    }
    el.style.top = box.top + "px";
    el.style.bottom = "auto";
    el.style.height = box.height + "px";
    el.style.maxHeight = "none";
  }

  function focusDialog(dialog) {
    if (dialog && dialog.focus) dialog.focus({ preventScroll: true });
  }

  function restoreTriggerFocus(button) {
    if (!button || typeof button.focus !== "function") return;
    if (keyboardFocus) {
      button.focus({ preventScroll: true });
      return;
    }
    button.focus({ preventScroll: true, focusVisible: false });
    if (button.matches && button.matches(":focus-visible") && typeof button.blur === "function") {
      button.blur();
    }
  }

  function anyOpen() {
    return modals.some(function (modal) { return modal.dialog.open; });
  }

  function modalById(id) {
    for (var i = 0; i < modals.length; i++) {
      if (modals[i].dialog.id === id) return modals[i];
    }
    return null;
  }

  function modalFromHash() {
    var id = (location.hash || "").replace(/^#/, "");
    if (id !== "work" && id !== "about") return null;
    return modalById(id);
  }

  function writeHash(id) {
    if (id) {
      if (location.hash === "#" + id) return;
      history.replaceState(null, "", "#" + id);
      return;
    }
    if (location.hash !== "#work" && location.hash !== "#about") return;
    history.replaceState(null, "", location.pathname + location.search);
  }

  function busyOther(modal) {
    for (var i = 0; i < modals.length; i++) {
      var other = modals[i];
      if (other === modal) continue;
      if (other.phase === "opening" || other.phase === "open" || other.phase === "closing") return other;
    }
    return null;
  }

  function finishClose(modal) {
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    if (modal.phase === "closed" && !modal.dialog.open) {
      var early = pending;
      pending = null;
      if (early) openModal(early);
      return;
    }
    modal.phase = "closed";
    if (modal.dialog.open) modal.dialog.close();
    modal.dialog.classList.remove("is-open");
    if (modal.shell) {
      modal.shell.classList.remove("is-dragging");
      modal.shell.classList.remove("is-expanded");
      modal.shell.style.transform = "";
      modal.expanded = false;
    }
    var next = pending;
    pending = null;
    if (next) openModal(next);
    else writeHash("");
  }

  function armEnd(modal) {
    var el = modal.shell;
    var prop = desktop.matches ? "opacity" : "transform";
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== prop) return;
      if (desktop.matches && parseFloat(getComputedStyle(el).opacity) > 0.2) return;
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    };
    el.addEventListener("transitionend", onEnd);
    modal.fallback = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    }, closeFallbackMs());
  }

  function openModal(modal, instant) {
    if (!modal || !modal.shell || !modal.button) return;
    if (modal.phase === "opening" || modal.phase === "open") return;
    if (modal.phase === "closing") {
      pending = modal;
      return;
    }
    var other = busyOther(modal);
    if (other) {
      pending = modal;
      if (other.phase !== "closing") closeModal(other);
      return;
    }
    pending = null;
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    var gen = ++modal.gen;
    modal.phase = "opening";
    modal.button.setAttribute("aria-expanded", "true");
    modal.dialog.classList.remove("is-open");
    modal.shell.classList.remove("is-dragging");
    modal.shell.classList.remove("is-expanded");
    modal.shell.style.transform = "";
    modal.expanded = false;
    var body = modal.shell.querySelector(".modal-body");
    if (body) body.scrollTop = 0;
    /* Show before measuring. A closed dialog is display:none, so Work
       cannot read the case row until the top layer exists. */
    if (!modal.dialog.open) modal.dialog.showModal();
    place(modal.shell, targetRect(modal));
    focusDialog(modal.dialog);
    writeHash(modal.dialog.id);
    if (instant || reduced.matches) {
      modal.dialog.classList.add("is-open");
      modal.phase = "open";
      return;
    }
    /* One painted frame at the final size, then the fade. Two frames so
       WebKit rasters the header and cases with the shell before opacity moves. */
    void modal.shell.offsetWidth;
    var reveal = function () {
      if (gen !== modal.gen || modal.phase !== "opening") return;
      modal.dialog.classList.add("is-open");
      modal.phase = "open";
    };
    requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    modal.timer = window.setTimeout(reveal, 64);
    if (document.fonts && document.fonts.ready && (modal.dialog.id === "work" || modal.dialog.id === "about")) {
      document.fonts.ready.then(function () {
        if (modal.phase !== "open" && modal.phase !== "opening") return;
        place(modal.shell, targetRect(modal));
      });
    }
  }

  function closeModal(modal) {
    if (!modal.dialog.open || modal.phase === "closing") return;
    var revealed = modal.dialog.classList.contains("is-open");
    modal.phase = "closing";
    modal.gen += 1;
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    modal.button.setAttribute("aria-expanded", "false");
    modal.dialog.classList.remove("is-open");
    modal.shell.classList.remove("is-dragging");
    if (reduced.matches || !revealed) {
      finishClose(modal);
      return;
    }
    armEnd(modal);
  }

  modals.forEach(function (modal) {
    if (!modal.button || !modal.shell) return;

    modal.button.addEventListener("click", function () {
      if (modal.dialog.open) closeModal(modal);
      else openModal(modal);
    });

    modal.dialog.addEventListener("close", function () {
      modal.button.setAttribute("aria-expanded", "false");
      modal.phase = "closed";
      modal.dialog.classList.remove("is-open");
      if (!anyOpen() && !pending) {
        writeHash("");
        /* Dialog close restores the previous focus after this event.
           Run after that so a pointer close cannot keep a visible ring. */
        restoreTriggerFocus(modal.button);
        requestAnimationFrame(function () {
          restoreTriggerFocus(modal.button);
        });
      }
    });

    modal.dialog.addEventListener("cancel", function (event) {
      event.preventDefault();
      closeModal(modal);
    });

    modal.dialog.addEventListener("click", function (event) {
      if (event.target === modal.dialog) closeModal(modal);
    });

    var closeBtn = modal.dialog.querySelector("[data-close]");
    if (closeBtn) closeBtn.addEventListener("click", function () { closeModal(modal); });

    bindSheetDrag(modal);
  });

  window.addEventListener("resize", function () {
    modals.forEach(function (modal) {
      if (modal.phase === "open") place(modal.shell, targetRect(modal));
    });
  });

  function viewportHeight() {
    if (window.visualViewport && window.visualViewport.height) return window.visualViewport.height;
    return window.innerHeight;
  }

  function setSheetExpanded(modal, expanded) {
    modal.expanded = !!expanded;
    if (!modal.shell) return;
    modal.shell.classList.toggle("is-expanded", modal.expanded);
    if (desktop.matches) return;
    var height = modal.expanded ? "97dvh" : "86dvh";
    modal.shell.style.height = height;
    modal.shell.style.maxHeight = height;
  }

  function bindSheetDrag(modal) {
    var shell = modal.shell;
    var body = shell.querySelector(".modal-body");
    var tracking = false;
    var dragging = false;
    var expanding = false;
    var fromBody = false;
    var startY = 0;
    var startX = 0;
    var lastY = 0;
    var lastT = 0;
    var velocity = 0;
    var restPx = 0;
    var expandPx = 0;

    function touchPoint(event) {
      if (event.touches && event.touches[0]) return event.touches[0];
      if (event.changedTouches && event.changedTouches[0]) return event.changedTouches[0];
      return event;
    }

    function resetDrag() {
      tracking = false;
      dragging = false;
      expanding = false;
      fromBody = false;
      velocity = 0;
      shell.classList.remove("is-dragging");
      shell.style.transform = "";
      setSheetExpanded(modal, modal.expanded);
    }

    function onStart(event) {
      if (desktop.matches || modal.phase !== "open") return;
      if (event.touches && event.touches.length !== 1) return;
      var target = event.target;
      if (!shell.contains(target)) return;
      /* Close stays a tap target. Every other point on the sheet can
         start a dismiss drag, including padding and the chrome gaps. */
      if (target.closest && target.closest(".modal-close")) return;
      var onBody = !!(target.closest && target.closest(".modal-body"));
      fromBody = onBody;
      if (fromBody && body && body.scrollTop > 0) return;
      var point = touchPoint(event);
      tracking = true;
      dragging = false;
      expanding = false;
      startY = lastY = point.clientY;
      startX = point.clientX;
      lastT = event.timeStamp;
      velocity = 0;
      restPx = Math.round(viewportHeight() * 0.86);
      expandPx = Math.round(viewportHeight() * 0.97);
    }

    function onMove(event) {
      if (!tracking) return;
      var point = touchPoint(event);
      var dy = point.clientY - startY;
      var dx = point.clientX - startX;
      var dt = Math.max(1, event.timeStamp - lastT);
      velocity = (point.clientY - lastY) / dt;
      lastY = point.clientY;
      lastT = event.timeStamp;

      if (!dragging && !expanding) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          tracking = false;
          return;
        }
        if (!fromBody && dy <= -10 && !modal.expanded) {
          expanding = true;
          shell.classList.add("is-dragging");
        } else {
          if (fromBody && (dy <= 0 || (body && body.scrollTop > 0))) {
            tracking = false;
            if (dy < 0) setSheetExpanded(modal, true);
            return;
          }
          if (dy < 10) return;
          dragging = true;
          shell.classList.add("is-dragging");
        }
      }

      if (expanding) {
        if (event.cancelable) event.preventDefault();
        var next = Math.max(restPx, Math.min(expandPx, restPx - dy));
        shell.style.height = next + "px";
        shell.style.maxHeight = next + "px";
        return;
      }

      if (event.cancelable) event.preventDefault();
      shell.style.transform = "translate3d(0," + Math.max(0, dy) + "px,0)";
    }

    function onEnd(event) {
      if (!tracking) return;
      var dragged = dragging;
      var grew = expanding;
      var point = touchPoint(event);
      var dy = point.clientY - startY;
      var flick = velocity;
      tracking = false;
      dragging = false;
      expanding = false;
      fromBody = false;
      if (grew) {
        shell.classList.remove("is-dragging");
        var lifted = restPx - dy;
        if (lifted > restPx + (expandPx - restPx) * 0.35 || flick < -0.45) {
          setSheetExpanded(modal, true);
        } else {
          setSheetExpanded(modal, false);
        }
        return;
      }
      if (!dragged) {
        resetDrag();
        return;
      }
      var height = shell.getBoundingClientRect().height;
      if (modal.expanded) {
        var dismissLimit = Math.min(150, Math.round(height * 0.22));
        var collapseLimit = Math.min(56, Math.round(height * 0.08));
        if (dy > dismissLimit || flick > 0.75) {
          shell.classList.remove("is-dragging");
          closeModal(modal);
          requestAnimationFrame(function () {
            if (modal.phase === "closing") shell.style.transform = "";
          });
          return;
        }
        shell.classList.remove("is-dragging");
        shell.style.transform = "";
        if (dy > collapseLimit || flick > 0.35) setSheetExpanded(modal, false);
        else setSheetExpanded(modal, true);
        return;
      }
      var limit = Math.min(128, Math.round(height * 0.2));
      if (dy > limit || flick > 0.55) {
        shell.classList.remove("is-dragging");
        closeModal(modal);
        /* Drop the inline drag offset after close starts, so the sheet
           continues from the finger instead of snapping back first. */
        requestAnimationFrame(function () {
          if (modal.phase === "closing") shell.style.transform = "";
        });
        return;
      }
      resetDrag();
    }

    if (body) {
      body.addEventListener("scroll", function () {
        if (desktop.matches || modal.phase !== "open") return;
        if (body.scrollTop > 0) setSheetExpanded(modal, true);
      }, { passive: true });
    }

    shell.addEventListener("touchstart", onStart, { passive: true });
    shell.addEventListener("touchmove", onMove, { passive: false });
    shell.addEventListener("touchend", onEnd);
    shell.addEventListener("touchcancel", onEnd);
  }

  function blockPageScroll(event) {
    if (event.target.closest && event.target.closest(".modal, .aisak-panel, .aisak-sheet, .aisak-chat")) return;
    event.preventDefault();
  }

  window.addEventListener("wheel", blockPageScroll, { passive: false });
  window.addEventListener("touchmove", blockPageScroll, { passive: false });

  window.addEventListener("pointerdown", function () {
    keyboardFocus = false;
  }, true);

  window.addEventListener("touchstart", function () {
    keyboardFocus = false;
  }, true);

  window.addEventListener("keydown", function (event) {
    keyboardFocus = true;
    if (event.target.closest && event.target.closest("dialog, .aisak-panel, .aisak-chat, textarea")) return;
    var key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "PageDown" || key === "PageUp" || key === " " || key === "Spacebar") {
      if (event.target.closest && event.target.closest("button, a")) return;
      event.preventDefault();
    }
  });

  var fromHash = modalFromHash();
  if (fromHash) openModal(fromHash, true);
  document.documentElement.removeAttribute("data-open-modal");

  window.addEventListener("hashchange", function () {
    var next = modalFromHash();
    if (next) {
      openModal(next);
      return;
    }
    modals.forEach(function (modal) {
      if (modal.dialog.open) closeModal(modal);
    });
  });
})();
