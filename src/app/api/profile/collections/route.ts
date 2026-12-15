import { NextResponse, type NextRequest } from "next/server";
import { getServerUser } from "@/lib/auth-cf";
import { getD1 } from "@/lib/d1";

/**
 * Private paper collections (Instagram-style Save). Every method requires
 * a signed-in user and only ever touches rows owned by that user
 * (user_collections.user_id = session user id). Guests get 401; the paper
 * page then prompts Google sign-in and returns to the paper.
 *
 * GET    ?paperId=  -> { collections: [{id,name,count,saved}], items: [...] }
 * POST   {name, paperId?}          -> create collection (optionally save paper)
 * PUT    {collectionId, paperId}   -> toggle paper in/out of collection
 * PATCH  {collectionId, name}      -> rename
 * DELETE {collectionId, paperId?}  -> remove paper, or delete collection
 */

const MAX_COLLECTIONS = 50;
const MAX_ITEMS_PER_COLLECTION = 500;

interface CollectionRow {
  id: string;
  name: string;
  count: number;
  saved: number;
}
interface ItemRow {
  collection_id: string;
  paper_id: string;
  title: string | null;
  course_code: string | null;
  year: number | string | null;
}

function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  return name.length >= 1 && name.length <= 60 ? name : null;
}
function cleanId(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 80
    ? value
    : null;
}
async function body(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

async function ownCollection(db: Awaited<ReturnType<typeof getD1>>, userId: string, id: string) {
  return db
    .prepare("SELECT id FROM user_collections WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(id, userId)
    .first<{ id: string }>();
}
async function paperExists(db: Awaited<ReturnType<typeof getD1>>, paperId: string) {
  return db
    .prepare("SELECT id FROM papers WHERE id = ? LIMIT 1")
    .bind(paperId)
    .first<{ id: string }>();
}

export async function GET(request: NextRequest) {
  const user = await getServerUser();
  if (!user) return unauthorized();
  const paperId = cleanId(request.nextUrl.searchParams.get("paperId")) ?? "";
  try {
    const db = await getD1();
    const collections = await db
      .prepare(
        `SELECT c.id, c.name,
                (SELECT COUNT(*) FROM collection_items i WHERE i.collection_id = c.id) AS count,
                EXISTS(SELECT 1 FROM collection_items i
                       WHERE i.collection_id = c.id AND i.paper_id = ?) AS saved
         FROM user_collections c
         WHERE c.user_id = ?
         ORDER BY c.created_at ASC LIMIT ?`,
      )
      .bind(paperId, user.id, MAX_COLLECTIONS)
      .all<CollectionRow>();
    const items = await db
      .prepare(
        `SELECT i.collection_id, i.paper_id, p.paper_name AS title,
                p.course_code, p.year
         FROM collection_items i
         JOIN user_collections c ON c.id = i.collection_id AND c.user_id = ?
         LEFT JOIN papers p ON p.id = i.paper_id
         ORDER BY i.created_at DESC LIMIT 1000`,
      )
      .bind(user.id)
      .all<ItemRow>();
    return NextResponse.json({
      collections: (collections.results ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        count: Number(c.count ?? 0),
        saved: Number(c.saved ?? 0) === 1,
      })),
      items: items.results ?? [],
    });
  } catch (err) {
    console.error("[api/profile/collections] GET failed:", err);
    return NextResponse.json({ error: "Failed to load collections" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const user = await getServerUser();
  if (!user) return unauthorized();
  const data = await body(request);
  const name = cleanName(data?.name);
  const paperId = data?.paperId == null ? null : cleanId(data.paperId);
  if (!name || (data?.paperId != null && !paperId)) return bad("Invalid collection");
  try {
    const db = await getD1();
    const existing = await db
      .prepare("SELECT COUNT(*) AS n FROM user_collections WHERE user_id = ?")
      .bind(user.id)
      .first<{ n: number }>();
    if (Number(existing?.n ?? 0) >= MAX_COLLECTIONS) {
      return bad(`Collection limit reached (${MAX_COLLECTIONS})`);
    }
    if (paperId && !(await paperExists(db, paperId))) return bad("Paper not found");
    const id = crypto.randomUUID();
    const now = Date.now();
    const statements = [
      db.prepare(
        "INSERT INTO user_collections (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(id, user.id, name, now, now),
    ];
    if (paperId) {
      statements.push(
        db.prepare(
          "INSERT OR IGNORE INTO collection_items (collection_id, paper_id, created_at) VALUES (?, ?, ?)",
        ).bind(id, paperId, now),
      );
    }
    await db.batch(statements);
    return NextResponse.json({
      collection: { id, name, count: paperId ? 1 : 0, saved: Boolean(paperId) },
    });
  } catch (err) {
    console.error("[api/profile/collections] POST failed:", err);
    return NextResponse.json({ error: "Failed to create collection" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const user = await getServerUser();
  if (!user) return unauthorized();
  const data = await body(request);
  const collectionId = cleanId(data?.collectionId);
  const paperId = cleanId(data?.paperId);
  if (!collectionId || !paperId) return bad("Invalid save request");
  try {
    const db = await getD1();
    if (!(await ownCollection(db, user.id, collectionId))) return bad("Collection not found");
    if (!(await paperExists(db, paperId))) return bad("Paper not found");
    const current = await db
      .prepare("SELECT paper_id FROM collection_items WHERE collection_id = ? AND paper_id = ? LIMIT 1")
      .bind(collectionId, paperId)
      .first<{ paper_id: string }>();
    if (current) {
      await db
        .prepare("DELETE FROM collection_items WHERE collection_id = ? AND paper_id = ?")
        .bind(collectionId, paperId)
        .run();
      return NextResponse.json({ saved: false });
    }
    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM collection_items WHERE collection_id = ?")
      .bind(collectionId)
      .first<{ n: number }>();
    if (Number(count?.n ?? 0) >= MAX_ITEMS_PER_COLLECTION) {
      return bad(`Collection is full (${MAX_ITEMS_PER_COLLECTION} papers)`);
    }
    await db
      .prepare("INSERT OR IGNORE INTO collection_items (collection_id, paper_id, created_at) VALUES (?, ?, ?)")
      .bind(collectionId, paperId, Date.now())
      .run();
    return NextResponse.json({ saved: true });
  } catch (err) {
    console.error("[api/profile/collections] PUT failed:", err);
    return NextResponse.json({ error: "Failed to update collection" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const user = await getServerUser();
  if (!user) return unauthorized();
  const data = await body(request);
  const collectionId = cleanId(data?.collectionId);
  const name = cleanName(data?.name);
  if (!collectionId || !name) return bad("Invalid rename request");
  try {
    const db = await getD1();
    const result = await db
      .prepare("UPDATE user_collections SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?")
      .bind(name, Date.now(), collectionId, user.id)
      .run();
    if (!result.meta.changes) return bad("Collection not found");
    return NextResponse.json({ ok: true, name });
  } catch (err) {
    console.error("[api/profile/collections] PATCH failed:", err);
    return NextResponse.json({ error: "Failed to rename collection" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getServerUser();
  if (!user) return unauthorized();
  const data = await body(request);
  const collectionId = cleanId(data?.collectionId);
  const paperId = data?.paperId == null ? null : cleanId(data.paperId);
  if (!collectionId || (data?.paperId != null && !paperId)) return bad("Invalid delete request");
  try {
    const db = await getD1();
    if (!(await ownCollection(db, user.id, collectionId))) return bad("Collection not found");
    if (paperId) {
      await db
        .prepare("DELETE FROM collection_items WHERE collection_id = ? AND paper_id = ?")
        .bind(collectionId, paperId)
        .run();
    } else {
      await db.batch([
        db.prepare("DELETE FROM collection_items WHERE collection_id = ?").bind(collectionId),
        db.prepare("DELETE FROM user_collections WHERE id = ? AND user_id = ?").bind(collectionId, user.id),
      ]);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/profile/collections] DELETE failed:", err);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
