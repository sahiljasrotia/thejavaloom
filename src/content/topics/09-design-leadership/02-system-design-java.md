---
slug: system-design-java
title: System Design Rounds for Java Engineers
level: Expert
readTime: 20
tags: system design, LLD, HLD, rate limiter, URL shortener, scalability
summary: A repeatable framework for HLD and LLD rounds, back-of-the-envelope maths, and worked designs (rate limiter, URL shortener, notification service) with Spring/Java implementation choices.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "System design rounds in 2 minutes",
 "cards": [
  {
   "emoji": "🗺️",
   "title": "Follow a framework",
   "text": "Requirements → estimates → API → data model → high-level design → deep dive → trade-offs. Say out loud where you are.",
   "tone": "info"
  },
  {
   "emoji": "❓",
   "title": "Clarify first",
   "text": "Who uses it, how many, read- or write-heavy, latency and consistency needs. 5 minutes of questions beats 40 minutes of the wrong design.",
   "punch": "Requirements before boxes.",
   "tone": "ok"
  },
  {
   "emoji": "🧮",
   "title": "Back-of-the-envelope",
   "text": "1 day ≈ 100k seconds. 10M requests/day ≈ 115/s average; plan for 2–3× peak. Do the maths out loud.",
   "tone": "info"
  },
  {
   "emoji": "🚦",
   "title": "Rate limiter",
   "text": "Token bucket in Redis with an atomic Lua script, keyed by user. Decide what happens when Redis is down: fail open or closed.",
   "tone": "ok"
  },
  {
   "emoji": "🔗",
   "title": "URL shortener",
   "text": "Generate an ID (counter + base62, or random + collision check), heavy caching for reads, 301 vs 302 decides whether you see analytics.",
   "tone": "info"
  },
  {
   "emoji": "⚖️",
   "title": "Name the trade-offs",
   "text": "Every choice costs something: consistency vs availability, cost vs latency. Seniors say what they'd give up, and why.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "An interviewer says “design a notification service”. What's your first move?",
  "options": [
   "Clarify requirements: channels, volume, latency, delivery guarantees, preferences",
   "Draw Kafka and microservices",
   "Pick a database",
   "Write the API in Java"
  ],
  "answer": 0,
  "why": "Scope and numbers drive every later decision. Designing before clarifying is the most common reason candidates fail."
 }
}
```

## Start here: the mental model

**In one sentence:** a system design interview tests whether you can turn a vague product idea into a working architecture by asking the right questions, estimating the scale, sketching the main components, and then going deep on the one or two parts that are genuinely hard — while explaining your trade-offs.

**An analogy: an architect designing a house.** A good architect doesn't start drawing walls. They ask: how many people live here, what's the budget, which rooms matter most, what's the climate? Then a rough floor plan, then detailed plans for the tricky parts (the staircase, the load-bearing wall), and they explain why they chose them. A system design round works the same way:

1. **Requirements** — what must it do, and how well (scale, latency, availability, consistency)?
2. **Estimates** — requests per second, storage per year, read/write ratio.
3. **API and data model** — what are the operations and the main entities?
4. **High-level design** — the boxes and arrows.
5. **Deep dives** — the hardest 1–2 parts, failure modes, and how you'd operate it.
6. **Wrap-up** — trade-offs, monitoring, how it evolves.

**What changes at 9+ years.** You're expected to *drive* the conversation, state assumptions out loud, quantify, and talk about operability and cost — not just draw more boxes.

## Key terms

| Term | Plain meaning |
|---|---|
| Functional requirements | What the system does (shorten URLs, send notifications) |
| Non-functional requirements | How well: scale, latency, availability, consistency, cost |
| QPS / RPS | Queries / requests per second |
| Back-of-the-envelope | Quick order-of-magnitude estimates |
| Horizontal scaling | Adding more machines instead of bigger ones |
| Sharding / partitioning | Splitting data across nodes by a key |
| Replication | Keeping copies of data on several nodes |
| CAP / PACELC | Trade-offs between consistency, availability and latency under partitions |
| Read-your-writes | A user always sees their own latest changes |
| Idempotency | Safe to repeat an operation |
| Token bucket | Rate-limiting algorithm that allows bursts up to a bucket size |
| Hot key / hot partition | One key or shard receiving a disproportionate share of traffic |

## The framework (45–60 min)

| Phase | Time | Output |
|---|---|---|
| 1. Requirements | 5–8 min | Functional scope, **non-functional** (scale, latency, availability, consistency), out-of-scope |
| 2. Estimates | 3–5 min | QPS (avg/peak), storage/yr, bandwidth, cache size |
| 3. API & data model | 5–8 min | Endpoints/events, entities, access patterns |
| 4. High-level design | 10–15 min | Boxes & arrows: clients, LB, services, stores, queues, caches |
| 5. Deep dives | 15 min | Bottlenecks, the 1–2 hardest parts, failure modes |
| 6. Wrap-up | 3–5 min | Trade-offs, monitoring, evolution |

**At 9+ years, the interviewer is grading judgement**: driving the conversation, stating assumptions, quantifying, discussing trade-offs, operability and cost — not drawing the most boxes.

## Back-of-the-envelope cheat sheet

- 1 day ≈ 86,400 s ≈ 10⁵ s. 1M req/day ≈ 12 QPS. 100M/day ≈ 1.2K QPS; peak ≈ 2–3× avg.
- Memory ~100 ns · SSD random read ~100 µs · same-DC round trip ~0.5 ms · cross-region ~50–150 ms.
- One well-tuned Spring Boot pod: ~1–5K simple req/s; Postgres primary: ~10K+ simple writes/s; Kafka broker: 100s MB/s.
- Storage: 1 KB × 100M rows/day ≈ 100 GB/day ≈ 36 TB/yr (before replication).

## Worked LLD: distributed rate limiter

Requirements: per-API-key limits (e.g. 100 req/min), low latency (< 2 ms overhead), works across 50 gateway pods.

```java
public interface RateLimiter { Decision tryAcquire(String key, int permits); }
public record Decision(boolean allowed, long remaining, Duration retryAfter) {}

