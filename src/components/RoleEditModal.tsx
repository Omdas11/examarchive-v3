"use client";

import { useState } from "react";
import type { AdminUser, UserRole, CustomRole } from "@/types";

// D1 has no subject scope columns. Existing scoped roles may be retained,
// but a new unscoped specialist or subject admin must never be granted.
const ROLES: UserRole[] = [
  "moderator",
  "subject_admin",
  "verification_admin",
  "specialist",
  "contributor",
  "student",
];

/** Human-readable labels for the role dropdown. */
const ROLE_LABELS: Record<UserRole, string> = {
  founder: "Founder",
  moderator: "Moderator",
  subject_admin: "Subject Administrator",
  verification_admin: "Verification Admin",
  specialist: "Specialist",
  contributor: "Contributor",
  student: "Student",
};

const CUSTOM_ROLES: string[] = [
  "none",
  "supporter",
  "mentor",
  "archivist",
  "ambassador",
];

interface RoleEditModalProps {
  user: AdminUser;
  currentAdminId: string;
  onClose: () => void;
  onSaved: (updated: AdminUser) => void;
}

export default function RoleEditModal({
  user,
  currentAdminId,
  onClose,
  onSaved,
}: RoleEditModalProps) {
  const initialRole: UserRole = ROLES.includes(user.role) ? user.role : "student";
  const [role, setRole] = useState<UserRole>(initialRole);
  const [secondaryRole, setSecondaryRole] = useState<CustomRole | "none">(
    user.secondary_role ?? "none",
  );
  const [tertiaryRole, setTertiaryRole] = useState<CustomRole | "none">(
    user.tertiary_role ?? "none",
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelf = user.id === currentAdminId;

  async function handleSave() {
    if (isSelf && role !== user.role) {
      setError("You cannot change your own role.");
      return;
    }

    if (!reason.trim()) { setError("Enter a reason for the change."); return; }
    if (!window.confirm(`Save role and badge changes for ${user.username || user.id} as ${ROLE_LABELS[role]}?`)) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          role,
          reason: reason.trim(),
          expectedRole: user.role,
          expectedSecondary: user.secondary_role,
          expectedTertiary: user.tertiary_role,
          secondary_role: secondaryRole === "none" ? null : secondaryRole,
          tertiary_role: tertiaryRole === "none" ? null : tertiaryRole,
        }),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Update failed");
      }

      const saved = await res.json() as { user: Pick<AdminUser, "role" | "secondary_role" | "tertiary_role"> };
      onSaved({ ...user, ...saved.user, primary_role: saved.user.role });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="max-h-[90dvh] overflow-auto w-full max-w-md rounded-lg p-6 shadow-xl mx-4"
        style={{
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Edit User</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:opacity-70"
            aria-label="Close modal"
          >
            <svg
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p
          className="text-sm mb-4 truncate"
          style={{ color: "var(--color-text-muted)" }}
          title={user.email}
        >
          {user.email}
        </p>

        {error && (
          <div
            className="mb-4 rounded-lg px-4 py-3 text-sm"
            style={{
              background: "var(--color-accent-soft)",
              color: "var(--color-primary)",
              border: "1px solid var(--color-primary)",
            }}
          >
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Role</label>
            <select
              aria-label="Role" className="input-field"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              disabled={isSelf}
            >
              {ROLES.filter(r => r === user.role || !["specialist", "subject_admin"].includes(r)).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r] ?? r}
                </option>
              ))}
            </select>
            {isSelf && (
              <p className="text-[10px] mt-0.5" style={{ color: "var(--color-text-muted)" }}>
                Cannot change your own role
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              Community Badge (Secondary)
            </label>
            <select
              aria-label="Secondary badge" className="input-field"
              value={secondaryRole ?? "none"}
              onChange={(e) =>
                setSecondaryRole(e.target.value as CustomRole | "none")
              }
            >
              {CUSTOM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r === "none" ? "None" : r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              Community Badge (Tertiary)
            </label>
            <select
              aria-label="Tertiary badge" className="input-field"
              value={tertiaryRole ?? "none"}
              onChange={(e) =>
                setTertiaryRole(e.target.value as CustomRole | "none")
              }
            >
              {CUSTOM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r === "none" ? "None" : r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <label className="block text-sm">
            Reason for change
            <input className="input-field" required maxLength={240} value={reason}
              onChange={e => setReason(e.target.value)} />
          </label>
        </div>

        <div className="mt-6 flex gap-2 justify-end">
          <button type="button" className="btn text-xs" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
