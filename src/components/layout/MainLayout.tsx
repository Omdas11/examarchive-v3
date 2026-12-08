'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import Header, { type HeaderProps } from './Header';
import Footer from '@/components/Footer';
import RightSidebar, { type SidebarProfileResponse } from './RightSidebar';
import DailyRewardToast from '@/components/DailyRewardToast';
import SupporterPopup from '@/components/SupporterPopup';
import WhatsAppChannelPopup from '@/components/WhatsAppChannelPopup';
import { cn } from '@/lib/utils';
import { roleLabel, xpTier } from '@/lib/roles';
import { PROFILE_REFRESH_EVENT } from '@/lib/profile-events';
import { POPUPS_PAUSED_FOR_ADSENSE } from '@/lib/site-flags';

const RIGHT_SIDEBAR_WIDTH = '300px';
const RIGHT_SIDEBAR_COLLAPSED_WIDTH = '84px';

/** Minimized-rail shortcuts (single-column icon rail, one icon per row). */
const RAIL_LINKS: Array<{ href: string; icon: string; label: string; roles?: string[] }> = [
  { href: '/profile', icon: 'person', label: 'Profile' },
  { href: '/browse', icon: 'search', label: 'Browse' },
  { href: '/syllabus', icon: 'menu_book', label: 'Syllabus' },
];

interface LayoutProps extends HeaderProps {
  children: React.ReactNode;
  sidebarItems?: Array<{
    label: string;
    icon: string;
    href: string;
    badge?: number;
    tag?: string;
    roles?: string[];
    showForMdVerifier?: boolean;
  }>;
  userRole?: string;
  hideSidebar?: boolean;
  hideHeader?: boolean;
  /** Whether the current user is authenticated (shows logout in sidebar when true) */
  isLoggedIn?: boolean;
  /** Show right sidebar widgets on desktop */
  showRightColumn?: boolean;
}

