/* Case pages scroll. The sticky nav stays quiet until the article moves. */
(function () {
  "use strict";

  var nav = document.querySelector(".case-nav");
  if (!nav) return;

  function sync() {
    nav.classList.toggle("is-scrolled", window.scrollY > 8);
  }

  sync();
  window.addEventListener("scroll", sync, { passive: true });

  if (document.fonts && document.fonts.load) {
    document.fonts.load("600 16px \"DM Sans\"");
  }
})();
