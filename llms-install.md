# Installing the cloudmail email MCP server (guide for AI agents)

1. Ask the user for the address of their cloudmail deployment (for example `https://mail.example.com`) and an API token (`ttk_...`) from **Settings → Account & security → API tokens** in cloudmail. If they have no deployment, point them to https://trycloudmail.com (deploys to their own Cloudflare account; 7 days free) or the demo at https://demo.trycloudmail.com.
2. Add this server to the client's MCP config (Node 18+ needed):

```json
{
  "mcpServers": {
    "cloudmail": {
      "command": "npx",
      "args": ["-y", "@cloudmail/email-mcp-server"],
      "env": {
        "CLOUDMAIL_URL": "https://mail.example.com",
        "CLOUDMAIL_TOKEN": "ttk_..."
      }
    }
  }
}
```

   With Python instead: `"command": "uvx", "args": ["cloudmail-mcp"]`. A client with OAuth support can skip the token and use the URL `https://mail.example.com/mcp` directly.
3. Restart the client and call `list_mailboxes` to confirm the connection.

Sends may return `pending_approval`: the user approves them in cloudmail. Do not retry a held send.
