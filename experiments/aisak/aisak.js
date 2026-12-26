(function () {
  var thread = document.getElementById("thread");
  var intro = document.getElementById("intro");
  var stage = document.getElementById("stage");
  var form = document.getElementById("composer");
  var field = document.getElementById("prompt");
  var sendBtn = document.getElementById("send-btn");
  var resetBtn = document.getElementById("reset-btn");
  var setupNote = document.getElementById("setup-note");
  var starters = document.getElementById("starters");
  var messages = [];
  var busy = false;
  var stickToBottom = true;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function setBusy(next) {
    busy = next;
    sendBtn.disabled = next;
    field.disabled = next;
    resetBtn.disabled = next;
  }

  function autosize() {
    field.style.height = "auto";
    field.style.height = Math.min(field.scrollHeight, 160) + "px";
  }

  function nearBottom() {
    return stage.scrollHeight - stage.scrollTop - stage.clientHeight < 88;
  }

  function scrollToEnd(force) {
    if (!force && !stickToBottom) return;
    var top = stage.scrollHeight;
    if (reduceMotion || force === "instant") {
      stage.scrollTop = top;
      return;
    }
    stage.scrollTo({ top: top, behavior: "smooth" });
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
      var line = lines[i];
      var trimmed = line.trim();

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

  function setMessageContent(item, role, text) {
    if (role === "assistant") {
      item.innerHTML = renderMarkdown(text);
      return;
    }
    item.textContent = text;
  }

  function addBubble(role, text) {
    var item = document.createElement("li");
    item.className = "msg " + role;
    setMessageContent(item, role, text);
    thread.appendChild(item);
    stickToBottom = true;
    scrollToEnd(true);
    return item;
  }

  function addPending() {
    var item = document.createElement("li");
    item.className = "msg assistant pending";
    item.setAttribute("aria-label", "AIsak is thinking");
    var dots = document.createElement("span");
    dots.className = "dots";
    dots.setAttribute("aria-hidden", "true");
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    item.appendChild(dots);
    thread.appendChild(item);
    stickToBottom = true;
    scrollToEnd(true);
    return item;
  }

  function showSetup(message) {
    setupNote.hidden = false;
    setupNote.textContent = message;
  }

  function resetConversation() {
    messages = [];
    thread.replaceChildren();
    intro.hidden = false;
    starters.hidden = false;
    field.value = "";
    autosize();
    stickToBottom = true;
    stage.scrollTop = 0;
    field.focus();
  }

  function parseSseBuffer(buffer, onEvent) {
    var parts = buffer.split("\n\n");
    var rest = parts.pop();
    for (var i = 0; i < parts.length; i++) {
      var block = parts[i];
      var lines = block.split("\n");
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
        } catch (err) {
          // Ignore keep-alives and partial JSON.
        }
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

  async function send(text) {
    var content = String(text || "").trim();
    if (!content || busy) return;
    if (content.length > 2000) {
      addBubble("error", "Keep each message under 2000 characters.");
      return;
    }
    if (messages.length >= 20) {
      addBubble("error", "This conversation is long enough. Start a new one to keep going.");
      return;
    }

    intro.hidden = true;
    messages.push({ role: "user", content: content });
    addBubble("user", content);
    field.value = "";
    autosize();
    setBusy(true);
    var pending = addPending();
    var reply = "";
    var started = false;

    try {
      var response = await fetch("/api/aisak", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream"
        },
        body: JSON.stringify({ messages: messages, stream: true })
      });

      var type = response.headers.get("content-type") || "";
      if (!response.ok || type.indexOf("application/json") !== -1) {
        pending.remove();
        messages.pop();
        addBubble("error", await readError(response));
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

      if (failed) {
        pending.remove();
        messages.pop();
        addBubble("error", failed);
        return;
      }
      if (!reply.trim()) {
        pending.remove();
        messages.pop();
        addBubble("error", "AIsak did not return a reply. Try again.");
        return;
      }
      pending.innerHTML = renderMarkdown(reply);
      messages.push({ role: "assistant", content: reply });
      scrollToEnd();
    } catch (err) {
      pending.remove();
      messages.pop();
      addBubble("error", "AIsak could not be reached. Check the connection and try again.");
    } finally {
      setBusy(false);
      field.focus();
    }
  }

  stage.addEventListener("scroll", function () {
    stickToBottom = nearBottom();
  }, { passive: true });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    send(field.value);
  });

  field.addEventListener("input", autosize);
  field.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send(field.value);
    }
  });

  resetBtn.addEventListener("click", resetConversation);

  starters.addEventListener("click", function (event) {
    var button = event.target.closest(".starter");
    if (!button) return;
    send(button.getAttribute("data-prompt"));
  });

  fetch("/api/aisak")
    .then(function (response) { return response.json().then(function (data) {
      return { ok: response.ok, data: data };
    }); })
    .then(function (result) {
      if (!result.ok && result.data && result.data.error) showSetup(result.data.error);
    })
    .catch(function () {});

  autosize();
})();
