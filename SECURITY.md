# Security

Report a vulnerability privately through GitHub: https://github.com/cloudmail-hq/email-mcp-server/security/advisories/new

This server stores no mail and no credentials. It talks to the cloudmail deployment in `CLOUDMAIL_URL` over HTTPS, signed in with the token in `CLOUDMAIL_TOKEN`. Keep the token in your client's secret store where it has one, give it only the scopes and mailboxes the agent needs, and revoke it under Settings → Account & security → API tokens when you stop using it.
