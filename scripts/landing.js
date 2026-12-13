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

  const pairs = [
    { button: workBtn, dialog: work },
    { button: aboutBtn, dialog: about }
  ];

  function other(dialog) {
    return dialog === work ? about : work;
  }

  function setExpanded(dialog, open) {
    const pair = pairs.find(function (item) { return item.dialog === dialog; });
    if (pair) pair.button.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function openDialog(dialog) {
    const rest = other(dialog);
    if (rest.open) rest.close();
    if (!dialog.open) dialog.showModal();
    setExpanded(dialog, true);
    const close = dialog.querySelector("[data-close]");
    if (close) close.focus();
  }

  pairs.forEach(function (pair) {
    pair.button.addEventListener("click", function () {
      if (pair.dialog.open) pair.dialog.close();
      else openDialog(pair.dialog);
    });

    pair.dialog.addEventListener("close", function () {
      setExpanded(pair.dialog, false);
      if (!work.open && !about.open) pair.button.focus();
    });

    pair.dialog.addEventListener("click", function (event) {
      if (event.target === pair.dialog) pair.dialog.close();
    });

    pair.dialog.querySelector("[data-close]").addEventListener("click", function () {
      pair.dialog.close();
    });
  });

  function blockPageScroll(event) {
    if (event.target.closest && event.target.closest(".panel")) return;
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
