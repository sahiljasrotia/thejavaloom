---
slug: performance-tuning
title: Performance Tuning & Production Readiness
level: Expert
readTime: 13
tags: HikariCP, profiling, graceful shutdown, Kubernetes, capacity
summary: A systematic approach to performance — measuring, profiling, connection pool sizing, Tomcat/thread tuning, graceful shutdown and running Spring Boot well on Kubernetes.
---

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
