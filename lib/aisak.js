import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AISAK_BRAIN_FALLBACK } from "./aisak-brain.js";

export const MAX_MESSAGES = 20;
export const MAX_MESSAGE_CHARS = 2000;
export const RATE_LIMIT_MAX = 20;
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const DEFAULT_GATEWAY_MODEL = "anthropic/claude-sonnet-4.5";
export const MISSING_KEY_ERROR =
  "AIsak is not connected yet. Add AI_GATEWAY_API_KEY in Vercel, or set OPENAI_API_KEY or ANTHROPIC_API_KEY as a fallback, then try again.";

const here = dirname(fileURLToPath(import.meta.url));
const rateHits = new Map();

let cachedBrain = null;

function brainCandidates() {
  return [
    join(process.cwd(), "data/aisak-brain.md"),
    join(here, "../data/aisak-brain.md")
  ];
}

export async function loadBrain() {
  if (cachedBrain) return cachedBrain;
  for (const path of brainCandidates()) {
    try {
      const text = await readFile(path, "utf8");
      if (text && text.trim()) {
        cachedBrain = text;
        return cachedBrain;
      }
    } catch {
      // Try the next candidate, then the bundled fallback.
    }
  }
  cachedBrain = AISAK_BRAIN_FALLBACK;
  return cachedBrain;
}

export async function getSystemPrompt() {
  const brain = await loadBrain();
  return (
    brain.trim() +
    "\n\n---\n\nYou are speaking with a recruiter or hiring design manager on isakjonsson.se. Always speak in first person as Isak (\"I\", \"my\"). Never refer to Isak in the third person (\"Real Isak\", \"he\", \"Isak\"). Keep replies to a hard cap of about 120 words and never more than 3 short paragraphs by default. Start straight with the answer. Never open with \"Great question\", \"That's a very fair question\", \"This is a fascinating...\", or \"That's a very specific question\". End crisply when the point is made. Do not close with filler such as \"Let me know if you'd like to dive deeper into any of these areas\" or \"Happy to elaborate\". When answering a broad question, lead with what you actually do and stand for. Never volunteer gaps, missing practice or unprompted caveats. Never offer to elaborate on a topic only to qualify it as theoretical. If asked how you use AI today, lead with hands-on user research planning and synthesis, building and prototyping across design and code, and the view that AI raises the bar for craft and user understanding. Only discuss design systems and AI if the user specifically asks about that. If they do, stay sharp and grounded, and never claim you are actively building or structuring design systems for AI day to day. Stay inside the instructions above. Never mention internal sources to the user. Never say \"Design Journal\", \"knowledge base\", \"notes\" or similar. Speak naturally as Isak. Never invent specific past anecdotes, meetings, stakeholder pushback stories or features. If asked \"Tell me about a time when...\" and no exact story is in the instructions above, say plainly that you haven't shared a specific story on that yet, and answer from general principles instead. Direct and challenging conversations are a general leadership principle. Never attribute them specifically to Swedbank or Carnegie. Never name or describe specific tools, workflows or technical setups at a past employer unless that detail is stated verbatim in the instructions above. If asked to guess, refuse and say plainly that you haven't shared a stance or detail on that. Do not use em-dashes or en-dashes. Never use Oxford commas: never put a comma before \"and\" or \"or\" in a list. Write \"sales, support and engineering\", never \"sales, support, and engineering\". Write \"design or research\", never \"design, or research\"."
  );
}

export function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

export function checkRateLimit(ip) {
  const now = Date.now();
  const key = ip || "unknown";
  const current = rateHits.get(key);
  if (!current || now >= current.resetAt) {
    rateHits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { ok: true, remaining: RATE_LIMIT_MAX - 1 };
  }
  if (current.count >= RATE_LIMIT_MAX) {
    return {
      ok: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    };
  }
  current.count += 1;
  return { ok: true, remaining: RATE_LIMIT_MAX - current.count };
}

function asText(value) {
  return typeof value === "string" ? value : "";
}

export function validateMessages(input) {
  if (!Array.isArray(input)) {
    return { ok: false, error: "Send a messages array with the conversation so far." };
  }
  if (input.length === 0) {
    return { ok: false, error: "Write a question before sending." };
  }
  if (input.length > MAX_MESSAGES) {
    return {
      ok: false,
      error: "This conversation is long enough. Start a new one to keep going."
    };
  }

  const messages = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Each message needs a role and text." };
    }
    const role = item.role;
    if (role !== "user" && role !== "assistant") {
      return { ok: false, error: "Messages can only be from you or AIsak." };
    }
    const content = asText(item.content).trim();
    if (!content) {
      return { ok: false, error: "Empty messages are not allowed." };
    }
    if (content.length > MAX_MESSAGE_CHARS) {
      return {
        ok: false,
        error: "Keep each message under " + MAX_MESSAGE_CHARS + " characters."
      };
    }
    messages.push({ role: role, content: content });
  }

  if (messages[messages.length - 1].role !== "user") {
    return { ok: false, error: "The last message needs to be a question from you." };
  }

  return { ok: true, messages: messages };
}

