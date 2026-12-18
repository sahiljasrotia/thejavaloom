---
slug: spring-cloud
title: Spring Cloud & Platform Concerns
level: Advanced
readTime: 14
tags: Spring Cloud Gateway, Config, discovery, Kubernetes, service mesh
summary: Gateway, config, discovery and load balancing in the Spring Cloud ecosystem — and what to delegate to Kubernetes and a service mesh instead.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring Cloud in 2 minutes",
 "cards": [
  {
   "emoji": "🗺️",
   "title": "Spring Cloud vs Kubernetes",
   "text": "On Kubernetes, discovery, config and load balancing are often handled by the platform. Spring Cloud fills the gaps, or runs everything off-Kubernetes.",
   "tone": "info"
  },
  {
   "emoji": "🚪",
   "title": "Spring Cloud Gateway",
   "text": "The front door: routing, auth, rate limits, retries and header tweaks. Reactive and non-blocking.",
   "tone": "ok"
  },
  {
   "emoji": "⚙️",
   "title": "Config",
   "text": "Config Server, or Kubernetes ConfigMaps plus Secrets. Changing config should never require rebuilding the image.",
   "tone": "info"
  },
  {
   "emoji": "📞",
   "title": "Calling other services",
   "text": "Declarative HTTP clients (`@HttpExchange`, OpenFeign) plus client-side load balancing, with timeouts set explicitly.",
   "tone": "info"
  },
  {
   "emoji": "🕸️",
   "title": "Service mesh",
   "text": "Istio or Linkerd move mTLS, retries and traffic splitting into a sidecar. Powerful, with real operational cost.",
   "tone": "warn"
  },
  {
   "emoji": "🔀",
   "title": "Zero-downtime schema change",
   "text": "**Expand → migrate → contract:** add the new column, write both, backfill, switch reads, then drop the old one.",
   "punch": "Never rename a column in one step.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "How do you rename a database column without downtime when old and new app versions run side by side?",
  "options": [
   "ALTER TABLE RENAME during a deploy",
   "Expand/contract: add the new column, dual-write, backfill, switch reads, drop the old one later",
   "Stop all pods first",
   "Use a view"
  ],
  "answer": 1,
  "why": "During a rolling deploy both versions run. Every step must stay compatible with the version before it."
 }
}
```

## Start here: the mental model

**In one sentence:** a microservice platform needs a front door (API gateway), a way to find services, central configuration, safe deployments and secure service-to-service traffic — Spring Cloud provides Java building blocks for these, and Kubernetes or a service mesh often provides them at the platform level instead.

**An analogy: an office building.**

- **API gateway** = reception: one entrance, checks badges, sends visitors to the right floor, turns people away when the building is full.
- **Service discovery** = the building directory: "accounts is on floor 4", even after accounts moves.
- **Config server / ConfigMaps** = the shared notice board with current policies, instead of a copy taped inside every office.
- **Service mesh** = secure internal phone lines with automatic redial between every office.
- **Rolling / blue-green / canary deployments** = renovating one office at a time, building a second floor and switching over, or letting 5% of staff try the new layout first.

**Why seniors get asked about it.** Interviewers want to see that you pick the *right layer*: you shouldn't run Eureka on Kubernetes just because a tutorial did, put business logic in the gateway, or configure retries in three places. And that you can ship database changes without downtime.

**How to decide:** for each concern (routing, discovery, config, resilience, security), ask *does the platform already do this well?* Use Spring Cloud where it adds value the platform doesn't (programmable gateway/BFF, messaging abstraction, Vault integration).

## Key terms

| Term | Plain meaning |
|---|---|
| API gateway | Single entry point: routing, auth, rate limits, CORS |
| BFF | Backend-for-Frontend: a gateway tailored to one client (web, mobile) |
| Service discovery | Finding a service's current instances (Eureka, Consul, Kubernetes DNS) |
| Client-side load balancing | The caller picks an instance (Spring Cloud LoadBalancer) |
| Config server | Central, versioned configuration served to services |
| `@RefreshScope` | Beans re-created when configuration refreshes |
| Service mesh | Sidecars/ambient proxies providing mTLS, retries, traffic shifting |
| Rolling deployment | Replacing instances gradually |
| Blue/green | Two full environments; switch traffic at once |
| Canary | Sending a small share of traffic to the new version first |
| Expand/contract | Backward-compatible DB changes in steps for zero-downtime deploys |
| gRPC | Binary, schema-first RPC over HTTP/2 |

## The landscape in 2025+

| Concern | Spring Cloud | Kubernetes / platform alternative |
|---|---|---|
| API gateway | **Spring Cloud Gateway** (WebFlux or MVC variant) | Ingress/Gateway API, Envoy, Kong, cloud API GW |
| Config | **Spring Cloud Config** (git-backed), Vault | ConfigMaps/Secrets (`spring.config.import=kubernetes:`), External Secrets |
| Discovery | Eureka, Consul | Kubernetes Services/DNS |
| Client LB | Spring Cloud LoadBalancer | kube-proxy, mesh sidecars |
| Resilience | Spring Cloud Circuit Breaker (Resilience4j) | Mesh retries/timeouts/outlier detection |
| Messaging abstraction | Spring Cloud Stream (Kafka/Rabbit binders) | — |
| Declarative HTTP | OpenFeign (maintenance) | `@HttpExchange` interfaces (Spring 6) |

Senior take: on Kubernetes, **don't run Eureka** just because tutorials do. Use platform primitives for discovery and config, and keep Spring Cloud for what adds value (Gateway, Stream, Config/Vault when not on k8s).

## Spring Cloud Gateway

```yaml
spring.cloud.gateway.routes:
  - id: orders
    uri: lb://orders-service           # or http://orders.svc.cluster.local
    predicates: [ Path=/api/orders/** ]
    filters:
      - StripPrefix=1
      - name: RequestRateLimiter
        args: { redis-rate-limiter.replenishRate: 50, redis-rate-limiter.burstCapacity: 100,
                key-resolver: "#{@userKeyResolver}" }
      - name: CircuitBreaker
        args: { name: orders, fallbackUri: forward:/fallback/orders }
      - TokenRelay=                    # forward OAuth2 access token (BFF)
```

Gateway responsibilities: routing, authentication (validate token at edge), rate limiting, CORS, request/response rewriting, canary routing. Keep **business logic out** of the gateway.

## Configuration management

- Config Server: centralized, versioned in git, `/actuator/refresh` or Spring Cloud Bus for live refresh of `@RefreshScope` beans.
- Secrets in **Vault** (dynamic DB credentials, leases) or cloud secret managers.
- Prefer immutable config per deployment (redeploy to change) for auditability; live refresh only for feature flags/tuning.

## Inter-service communication

| | Sync REST/gRPC | Async messaging |
|---|---|---|
| Coupling | Temporal coupling (both must be up) | Decoupled in time |
| Latency | Immediate response | Eventual |
| Use | Queries, user-facing commands needing an answer | Events, workflows, fan-out, buffering spikes |

gRPC for high-throughput internal APIs (Protobuf, HTTP/2, streaming, deadlines). REST/JSON for public APIs.

## Service mesh

Sidecar (Envoy) or ambient (Istio ambient, Linkerd) handles mTLS, retries, timeouts, traffic splitting, telemetry — language-agnostic. Avoid double retries (app + mesh). Trade-off: operational complexity, latency per hop.

## Deployment strategies

Rolling (default) · Blue/green (instant switch, double capacity) · **Canary** (progressive % with automated analysis — Argo Rollouts/Flagger) · Feature flags to decouple deploy from release. Backward-compatible DB migrations (expand → migrate → contract) are what makes zero-downtime deploys possible.

## Worked example: renaming a column without downtime

**Requirement.** Rename `orders.shipping_note` to `delivery_notes`. The orders service runs 6 pods with rolling deploys; old and new versions will run side by side for several minutes.

**Why the obvious way breaks.** A Flyway migration `ALTER TABLE orders RENAME COLUMN shipping_note TO delivery_notes` runs before the new pods start. The 6 old pods still query `shipping_note` → every order read fails until the rollout finishes. Rollback is impossible because the old code can't run against the new schema.

**Expand/contract in four releases.**

| Release | Database | Code |
|---|---|---|
| 1 · Expand | `ADD COLUMN delivery_notes TEXT NULL` | Still reads/writes `shipping_note` |
| 2 · Dual-write | Backfill `delivery_notes` in batches | Writes both columns, reads the new one with fallback to the old |
| 3 · Switch | — | Reads and writes only `delivery_notes` |
| 4 · Contract | `DROP COLUMN shipping_note` | — |

At every step, the version currently running *and* the previous version work with the schema — so rolling deploys and rollbacks stay safe.

**Ship it safely.** Each release goes out as a canary: 10% of traffic for 10 minutes, with automated analysis comparing error rate and latency against the stable version (Argo Rollouts or Flagger), then 50%, then 100%.

**How to tell it in an interview.** "Never couple a breaking schema change to the code change. Expand, migrate, switch, contract — each step compatible with the previous version — and roll each out as a canary with automated analysis."

## Cheat sheet

- **On Kubernetes,** use Services/DNS for discovery and ConfigMaps/Secrets for config; skip Eureka.
- **Spring Cloud Gateway** for a programmable edge or BFF (routing, token relay, rate limits) — no business logic there.
- **Config:** immutable per deploy by default; live refresh only for tuning and flags; secrets in Vault or a cloud secret manager.
- **Sync (REST/gRPC) for queries,** async messaging for events, workflows and buffering.
- **Retries in one layer only** — app, gateway or mesh, not all three.
- **Deployments:** rolling (default), blue/green (instant rollback), canary (small blast radius + automated analysis).
- **Zero-downtime schema changes = expand → migrate → switch → contract.**
- **Feature flags** decouple deploying code from releasing features.

<!-- signals -->
- Chooses platform primitives vs Spring Cloud deliberately, avoiding redundant layers.
- Knows what belongs in a gateway and what doesn't.
- Discusses sync vs async trade-offs and gRPC vs REST.
- Connects zero-downtime deploys to expand/contract DB migrations and canary analysis.

<!-- pitfalls -->
- Eureka + Kubernetes Services + mesh all doing discovery.
- Business logic or aggregation sprawl in the gateway.
- Retries configured in client, mesh and gateway simultaneously.
- Breaking DB migrations deployed together with code (no rollback).

<!-- questions -->
### Q: On Kubernetes, which Spring Cloud components would you still use?
Kubernetes already provides service discovery (Services/DNS), load balancing, config (ConfigMaps/Secrets) and health-based routing, so Eureka, Ribbon/LoadBalancer and often Config Server are redundant. I'd still consider Spring Cloud Gateway (if we want a Java-programmable edge/BFF with token relay), Spring Cloud Stream (binder abstraction for messaging), Spring Cloud Kubernetes or `spring.config.import` for config, Vault integration for dynamic secrets, and Resilience4j via Spring Cloud Circuit Breaker unless the mesh handles it.

### Q: [Expert] How do you achieve zero-downtime deployments with database schema changes?
Use the **expand/contract** (parallel change) pattern: (1) expand — add new nullable columns/tables, backward-compatible with the old code; deploy; (2) migrate — app writes both old and new, backfill in batches; (3) switch reads to new; (4) contract — remove old columns in a later release once no running version needs them. Never rename/drop in the same release as the code change. Migrations run via Flyway/Liquibase in a pre-deploy job, with locks/timeouts considered (`CREATE INDEX CONCURRENTLY`). Combined with rolling/canary deploys and readiness probes.

### Q: When would you choose gRPC over REST for internal communication?
High-volume, low-latency service-to-service calls where efficient binary encoding, strict schemas with codegen, HTTP/2 multiplexing, bidirectional streaming and built-in deadlines matter. REST/JSON stays better for public/browser APIs, ease of debugging, caching via HTTP semantics, and heterogeneous clients. Spring has first-class gRPC support via Spring gRPC.

### Q: [Core] What does an API gateway do?
It's the single entry point: routes requests to services, terminates TLS, authenticates (validates tokens), applies rate limiting and CORS, aggregates or rewrites requests (BFF), and provides edge observability — so individual services don't each re-implement cross-cutting edge concerns.
