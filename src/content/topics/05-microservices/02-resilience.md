---
slug: resilience-patterns
title: Resilience: Timeouts, Retries, Circuit Breakers
level: Advanced
readTime: 11
tags: Resilience4j, circuit breaker, bulkhead, retry, rate limiting
summary: Surviving partial failure — timeout budgets, safe retries with jittered back-off, circuit breakers, bulkheads, rate limiting and load shedding with Resilience4j and Spring Boot.
---

## Failure is the normal state

In a system of 50 services each 99.9% available, a request touching 10 of them is only ~99% available unless you design for failure. Goal: **contain** failures and **degrade gracefully**.

## Timeouts — the first line of defence

- Every remote call needs a **connect** and **read/response** timeout. Defaults are often infinite.
- Use **deadline/timeout budgets**: if the edge SLO is 1 s, the downstream calls must fit inside, minus your own processing. Propagate remaining budget (gRPC deadlines, custom header).
- Timeout ≈ downstream p99.9 + margin, not "30 seconds".

## Retries — helpful and dangerous

- Retry only **idempotent** operations (or ones with idempotency keys) and only **transient** errors (connect failures, 503, 429 with `Retry-After`) — not 400s.
- **Exponential back-off with jitter** prevents synchronized retry waves.
- **Retry budgets**: cap retries as a % of traffic; retry at one layer only — 3 retries at each of 4 layers = 81× amplification (**retry storm**).

## Circuit breaker

```diagram
{
 "type": "states",
 "title": "Circuit breaker",
 "width": 660,
 "height": 230,
 "start": "closed",
 "states": [
  {
   "id": "closed",
   "label": "CLOSED",
   "x": 100,
   "y": 90,
   "tone": "ok",
   "detail": "Calls flow through; outcomes are recorded in a sliding window (count- or time-based)."
  },
  {
   "id": "open",
   "label": "OPEN",
   "x": 330,
   "y": 90,
   "tone": "bad",
   "detail": "Calls fail immediately with `CallNotPermittedException` (or go to a fallback). Frees caller threads and gives the dependency room to recover."
  },
  {
   "id": "half",
   "label": "HALF_OPEN",
   "x": 560,
   "y": 90,
   "tone": "warn",
   "detail": "A few trial calls (`permitted-number-of-calls-in-half-open-state`) are let through to probe recovery."
  }
 ],
 "transitions": [
  {
   "from": "closed",
   "to": "open",
   "label": "failures ≥ 50%",
   "detail": "Only after `minimum-number-of-calls`, so a couple of errors at low traffic don't trip it."
  },
  {
   "from": "open",
   "to": "half",
   "label": "wait 20s elapsed",
   "detail": "`wait-duration-in-open-state`."
  },
  {
   "from": "half",
   "to": "closed",
   "label": "trials succeed",
   "bend": -95,
   "detail": "Dependency is healthy again; the window resets."
  },
  {
   "from": "half",
   "to": "open",
   "label": "a trial fails",
   "detail": "Back to failing fast for another wait period."
  }
 ]
}
```

Stops hammering a failing dependency, fails fast (freeing threads), gives it time to recover.

## Bulkhead

Isolate resources per dependency so one slow downstream can't exhaust all threads/connections: semaphore bulkhead (limit concurrent calls) or thread-pool bulkhead. Combine with separate connection pools.

## Resilience4j with Spring Boot

```java
@Service
class PricingClient {
    @CircuitBreaker(name = "pricing", fallbackMethod = "cachedPrice")
    @Retry(name = "pricing")
    @Bulkhead(name = "pricing")
    @TimeLimiter(name = "pricing")         // for CompletionStage return types
    public CompletableFuture<Price> price(String sku) { ... }

    private CompletableFuture<Price> cachedPrice(String sku, Throwable t) {
        return completedFuture(cache.lastKnown(sku).orElseThrow(() -> new PricingUnavailable(sku, t)));
    }
}
```

