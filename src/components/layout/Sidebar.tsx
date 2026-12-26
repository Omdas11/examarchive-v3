/**
 * Sidebar Navigation Component
 * Part of the Digital Curator design system
 * Provides persistent navigation with role-based menu items
 * Mobile: hidden by default, slide-in via isMobileOpen prop
 * Desktop: always visible, collapsible
 */

'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isSidebarItemVisible } from './appSidebarItems';

interface SidebarItem {
  label: string;
  icon: string; // Material Symbol name
  href: string;
  badge?: number;
  /** Short text tag shown as a pill next to the label (e.g. "Experimental"). */
  tag?: string;
  roles?: string[]; // roles that can see this item
  showForMdVerifier?: boolean; // also show to assigned md verifiers
}

interface SidebarProps {
  items: SidebarItem[];
  userRole?: string;
  userName?: string;
  onNavigate?: (href: string) => void;
  /** Controlled collapsed state (for syncing with MainLayout margin) */
  isCollapsed?: boolean;
  /** Callback when the collapse toggle is clicked */
  onCollapseToggle?: (collapsed: boolean) => void;
  /** Whether the mobile drawer is open */
  isMobileOpen?: boolean;
  /** Called when the mobile overlay is tapped */
  onMobileClose?: () => void;
  /** Show logout button only when user is authenticated */
  isLoggedIn?: boolean;
  /** True when the user is listed in `md_verifiers` (assigned verifier). */
  isMdVerifier?: boolean;
}

