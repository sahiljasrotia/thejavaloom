---
slug: performance-tuning
title: Performance Tuning & Production Readiness
level: Expert
readTime: 18
tags: HikariCP, profiling, graceful shutdown, Kubernetes, capacity
summary: A systematic approach to performance — measuring, profiling, connection pool sizing, Tomcat/thread tuning, graceful shutdown and running Spring Boot well on Kubernetes.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Performance tuning in 2 minutes",
 "cards": [
  {
   "emoji": "🔬",
   "title": "Measure first",
   "text": "Measure → hypothesise → change **one** thing → measure again. Use a profiler (async-profiler, JFR), not guesses.",
   "punch": "No measurement, no tuning."
  },
  {
   "emoji": "🗄️",
   "title": "It's usually the database",
   "text": "Slow queries, missing indexes, N+1, and a pool that's too small **or too big**. Check there first.",
   "tone": "warn"
  },
  {
   "emoji": "🏊",
   "title": "Pool sizing",
   "text": "A Hikari pool of about **(cores × 2) + disks** per DB is often enough. 200 connections per instance overwhelms the database.",
   "tone": "info"
  },
  {
   "emoji": "🧯",
   "title": "Timeouts everywhere",
   "text": "Without timeouts, one slow dependency eats every Tomcat thread and the whole service stops answering.",
   "tone": "bad"
  },
  {
   "emoji": "🛑",
   "title": "Graceful shutdown on Kubernetes",
   "text": "`server.shutdown=graceful` plus a short `preStop` sleep, so the load balancer stops sending traffic before the pod dies.",
   "punch": "No dropped requests on deploy.",
   "tone": "ok"
  },
  {
   "emoji": "⚡",
   "title": "Cheap wins",
   "text": "Cache hot reads, batch writes, stream big responses, cut log noise, and size the JVM for the container.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "A service falls over at 400 req/s with threads all stuck waiting. Profiling shows them waiting on a downstream HTTP call. First fix?",
  "options": [
   "Add more Tomcat threads",
   "Increase the heap",
   "Switch GC",
   "Add connect and read timeouts (plus a circuit breaker) on the downstream call"
  ],
  "answer": 3,
  "why": "Without timeouts, slow calls hold threads forever. More threads just delay the collapse."
 }
}
```

## Start here: the mental model

**In one sentence:** performance work is finding the *one* resource that limits throughput or latency right now (the bottleneck), fixing that, measuring again — and only then moving on.

**An analogy: a motorway.** Traffic flows at the speed of the narrowest section. Widening every other stretch of road does nothing while one lane is closed at the bridge. In a Spring Boot service the "bridge" is usually one of:

- the **database** (slow queries, too many connections, lock waits),
- a **downstream service** (slow, or no timeouts),
- a **pool** (threads, HTTP connections, DB connections) that's too small *or* too large,
- **CPU** (including throttling in Kubernetes) or **GC** pauses.

**Little's Law** is the one formula worth memorising: *requests in flight = arrival rate × time each request takes*. At 400 requests/s and 250 ms each, you need capacity for ~100 concurrent requests — in threads, connections and the database.

**Why seniors get asked about it.** "Your service falls over at 400 req/s — what do you do?" is a classic senior question. Interviewers want a method (reproduce, measure saturation, profile, fix one thing, re-measure), not a list of JVM flags.

**The method in five steps:** reproduce with production-like load and data → watch saturation metrics as load increases → profile at the knee of the curve → fix the biggest contributor → add a regression test or alert.

## Key terms

| Term | Plain meaning |
|---|---|
| Throughput | Work completed per second |
| Latency (p50/p95/p99) | Response time for the median / slowest 5% / slowest 1% of requests |
| Bottleneck | The resource that limits the whole system |
| Saturation | A resource is fully used and work starts queueing |
| Little's Law | In-flight = rate × time; the basis for sizing pools |
| HikariCP | Spring Boot's default JDBC connection pool |
| Connection timeout | How long a request waits for a pooled connection before failing |
| Profiler | Tool showing where CPU time / allocations / waits go (async-profiler, JFR) |
| Flame graph | Visualisation of profiled stack traces |
| CPU throttling | Kubernetes pausing a container that used its CPU quota |
| Graceful shutdown | Finishing in-flight requests before the process exits |
| Load shedding | Rejecting work early when overloaded, to protect the rest |

## The method: measure → hypothesize → change one thing → measure

1. Reproduce under realistic load (Gatling/k6/JMeter) with production-like data volumes.
2. Find the **bottleneck** (Theory of Constraints): CPU? GC? lock contention? DB? downstream? network?
3. Profile — **async-profiler** (CPU, alloc, lock, wall-clock flame graphs), **JFR** + JDK Mission Control.
4. Fix the biggest contributor; re-measure; keep a performance regression test.

## Database is usually the bottleneck

- Look at slow query logs and `EXPLAIN (ANALYZE, BUFFERS)`; add the right **composite indexes**; avoid `SELECT *`; kill N+1.
- **HikariCP sizing**: start small. PostgreSQL's guidance: `connections ≈ (cores × 2) + effective_spindles`. A pool of 10–20 often outperforms 100 (less contention in the DB). Total connections = pool × instances — 50 pods × 20 = 1000 connections may exceed `max_connections` → use PgBouncer.

```yaml
spring.datasource.hikari:
  maximum-pool-size: 16
  minimum-idle: 16            # fixed size pool
  connection-timeout: 2000    # fail fast instead of piling up requests
  max-lifetime: 1740000       # < DB/LB idle timeout
  leak-detection-threshold: 20000
