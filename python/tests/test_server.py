import json
import subprocess
import sys
import unittest
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SRC))

from cloudmail_mcp.server import endpoint_from, parse_messages  # noqa: E402


class Helpers(unittest.TestCase):
    def test_endpoint(self):
        self.assertEqual(endpoint_from("mail.example.com"), "https://mail.example.com/mcp")
        self.assertEqual(endpoint_from("https://mail.example.com/"), "https://mail.example.com/mcp")
        self.assertEqual(endpoint_from("https://mail.example.com/mcp"), "https://mail.example.com/mcp")
        self.assertIsNone(endpoint_from(""))

    def test_parse(self):
        self.assertEqual(parse_messages("text/event-stream", 'event: message\ndata: {"id":1}\n\n'), [{"id": 1}])
        self.assertEqual(parse_messages("application/json", '{"id":2}'), [{"id": 2}])


class Offline(unittest.TestCase):
    def test_lists_tools_without_config(self):
        msgs = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_mailboxes"}},
        ]
        env = {"PATH": "/usr/bin:/bin", "PYTHONPATH": str(SRC)}
        p = subprocess.run([sys.executable, "-m", "cloudmail_mcp"], input="\n".join(json.dumps(m) for m in msgs) + "\n",
                           capture_output=True, text=True, env=env, timeout=30)
        out = [json.loads(line) for line in p.stdout.splitlines() if line.strip()]
        self.assertEqual(len(out), 3)
        self.assertGreater(len(out[1]["result"]["tools"]), 50)
        self.assertTrue(out[2]["result"]["isError"])


if __name__ == "__main__":
    unittest.main()
