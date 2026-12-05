"use client";

import { useEffect, useRef, useState } from "react";

interface ProfileRightSidebarProps {
  email: string;
  roleLabel: string;
  tierLabel: string;
  xpScore: number;
  ticketBalance: number;
  /** Every selected course, one per line. */
  courseLines: string[];
  /** The DSC subject — the user's major department. */
  department: string | null;
  streakDays: number;
  joinedDate: string;
}

export default function ProfileRightSidebar({
  email,
  roleLabel,
  tierLabel,
  xpScore,
  ticketBalance,
  courseLines,
  department,
  streakDays,
  joinedDate,
}: ProfileRightSidebarProps) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <>
      <div className="flex justify-end">
        <button type="button" className="btn text-xs px-3 py-1.5" onClick={() => setOpen(true)}>
          Show profile details
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-[90]">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Close profile sidebar backdrop"
            onClick={() => setOpen(false)}
          />
          <aside
            ref={panelRef}
            className="absolute right-0 top-0 h-full w-full max-w-sm p-5"
            style={{
              background: "var(--color-surface)",
              borderLeft: "1px solid var(--color-border)",
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Profile sidebar"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Profile information</h2>
              <button
                ref={closeButtonRef}
                type="button"
                className="btn text-xs px-2 py-1"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt style={{ color: "var(--color-text-muted)" }}>Email</dt>
                <dd className="truncate max-w-[200px]" title={email}>{email}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Role</dt>
                <dd className="font-medium">{roleLabel}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Tier</dt>
                <dd className="capitalize">{tierLabel}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>XP</dt>
                <dd className="font-semibold">{xpScore}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Tickets</dt>
                <dd>{ticketBalance}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Ticket Shop</dt>
                <dd>
                  <a href="/shop" className="font-medium hover:underline" style={{ color: "var(--color-primary)" }}>
                    Buy Tickets
                  </a>
                </dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Department</dt>
                <dd className="font-medium">{department ?? "Not set yet"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="shrink-0" style={{ color: "var(--color-text-muted)" }}>Courses</dt>
                <dd className="text-right max-w-[220px]">
                  {courseLines.length > 0 ? (
                    <span className="flex flex-col gap-0.5">
                      {courseLines.map((line) => (
                        <span key={line} className="block">{line}</span>
                      ))}
                    </span>
                  ) : (
                    "Not set yet"
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Streak</dt>
                <dd>{streakDays} days</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--color-text-muted)" }}>Member since</dt>
                <dd>{joinedDate}</dd>
              </div>
            </dl>
          </aside>
        </div>
      )}
    </>
  );
}
