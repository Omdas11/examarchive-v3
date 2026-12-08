/**
 * Sign-in prompt for the doubts feature. Reuses the exact pattern from
 * src/app/ai-content/page.tsx: an amber card with a "Sign in with Google"
 * button linking to /login?redirect=<return path>. No new auth modal.
 */
export default function DoubtsSignInPrompt({
  redirect,
  title,
  body,
}: {
  redirect: string;
  title: string;
  body: string;
}) {
  return (
    <div className="mx-auto max-w-2xl rounded-[var(--radius-sm)] border border-amber-500/40 bg-amber-500/10 p-5">
      <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
        {title}
      </p>
      <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
        {body}
      </p>
      <a
        href={`/login?redirect=${encodeURIComponent(redirect)}`}
        className="btn-primary mt-3 inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] px-5 py-2.5 text-sm font-semibold"
      >
        Sign in with Google
      </a>
    </div>
  );
}
