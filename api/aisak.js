import { canUsePortfolioAisak } from "../lib/case-access.js";
import { json, readJson } from "../lib/share-auth.js";
import {
  MISSING_KEY_ERROR,
  checkRateLimit,
  clientIp,
  resolveLlmConfig,
  streamAisakReply,
  validateMessages
} from "../lib/aisak.js";

export const maxDuration = 60;

function wantsStream(request, body) {
  if (body && body.stream === false) return false;
  const accept = request.headers.get("accept") || "";
  if (accept.indexOf("text/event-stream") !== -1) return true;
  return !body || body.stream !== false;
}

function sseResponse(stream) {
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}

function encodeSse(payload) {
  return "data: " + JSON.stringify(payload) + "\n\n";
}

async function denyWithoutAccess(request) {
  if (await canUsePortfolioAisak(request)) return null;
  return json({ error: "AIsak is available with access to the case studies." }, 403);
}

export async function GET(request) {
  const denied = await denyWithoutAccess(request);
  if (denied) return denied;
  const config = resolveLlmConfig();
  if (!config) {
    return json({ ready: false, error: MISSING_KEY_ERROR }, 503);
  }
  return json({ ready: true, provider: config.provider, model: config.model });
}

export async function POST(request) {
  const denied = await denyWithoutAccess(request);
  if (denied) return denied;

  const limited = checkRateLimit(clientIp(request));
  if (!limited.ok) {
    return json(
      {
        error:
          "AIsak has answered a lot of questions from this network in the last hour. Try again a little later."
      },
      429
    );
  }

  const body = await readJson(request);
  if (!body) return json({ error: "Send a JSON body with the conversation." }, 400);

  const checked = validateMessages(body.messages);
  if (!checked.ok) return json({ error: checked.error }, 400);

  if (!resolveLlmConfig()) {
    return json({ error: MISSING_KEY_ERROR }, 503);
  }

  const stream = wantsStream(request, body);
  if (!stream) {
    try {
      let reply = "";
      for await (const delta of streamAisakReply(checked.messages)) {
        reply += delta;
      }
      if (!reply.trim()) {
        return json({ error: "AIsak did not return a reply. Try again." }, 502);
      }
      return json({ reply: reply });
    } catch (error) {
      console.error("aisak completion failed", error && error.message);
      const status = error && error.status === 503 ? 503 : 502;
      return json(
        {
          error:
            status === 503
              ? MISSING_KEY_ERROR
              : "AIsak could not answer just now. Try again in a moment."
        },
        status
      );
    }
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        let sawText = false;
        for await (const delta of streamAisakReply(checked.messages)) {
          sawText = true;
          controller.enqueue(encoder.encode(encodeSse({ delta: delta })));
        }
        if (!sawText) {
          controller.enqueue(
            encoder.encode(
              encodeSse({ error: "AIsak did not return a reply. Try again." })
            )
          );
        } else {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        }
      } catch (error) {
        console.error("aisak stream failed", error && error.message);
        controller.enqueue(
          encoder.encode(
            encodeSse({
              error: "AIsak could not answer just now. Try again in a moment."
            })
          )
        );
      } finally {
        controller.close();
      }
    }
  });

  return sseResponse(readable);
}
