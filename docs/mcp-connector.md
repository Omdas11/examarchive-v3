# ExamArchive MCP connector (restricted)

Endpoint: `POST https://examarchive.dev/mcp` (Streamable HTTP, JSON-RPC).
Auth required for every tool. ChatGPT: OAuth 2.1 only (dynamic
registration, PKCE S256, Google sign-in consent at
`/api/mcp/oauth/authorize`) — ChatGPT has no API-key/linking-code
storage and cannot persist a token from a tool result, so never tell
users to paste keys/codes into ChatGPT chat. Other clients: profile
API key as `Authorization: Bearer ea_mcp_...` (hash-only in D1,
90-day expiry, revocable, max 3), or a one-time linking code
(profile-generated, 10-min, single-use, hashed, 5 wrong
attempts/10 min per hashed IP, audit-logged in `mcp_link_audit`)
redeemed device-style at `POST /api/mcp/link/redeem`, which returns
a 90-day bearer token stored hashed in `mcp_api_keys` as
'Linked client' (migration 0030).

Tools (only the requested paper; no search/browse/bulk):
- `get_syllabus(paper_code)`
- `get_questions(paper_code, year)`
- `get_related_questions(paper_code, year)` (max 10)
- `download_paper(paper_code, year)` (one-time link, 10-min expiry,
  first download burns the token)

Limits: 1 request/minute + 10 requests/day per account (IST day),
all tools combined, D1-enforced — one call at a time, wait 60s
between calls. Per-IP abuse cap. No personal data in outputs.
Migrations 0029 + 0030. Public docs: single source
`src/lib/developers-md.ts`, served raw at `/developers.md`
(text/markdown) and rendered at `/developers`.
