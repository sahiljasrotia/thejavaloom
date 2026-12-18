---
slug: completablefuture
title: CompletableFuture & Async Composition
level: Advanced
readTime: 15
tags: CompletableFuture, async, fan-out, timeouts, reactive
summary: Composing async pipelines, fan-out/fan-in with timeouts, error handling semantics, executor choice, and how this compares to reactive (WebFlux) and virtual threads.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "CompletableFuture in 2 minutes",
 "cards": [
  {
   "emoji": "🧾",
   "title": "A promise of a value",
   "text": "`CompletableFuture<T>` = a result that arrives later. Chain steps instead of blocking: `thenApply`, `thenCompose`, `thenCombine`."
  },
  {
   "emoji": "🔀",
   "title": "Fan-out, fan-in",
   "text": "Call price, stock and reviews **in parallel**, then `allOf(...)` to join them. Page time = the slowest call, not the sum.",
   "punch": "3 × 300 ms in parallel ≈ 300 ms, not 900.",
   "tone": "ok"
  },
  {
   "emoji": "⏱️",
   "title": "Always set a timeout",
   "text": "`orTimeout(500, ms)` or `completeOnTimeout(fallback, …)`. Without it, one slow service hangs the whole page.",
   "tone": "warn"
  },
  {
   "emoji": "🧯",
   "title": "Errors flow down the chain",
   "text": "An exception skips the next steps until `exceptionally` or `handle`. Forget one and the error vanishes silently.",
   "tone": "bad"
  },
  {
   "emoji": "🏊",
   "title": "Choose the executor",
   "text": "Async methods default to the shared **common ForkJoinPool**. Blocking I/O there starves everything else. Pass your own executor.",
   "punch": "Blocking work → your own pool.",
   "tone": "warn"
  },
  {
   "emoji": "🧵",
   "title": "Or just use virtual threads",
   "text": "Java 21: plain blocking code on virtual threads is often simpler than async chains, and just as scalable for I/O.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "A product page calls 4 services one after another (200, 300, 250, 400 ms). With CompletableFuture fan-out, roughly how long does it take?",
  "options": [
   "1,150 ms",
   "100 ms",
   "200 ms",
   "About 400 ms"
  ],
  "answer": 3,
  "why": "In parallel, total time ≈ the slowest call (400 ms) plus a little overhead."
 }
}
```

## Start here: the mental model

**In one sentence:** a `CompletableFuture` is a placeholder for a result that isn't ready yet, plus a chain of "when it's ready, do this next" steps — which lets you start several slow calls at once and combine their results.

**An analogy: ordering at a food court.** You order a burger, fries and a drink at three different stalls and get three buzzers (futures). You don't stand at the burger stall waiting before ordering fries — you order all three, then wait for all buzzers (`allOf`), and plate everything when they're done (`thenApply`). If the drink stall is taking too long, you skip it and take water instead (`completeOnTimeout`). If the fries stall is closed, you still eat (`exceptionally`).

**Sequential vs parallel, in numbers.** Three calls of 200 ms, 250 ms and 300 ms:

| Style | Total time |
|---|---|
| One after another | 200 + 250 + 300 = **750 ms** |
| All at once, then combine | max(200, 250, 300) = **300 ms** |

**Three rules that prevent most bugs:**

1. Always pass **your own executor** for I/O — the default common pool is tiny and shared by the whole JVM.
2. Put a **timeout** on both the future (`orTimeout`) and the underlying client — a timed-out future does *not* stop the work.
3. Decide **per dependency** whether failure should fail the whole response or fall back.

## Key terms

| Term | Plain meaning |
|---|---|
| Future / promise | Placeholder for a value that will arrive later |
| Stage | One step in a chain (`thenApply`, `thenCompose`, …) |
| `thenApply` | Transform the result (like `map`) |
| `thenCompose` | Chain another async call that depends on the result (like `flatMap`) |
| `thenCombine` | Combine two independent results |
| `allOf` / `anyOf` | Wait for all / the first of several futures |
| `exceptionally` / `handle` | Recover from a failure / handle success and failure together |
| `orTimeout` / `completeOnTimeout` | Fail / fall back if not done in time |
| `join()` vs `get()` | Block for the result; unchecked vs checked exceptions |
| Fan-out / fan-in | Start many calls in parallel, then gather the results |
| Common pool | Shared `ForkJoinPool` used when you don't pass an executor |

## The mental model

`CompletableFuture<T>` is a **promise** you can complete once, plus a pipeline of dependent stages.

| Need | Method | Analogy |
|---|---|---|
| Transform value | `thenApply(fn)` | `map` |
| Chain another async call | `thenCompose(fn → CF)` | `flatMap` |
| Combine two independent | `thenCombine(other, bifn)` | `zip` |
| Side effect | `thenAccept`, `thenRun` | `forEach` |
| Wait for all / any | `allOf(...)`, `anyOf(...)` | fan-in |
| Recover | `exceptionally(fn)`, `handle(bifn)`, `exceptionallyCompose` (12) | `onErrorResume` |
| Timeouts (9+) | `orTimeout(d)`, `completeOnTimeout(v, d)` | |

**Non-`Async` methods** run on whichever thread completes the previous stage (or the caller if already complete). **`*Async` methods** without an executor run on `ForkJoinPool.commonPool()` — always pass your own executor for I/O.

## Fan-out / fan-in with timeouts and fallbacks

```java
public ProductPage load(String id) {
    var product  = supplyAsync(() -> catalog.get(id), ioPool).orTimeout(300, MILLISECONDS);
    var price    = supplyAsync(() -> pricing.get(id), ioPool)
                       .completeOnTimeout(Price.unavailable(), 200, MILLISECONDS);
    var reviews  = supplyAsync(() -> reviewsApi.top(id), ioPool)
                       .exceptionally(ex -> { log.warn("reviews down", ex); return List.of(); });

    return CompletableFuture.allOf(product, price, reviews)
        .thenApply(v -> new ProductPage(product.join(), price.join(), reviews.join()))
        .join();   // join → unchecked CompletionException; get → checked ExecutionException
}
```

Latency becomes `max(calls)` instead of `sum(calls)`. Mandatory product, optional enrichments degrade gracefully.

## Error semantics

- An exception in a stage completes downstream stages **exceptionally** with `CompletionException` wrapping the cause — unwrap with `ex.getCause()` (or check `instanceof CompletionException`).
- `exceptionally` only runs on failure; `handle`/`whenComplete` run always. `whenComplete` does **not** change the result.
- `allOf` fails if any fails, but **doesn't cancel** the others.
- `cancel(true)` does **not** interrupt the running task (the `mayInterruptIfRunning` flag is ignored) — the underlying work keeps running. Design for idempotent, time-bounded tasks.
- `orTimeout` completes the future exceptionally with `TimeoutException` but again doesn't stop the work; also set timeouts on the HTTP/DB client itself.

## Choosing a concurrency model

| | CompletableFuture | Reactive (Reactor/WebFlux) | Virtual threads |
|---|---|---|---|
| Style | Async callbacks | Declarative streams, back-pressure | Plain blocking code |
| Debuggability | Medium | Hard (stack traces, operators) | Easy (normal stacks) |
| Back-pressure | ❌ | ✅ | via semaphores/bounded resources |
| Streaming | ❌ | ✅ (SSE, websockets, Kafka) | ✅ with blocking iterators |
| Ecosystem | JDK | Needs non-blocking drivers (R2DBC…) | Works with JDBC/blocking libs |

Senior take: for typical CRUD/integration services on Java 21+, **virtual threads + structured concurrency** give the throughput of async with the readability of blocking code. Reactive still shines for streaming and back-pressure-heavy gateways.

## Worked example: a product page that took 1.4 seconds

**Before.** The page endpoint called four services one after another:

```java
Product p   = catalog.get(id);        // 180 ms
Price price = pricing.get(id);        // 220 ms (sometimes 2 s)
Stock s     = inventory.get(id);      // 150 ms
List<Review> r = reviews.top(id);     // 260 ms
return new Page(p, price, s, r);      // ≈ 810 ms, 2.4 s when pricing is slow
```

**After — fan out with clear fallback rules.**

```java
var product = supplyAsync(() -> catalog.get(id), io).orTimeout(400, MILLISECONDS);   // required
var price   = supplyAsync(() -> pricing.get(id), io)
                .completeOnTimeout(Price.unavailable(), 300, MILLISECONDS);           // degrade
