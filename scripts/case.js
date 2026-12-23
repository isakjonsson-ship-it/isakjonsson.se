/* Case pages scroll. The sticky nav stays quiet until the article moves.
   Theme figures swap Dark and Light menu shots without shifting layout. */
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
  if (!figures.length) return;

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
})();
