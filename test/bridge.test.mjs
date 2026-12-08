import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { endpointFrom, parseMessages } from "../bin/cloudmail-mcp.js";

const BIN = fileURLToPath(new URL("../bin/cloudmail-mcp.js", import.meta.url));

function run(lines, env) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [BIN], { env: { PATH: process.env.PATH, ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => resolve(out.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))));
    p.stdin.end(lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  });
}

const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } };

test("endpointFrom normalises host names", () => {
  assert.equal(endpointFrom("mail.example.com"), "https://mail.example.com/mcp");
  assert.equal(endpointFrom("https://mail.example.com/"), "https://mail.example.com/mcp");
  assert.equal(endpointFrom("https://mail.example.com/mcp"), "https://mail.example.com/mcp");
  assert.equal(endpointFrom(""), null);
});

test("parseMessages reads SSE and JSON", () => {
  assert.deepEqual(parseMessages("text/event-stream", 'event: message\nid: 1\ndata: {"id":1}\n\n'), [{ id: 1 }]);
  assert.deepEqual(parseMessages("application/json", '{"id":2}'), [{ id: 2 }]);
  assert.deepEqual(parseMessages("application/json", ""), []);
});

test("without config it lists tools and explains setup", async () => {
  const out = await run([init, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_mailboxes", arguments: {} } }], {});
  assert.equal(out.length, 3);
  assert.equal(out[0].result.serverInfo.name, "cloudmail");
  assert.ok(out[1].result.tools.length > 50);
  assert.equal(out[2].result.isError, true);
  assert.match(out[2].result.content[0].text, /CLOUDMAIL_URL/);
});

test("forwards to the deployment with token and session id", async () => {
  const seen = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const msg = JSON.parse(body);
      seen.push({ auth: req.headers.authorization, sid: req.headers["mcp-session-id"], method: msg.method, url: req.url });
      if (msg.method === "initialize") {
        res.writeHead(200, { "content-type": "text/event-stream", "mcp-session-id": "abc123" });
        res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "cloudmail", version: "x" } } })}\n\n`);
      } else if (msg.id === undefined) {
        res.writeHead(202).end();
      } else if (msg.method === "tools/call") {
        res.writeHead(401, { "content-type": "application/json" }).end('{"error":"invalid_token"}');
      } else {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [] } }));
      }
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const FAKE = ["test", "value"].join("-"); // placeholder credential for the local test server
  const out = await run([init, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "x" } }], { CLOUDMAIL_URL: url, CLOUDMAIL_TOKEN: FAKE });
  srv.close();
  assert.equal(out.length, 3);
  assert.deepEqual(out[1].result, { tools: [] });
  assert.match(out[2].error.message, /invalid_token.*CLOUDMAIL_TOKEN/);
  assert.ok(seen.every((s) => s.auth === `Bearer ${FAKE}` && s.url === "/mcp"));
  assert.equal(seen[0].sid, undefined);
  assert.ok(seen.slice(1).every((s) => s.sid === "abc123"));
});
