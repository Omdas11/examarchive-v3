"use client";

import Link from "next/link";
import { useMemo } from "react";
import AvatarRing from "@/components/AvatarRing";
import { normalizeRole, roleLabel, tierLabel, xpTier } from "@/lib/roles";
import { STORE_COMING_SOON } from "@/lib/economy";

export interface SidebarProfileResponse {
  id: string;
  email: string;
  name: string;
  username: string;
  avatar_url: string;
  role: string;
  secondary_role?: string | null;
  tertiary_role?: string | null;
  tier: string;
  xp: number;
  streak_days: number;
  created_at: string;
  approved_upload_count: number;
  approved_count: number;
  total_uploads: number;
  approval_pct: number;
  verified_count?: number;
  /** True when the user is listed in `md_verifiers`. Kept for the profile
   *  API; no sidebar item uses it since the MD Verification page was
   *  replaced by Reconstructed Papers (admin-only). */
  is_md_verifier?: boolean;
  ai_credits: number;
  /** Daily login reward awarded on this call, if this is the user's first
   * authenticated visit of the UTC day; null otherwise. */
  daily_reward?: { xp: number; streak: number } | null;
  /** True once the user clicked Join on the WhatsApp channel invite
   * (formerly the popup; the invite now lives in the top marquee). */
  whatsapp_channel_joined?: boolean;
  /**
   * True while the user holds an active Supporter pass (paid subscription),
   * from /api/profile — the supporter checks use this, not just the role
   * flag, so a subscriber whose verify never ran still counts as a
   * supporter once the pass is active. Null expiry when not a supporter.
   */
  is_supporter?: boolean;
  supporter_expires_at?: number | null;
}

interface RightSidebarProps {
  userName?: string;
  userInitials?: string;
  isLoggedIn?: boolean;
  profileData?: SidebarProfileResponse | null;
}

/** Reusable key-value row for the profile stats list. */
function StatRow({
  label,
  value,
  title,
  truncate,
  mono,
  capitalize,
}: {
  label: string;
  value: string | number;
  title?: string;
  truncate?: boolean;
  mono?: boolean;
  capitalize?: boolean;
}) {
  const ddClass = [
    "font-medium",
    truncate && "truncate max-w-[165px]",
    mono && "font-mono text-[10px]",
    capitalize && "capitalize",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex justify-between gap-2">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className={ddClass} title={title}>
        {value}
      </dd>
    </div>
  );
}

export default function RightSidebar({
  userName = "Guest",
  userInitials = "GU",
  isLoggedIn = false,
  profileData = null,
}: RightSidebarProps) {
  const profile = profileData;

  const joinedDate = useMemo(() => {
    if (!profile?.created_at) return "—";
    return new Date(profile.created_at).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [profile?.created_at]);

  const displayName = profile?.name || profile?.username || userName || "Guest";
  const username = profile?.username ? `@${profile.username}` : null;
  const displayRole = roleLabel(profile?.role);
  const normalizedRole = normalizeRole(profile?.role);
  const xpScore = profile?.xp ?? 0;
  const tier = xpTier(xpScore);
  const streakDays = profile?.streak_days ?? 0;

  return (
    <div className="w-full min-w-0 space-y-4 min-h-full overflow-x-hidden">
      <div className="card card-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">Profile</p>
        <div className="mt-3 flex items-center gap-3">
          {profile ? (
            <AvatarRing
              displayName={displayName}
              avatarUrl={profile.avatar_url || undefined}
              streakDays={streakDays}
              role={normalizedRole}
              size={40}
            />
          ) : (
            <div className="h-10 w-10 rounded-full gradient-primary text-on-primary font-bold flex items-center justify-center">
              {userInitials}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{displayName}</p>
            {username ? (
              <p className="text-xs text-on-surface-variant truncate">{username}</p>
            ) : (
              <p className="text-xs text-on-surface-variant">{isLoggedIn ? tierLabel(tier) : "Guest"}</p>
            )}
          </div>
        </div>

        {isLoggedIn && (
          <dl className="mt-4 space-y-1.5 text-xs">
            <StatRow label="Member since" value={joinedDate} />
            <StatRow label="Email" value={profile?.email ?? "—"} title={profile?.email ?? ""} truncate />
            <StatRow label="User ID" value={profile?.id ?? "—"} title={profile?.id ?? ""} mono truncate />
            <StatRow label="Role" value={displayRole} />
            <StatRow label="Tier" value={tier} capitalize />
            <StatRow label="XP" value={xpScore} />
            <StatRow label="Uploads" value={profile?.total_uploads ?? 0} />
            <StatRow label="Approved" value={profile?.approved_upload_count ?? profile?.approved_count ?? 0} />
            <StatRow label="Verified" value={profile?.verified_count ?? 0} />
            <StatRow label="Approval" value={`${profile?.approval_pct ?? 0}%`} />
            <StatRow label="Streak" value={`${streakDays}d`} />
            {!STORE_COMING_SOON && <StatRow label="Credits" value={profile?.ai_credits ?? 0} />}
          </dl>
        )}

        <Link prefetch={false}
          href={isLoggedIn ? "/profile" : "/login"}
          className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface transition-colors hover:bg-surface-container-high"
        >
          {isLoggedIn ? "Open profile" : "Sign in"}
        </Link>
      </div>

      <div className="card card-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">Quick Access</p>
        <div className="mt-3 space-y-2 text-sm">
          <Link prefetch={false} href="/browse" className="block rounded-lg px-3 py-2 hover:bg-surface-container-low transition-colors">
            Browse
          </Link>
          <Link prefetch={false} href="/syllabus" className="block rounded-lg px-3 py-2 hover:bg-surface-container-low transition-colors">
            Syllabus
          </Link>
        </div>
      </div>
    </div>
  );
}
