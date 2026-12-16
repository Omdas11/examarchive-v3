import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

// OpenAI plugin domain verification: portal gives a challenge token;
// store it in KV under this key (no redeploy needed) and this route
// serves it as plain text, exactly as OpenAI requires.
const KV_KEY = "openai-apps-challenge-token";

export async function GET() {
  let token = "";
  try {
    const { env } = await getCloudflareContext({ async: true });
    const e = env as {
      CACHE?: KVNamespace;
      OPENAI_APPS_CHALLENGE_TOKEN?: string;
    };
    token =
      (e.CACHE ? await e.CACHE.get(KV_KEY) : null) ??
      e.OPENAI_APPS_CHALLENGE_TOKEN ??
      "";
  } catch {
    token = "";
  }
  token = token.trim();
  if (!token) {
    return new Response("not configured", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-robots-tag": "noindex",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(token, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-robots-tag": "noindex",
      "cache-control": "no-store",
    },
  });
}
