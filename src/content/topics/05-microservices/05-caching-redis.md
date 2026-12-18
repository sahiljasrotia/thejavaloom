---
slug: caching-redis
title: Caching Strategies & Redis
level: Advanced
readTime: 14
tags: cache-aside, Redis, Caffeine, invalidation, stampede, distributed lock
summary: Cache patterns, Spring's cache abstraction, invalidation and consistency, stampede protection, Redis data structures and the truth about distributed locks.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Caching & Redis in 2 minutes",
 "cards": [
  {
   "emoji": "📦",
   "title": "Cache-aside",
   "text": "Read the cache → miss → read the DB → store in the cache with a TTL. On write: update the DB, then **delete** the cache entry.",
   "tone": "info"
  },
  {
   "emoji": "⏳",
   "title": "Always set a TTL",
   "text": "Every cached value eventually expires. It limits staleness and memory. Add jitter so keys don't all expire at once.",
   "punch": "No TTL = stale forever.",
   "tone": "warn"
  },
  {
   "emoji": "🐘",
   "title": "Stampede",
   "text": "A hot key expires → 1,000 requests miss at once → all hit the DB → it melts. Fix: single-flight locking, early refresh, stale-while-revalidate.",
   "tone": "bad"
  },
  {
   "emoji": "🧰",
   "title": "Redis is more than key-value",
   "text": "Sorted sets (leaderboards), hashes, streams, HyperLogLog (unique counts), counters with `INCR`, rate limiting with Lua.",
   "tone": "ok"
  },
  {
   "emoji": "🔐",
   "title": "Distributed locks: careful",
   "text": "A Redis lock can expire while you still hold it (GC pause!). For correctness, use **fencing tokens** or a database constraint.",
   "tone": "warn"
  },
  {
   "emoji": "🏠",
   "title": "Local or Redis?",
   "text": "Local (Caffeine): nanoseconds, but per-instance copies. Redis: shared, but a network hop. Often both: L1 local + L2 Redis.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "A popular product's cache entry expires and the database CPU spikes to 100%. What is this, and the fix?",
  "options": [
   "Cache pollution; add more memory",
   "A memory leak; restart Redis",
   "A hot partition; shard the DB",
   "A cache stampede; let one request rebuild while the others wait or get slightly stale data"
  ],
  "answer": 3,
  "why": "Every request missed at once and went to the DB. Single-flight or early refresh means only one request rebuilds the value."
 }
}
```

## Start here: the mental model

**In one sentence:** a cache keeps copies of expensive-to-get data close by so most requests skip the slow path — the hard parts are deciding when copies go stale, and what happens when many requests miss at the same moment.

**An analogy: a coffee shop's pre-made sandwiches.**

- Making a sandwich to order takes 3 minutes (the database query). Keeping a few ready in the fridge (the cache) serves most customers in seconds.
- Each sandwich has a "sell by" time (**TTL**). After that it's thrown out and a fresh one is made on the next order (**cache-aside**).
- When the recipe changes, you throw out the old sandwiches immediately (**invalidation**) rather than updating them in place.
- If every sandwich expires at 12:00 sharp and 50 customers walk in at 12:01, the kitchen gets 50 orders at once (**stampede**). Better: stagger expiry times (**jitter**), let one person make the batch while others wait (**single-flight**), or make fresh ones before the old ones expire (**refresh-ahead**).

**Why seniors get asked about it.** Caching is easy to add and easy to get wrong: stale data after updates, caches that grow until memory runs out, stampedes that knock over the database, and "distributed locks" in Redis that aren't as safe as people think.

**How to think about it:** *How stale may this data be? How do I invalidate it? What happens when it's missing? Local (Caffeine) or shared (Redis)?*

## Key terms

| Term | Plain meaning |
|---|---|
| Hit / miss | Found in the cache / not found |
| Hit ratio | Share of requests served from the cache |
| TTL | Time-to-live: how long an entry stays valid |
| Eviction | Removing entries to make room (LRU, LFU, size-based) |
| Cache-aside | App reads cache, loads from DB on miss, deletes the entry on write |
| Write-through / write-behind | Write to cache and DB together / to cache first, DB later |
| Invalidation | Removing or expiring entries when the source changes |
| Stampede (thundering herd) | Many concurrent misses for the same key hitting the DB |
| Single-flight | Only one caller loads a missing key; others wait for its result |
| Caffeine | High-performance in-process Java cache |
| Redis | In-memory data store used as a shared cache and more |
| Fencing token | Increasing number that lets a resource reject stale lock holders |

## Patterns

| Pattern | Flow | Notes |
|---|---|---|
| **Cache-aside** (lazy) | Read: cache → miss → DB → populate. Write: DB then **delete** cache | Most common; app controls it |
| Read-through | Cache library loads on miss | Caffeine `LoadingCache` |
| Write-through | Write to cache and DB synchronously | Consistent, slower writes |
| Write-behind | Write to cache, flush to DB async | Fast, risk of loss |
| Refresh-ahead | Refresh hot keys before expiry | Caffeine `refreshAfterWrite` |

**Delete, don't update, on write** — concurrent writers updating the cache can leave it stale in the wrong order. Even delete has a race (reader loads old value after delete) → short TTLs, versioned keys, or delayed double-delete for critical data.

## Spring cache abstraction

```java
@Cacheable(cacheNames = "products", key = "#id", unless = "#result == null", sync = true)
public ProductView get(long id) { ... }

