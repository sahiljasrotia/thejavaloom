---
slug: spring-cloud
title: Spring Cloud & Platform Concerns
level: Advanced
readTime: 10
tags: Spring Cloud Gateway, Config, discovery, Kubernetes, service mesh
summary: Gateway, config, discovery and load balancing in the Spring Cloud ecosystem — and what to delegate to Kubernetes and a service mesh instead.
---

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