export default function Sidebar({
  items,
  userRole = 'user',
  userName = 'Scholar',
  onNavigate,
  isCollapsed: controlledCollapsed,
  onCollapseToggle,
  isMobileOpen = false,
  onMobileClose,
  isLoggedIn = false,
  isMdVerifier = false,
}: SidebarProps) {
  const pathname = usePathname();
  const drawer = React.useRef<HTMLElement>(null);
  const closeDrawer = React.useRef(onMobileClose);
  useEffect(() => { closeDrawer.current = onMobileClose; }, [onMobileClose]);

  useEffect(() => {
    const panel = drawer.current;
    if (!panel || !isMobileOpen) return;
    const opener = document.activeElement;
    const desktop = window.matchMedia("(min-width: 768px)");
    const close = () => closeDrawer.current?.();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const buttons = Array.from(panel.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)"))
        .filter(el => el.getClientRects().length);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!first) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    panel.querySelector<HTMLButtonElement>("[data-drawer-close]")?.focus();
    document.addEventListener("keydown", handleKey);
    desktop.addEventListener("change", close);
    return () => {
      document.removeEventListener("keydown", handleKey);
      desktop.removeEventListener("change", close);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [isMobileOpen]);
  const [localCollapsed, setLocalCollapsed] = useState(false);

  // Use controlled collapsed state if provided, otherwise use local state
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : localCollapsed;

  // Collapsed-rail tooltip, rendered in a portal on document.body so it
  // can never widen the scrollable <nav>. The old tooltip lived inside
  // each link (absolute, left-full, whitespace-nowrap): even at opacity-0
  // it stuck out past the rail and made the nav scroll sideways, its
  // horizontal scrollbar sitting right above the Logout button.
  const [tooltip, setTooltip] = useState<{
    item: SidebarItem;
    top: number;
    left: number;
  } | null>(null);

  // Hide the tooltip when the route changes (navigation from a rail item).
  useEffect(() => {
    setTooltip(null);
  }, [pathname]);

  const showTooltip =
    (item: SidebarItem) =>
    (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
      if (!isCollapsed) return;
      const rect = e.currentTarget.getBoundingClientRect();
      setTooltip({ item, top: rect.top + rect.height / 2, left: rect.right + 16 });
    };
  const hideTooltip = () => setTooltip(null);

  const handleCollapseToggle = () => {
    const next = !isCollapsed;
    setLocalCollapsed(next);
    onCollapseToggle?.(next);
  };

  // Filter items based on user role (assigned md verifiers also see
  // items flagged showForMdVerifier, even as students).
  const visibleItems = items.filter((item) =>
    isSidebarItemVisible(item, userRole, isMdVerifier)
  );

  // Exact match wins: on /admin/users only "Manage Users" lights up — the
  // prefix rule alone also lit "Admin Panel" (/admin), so two items glowed
  // at once. When nothing matches exactly, prefix matching still highlights
  // the section (e.g. /admin on /admin/verifications).
  const hasExactMatch = visibleItems.some((item) => pathname === item.href);
  const isActive = (href: string) => {
    if (href.startsWith('http')) return false;
    if (pathname === href) return true;
    if (hasExactMatch) return false;
    if (!pathname.startsWith(href + '/')) return false;
    // Longest prefix wins: on /admin/reconstructed-papers/<code> the
    // Reconstructed Papers item wins over Admin Panel (/admin), so only one
    // item glows on detail pages.
    return !visibleItems.some(
      (other) =>
        other.href !== href &&
        other.href.length > href.length &&
        (pathname === other.href || pathname.startsWith(other.href + '/'))
    );
  };

  return (
    <>
      {/* Mobile backdrop overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

    <aside
      ref={drawer}
      role={isMobileOpen ? "dialog" : undefined}
      aria-modal={isMobileOpen || undefined}
      aria-label="Site navigation"
      className={cn(
        // Starts below the 40px Supporter marquee (top-10) and spans to
        // the viewport bottom, so the green bar runs full-width above it
        // on desktop AND in the mobile drawer. If the marquee height
        // ever changes, this top offset must change with it.
        'fixed left-0 top-10 bottom-0 flex flex-col bg-surface',
        'z-50',
        'border-r border-outline-variant/10',
        'transition-all duration-300 ease-in-out',
        // Desktop width
        isCollapsed ? 'md:w-20' : 'md:w-64',
        // Mobile: always full-width drawer (w-72), slide in/out
        'w-72',
        // Mobile transform: off-screen when closed, on-screen when open
        isMobileOpen ? 'translate-x-0' : 'invisible -translate-x-full md:visible md:translate-x-0',
      )}
    >
      <button type="button" data-drawer-close className="ea-control my-2 mr-3 rounded-xl min-h-11 self-end px-5 font-bold md:hidden"
        onClick={onMobileClose}>Close menu</button>
      {/* Logo Section */}
      <div className="p-5 shrink-0">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-12 h-12 gradient-primary rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-lift">
            <Image
              src="/branding/logo-128.png"
              alt="ExamArchive logo"
              width={28}
              height={28}
              className="rounded-lg"
            />
          </div>
          {!isCollapsed && (
            <div>
              <p className="text-lg font-extrabold text-on-surface tracking-tight truncate max-w-[140px] leading-tight">{userName}</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-primary mt-0.5">ExamArchive</p>
            </div>
          )}
        </div>

        {/* Toggle Button – only visible on desktop */}
        <button
          onClick={handleCollapseToggle}
          className={cn(
            'ea-icon hidden md:flex w-full p-2.5 rounded-full',
            'hover:bg-surface-container-low',
            'transition-colors duration-200',
            'items-center justify-center border border-outline-variant/10'
          )}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant font-bold">
            {isCollapsed ? 'chevron_right' : 'chevron_left'}
          </span>
        </button>
      </div>

      <nav
        className="flex-1 min-h-0 space-y-1.5 px-4 pb-4 overflow-y-auto overflow-x-hidden"
        aria-label="Primary"
        onScroll={hideTooltip}
      >
        {visibleItems.map((item) => {
          const isExternal = item.href.startsWith('http');
          const LinkComponent = isExternal ? 'a' : Link;
          const linkProps = isExternal 
            ? { href: item.href, target: '_blank', rel: 'noopener noreferrer' } 
            : { href: item.href, prefetch: false as const, onClick: () => onNavigate?.(item.href) };

          return (
            <LinkComponent
              key={item.href}
              {...linkProps}
              className={cn(
                'flex items-center gap-3 px-4 py-3.5 rounded-full',
                'transition-all duration-200 ease-in-out',
                // Collapsed (icon rail): centre the icon in the pill. Without
                // this the icon sat left-aligned with px-4 padding, so the
                // active highlight looked off-centre.
                isCollapsed && 'justify-center px-2',
                isActive(item.href)
                  ? 'bg-primary text-on-primary font-bold shadow-floating'
                  : 'text-on-surface-variant hover:bg-surface-container-low hover:text-primary font-medium'
              )}
              title={isCollapsed ? item.label : undefined}
              aria-current={pathname === item.href ? "page" : undefined}
              aria-label={isCollapsed ? item.label : undefined}
              onMouseEnter={showTooltip(item)}
              onMouseLeave={hideTooltip}
              onFocus={showTooltip(item)}
              onBlur={hideTooltip}
            >
              <span aria-hidden="true" className="material-symbols-outlined flex-shrink-0 text-xl font-medium">
                {item.icon}
              </span>

              {!isCollapsed && (
                <>
                  <span className="flex-1 text-sm truncate">{item.label}</span>
                  {item.tag ? (
                    <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {item.tag}
                    </span>
                  ) : null}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="bg-secondary text-on-secondary text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </LinkComponent>
          );
        })}
      </nav>

      {/* Bottom Actions */}
      <div className="p-4 space-y-2.5 border-t border-outline-variant/10 bg-surface shrink-0">
        {isLoggedIn && (
          <form action="/api/auth/signout" method="post">
            <button
              type="submit"
              className="w-full p-2.5 text-on-surface-variant hover:text-danger-red text-xs font-bold transition-colors flex items-center justify-center gap-2 rounded-full hover:bg-danger-red/5"
              title={isCollapsed ? 'Logout' : undefined}
              aria-label="Logout"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-lg">logout</span>
              {!isCollapsed && <span>LOGOUT</span>}
            </button>
          </form>
        )}
      </div>
    </aside>

      {/* Collapsed-rail tooltip, portalled to <body> so it never sits
          inside the scrollable nav and can never make it scroll sideways.
          Positioned from the hovered/focused item's bounding rect: to the
          right of the rail, vertically centred on the item. Only ever set
          from client event handlers, so document.body is safe here. */}
      {isCollapsed &&
        tooltip &&
        createPortal(
          <div
            role="tooltip"
            aria-hidden="true"
            className="fixed z-[100] px-3 py-1.5 bg-on-surface text-surface text-xs font-bold rounded-full shadow-lg pointer-events-none whitespace-nowrap border border-outline-variant/20"
            style={{
              left: tooltip.left,
              top: tooltip.top,
              transform: 'translateY(-50%)',
            }}
          >
            {tooltip.item.label}
            {tooltip.item.tag ? ` — ${tooltip.item.tag}` : ''}
            {tooltip.item.badge !== undefined && tooltip.item.badge > 0 && ` (${tooltip.item.badge})`}
          </div>,
          document.body
        )}
    </>
  );
}