@CacheEvict(cacheNames = "products", key = "#cmd.id")
@Transactional
public void update(UpdateProduct cmd) { ... }      // evicts on return — possibly before COMMIT
```

The eviction runs when the method returns — **before the transaction commits** if the cache advice is inside the TX advice → another thread may repopulate the old value. Options: evict in `@TransactionalEventListener(AFTER_COMMIT)`, or `TransactionAwareCacheManagerProxy` (`RedisCacheManager.builder().transactionAware()`).

Same proxy rules apply: self-invocation bypasses caching. Configure TTLs per cache (`RedisCacheConfiguration.entryTtl`), serializers (JSON with type info or explicit), key prefixes per service/version.

## Stampede (thundering herd)

A hot key expires; 1000 requests miss concurrently and hit the DB. Mitigations:
- `sync = true` / Caffeine's per-key loading (single flight in-process).
- Distributed: lock per key (`SET key:lock NX PX 5000`) with others serving stale.
- **TTL jitter** so keys don't expire together; refresh-ahead / probabilistic early expiration.

## Redis beyond key-value

| Structure | Use |
|---|---|
| String + `INCR`/`EXPIRE` | Counters, fixed-window rate limits |
| Hash | Object fields, sessions (Spring Session) |
| Sorted set | Leaderboards, sliding-window rate limits, delayed jobs |
| Set | Uniques, tags |
| List / Stream | Queues; Streams have consumer groups |
| HyperLogLog | Approximate unique counts |
| Pub/Sub | Fire-and-forget notifications (no persistence) |

Lua scripts / `MULTI` for atomic multi-step ops. Single-threaded command execution → avoid `KEYS *`, big `HGETALL`, huge values (> ~100 KB). Use `SCAN`.

High availability: Sentinel (failover) or **Redis Cluster** (16384 hash slots, sharding; multi-key ops need hash tags `{user:42}`). Replication is **async** → acknowledged writes can be lost on failover.

## Distributed locks — be careful

`SET lock:x <token> NX PX 30000` + compare-and-delete Lua script on release. Problems: GC pause or network delay past TTL → two holders. **Redlock** is debated (Kleppmann vs antirez). If correctness matters, use **fencing tokens** (monotonic number checked by the resource) or a DB/ZooKeeper/etcd-based lock; better yet, design to not need a lock (idempotency, unique constraints, single-writer partitioning via Kafka keys). ShedLock is fine for "run this scheduled job on one node".

## Worked example: the product cache that went stale and then melted the DB

**Situation.** A catalog service caches product details in Redis with `@Cacheable("products")`, TTL 1 hour.

**Problem 1 — stale prices after updates.**

```java
@CacheEvict(cacheNames = "products", key = "#cmd.id")
@Transactional
public void updatePrice(UpdatePrice cmd) { … }
```

The evict runs when the method returns — *before* the transaction commits. In that gap, another request misses the cache, reads the **old** row and puts it back for an hour.

**Fix.** Evict after commit:

```java
@Transactional
public void updatePrice(UpdatePrice cmd) {
    products.updatePrice(cmd.id(), cmd.price());
    events.publishEvent(new ProductChanged(cmd.id()));
}

