"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import VisitorTracker from "@/components/VisitorTracker";
import FooterContactModal from "@/components/FooterContactModal";
import { openCookieSettings } from "@/lib/consent";

/** Partner/platform logos uploaded to /public/branding/footer/.
 * Google has no link: it is only a platform logo, not a partnership.
 * Every logo is shown in its official brand colour — no grayscale. */
const PLATFORM_LOGOS = [
  { href: "https://github.com/Omdas11/examarchive-v3", title: "GitHub",  src: "/branding/footer/partner-github.png" },
  { href: undefined as string | undefined, title: "Google",  src: "/branding/footer/partner-google.png" },
  // Note: filename was uploaded as "partner-netxjs.png" (typo for "nextjs") — kept as-is to match the actual file.
  { href: "https://nextjs.org",                        title: "Next.js", src: "/branding/footer/partner-netxjs.png" },
  { href: "https://www.cloudflare.com",                title: "Cloudflare", src: "/branding/footer/partner-cloudflare.svg" },
  { href: "https://razorpay.com",                      title: "Razorpay", src: "/branding/footer/partner-razorpay.svg" },
  { href: "https://discord.com",                       title: "Discord", src: "/branding/footer/partner-discord.svg" },
  { href: "https://gemini.google.com",                 title: "Google Gemini", src: "/branding/footer/partner-googlegemini.svg" },
  { href: "https://muse.ai",                           title: "Muse", src: "/branding/footer/partner-muse.svg" },
];

export default function Footer() {
  return (
    <footer
      className="mt-20 pt-16 pb-12 text-sm border-t border-outline-variant/10"
      style={{
        background: "linear-gradient(180deg, var(--brand-emerald-soft) 0%, var(--color-bg) 100%)",
        color: "var(--color-text-muted)",
        letterSpacing: "0.01em",
      }}
    >
      <div
        className="mx-auto px-6"
        style={{ maxWidth: "var(--max-w)" }}
      >
        {/* ── 3-column link grid ── */}
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3 mb-16">
          {/* Resources */}
          <div className="flex flex-col gap-3">
            <h3 className="mb-2 text-xs font-black uppercase tracking-[0.15em] text-primary">Resources</h3>
            <Link prefetch={false} href="/" className="hover:text-primary transition-colors text-sm font-medium">Home</Link>
            <Link prefetch={false} href="/browse" className="hover:text-primary transition-colors text-sm font-medium">Browse Archive</Link>
            <Link prefetch={false} href="/colleges" className="hover:text-primary transition-colors text-sm font-medium">Colleges under Assam University</Link>
            <Link prefetch={false} href="/contact" className="hover:text-primary transition-colors text-sm font-medium">Contact Us</Link>
            <Link prefetch={false} href="/syllabus" className="hover:text-primary transition-colors text-sm font-medium">Syllabus Registry</Link>
            <Link prefetch={false} href="/guides" className="hover:text-primary transition-colors text-sm font-medium">Study Guides</Link>
            <Link prefetch={false} href="/notes" className="hover:text-primary transition-colors text-sm font-medium">7th Semester Notes</Link>
            <Link prefetch={false} href="/about" className="hover:text-primary transition-colors text-sm font-medium">About ExamArchive</Link>
            <Link prefetch={false} href="/maintenance-cost" className="hover:text-primary transition-colors text-sm font-medium">Maintenance Costs — Support Us</Link>
          </div>

          {/* Platform info */}
          <div className="flex flex-col gap-3">
            <h3 className="mb-2 text-xs font-black uppercase tracking-[0.15em] text-primary">Platform</h3>
            <span className="text-sm font-medium leading-relaxed">
              Starting with Haflong Government College
            </span>
            <span className="text-sm font-medium text-on-surface-variant/80">
              Community-driven · Admin-verified repository for FYUGP students.
            </span>
            <Link prefetch={false} href="/about" className="text-primary font-bold text-sm hover:underline decoration-2 underline-offset-4 transition-all">
              Learn more about our mission →
            </Link>
          </div>

          {/* Help & Support */}
          <div className="flex flex-col gap-3">
            <h3 className="mb-2 text-xs font-black uppercase tracking-[0.15em] text-primary">Help &amp; Support</h3>
            <FooterContactModal label="Technical Support" />
            <FooterContactModal label="Contact Team" />
            <FooterContactModal label="Send Feedback" />
            <Link prefetch={false} href="/contact" className="hover:text-primary transition-colors text-sm font-medium">Contact Us</Link>
            <Link prefetch={false} href="/terms" className="hover:text-primary transition-colors text-sm font-medium">Terms &amp; Conditions</Link>
            <Link prefetch={false} href="/developers" className="hover:text-primary transition-colors text-sm font-medium">AI Connector (MCP)</Link>
            <a href="/developers.md" className="hover:text-primary transition-colors text-sm font-medium">MCP Guide (Markdown for AI)</a>
            <Link prefetch={false} href="/privacy" className="hover:text-primary transition-colors text-sm font-medium">Privacy Policy</Link>
            <Link prefetch={false} href="/copyright" className="hover:text-primary transition-colors text-sm font-medium">Sources, Corrections &amp; Copyright</Link>
            <Link prefetch={false} href="/disclaimer" className="hover:text-primary transition-colors text-sm font-medium">Disclaimer</Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="text-left hover:text-primary transition-colors text-sm font-medium"
            >
              Cookie Settings
            </button>
          </div>
        </div>

        {/* ── Platform logos ── */}
        <div
          className="py-10 text-center border-t border-outline-variant/10"
        >
          <p className="mb-6 text-[10px] font-black tracking-[0.2em] uppercase opacity-60">Powered By</p>
          <div className="flex flex-wrap justify-center items-center gap-8 md:gap-12">
            {PLATFORM_LOGOS.map((logo) => {
              const img = (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logo.src}
                  alt={logo.title}
                  width={32}
                  height={32}
                  // Footer logos are below the fold on every page; without
                  // lazy/low priority React preloads all 8 in the head,
                  // competing with first paint.
                  loading="lazy"
                  fetchPriority="low"
                  style={{ objectFit: "contain", maxHeight: 32 }}
                />
              );
              const className =
                "transition-all hover:scale-110";
              const style: CSSProperties = { display: "inline-flex", alignItems: "center" };
              // Logos without a link (Google) render unlinked — no implied partnership.
              if (!logo.href) {
                return (
                  <span key={logo.title} title={logo.title} className={className} style={style}>
                    {img}
                  </span>
                );
              }
              return (
                <a
                  key={logo.href}
                  href={logo.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={logo.title}
                  className={className}
                  style={style}
                >
                  {img}
                </a>
              );
            })}
          </div>
        </div>

        {/* ── Footer meta ── */}
        <div
          className="pt-8 text-center flex flex-col items-center gap-4 border-t border-outline-variant/10"
        >
          <p className="text-xs font-medium opacity-80">
            © {new Date().getFullYear()} <span className="font-bold text-on-surface">ExamArchive</span> · Built by students for students
          </p>
          <VisitorTracker />
        </div>
      </div>
    </footer>
  );
}
