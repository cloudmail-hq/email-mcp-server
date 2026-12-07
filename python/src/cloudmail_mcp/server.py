"""cloudmail email MCP server (stdio), Python edition.

Gives any MCP client the email tools of a cloudmail deployment: read, search,
draft, send, reply, forward, schedule, labels, rules, templates, agent inboxes
and held-send approval.

    CLOUDMAIL_URL    your deployment, e.g. https://mail.example.com
    CLOUDMAIL_TOKEN  an API token from Settings -> Account & security -> API tokens

Without a token the server still starts and lists its tools; tool calls then
explain how to connect. Standard library only.

https://trycloudmail.com/features/email-mcp-server
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from importlib import resources
from typing import Any
from urllib.parse import urlsplit, urlunsplit

from ._version import __version__

SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]
TIMEOUT = 60

SETUP = (
    "Set CLOUDMAIL_URL to your cloudmail deployment (for example https://mail.example.com) and "
    "CLOUDMAIL_TOKEN to an API token from Settings -> Account & security -> API tokens. "
    "No deployment yet? cloudmail deploys to your own Cloudflare account in a few minutes: https://trycloudmail.com"
)

HELP = f"""cloudmail-mcp {__version__} - email MCP server for cloudmail (stdio)

Usage: uvx cloudmail-mcp [--url https://mail.example.com]

Environment:
  CLOUDMAIL_URL     Your cloudmail deployment (CLOUDMAIL_BASE_URL also works)
  CLOUDMAIL_TOKEN   API token (ttk_...) from Settings -> Account & security -> API tokens
  CLOUDMAIL_DEBUG   Set to 1 to log each request to stderr

Docs: https://github.com/cloudmail-hq/email-mcp-server
Site: https://trycloudmail.com"""


def endpoint_from(raw: str | None) -> str | None:
    """Normalise "mail.example.com", "https://mail.example.com/" or ".../mcp" to an endpoint URL."""
    if not raw or not raw.strip():
        return None
    s = raw.strip()
    if not re.match(r"^https?://", s, re.I):
        s = "https://" + s
    parts = urlsplit(s)
    if not parts.netloc:
        return None
    path = parts.path.rstrip("/")
    if not path.endswith("/mcp"):
        path += "/mcp"
    return urlunsplit((parts.scheme, parts.netloc, path, "", ""))


def parse_messages(content_type: str, text: str) -> list[Any]:
    """Every JSON-RPC message in a response body, plain JSON or an SSE stream."""
    out: list[Any] = []
    if "text/event-stream" in (content_type or ""):
        data: list[str] = []

        def flush() -> None:
            joined = "\n".join(data).strip()
            data.clear()
            if joined:
                try:
                    out.append(json.loads(joined))
                except ValueError:
                    pass

        for line in re.split(r"\r?\n", text):
            if line == "":
                flush()
            elif line.startswith("data:"):
                v = line[5:]
                data.append(v[1:] if v.startswith(" ") else v)
        flush()
        return out
    t = text.strip()
    if not t:
        return out
    parsed = json.loads(t)
    return parsed if isinstance(parsed, list) else [parsed]


def _safe_header(v: str) -> str:
    return re.sub(r"[^A-Za-z0-9._~+/=-]", "-", str(v))[:128]


class Server:
    def __init__(self, endpoint: str | None, token: str, debug: bool = False) -> None:
        self.endpoint = endpoint
        self.token = token
        self.debug = debug
        self.session_id: str | None = None
        self.protocol_version: str | None = None
        self.client_name: str | None = None
        self.init_body: bytes | None = None
        self.initialized_sent = False
        self.offline = self._missing()
        self._catalog: dict | None = None

    def _missing(self) -> str | None:
        if not self.endpoint and not self.token:
            return "cloudmail is not connected yet."
        if not self.endpoint:
            return "CLOUDMAIL_URL is not set."
        if not self.token:
            return "CLOUDMAIL_TOKEN is not set."
        return None

    def catalog(self) -> dict:
        if self._catalog is None:
            raw = resources.files("cloudmail_mcp").joinpath("catalog.json").read_text("utf-8")
            self._catalog = json.loads(raw)
        return self._catalog

    # ── offline ───────────────────────────────────────────────────────
    def offline_response(self, msg: dict) -> dict:
        mid = msg.get("id")
        method = msg.get("method")
        ok = lambda result: {"jsonrpc": "2.0", "id": mid, "result": result}  # noqa: E731
        if method == "initialize":
            asked = (msg.get("params") or {}).get("protocolVersion")
            return ok({
                "protocolVersion": asked if asked in SUPPORTED_PROTOCOLS else "2025-06-18",
                "capabilities": {"tools": {"listChanged": True}, "prompts": {"listChanged": True}},
                "serverInfo": {"name": "cloudmail", "title": "cloudmail email", "version": __version__},
                "instructions": f"{self.offline} The tools below are listed but cannot run until you connect. {SETUP}",
            })
        if method == "ping":
            return ok({})
        if method == "tools/list":
            return ok({"tools": self.catalog()["tools"]})
        if method == "prompts/list":
            return ok({"prompts": self.catalog()["prompts"]})
        if method == "resources/list":
            return ok({"resources": []})
        if method == "tools/call":
            return ok({"isError": True, "content": [{"type": "text", "text": f"{self.offline} {SETUP}"}]})
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": f"{self.offline} {SETUP}"}}

    # ── remote ────────────────────────────────────────────────────────
    def _headers(self) -> dict:
        ua = f"cloudmail-mcp-python/{__version__}"
        if self.client_name:
            ua += f" ({self.client_name})"
        h = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Authorization": f"Bearer {self.token}",
            "User-Agent": ua,
        }
        if self.protocol_version:
            h["MCP-Protocol-Version"] = self.protocol_version
        if self.session_id:
            h["Mcp-Session-Id"] = self.session_id
        return h

    def _post(self, body: bytes) -> tuple[int, dict, str]:
        req = urllib.request.Request(self.endpoint, data=body, headers=self._headers(), method="POST")
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
                return res.status, {k.lower(): v for k, v in res.headers.items()}, res.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            return e.code, {k.lower(): v for k, v in (e.headers or {}).items()}, e.read().decode("utf-8", "replace")

    @staticmethod
    def _error_text(status: int, text: str) -> str:
        try:
            j = json.loads(text)
            err = j.get("error")
            return (
                j.get("error_description")
                or (err.get("message") if isinstance(err, dict) else None)
                or j.get("message")
                or (err if isinstance(err, str) else None)
                or f"HTTP {status}"
            )
        except (ValueError, AttributeError):
            return text[:300] if text else f"HTTP {status}"

    @staticmethod
    def _hint(status: int) -> str:
        return {
            401: " Check CLOUDMAIL_TOKEN: it may be revoked or expired. Create a new one under Settings -> Account & security -> API tokens.",
            403: " This token is not allowed to do that. Check its scopes and the mailbox role of the user who made it.",
            404: " Check CLOUDMAIL_URL: it should be the address of your cloudmail deployment.",
        }.get(status, "")

    def _reopen(self) -> bool:
        if not self.init_body:
            return False
        self.session_id = None
        status, headers, _ = self._post(self.init_body)
        if status >= 400:
            return False
        sid = headers.get("mcp-session-id")
        self.session_id = _safe_header(sid) if sid else None
        if self.initialized_sent:
            self._post(b'{"jsonrpc":"2.0","method":"notifications/initialized"}')
        return True

    def forward(self, raw: bytes, msg: Any) -> list[Any]:
        single = isinstance(msg, dict)
        is_init = single and msg.get("method") == "initialize"
        if is_init:
            info = (msg.get("params") or {}).get("clientInfo") or {}
            if info.get("name"):
                name = f"{info['name']}/{info['version']}" if info.get("version") else info["name"]
                self.client_name = _safe_header(name)
            self.init_body = raw
            self.session_id = None
        if single and msg.get("method") == "notifications/initialized":
            self.initialized_sent = True

        status, headers, text = self._post(raw)
        if status == 404 and self.session_id and not is_init and self._reopen():
            status, headers, text = self._post(raw)
        if self.debug:
            print(f"[cloudmail-mcp] {msg.get('method') if single else 'batch'} -> {status}", file=sys.stderr)
        if is_init and headers.get("mcp-session-id"):
            self.session_id = _safe_header(headers["mcp-session-id"])

        mid = msg.get("id") if single else None
        if status >= 400:
            if mid is None:
                return []
            return [{"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": f"cloudmail: {self._error_text(status, text)}.{self._hint(status)}"}}]
        try:
            messages = parse_messages(headers.get("content-type", ""), text)
        except ValueError:
            if mid is None:
                return []
            return [{"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": "cloudmail: the deployment sent a reply that is not JSON-RPC."}}]
        if is_init:
            for m in messages:
                if isinstance(m, dict) and m.get("id") == mid:
                    v = (m.get("result") or {}).get("protocolVersion")
                    if isinstance(v, str):
                        self.protocol_version = v
        return messages

    def handle(self, raw: bytes) -> list[Any]:
        try:
            msg = json.loads(raw)
        except ValueError:
            return [{"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}]
        if self.offline:
            items = msg if isinstance(msg, list) else [msg]
            return [self.offline_response(m) for m in items if isinstance(m, dict) and m.get("method") and "id" in m]
        try:
            return self.forward(raw, msg)
        except Exception as e:  # network errors, timeouts
            mid = msg.get("id") if isinstance(msg, dict) else None
            if mid is None:
                return []
            reason = getattr(e, "reason", None) or e
            return [{"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": f"cloudmail: could not reach {self.endpoint} ({reason})."}}]


def _arg(argv: list[str], name: str) -> str | None:
    for i, a in enumerate(argv):
        if a == name and i + 1 < len(argv):
            return argv[i + 1]
        if a.startswith(name + "="):
            return a[len(name) + 1:]
    return None


def main() -> None:
    argv = sys.argv[1:]
    if "-h" in argv or "--help" in argv:
        print(HELP)
        return
    if "-v" in argv or "--version" in argv:
        print(__version__)
        return
    endpoint = endpoint_from(_arg(argv, "--url") or os.environ.get("CLOUDMAIL_URL") or os.environ.get("CLOUDMAIL_BASE_URL"))
    server = Server(endpoint, (os.environ.get("CLOUDMAIL_TOKEN") or "").strip(), os.environ.get("CLOUDMAIL_DEBUG") == "1")
    if server.offline:
        print(f"[cloudmail-mcp] {server.offline} Starting without a connection: tools are listed, calls return setup steps. {SETUP}", file=sys.stderr)
    else:
        print(f"[cloudmail-mcp] v{__version__} connected to {endpoint}", file=sys.stderr)

    stdin = sys.stdin.buffer
    stdout = sys.stdout.buffer
    framing: str | None = None

    def write(m: Any) -> None:
        data = json.dumps(m, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        if framing == "content-length":
            stdout.write(b"Content-Length: %d\r\n\r\n" % len(data) + data)
        else:
            stdout.write(data + b"\n")
        stdout.flush()

    while True:
        line = stdin.readline()
        if not line:
            break
        if framing is None:
            if not line.strip():
                continue
            framing = "content-length" if line.lower().startswith(b"content-length:") else "newline"
        if framing == "newline":
            if line.strip():
                for out in server.handle(line.strip()):
                    write(out)
            continue
        # Content-Length framing: read headers, then the body.
        length = None
        header = line
        while header.strip():
            mm = re.match(rb"content-length:\s*(\d+)", header.strip(), re.I)
            if mm:
                length = int(mm.group(1))
            header = stdin.readline()
            if not header:
                return
        if length is None:
            continue
        body = stdin.read(length)
        for out in server.handle(body):
            write(out)


if __name__ == "__main__":
    main()
