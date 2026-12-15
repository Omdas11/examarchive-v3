"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface Collection {
  id: string;
  name: string;
  count: number;
  saved: boolean;
}
interface Item {
  collection_id: string;
  paper_id: string;
  title: string | null;
  course_code: string | null;
  year: number | string | null;
}

/** Private saved-paper collections on the profile (Instagram-style). */
export default function ProfileCollections() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/profile/collections", {
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as {
        collections?: Collection[];
        items?: Item[];
      };
      setCollections(Array.isArray(data.collections) ? data.collections : []);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setError("Could not load your collections.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function call(method: string, payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/profile/collections", {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Something went wrong");
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-4 sm:p-6">
      <h2 className="text-base font-semibold mb-1">Saved collections</h2>
      <p className="text-sm mb-4" style={{ color: "var(--color-text-muted)" }}>
        Papers you save, grouped your way. Private to you.
      </p>

      {!loaded ? (
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>Loading…</p>
      ) : collections.length === 0 ? (
        <p className="text-sm mb-4" style={{ color: "var(--color-text-muted)" }}>
          No collections yet — tap Save on any paper, or create one here.
        </p>
      ) : (
        <ul className="space-y-3 mb-4">
          {collections.map((collection) => {
            const own = items.filter((i) => i.collection_id === collection.id);
            const open = openId === collection.id;
            return (
              <li
                key={collection.id}
                className="rounded-[var(--radius-sm)] border border-outline-variant/20 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : collection.id)}
                    aria-expanded={open}
                    className="min-h-[44px] min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-sm font-black">{collection.name}</span>
                    <span className="block text-xs" style={{ color: "var(--color-text-muted)" }}>
                      {collection.count} paper{collection.count === 1 ? "" : "s"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRenameId(collection.id);
                      setRenameName(collection.name);
                    }}
                    className="btn min-h-[44px] px-3 text-sm disabled:opacity-50"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Delete collection "${collection.name}"?`)) {
                        void call("DELETE", { collectionId: collection.id });
                      }
                    }}
                    className="btn min-h-[44px] px-3 text-sm text-red-600 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>

                {renameId === collection.id && (
                  <div className="mt-3 flex gap-2">
                    <input
                      value={renameName}
                      onChange={(e) => setRenameName(e.target.value)}
                      maxLength={60}
                      aria-label="Collection name"
                      className="min-h-[44px] min-w-0 flex-1 rounded-[var(--radius-sm)] border border-outline-variant/30 bg-transparent px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy || !renameName.trim()}
                      onClick={async () => {
                        if (await call("PATCH", { collectionId: collection.id, name: renameName })) {
                          setRenameId(null);
                        }
                      }}
                      className="btn-primary min-h-[44px] rounded-[var(--radius-sm)] px-4 text-sm font-black disabled:opacity-50"
                    >
                      Save name
                    </button>
                  </div>
                )}

                {open &&
                  (own.length === 0 ? (
                    <p className="mt-3 text-sm" style={{ color: "var(--color-text-muted)" }}>
                      Empty — save a paper into this collection from its paper page.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {own.map((item) => (
                        <li key={item.paper_id} className="flex items-center gap-2">
                          <Link
                            href={`/paper/${item.paper_id}`}
                            prefetch={false}
                            className="min-h-[44px] min-w-0 flex-1 text-sm hover:underline"
                          >
                            <span className="block truncate font-medium">
                              {item.title || item.course_code || "Question paper"}
                            </span>
                            <span className="block text-xs" style={{ color: "var(--color-text-muted)" }}>
                              {[item.course_code, item.year].filter(Boolean).join(" · ")}
                            </span>
                          </Link>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label="Remove from collection"
                            onClick={() =>
                              void call("DELETE", {
                                collectionId: collection.id,
                                paperId: item.paper_id,
                              })
                            }
                            className="btn min-h-[44px] shrink-0 px-3 text-sm disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && newName.trim()) {
              void call("POST", { name: newName }).then((ok) => ok && setNewName(""));
            }
          }}
          maxLength={60}
          placeholder="New collection"
          aria-label="New collection name"
          className="min-h-[48px] min-w-0 flex-1 rounded-[var(--radius-sm)] border border-outline-variant/30 bg-transparent px-3 text-sm"
        />
        <button
          type="button"
          disabled={busy || !newName.trim()}
          onClick={() =>
            void call("POST", { name: newName }).then((ok) => ok && setNewName(""))
          }
          className="btn-primary min-h-[48px] shrink-0 rounded-[var(--radius-sm)] px-4 text-sm font-black disabled:opacity-50"
        >
          Create
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
