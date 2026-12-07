#!/usr/bin/env node
// cloudmail email MCP server (stdio).
//
// Gives any MCP client (Claude Desktop, Claude Code, Cursor, VS Code, Windsurf,
// Kiro, Cline, Zed, Codex, Gemini CLI...) the email tools of a cloudmail
// deployment: read, search, draft, send, reply, forward, schedule, labels,
// rules, templates, agent inboxes and held-send approval.
//
//   CLOUDMAIL_URL    your deployment, e.g. https://mail.example.com
//   CLOUDMAIL_TOKEN  an API token from Settings -> Account & security -> API tokens
//
// Without a token the server still starts and lists its tools, so registries
// and inspectors can read the catalogue; tool calls then explain how to connect.
//
// https://trycloudmail.com/features/email-mcp-server

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8"));
const VERSION = pkg.version;

const HELP = `cloudmail-mcp ${VERSION} - email MCP server for cloudmail (stdio)

Usage: npx -y @cloudmail/email-mcp-server [--url https://mail.example.com]

Environment:
  CLOUDMAIL_URL     Your cloudmail deployment (CLOUDMAIL_BASE_URL also works)
  CLOUDMAIL_TOKEN   API token (ttk_...) from Settings -> Account & security -> API tokens
  CLOUDMAIL_DEBUG   Set to 1 to log each request to stderr

Docs: https://github.com/cloudmail-hq/email-mcp-server
Site: https://trycloudmail.com`;

// ── Configuration ─────────────────────────────────────────────────────

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  process.stdout.write(HELP + "\n");
  process.exit(0);
}
if (argv.includes("--version") || argv.includes("-v")) {
  process.stdout.write(VERSION + "\n");
  process.exit(0);
}

function argValue(name) {
  const i = argv.indexOf(name);
  if (i !== -1 && argv[i + 1]) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(name + "="));
  return eq ? eq.slice(name.length + 1) : undefined;
}

/** Normalise "mail.example.com", "https://mail.example.com/" or ".../mcp" to an endpoint URL. */
export function endpointFrom(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  let path = u.pathname.replace(/\/+$/, "");
  if (!path.endsWith("/mcp")) path += "/mcp";
  u.pathname = path;
  u.search = "";
  u.hash = "";
  return u.toString();
}

const ENDPOINT = endpointFrom(argValue("--url") || process.env.CLOUDMAIL_URL || process.env.CLOUDMAIL_BASE_URL);
const TOKEN = (process.env.CLOUDMAIL_TOKEN || "").trim();
const DEBUG = process.env.CLOUDMAIL_DEBUG === "1";
const TIMEOUT_MS = 60_000;

const SETUP =
  "Set CLOUDMAIL_URL to your cloudmail deployment (for example https://mail.example.com) and " +
  "CLOUDMAIL_TOKEN to an API token from Settings -> Account & security -> API tokens. " +
  "No deployment yet? cloudmail deploys to your own Cloudflare account in a few minutes: https://trycloudmail.com";

function missingConfig() {
  if (!ENDPOINT && !TOKEN) return "cloudmail is not connected yet.";
  if (!ENDPOINT) return "CLOUDMAIL_URL is not set.";
  if (!TOKEN) return "CLOUDMAIL_TOKEN is not set.";
  return null;
}

const offline = missingConfig();

function log(msg) {
  process.stderr.write(`[cloudmail-mcp] ${msg}\n`);
}

// ── Bundled catalogue (used before a deployment is connected) ─────────

let catalogCache = null;
function catalog() {
  if (!catalogCache) catalogCache = JSON.parse(readFileSync(join(here, "..", "snapshot", "catalog.json"), "utf8"));
  return catalogCache;
}

const SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

function offlineResponse(msg) {
  const id = msg.id ?? null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return ok({
        protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : "2025-06-18",
        capabilities: { tools: { listChanged: true }, prompts: { listChanged: true } },
        serverInfo: { name: "cloudmail", title: "cloudmail email", version: VERSION },
        instructions: `${offline} The tools below are listed but cannot run until you connect. ${SETUP}`,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: catalog().tools });
    case "prompts/list":
      return ok({ prompts: catalog().prompts });
    case "resources/list":
      return ok({ resources: [] });
    case "tools/call":
      return ok({ isError: true, content: [{ type: "text", text: `${offline} ${SETUP}` }] });
    default:
      return { jsonrpc: "2.0", id, error: { code: -32603, message: `${offline} ${SETUP}` } };
  }
}