// Token bucket in Redis, atomic via Lua (refill lazily on each call)
final class RedisTokenBucket implements RateLimiter {
    private static final RedisScript<List> SCRIPT = RedisScript.of(new ClassPathResource("token_bucket.lua"), List.class);
    private final StringRedisTemplate redis; private final Clock clock; private final Limits limits;

    public Decision tryAcquire(String key, int permits) {
        Limit l = limits.forKey(key);
        List<Long> r = redis.execute(SCRIPT, List.of("rl:{" + key + "}"),
            String.valueOf(l.capacity()), String.valueOf(l.refillPerSecond()),
            String.valueOf(clock.millis()), String.valueOf(permits));
        return new Decision(r.get(0) == 1, r.get(1), Duration.ofMillis(r.get(2)));
    }
}
```

Deep-dive points: algorithm choice (token bucket vs sliding window), atomicity (Lua), hot keys (local pre-check with Caffeine + periodic sync for very high-volume keys), Redis failure (**fail open** vs fail closed — usually open with local fallback limits), clock skew (use Redis `TIME` or server-side time), headers (`RateLimit-Remaining`, `Retry-After`), config per tier.

## Worked HLD: URL shortener (classic warm-up)

- Writes 100/s, reads 10K/s (100:1). 5-year storage: 100 × 86400 × 365 × 5 ≈ 16B URLs × 500 B ≈ 8 TB.
- **ID generation**: base62 of a 64-bit ID (7 chars ≈ 3.5 × 10¹²). Options: DB sequence with range allocation per instance (each pod grabs blocks of 10K), Snowflake-style IDs (timestamp + worker + sequence), or random + collision check. Avoid hashing the URL (collisions, enumeration).
- Store: key-value (DynamoDB/Cassandra) or sharded Postgres keyed by code.
- Reads: CDN/edge cache + Redis cache-aside (Zipf distribution → high hit rate); `301` (cacheable, loses analytics) vs `302`.
- Analytics: emit click events to Kafka asynchronously, aggregate in a stream processor; don't block redirects.

## Worked HLD: notification service

Ingest API → validate & dedupe (idempotency key) → persist request → Kafka topic per channel (email/SMS/push) partitioned by userId → channel workers apply user preferences, templates, **rate limits per provider**, retries with back-off, DLT → provider adapters (SES, Twilio, FCM) with circuit breakers and failover → delivery status events → status store + webhooks. Priorities via separate topics (OTP vs marketing). Scheduling via a delay queue (Redis sorted set or DB `SKIP LOCKED` polling).

## Topics to have opinions on

SQL vs NoSQL by access pattern · sharding keys and hot partitions · replication & read replicas (replication lag → read-your-writes) · CAP/PACELC · consistent hashing · idempotency everywhere · sync vs async · multi-region active-passive vs active-active · cost.

## Worked example: a 45-minute "design a notification service" round

**1 · Requirements (5 min).** Ask, then confirm:

- Channels: email, SMS, push. Triggered by other services (order shipped, password reset).
- Scale: 50M notifications/day, peaks of 5× during sales.
- OTPs must arrive in < 10 s; marketing can wait minutes.
- No duplicates for transactional messages; respect user preferences and quiet hours.

**2 · Estimates (3 min).** 50M / 86,400 ≈ 600/s average, ~3,000/s at peak. Each record ~1 KB → 50 GB/day of history → keep 90 days hot (~4.5 TB), archive the rest.

**3 · API (3 min).**

```http
POST /v1/notifications
Idempotency-Key: …
{ "userId": "u1", "template": "ORDER_SHIPPED", "channel": "EMAIL", "priority": "HIGH", "data": {…} }
→ 202 Accepted { "id": "n-123" }
```

**4 · High-level design (10 min).** API validates, deduplicates by idempotency key and stores the request → Kafka topics per priority (`otp`, `transactional`, `marketing`), partitioned by userId → channel workers apply preferences and templates → provider adapters (SES, Twilio, FCM) with per-provider rate limits and circuit breakers → delivery status events update a status store and fire webhooks.

**5 · Deep dives (15 min).**

- **Priority:** separate topics and consumer groups so a marketing blast can't delay OTPs.
- **Provider outage:** circuit breaker per provider, failover to a secondary SMS provider, retry with back-off, DLT after N attempts.
- **Duplicates:** idempotency key at the API; workers record `(notificationId, channel)` before sending; provider idempotency where supported.
- **Rate limits:** token bucket per provider and per user (no more than 5 marketing messages/day).

**6 · Wrap-up (3 min).** SLOs (p99 OTP latency, delivery success rate), dashboards on consumer lag per topic, cost (SMS is the expensive channel — prefer push), and what you'd build next (scheduling, A/B templates).

**How to tell it.** Narrate your choices: "I'm splitting topics by priority because the real risk is a marketing blast delaying OTPs."

## Cheat sheet

- **Clarify before drawing:** functional scope, scale, latency, availability, consistency, out of scope.
- **Quick maths:** 1M/day ≈ 12/s; peak ≈ 2–5× average; 1 KB × 100M/day ≈ 100 GB/day.
- **Default building blocks:** load balancer → stateless services → cache → database (+ replicas) → queue for async work.
- **Spend your time on the hard part,** not the CRUD.
- **Always cover failure modes:** timeouts, retries, idempotency, DLTs, back-pressure.
- **Data choice by access pattern:** relational for transactions, key-value for hot lookups, search engines for text.
- **Name trade-offs explicitly** ("I'm choosing availability over strict consistency here because…").
- **Finish with SLOs, monitoring and evolution.**

<!-- signals -->
- Drives the interview with a clear structure and quantifies with estimates.
- Focuses deep dives on the genuinely hard parts and discusses failure modes and operability.
- Maps abstract components to concrete Java/Spring choices (Redis+Lua, Kafka partitioning, Resilience4j, Testcontainers to validate).
- Articulates trade-offs and alternatives instead of a single "right" design.

<!-- pitfalls -->
- Jumping into boxes before clarifying requirements and scale.
- Buzzword soup (Kafka + Cassandra + K8s + GraphQL) without justification.
- Ignoring failure handling, monitoring and data migration.
- Spending 20 minutes on the easy CRUD part.

<!-- questions -->
### Q: How would you design a rate limiter for a public API?
Clarify: per user/API key/IP? Limits and burst tolerance? Single region? Overhead budget? Then: token bucket for burst-friendly limits (or sliding window counter for smoother enforcement), enforced at the gateway (Spring Cloud Gateway filter or Envoy) with state in Redis using an atomic Lua script keyed by `{apiKey}` (hash tag for cluster). Return 429 with `Retry-After` and rate-limit headers. Handle Redis outage by failing open with conservative in-memory per-pod limits; hot keys via local token pre-allocation. Configurable limits per plan, metrics on rejections, and tests for concurrency (Testcontainers Redis).

### Q: [Expert] How do you generate unique IDs at scale without a single bottleneck?
Options: (1) DB sequences with **hi/lo or block allocation** — each instance reserves ranges (e.g. 10K) and hands them out in memory; simple, mostly ordered, DB only touched occasionally. (2) **Snowflake**: 41-bit timestamp + 10-bit worker ID + 12-bit sequence — k-ordered, no coordination beyond assigning worker IDs (via config, ZooKeeper, or k8s ordinal); handle clock moving backwards. (3) **UUIDv7** — time-ordered 128-bit, no coordination, index-friendly compared to v4; larger keys. Pick based on ordering needs, size constraints (URL length), and exposure (don't leak volume via sequential IDs publicly).

### Q: How do you handle read-your-writes when using read replicas?
Route reads that follow a user's own write to the primary for a short window (session flag/cookie with timestamp), or track the replication position (LSN/GTID) of the write and only read from replicas that have caught up, or return the updated entity in the write response so the client doesn't need to re-read. Spring can route with `AbstractRoutingDataSource` + `@Transactional(readOnly = true)` for replica-eligible queries.

### Q: [Advanced] SQL or NoSQL for an order-management system?
Orders need transactions across order + lines + payments state, constraints, and flexible queries for operations/reporting → relational (Postgres) is the default, scaled with read replicas, partitioning by date, and sharding by customer/tenant only when needed. NoSQL fits specific access patterns: a key-value store for high-volume lookups (carts, sessions), document stores for flexible catalogs, wide-column stores for time-series events. Choose per bounded context based on access patterns, consistency, and team expertise.