```yaml
resilience4j:
  circuitbreaker.instances.pricing:
    sliding-window-type: COUNT_BASED
    sliding-window-size: 50
    minimum-number-of-calls: 20
    failure-rate-threshold: 50
    slow-call-duration-threshold: 800ms
    slow-call-rate-threshold: 60
    wait-duration-in-open-state: 20s
    permitted-number-of-calls-in-half-open-state: 5
  retry.instances.pricing:
    max-attempts: 3
    wait-duration: 200ms
    enable-exponential-backoff: true
    exponential-backoff-multiplier: 2
    retry-exceptions: [java.io.IOException, org.springframework.web.client.ResourceAccessException]
```

Aspect order default: `Retry( CircuitBreaker( RateLimiter( TimeLimiter( Bulkhead( call )))))` — retry wraps the breaker, so open-circuit rejections (`CallNotPermittedException`) should be **excluded from retry**.

Spring Cloud Circuit Breaker abstracts Resilience4j; Spring Framework 7 adds `@Retryable`/`@ConcurrencyLimit` in core.

## Rate limiting & load shedding

- **Token bucket** (bursts allowed) / sliding window; distributed via Redis (Bucket4j, Spring Cloud Gateway `RequestRateLimiter`).
- **Load shedding**: when saturated, reject early (429/503) — cheaper than timing out. Prioritize critical traffic.
- **Back-pressure**: bounded queues, Kafka consumer lag as a buffer.

## Fallbacks that make sense

Cached/stale data, default values, reduced functionality (hide recommendations), queue for later processing. A fallback that calls another fragile service is not a fallback.

<!-- signals -->
- Starts with timeouts and budgets, then retries, then breakers — in that order.
- Explains retry storms, jitter, idempotency requirements.
- Tunes breakers with sliding windows, minimum calls, and slow-call thresholds.
- Designs meaningful fallbacks and load shedding, and observes breaker state (metrics/events).

<!-- pitfalls -->
- Retrying on every layer; retrying non-idempotent POSTs.
- Circuit breaker with a tiny window that flaps on a few errors.
- Fallbacks that hide outages without alerts.
- Same thread pool for all downstreams.

<!-- questions -->
### Q: Explain circuit breaker states and how you'd configure one.
CLOSED: calls pass; outcomes recorded in a sliding window (count or time based). When the failure rate or slow-call rate exceeds the threshold (after a minimum number of calls), it goes OPEN: calls fail immediately with `CallNotPermittedException` (or go to fallback). After `waitDurationInOpenState`, HALF_OPEN permits a few trial calls; success closes it, failure re-opens. Configure from dependency SLOs: window large enough to be statistically meaningful, slow-call threshold slightly above the dependency's p99, wait duration aligned with typical recovery, and export state metrics/alerts.

### Q: [Expert] What is a retry storm and how do you prevent it?
When a dependency slows down, clients time out and retry, multiplying load exactly when the dependency is weakest; with retries at multiple layers the amplification is multiplicative, turning a blip into an outage. Prevent with: retries at a single layer (usually closest to the failure), small attempt counts, exponential back-off with jitter, retry budgets/token buckets (e.g. retries ≤ 10% of requests), circuit breakers to stop retrying a dead dependency, honoring `Retry-After`, and server-side load shedding.

### Q: Bulkhead vs rate limiter vs circuit breaker?
Bulkhead limits **concurrency** to protect the caller's resources from one slow dependency. Rate limiter limits **calls per time** to protect a dependency (or enforce quotas). Circuit breaker reacts to **observed failures** by stopping calls temporarily. They're complementary and often stacked.

### Q: [Core] Why are timeouts important?
Without them, a hung dependency holds threads/connections indefinitely; pools fill, requests queue, and the failure cascades upward. Timeouts bound resource usage and let you fail fast, retry or fall back.
