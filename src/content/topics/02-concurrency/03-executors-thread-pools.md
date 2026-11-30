---
slug: executors-thread-pools
title: Executors & Thread Pool Tuning
level: Advanced
readTime: 12
tags: ThreadPoolExecutor, ForkJoinPool, sizing, rejection, @Async
summary: How ThreadPoolExecutor really schedules work, sizing pools with Little's Law, rejection policies, ForkJoin work-stealing and Spring's @Async and TaskExecutor gotchas.
---

## ThreadPoolExecutor's algorithm

```diagram
{
 "type": "flow",
 "title": "ThreadPoolExecutor.execute(task)",
 "nodes": [
  {
   "id": "submit",
   "label": "execute(task)",
   "detail": "Called by the submitting thread (e.g. a Tomcat request thread)."
  },
  {
   "id": "core",
   "label": "running threads < corePoolSize?",
   "kind": "decision",
   "detail": "Core threads are created on demand — even if other core threads are idle."
  },
  {
   "id": "newcore",
   "label": "Start a new core thread with the task",
   "kind": "ok",
   "detail": "No queueing at all."
  },
  {
   "id": "offer",
   "label": "workQueue.offer(task) succeeds?",
   "kind": "decision",
   "detail": "Unbounded LinkedBlockingQueue: always yes. ArrayBlockingQueue(n): yes until full. SynchronousQueue: only if a thread is waiting."
  },
  {
   "id": "queued",
   "label": "Task waits in the queue",
   "kind": "warn",
   "detail": "Latency = queue wait + run time. With an unbounded queue this is where memory and latency grow without limit."
  },
  {
   "id": "max",
   "label": "running threads < maximumPoolSize?",
   "kind": "decision",
   "detail": "Only reached when the queue refused the task — the step people forget."
  },
  {
   "id": "newmax",
   "label": "Start a non-core thread",
   "kind": "ok",
   "detail": "Dies after keepAliveTime idle."
  },
  {
   "id": "reject",
   "label": "RejectedExecutionHandler",
   "kind": "bad",
   "detail": "Abort (exception → 429/503), CallerRuns (back-pressure on the caller), Discard, DiscardOldest."
  }
 ],
 "variants": [
  {
   "label": "pool warming up",
   "path": [
    "submit",
    "core",
    "newcore"
   ],
   "answers": {
    "core": "yes (2 < 8)"
   },
   "tone": "ok",
   "note": "Below core size every task gets a fresh thread."
  },
  {
   "label": "busy, queue has room",
   "path": [
    "submit",
    "core",
    "offer",
    "queued"
   ],
   "answers": {
    "core": "no",
    "offer": "yes"
   },
   "tone": "warn",
   "note": "With newFixedThreadPool the queue is unbounded, so this is the ONLY path once core is full: maximumPoolSize is never used."
  },
  {
   "label": "queue full, below max",
   "path": [
    "submit",
    "core",
    "offer",
    "max",
    "newmax"
   ],
   "answers": {
    "core": "no",
    "offer": "no (full)",
    "max": "yes"
   },
   "tone": "info",
   "note": "Bounded queues are what make the pool actually grow to maximumPoolSize."
  },
  {
   "label": "saturated",
   "path": [
    "submit",
    "core",
    "offer",
    "max",
    "reject"
   ],
   "answers": {
    "core": "no",
    "offer": "no (full)",
    "max": "no"
   },
   "tone": "bad",
   "note": "Decide deliberately what happens here — fail fast with a 503, or push back on the caller."
  }
 ]
}
```

⚠️ The consequence most people miss: with an **unbounded queue** (`LinkedBlockingQueue()` — what `Executors.newFixedThreadPool` uses) the pool **never grows beyond core**, and the queue grows until OOM. `newCachedThreadPool` uses a `SynchronousQueue` + unbounded max → thread explosion under load.

**Senior default: build `ThreadPoolExecutor` explicitly** — bounded queue, named threads, a deliberate rejection policy, metrics.

```java
ThreadPoolExecutor pool = new ThreadPoolExecutor(
    16, 32, 60, TimeUnit.SECONDS,
    new ArrayBlockingQueue<>(500),
    Thread.ofPlatform().name("pricing-", 0).factory(),
    new ThreadPoolExecutor.CallerRunsPolicy());     // back-pressure on the caller
pool.allowCoreThreadTimeOut(true);
```

## Rejection policies

| Policy | Behaviour | Good for |
|---|---|---|
| `AbortPolicy` (default) | Throws `RejectedExecutionException` | Fail fast, return 503/429 |
| `CallerRunsPolicy` | Caller thread runs the task | Natural back-pressure (careful on request threads / event loops) |
| `DiscardPolicy` | Silently drops | Telemetry you can lose |
| `DiscardOldestPolicy` | Drops head of queue | Latest-value-wins updates |

## Sizing

