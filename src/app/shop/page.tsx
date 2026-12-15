import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import MainLayout from "@/components/layout/MainLayout";
import { APP_SIDEBAR_ITEMS } from "@/components/layout/appSidebarItems";
import { IconBooks, IconShoppingBag, IconStar } from "@/components/Icons";
import { getServerUser } from "@/lib/auth-cf";
import {
  AMAZON_PRICE_CHECKED_ON,
  STATIC_AMAZON_PRODUCTS,
  buildAffiliateLink,
  getAffiliateTag,
} from "@/lib/amazon-products";

export const metadata: Metadata = {
  title: "Student Shop",
  description:
    "Study supplies for students — calculator, notebooks, pens and exam essentials on Amazon, plus Audible and Prime offers. Question papers and the syllabus on ExamArchive stay free for everyone.",
  alternates: { canonical: "/shop" },
};

/**
 * Bounty links come from Associates Central. The Audible free-trial link
 * below is the official bounty template supplied from the account, with the
 * active affiliate tag substituted in; AMAZON_AUDIBLE_BOUNTY_URL overrides
 * it. The Prime card renders only when AMAZON_PRIME_BOUNTY_URL is set.
 * Product links carry the tag from getAffiliateTag() (AMAZON_AFFILIATE_TAG
 * env var, defaulting in src/lib/amazon-products.ts).
 */
function bountyUrl(name: "AMAZON_AUDIBLE_BOUNTY_URL" | "AMAZON_PRIME_BOUNTY_URL"): string | null {
  const value = process.env[name]?.trim();
  return value && value.startsWith("https://") ? value : null;
}

function audibleBountyUrl(): string {
  return (
    bountyUrl("AMAZON_AUDIBLE_BOUNTY_URL") ??
    `https://www.amazon.in/dp/B077S5CVBQ/?ref=assoc_tag_sept19&actioncode=AINOTH066082819002X&tag=${getAffiliateTag()}`
  );
}

export default async function ShopPage() {
  const user = await getServerUser().catch(() => null);
  const displayName = user?.name || user?.username || "Guest";

  const primeUrl = bountyUrl("AMAZON_PRIME_BOUNTY_URL");

  const bountyCards = [
    {
      key: "audible",
      icon: <IconBooks size={22} />,
      eyebrow: "Audible",
      title: "Try Audible free",
      body: "Audiobooks and podcasts for revision on the move — start with a free trial and listen anywhere.",
      cta: "Start free trial on Amazon",
      href: audibleBountyUrl(),
    },
    primeUrl
      ? {
          key: "prime",
          icon: <IconStar size={22} />,
          eyebrow: "Amazon Prime",
          title: "Amazon Prime membership",
          body: "Fast, free delivery on study supplies, plus Prime Video and Prime Music for breaks between papers.",
          cta: "See Prime on Amazon",
          href: primeUrl,
        }
      : null,
  ].filter((card) => card !== null);

  return (
    <MainLayout
      title="Shop"
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Shop" }]}
      showSearch={false}
      sidebarItems={APP_SIDEBAR_ITEMS}
      userRole={user?.role ?? "student"}
      isLoggedIn={!!user}
      userName={displayName}
      userInitials={displayName.substring(0, 2).toUpperCase()}
    >
      <section className="mx-auto px-4 py-5 sm:py-8" style={{ maxWidth: "var(--max-w)" }}>
        <h1 className="text-2xl font-bold">Student Shop</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Handpicked study supplies for students, purchased via Amazon.
          Question papers and the syllabus on ExamArchive stay free for
          everyone, always.
        </p>

        {/* Amazon Associates disclosure — required exact sentence, before any affiliate link. */}
        <p
          className="mt-4 rounded-[var(--radius-sm)] border px-4 py-3 text-xs leading-relaxed"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--brand-emerald-soft)",
            color: "var(--color-text-muted)",
          }}
        >
          As an Amazon Associate I earn from qualifying purchases. Prices
          shown are approximate, checked {AMAZON_PRICE_CHECKED_ON}, and may
          change - the final price is on Amazon. Any commission comes at no
          extra cost to you.
        </p>

        {bountyCards.length > 0 && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {bountyCards.map((card) => (
              <a
                key={card.key}
                href={card.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="card card-sm flex flex-col gap-2 p-5 transition-shadow hover:shadow-md"
              >
                <span
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)]"
                  style={{ background: "var(--brand-emerald-soft)", color: "var(--brand-emerald-dark)" }}
                  aria-hidden="true"
                >
                  {card.icon}
                </span>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-on-surface-variant">
                  {card.eyebrow}
                </p>
                <p className="text-base font-bold text-on-surface">{card.title}</p>
                <p className="flex-1 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
                  {card.body}
                </p>
                <span
                  className="mt-2 block rounded-[var(--radius-sm)] px-3 py-2 text-center text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ background: "var(--brand-emerald)" }}
                >
                  {card.cta}
                </span>
              </a>
            ))}
          </div>
        )}

        <h2 className="mt-8 inline-flex items-center gap-2 text-lg font-bold">
          <IconShoppingBag size={20} /> Study Materials
        </h2>
        <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Exam-season essentials — calculator, notebooks, pens and pads.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STATIC_AMAZON_PRODUCTS.map((product) => (
            <a
              key={product.asin}
              href={buildAffiliateLink(product.asin)}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="card card-sm flex flex-col gap-3 p-4 transition-shadow hover:shadow-md"
            >
              <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] bg-white">
                {product.thumbnailUrl ? (
                  <Image
                    src={product.thumbnailUrl}
                    alt={product.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 33vw"
                    className="object-contain p-2"
                    unoptimized
                  />
                ) : (
                  <span
                    className="inline-flex select-none"
                    style={{ color: "var(--color-text-muted)" }}
                    aria-hidden="true"
                  >
                    <IconShoppingBag size={32} />
                  </span>
                )}
              </div>

              <div className="flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-on-surface-variant">
                  {product.category}
                </p>
                <p className="mt-0.5 line-clamp-2 text-sm font-medium text-on-surface">
                  {product.title}
                </p>
                <p className="mt-1.5 text-base font-bold" style={{ color: "var(--brand-emerald-dark)" }}>
                  Approx. Rs{" "}
                  {(product.staticPriceInPaise / 100).toLocaleString("en-IN")}
                </p>
              </div>

              <span
                className="mt-auto block rounded-[var(--radius-sm)] px-3 py-1.5 text-center text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ background: "var(--brand-emerald)" }}
              >
                Buy from Amazon
              </span>
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs" style={{ color: "var(--color-text-muted)" }}>
          Prices checked {AMAZON_PRICE_CHECKED_ON} and may change - final
          price on Amazon.
        </p>

        {/* Compact supporter strip — voluntary support keeps papers, syllabi and notes free. */}
        <div
          className="mt-8 rounded-[var(--radius-sm)] border px-4 py-4"
          style={{ borderColor: "var(--color-border)" }}
        >
          <p className="text-sm font-bold">Keep ExamArchive free for students</p>
          <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
            Papers, syllabi and notes stay free for everyone. Support is
            voluntary and helps cover the domain renewal — no feature is
            locked behind it.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/store" className="btn-primary px-5 py-2.5 text-sm font-semibold">
              Become a Supporter — Rs 29/month
            </Link>
            <Link href="/maintenance-cost" className="px-5 py-2.5 text-sm font-semibold underline">
              Support ExamArchive
            </Link>
            <Link href="/notes" className="px-5 py-2.5 text-sm font-semibold underline">
              Free Notes Library
            </Link>
          </div>
        </div>
      </section>
    </MainLayout>
  );
}
