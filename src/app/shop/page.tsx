import type { Metadata } from "next";
import Script from "next/script";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { getServerUser } from "@/lib/auth-cf";
import { getTicketBalance } from "@/lib/tickets";
import { TICKET_PACKS } from "@/lib/ticket-purchases";
import Link from "next/link";
import ShopClient from "./ShopClient";

export const metadata: Metadata = {
  title: "Ticket Shop",
  description: "Buy AI Notes Tickets — one-time packs, no subscription.",
  robots: { index: false, follow: false },
};

export default async function ShopPage() {
  const user = await getServerUser().catch(() => null);
  const displayName = user?.name || user?.username || "Guest";

  let ticketBalance = 0;
  if (user) {
    try {
      ticketBalance = await getTicketBalance(user.id);
    } catch {
      ticketBalance = 0;
    }
  }

  return (
    <MainLayout
      title="Ticket Shop"
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Ticket Shop" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={displayName}
      userInitials={displayName.substring(0, 2).toUpperCase()}
    >
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <section className="mx-auto px-4 py-5 sm:py-8 space-y-4" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Ticket Shop</h1>
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
          Tickets pay for AI Notes PDFs — 5 Tickets per notes PDF, 8 with
          past-year questions, 5 per solved question paper. One-time
          purchase, no subscription.{" "}
          <Link href="/ai-content" className="underline">
            How AI Notes works
          </Link>
        </p>

        {/*
          Packs are shown to everyone, guests included — a guest has to see
          the prices before deciding to sign up. Only the purchase itself
          needs sign-in: ShopClient sends guests to sign in from the Buy
          button instead of opening checkout.
        */}
        <ShopClient
          packs={TICKET_PACKS.map((p) => ({ ...p }))}
          ticketBalance={ticketBalance}
          userEmail={user?.email ?? ""}
          isLoggedIn={!!user}
        />
        {!user && (
          <div className="card p-6 text-center">
            <p className="text-sm">
              Your current balance is{" "}
              <strong>{ticketBalance} Tickets</strong> — sign in to buy more.
            </p>
            <a href="/login?redirect=/shop" className="btn-primary mt-4 inline-block px-6 py-2.5 text-sm">
              Sign in to buy Tickets
            </a>
          </div>
        )}
      </section>
    </MainLayout>
  );
}
