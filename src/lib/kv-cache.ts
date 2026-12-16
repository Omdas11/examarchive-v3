import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Only the cache is optional. Run the loader once and preserve its result or error. */
export async function readThroughCache<T>(
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<T> {
  let kv: KVNamespace | undefined;
  try {
    const { env } = await getCloudflareContext({ async: true });
    kv = env.CACHE;
    if (kv) {
      const cached = await kv.get<T>(key, "json");
      if (cached !== null) return cached;
    }
  } catch {
    // Skip the write if the binding or cache read failed.
    kv = undefined;
  }

  const value = await load();
  if (kv) {
    try {
      await kv.put(key, JSON.stringify(value), { expirationTtl: ttl });
    } catch {
      // A failed refresh must not repeat a successful database query.
    }
  }
  return value;
}