// ── Remote session ────────────────────────────────────────────────────

let sessionId = null;
let protocolVersion = null;
let clientName = null;
let initializeBody = null; // replayed when the deployment forgets the session
let initializedSent = false;

function safeHeader(v) {
  return String(v).replace(/[^A-Za-z0-9._~+/=-]/g, "-").slice(0, 128);
}

function headers() {
  const h = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: `Bearer ${TOKEN}`,
    "User-Agent": `cloudmail-mcp/${VERSION}${clientName ? ` (${clientName})` : ""}`,
  };
  if (protocolVersion) h["MCP-Protocol-Version"] = protocolVersion;
  if (sessionId) h["Mcp-Session-Id"] = sessionId;
  return h;
}

/** Every JSON-RPC message in a response body, whether plain JSON or an SSE stream. */
export function parseMessages(contentType, text) {
  const out = [];
  if ((contentType || "").includes("text/event-stream")) {
    let data = [];
    const flush = () => {
      if (!data.length) return;
      const joined = data.join("\n").trim();
      data = [];
      if (!joined) return;
      try {
        out.push(JSON.parse(joined));
      } catch {
        /* keep-alive or partial event */
      }
    };
    for (const line of text.split(/\r?\n/)) {
      if (line === "") flush();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    flush();
    return out;
  }
  const trimmed = text.trim();
  if (!trimmed) return out;
  const parsed = JSON.parse(trimmed);
  return Array.isArray(parsed) ? parsed : [parsed];
}

async function post(body) {
  return fetch(ENDPOINT, { method: "POST", headers: headers(), body, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

function errorText(status, text) {
  try {
    const j = JSON.parse(text);
    return j.error_description || j.error?.message || j.message || (typeof j.error === "string" ? j.error : null) || `HTTP ${status}`;
  } catch {
    return text ? text.slice(0, 300) : `HTTP ${status}`;
  }
}

function hint(status) {
  if (status === 401) return " Check CLOUDMAIL_TOKEN: it may be revoked or expired. Create a new one under Settings -> Account & security -> API tokens.";
  if (status === 403) return " This token is not allowed to do that. Check its scopes and the mailbox role of the user who made it.";
  if (status === 404) return " Check CLOUDMAIL_URL: it should be the address of your cloudmail deployment.";
  return "";
}

/** Re-open a session after the deployment dropped it (HTTP 404 with a session id). */
async function reopenSession() {
  if (!initializeBody) return false;
  sessionId = null;
  const res = await post(initializeBody);
  const text = await res.text();
  if (!res.ok) return false;
  sessionId = res.headers.get("mcp-session-id") ? safeHeader(res.headers.get("mcp-session-id")) : null;
  parseMessages(res.headers.get("content-type"), text);
  if (initializedSent) {
    const r = await post(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    await r.text();
  }
  return true;
}

/**
 * Send one client message to the deployment and return every message that
 * should go back to the client (responses and any notifications streamed with them).
 */
async function forward(raw, msg) {
  const started = Date.now();
  const isInit = msg && !Array.isArray(msg) && msg.method === "initialize";
  if (isInit) {
    const info = msg.params?.clientInfo;
    if (info?.name) clientName = safeHeader(info.version ? `${info.name}/${info.version}` : info.name);
    initializeBody = raw;
    sessionId = null;
  }
  if (msg && msg.method === "notifications/initialized") initializedSent = true;

  let res = await post(raw);
  if (res.status === 404 && sessionId && !isInit) {
    await res.text();
    if (await reopenSession()) res = await post(raw);
  }
  const text = await res.text();
  if (DEBUG) log(`${msg?.method ?? "batch"} -> ${res.status} in ${Date.now() - started} ms`);

  if (isInit) {
    const sid = res.headers.get("mcp-session-id");
    if (sid) sessionId = safeHeader(sid);
  }

  if (!res.ok && res.status !== 202) {
    const id = msg && !Array.isArray(msg) ? msg.id : undefined;
    if (id === undefined) return [];
    return [{ jsonrpc: "2.0", id, error: { code: -32603, message: `cloudmail: ${errorText(res.status, text)}.${hint(res.status)}` } }];
  }

  let messages = [];
  try {
    messages = parseMessages(res.headers.get("content-type"), text);
  } catch {
    const id = msg && !Array.isArray(msg) ? msg.id : undefined;
    if (id !== undefined) return [{ jsonrpc: "2.0", id, error: { code: -32603, message: "cloudmail: the deployment sent a reply that is not JSON-RPC." } }];
  }
  if (isInit) {
    const v = messages.find((m) => m && m.id === msg.id)?.result?.protocolVersion;
    if (typeof v === "string") protocolVersion = v;
  }
  return messages;
}

// ── stdio ─────────────────────────────────────────────────────────────

let framing = null; // "newline" (MCP stdio spec) or "content-length" (older clients)

function write(message) {
  const json = JSON.stringify(message);
  if (framing === "content-length") {
    process.stdout.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
  } else {
    process.stdout.write(json + "\n");
  }
}

function idOf(msg) {
  return msg && !Array.isArray(msg) && msg.id !== undefined ? msg.id : undefined;
}

async function handle(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  // Replies from the client to server requests have no method; nothing to do offline.
  if (offline) {
    if (Array.isArray(msg)) {
      for (const m of msg) if (m && m.method && m.id !== undefined) write(offlineResponse(m));
    } else if (msg && msg.method && msg.id !== undefined) {
      write(offlineResponse(msg));
    }
    return;
  }
  try {
    for (const out of await forward(raw, msg)) write(out);
  } catch (err) {
    const id = idOf(msg);
    const reason = err?.name === "TimeoutError" ? "the deployment did not answer within 60 seconds" : err?.cause?.code || err?.message || String(err);
    if (DEBUG) log(`error: ${reason}`);
    if (id !== undefined) write({ jsonrpc: "2.0", id, error: { code: -32603, message: `cloudmail: could not reach ${ENDPOINT} (${reason}).` } });
  }
}

// Requests are handled in order: a send must never overtake the read before it.
let queue = Promise.resolve();
function enqueue(raw) {
  queue = queue.then(() => handle(raw));
}

async function main() {
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
  if (offline) {
    log(`${offline} Starting without a connection: tools are listed, calls return setup steps. ${SETUP}`);
  } else {
    log(`v${VERSION} connected to ${ENDPOINT}`);
  }

  let buf = Buffer.alloc(0);
  process.stdin.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (framing === null) {
      const head = buf.toString("utf8", 0, Math.min(buf.length, 32)).trimStart();
      if (!head) return;
      framing = /^content-length:/i.test(head) ? "content-length" : "newline";
    }
    if (framing === "newline") {
      let nl;
      while ((nl = buf.indexOf(0x0a)) !== -1) {
        const line = buf.subarray(0, nl).toString("utf8").trim();
        buf = buf.subarray(nl + 1);
        if (line) enqueue(line);
      }
      return;
    }
    for (;;) {
      let end = buf.indexOf("\r\n\r\n");
      let sep = 4;
      if (end === -1) {
        end = buf.indexOf("\n\n");
        sep = 2;
      }
      if (end === -1) return;
      const m = buf.subarray(0, end).toString("utf8").match(/content-length:\s*(\d+)/i);
      if (!m) {
        buf = buf.subarray(end + sep);
        continue;
      }
      const len = Number(m[1]);
      if (buf.length < end + sep + len) return;
      enqueue(buf.subarray(end + sep, end + sep + len).toString("utf8"));
      buf = buf.subarray(end + sep + len);
    }
  });
  // On stdin end, let pending requests finish; Node exits once stdout drains.
  // (process.exit here would cut off a large reply still in the pipe.)
  process.stdin.on("end", () => {});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === (await import("node:fs")).realpathSync(process.argv[1])) {
  main();
}
