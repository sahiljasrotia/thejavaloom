---
slug: observability
title: Observability: Actuator, Metrics, Tracing & Logs
level: Advanced
readTime: 11
tags: Actuator, Micrometer, OpenTelemetry, tracing, logging, SLOs
summary: Making Spring Boot services debuggable in production — health probes, Micrometer metrics and cardinality, distributed tracing with OpenTelemetry, structured logs and SLO-based alerting.
---

## Three pillars + profiles

| Signal | Answers | Spring Boot 3 tooling |
|---|---|---|
| **Metrics** | Is something wrong? How much? | Micrometer → Prometheus/OTLP/Datadog |
| **Traces** | Where is the latency/error across services? | Micrometer Tracing (OTel/Brave bridge) → Tempo/Jaeger/Zipkin |
| **Logs** | What exactly happened? | SLF4J + Logback/Log4j2, **structured JSON** (Boot 3.4 `logging.structured.format.console=ecs`) |
| Profiles | Which code burns CPU/allocations? | JFR, async-profiler, Pyroscope (continuous profiling) |

Boot 3's **Observation API** instruments once and produces both metrics and spans (`@Observed`, `ObservationRegistry`).

## Actuator

```yaml
management:
  endpoints.web.exposure.include: health,info,prometheus,metrics
  endpoint.health:
    probes.enabled: true            # /actuator/health/liveness & /readiness
    show-details: when-authorized
  server.port: 8081                 # separate port, not exposed publicly
```

**Liveness vs readiness** (Kubernetes):
- *Liveness*: is the process broken beyond repair? → restart. **Don't** include DB/downstream checks — a DB blip would restart every pod (cascading failure).
- *Readiness*: can I take traffic now? → remove from load balancer. Include critical local dependencies, warm-up state.

## Metrics that matter

- **RED** for services: **R**ate, **E**rrors, **D**uration (`http.server.requests` with percentiles/histograms).
- **USE** for resources: Utilization, Saturation, Errors — Hikari (`hikaricp.connections.pending`), executors, JVM memory/GC, Kafka consumer lag.
- Business metrics: orders placed, payment failures by reason.

```java
@Component
class CheckoutMetrics {
    private final Counter failures;
    CheckoutMetrics(MeterRegistry reg) {
        failures = Counter.builder("checkout.failures").tag("reason", "unknown").register(reg);
    }
}
// Timer.builder("pricing.calc").publishPercentileHistogram().register(reg)
```

⚠️ **Cardinality**: every unique tag combination is a time series. Never tag with user IDs, order IDs, raw URLs (`uri` uses the template `/orders/{id}` — unless you build URLs manually). Guard with `MeterFilter.maximumAllowableTags`.

Percentiles: client-side percentiles can't be aggregated across instances — publish **histograms** and compute quantiles in Prometheus (`histogram_quantile`).

## Distributed tracing

```diagram
{
 "type": "segments",
 "title": "W3C traceparent header",
 "unit": "hex chars",
 "variants": [
  {
   "label": "sampled",
   "note": "`traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`",
   "segments": [
    {
     "label": "version",
     "size": 2,
     "text": "00",
     "color": "#8a94a3",
     "detail": "Always `00` today."
    },
    {
     "label": "trace-id",
     "size": 32,
     "text": "4bf92f3577b34da6a3ce929d0e0e4736",
     "color": "#3e9bff",
     "detail": "128-bit id shared by every span of the request across all services. Put it in logs (MDC `traceId`) and error responses."
    },
    {
     "label": "parent-id",
     "size": 16,
     "text": "00f067aa0ba902b7",
     "color": "#6db33f",
     "detail": "Span id of the caller. The receiver creates a child span with this as parent."
    },
    {
     "label": "flags",
     "size": 2,
     "text": "01",
     "color": "#f89820",
     "detail": "`01` = sampled: downstream services should record spans too."
    }
   ]
  },
  {
   "label": "not sampled",
   "note": "Flags `00`: the trace context still propagates (logs correlate) but spans aren't exported. Tail-based sampling in the OTel Collector can keep all errors anyway.",
   "segments": [
    {
     "label": "version",
     "size": 2,
     "text": "00",
     "color": "#8a94a3",
     "detail": "Always `00` today."
    },
    {
     "label": "trace-id",
     "size": 32,
     "text": "4bf92f3577b34da6a3ce929d0e0e4736",
     "color": "#3e9bff",
     "detail": "Still propagated for log correlation."
    },
    {
     "label": "parent-id",
     "size": 16,
     "text": "00f067aa0ba902b7",
     "color": "#6db33f",
     "detail": "Caller span id."
    },
    {
     "label": "flags",
     "size": 2,
     "text": "00",
     "color": "#e5484d",
     "detail": "Not sampled (e.g. `management.tracing.sampling.probability=0.1`)."
    }
   ]
  }
 ]
}
```

