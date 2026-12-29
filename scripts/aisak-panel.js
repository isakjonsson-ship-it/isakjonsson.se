/* Portfolio Ask AI-me. Reuses /api/aisak, the experiment Markdown renderer
   and starter prompts. Desktop pushes a right panel. Phones open a sheet. */
(function () {
  "use strict";

  var desktop = window.matchMedia("(min-width: 800px)");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var STORE = "ij-aisak-thread";
  var starters = [
    "How do you run discovery in a new team?",
    "When do you do deep research vs ship and learn?",
    "How do you handle pushback on a design direction?",
    "How do you use AI in your design work today?"
  ];

  var messages = [];
  var busy = false;
  var stickToBottom = true;
  var open = false;
  var lastTrigger = null;
  var keyboardFocus = false;
  var sheetPhase = "closed";
  var sheetTimer = 0;
  var threadGen = 0;

  var panelIcon =
    '<svg class="aisak-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3.15 3.35h9.7c.72 0 1.3.58 1.3 1.3v4.7c0 .72-.58 1.3-1.3 1.3H7.05L4.2 13.2v-2.55H3.15c-.72 0-1.3-.58-1.3-1.3V4.65c0-.72.58-1.3 1.3-1.3z"/>' +
      '<circle cx="6.15" cy="7.05" r="0.55" fill="currentColor" stroke="none"/>' +
      '<circle cx="9.85" cy="7.05" r="0.55" fill="currentColor" stroke="none"/>' +
    "</svg>";
  var closeIcon =
    '<svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">' +
      '<path d="M3.35 3.35 10.65 10.65M10.65 3.35 3.35 10.65"/>' +
    "</svg>";
  var sendIcon =
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
      '<path d="M3.5 8h9"/>' +
      '<path d="M8.75 4.25 12.5 8l-3.75 3.75"/>' +
    "</svg>";

  function ready() {
    return document.documentElement.classList.contains("is-aisak");
  }

  function whenReady(fn) {
    if (ready()) {
      fn();
      return;
    }
    var obs = new MutationObserver(function () {
      if (!ready()) return;
      obs.disconnect();
      fn();
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHref(raw) {
    var href = String(raw || "").trim();
    if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) return href;
    return "";
  }

  function renderInline(escaped) {
    var slots = [];
    function stash(html) {
      slots.push(html);
      return "\u0000" + (slots.length - 1) + "\u0000";
    }
    var text = escaped.replace(/`([^`]+)`/g, function (_, code) {
      return stash("<code>" + code + "</code>");
    });
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, href) {
      var safe = safeHref(href.replace(/&amp;/g, "&"));
      if (!safe) return label;
      return stash(
        '<a href="' + escapeHtml(safe) + '" rel="noopener noreferrer" target="_blank">' + label + "</a>"
      );
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");
    return text.replace(/\u0000(\d+)\u0000/g, function (_, index) {
      return slots[Number(index)];
    });
  }

  function renderMarkdown(source) {
    var escaped = escapeHtml(source).replace(/\r\n/g, "\n");
    var lines = escaped.split("\n");
    var html = [];
    var i = 0;

    function flushParagraph(buffer) {
      if (!buffer.length) return;
      html.push("<p>" + renderInline(buffer.join(" ")) + "</p>");
      buffer.length = 0;
    }

    while (i < lines.length) {
      var trimmed = lines[i].trim();
      if (!trimmed) {
        i += 1;
        continue;
      }
      var heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (heading) {
        var level = heading[1].length + 1;
        html.push("<h" + level + ">" + renderInline(heading[2]) + "</h" + level + ">");
        i += 1;
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        html.push("<ul>");
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          html.push("<li>" + renderInline(lines[i].trim().replace(/^[-*]\s+/, "")) + "</li>");
          i += 1;
        }
        html.push("</ul>");
        continue;
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        html.push("<ol>");
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          html.push("<li>" + renderInline(lines[i].trim().replace(/^\d+\.\s+/, "")) + "</li>");
          i += 1;
        }
        html.push("</ol>");
        continue;
      }
      var paragraph = [trimmed];
      i += 1;
      while (i < lines.length) {
        var next = lines[i].trim();
        if (!next || /^(#{1,3})\s+/.test(next) || /^[-*]\s+/.test(next) || /^\d+\.\s+/.test(next)) break;
        paragraph.push(next);
        i += 1;
      }
      flushParagraph(paragraph);
    }
    return html.join("");
  }

  function saveThread() {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(messages));
    } catch (err) {}
  }

  function loadThread() {
    try {
      var raw = sessionStorage.getItem(STORE);
      var parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) messages = parsed;
    } catch (err) {
      messages = [];
    }
  }

  var ui = {};

  function chatMarkup() {
    var starterButtons = starters.map(function (prompt) {
      return '<button type="button" class="aisak-starter" data-prompt="' + escapeHtml(prompt) + '">' + escapeHtml(prompt) + "</button>";
    }).join("");
    return (
      '<div class="aisak-stage" id="aisak-stage">' +
        '<section class="aisak-intro" id="aisak-intro">' +
          '<p class="aisak-lede">Trained on my work and how I think about design. Ask about a project, how I lead or how I\'d tackle a problem on your team.</p>' +
          '<p class="aisak-note" id="aisak-setup" hidden></p>' +
          '<div class="aisak-starters" id="aisak-starters">' +
            '<div class="aisak-starter-list" role="list" aria-label="Suggested questions">' + starterButtons + "</div>" +
          "</div>" +
        "</section>" +
        '<ol class="aisak-thread" id="aisak-thread" aria-live="polite" aria-relevant="additions"></ol>' +
      "</div>" +
      '<form class="aisak-composer" id="aisak-composer">' +
        '<label class="aisak-sr" for="aisak-prompt">Your question</label>' +
        '<textarea id="aisak-prompt" name="prompt" class="ph-no-capture" rows="1" maxlength="2000" placeholder="Ask me anything"></textarea>' +
        '<button type="submit" class="aisak-send" id="aisak-send" aria-label="Send">' + sendIcon + "</button>" +
      "</form>"
    );
  }

  function mountChrome() {
    document.body.classList.add("aisak-hosted");

    var shell = document.querySelector(".aisak-shell");
    if (!shell) {
      shell = document.createElement("div");
      shell.className = "aisak-shell";
      while (document.body.firstChild) shell.appendChild(document.body.firstChild);
      document.body.appendChild(shell);
    }

    var panel = document.createElement("aside");
    panel.className = "aisak-panel";
    panel.id = "aisak-panel";
    panel.setAttribute("aria-hidden", "true");
    panel.setAttribute("tabindex", "-1");
    panel.innerHTML =
      '<div class="aisak-panel-inner">' +
        '<header class="aisak-head">' +
          "<h2 id=\"aisak-panel-title\">Ask AI-me</h2>" +
          '<div class="aisak-head-actions">' +
            '<button type="button" class="aisak-reset" id="aisak-reset" hidden>Clear</button>' +
            '<button type="button" class="aisak-close" data-aisak-close aria-label="Close">' + closeIcon + "</button>" +
          "</div>" +
        "</header>" +
        '<div class="aisak-chat-slot" id="aisak-panel-slot"></div>' +
      "</div>";

    var sheet = document.createElement("dialog");
    sheet.className = "aisak-sheet";
    sheet.id = "aisak-sheet";
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", "aisak-sheet-title");
    sheet.setAttribute("tabindex", "-1");
    sheet.innerHTML =
      '<div class="aisak-sheet-shell">' +
        '<div class="aisak-sheet-chrome">' +
          '<div class="aisak-sheet-handle" aria-hidden="true"></div>' +
          '<header class="aisak-head">' +
            '<h2 id="aisak-sheet-title">Ask AI-me</h2>' +
            '<div class="aisak-head-actions">' +
              '<button type="button" class="aisak-reset" data-aisak-reset hidden>Clear</button>' +
              '<button type="button" class="aisak-close" data-aisak-close aria-label="Close">' + closeIcon + "</button>" +
            "</div>" +
          "</header>" +
        "</div>" +
        '<div class="aisak-chat-slot" id="aisak-sheet-slot"></div>' +
      "</div>";

    var chat = document.createElement("div");
    chat.className = "aisak-chat";
    chat.id = "aisak-chat";
    chat.innerHTML = chatMarkup();

    panel.classList.add("is-idle");
    document.body.appendChild(panel);
    document.body.appendChild(sheet);
    ui.panel = panel;
    ui.sheet = sheet;
    ui.sheetShell = sheet.querySelector(".aisak-sheet-shell");
    ui.chat = chat;
    ui.stage = chat.querySelector("#aisak-stage");
    ui.intro = chat.querySelector("#aisak-intro");
    ui.thread = chat.querySelector("#aisak-thread");
    ui.form = chat.querySelector("#aisak-composer");
    ui.field = chat.querySelector("#aisak-prompt");
    ui.sendBtn = chat.querySelector("#aisak-send");
    ui.setup = chat.querySelector("#aisak-setup");
    ui.starters = chat.querySelector("#aisak-starters");
    placeChat();
  }

  function placeChat() {
    var slot = desktop.matches
      ? document.getElementById("aisak-panel-slot")
      : document.getElementById("aisak-sheet-slot");
    if (slot && ui.chat && ui.chat.parentNode !== slot) slot.appendChild(ui.chat);
  }

  function triggers() {
    return Array.prototype.slice.call(document.querySelectorAll(".aisak-trigger"));
  }

  function setExpanded(next) {
    triggers().forEach(function (button) {
      button.setAttribute("aria-expanded", next ? "true" : "false");
    });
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

  function autosize() {
    if (!ui.field) return;
    ui.field.style.height = "40px";
    ui.field.style.height = Math.min(Math.max(ui.field.scrollHeight, 40), 120) + "px";
  }

  function nearBottom() {
    return ui.stage.scrollHeight - ui.stage.scrollTop - ui.stage.clientHeight < 88;
  }

  function scrollToEnd(force) {
    if (!force && !stickToBottom) return;
    var top = ui.stage.scrollHeight;
    if (reduced.matches || force === "instant") {
      ui.stage.scrollTop = top;
      return;
    }
    ui.stage.scrollTo({ top: top, behavior: "smooth" });
  }

  function setBusy(next) {
    busy = next;
    ui.sendBtn.disabled = next;
    ui.field.disabled = next;
  }

  function setMessageContent(item, role, text) {
    if (role === "assistant") {
      item.innerHTML = renderMarkdown(text);
      return;
    }
    item.textContent = text;
  }

  function addBubble(role, text) {
    var item = document.createElement("li");
    item.className = "aisak-msg " + role;
    setMessageContent(item, role, text);
    ui.thread.appendChild(item);
    stickToBottom = true;
    scrollToEnd(true);
    return item;
  }

  function addPending() {
    var item = document.createElement("li");
    item.className = "aisak-msg assistant pending";
    item.setAttribute("aria-label", "AIsak is thinking");
    var dots = document.createElement("span");
    dots.className = "aisak-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    item.appendChild(dots);
    ui.thread.appendChild(item);
    stickToBottom = true;
    scrollToEnd(true);
    return item;
  }

  function syncReset() {
    var show = messages.length > 0 || !!(ui.thread && ui.thread.querySelector(".aisak-msg"));
    document.querySelectorAll("#aisak-reset, [data-aisak-reset]").forEach(function (button) {
      button.hidden = !show;
    });
  }

  function paintThread() {
    ui.thread.replaceChildren();
    if (!messages.length) {
      ui.intro.hidden = false;
      ui.starters.hidden = false;
      syncReset();
      return;
    }
    ui.intro.hidden = true;
    messages.forEach(function (message) {
      addBubble(message.role, message.content);
    });
    syncReset();
  }

  function focusChatHost() {
    var host = desktop.matches ? ui.panel : ui.sheet;
    if (!host || typeof host.focus !== "function") return;
    if (keyboardFocus) {
      host.focus({ preventScroll: true });
      return;
    }
    host.focus({ preventScroll: true, focusVisible: false });
    if (host.matches && host.matches(":focus-visible") && typeof host.blur === "function") {
      host.blur();
    }
  }

  function resetConversation() {
    threadGen += 1;
    messages = [];
    saveThread();
    paintThread();
    ui.field.value = "";
    autosize();
    stickToBottom = true;
    ui.stage.scrollTop = 0;
    if (ui.field && typeof ui.field.blur === "function") ui.field.blur();
    focusChatHost();
  }

  function parseSseBuffer(buffer, onEvent) {
    var parts = buffer.split("\n\n");
    var rest = parts.pop();
    for (var i = 0; i < parts.length; i++) {
      var lines = parts[i].split("\n");
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j];
        if (line.indexOf("data:") !== 0) continue;
        var data = line.slice(5).trim();
        if (!data) continue;
        if (data === "[DONE]") {
          onEvent({ done: true });
          continue;
        }
        try {
          onEvent(JSON.parse(data));
        } catch (err) {}
      }
    }
    return rest;
  }

  async function readError(response) {
    try {
      var data = await response.json();
      if (data && data.error) return data.error;
    } catch (err) {}
    return "AIsak could not answer just now. Try again in a moment.";
  }

  function failSend(pending, content, message, gen) {
    if (gen !== threadGen) return;
    if (pending) pending.remove();
    if (messages.length && messages[messages.length - 1].role === "user") messages.pop();
    saveThread();
    ui.field.value = content;
    autosize();
    addBubble("error", message);
    syncReset();
  }

  async function send(text) {
    var content = String(text || "").trim();
    var gen = threadGen;
    if (!content || busy) return;
    if (content.length > 2000) {
      addBubble("error", "Keep each message under 2000 characters.");
      syncReset();
      return;
    }
    if (messages.length >= 20) {
      addBubble("error", "This conversation is long enough. Start a new one to keep going.");
      syncReset();
      return;
    }

    ui.intro.hidden = true;
    messages.push({ role: "user", content: content });
    syncReset();
    saveThread();
    addBubble("user", content);
    ui.field.value = "";
    autosize();
    setBusy(true);
    var pending = addPending();
    var reply = "";
    var started = false;

    try {
      var response = await fetch("/api/aisak", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream"
        },
        body: JSON.stringify({ messages: messages, stream: true })
      });

      var type = response.headers.get("content-type") || "";
      if (!response.ok || type.indexOf("application/json") !== -1) {
        failSend(pending, content, await readError(response), gen);
        return;
      }

      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";
      var failed = "";

      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        buffer = parseSseBuffer(buffer, function (event) {
          if (gen !== threadGen) return;
          if (event.error) failed = event.error;
          if (event.delta) {
            reply += event.delta;
            if (!started) {
              started = true;
              pending.classList.remove("pending");
              pending.removeAttribute("aria-label");
            }
            pending.innerHTML = renderMarkdown(reply);
            scrollToEnd();
          }
        });
      }

      if (gen !== threadGen) return;
      if (failed) {
        failSend(pending, content, failed, gen);
        return;
      }
      if (!reply.trim()) {
        failSend(pending, content, "AIsak did not return a reply. Try again.", gen);
        return;
      }
      pending.innerHTML = renderMarkdown(reply);
      messages.push({ role: "assistant", content: reply });
      saveThread();
      scrollToEnd();
    } catch (err) {
      failSend(pending, content, "AIsak could not be reached. Check the connection and try again.", gen);
    } finally {
      setBusy(false);
      if (open && gen === threadGen) ui.field.focus();
    }
  }

  function overlayOpen() {
    return !!document.querySelector("dialog.overlay[open]");
  }

  function closeOpenModals() {
    document.querySelectorAll("dialog.overlay[open]").forEach(function (dialog) {
      var closeBtn = dialog.querySelector("[data-close]");
      if (closeBtn) closeBtn.click();
      else if (dialog.open) dialog.close();
    });
  }

  function closeAisakForOverlay() {
    if (!open) return;
    open = false;
    setExpanded(false);
    if (desktop.matches) {
      document.documentElement.classList.remove("aisak-open");
      ui.panel.setAttribute("aria-hidden", "true");
      window.clearTimeout(panelIdleTimer);
      panelIdleTimer = window.setTimeout(function () {
        if (!open) ui.panel.classList.add("is-idle");
      }, reduced.matches ? 0 : 340);
      return;
    }
    closeSheet();
  }

  function fitSheetToViewport() {
    if (desktop.matches || !ui.sheetShell) return;
    var vv = window.visualViewport;
    var height = vv && vv.height ? vv.height : window.innerHeight;
    var offsetTop = vv && vv.offsetTop ? vv.offsetTop : 0;
    /* Pin the sheet to the visual viewport so iOS browser chrome and the
       keyboard never cover the composer. Keep a small top gap. */
    var bottomGap = Math.max(0, window.innerHeight - height - offsetTop);
    var topGap = Math.max(8, Math.round(height * 0.08));
    var sheetH = Math.round(Math.max(240, height - topGap));
    ui.sheetShell.style.height = sheetH + "px";
    ui.sheetShell.style.maxHeight = sheetH + "px";
    ui.sheetShell.style.bottom = bottomGap + "px";
  }

  function scheduleSheetFit() {
    fitSheetToViewport();
    requestAnimationFrame(fitSheetToViewport);
    window.setTimeout(fitSheetToViewport, 120);
    window.setTimeout(fitSheetToViewport, 360);
  }

  function clearSheetFit() {
    if (!ui.sheetShell) return;
    ui.sheetShell.style.height = "";
    ui.sheetShell.style.maxHeight = "";
    ui.sheetShell.style.bottom = "";
    ui.sheetShell.style.transform = "";
  }

  function finishSheetClose() {
    window.clearTimeout(sheetTimer);
    sheetPhase = "closed";
    ui.sheet.classList.remove("is-open");
    if (ui.sheet.open) ui.sheet.close();
    clearSheetFit();
    restoreTriggerFocus(lastTrigger);
  }

  function openSheet() {
    closeOpenModals();
    placeChat();
    sheetPhase = "opening";
    clearSheetFit();
    if (!ui.sheet.open) ui.sheet.showModal();
    /* showModal() focuses the first control, which is the close button.
       Work and About focus the dialog itself so a tap open never rings X. */
    if (ui.sheet.focus) ui.sheet.focus({ preventScroll: true });
    scheduleSheetFit();
    ui.sheet.classList.remove("is-open");
    void ui.sheetShell.offsetWidth;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (sheetPhase !== "opening") return;
        ui.sheet.classList.add("is-open");
        sheetPhase = "open";
      });
    });
  }

  function closeSheet() {
    if (!ui.sheet.open || sheetPhase === "closing") return;
    sheetPhase = "closing";
    ui.sheet.classList.remove("is-open");
    if (reduced.matches) {
      finishSheetClose();
      return;
    }
    var onEnd = function (event) {
      if (event.target !== ui.sheetShell || event.propertyName !== "transform") return;
      ui.sheetShell.removeEventListener("transitionend", onEnd);
      finishSheetClose();
    };
    ui.sheetShell.addEventListener("transitionend", onEnd);
    sheetTimer = window.setTimeout(function () {
      ui.sheetShell.removeEventListener("transitionend", onEnd);
      finishSheetClose();
    }, 320);
  }

  var panelIdleTimer = 0;

  function openPanel() {
    closeOpenModals();
    placeChat();
    window.clearTimeout(panelIdleTimer);
    ui.panel.classList.remove("is-idle");
    ui.panel.setAttribute("aria-hidden", "false");
    /* display:none skips the width transition. Paint the closed
       zero-width panel first, then open on the next frame so the
       push matches the close animation. */
    void ui.panel.offsetWidth;
    if (reduced.matches) {
      document.documentElement.classList.add("aisak-open");
      ui.field.focus({ preventScroll: true });
      return;
    }
    requestAnimationFrame(function () {
      if (!open || !desktop.matches) return;
      document.documentElement.classList.add("aisak-open");
      window.setTimeout(function () {
        if (open) ui.field.focus({ preventScroll: true });
      }, 80);
    });
  }

  function closePanel() {
    document.documentElement.classList.remove("aisak-open");
    ui.panel.setAttribute("aria-hidden", "true");
    restoreTriggerFocus(lastTrigger);
    window.clearTimeout(panelIdleTimer);
    panelIdleTimer = window.setTimeout(function () {
      if (!open) ui.panel.classList.add("is-idle");
    }, reduced.matches ? 0 : 340);
  }

  function openAisak(trigger) {
    if (!ready()) return;
    lastTrigger = trigger || lastTrigger;
    open = true;
    setExpanded(true);
    if (desktop.matches) openPanel();
    else openSheet();
  }

  function closeAisak() {
    if (!open) return;
    open = false;
    setExpanded(false);
    if (desktop.matches) closePanel();
    else closeSheet();
  }

  function toggleAisak(trigger) {
    if (open) closeAisak();
    else openAisak(trigger);
  }

  function bindChat() {
    ui.stage.addEventListener("scroll", function () {
      stickToBottom = nearBottom();
    }, { passive: true });

    ui.form.addEventListener("submit", function (event) {
      event.preventDefault();
      send(ui.field.value);
    });

    ui.field.addEventListener("input", autosize);
    ui.field.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        send(ui.field.value);
      }
    });
    ui.field.addEventListener("focus", function () {
      if (!desktop.matches) scheduleSheetFit();
    });
    ui.field.addEventListener("blur", function () {
      if (!desktop.matches) scheduleSheetFit();
    });

    ui.starters.addEventListener("click", function (event) {
      var button = event.target.closest(".aisak-starter");
      if (!button) return;
      send(button.getAttribute("data-prompt"));
    });

    document.querySelectorAll("[data-aisak-close]").forEach(function (button) {
      button.addEventListener("click", closeAisak);
    });
    document.querySelectorAll("#aisak-reset, [data-aisak-reset]").forEach(function (button) {
      button.addEventListener("click", resetConversation);
    });

    ui.sheet.addEventListener("cancel", function (event) {
      event.preventDefault();
      closeAisak();
    });
    ui.sheet.addEventListener("click", function (event) {
      if (event.target === ui.sheet) closeAisak();
    });

    fetch("/api/aisak", { credentials: "same-origin" })
      .then(function (response) {
        return response.json().then(function (data) {
          return { ok: response.ok, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok && result.data && result.data.error) {
          ui.setup.hidden = false;
          ui.setup.textContent = result.data.error;
        }
      })
      .catch(function () {});

    autosize();
    paintThread();
  }

  function bindTriggers() {
    triggers().forEach(function (button) {
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", desktop.matches ? "aisak-panel" : "aisak-sheet");
      button.addEventListener("click", function () {
        toggleAisak(button);
      });
    });
  }

  function bindSheetDrag() {
    var shell = ui.sheetShell;
    var body = ui.stage;
    var tracking = false;
    var dragging = false;
    var fromBody = false;
    var startY = 0;
    var startX = 0;
    var lastY = 0;
    var lastT = 0;
    var velocity = 0;

    function point(event) {
      if (event.touches && event.touches[0]) return event.touches[0];
      if (event.changedTouches && event.changedTouches[0]) return event.changedTouches[0];
      return event;
    }

    function resetDrag() {
      tracking = false;
      dragging = false;
      fromBody = false;
      velocity = 0;
      shell.classList.remove("is-dragging");
      shell.style.transform = "";
    }

    function onStart(event) {
      if (desktop.matches || sheetPhase !== "open") return;
      if (event.touches && event.touches.length !== 1) return;
      var target = event.target;
      if (!shell.contains(target)) return;
      /* Close and the composer stay tap and type targets.
         Starter questions can still start a dismiss drag, like case cards. */
      if (target.closest && target.closest(".aisak-close, .aisak-composer, textarea")) return;
      var onBody = !!(target.closest && target.closest(".aisak-stage"));
      fromBody = onBody;
      if (fromBody && body && body.scrollTop > 0) return;
      var p = point(event);
      tracking = true;
      dragging = false;
      startY = lastY = p.clientY;
      startX = p.clientX;
      lastT = event.timeStamp;
      velocity = 0;
    }

    function onMove(event) {
      if (!tracking) return;
      var p = point(event);
      var dy = p.clientY - startY;
      var dx = p.clientX - startX;
      var dt = Math.max(1, event.timeStamp - lastT);
      velocity = (p.clientY - lastY) / dt;
      lastY = p.clientY;
      lastT = event.timeStamp;

      if (!dragging) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          tracking = false;
          fromBody = false;
          return;
        }
        if (fromBody && (dy <= 0 || (body && body.scrollTop > 0))) {
          tracking = false;
          fromBody = false;
          return;
        }
        if (dy < 10) return;
        dragging = true;
        shell.classList.add("is-dragging");
      }

      if (event.cancelable) event.preventDefault();
      shell.style.transform = "translate3d(0," + Math.max(0, dy) + "px,0)";
    }

    function onEnd(event) {
      if (!tracking) return;
      var dragged = dragging;
      var p = point(event);
      var dy = p.clientY - startY;
      var flick = velocity;
      tracking = false;
      dragging = false;
      fromBody = false;
      if (!dragged) {
        resetDrag();
        return;
      }
      var height = shell.getBoundingClientRect().height;
      var limit = Math.min(128, Math.round(height * 0.2));
      if (dy > limit || flick > 0.55) {
        shell.classList.remove("is-dragging");
        closeAisak();
        /* Drop the inline drag offset after close starts, so the sheet
           continues from the finger instead of snapping back first. */
        requestAnimationFrame(function () {
          if (sheetPhase === "closing") shell.style.transform = "";
        });
        return;
      }
      resetDrag();
    }

    shell.addEventListener("touchstart", onStart, { passive: true });
    shell.addEventListener("touchmove", onMove, { passive: false });
    shell.addEventListener("touchend", onEnd);
    shell.addEventListener("touchcancel", onEnd);
  }

  function start() {
    loadThread();
    mountChrome();
    bindTriggers();
    bindChat();
    bindSheetDrag();

    window.addEventListener("keydown", function (event) {
      keyboardFocus = true;
      if (event.key === "Escape" && open && !overlayOpen()) {
        event.preventDefault();
        closeAisak();
      }
    });

    document.querySelectorAll("dialog.overlay").forEach(function (dialog) {
      new MutationObserver(function () {
        if (dialog.open) closeAisakForOverlay();
      }).observe(dialog, { attributes: true, attributeFilter: ["open"] });
    });

    window.addEventListener("aisak-access-lost", function () {
      if (open) closeAisak();
    });
    window.addEventListener("pointerdown", function () { keyboardFocus = false; }, true);
    window.addEventListener("touchstart", function () { keyboardFocus = false; }, true);

    function onViewport() {
      placeChat();
      triggers().forEach(function (button) {
        button.setAttribute("aria-controls", desktop.matches ? "aisak-panel" : "aisak-sheet");
      });
      if (!open) return;
      if (desktop.matches) {
        if (ui.sheet.open) {
          ui.sheet.classList.remove("is-open");
          ui.sheet.close();
          clearSheetFit();
        }
        openPanel();
      } else {
        document.documentElement.classList.remove("aisak-open");
        ui.panel.setAttribute("aria-hidden", "true");
        if (!ui.sheet.open) openSheet();
        else scheduleSheetFit();
      }
    }

    var shell = document.querySelector(".aisak-shell");
    if (shell && typeof ResizeObserver === "function") {
      new ResizeObserver(function () {
        window.dispatchEvent(new Event("resize"));
      }).observe(shell);
    }

    if (desktop.addEventListener) desktop.addEventListener("change", onViewport);
    window.addEventListener("resize", function () {
      if (open && !desktop.matches) scheduleSheetFit();
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", function () {
        if (open && !desktop.matches) scheduleSheetFit();
      });
      window.visualViewport.addEventListener("scroll", function () {
        if (open && !desktop.matches) scheduleSheetFit();
      });
    }
  }

  whenReady(start);
})();
