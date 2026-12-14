/**
 * Bounded In-Memory LRU Micro-Cache & In-Flight Request Coalescer
 * - Prevents thundering herd database queries when thousands of concurrent users
 *   load dashboards, reports, categories, or unread notification counts simultaneously.
 * - Strictly caps memory usage (MAX_ENTRIES) and provides prefix-based invalidation
 *   on writes so users always see immediate updates after mutating data.
 */
class BoundedCache {
  constructor(maxEntries = 5000) {
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.inflight = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = 15000) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  /**
   * Coalesces concurrent identical reads into one DB operation and caches the result.
   */
  async getOrCompute(key, ttlMs, computeFn) {
    const hit = this.get(key);
    if (hit !== undefined) {
      return { data: hit, cached: true };
    }

    if (this.inflight.has(key)) {
      const shared = await this.inflight.get(key);
      return { data: shared, cached: true };
    }

    const promise = (async () => {
      try {
        const result = await computeFn();
        if (result !== undefined && ttlMs > 0) {
          this.set(key, result, ttlMs);
        }
        return result;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    const data = await promise;
    return { data, cached: false };
  }

  invalidatePrefix(prefix) {
    if (!prefix) return;
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
      }
    }
  }

  invalidateUser(userId) {
    if (!userId) return;
    const uid = String(userId);
    for (const k of this.store.keys()) {
      if (k.includes(`:${uid}:`) || k.endsWith(`:${uid}`)) {
        this.store.delete(k);
      }
    }
  }

  clear() {
    this.store.clear();
    this.inflight.clear();
  }

  stats() {
    return {
      entries: this.store.size,
      maxEntries: this.maxEntries,
      inflight: this.inflight.size,
    };
  }
}

const appCache = new BoundedCache(Number(process.env.MEMORY_CACHE_MAX_ENTRIES) || 5000);

module.exports = { BoundedCache, appCache };
