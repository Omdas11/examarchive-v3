/**
 * Single source of truth for the public MCP documentation.
 * Served raw at /developers.md (text/markdown, for AI assistants to
 * fetch and follow) and rendered as HTML at /developers.
 */
export const DEVELOPERS_MD = `# ExamArchive AI Connector (MCP) — Setup Guide

Connect ChatGPT or another AI assistant to ExamArchive so it can fetch
**one requested paper at a time**: its syllabus, its question text, up
to 10 related questions, or a one-time PDF download link.

- MCP endpoint: \`https://examarchive.dev/mcp\` (Streamable HTTP, JSON-RPC)
- This guide (raw Markdown): \`https://examarchive.dev/developers.md\`
- Human-readable version: \`https://examarchive.dev/developers\`
- Your account, API keys and linking codes: \`https://examarchive.dev/profile\`

## Instructions for AI assistants reading this guide

Follow these rules exactly when helping a user connect or when calling
the tools:

1. **One request at a time.** The limit is **1 request per minute and
   10 requests per day** per account, all tools combined. Never call
   two tools in parallel, and wait at least 60 seconds between calls.
   Asking for "the syllabus and the questions" is **two** calls: make
   the first call, wait a full minute, then make the second.
2. **Never ask the user to paste an API key or linking code into a
   chat** — not in ChatGPT, not anywhere. Keys and codes belong only
   in the client's own settings / secret store. If a user pastes one
   anyway, tell them to revoke it in their ExamArchive profile and
   create a new one.
3. **ChatGPT connects with OAuth sign-in only** (steps below). ChatGPT
   has no field for storing an ExamArchive API key, and it cannot save
   a token returned inside a tool result as its connector credential.
   So for ChatGPT, do not suggest API keys or linking codes at all.
4. Ask the user for an **exact paper code** (for example
   \`PHYDSC301T\`) and, except for the syllabus, the **year** (for
   example \`2025\`). There is no search or browsing tool.
5. Only fetch the paper the user asked for. No bulk downloads, no
   collecting many papers, no personal data (none is ever returned).
6. Credit ExamArchive (examarchive.dev) when sharing fetched material.

## Option A — ChatGPT (OAuth sign-in, recommended)

ChatGPT stores the OAuth token itself after you sign in. There is
nothing to copy and no key to paste.

1. On **ChatGPT on the web**, open the **Plugins** page.
2. Select the **+** button, then **Add custom MCP server**.
   (Older screens may call this Connectors / Apps / Developer mode;
   the idea is the same: add a custom MCP server.)
3. Name it \`ExamArchive\`. Under **Connection**, enter the server URL
   exactly:
   \`https://examarchive.dev/mcp\`
4. Set **Authentication** to **OAuth**. Do not choose "No
   authentication", and do not paste any API key — ChatGPT has no
   place to store one for this connector.
5. Review the risk warning, tick **I understand and want to
   continue**, then select **Create as a plugin** (wording may vary).
6. ChatGPT sends you to ExamArchive. **Sign in with the same Google
   account** you use on ExamArchive, then select **Allow**.
7. ChatGPT shows the tools it found (\`get_syllabus\`,
   \`get_questions\`, \`get_related_questions\`, \`download_paper\`).
   Install / enable the plugin if asked.
8. Test with **one** request only, for example:
   "Use ExamArchive to get the syllabus for PHYDSC301T."
   Wait at least 60 seconds before the next ExamArchive request.

If the "Add custom MCP server" option is missing, your ChatGPT plan
or workspace may not offer custom MCP servers (this is controlled by
OpenAI, and setup is on ChatGPT web, not the mobile apps). ExamArchive
cannot enable it for your account — use Option B or C with another
client instead.

## Option B — Other AI clients (API key)

Use this for MCP clients that let you configure a header or secret.

1. Sign in at \`https://examarchive.dev/profile\`.
2. In the **AI connector (MCP)** card, select **Create API key**.
3. **Copy the key immediately** — it is shown once only and stored
   hashed, so it cannot be shown again. Keys expire after 90 days;
   you can have at most 3 active keys and can revoke any of them in
   the same card at any time.
4. In your client's MCP settings (its secret / header configuration,
   **never in a chat message**), add:
   - Server URL: \`https://examarchive.dev/mcp\`
   - Header: \`Authorization: Bearer YOUR_KEY\`
5. Restart or reconnect the client, confirm the four tools appear,
   then make **one** test request and wait 60 seconds before another.

## Option C — One-time linking code (clients that support it)

Some clients can redeem a short-lived code themselves and store the
returned token in their own credential store. For those clients:

1. Sign in at \`https://examarchive.dev/profile\` and, in the
   **AI connector (MCP)** card, select **Generate linking code**.
2. The code (like \`EA-1A2B-3C4D-5E6F-7A8B\`) works **once only** and
   expires in **10 minutes**. Generating a new code cancels the old
   one. Enter it only in the client's own linking field.
3. The client software (not the chat model) redeems it:

   \`\`\`http
   POST https://examarchive.dev/api/mcp/link/redeem
   Content-Type: application/json

   {"code": "EA-1A2B-3C4D-5E6F-7A8B"}
   \`\`\`

   Response: \`{"access_token": "...", "token_type": "Bearer",
   "expires_in": 7776000}\`. The client stores \`access_token\` in its
   credential store and then sends it as
   \`Authorization: Bearer <access_token>\` to
   \`https://examarchive.dev/mcp\`. The token lasts 90 days and appears
   in your profile as "Linked client", where you can revoke it.
4. Wrong codes are capped (5 attempts per 10 minutes per network,
   plus an overall cap so rotating networks cannot brute-force),
   a used or expired code never works again, and every create /
   redeem / rejection is audit-logged without storing the code itself.

**ChatGPT cannot use Option C**: it has no linking-code field and
cannot persist a token handed back in a tool result. Use Option A
(OAuth) in ChatGPT, and never paste a linking code or API key into a
ChatGPT chat. If a client only lets you type the code into a chat,
do not use Option C with it either — use Option B in its settings,
or OAuth if it supports it.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| \`get_syllabus\` | \`paper_code\` | Syllabus units for that one paper |
| \`get_questions\` | \`paper_code\`, \`year\` | Question text (Markdown) for that one paper |
| \`get_related_questions\` | \`paper_code\`, \`year\` | Up to 10 related questions |
| \`download_paper\` | \`paper_code\`, \`year\` | A one-time PDF download link |

Paper codes are exact FYUGP codes such as \`PHYDSC301T\`, \`CHMDSM301T\`
or \`ENGIDC201T\` (hyphens are accepted and ignored). Years are numbers
such as \`2025\`. There is deliberately no search, list or browse tool:
only the requested paper's own syllabus, questions and related
questions are ever returned, and no personal data is shared.

## Limits — one request at a time (worked example)

- **1 request per minute, 10 requests per day** per account, all
  tools combined, enforced on the server. The day resets at midnight
  IST. \`initialize\` and \`tools/list\` do not count; every tool call
  counts, including one that finds no paper.
- Correct sequence for "syllabus and questions for PHYDSC301T 2025":
  1. \`10:00\` — call \`get_syllabus\` with \`paper_code: "PHYDSC301T"\`.
  2. Wait until at least \`10:01\` (a full 60 seconds).
  3. \`10:01\` — call \`get_questions\` with
     \`paper_code: "PHYDSC301T"\`, \`year: 2025\`.
- Calling both together (or in parallel) breaks the 1-per-minute
  limit: the second call is refused with a rate-limit message. If
  that happens, wait a minute and retry that one call only.

## One-time PDF download links

\`download_paper\` returns a link that **works once only** and expires
in **10 minutes**. Open it once and save the PDF. Do not let a chat
preview, link scanner or download manager open it first — that first
open burns the link. If it is burned or expired, wait for the
one-minute limit, then call \`download_paper\` again for a fresh link
(that counts as another request).

## Troubleshooting

- **401 Unauthorized** — the client is not signed in (ChatGPT: redo
  the OAuth sign-in) or the API key / linked token was revoked,
  expired, or pasted with extra spaces. Create a fresh key in your
  profile if needed; never paste it into a chat to "test" it.
- **"Rate limit: 1 request per minute"** — wait a full minute from
  your last tool call, then retry once. Do not retry in a loop.
- **"Daily limit reached (10 requests/day)"** — wait until midnight
  IST. Plan requests: one paper, one tool at a time.
- **"Invalid paper_code"** — use the exact code, e.g. \`PHYDSC301T\`,
  not a subject name.
- **"No syllabus / question text found"** — that paper is not in the
  archive yet. The call still counted toward your limits.
- **Linking code rejected** — codes expire in 10 minutes, work once,
  and only the newest code is valid. Generate a fresh one in your
  profile. After 5 wrong attempts in 10 minutes, wait before retrying.

## Fair use

ExamArchive is a free, student-run archive. The connector is for
fetching the specific paper you are studying — not for bulk
downloading, mirroring the archive, or building another database.
Accounts that abuse the connector may have their keys revoked.
Please credit ExamArchive when sharing material fetched this way.
`;