export default function MainLayout({
  children,
  sidebarItems = [],
  userRole = 'user',
  hideSidebar = false,
  hideHeader = false,
  isLoggedIn = false,
  showRightColumn = true,
  ...headerProps
}: LayoutProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);
  const [isRightCollapsed, setIsRightCollapsed] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [sidebarProfile, setSidebarProfile] = useState<SidebarProfileResponse | null>(null);
  const [dailyReward, setDailyReward] = useState<{ xp: number; streak: number } | null>(null);
  const [supporterPopup, setSupporterPopup] = useState(false);
  // Whether the popup should start minimized (corner peeking) when it opens
  // on this page — read from sessionStorage in the effect below. MainLayout
  // remounts on every navigation (it is not in the root layout), so the
  // minimized state is carried in sessionStorage, not React state.
  const [supporterInitialMinimized, setSupporterInitialMinimized] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [whatsappPopup, setWhatsappPopup] = useState(false);
  // Whether the WhatsApp invite was dismissed on THIS page (this MainLayout
  // instance). Dismissing it is the trigger that shows the Supporter popup.
  const whatsappDismissedRef = useRef(false);

  // Active state for the collapsed right rail — same rule as the left
  // Sidebar (exact match, or a sub-path of the link). The rail had no
  // active state at all, so Profile looked unselected there while the
  // left sidebar highlighted it.
  const pathname = usePathname();
  const isRailActive = (href: string) =>
    pathname === href || pathname.startsWith(href + '/');

  // Persist right sidebar collapsed state
  useEffect(() => {
    const saved = localStorage.getItem('ea_right_sidebar_collapsed');
    if (saved === 'true') setIsRightCollapsed(true);
  }, []);

  const handleRightCollapseToggle = () => {
    const next = !isRightCollapsed;
    setIsRightCollapsed(next);
    localStorage.setItem('ea_right_sidebar_collapsed', String(next));
  };

  // Always attempt /api/profile: the header needs the profile even on static
  // pages (e.g. /about) whose server props are logged-out defaults. For guests
  // the route 401s before any DB work (getServerUser returns null), so this
  // costs 0 reads. The profile also feeds the header avatar/tier/role.
  useEffect(() => {
    let cancelled = false;
    async function loadSidebarProfile() {
      try {
        const res = await fetch('/api/profile', { credentials: 'include' });
        if (!res.ok) return;
        const data = (await res.json()) as SidebarProfileResponse;
        if (!cancelled) {
          setSidebarProfile(data);
          // Daily login XP was awarded on this call: show the reward toast once.
          if (data.daily_reward) setDailyReward(data.daily_reward);
        }
      } catch {
        // Non-blocking; sidebar can render fallback values.
      } finally {
        if (!cancelled) setProfileChecked(true);
      }
    }
    void loadSidebarProfile();
    const onProfileRefresh = () => {
      void loadSidebarProfile();
    };
    window.addEventListener(PROFILE_REFRESH_EVENT, onProfileRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener(PROFILE_REFRESH_EVENT, onProfileRefresh);
    };
  }, []);

  // WhatsApp channel popup: show once per session to every visitor who has
  // not clicked Join yet — registered users (server flag) and guests
  // (localStorage). Closing it only hides it for this session; it comes
  // back the next time they open the site, until they join.
  useEffect(() => {
    if (!profileChecked) return;
    if (sessionStorage.getItem('ea_whatsapp_popup_shown') === '1') return;
    const joinedLocal = localStorage.getItem('ea_whatsapp_joined') === '1';
    const joinedServer = sidebarProfile?.whatsapp_channel_joined === true;
    if (joinedLocal || joinedServer) return;
    const timer = setTimeout(() => {
      setWhatsappPopup(true);
      sessionStorage.setItem('ea_whatsapp_popup_shown', '1');
    }, 1200);
    return () => clearTimeout(timer);
  }, [profileChecked, sidebarProfile]);

  const handleWhatsAppJoin = () => {
    localStorage.setItem('ea_whatsapp_joined', '1');
    if (sidebarProfile) {
      // Best-effort: localStorage already stops it on this device.
      fetch('/api/profile/whatsapp-joined', {
        method: 'POST',
        credentials: 'include',
      }).catch(() => undefined);
    }
    setWhatsappPopup(false);
  };

  const handleWhatsAppDismiss = () => {
    // Dismissing the WhatsApp invite is the trigger that shows the
    // Supporter popup (see the Supporter effect below).
    whatsappDismissedRef.current = true;
    setWhatsappPopup(false);
  };

  // Supporter subscription popup: show once per session, ~1.2s after load
  // on the first page, to visitors who are not supporters yet. Dismissing
  // it only minimizes it to a corner peeking out at the bottom of the
  // screen (the component owns that state, persisted in sessionStorage).
  //
  // MainLayout is NOT in the root layout — every page mounts its own
  // MainLayout, so on every navigation this effect runs again. If the popup
  // was already shown this session, reopen it immediately (no delay) on the
  // new page: minimized if the visitor left it minimized, full card
  // otherwise. Guests see it too; the subscribe button sends them to sign
  // in first.
  // Supporters are detected by their custom role (secondary/tertiary),
  // exposed by /api/profile; the localStorage flag is set by the subscribe
  // flow right after a successful payment, so the popup hides at once.
  //
  // Sequencing with the WhatsApp invite: WhatsApp shows first (~1.2s).
  // While it is on screen — or about to appear — the Supporter popup is
  // held back. Dismissing WhatsApp opens the Supporter popup at once.
  // If both are ever visible at the same time, the Supporter card stacks
  // above the WhatsApp modal (see the `stacked` prop) instead of
  // overlapping it.
  useEffect(() => {
    if (!profileChecked) return;
    if (pathname === "/maintenance-cost") return;
    if (
      sidebarProfile?.is_supporter === true ||
      sidebarProfile?.role === "supporter" ||
      sidebarProfile?.secondary_role === "supporter" ||
      sidebarProfile?.tertiary_role === "supporter"
    )
      return;
    if (localStorage.getItem("ea_supporter") === "1") return;
    // Hold the Supporter popup while the WhatsApp invite is on screen or
    // about to appear (same ~1.2s timer, same gate inputs as its effect).
    const whatsappShownThisSession =
      sessionStorage.getItem("ea_whatsapp_popup_shown") === "1";
    const whatsappJoined =
      localStorage.getItem("ea_whatsapp_joined") === "1" ||
      sidebarProfile?.whatsapp_channel_joined === true;
    const whatsappWillShow = !whatsappShownThisSession && !whatsappJoined;
    if (whatsappPopup || whatsappWillShow) return;
    if (sessionStorage.getItem("ea_supporter_popup_shown") === "1") {
      // Already shown this session (previous page): reopen at once on this
      // page, minimized if the visitor left it that way.
      setSupporterInitialMinimized(
        sessionStorage.getItem("ea_supporter_popup_minimized") === "1",
      );
      setSupporterPopup(true);
      return;
    }
    // WhatsApp was dismissed on this page: open the Supporter popup at once.
    if (whatsappDismissedRef.current) {
      setSupporterPopup(true);
      sessionStorage.setItem("ea_supporter_popup_shown", "1");
      return;
    }
    const timer = setTimeout(() => {
      setSupporterPopup(true);
      sessionStorage.setItem("ea_supporter_popup_shown", "1");
    }, 1200);
    return () => clearTimeout(timer);
  }, [profileChecked, sidebarProfile, pathname, whatsappPopup]);

  // Supporter popup, on demand: the top marquee's "Support ₹29/mo"
  // button dispatches `ea:open-supporter`. This is user-initiated, so it
  // bypasses the paused auto-show gate (POPUPS_PAUSED_FOR_ADSENSE) —
  // the gate only stops the popup appearing on its own. Supporters
  // (localStorage flag) never get it opened for them.
  const [supporterOpenRequested, setSupporterOpenRequested] = useState(false);
  useEffect(() => {
    const open = () => {
      try {
        if (localStorage.getItem("ea_supporter") === "1") return;
      } catch {
        // storage unavailable; open anyway
      }
      setSupporterInitialMinimized(false);
      setSupporterPopup(true);
      setSupporterOpenRequested(true);
    };
    window.addEventListener("ea:open-supporter", open);
    return () => window.removeEventListener("ea:open-supporter", open);
  }, []);

  // Effective login identity: server-provided page props are the source of
  // truth when present (dynamic pages — no change, no flash). On static pages
  // the props are logged-out defaults, so fall back to the fetched profile.
  const profileName = sidebarProfile?.name || sidebarProfile?.username || '';
  const profileInitials = profileName ? profileName.slice(0, 2).toUpperCase() : '';
  const effectiveIsLoggedIn = isLoggedIn || sidebarProfile != null;
  const effectiveUserName = headerProps.userName || profileName;
  const effectiveUserInitials = headerProps.userInitials || profileInitials;
  const effectiveUserRole = sidebarProfile?.role || userRole;

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    setTouchStartX(event.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX === null) return;
    const endX = event.changedTouches[0]?.clientX ?? touchStartX;
    const deltaX = endX - touchStartX;
    const viewportWidth = window.innerWidth;
    const startedAtRightEdge = touchStartX > viewportWidth - 40;
    const startedInPanel = touchStartX > viewportWidth - 320;

    if (startedAtRightEdge && deltaX < -50) {
      setIsRightSidebarOpen(true);
    } else if (isRightSidebarOpen && startedInPanel && deltaX > 50) {
      setIsRightSidebarOpen(false);
    }
    setTouchStartX(null);
  };

  const rightSidebarWidth = isRightCollapsed ? RIGHT_SIDEBAR_COLLAPSED_WIDTH : RIGHT_SIDEBAR_WIDTH;

  return (
    <div
      className="flex h-screen bg-surface"
      style={{ 
        '--right-sidebar-width': RIGHT_SIDEBAR_WIDTH,
        '--current-right-padding': showRightColumn ? rightSidebarWidth : '0px'
      } as React.CSSProperties}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Left Sidebar */}
      {!hideSidebar && (
        <div className="no-print">
          <Sidebar
            items={sidebarItems}
            userRole={effectiveUserRole}
            isMdVerifier={sidebarProfile?.is_md_verifier ?? false}
            onNavigate={() => {
              setIsMobileOpen(false);
            }}
            isCollapsed={isCollapsed}
            onCollapseToggle={setIsCollapsed}
            isMobileOpen={isMobileOpen}
            onMobileClose={() => setIsMobileOpen(false)}
            isLoggedIn={effectiveIsLoggedIn}
            userName={effectiveUserName}
          />
        </div>
      )}

      {/* Main Content Area */}
      <main
        id="content"
        className={cn(
          'flex-1 flex flex-col overflow-hidden bg-surface text-on-surface',
          showRightColumn && 'lg:pr-[var(--current-right-padding)]',
          !hideSidebar && (
            isCollapsed
              ? 'md:ml-20'
              : 'md:ml-64'
          )
        )}
      >
        {/* Header */}
        {!hideHeader && (
          <Header
            className="no-print"
            {...headerProps}
            userName={effectiveUserName}
            userInitials={effectiveUserInitials}
            avatarUrl={headerProps.avatarUrl || sidebarProfile?.avatar_url || undefined}
            userTier={sidebarProfile ? xpTier(sidebarProfile.xp ?? 0) : undefined}
            userRoleLabel={sidebarProfile ? roleLabel(sidebarProfile.role) : undefined}
            onMobileMenuToggle={!hideSidebar ? () => setIsMobileOpen((v) => !v) : undefined}
          />
        )}

        {/* Page Content */}
        <div className="flex-1 overflow-auto flex flex-col bg-surface">
          <div className="flex-1">{children}</div>
          {/* Footer on every new-layout page */}
          <div className="no-print">
            <Footer />
          </div>
        </div>
      </main>

      {/* Desktop Right Sidebar */}
      {showRightColumn && (
        <aside
          className={cn(
            'hidden lg:flex flex-col fixed right-0 bottom-0 z-20 border-l border-outline-variant/20 bg-surface overflow-hidden transition-all duration-300',
            isRightCollapsed ? 'w-[84px]' : 'w-[300px]'
          )}
          style={{ top: 'var(--layout-header-height)' }}
        >
          {/* Collapse toggle button */}
          <button
            type="button"
            onClick={handleRightCollapseToggle}
            className="flex items-center justify-center w-full p-3 border-b border-outline-variant/10 hover:bg-surface-container-low transition-colors shrink-0"
            aria-label={isRightCollapsed ? 'Expand profile sidebar' : 'Collapse profile sidebar'}
            title={isRightCollapsed ? 'Expand profile sidebar' : 'Collapse profile sidebar'}
          >
            <span className="material-symbols-outlined text-on-surface-variant text-lg">
              {isRightCollapsed ? 'chevron_left' : 'chevron_right'}
            </span>
          </button>

          {/* Sidebar content — icon rail when collapsed, full panel otherwise */}
          {isRightCollapsed ? (
            <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-2">
              <nav aria-label="Quick access" className="flex min-w-0 flex-col gap-2">
                {RAIL_LINKS.filter((link) => !link.roles || link.roles.includes(userRole ?? 'user')).map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    title={link.label}
                    aria-label={link.label}
                    aria-current={isRailActive(link.href) ? 'page' : undefined}
                    className={cn(
                      'flex items-center justify-center rounded-lg p-2.5 transition-colors',
                      isRailActive(link.href)
                        ? 'bg-primary text-on-primary shadow-floating'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">
                      {link.icon}
                    </span>
                  </Link>
                ))}
              </nav>
            </div>
          ) : (
            <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-4">
              <RightSidebar
                userName={effectiveUserName || 'Guest'}
                userInitials={effectiveUserInitials || 'GU'}
                isLoggedIn={effectiveIsLoggedIn}
                profileData={sidebarProfile}
              />
            </div>
          )}
        </aside>
      )}

      {/* Mobile Right Sidebar Drawer */}
      {showRightColumn && isRightSidebarOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40 lg:hidden"
            onClick={() => setIsRightSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 right-0 h-screen w-[88vw] max-w-[360px] z-50 border-l border-outline-variant/20 bg-surface overflow-y-auto overflow-x-hidden lg:hidden">
            <div className="p-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsRightSidebarOpen(false)}
                  className="p-2 rounded-lg hover:bg-surface-container-low"
                  aria-label="Close profile sidebar"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              <RightSidebar
                userName={effectiveUserName || 'Guest'}
                userInitials={effectiveUserInitials || 'GU'}
                isLoggedIn={effectiveIsLoggedIn}
                profileData={sidebarProfile}
              />
            </div>
          </aside>
        </>
      )}

      {/* Daily login reward toast (shows only when XP was awarded on this load) */}
      <DailyRewardToast reward={dailyReward} onClose={() => setDailyReward(null)} />

      {/* WhatsApp channel invite (every visitor, until they click Join).
          Mounted before the Supporter popup so the Supporter card paints
          above it when both are visible at once (see `stacked`).
          Temporarily hidden while POPUPS_PAUSED_FOR_ADSENSE is true
          (AdSense review) — set the flag false to restore. */}
      {!POPUPS_PAUSED_FOR_ADSENSE && (
        <WhatsAppChannelPopup
          open={whatsappPopup}
          onJoin={handleWhatsAppJoin}
          onDismiss={handleWhatsAppDismiss}
        />
      )}

      {/* Supporter subscription popup (once per session, non-supporters only).
          Mounted only once opened, so the fresh mount picks up
          initialMinimized from sessionStorage — MainLayout remounts on every
          navigation, and the popup must reopen minimized on the new page.
          `stacked` moves the card to the top-right while the WhatsApp
          modal is open, so both stay visible instead of overlapping.
          Temporarily hidden while POPUPS_PAUSED_FOR_ADSENSE is true
          (AdSense review) — set the flag false to restore. Exception: a
          user-initiated open from the top marquee (supporterOpenRequested)
          still shows it, because the visitor asked for it. */}
      {supporterPopup && (!POPUPS_PAUSED_FOR_ADSENSE || supporterOpenRequested) && (
        <SupporterPopup
          open={supporterPopup}
          initialMinimized={supporterInitialMinimized}
          isLoggedIn={effectiveIsLoggedIn}
          stacked={whatsappPopup}
        />
      )}
    </div>
  );
}

