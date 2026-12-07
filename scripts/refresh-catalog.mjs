// Refresh snapshot/catalog.json from a live deployment.
// CLOUDMAIL_URL=https://mail.example.com CLOUDMAIL_TOKEN=ttk_... node scripts/refresh-catalog.mjs
import { writeFileSync, copyFileSync } from "node:fs";
const base = (process.env.CLOUDMAIL_URL || process.env.CLOUDMAIL_BASE_URL || "").replace(/\/+$/, "").replace(/\/mcp$/, "");
const tok = process.env.CLOUDMAIL_TOKEN;
if (!base || !tok) throw new Error("Set CLOUDMAIL_URL and CLOUDMAIL_TOKEN");
let sid = null;
async function rpc(body) {
  const h = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" };
  if (sid) h["Mcp-Session-Id"] = sid;
  const r = await fetch(`${base}/mcp`, { method: "POST", headers: h, body: JSON.stringify(body) });
  sid = r.headers.get("mcp-session-id") || sid;
  const t = await r.text();
  const line = t.split("\n").find((l) => l.startsWith("data:"));
  return line ? JSON.parse(line.slice(5)) : t ? JSON.parse(t) : null;
}
const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "refresh-catalog", version: "1" } } });
await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
const tools = (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).result.tools;
const prompts = (await rpc({ jsonrpc: "2.0", id: 3, method: "prompts/list" })).result.prompts;
const out = { capturedAt: new Date().toISOString().slice(0, 10), instructions: init.result.instructions, tools, prompts };
writeFileSync("snapshot/catalog.json", JSON.stringify(out));
copyFileSync("snapshot/catalog.json", "python/src/cloudmail_mcp/catalog.json");
console.log(`${tools.length} tools, ${prompts.length} prompts`);