Micrometer Tracing propagates context over `RestClient`/`WebClient` (built via the auto-configured builders!), Kafka, `@Async` (with context propagation), and puts `traceId`/`spanId` into the **MDC** so logs correlate. Sample intelligently (`management.tracing.sampling.probability=0.1`, or tail-based sampling in the OTel Collector to keep all errors/slow traces).

## Logging done right

- JSON, one event per line; include `traceId`, service, version, environment.
- Log levels mean something: ERROR = someone should act; WARN = degraded; INFO = business milestones; DEBUG off in prod (change at runtime via `/actuator/loggers`).
- Parameterized logging (`log.info("Order {} placed", id)`) — no string concatenation.
- Never log secrets/PII (mask in encoders).
- Log once at the handling boundary.

## SLOs & alerting

Define SLIs (e.g. % of requests < 300 ms and non-5xx) and an SLO (99.9% over 30 days). Alert on **error-budget burn rate** (multi-window, e.g. 14.4× over 1 h) instead of CPU > 80%. Every alert needs a runbook and an owner.

<!-- signals -->
- Separates liveness and readiness correctly and explains the cascading-restart risk.
- Thinks in RED/USE and SLO burn rates rather than raw thresholds.
- Manages metric cardinality and knows why percentiles must be histograms.
- Has used traces + correlated logs to debug a cross-service latency issue.

<!-- pitfalls -->
- DB health in liveness probes.
- Exposing all Actuator endpoints publicly (`/env`, `/heapdump` leak secrets).
- Creating `RestClient`/`WebClient` with `new` instead of the injected builder → no tracing.
- High-cardinality tags blowing up the metrics backend bill.

<!-- questions -->
### Q: What would you put in liveness vs readiness probes?
Liveness: only process-internal health — e.g. the app context is up, no deadlock (Boot's `LivenessState`). If it fails, Kubernetes restarts the container, so external dependencies must not be included; otherwise a DB outage restarts everything and makes recovery slower. Readiness: whether the instance should receive traffic — app fully started/warmed up, critical dependencies reachable, not shutting down (Boot flips readiness to `REFUSING_TRAFFIC` during graceful shutdown). Also configure a startup probe for slow-starting apps.

### Q: [Expert] p99 latency doubled after a release, but averages look fine. How do you investigate?
Confirm via histogram-based p99 per endpoint/instance (is it one pod, one endpoint, one AZ?). Compare with the deployment diff. Pull exemplar traces for slow requests (exemplars link histogram buckets to trace IDs) and see which span grew: DB query, downstream call, or in-process. Check saturation signals: Hikari pending connections, thread-pool queue, GC pauses (`jvm.gc.pause`), CPU throttling in the container (`container_cpu_cfs_throttled_seconds`). Use continuous profiling/JFR diff between versions to find hot code or allocation changes. Roll back if burning error budget, then fix forward.

### Q: How does trace context propagate between services in Spring Boot 3?
Micrometer Tracing with the OTel or Brave bridge creates spans for incoming requests (via the Observation-instrumented `ServerHttpObservationFilter`), stores the current context in thread-local/Reactor context, and instrumented clients built from Boot's `RestClient.Builder`/`WebClient.Builder`/`KafkaTemplate` (with observation enabled) inject W3C `traceparent` headers. The receiving service extracts them and continues the trace. Logging integrates via MDC keys `traceId`/`spanId`.

### Q: [Core] What is metric cardinality and why does it matter?
The number of unique time series, which is the product of distinct values of each tag. High cardinality (user IDs, request IDs, raw paths) increases memory in the app and storage/cost/query time in the backend, and can crash Prometheus. Keep tags bounded and meaningful.
