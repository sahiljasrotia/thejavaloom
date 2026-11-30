---
slug: caching-redis
title: Caching Strategies & Redis
level: Advanced
readTime: 10
tags: cache-aside, Redis, Caffeine, invalidation, stampede, distributed lock
summary: Cache patterns, Spring's cache abstraction, invalidation and consistency, stampede protection, Redis data structures and the truth about distributed locks.
---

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