@TransactionalEventListener(phase = AFTER_COMMIT)
void evict(ProductChanged e) { cacheManager.getCache("products").evict(e.id()); }
```

(Or configure a transaction-aware cache manager.)

**Problem 2 — stampede after a deploy.** A deploy flushed the cache; at 2,000 req/s for the top products, hundreds of concurrent misses hit the database at once and query latency went from 5 ms to 2 s.

**Fixes, in order of impact.**

1. `@Cacheable(cacheNames = "products", sync = true)` — single-flight per key inside each instance.
2. TTL jitter (e.g. 50–70 minutes) so keys don't expire together.
3. A small local Caffeine cache (30 s) in front of Redis for the hottest products.
4. Warm the top 1,000 products after deploy, before taking traffic.

**How to tell it in an interview.** "We fixed stale reads by evicting after commit, and the stampede with single-flight loading, TTL jitter and a short local L1 cache. Cache design is about invalidation and miss behaviour, not just adding `@Cacheable`."

## Cheat sheet

- **Default pattern: cache-aside** with TTLs; **delete on write, don't update.**
- **Evict after commit,** not before.
- **Bound every cache** (size and TTL); unbounded maps are memory leaks.
- **Stampedes:** single-flight (`sync = true`), TTL jitter, refresh-ahead, warm-up.
- **Local (Caffeine) = nanoseconds, per pod; Redis = shared, ~1 ms;** often use both.
- **Redis:** avoid `KEYS *` and huge values; use the right structure (hash, sorted set, stream).
- **Redis locks are not safe for correctness** on their own — use fencing tokens, DB constraints, or avoid locks.
- **Same proxy rule as other annotations:** self-invocation bypasses `@Cacheable`.

<!-- signals -->
- Defaults to cache-aside with delete-on-write and explains the race conditions.
- Knows Spring's evict-before-commit problem and fixes.
- Handles stampedes (single-flight, jitter, stale-while-revalidate).
- Is skeptical of Redis locks for correctness and knows fencing tokens.

<!-- pitfalls -->
- Caching without TTL and without an invalidation plan.
- Caching entities (lazy proxies) or huge objects in Redis with Java serialization.
- Treating Redis as a durable primary store without persistence/replication guarantees.
- Using Redis locks for money movement.

<!-- questions -->
### Q: How do you keep a cache consistent with the database?
Accept bounded staleness and design for it: cache-aside with TTLs; on writes, commit the DB first then delete the key (after commit); for multi-instance local caches, broadcast invalidations (Redis pub/sub, Kafka, or CDC-driven invalidation from Debezium which catches writes from any source). For strict consistency needs, don't cache, or use versioned keys / read-through with short TTL. Monitor hit ratio and staleness.

### Q: [Expert] Why are Redis-based distributed locks unsafe for some use cases?
A lock with a TTL assumes the holder finishes before expiry. A long GC pause, CPU starvation, or network partition can make the holder believe it still has the lock after it expired and another client acquired it — two writers. Async replication means a lock acquired on a master can be lost during failover. Redlock reduces some risks but relies on timing assumptions. For correctness, use fencing tokens validated by the protected resource, a consensus-based store (etcd/ZooKeeper), DB row locks/unique constraints, or eliminate the need via partitioned single-writer designs.

### Q: How would you implement rate limiting with Redis?
Fixed window: `INCR key:{user}:{minute}` + `EXPIRE` (simple, bursty at boundaries). Sliding window log: sorted set of timestamps per user, `ZREMRANGEBYSCORE` old entries, `ZCARD`, `ZADD` — accurate but memory heavy. Token bucket: store tokens and last refill time, update atomically via Lua (Bucket4j/Spring Cloud Gateway's `RedisRateLimiter`). Return 429 with `Retry-After` and rate-limit headers.

### Q: [Core] What is cache-aside?
The application checks the cache first; on a miss it loads from the database and stores the result in the cache with a TTL; on updates it writes the DB and invalidates the cache entry. The cache holds only data that's actually requested.
