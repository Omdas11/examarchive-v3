import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
// KaTeX styles for `$...$` maths rendered by react-markdown (AI Notes and
// the MD verification preview). Without this the maths renders with no
// fonts or spacing. The CSS is bundled once here, not per page.
import "katex/dist/katex.min.css";
import { getServerUser } from "@/lib/auth-cf";
import DebugPanel from "@/components/DebugPanel";
import { ToastProvider } from "@/components/ToastContext";
import CourseSetupWrapper from "@/components/CourseSetupWrapper";
import LeaderboardConsentWrapper from "@/components/LeaderboardConsentWrapper";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import CookieConsent from "@/components/CookieConsent";
import SupporterMarquee from "@/components/SupporterMarquee";
import SimpleAnalytics from "@/components/SimpleAnalytics";
import MaterialSymbolsLoader from "@/components/MaterialSymbolsLoader";
import VisitLogger from "@/components/VisitLogger";

const SITE_URL = "https://www.examarchive.dev";
const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;
const LOGO_URL = `${SITE_URL}/branding/logo.png`;
const SITE_NAME = "ExamArchive";
const SITE_DESCRIPTION =
  "Starting with Haflong Government College (Assam University): free question papers, previous year papers & FYUG syllabus. Download Bengali, English, Chemistry, Physics, Mathematics papers. CBCS & FYUGP archive for all 13 departments.";
const THEME_INIT_SCRIPT =
  '(function(){try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme:dark)").matches)){document.documentElement.setAttribute("data-theme","dark")}var rm=localStorage.getItem("reduceMotion");if(rm==="true"){document.documentElement.setAttribute("data-reduce-motion","true")}}catch(e){}})();';
const SERVICE_WORKER_SCRIPT =
  'if("serviceWorker" in navigator){window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js")});}';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-jakarta",
});

// Bengali/Assamese content (syllabus units, paper titles) falls back to
// device fonts without this — tofu on devices with no Bengali face.
const notoSansBengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-bengali",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ExamArchive – Question Papers for Haflong Government College (Assam University)",
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "Assam University question papers",
    "Assam University previous year papers",
    "Haflong Government College question papers",
    "Assam University FYUG syllabus",
    "CBCS question papers Assam",
    "Bengali honours question paper",
    "ExamArchive",
    "exam papers",
    "past papers",
    "question papers",
    "syllabus",
    "Haflong Government College",
    "Assam University",
    "FYUGP",
    "NEP",
    "free exam papers",
    "study materials",
  ],
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} – Free Past Exam Papers & Syllabi`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "ExamArchive – past exam papers for students",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} – Free Past Exam Papers & Syllabi`,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE_URL],
  },
  // Icons via file convention: src/app/icon.png, apple-icon.png, favicon.ico
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
};

/** JSON-LD structured data (WebSite schema). */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: ["Exam Archive", "examarchive"],
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  publisher: {
    "@type": "Organization",
    name: "ExamArchive",
    url: SITE_URL,
    logo: `${SITE_URL}/branding/logo.png`,
    description:
      "ExamArchive (examarchive.dev) — free archive of Assam University previous year question papers and syllabi for Haflong Government College students.",
  },
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${SITE_URL}/browse?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerUser();

  return (
    <html lang="en" suppressHydrationWarning className={`${plusJakartaSans.variable} ${notoSansBengali.variable}`}>
      <head>
        <meta name="application-name" content="ExamArchive" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="ExamArchive" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#047857" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/branding/logo.png" />
        {/* Material Symbols Outlined – used by Stitch/Indigo dashboard components.
            Loaded after hydration by MaterialSymbolsLoader so the Google
            Fonts CSS is not render-blocking on first paint. The <noscript>
            fallback keeps icons working with JavaScript off. */}
        <MaterialSymbolsLoader />
        <noscript>
          {/* eslint-disable-next-line @next/next/no-page-custom-font */}
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0&display=swap"
          />
        </noscript>
        <script>{THEME_INIT_SCRIPT}</script>
        <script>{SERVICE_WORKER_SCRIPT}</script>
        {/* AdSense site-connection script, exactly as Google gives it.
            Always emitted, so Google can detect and verify the site for
            AdSense approval. It is in the HTML head on every page so Google
            can detect it without needing a cookie choice first. The script
            alone shows no ads and creates no ad units: ads only appear after
            AdSense approval, and personalised ads only after the visitor
            accepts cookies. Google Analytics, by contrast, stays fully gated
            by the cookie banner. */}
        <script
          async
          fetchPriority="low"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2814629639937169"
          crossOrigin="anonymous"
        />
        <script type="application/ld+json">
          {JSON.stringify(jsonLd).replace(/</g, "\\u003c")}
        </script>
      </head>
      <body className="font-sans antialiased">
        {/* Supporter marquee (2026-12-08, replaces Adsterra): slim bar at
            the very top of every page. Carries both the Supporter ask
            (button links to /maintenance-cost) and the WhatsApp channel
            invite (Join button opens the channel in a new tab). The
            WhatsApp + Supporter popups were removed 2026-12-09. */}
        <SupporterMarquee />
        <div className="flex min-h-screen flex-col">
          <ToastProvider>
            {children}
            <CourseSetupWrapper isLoggedIn={!!user} />
            <LeaderboardConsentWrapper />
            {process.env.NODE_ENV !== "production" &&
              process.env.NEXT_PUBLIC_ENABLE_DEBUG_PANEL === "true" && (
                <DebugPanel />
              )}
          </ToastProvider>
        </div>
        <SpeedInsights />
        <Analytics />
        <SimpleAnalytics />
        <GoogleAnalytics />
        <CookieConsent />
        <Suspense fallback={null}>
          <VisitLogger />
        </Suspense>
      </body>
    </html>
  );
}