var stock   = supplyAsync(() -> inventory.get(id), io)
                .exceptionally(ex -> Stock.unknown());                                // degrade
var reviews = supplyAsync(() -> reviewsApi.top(id), io)
                .exceptionally(ex -> List.of());                                      // optional

return allOf(product, price, stock, reviews)
    .thenApply(v -> new Page(product.join(), price.join(), stock.join(), reviews.join()))
    .join();
```

**Result.** Typical latency 260 ms (the slowest call), worst case ~400 ms instead of 2.4 s. When pricing is slow, the page shows "price unavailable" instead of timing out.

**Two details that make it production-ready.**

- `io` is a dedicated, bounded executor — not the common pool.
- The HTTP clients themselves have 500 ms read timeouts, because `completeOnTimeout` only stops *waiting*; the slow call still occupies a thread until the client gives up.

**How to tell it in an interview.** "We fanned the independent calls out on a dedicated executor, made the product call mandatory and the others degrade gracefully, and put timeouts on both the futures and the clients. Latency went from the sum of the calls to the slowest one."

## Cheat sheet

- **`thenApply` = map, `thenCompose` = flatMap, `thenCombine` = zip, `allOf` = wait for all.**
- **Non-async stages** run on whichever thread completed the previous stage; `*Async` without an executor uses the common pool.
- **Always pass a dedicated executor** for blocking I/O.
- **Exceptions** arrive wrapped in `CompletionException`; unwrap with `getCause()`.
- **`allOf` doesn't cancel siblings** when one fails; **`cancel(true)` doesn't interrupt** the running task.
- **Timeouts at two levels:** the future (`orTimeout`/`completeOnTimeout`) and the client.
- **Avoid `join()` inside stages** on a bounded pool — classic thread-starvation deadlock.
- **On Java 21+**, virtual threads + structured concurrency often give the same speed-up with plain blocking code.

<!-- signals -->
- Always provides an explicit executor and explains the common-pool risk.
- Handles partial failure: mandatory vs optional dependencies, fallbacks, timeouts on both the future and the client.
- Knows `cancel` doesn't interrupt and `allOf` doesn't cancel siblings.
- Can compare CF, reactive and virtual threads honestly.

<!-- pitfalls -->
- `supplyAsync(() -> blockingCall())` with no executor inside a server.
- Calling `.get()`/`.join()` inside a stage on the same bounded pool → thread starvation deadlock.
- Swallowing exceptions in `exceptionally(ex -> null)` and propagating nulls.
- Losing MDC/trace context across stages.

<!-- questions -->
### Q: Difference between `thenApply` and `thenCompose`?
`thenApply` maps the result with a synchronous function `T → U`, producing `CF<U>`. If the function itself returns a `CompletableFuture`, you'd get `CF<CF<U>>`; `thenCompose` flattens it, chaining a dependent async step (e.g. fetch user, then fetch user's orders using the id).

### Q: [Expert] How could a CompletableFuture pipeline deadlock?
Thread-starvation deadlock: tasks running on a bounded executor block waiting (via `join()`/`get()`) on other tasks submitted to the **same** executor; when all threads are blocked waiting, the queued tasks they depend on never run. Common with nested `supplyAsync(...).join()` inside a stage, or with the small common pool. Fix: compose with `thenCompose`/`allOf` instead of blocking, use separate pools per stage type, or use virtual threads.

### Q: How do you implement "call three services in parallel, return within 500 ms with whatever is available"?
Start all three with `supplyAsync(..., ioExecutor)`, attach `completeOnTimeout(fallback, budget)` or `exceptionally(fallback)` to optional ones, then `allOf(...).orTimeout(500, ms)` and assemble with `join()` on each (non-blocking at that point). Also configure client-level timeouts so the underlying threads are freed; record which parts degraded for observability. With virtual threads, the same can be done with `StructuredTaskScope` and deadlines.

### Q: What does `cancel(true)` do on a CompletableFuture?
It completes the future exceptionally with `CancellationException` and propagates to dependents, but **does not interrupt** the thread executing the supplier — unlike `FutureTask`. So the work continues and its result is discarded. To actually stop work, use cooperative cancellation (check a flag), client timeouts, or a `Future` from `ExecutorService.submit` (`FutureTask` honors interruption).

### Q: [Core] `join()` vs `get()`?
Both block until completion. `get()` throws checked `ExecutionException`/`InterruptedException` and has a timeout variant; `join()` throws unchecked `CompletionException`, which is convenient inside lambdas/streams.
