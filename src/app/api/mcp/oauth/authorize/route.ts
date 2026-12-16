import { NextResponse } from "next/server";
import { getD1 } from "@/lib/d1";
import { getServerUser, hashToken, randomToken } from "@/lib/auth-cf";
export const dynamic = "force-dynamic";

const ISSUER = "https://examarchive.dev";

interface AuthParams {
  clientId: string;
  clientName: string;
  redirectUri: string;
  challenge: string;
  state: string;
}
async function validate(p: URLSearchParams): Promise<AuthParams | null> {
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const challenge = p.get("code_challenge") ?? "";
  if (
    p.get("response_type") !== "code" ||
    p.get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_\-]{10,80}$/.test(clientId) ||
    !/^[A-Za-z0-9_\-]{43,128}$/.test(challenge) ||
    redirectUri.length > 300
  )
    return null;
  const db = await getD1();
  const client = await db
    .prepare(
      "SELECT redirect_uris, client_name FROM mcp_oauth_clients WHERE client_id = ? LIMIT 1",
    )
    .bind(clientId)
    .first<{ redirect_uris: string; client_name: string | null }>();
  if (!client) return null;
  let uris: string[] = [];
  try {
    uris = JSON.parse(client.redirect_uris);
  } catch {
    return null;
  }
  if (!uris.includes(redirectUri)) return null;
  return {
    clientId,
    clientName: (client.client_name || "AI assistant").slice(0, 80),
    redirectUri,
    challenge,
    state: p.get("state") ?? "",
  };
}

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "";
  const shown = local.slice(0, 2);
  return `${shown}${"*".repeat(Math.max(3, local.length - 2))}@${domain}`;
}

const ICONS = {
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  download:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
};

