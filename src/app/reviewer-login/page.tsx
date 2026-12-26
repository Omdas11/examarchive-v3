import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { getServerUser } from "@/lib/auth-cf";
import { safeRedirect } from "@/lib/google-oauth";

export const metadata: Metadata = {
  title: "Reviewer Sign In",
  description: "Demo account sign-in for ExamArchive plugin reviewers.",
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<{ error?: string; redirect?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "Invalid username or password. Please try again.",
  rate_limit: "Too many attempts. Please wait before trying again.",
};

export default async function ReviewerLoginPage({ searchParams }: Props) {
  const user = await getServerUser();
  if (user) redirect("/profile");

  const { error, redirect: redirectParam } = await searchParams;
  const target = safeRedirect(redirectParam ?? null);
  const errorText = error ? (ERROR_MESSAGES[error] ?? ERROR_MESSAGES.invalid) : null;
  const inputStyle = {
    border: "1px solid var(--color-border)",
    background: "var(--color-surface)",
    color: "var(--color-text)",
  } as const;

  return (
    <MainLayout
      title="Reviewer Sign In"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Reviewer Sign In" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole="student"
      isLoggedIn={false}
      userName=""
      userInitials=""
    >
      <div className="mx-auto flex min-h-[calc(100vh-14rem)] items-center justify-center px-4 py-16">
        <div className="w-full max-w-sm">
          <div className="card p-8">
            <div className="mb-6 text-center">
              <Image
                src="/branding/logo-128.png"
                alt="ExamArchive logo"
                width={64}
                height={64}
                className="mx-auto h-16 w-16 rounded-2xl shadow"
                priority
              />
              <h1 className="mt-3 text-xl font-bold">Reviewer demo sign-in</h1>
              <p
                className="mt-2 text-sm"
                style={{ color: "var(--color-text-muted)" }}
              >
                For plugin reviewers with a demo account. Students sign in
                with Google from the main sign-in page.
              </p>
            </div>
            <form
              method="post"
              action="/api/auth/reviewer-login"
              className="space-y-4"
            >
              {target !== "/" && (
                <input type="hidden" name="redirect" value={target} />
              )}
              <div>
                <label htmlFor="reviewer-email" className="mb-1 block text-sm font-medium">
                  Username
                </label>
                <input
                  id="reviewer-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  className="w-full rounded-lg px-4 py-2.5 text-sm"
                  style={inputStyle}
                />
              </div>
              <div>
                <label htmlFor="reviewer-password" className="mb-1 block text-sm font-medium">
                  Password
                </label>
                <input
                  id="reviewer-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="w-full rounded-lg px-4 py-2.5 text-sm"
                  style={inputStyle}
                />
              </div>
              {errorText && (
                <div
                  role="alert"
                  className="rounded-lg px-4 py-3 text-sm"
                  style={{
                    background: "#fef2f2",
                    color: "#b91c1c",
                    border: "1px solid #fecaca",
                  }}
                >
                  {errorText}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
                style={{ background: "var(--action-fill)", color: "var(--action-ink)" }}
              >
                Sign in
              </button>
            </form>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
