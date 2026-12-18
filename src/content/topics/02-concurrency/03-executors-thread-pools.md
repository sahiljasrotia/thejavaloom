---
slug: executors-thread-pools
title: Executors & Thread Pool Tuning
level: Advanced
readTime: 16
tags: ThreadPoolExecutor, ForkJoinPool, sizing, rejection, @Async
summary: How ThreadPoolExecutor really schedules work, sizing pools with Little's Law, rejection policies, ForkJoin work-stealing and Spring's @Async and TaskExecutor gotchas.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Thread pools in 2 minutes",
 "cards": [
  {
   "emoji": "🏊",
   "title": "Why pools",
   "text": "Creating threads is expensive. A pool reuses a few threads and queues the work.",
   "punch": "Never `new Thread()` per request."
  },
  {
   "emoji": "🤯",
   "title": "The surprising order",
   "text": "ThreadPoolExecutor: core threads first → then the **queue** → only when the queue is full does it add threads up to max.",
   "punch": "Unbounded queue = max threads never used.",
   "tone": "warn"
  },
  {
   "emoji": "🚫",
   "title": "When it's full: rejection",
   "text": "**Abort** throws. **CallerRuns** makes the caller do the work (natural back-pressure). **Discard** silently drops it 😬.",
   "tone": "info"
  },
  {
   "emoji": "🧮",
   "title": "Sizing",
   "text": "CPU-bound: about **cores** threads. I/O-bound: cores × (1 + wait/compute). Little's Law: concurrency = throughput × latency.",
   "tone": "ok"
  },
  {
   "emoji": "🍴",
   "title": "ForkJoinPool",
   "text": "Each thread has its own deque and **steals** work from busy ones. Powers parallel streams and the default for CompletableFuture's async methods.",
   "tone": "info"
  },
  {
   "emoji": "🌱",
   "title": "Spring @Async trap",
   "text": "Configure your own `TaskExecutor` with a bounded queue and a name prefix. And `@Async` on a method called from the same class doesn't run async (proxies!).",
   "tone": "bad"
  }
 ],
 "quiz": {
  "q": "A pool has core=10, max=100 and an unbounded LinkedBlockingQueue. Under load, how many threads run?",
  "options": [
   "10: tasks queue forever and max is never reached",
   "100",
   "It grows without limit",
   "55 on average"
  ],
  "answer": 0,
  "why": "Threads above core are added only when the queue rejects a task. An unbounded queue never rejects, so you stay at 10."
 }
}
```

## Start here: the mental model

**In one sentence:** a thread pool is a fixed team of workers plus a waiting line; how big the team is, how long the line may get, and what happens when both are full decide whether your service degrades gracefully or falls over.

**An analogy: a coffee shop.**

- **Core threads** = baristas always on shift.
- **Work queue** = the line of customers waiting to order.
- **Max threads** = extra baristas you call in — but *only once the line is completely full*.
- **Rejection policy** = what you do when the line is full and every barista is busy: turn people away (Abort), make the person who's taking orders brew the coffee themselves (CallerRuns), or quietly drop orders (Discard).

The counter-intuitive part: with an **unlimited line**, you never call in extra baristas — the line just grows until the shop is overflowing (memory) and every customer waits forever (latency).

**How to size a pool:** use **Little's Law** — *workers needed ≈ arrival rate × time per task*. 200 requests/s × 0.25 s each ≈ 50 tasks in flight. Then check the downstream limits: a 200-thread pool calling a database with a 20-connection pool still only runs 20 queries at once.

## Key terms

| Term | Plain meaning |
|---|---|
| `ThreadPoolExecutor` | The configurable pool behind `Executors.*` factory methods |
| corePoolSize | Threads kept even when idle |
| maximumPoolSize | Upper bound, reached only when the queue rejects a task |
| Work queue | Holds tasks waiting for a thread (unbounded, bounded or hand-off) |
| keepAliveTime | How long extra (non-core) threads may stay idle before stopping |
| Rejection policy | What happens when threads and queue are full |
| Back-pressure | Slowing producers down when consumers can't keep up |
| Little's Law | In-flight work = arrival rate × time each item spends in the system |
| Bulkhead | Separate pools per dependency so one slow service can't starve the others |
| ForkJoinPool | Work-stealing pool used by parallel streams and async CompletableFuture stages |
| TaskDecorator | Spring hook to copy context (MDC, security) into pool threads |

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

## Worked example: "we increased max threads and nothing changed"

**Symptom.** A report service uses `Executors.newFixedThreadPool(10)` for PDF generation. During month-end, latency climbs from 2 s to 9 minutes and the heap fills up. A teammate raised the pool's `maximumPoolSize` to 50 — no improvement.

**Step 1 — check the queue type.** `newFixedThreadPool` uses an **unbounded** `LinkedBlockingQueue`. Tasks only spill over to extra threads when the queue refuses them, and an unbounded queue never refuses. So the pool stays at 10 threads forever; `maximumPoolSize` is never used. Thousands of queued tasks (each holding request data) fill the heap.

**Step 2 — build the pool explicitly.**

```java
@Bean ThreadPoolTaskExecutor reportExecutor() {
    var ex = new ThreadPoolTaskExecutor();
    ex.setCorePoolSize(10);
    ex.setMaxPoolSize(30);
    ex.setQueueCapacity(200);                       // bounded → pool can grow to 30
    ex.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
    ex.setThreadNamePrefix("report-");
    ex.setTaskDecorator(mdcCopyingDecorator());      // keep trace ids in logs
    return ex;
}
```

**Step 3 — decide what "full" means for users.** Rejections are caught and returned as `503` with `Retry-After`, and the UI switches to "we'll email your report". Better a fast, honest answer than a 9-minute spinner.

**Step 4 — measure.** Bind the executor to Micrometer and alert on queue size and rejections.

**How to tell it in an interview.** "Fixed thread pools use an unbounded queue, so max size is ignored and work piles up. We bounded the queue, let the pool grow, turned overload into fast 503s, and monitored queue depth."

## Cheat sheet

- **Order of decisions:** core threads → queue → extra threads up to max → rejection.
- **Unbounded queue ⇒ max size never used** (`newFixedThreadPool`); **SynchronousQueue + huge max ⇒ thread explosion** (`newCachedThreadPool`).
- **Build pools explicitly:** bounded queue, named threads, deliberate rejection policy, metrics.
- **Size with Little's Law** and the downstream's limits; CPU-bound work ≈ number of cores.
- **One pool per dependency** (bulkhead).
- **Never block inside `ForkJoinPool.commonPool()`** (parallel streams, `supplyAsync` without an executor).
- **Shut down properly:** `shutdown()` → `awaitTermination` → `shutdownNow()`; respect interruption.
- **Spring `@Async`:** proxy-based (no self-invocation), default queue unbounded, copy MDC with a `TaskDecorator`.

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