function consentHtml(opts: {
  clientName: string;
  accountName: string;
  accountEmail: string;
  hidden: string;
}): string {
  const scopes: Array<[string, string, string]> = [
    [ICONS.book, "Syllabus", "Units for one requested paper code"],
    [ICONS.help, "Questions", "Question text for one requested paper"],
    [ICONS.link, "Related questions", "Related questions for that paper"],
    [ICONS.download, "One-time PDF link", "Works once, expires in 10 minutes"],
  ];
  const scopeRows = scopes
    .map(
      ([icon, title, desc]) =>
        `<li><span class="scope-icon">${icon}</span><span><strong>${title}</strong><small>${desc}</small></span></li>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Connect ExamArchive</title>
<link rel="icon" href="/branding/logo-128.png">
<style>
  :root{color-scheme:light dark;--brand:#047857;--brand-dark:#065f46;--brand-soft:#ecfdf5;--bg:#f9fafb;--surface:#fff;--text:#111827;--muted:#6b7280;--border:#e5e7eb}
  @media (prefers-color-scheme:dark){:root{--brand:#34d399;--brand-dark:#10b981;--brand-soft:#064e3b;--bg:#030712;--surface:#111827;--text:#f9fafb;--muted:#9ca3af;--border:#374151}}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px 16px;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .card{width:100%;max-width:440px;background:var(--surface);border:1px solid var(--border);border-radius:8px;box-shadow:0 4px 20px rgba(17,24,39,.08);padding:32px 28px}
  .brand{display:flex;align-items:center;gap:12px;margin-bottom:22px}
  .brand img{width:48px;height:48px;border-radius:8px}
  .brand strong{font-size:19px;letter-spacing:-.01em}
  .brand small{display:block;color:var(--muted);font-size:13px;margin-top:2px}
  h1{font-size:21px;line-height:1.3;margin:0 0 8px}
  .sub{color:var(--muted);font-size:14.5px;line-height:1.55;margin:0 0 18px}
  .account{display:flex;align-items:center;gap:12px;border:1px solid var(--border);border-radius:8px;padding:12px 14px;margin-bottom:18px}
  .avatar{width:38px;height:38px;flex:0 0 38px;border-radius:50%;background:var(--brand-soft);color:var(--brand);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}
  .account strong{display:block;font-size:14.5px}
  .account small{color:var(--muted);font-size:13px}
  .scope-title{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:0 0 10px}
  ul{list-style:none;margin:0 0 18px;padding:0;display:grid;gap:12px}
  li{display:flex;gap:12px;align-items:flex-start}
  .scope-icon{width:34px;height:34px;flex:0 0 34px;border-radius:8px;background:var(--brand-soft);color:var(--brand);display:flex;align-items:center;justify-content:center}
  .scope-icon svg{width:18px;height:18px}
  li strong{display:block;font-size:14.5px}
  li small{color:var(--muted);font-size:13px;line-height:1.45}
  .limits{display:flex;align-items:center;gap:10px;background:var(--brand-soft);color:var(--text);border-radius:8px;padding:12px 14px;font-size:13.5px;line-height:1.5;margin-bottom:22px}
  .limits svg{width:18px;height:18px;flex:0 0 18px;color:var(--brand)}
  .actions{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  button{font:inherit;font-size:15.5px;font-weight:600;padding:13px 16px;border-radius:8px;cursor:pointer;min-height:50px}
  .allow{background:var(--brand);border:1px solid var(--brand);color:#fff}
  .allow:hover{background:var(--brand-dark)}
  @media (prefers-color-scheme:dark){.allow{color:#022c22}}
  .deny{background:transparent;border:1px solid var(--border);color:var(--text)}
  .deny:hover{border-color:var(--muted)}
  .foot{margin:18px 0 0;text-align:center;color:var(--muted);font-size:12.5px;line-height:1.55}
  .foot a{color:var(--brand)}
  @media (max-width:380px){.card{padding:26px 20px}.actions{grid-template-columns:1fr}}
</style>
</head>
<body>
<main class="card">
  <div class="brand">
    <img src="/branding/logo-128.png" alt="ExamArchive logo" width="48" height="48">
    <div><strong>ExamArchive</strong><small>Free papers &amp; syllabi archive</small></div>
  </div>
  <h1>Connect ${esc(opts.clientName)} to your ExamArchive account?</h1>
  <p class="sub">Your AI assistant will be able to fetch only what you ask for, one paper at a time. It cannot browse the database or see your personal data.</p>
  <div class="account">
    <span class="avatar" aria-hidden="true">${esc((opts.accountName || "E").trim().charAt(0).toUpperCase() || "E")}</span>
    <span><strong>${esc(opts.accountName || "ExamArchive account")}</strong><small>${esc(opts.accountEmail)}</small></span>
  </div>
  <p class="scope-title">It can fetch</p>
  <ul>${scopeRows}</ul>
  <div class="limits">${ICONS.shield}<span><strong>Limit: 5 requests/minute, 100 requests/day.</strong><br>No personal data is shared.</span></div>
  <form method="POST">
    ${opts.hidden}
    <div class="actions">
      <button class="deny" type="submit" name="decision" value="deny">Deny</button>
      <button class="allow" type="submit" name="decision" value="allow">Allow</button>
    </div>
  </form>
  <p class="foot">You can revoke access anytime from your <a href="/profile">profile</a>.<br><a href="/developers.md">Connector documentation</a></p>
</main>
</body>
</html>`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = await validate(url.searchParams).catch(() => null);
  if (!params)
    return new Response("Invalid authorization request.", { status: 400 });
  const user = await getServerUser();
  if (!user) {
    const back = `${url.pathname}?${url.searchParams.toString()}`;
    // Login page (Google button + reviewer demo link), preserving the
    // authorize URL so consent resumes after sign-in either way.
    return NextResponse.redirect(
      new URL(`/login?redirect=${encodeURIComponent(back)}`, url.origin),
      303,
    );
  }
  const hidden = [...url.searchParams.entries()]
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  return new Response(
    consentHtml({
      clientName: params.clientName,
      accountName: user.name || user.username || "",
      accountEmail: maskEmail(user.email || ""),
      hidden,
    }),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

export async function POST(request: Request) {
  const form = await request.formData();
  const p = new URLSearchParams();
  for (const [k, v] of form.entries()) if (typeof v === "string") p.set(k, v);
  const params = await validate(p).catch(() => null);
  const user = await getServerUser();
  if (!params || !user)
    return new Response("Invalid authorization request.", { status: 400 });

  const dest = new URL(params.redirectUri);
  if (params.state) dest.searchParams.set("state", params.state);
  dest.searchParams.set("iss", ISSUER);

  if (p.get("decision") !== "allow") {
    dest.searchParams.set("error", "access_denied");
    dest.searchParams.set(
      "error_description",
      "The user denied the authorization request.",
    );
    // 303: browser must GET the client callback. A 307 would re-POST
    // this consent form to ChatGPT, which answers "Bad Request".
    return NextResponse.redirect(dest, 303);
  }

  const code = randomToken();
  const db = await getD1();
  await db
    .prepare(
      "INSERT INTO mcp_oauth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(
      await hashToken(code),
      user.id,
      params.clientId,
      params.redirectUri,
      params.challenge,
      Date.now() + 5 * 60000,
    )
    .run();
  dest.searchParams.set("code", code);
  return NextResponse.redirect(dest, 303);
}
