/**
 * Top Navigation Header Component
 * Glass morphism design with search, user profile, and quick actions
 */

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import CreditIcon from '@/components/CreditIcon';
import { STORE_COMING_SOON } from '@/lib/economy';
import { PROFILE_REFRESH_EVENT } from '@/lib/profile-events';
import { useTheme } from '@/hooks/useTheme';

export interface HeaderProps {
  /** Page title — a plain string, or a title with a badge/tag element. */
  title?: React.ReactNode;
  showSearch?: boolean;
  userInitials?: string;
  userName?: string;
  /** Google profile photo URL (or empty for the initials fallback). */
  avatarUrl?: string;
  /** Derived XP tier for the logged-in user (roles.ts xpTier); shown only when no role label is given. */
  userTier?: string;
  /** Role label for the logged-in user (e.g. "Founder"); shown in the chip in place of the XP tier. */
  userRoleLabel?: string;
  breadcrumbs?: { label: string; href?: string }[];
  onSearch?: (query: string) => void;
  onProfileClick?: () => void;
  /** Called when the mobile hamburger button is tapped */
  onMobileMenuToggle?: () => void;
}

export default function Header({
  title,
  showSearch = true,
  userInitials = '',
  userName = '',
  avatarUrl,
  userTier,
  userRoleLabel,
  breadcrumbs,
  onSearch,
  onProfileClick,
  onMobileMenuToggle,
  className,
  ...rest
}: Omit<React.HTMLAttributes<HTMLElement>, "title"> & HeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [avatarError, setAvatarError] = useState(false);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const { isDark, toggle: toggleTheme } = useTheme();

  // Reset the broken-image fallback when the avatar URL changes.
  useEffect(() => {
    setAvatarError(false);
  }, [avatarUrl]);

  const showAvatarPhoto = !!avatarUrl && !avatarError;

  /** The top-right avatar circle: Google photo when available, initials otherwise. */
  const avatarCircle = showAvatarPhoto ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl}
      alt={userName}
      width={36}
      height={36}
      className="w-9 h-9 rounded-full object-cover flex-shrink-0 shadow-sm ring-2 ring-[#047857]"
      onError={() => setAvatarError(true)}
    />
  ) : (
    <div
      className="w-9 h-9 rounded-full flex items-center justify-center text-on-primary text-sm font-bold flex-shrink-0 shadow-sm ring-2 ring-[#047857]"
      style={{ background: "var(--color-primary)" }}
    >
      {userInitials}
    </div>
  );

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    onSearch?.(query);
  };

  useEffect(() => {
    // Credit balances are hidden while the store is closed — skip the fetch.
    if (STORE_COMING_SOON) return;
    let cancelled = false;
    async function loadBalance() {
      try {
        const res = await fetch('/api/profile', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json() as { ai_credits?: number };
        if (!cancelled && typeof data.ai_credits === 'number') {
          setCreditBalance(data.ai_credits);
        }
      } catch {
        // non-blocking
      }
    }
    void loadBalance();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void loadBalance();
    };
    const onProfileRefresh = () => {
      void loadBalance();
    };
    window.addEventListener('focus', onVisibilityChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener(PROFILE_REFRESH_EVENT, onProfileRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onVisibilityChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener(PROFILE_REFRESH_EVENT, onProfileRefresh);
    };
  }, []);

  return (
    <header
      {...rest}
      className={cn(
        'sticky top-0 z-40',
        'h-[var(--layout-header-height)] flex items-center justify-between px-3 sm:px-6',
        'glass border-b border-outline-variant/10',
        className
      )}
    >
      {/* Skip to content — visible only on keyboard focus */}
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-surface focus:shadow-lg"
      >
        Skip to content
      </a>
      {/* Left: Hamburger (mobile only) + Title / Breadcrumbs */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {/* Hamburger toggle — only visible on mobile */}
        {onMobileMenuToggle && (
          <button
            onClick={onMobileMenuToggle}
            className="md:hidden p-2 rounded-full hover:bg-surface-container-low transition-colors flex-shrink-0"
            aria-label="Open navigation menu"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">menu</span>
          </button>
        )}
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm min-w-0 overflow-hidden whitespace-nowrap sm:gap-2 sm:ml-2">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && (
                  <span className={idx === breadcrumbs.length - 1 ? "shrink-0" : "hidden sm:block shrink-0"}>
                    <span aria-hidden="true" className="material-symbols-outlined text-base">
                      chevron_right
                    </span>
                  </span>
                )}
                {crumb.href ? (
                  <Link prefetch={false}
                    href={crumb.href}
                    className={cn("text-on-surface-variant hover:text-on-surface transition-colors font-medium shrink-0", idx !== breadcrumbs.length - 2 && "hidden sm:inline")}
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="min-w-0 truncate text-on-surface font-bold">{crumb.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        ) : (
          title && (
            <h2 className="text-lg sm:text-xl font-extrabold text-on-surface truncate ml-2 min-w-0">{title}</h2>
          )
        )}
      </div>

      {/* Right: Search, Profile */}
      <div className="flex items-center gap-3 ml-2 md:ml-0">
        {/* Search Bar */}
        {showSearch && (
          <div className="hidden md:flex items-center">
            <div className="relative">
              <label htmlFor="header-search" className="sr-only">
                Search papers and courses
              </label>
              <input
                id="header-search"
                type="text"
                placeholder="Search papers, courses..."
                value={searchQuery}
                onChange={handleSearch}
                className={cn(
                  'w-80 px-6 py-2.5 pr-12',
                  'bg-surface rounded-full shadow-floating',
                  'text-on-surface placeholder-on-surface-variant',
                  'ghost-border focus:ghost-border-focus',
                  'transition-all duration-200',
                  'outline-none text-sm'
                )}
              />
              <span
                aria-hidden="true"
                className="absolute right-4 top-1/2 -translate-y-1/2 text-primary pointer-events-none"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-xl font-bold">search</span>
              </span>
            </div>
          </div>
        )}

        {/* Theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className={cn(
            'p-2.5 rounded-full transition-all duration-200',
            'hover:bg-surface-container-low',
          )}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Light theme' : 'Dark theme'}
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {isDark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> :
              <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>}
          </svg>
        </button>

        {!STORE_COMING_SOON && creditBalance !== null && (
          <div
            className="inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold"
            style={{
              borderColor: "var(--brand-emerald-soft)",
              background: "var(--brand-emerald-soft)",
              color: "var(--brand-emerald-dark)",
            }}
            aria-label={`Credit balance ${creditBalance}`}
            title={`Credit balance: ${creditBalance}`}
          >
            <CreditIcon size={14} />
            <span>₹{creditBalance}</span>
          </div>
        )}

        {/* User Profile – opens profile sidebar when wired; otherwise navigates to /profile */}
        {userInitials ? (
          onProfileClick ? (
            <button
              type="button"
              className={cn(
                'flex items-center gap-0 sm:gap-3 p-1.5 sm:pr-4 rounded-full',
                'bg-surface-container-low hover:bg-surface-container transition-all duration-200',
                'group border border-outline-variant/10'
              )}
              aria-label={`Profile: ${userName}`}
              onClick={onProfileClick}
            >
              {avatarCircle}
              <div className="hidden sm:flex flex-col items-start">
                <span className="text-sm font-bold text-on-surface truncate max-w-[120px]">{userName}</span>
                {(userRoleLabel || userTier) && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{userRoleLabel ?? (userTier ? userTier.charAt(0).toUpperCase() + userTier.slice(1) : "")}</span>
                )}
              </div>
            </button>
          ) : (
            <Link prefetch={false}
              href="/profile"
              className={cn(
                'flex items-center gap-0 sm:gap-3 p-1.5 sm:pr-4 rounded-full',
                'bg-surface-container-low hover:bg-surface-container transition-all duration-200',
                'group border border-outline-variant/10'
              )}
              aria-label={`Profile: ${userName}`}
            >
              {avatarCircle}
              <div className="hidden sm:flex flex-col items-start">
                <span className="text-sm font-bold text-on-surface truncate max-w-[120px]">{userName}</span>
                {(userRoleLabel || userTier) && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{userRoleLabel ?? (userTier ? userTier.charAt(0).toUpperCase() + userTier.slice(1) : "")}</span>
                )}
              </div>
            </Link>
          )
        ) : (
          <Link prefetch={false}
            href="/login"
            aria-label="Sign In"
            className={cn(
              'flex items-center gap-2 px-6 py-2.5 rounded-[var(--radius-sm)]',
              'gradient-primary text-on-primary',
              'font-bold text-sm transition-all hover:shadow-floating active:scale-95'
            )}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5"/></svg>
            <span className="hidden sm:inline">Sign In</span>
          </Link>
        )}
      </div>
    </header>
  );
}
