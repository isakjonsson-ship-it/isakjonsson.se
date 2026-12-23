/* Case pages scroll. The sticky nav stays quiet until the article moves.
   Theme figures swap Dark and Light menu shots without shifting layout.
   Case images open in a shared full-resolution lightbox. */
(function () {
  "use strict";

  var nav = document.querySelector(".case-nav");
  if (nav) {
    function sync() {
      nav.classList.toggle("is-scrolled", window.scrollY > 8);
    }

    sync();
    window.addEventListener("scroll", sync, { passive: true });
  }

  if (document.fonts && document.fonts.load) {
    document.fonts.load("600 16px \"DM Sans\"");
  }

  var figures = document.querySelectorAll("[data-case-theme]");

  function setTheme(figure, theme) {
    var dark = theme !== "light";
    figure.setAttribute("data-case-theme", dark ? "dark" : "light");

    figure.querySelectorAll(".case-theme-dark").forEach(function (img) {
      img.hidden = !dark;
    });
    figure.querySelectorAll(".case-theme-light").forEach(function (img) {
      img.hidden = dark;
    });

    figure.querySelectorAll(".case-theme-toggle button").forEach(function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-theme") === (dark ? "dark" : "light") ? "true" : "false");
    });
  }

  figures.forEach(function (figure) {
    var toggle = figure.querySelector(".case-theme-toggle");
    if (!toggle) return;

    toggle.hidden = false;
    setTheme(figure, figure.getAttribute("data-case-theme") || "dark");

    toggle.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-theme]");
      if (!button || !toggle.contains(button)) return;
      setTheme(figure, button.getAttribute("data-theme"));
    });
  });

  var zoomFigures = document.querySelectorAll(".case-figure");
  if (!zoomFigures.length) return;

  var expandIcon = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6.2 3.2H3.2v3M9.8 3.2h3v3M6.2 12.8H3.2v-3M9.8 12.8h3v-3"/></svg>';
  var closeIcon = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  var lightbox = document.createElement("dialog");
  lightbox.className = "case-lightbox";
  lightbox.setAttribute("aria-modal", "true");
  lightbox.setAttribute("aria-label", "Full resolution image");
  lightbox.innerHTML =
    '<div class="case-lightbox-stage">' +
      '<img alt="">' +
    "</div>" +
    '<button type="button" class="case-lightbox-close" aria-label="Close image">' +
      closeIcon +
    "</button>";
  document.body.appendChild(lightbox);

  var lightboxImage = lightbox.querySelector("img");
  var closeButton = lightbox.querySelector(".case-lightbox-close");
  var lastTrigger = null;

  function visibleImage(figure, preferred) {
    if (preferred && !preferred.hidden) return preferred;

    var after = figure.querySelector(".case-compare-after img:not([hidden])");
    if (after) return after;

    var images = figure.querySelectorAll("img");
    for (var i = 0; i < images.length; i += 1) {
      if (!images[i].hidden) return images[i];
    }
    return null;
  }

  function openLightbox(image, trigger) {
    if (!image) return;
    lastTrigger = trigger || image;
    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt || "";
    if (typeof lightbox.showModal === "function") {
      lightbox.showModal();
    } else {
      lightbox.setAttribute("open", "");
    }
    closeButton.focus();
  }

  function closeLightbox() {
    if (!lightbox.open) return;
    if (typeof lightbox.close === "function") {
      lightbox.close();
    } else {
      lightbox.removeAttribute("open");
    }
  }

  closeButton.addEventListener("click", closeLightbox);

  lightbox.addEventListener("click", function (event) {
    if (event.target === lightbox || event.target.classList.contains("case-lightbox-stage")) {
      closeLightbox();
    }
  });

  lightbox.addEventListener("close", function () {
    lightboxImage.removeAttribute("src");
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  });

  function bindTap(target, figure, image) {
    var startX = 0;
    var startY = 0;
    var dragged = false;

    target.addEventListener("pointerdown", function (event) {
      startX = event.clientX;
      startY = event.clientY;
      dragged = false;
    });

    target.addEventListener("pointermove", function (event) {
      if (Math.abs(event.clientX - startX) > 8 || Math.abs(event.clientY - startY) > 8) {
        dragged = true;
      }
    });

    target.addEventListener("click", function (event) {
      if (dragged) {
        event.preventDefault();
        return;
      }
      openLightbox(visibleImage(figure, image), target);
    });
  }

  zoomFigures.forEach(function (figure) {
    if (figure.classList.contains("case-figure-hover")) return;

    var images = Array.prototype.filter.call(figure.querySelectorAll("img"), function (img) {
      return !img.closest(".case-lightbox");
    });
    if (!images.length) return;

    figure.classList.add("case-figure-zoom");

    var host = figure.querySelector(".case-pan-shell, .case-stage, .case-plain-frame");
    if (!host) {
      var lone = figure.querySelector(":scope > img");
      if (lone) {
        host = document.createElement("div");
        host.className = "case-zoom-host";
        figure.insertBefore(host, lone);
        host.appendChild(lone);
      } else {
        host = figure;
      }
    }
    host.classList.add("case-zoom-host");

    var expand = document.createElement("button");
    expand.type = "button";
    expand.className = "case-expand";
    expand.setAttribute("aria-label", "View image full screen");
    expand.innerHTML = expandIcon;
    host.appendChild(expand);

    expand.addEventListener("click", function () {
      openLightbox(visibleImage(figure), expand);
    });

    images.forEach(function (image) {
      bindTap(image, figure, image);
    });
  });
})();
