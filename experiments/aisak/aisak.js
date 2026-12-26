(function () {
  var thread = document.getElementById("thread");
  var intro = document.getElementById("intro");
  var form = document.getElementById("composer");
  var field = document.getElementById("prompt");
  var sendBtn = document.getElementById("send-btn");
  var resetBtn = document.getElementById("reset-btn");
  var setupNote = document.getElementById("setup-note");
  var starters = document.getElementById("starters");
  var messages = [];
  var busy = false;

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

  function scrollToEnd() {
    var stage = document.getElementById("stage");
    stage.scrollTop = stage.scrollHeight;
  }

  function addBubble(role, text) {
    var item = document.createElement("li");
    item.className = "msg " + role;
    item.textContent = text;
    thread.appendChild(item);
    scrollToEnd();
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
    scrollToEnd();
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

      pending.classList.remove("pending");
      pending.removeAttribute("aria-label");
      pending.textContent = "";

      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        buffer = parseSseBuffer(buffer, function (event) {
          if (event.error) failed = event.error;
          if (event.delta) {
            reply += event.delta;
            pending.textContent = reply;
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
      messages.push({ role: "assistant", content: reply });
    } catch (err) {
      pending.remove();
      messages.pop();
      addBubble("error", "AIsak could not be reached. Check the connection and try again.");
    } finally {
      setBusy(false);
      field.focus();
    }
  }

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