- **CPU-bound**: ≈ `Ncpu` (+1). More threads = context switching.
- **I/O-bound**: `Ncpu × (1 + wait/compute)` (Goetz) — or better, **Little's Law**: `threads = throughput × latency`. 200 req/s × 0.25 s ≈ 50 concurrent.
- The pool must fit **downstream limits**: a 200-thread pool calling a DB with a 20-connection Hikari pool just moves the queue into Hikari.
- Measure: queue depth, active count, task wait time, rejection count (Micrometer's `ExecutorServiceMetrics`).
- Separate pools per dependency (**bulkhead**) so one slow downstream can't consume every thread.

## ForkJoinPool & work stealing

Each worker has a **deque**; it pushes/pops its own tasks LIFO and **steals** FIFO from others when idle. Perfect for recursive divide-and-conquer (`RecursiveTask`). The **common pool** (size `Ncpu - 1`) backs parallel streams and `CompletableFuture.*Async` without an executor — never block in it. Virtual threads are scheduled by a dedicated FJP.

## Shutting down properly

```java
pool.shutdown();                                  // no new tasks
if (!pool.awaitTermination(30, SECONDS)) {
    pool.shutdownNow();                           // interrupts running tasks
}
// Java 19+: ExecutorService is AutoCloseable → try (var ex = ...) { }
```

Tasks must respond to **interruption** (check `Thread.interrupted()`, don't swallow `InterruptedException` — restore the flag with `Thread.currentThread().interrupt()`).

## Spring specifics

- `@Async` needs `@EnableAsync`; it runs through a **proxy** → self-invocation doesn't go async; method must be public.
- Boot auto-configures a `ThreadPoolTaskExecutor` (`spring.task.execution.pool.*`) — the default queue capacity is **unbounded**, so `max-size` is meaningless until you set `queue-capacity`.
- With `spring.threads.virtual.enabled=true` (Boot 3.2+) `@Async`, Tomcat and schedulers use virtual threads.
- Exceptions from `void @Async` methods go to `AsyncUncaughtExceptionHandler` — otherwise silently logged.
- **Context propagation**: MDC, security context and tracing don't cross threads automatically — use a `TaskDecorator` or Micrometer context-propagation.

```java
@Bean TaskDecorator mdcDecorator() {
    return task -> {
        Map<String, String> ctx = MDC.getCopyOfContextMap();
        return () -> { try { if (ctx != null) MDC.setContextMap(ctx); task.run(); } finally { MDC.clear(); } };
    };
}
```

<!-- signals -->
- Explains the core → queue → max ordering and why fixed pools with unbounded queues are dangerous.
- Sizes pools from throughput × latency and downstream capacity, and isolates pools per dependency.
- Has a shutdown and interruption story; propagates MDC/trace context.
- Knows Spring's `@Async` proxy limitations and executor defaults.

<!-- pitfalls -->
- `Executors.newFixedThreadPool` / `newCachedThreadPool` in production code.
- Blocking calls inside the common ForkJoinPool (parallel streams, `supplyAsync` without executor).
- Swallowing `InterruptedException`.
- Thread pool per request (creating executors inside a method without shutting them down → thread leak).

<!-- questions -->
### Q: A ThreadPoolExecutor has core=10, max=50 and a LinkedBlockingQueue with no bound. How many threads will run under heavy load?
Only 10. New threads beyond core are created only when the queue rejects an offer; an unbounded queue never rejects, so tasks pile up (latency grows, memory grows, eventually OOM). To scale to 50, bound the queue (e.g. `ArrayBlockingQueue(200)`) or use a `SynchronousQueue`, and choose a rejection policy.

### Q: How do you size a thread pool for a service that calls a REST API with 200 ms latency at 500 req/s?
Little's Law: concurrency = 500 × 0.2 = 100 in-flight calls on average; add headroom for p99 latency (say 150). Then check constraints: the downstream's rate limits, HTTP client connection pool size (must be ≥ pool size), memory per thread (~1 MB stack for platform threads), and CPU for serialization. Bound the queue to cap latency (queue wait + service time ≤ SLO), set timeouts on the HTTP call, and monitor active/queue metrics. Alternatively, virtual threads or a non-blocking client remove thread count as the constraint, leaving a semaphore/bulkhead to protect the downstream.

### Q: [Expert] Why can CallerRunsPolicy be dangerous?
It executes the task on the submitting thread. If that thread is a Tomcat request thread it adds latency but provides back-pressure — often fine. But if the submitter is a Netty event loop, a Kafka consumer thread (could exceed `max.poll.interval.ms` → rebalance), or a scheduler thread, running long tasks there stalls critical work or causes cascading timeouts. Also, if tasks require ordering, running on the caller can reorder them.

### Q: How do you propagate MDC / tracing context to @Async or executor threads?
Context lives in `ThreadLocal`s on the submitting thread. Wrap tasks: Spring `TaskDecorator` on the `ThreadPoolTaskExecutor`, or Micrometer **context-propagation** (`ContextSnapshot.captureAll().wrap(task)` / `ContextExecutorService.wrap`). Micrometer Tracing in Boot 3 auto-instruments some executors (`@Async` with observations). Always clear in `finally` to avoid leaking into the next task on a pooled thread.

### Q: [Core] What does `shutdown()` vs `shutdownNow()` do?
`shutdown()` stops accepting new tasks and lets queued and running tasks finish. `shutdownNow()` additionally drains the queue (returning unstarted tasks) and interrupts running threads — tasks only stop if they respond to interruption. Use `awaitTermination` between them for graceful shutdown.
