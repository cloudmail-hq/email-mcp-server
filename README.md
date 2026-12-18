<p align="center">
  <a href="https://trycloudmail.com/features/email-mcp-server">
    <img src="https://raw.githubusercontent.com/cloudmail-hq/email-mcp-server/main/logo.png" alt="cloudmail email MCP server" width="88" />
  </a>
</p>

<h1 align="center">cloudmail Email MCP Server: send and receive email from Claude, Cursor and any AI agent</h1>

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-cloudmail-hq-email-mcp-server-6041891c/badge.svg)](https://www.tensorblock.co/mcp/servers/github-cloudmail-hq-email-mcp-server-6041891c)

<p align="center">
  <strong>An email MCP server for your own domain. Let Claude, Cursor, VS Code, Kiro, Windsurf, Codex or your own agent read, search, draft, send, reply, forward and schedule email, with every send waiting for your approval.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@cloudmail/email-mcp-server"><img src="https://img.shields.io/npm/v/@cloudmail/email-mcp-server?label=npm" alt="npm version" /></a>
  <a href="https://pypi.org/project/cloudmail-mcp/"><img src="https://img.shields.io/pypi/v/cloudmail-mcp?label=pypi" alt="PyPI version" /></a>
  <a href="https://registry.modelcontextprotocol.io/v0/servers?search=io.github.cloudmail-hq/email-mcp-server"><img src="https://img.shields.io/badge/MCP%20Registry-io.github.cloudmail--hq%2Femail--mcp--server-blue" alt="Official MCP Registry" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License" /></a>
  <a href="https://glama.ai/mcp/servers/cloudmail-hq/email-mcp-server"><img src="https://glama.ai/mcp/servers/cloudmail-hq/email-mcp-server/badges/score.svg" alt="cloudmail email MCP server on Glama" /></a>
</p>

<p align="center">
  <a href="https://trycloudmail.com">Website</a> •
  <a href="https://demo.trycloudmail.com">Live demo</a> •
  <a href="#quick-start">Quick start</a> •
  <a href="#tools">Tools</a> •
  <a href="#example-prompts">Example prompts</a> •
  <a href="https://trycloudmail.com/agents">Email for AI agents</a> •
  <a href="https://trycloudmail.com/pricing">Pricing</a>
</p>

---

[cloudmail](https://trycloudmail.com) is an agent-first mailbox that runs on your own Cloudflare account: multi-domain email, an AI assistant, agent inboxes, a CLI, SDKs and this **email MCP server**. Connect it once and your AI assistant can work your inbox the way you would: find the message, summarise the thread, draft the reply, and send it when you say so.

- **Send and receive email** on your own domain (`you@yourcompany.com`), not a shared sandbox address.
- **Sends wait for you.** By default a send comes back as `pending_approval` and you approve it in the app. No tool can approve its own send.
- **Email is treated as untrusted.** Message bodies come back marked as third-party data, so a prompt-injection email can't take over your agent.
- **Nothing is deleted for good.** Delete tools move mail to Trash, and no tool empties it.
- **Per-agent inboxes.** Give an agent its own address, token, send rules and expiry with `create_agent_inbox`.
- **Works everywhere:** Claude Desktop, Claude Code, claude.ai connectors, Cursor, VS Code (Copilot agent mode), Windsurf, Kiro, Cline, Zed, Continue, Codex, Gemini CLI, Goose, LM Studio and any MCP client over stdio or Streamable HTTP.

No cloudmail yet? It deploys to your Cloudflare account in a few minutes and is free for 7 days, then a one-time licence ($9 Solo, $29 Unlimited, no per-seat fee). [Deploy cloudmail](https://trycloudmail.com) or [try the live demo](https://demo.trycloudmail.com).

## Quick start

You need two things from your cloudmail deployment:

1. **Its address**, for example `https://mail.example.com`.
2. **An API token** (`ttk_...`) from **Settings → Account & security → API tokens**. For a bot, create a dedicated user or an [agent inbox](https://trycloudmail.com/features/agent-inboxes) and give it only the mailboxes it needs.

### Option 1: remote MCP with OAuth (no token, no install)

Every cloudmail deployment serves MCP at `https://<your-domain>/mcp`. Clients that support OAuth open your browser and you approve them.

```bash
# Claude Code
claude mcp add --transport http cloudmail https://mail.example.com/mcp
```

- **Claude Desktop / claude.ai:** Settings → Connectors → Add custom connector → `https://mail.example.com/mcp`
- **ChatGPT (developer mode) and other apps that take a custom MCP URL:** add the same address as a connector.

### Option 2: local MCP via npm (`npx`)

Works with every client that runs a command, including ones without OAuth support.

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

Put that block in:

| Client | Config file |
| --- | --- |
| Claude Desktop | `claude_desktop_config.json` (Settings → Developer → Edit Config) |
| Cursor | `~/.cursor/mcp.json` or `.cursor/mcp.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Kiro | `~/.kiro/settings/mcp.json` or `.kiro/settings/mcp.json` |
| Cline / Roo Code | MCP Servers → Configure → `cline_mcp_settings.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| LM Studio | Program → Install → Edit `mcp.json` |

**Claude Code:**

```bash
claude mcp add cloudmail --env CLOUDMAIL_URL=https://mail.example.com --env CLOUDMAIL_TOKEN=ttk_... -- npx -y @cloudmail/email-mcp-server
```

**VS Code** (`.vscode/mcp.json`, prompts for the token once and stores it securely):

```json
{
  "inputs": [
    { "type": "promptString", "id": "cloudmail-token", "description": "cloudmail API token", "password": true }
  ],
  "servers": {
    "cloudmail": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@cloudmail/email-mcp-server"],
      "env": { "CLOUDMAIL_URL": "https://mail.example.com", "CLOUDMAIL_TOKEN": "${input:cloudmail-token}" }
    }
  }
}
```

**Codex CLI** (`~/.codex/config.toml`):

```toml
[mcp_servers.cloudmail]
command = "npx"
args = ["-y", "@cloudmail/email-mcp-server"]
env = { CLOUDMAIL_URL = "https://mail.example.com", CLOUDMAIL_TOKEN = "ttk_..." }
```

**Zed** (`settings.json`):

```json
{
  "context_servers": {
    "cloudmail": {
      "command": "npx",
      "args": ["-y", "@cloudmail/email-mcp-server"],
      "env": { "CLOUDMAIL_URL": "https://mail.example.com", "CLOUDMAIL_TOKEN": "ttk_..." }
    }
  }
}
```

### Option 3: local MCP via Python (`uvx` / `pip`)

```json
{
  "mcpServers": {
    "cloudmail": {
      "command": "uvx",
      "args": ["cloudmail-mcp"],
      "env": { "CLOUDMAIL_URL": "https://mail.example.com", "CLOUDMAIL_TOKEN": "ttk_..." }
    }
  }
}
```

Or `pip install cloudmail-mcp` and use `"command": "cloudmail-mcp"`. Both packages have no dependencies beyond Node 18+ or Python 3.9+.

### Option 4: remote MCP with a token header

For clients that take a URL and headers but don't do OAuth:

```json
{
  "mcpServers": {
    "cloudmail": {
      "type": "http",
      "url": "https://mail.example.com/mcp",
      "headers": { "Authorization": "Bearer ttk_..." }
    }
  }
}
```

### Check it works

Ask your assistant: *"List my cloudmail mailboxes."* It should call `list_mailboxes` and show the addresses you can use. Without `CLOUDMAIL_URL` and `CLOUDMAIL_TOKEN` the server still starts and lists its tools, and each tool call tells you what to set.

## How sending works

Agents can draft freely. Sending is gated:

- **`approve` mode (default):** `send_email`, `send_reply`, `forward_email`, `schedule_send`, `send_template` and `enroll_in_sequence` return `{"status":"pending_approval","approval_url":"…"}`. You see the exact message in cloudmail and approve or reject it. The agent can check the outcome with `get_pending_send` or change the message with `revise_pending_send`.
- **`draft_only` mode:** sends are refused; the agent leaves drafts for you.
- **`auto` mode:** the mailbox is set to auto **and** the token carries `mail:send:auto`, or the recipient is on the mailbox's allowlist. Use this for a trusted agent inbox.

Every tool carries MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) so clients can ask before acting, and send tools accept an `idempotency_key` so a retry never sends twice. More in [send approval](https://trycloudmail.com/features/agent-send-approval).

## Tools

The server exposes the full cloudmail mailbox. Each tool checks the same permission as the app: a `viewer` can read but not send, and a session only sees the mailboxes its user can use.

### Read and search mail

| Tool | What it does |
| --- | --- |
| `list_mailboxes` | List the mailboxes this session may use |
| `get_mailbox_summary` | Snapshot of a mailbox in one call: unread counts per folder, how many inbox conversations need a reply, pending scheduled sends, snoozed… |
| `get_daily_brief` | Morning brief across the mailboxes this session may read (or one): new mail since the previous brief time grouped by importance (with AI… |
| `list_emails` | List messages in a folder, newest first |
| `get_email` | Read one message: headers, plain-text body (body_text), and attachment metadata |
| `get_thread` | Read a whole conversation, oldest first, as plain text, with the stored AI summary when there is one (null otherwise; get_thread_summary… |
| `get_thread_summary` | The AI summary of a conversation: one line and a few bullets, with stale=true when newer messages arrived |
| `search_emails` | Full-text search |
| `semantic_search` | Search by meaning across mailboxes: full-text and semantic (vector) results merged by rank |
| `ask_inbox` | Answer a question from the mail this session can read, with citations ("When is my flight?", "What did Acme say about pricing?") |
| `list_attachments` | List a message's attachments: id, filename, type, size |
| `get_attachment` | Read an attachment |

### Send, reply, forward and schedule

| Tool | What it does |
| --- | --- |
| `send_email` | Send a new email now (not a reply) |
| `send_reply` | Send a reply now, threaded under the original with it quoted below |
| `forward_email` | Forward a message now, with an optional note above it and its attachments where they fit the 5 MiB limit (oversized ones are named instead) |
| `schedule_send` | Queue an email for later delivery (up to 90 days) |
| `list_scheduled` | List queued sends, soonest first |
| `cancel_scheduled` | Cancel a pending scheduled send |
| `send_template` | Render a saved template with variables and send it now as bulk mail: it gets an unsubscribe link, and any suppressed recipient… |
| `list_pending_sends` | List sends held for the user's approval in a mailbox, newest first, with status (pending, sending, sent, sent_unconfirmed, rejected,… |
| `get_pending_send` | One held send in detail: status, recipients, subject, the message text that approval would send (body_text), revision, rejection_note or… |
| `revise_pending_send` | Change a message you sent that is waiting for the user's approval (status pending_approval) |
| `check_suppressions` | Before sending, check which addresses the suppression list blocks for mail from mailboxId |
| `list_suppressions` | Admin only (token needs mailboxes:manage) |

### Drafts

| Tool | What it does |
| --- | --- |
| `draft_reply` | Draft a reply and save it to Drafts |
| `create_draft` | Create a new draft in Drafts, optionally attached to a thread |
| `update_draft` | Replace fields of an existing draft |

### Organise the inbox

| Tool | What it does |
| --- | --- |
| `list_folders` | List folders with unread counts |
| `create_folder` | Create a custom folder |
| `move_email` | Move an email to a folder |
| `archive_email` | Move an email to Archive: out of the inbox, still searchable |
| `trash_email` | Move an email to Trash |
| `delete_email` | Move an email to Trash, from where restore_email brings it back |
| `restore_email` | Take an email out of Trash and put it back in the folder it came from (inbox if that folder is gone) |
| `mark_not_spam` | Move a message from Spam to the inbox, unblock its sender, and allowlist them so future mail is not filtered |
| `star_email` | Star or unstar a message |
| `mark_email_read` | Mark an email as read or unread |
| `snooze_email` | Hide a message until a time, then return it to its folder as unread |
| `unsnooze_email` | Bring a snoozed message back now |
| `bulk_update` | Apply one action to up to 100 messages in one call |
| `list_labels` | List labels with their ids and colours |
| `create_label` | Create a label |
| `apply_label` | Add a label to a message |
| `remove_label` | Remove a label from a message |
| `set_priority` | Set a message's priority to high or low, or clear it with none |
| `list_label_prompts` | AI triage setup: every label with its prompt (a label with a prompt is applied automatically to new mail), whether it auto-archives or… |
| `set_label_prompt` | Make a label an auto-label by giving it a short prompt (e.g |
| `list_screener` | First-time senders waiting in the Screener (when the mailbox has screener: unknown_only), one row per sender with message count, latest… |
| `screen_sender` | Yes or No for a screened sender |

### Follow-ups, people and rules

| Tool | What it does |
| --- | --- |
| `list_awaiting_reply` | Sent mail still waiting on a reply: follow-up reminders that have fired (the thread is back in the inbox with the Follow up label)… |
| `set_followup` | Remind me if no reply: if nobody else writes into this sent message's thread by the time given, the thread comes back to the inbox… |
| `list_people` | List correspondents, one row per person merged across every mailbox this session can read (or just mailboxId), most recent first |
| `get_person_history` | Everything exchanged with one person (sent and received, Trash and Spam excluded), newest first, across readable mailboxes |
| `list_rules` | List inbound filter rules in the order they run |
| `create_rule` | Create an inbound filter rule, appended after existing rules |

### Templates, signatures and sequences

| Tool | What it does |
| --- | --- |
| `list_templates` | List saved email templates with the {{variables}} each one needs |
| `create_template` | Create a saved template that every mailbox can send with send_template |
| `update_template` | Change a saved template's name, subject or body |
| `list_signatures` | List the mailbox's signatures as plain text, default first |
| `create_signature` | Add a signature to the mailbox (part of its outgoing identity, so it needs manageSettings) |
| `list_sequences` | List drip sequences (shared across mailboxes): id, name, and each step's template and delay in hours after the previous step |
| `enroll_in_sequence` | Enroll one person in a sequence, sending every step from mailboxId on the sequence's schedule |

### Agent inboxes, domains and webhooks

| Tool | What it does |
| --- | --- |
| `create_agent_inbox` | Admin only (token needs mailboxes:manage) |
| `list_agent_inboxes` | Admin only (token needs mailboxes:manage) |
| `delete_agent_inbox` | Admin only (token needs mailboxes:manage) |
| `list_products` | List the products (brands) this deployment sends as: each groups one or more domains and aliases and carries a display name, accent… |
| `list_domains` | Admin only |
| `get_domain_status` | Admin only |
| `list_webhooks` | List outbound webhook endpoints you can manage, with each one's recent deliveries (status code, error, attempt) |
| `test_webhook` | Send a sample signed event to one webhook endpoint now and report whether it answered 2xx |
| `get_analytics` | Delivery and engagement for mail this mailbox sent in the last N days: sent, delivered, bounced, failed, complaints, top error causes,… |
| `get_usage` | Admin only (token needs admin) |
| `list_imports` | Mail imports into this mailbox (mbox, eml or IMAP), newest first: status, progress, imported/duplicate/failed counts and the last error |
Prompts: `triage_inbox` (summarise, archive the noise, flag what needs a reply, draft replies for approval) and `catch_up_with_person` (history with one correspondent and the next step).

## Example prompts

**Inbox triage**
- "Give me my daily brief for hello@mycompany.com."
- "Triage my inbox: archive newsletters, star anything from customers, and draft replies to the ones that need an answer."
- "What's waiting on a reply from me for more than three days?"

**Search and answer**
- "When is my flight to Berlin? Check my email."
- "Find the last invoice from Acme and tell me the total and due date."
- "Summarise the thread with Priya about the Q3 contract."

**Write and send**
- "Draft a polite reply to the latest email from Sam declining the meeting, and send it once I approve."
- "Forward the signed contract to legal@mycompany.com with a one-line note."
- "Schedule a follow-up to everyone who hasn't replied to my proposal, for Monday 9am."

**Agents and automation**
- "Create an agent inbox called invoices@mycompany.com for invoice triage, approve mode, expiring in 30 days."
- "Set up a rule: mail from billing@stripe.com gets the label Finance and skips the inbox."
- "Which of my domains still have DNS problems?"

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `CLOUDMAIL_URL` | Yes | Your cloudmail deployment, for example `https://mail.example.com` (`CLOUDMAIL_BASE_URL`, as used by the cloudmail CLI, also works) |
| `CLOUDMAIL_TOKEN` | Yes | API token (`ttk_...`) from Settings → Account & security → API tokens |
| `CLOUDMAIL_DEBUG` | No | `1` logs each request and its status to stderr |

`--url https://mail.example.com` on the command line overrides `CLOUDMAIL_URL`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Tool calls say "cloudmail is not connected yet" | Set both `CLOUDMAIL_URL` and `CLOUDMAIL_TOKEN` in the client's `env` block and restart the client. |
| `invalid_token` / 401 | The token was revoked or expired. Create a new one in Settings → Account & security → API tokens. |
| 403 or "missing capability" | The token's user lacks that permission in the mailbox (for example a viewer trying to send). Change the role or the token's scopes. |
| 404 | `CLOUDMAIL_URL` is not a cloudmail deployment. Use the address you open cloudmail at. |
| A send "did nothing" | It is waiting in **Pending approval**. Approve it in cloudmail, or set the mailbox to `auto` for a trusted agent. |
| `npx` not found in Claude Desktop | Use the full path to `npx` (`which npx`) as `command`. |

## Try it on Glama

Browse the tools, see the quality score and test the server in the MCP Inspector on [Glama](https://glama.ai/mcp/servers/cloudmail-hq/email-mcp-server).

[![cloudmail email MCP server](https://glama.ai/mcp/servers/cloudmail-hq/email-mcp-server/badges/card.svg)](https://glama.ai/mcp/servers/cloudmail-hq/email-mcp-server)

## Other ways to connect

- **CLI:** `cloudmail mail list`, `cloudmail mail send`, approvals and agent inboxes from the terminal ([docs](https://github.com/cloudmail-hq/cloudmail#cli)).
- **Agent Skill** for Claude Code, Codex and Cursor: [cloudmail-hq/skills](https://github.com/cloudmail-hq/skills).
- **SDKs:** [`@cloudmail/sdk`](https://www.npmjs.com/package/@cloudmail/sdk) (TypeScript) and [`cloudmail`](https://pypi.org/project/cloudmail/) (Python).
- **REST API** with OpenAPI 3.1 and webhooks: [email API](https://trycloudmail.com/features/email-api).

## Links

- Website: https://trycloudmail.com
- Email MCP server: https://trycloudmail.com/features/email-mcp-server
- Email for AI agents: https://trycloudmail.com/agents
- Agent inboxes: https://trycloudmail.com/features/agent-inboxes
- Live demo: https://demo.trycloudmail.com
- Pricing: https://trycloudmail.com/pricing
- Gmail "Send mail as" alternative: https://trycloudmail.com/gmail-send-as-alternative
- cloudmail on GitHub: https://github.com/cloudmail-hq/cloudmail
- Video: https://youtu.be/X7BcVZdHAk8

## Security

Report a vulnerability through [GitHub's private reporting](https://github.com/cloudmail-hq/email-mcp-server/security/advisories/new). See [SECURITY.md](./SECURITY.md).

## License

This MCP server is [MIT](./LICENSE). cloudmail itself is fair source under the [Fair Core License](https://github.com/cloudmail-hq/cloudmail/blob/main/LICENSE).