```

## Web tier

```yaml
server:
  tomcat:
    threads.max: 200            # default; with virtual threads this matters less
    accept-count: 100           # OS backlog when all threads are busy
    connection-timeout: 5s
  shutdown: graceful
spring.lifecycle.timeout-per-shutdown-phase: 25s
server.compression.enabled: true
```

Response caching: HTTP caching headers/ETags, `@Cacheable` for expensive computations, CDN for public GETs.

## Caching in-process vs distributed

| | Caffeine (local) | Redis (distributed) |
|---|---|---|
| Latency | ~ns–µs | ~0.3–1 ms network |
| Consistency across pods | Each pod has its own copy | Shared |
| Use | Hot reference data, small sets | Sessions, rate limits, shared computed data |

Often both: L1 Caffeine with short TTL + L2 Redis.

## Graceful shutdown on Kubernetes

```diagram
{
 "type": "flow",
 "title": "Pod shutdown during a rolling deploy",
 "nodes": [
  {
   "id": "delete",
   "label": "Pod marked Terminating",
   "detail": "Kubernetes starts two things IN PARALLEL: removing the pod from Service endpoints, and running preStop + SIGTERM."
  },
  {
   "id": "prestop",
   "label": "preStop hook: sleep 10",
   "detail": "Buys time for kube-proxy, ingress controllers and load balancers to stop routing new requests to this pod."
  },
  {
   "id": "endpoints",
   "label": "Endpoints removed from Service / LB",
   "detail": "Asynchronous and eventually consistent across nodes and ingress controllers."
  },
  {
   "id": "sigterm",
   "label": "SIGTERM → Spring Boot",
   "detail": "Triggers the shutdown hook and graceful shutdown phases."
  },
  {
   "id": "ready",
   "label": "Readiness → REFUSING_TRAFFIC",
   "detail": "Boot flips the readiness state so probes fail."
  },
  {
   "id": "stop",
   "label": "Web server stops accepting connections",
   "detail": "`server.shutdown=graceful`."
  },
  {
   "id": "err",
   "label": "New requests still routed here → 502 / connection refused",
   "kind": "bad",
   "detail": "The race you get without preStop: the app stopped accepting before the load balancer stopped sending."
  },
  {
   "id": "drain",
   "label": "Drain in-flight requests",
   "sub": "≤ spring.lifecycle.timeout-per-shutdown-phase",
   "detail": "Requests already being processed are allowed to finish."
  },
  {
   "id": "close",
   "label": "Close pools, Kafka consumers commit offsets",
   "detail": "Beans destroyed in reverse dependency order."
  },
  {
   "id": "exit",
   "label": "Process exits 0",
   "kind": "ok",
   "detail": "Must happen before `terminationGracePeriodSeconds` (> preStop + shutdown timeout), or the kubelet sends SIGKILL."
  }
 ],
 "variants": [
  {
   "label": "preStop + graceful",
   "path": [
    "delete",
    "prestop",
    "endpoints",
    "sigterm",
    "ready",
    "stop",
    "drain",
    "close",
    "exit"
   ],
   "tone": "ok",
   "note": "Traffic is already gone when the server stops accepting: zero failed requests."
  },
  {
   "label": "no preStop",
   "path": [
    "delete",
    "sigterm",
    "ready",
    "stop",
    "err",
    "endpoints",
    "drain",
    "close",
    "exit"
   ],
   "tone": "bad",
   "note": "Every deploy produces a burst of 502s — graceful shutdown alone doesn't fix the routing race."
  }
 ]
}
```

Kubernetes removes the pod from endpoints **asynchronously**, so add a short `preStop` sleep (5–10 s) so the LB stops routing before the app stops accepting. `terminationGracePeriodSeconds` must exceed preStop + shutdown timeout.

## JVM in containers

- `-XX:MaxRAMPercentage=70-75` (leave room for off-heap), set `requests == limits` for memory.
- **CPU limits cause throttling** — the CFS quota can pause the whole JVM (including GC threads) for the rest of a 100 ms period → latency spikes. Prefer CPU requests without tight limits for latency-critical services, or size limits generously; set `-XX:ActiveProcessorCount` if needed.
- Startup CPU bursts: consider startup probes, CDS/AOT, and not scaling on CPU during startup.

## Capacity planning

Little's Law (`L = λW`) for concurrency; load test to find per-pod max sustainable RPS at SLO latency; HPA on a meaningful metric (RPS per pod, consumer lag) rather than CPU only; keep N+1/N+2 headroom across AZs.

## Common code-level wins

- Avoid `synchronized`/global locks on hot paths; reduce allocation (reuse builders, avoid boxing, Jackson `ObjectMapper` as singleton).
- Batch remote calls; parallelize independent I/O; set timeouts everywhere.
- Logging: async appenders, avoid DEBUG in hot loops.
- Serialization: avoid huge JSON payloads; paginate; consider Protobuf/gRPC for internal high-volume calls.

## Worked example: the service that fell over at 400 requests per second

**Symptom.** A quote service handles 300 req/s comfortably. At 400 req/s, p99 jumps from 120 ms to 6 s and errors appear: `SQLTransientConnectionException: Connection is not available, request timed out after 30000ms`.

**Step 1 — reproduce and watch saturation.** A Gatling ramp from 100 to 500 req/s, with dashboards open:

| Signal at 400 req/s | Value |
|---|---|
| Tomcat busy threads | 200 / 200 |
| Hikari active connections | 10 / 10 |
| Hikari pending threads | 180 |
| DB CPU | 35% |
| App CPU | 40%, no throttling |

The database isn't busy — requests are **queueing for connections**.

**Step 2 — why are connections held so long?** A JFR recording in wall-clock mode shows each request holds its connection for ~25 ms of SQL… plus 60 ms of an HTTP call to a currency service made **inside** the `@Transactional` method. The connection sits idle while waiting for HTTP.

**Step 3 — fix the cause.** Move the currency call outside the transaction (fetch the rate first, then open a short transaction to save). Connection hold time drops from ~85 ms to ~25 ms.

**Step 4 — size the pool from data, not hope.** Little's Law: 500 req/s × 0.025 s ≈ 12.5 busy connections → pool of 16 per pod. With 6 pods that's 96 connections, comfortably under the database's limit. `connection-timeout` lowered to 2 s so overload fails fast instead of piling up 30-second waits.

**Result.** Sustains 650 req/s at p99 140 ms on the same hardware.

**How to tell it in an interview.** "Saturation metrics showed requests queueing on Hikari while the database was idle. A profile showed an HTTP call inside the transaction holding connections. Moving it out cut hold time by 70%; then I sized the pool with Little's Law and set a short connection timeout to fail fast."

## Cheat sheet

- **Measure before tuning;** find the first resource to saturate.
- **Little's Law** sizes threads, pools and capacity: in-flight = rate × duration.
- **The database is usually the bottleneck:** indexes, N+1, short transactions, no remote calls inside them.
- **Connection pools: small and fast-failing** beat big and slow; total = pool × pods ≤ DB capacity.
- **Profile with async-profiler or JFR** (CPU, allocation, wall-clock, lock modes).
- **Kubernetes:** memory requests = limits, `MaxRAMPercentage`, beware tight CPU limits (throttling).
- **Graceful shutdown + preStop sleep** to avoid 502s on every deploy.
- **Load test in CI** for critical paths; alert on saturation (pending connections, queue depth).

<!-- signals -->
- Follows a measurement-driven method and names real profilers (async-profiler, JFR).
- Sizes connection pools from DB capacity × instance count, not "bigger is better".
- Knows CFS CPU throttling and graceful shutdown/preStop subtleties on Kubernetes.
- Connects capacity planning to SLOs and Little's Law.

<!-- pitfalls -->
- Tuning JVM flags before finding the bottleneck.
- Hikari pool of 100 per pod × many pods overwhelming the database.
- Tight CPU limits on JVM pods → tail latency spikes.
- No graceful shutdown → 502s on every deploy.

<!-- questions -->
### Q: A service handles 300 RPS fine but falls over at 400. How do you approach it?
Load test to reproduce, and watch saturation metrics as load ramps: thread pools (active/queue), Hikari (active, pending, acquire time), CPU and throttling, GC pause time and allocation rate, downstream latencies. The first resource to saturate is the bottleneck; latency rises nonlinearly near saturation (queueing theory). Profile at 350 RPS with async-profiler (wall-clock mode to see waits). Typical findings: DB connection starvation from slow queries, lock contention, retry storms, an unbounded queue. Fix, then define per-pod capacity and autoscaling thresholds with headroom.

### Q: [Expert] How do you size HikariCP for 30 pods talking to one PostgreSQL primary?
Start from DB capacity, not app demand: a DB with 16 cores might handle ~30–50 actively executing connections efficiently. Divide across pods: 30 pods × 5–10 connections = 150–300 — likely too many active backends; Postgres processes are heavyweight. Options: smaller per-pod pools (and shorter transactions), PgBouncer in transaction-pooling mode to multiplex, read replicas for read traffic, caching. Set `connection-timeout` low so requests fail fast rather than queue, and monitor `hikaricp.connections.pending` and DB active sessions.

### Q: Why do deployments cause errors even with graceful shutdown enabled?
Race between endpoint removal and process shutdown: Kubernetes sends SIGTERM and updates endpoints/ingress concurrently, so load balancers may still route new requests to a pod that already stopped accepting connections. Add a `preStop` hook sleep, ensure readiness fails first, keep `terminationGracePeriodSeconds` larger than preStop + shutdown phase, and make clients retry idempotent requests on connection errors. Also check that Kafka consumers commit offsets and in-flight async work is drained.

### Q: [Core] What is graceful shutdown in Spring Boot?
With `server.shutdown=graceful`, on shutdown the web server stops accepting new requests and waits up to `spring.lifecycle.timeout-per-shutdown-phase` for active requests to complete before the context closes beans (pools, consumers) in order.