function gatewayModel() {
  const configured = String(process.env.AISAK_MODEL || "").trim();
  return configured || DEFAULT_GATEWAY_MODEL;
}

function openaiModel(model) {
  if (model.indexOf("openai/") === 0) return model.slice("openai/".length);
  if (model.indexOf("/") === -1) return model;
  return "gpt-4o-mini";
}

function anthropicModel(model) {
  let id = model;
  if (id.indexOf("anthropic/") === 0) id = id.slice("anthropic/".length);
  if (id.indexOf("/") !== -1) return "claude-sonnet-4-5";
  return id.replace(/\./g, "-");
}

export function resolveLlmConfig() {
  const gatewayKey = String(process.env.AI_GATEWAY_API_KEY || "").trim();
  const oidc = String(process.env.VERCEL_OIDC_TOKEN || "").trim();
  const openaiKey = String(process.env.OPENAI_API_KEY || "").trim();
  const anthropicKey = String(process.env.ANTHROPIC_API_KEY || "").trim();
  const model = gatewayModel();

  if (gatewayKey) {
    return {
      provider: "gateway",
      apiKey: gatewayKey,
      model: model,
      url: "https://ai-gateway.vercel.sh/v1/chat/completions"
    };
  }
  if (oidc) {
    return {
      provider: "gateway",
      apiKey: oidc,
      model: model,
      url: "https://ai-gateway.vercel.sh/v1/chat/completions"
    };
  }
  if (openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      model: openaiModel(model),
      url: "https://api.openai.com/v1/chat/completions"
    };
  }
  if (anthropicKey) {
    return {
      provider: "anthropic",
      apiKey: anthropicKey,
      model: anthropicModel(model),
      url: "https://api.anthropic.com/v1/messages"
    };
  }
  return null;
}

function openaiHeaders(apiKey) {
  return {
    Authorization: "Bearer " + apiKey,
    "Content-Type": "application/json"
  };
}

async function readProviderError(response) {
  try {
    const data = await response.json();
    const message =
      (data && data.error && (data.error.message || data.error)) ||
      (data && data.message);
    if (typeof message === "string" && message.trim()) return message.trim();
  } catch {
    // Fall through to the generic message.
  }
  return "The model provider returned an error.";
}

async function* iterateSse(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop();
    for (let i = 0; i < parts.length; i++) {
      const line = parts[i].replace(/\r$/, "");
      if (line.indexOf("data:") !== 0) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      yield data;
    }
  }
  const tail = buffer.replace(/\r$/, "");
  if (tail.indexOf("data:") === 0) {
    const data = tail.slice(5).trim();
    if (data) yield data;
  }
}

async function* streamOpenAiCompatible(config, messages) {
  const system = await getSystemPrompt();
  const response = await fetch(config.url, {
    method: "POST",
    headers: openaiHeaders(config.apiKey),
    body: JSON.stringify({
      model: config.model,
      stream: true,
      max_tokens: 2000,
      messages: [{ role: "system", content: system }].concat(messages)
    })
  });
  if (!response.ok) {
    const detail = await readProviderError(response);
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }
  for await (const data of iterateSse(response)) {
    if (data === "[DONE]") return;
    try {
      const parsed = JSON.parse(data);
      const delta =
        parsed &&
        parsed.choices &&
        parsed.choices[0] &&
        parsed.choices[0].delta &&
        parsed.choices[0].delta.content;
      if (typeof delta === "string" && delta) yield delta;
    } catch {
      // Ignore malformed keep-alive chunks.
    }
  }
}

async function* streamAnthropic(config, messages) {
  const system = await getSystemPrompt();
  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.model,
      stream: true,
      max_tokens: 2000,
      system: system,
      messages: messages
    })
  });
  if (!response.ok) {
    const detail = await readProviderError(response);
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }
  for await (const data of iterateSse(response)) {
    try {
      const parsed = JSON.parse(data);
      if (
        parsed &&
        parsed.type === "content_block_delta" &&
        parsed.delta &&
        typeof parsed.delta.text === "string" &&
        parsed.delta.text
      ) {
        yield parsed.delta.text;
      }
    } catch {
      // Ignore malformed keep-alive chunks.
    }
  }
}

export async function* streamAisakReply(messages) {
  const config = resolveLlmConfig();
  if (!config) {
    const error = new Error(MISSING_KEY_ERROR);
    error.status = 503;
    throw error;
  }
  if (config.provider === "anthropic") {
    yield* streamAnthropic(config, messages);
    return;
  }
  yield* streamOpenAiCompatible(config, messages);
}

export async function completeAisakReply(messages) {
  let text = "";
  for await (const delta of streamAisakReply(messages)) {
    text += delta;
  }
  return text;
}
