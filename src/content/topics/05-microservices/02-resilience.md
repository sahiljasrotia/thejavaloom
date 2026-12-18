---
slug: resilience-patterns
title: Resilience: Timeouts, Retries, Circuit Breakers
level: Advanced
readTime: 15
tags: Resilience4j, circuit breaker, bulkhead, retry, rate limiting
summary: Surviving partial failure — timeout budgets, safe retries with jittered back-off, circuit breakers, bulkheads, rate limiting and load shedding with Resilience4j and Spring Boot.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Resilience in 2 minutes",
 "cards": [
  {
   "emoji": "💥",
   "title": "Something is always failing",
   "text": "In a distributed system, slow is worse than down: slow calls hold threads until everything stops.",
   "tone": "bad"
  },
  {
   "emoji": "⏱️",
   "title": "Timeouts first",
   "text": "Every remote call gets a connect timeout and a read timeout, sized from the downstream's p99, inside the caller's own budget.",
   "punch": "No timeout = no resilience.",
   "tone": "ok"
  },
  {
   "emoji": "🔁",
   "title": "Retries: careful",
   "text": "Retry only idempotent calls, a few times, with **exponential backoff + jitter**. Retries at every layer multiply into a retry storm.",
   "tone": "warn"
  },
  {
   "emoji": "⚡",
   "title": "Circuit breaker",
   "text": "Too many failures → **open**: fail fast without calling. After a wait → **half-open**: try a few. Success → **closed**.",
   "tone": "info"
  },
  {
   "emoji": "🚢",
   "title": "Bulkheads",
   "text": "Separate thread pools or semaphores per dependency, so slow recommendations can't sink checkout.",
   "punch": "Isolate the blast radius.",
   "tone": "ok"
  },
  {
   "emoji": "🎁",
   "title": "Useful fallbacks",
   "text": "Cached data, a default list, or a degraded page. Never a fallback that hides a failed payment.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "The recommendations service got slow and checkout went down with it. Which pattern prevents this most directly?",
  "options": [
   "More retries on recommendations",
   "A timeout plus a bulkhead (and a circuit breaker) around the recommendations call",
   "A bigger heap",
   "Caching checkout"
  ],
  "answer": 1,
  "why": "Checkout threads were stuck waiting. A timeout caps the wait, a bulkhead caps how many threads it can take, and the breaker stops calling it."
 }
}
```

## Start here: the mental model

**In one sentence:** in a distributed system something is always slow or broken, so every remote call needs a time limit, a careful retry policy, a way to stop calling a dependency that's down, and a plan B — otherwise one failing service drags down everything that depends on it.

**An analogy: calling a busy restaurant.**

- **Timeout:** you hang up after 30 seconds instead of holding forever (and being unable to do anything else).
- **Retry with back-off and jitter:** you try again in a minute, then in a few minutes — and not at exactly the same second as everyone else who got the busy tone.
- **Circuit breaker:** after ten busy tones in a row you stop calling for half an hour, then try once to see if they're open again.
- **Bulkhead:** you have separate phone lines for the restaurant and the taxi company, so a jammed restaurant line doesn't stop you ordering a taxi.
- **Fallback:** if you can't get through, you eat yesterday's leftovers (cached data) rather than going hungry.

**The failure everyone should understand: the cascade.** Service C slows down → B's threads wait on C → B's thread pool fills → A's calls to B time out → A's users see errors. A small slowdown deep in the system becomes a full outage at the edge. Timeouts and bulkheads stop the spread; circuit breakers give C room to recover; retries done badly make it *worse* (retry storms).

## Key terms

| Term | Plain meaning |
|---|---|
| Timeout | Maximum time to wait for a response |
| Retry | Trying a failed call again |
| Exponential back-off | Waiting longer between each retry (100 ms, 200 ms, 400 ms…) |
| Jitter | Randomness added to back-off so clients don't retry in sync |
| Retry storm | Retries multiplying load on a struggling dependency |
| Circuit breaker | Stops calling a failing dependency for a while (CLOSED → OPEN → HALF_OPEN) |
| Bulkhead | Isolating resources per dependency so one can't exhaust all of them |
| Fallback | Alternative response when a call fails (cache, default, degraded feature) |
| Rate limiter | Caps calls per unit of time |
| Load shedding | Rejecting excess work early to protect the system |
| Resilience4j | The standard Java library for these patterns |
| Cascading failure | A failure spreading upstream through dependent services |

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

## Worked example: the recommendations outage that took down checkout

**Symptom.** The recommendations service had a slow database for 10 minutes. During that time the *checkout* page — which shows "you may also like" — returned 503s for everyone.

**Step 1 — trace the cascade.**

- Checkout called recommendations with the default `RestTemplate`: **no read timeout**.
- Each slow call held a Tomcat thread for 30–60 s.
- At 300 req/s, all 200 Tomcat threads were stuck within seconds → checkout itself stopped answering.
- Clients retried 3 times on error, tripling load on recommendations and delaying its recovery.

**Step 2 — protect the caller.**

```yaml
resilience4j:
  bulkhead.instances.recs.max-concurrent-calls: 20
  circuitbreaker.instances.recs:
    sliding-window-size: 50
    minimum-number-of-calls: 20
    failure-rate-threshold: 50
    slow-call-duration-threshold: 250ms
    slow-call-rate-threshold: 50
    wait-duration-in-open-state: 15s
  retry.instances.recs.max-attempts: 1     # recommendations are optional: don't retry
```

```java
@CircuitBreaker(name = "recs", fallbackMethod = "noRecs")
@Bulkhead(name = "recs")
public List<Product> recommendations(String userId) { return recsClient.forUser(userId); }

List<Product> noRecs(String userId, Throwable t) { return List.of(); }   // page still renders
```

…and the HTTP client itself gets a 300 ms read timeout — for a synchronous call like this, the client timeout is what actually bounds the wait (Resilience4j's `TimeLimiter` only applies to async return types).

**Step 3 — classify dependencies.** Payment: required, retried once with an idempotency key. Recommendations: optional, never retried, fallback to empty. Product details: required, served from cache if down.

**Result.** In the next recommendations incident, checkout stayed at 100% availability; the "you may also like" box was simply empty.

**How to tell it in an interview.** "No timeout plus retries turned a slow optional dependency into a full outage. We added client timeouts, a bulkhead capping concurrent calls, a circuit breaker with a slow-call threshold, and an empty fallback — and stopped retrying optional calls."

## Cheat sheet

- **Every remote call needs a connect and read timeout,** sized from the dependency's p99.
- **Retry only idempotent, transient failures;** exponential back-off + jitter; retry in one layer only.
- **Circuit breaker:** sliding window, minimum calls, failure *and* slow-call thresholds; alert on OPEN.
- **Bulkhead:** cap concurrent calls per dependency so one can't take all threads.
- **Fallbacks must be cheap and local** (cache, default, hide the feature) — not another fragile call.
- **Classify dependencies:** required vs optional decides retry and fallback policy.
- **Retry wraps the circuit breaker;** don't retry `CallNotPermittedException`.
- **Shed load early** (429/503) instead of letting queues grow.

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
