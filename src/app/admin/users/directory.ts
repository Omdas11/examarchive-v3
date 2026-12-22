import { toAdminUser, type AdminUser } from "@/types";

const sorts = {
  joined: "created_at DESC", oldest: "created_at ASC", seen: "last_seen DESC",
  days: "active_days DESC", pending: "pending DESC", xp: "xp DESC", name: "name COLLATE NOCASE",
};
const filters = {
  all: "1", recent: "new_account = 1", active: "active_week = 1",
  month: "active_days > 0", unknown: "last_seen IS NULL",
  inactive: "last_seen IS NOT NULL AND active_days = 0",
  missing: "COALESCE(dsc,'') = '' OR semester IS NULL", pending: "pending > 0",
};
export const pageSize = 25;
export type Params = Record<string, string | string[] | undefined>;
export type DirectoryUser = AdminUser & {
  weekDays: number; activeDays: number; syllabi: number; pending: number; accepted: number; rejected: number;
  sessionAt: number | null; opened: number; deliveries: number; lastChange: string | null;
};

export function directoryQuery(params: Params, founder: boolean, now = Date.now()) {
  const str = (k: string) => typeof params[k] === "string" ? params[k].trim().slice(0,100) : "";
  const view = str("view"), sort = str("sort"), role = str("role"), semester = str("semester"), q = str("q");
  const order = Object.hasOwn(sorts, sort) ? sorts[sort as keyof typeof sorts] : sorts.joined;
  const filter = Object.hasOwn(filters, view) ? filters[view as keyof typeof filters] : filters.all;
  const page = Math.max(1, Math.min(100000, parseInt(str("page"), 10) || 1));
  const day = 86400000, ist = 19800000;
  const today = Math.floor((now + ist) / day) * day - ist;
  const week = today - 6 * day, month = today - 29 * day;
  // Only study routes count. Keep short-lived login sessions separate from active days.
  // Union PDF responses with visits so a download on the same day counts once.
  const sql = `WITH events AS (
      SELECT user_id, created_at,
        CASE WHEN path LIKE '/paper/%' THEN substr(path,1,instr(path || '?','?')-1) END AS opened,
        CASE WHEN path LIKE '/syllabus/paper/%' THEN substr(path,1,instr(path || '?','?')-1) END AS syllabus,
        NULL AS delivered
      FROM visit_logs WHERE user_id != '' AND
        (path LIKE '/paper/%' OR path LIKE '/syllabus/paper/%' OR path LIKE '/notes/%')
      UNION ALL
      SELECT user_id, created_at, NULL, NULL, CASE WHEN action='download' THEN paper_ref END
      FROM user_activity WHERE scope='paper' AND action IN ('download','view')
    ), activity AS (
      SELECT user_id, MAX(created_at) AS last_seen,
        COUNT(DISTINCT CASE WHEN created_at >= ?1 THEN (created_at + 19800000) / 86400000 END) AS active_days,
        COUNT(DISTINCT CASE WHEN created_at >= ?2 THEN (created_at + 19800000) / 86400000 END) AS week_days,
        COUNT(DISTINCT CASE WHEN created_at >= ?1 THEN syllabus END) AS syllabi,
        COUNT(DISTINCT CASE WHEN created_at >= ?1 THEN opened END) AS opened,
        COUNT(DISTINCT CASE WHEN created_at >= ?1 THEN delivered END) AS deliveries
      FROM events GROUP BY user_id
    ), checks AS (
      SELECT user_id, COUNT(*) AS checks_made,
        SUM(CASE WHEN verdict='flagged' AND status='pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN verdict='flagged' AND status='accepted' THEN 1 ELSE 0 END) AS accepted,
        SUM(CASE WHEN verdict='flagged' AND status='rejected' THEN 1 ELSE 0 END) AS rejected
      FROM content_verifications GROUP BY user_id
    ), directory AS (
      SELECT u.id, u.name, u.username, u.display_name, u.avatar_url, u.role, u.secondary_role,
        u.tertiary_role, u.upload_count, u.semester, u.xp, u.streak_days, u.created_at,
        ${founder ? "u.email" : "''"} AS email, p.dsc, p.dsm1, p.dsm2, p.sec, p.idc, p.aec, p.vac,
        a.last_seen, COALESCE(a.active_days,0) AS active_days, a.week_days, a.opened, a.syllabi, a.deliveries,
        c.checks_made, COALESCE(c.pending,0) AS pending, c.accepted, c.rejected,
        u.created_at >= ?2 AS new_account, COALESCE(a.last_seen >= ?2,0) AS active_week
      FROM users u LEFT JOIN user_course_prefs p ON p.user_id=u.id
      LEFT JOIN activity a ON a.user_id=u.id LEFT JOIN checks c ON c.user_id=u.id
    ), matches AS (
      SELECT * FROM directory WHERE (${filter}) AND (?3='' OR role=?3)
        AND (?4='' OR CAST(semester AS TEXT)=?4)
        AND (?5='' OR instr(lower(COALESCE(display_name,'') || ' ' || COALESCE(name,'') || ' ' ||
          COALESCE(username,'') || ' ' || id || ' ' || COALESCE(dsc,'')), lower(?5)) > 0)
    ), totals AS (
      SELECT COUNT(*) AS registered, SUM(new_account) AS joined7, SUM(active_week) AS active7,
        SUM(active_days>0) AS active30, SUM(pending) AS waiting, (SELECT COUNT(*) FROM matches) AS matched
      FROM directory
    ), slice AS (
      SELECT *, ROW_NUMBER() OVER (ORDER BY ${order}, id) AS pos FROM matches
      ORDER BY ${order}, id LIMIT ?6 OFFSET ?7
    )
    SELECT totals.*, slice.*,
      (SELECT MAX(created_at) FROM sessions WHERE user_id=slice.id) AS session_at,
      ${founder ? `(SELECT details FROM activity_logs WHERE action='role_change' AND target_user_id=slice.id
        ORDER BY created_at DESC LIMIT 1)` : "NULL"} AS last_change
    FROM totals LEFT JOIN slice ON 1 ORDER BY pos`;
  return { sql, binds: [month, week, role, semester, q, pageSize, (page-1)*pageSize], page, view, sort, role, semester, q };
}

export function directoryUser(row: Record<string, unknown>): DirectoryUser {
  return {
    ...toAdminUser(row),
    verified_count: Number(row.checks_made ?? 0),
    last_seen_at: row.last_seen ? new Date(Number(row.last_seen)).toISOString() : null,
    weekDays: Number(row.week_days ?? 0), syllabi: Number(row.syllabi ?? 0),
    activeDays: Number(row.active_days), pending: Number(row.pending),
    accepted: Number(row.accepted ?? 0), rejected: Number(row.rejected ?? 0),
    opened: Number(row.opened ?? 0), deliveries: Number(row.deliveries ?? 0),
    sessionAt: row.session_at ? Number(row.session_at) : null,
    lastChange: row.last_change ? String(row.last_change) : null,
    course_prefs: row.dsc == null ? null : {
      dsc: String(row.dsc), dsm1: String(row.dsm1), dsm2: String(row.dsm2),
      sec: String(row.sec), idc: String(row.idc), aec: String(row.aec), vac: String(row.vac),
    },
  };
}
