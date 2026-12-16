# ExamArchive MCP connector (restricted)

Endpoint: `POST https://examarchive.dev/mcp` (Streamable HTTP, JSON-RPC).
Auth required for every tool. ChatGPT: OAuth 2.1 (dynamic registration,
PKCE S256, Google sign-in consent at `/api/mcp/oauth/authorize`).
Other clients: profile API key as `Authorization: Bearer ea_mcp_...`
(hash-only in D1, 90-day expiry, revocable, max 3).

Tools (only the requested paper; no search/browse/bulk):
- `get_syllabus(paper_code)`
- `get_questions(paper_code, year)`
- `get_related_questions(paper_code, year)` (max 10)
- `download_paper(paper_code, year)` (one-time link, 10-min expiry,
  first download burns the token)

Limits: 1 request/minute + 10 requests/day per account (IST day),
all tools combined, D1-enforced. Per-IP abuse cap. No personal data
in outputs. Migration 0029. Public docs: /developers.
