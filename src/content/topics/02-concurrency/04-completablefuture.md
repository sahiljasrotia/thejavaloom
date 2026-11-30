---
slug: completablefuture
title: CompletableFuture & Async Composition
level: Advanced
readTime: 11
tags: CompletableFuture, async, fan-out, timeouts, reactive
summary: Composing async pipelines, fan-out/fan-in with timeouts, error handling semantics, executor choice, and how this compares to reactive (WebFlux) and virtual threads.
---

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
