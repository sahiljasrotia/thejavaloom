---
slug: virtual-threads
title: Virtual Threads & Structured Concurrency
level: Expert
readTime: 16
tags: Loom, virtual threads, pinning, StructuredTaskScope, ScopedValue
summary: Project Loom from the inside — mounting, carrier threads, pinning, when virtual threads help (and don't), Spring Boot integration and structured concurrency.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Virtual threads in 2 minutes",
 "cards": [
  {
   "emoji": "🪶",
   "title": "Threads that cost almost nothing",
   "text": "Virtual threads are managed by the JVM, not the OS. You can have **millions**. They borrow a real (carrier) thread only while running."
  },
  {
   "emoji": "⏸️",
   "title": "Blocking becomes cheap",
   "text": "When a virtual thread waits on I/O, it **unmounts** and the carrier runs someone else. Simple blocking code scales like async code.",
   "punch": "Write blocking code. Get async scale.",
   "tone": "ok"
  },
  {
   "emoji": "🙅",
   "title": "Doesn't speed up CPU work",
   "text": "Number crunching still needs real cores. Virtual threads help when threads mostly **wait** (HTTP, DB, queues).",
   "tone": "warn"
  },
  {
   "emoji": "📌",
   "title": "Pinning",
   "text": "Blocking inside `synchronized` (before Java 24) or native code **pins** the carrier, so it can't run others. Prefer `ReentrantLock` in hot paths on older JDKs.",
   "tone": "bad"
  },
  {
   "emoji": "🚰",
   "title": "Don't pool them, limit the resource",
   "text": "Never pool virtual threads. Protect the database with a **Semaphore** or the connection pool size, not with thread count.",
   "tone": "warn"
  },
  {
   "emoji": "🌱",
   "title": "Spring Boot: one line",
   "text": "`spring.threads.virtual.enabled=true` (Boot 3.2+) runs Tomcat requests, `@Async` and more on virtual threads.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "After switching to virtual threads, 10,000 concurrent requests overwhelm the database. Best fix?",
  "options": [
   "Go back to a 200-thread pool",
   "Pool the virtual threads",
   "Increase carrier threads",
   "Limit DB access with the connection pool or a Semaphore"
  ],
  "answer": 3,
  "why": "Virtual threads remove the thread cap that used to protect downstream systems. Limit the scarce resource itself."
 }
}
```

## Start here: the mental model

**In one sentence:** a virtual thread is a very cheap thread managed by the JVM; when it waits for I/O it steps aside and frees the real OS thread underneath, so you can write simple blocking code and still handle tens of thousands of concurrent requests.

**An analogy: a restaurant with table-side ordering.**

- **Platform threads** are waiters who take an order, then stand at the kitchen door until the food is ready. With 200 waiters you can serve 200 tables at once, no matter how idle the waiters are.
- **Virtual threads** are waiters who take an order, leave a ticket in the kitchen and go serve other tables. When the food is ready, any free waiter picks it up. A handful of real people (carrier threads) can look after thousands of tables.
- **Pinning** is a waiter who is handcuffed to the kitchen door (blocking inside `synchronized` on JDK 21–23) — they can't help anyone else while they wait.

**What they do and don't change.**

| Helps | Doesn't help |
|---|---|
| Many concurrent requests that mostly *wait* (HTTP, JDBC, messaging) | CPU-heavy work — still limited by cores |
| Replacing complex async/reactive code with plain blocking code | A slow database — 10,000 virtual threads still share a 20-connection pool |
| Thread-per-request at massive scale | Memory used by big `ThreadLocal` caches (multiplied by thread count) |

**How to think about it:** with platform threads, *the pool size* limits concurrency. With virtual threads, threads are no longer the limit — so you must protect downstreams explicitly (connection pools, semaphores, rate limits).

## Key terms

| Term | Plain meaning |
|---|---|
| Platform thread | Classic Java thread backed 1:1 by an OS thread (~1 MB stack) |
| Virtual thread | JVM-managed thread whose stack lives on the heap while it waits |
| Carrier thread | Platform thread that runs (carries) virtual threads |
| Mount / unmount | Attaching a virtual thread to a carrier / detaching it while it waits |
| Continuation | The saved stack of a paused virtual thread |
| Pinning | A virtual thread that can't unmount and blocks its carrier |
| Structured concurrency | Treating a group of subtasks as one unit with one lifetime |
| `StructuredTaskScope` | API that forks subtasks and joins/cancels them together |
| `ScopedValue` | Immutable, scoped replacement for many `ThreadLocal` uses |
| Semaphore | Counter that limits how many threads may do something at once |

## What they are

A **virtual thread** is a `java.lang.Thread` managed by the JVM rather than the OS. Many virtual threads are multiplexed onto a small pool of **carrier** (platform) threads — a `ForkJoinPool` sized to CPU count.

```diagram
{
 "type": "states",
 "title": "A virtual thread's life",
 "width": 660,
 "height": 250,
 "start": "new",
 "states": [
  {
   "id": "new",
   "label": "NEW",
   "x": 80,
   "y": 60,
   "detail": "`Thread.ofVirtual().start(task)` or one per task from `newVirtualThreadPerTaskExecutor()`. Costs a few hundred bytes."
  },
  {
   "id": "run",
   "label": "MOUNTED",
   "x": 320,
   "y": 60,
   "tone": "ok",
   "detail": "Running on a carrier thread from a ForkJoinPool sized to the CPU count."
  },
  {
   "id": "park",
   "label": "PARKED",
   "x": 570,
   "y": 60,
   "detail": "Unmounted: its stack frames were copied to the heap and the carrier is free to run other virtual threads. Costs only heap memory."
  },
  {
   "id": "pin",
   "label": "PINNED",
   "x": 320,
   "y": 200,
   "tone": "bad",
   "detail": "Blocked but can't unmount, so it holds its carrier. JDK 21–23: blocking inside `synchronized`; any JDK: native frames. Detect with JFR `jdk.VirtualThreadPinned`."
  },
  {
   "id": "done",
   "label": "TERMINATED",
   "x": 570,
   "y": 200,
   "detail": "Task finished. Never pool virtual threads — create one per task."
  }
 ],
 "transitions": [
  {
   "from": "new",
   "to": "run",
   "label": "start()",
   "detail": "Scheduled onto a free carrier."
  },
  {
   "from": "run",
   "to": "park",
   "label": "blocking call",
   "detail": "Socket reads, `Thread.sleep`, `ReentrantLock`, `BlockingQueue.take`: JDK blocking APIs are virtual-thread aware, so they park the VT and free the carrier."
  },
  {
   "from": "park",
   "to": "run",
   "label": "I/O ready → remount",
   "detail": "The poller (epoll/kqueue) wakes it; it may resume on a different carrier."
  },
  {
   "from": "run",
   "to": "pin",
   "label": "synchronized + I/O",
   "detail": "On JDK 21–23 the monitor pins the carrier. If all carriers pin, throughput collapses. Fixed by JEP 491 in JDK 24; before that use `ReentrantLock`."
  },
  {
   "from": "pin",
   "to": "run",
   "label": "I/O done",
   "detail": "The carrier was blocked the whole time — no other virtual thread could use it."
  },
  {
   "from": "run",
   "to": "done",
   "label": "run() returns",
   "detail": "Thread ends; nothing to return to a pool."
  }
 ]
}
```

When a virtual thread performs a **blocking operation** (socket read, `sleep`, `BlockingQueue.take`, `ReentrantLock.lock`), the JDK **unmounts** it: its stack frames are copied to the heap and the carrier is free to run another virtual thread. When the I/O completes, it's **remounted** (possibly on another carrier).

```java
try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
    IntStream.range(0, 10_000).forEach(i ->
        executor.submit(() -> { Thread.sleep(Duration.ofSeconds(1)); return i; }));
}   // ~1 second total, 10k concurrent tasks, a handful of OS threads
```

## When they help — and when they don't

✅ High-concurrency, **I/O-bound** request/response (REST calls, JDBC, messaging).
✅ Replacing callback/reactive code purely written for scalability.
❌ **CPU-bound** work — no faster than platform threads; parallelism is still bounded by cores.
❌ They don't make the downstream faster: 10k virtual threads hitting a 20-connection Hikari pool simply wait on the pool. **Concurrency limits move to resources** → use semaphores/bulkheads.

## Pinning

A virtual thread is **pinned** (can't unmount, so it blocks its carrier) when:
- Blocking inside `synchronized` — **fixed in JDK 24 (JEP 491)**; on 21–23 prefer `ReentrantLock` around blocking I/O.
- Inside a native method / foreign function call.

Detect with JFR `jdk.VirtualThreadPinned` (or `-Djdk.tracePinnedThreads=full` on 21–23).

## Rules of thumb

- **Never pool virtual threads.** Create one per task. Pooling exists to amortize expensive threads — they're cheap.
- **Rethink `ThreadLocal`** — fine semantically, but with millions of threads, heavy per-thread caches (e.g. `SimpleDateFormat` caches, big buffers) blow memory. Prefer **`ScopedValue`** (final in JDK 25).
- Limit concurrency to a resource with a `Semaphore`, not by pool size.
- Keep libraries current: older JDBC drivers / HTTP clients used `synchronized` around I/O.

## Spring Boot 3.2+

```yaml
spring:
  threads:
    virtual:
      enabled: true   # Tomcat/Jetty request handling, @Async, @Scheduled, Kafka/Rabbit listeners …
```

Combine with the blocking `RestClient`/`JdbcClient` and you get WebFlux-like scalability with Spring MVC code. Watch HikariCP `maximumPoolSize` and outbound connection pools — they become the real limits.

## Structured concurrency (preview → evolving API)

Treat a group of concurrent subtasks as **one unit of work**: if one fails, siblings are cancelled; the scope can't outlive its block; thread dumps show the parent–child tree.

```java
// JDK 25 preview API (StructuredTaskScope.open + Joiner)
Response handle(String userId) throws InterruptedException {
    try (var scope = StructuredTaskScope.open()) {          // default: fail if any fails
        Subtask<User>   user   = scope.fork(() -> users.find(userId));
        Subtask<Orders> orders = scope.fork(() -> orderService.recent(userId));
        scope.join();                                       // waits; cancels siblings on failure
        return new Response(user.get(), orders.get());
    }
}
```

## ScopedValue

```java
static final ScopedValue<RequestCtx> CTX = ScopedValue.newInstance();
ScopedValue.where(CTX, ctx).run(() -> service.process());   // immutable, bounded lifetime,
                                                             // inherited by forked subtasks
```

## Worked example: moving a gateway service to virtual threads

**Situation.** An API aggregation service (Spring Boot 3.3, Java 21) calls three downstream services per request. Each request spends ~95% of its time waiting. At 1,500 req/s with Tomcat's 200 platform threads, requests queue and p99 reaches 3 s.

**Step 1 — enable virtual threads.**

```yaml
spring.threads.virtual.enabled: true
```

Tomcat, `@Async` and scheduled tasks now run on virtual threads. The blocking `RestClient` code is unchanged.

**Step 2 — first load test.** Throughput rises, then collapses at ~1,800 req/s. A JFR recording shows many `jdk.VirtualThreadPinned` events from an old HTTP client library that wraps its socket reads in `synchronized`.

**Step 3 — fix pinning.** Upgrade the library (newer versions use `ReentrantLock`). Alternatively move to JDK 24+, where `synchronized` no longer pins (JEP 491).

**Step 4 — protect the downstreams.** With no thread-pool limit any more, the service now sends 3,000 concurrent calls to the inventory service, which starts failing. Add an explicit limit:

```java
private final Semaphore inventoryLimit = new Semaphore(200);

Stock stock(String sku) throws InterruptedException {
    inventoryLimit.acquire();
    try { return inventoryClient.get(sku); } finally { inventoryLimit.release(); }
}
```

**Result.** 4,000 req/s at p99 180 ms on the same hardware, with simple blocking code and an explicit budget for each dependency.

**How to tell it in an interview.** "Virtual threads removed the thread-pool ceiling, but that moved the limit to our downstreams, so we added semaphores per dependency. JFR showed pinning from an old client using `synchronized`; upgrading fixed it."

## Cheat sheet

- **Great for I/O-bound concurrency**, no help for CPU-bound work.
- **Never pool virtual threads** — one per task (`newVirtualThreadPerTaskExecutor()`).
- **Limit resources, not threads:** connection pools, semaphores, rate limiters.
- **Pinning:** blocking inside `synchronized` (JDK 21–23) or native code; detect with JFR `jdk.VirtualThreadPinned`; fixed for monitors in JDK 24.
- **Be careful with heavy `ThreadLocal` caches;** prefer `ScopedValue` (final in JDK 25).
- **Spring Boot 3.2+:** `spring.threads.virtual.enabled=true`; pair with `RestClient`/`JdbcClient`.
- **Structured concurrency** gives subtasks a shared lifetime: failure cancels siblings, nothing leaks.
- **Reactive is still the better fit** for streaming and end-to-end back-pressure.

<!-- signals -->
- Explains mounting/unmounting and that throughput gains come from cheap blocking, not faster execution.
- Knows pinning causes, how to detect it, and that JDK 24 fixed `synchronized` pinning.
- Moves concurrency control to resources (semaphores, pool sizes) instead of thread pools.
- Can articulate when to still choose reactive (streaming, back-pressure) vs virtual threads.

<!-- pitfalls -->
- Pooling virtual threads in a fixed-size executor.
- Expecting CPU-bound workloads to speed up.
- Unbounded fan-out overwhelming downstreams that used to be protected by a thread pool limit.
- Large `ThreadLocal` caches multiplied by millions of threads.

<!-- questions -->
### Q: How do virtual threads achieve high throughput for blocking code?
Blocking JDK APIs were retrofitted to be virtual-thread-aware: instead of blocking the OS thread, they park the virtual thread, save its continuation (stack) to the heap and free the carrier. The I/O is completed by a poller (epoll/kqueue/IOCP); the virtual thread is then rescheduled. Since a parked virtual thread costs only heap memory, you can have millions of concurrent blocked tasks on a few OS threads, so throughput (by Little's Law) is no longer bounded by thread count.

### Q: [Expert] What is pinning and how do you handle it on Java 21?
Pinning is when a virtual thread can't unmount while blocked, so it holds the carrier thread. On 21–23 the main causes are blocking inside `synchronized` blocks/methods and native frames. If enough virtual threads pin, all carriers are blocked → throughput collapse or even deadlock-like stalls. Handle it by: detecting with JFR `jdk.VirtualThreadPinned`; replacing `synchronized` around I/O with `ReentrantLock`; upgrading libraries (JDBC drivers, connection pools); or upgrading to JDK 24+ where monitors no longer pin. The carrier pool can temporarily compensate (`jdk.virtualThreadScheduler.maxPoolSize`) but that's a band-aid.

### Q: Would you migrate a WebFlux service to virtual threads?
It depends on why it's reactive. If reactive was chosen only for scalability of request/response I/O, migrating to Spring MVC + virtual threads usually improves readability, debuggability and onboarding with similar throughput — but it's a rewrite, so justify it by maintenance cost. If the service relies on streaming, back-pressure, or reactive drivers end-to-end (SSE, websockets, Kafka reactive), keep it. A pragmatic path: new services on MVC + VT, existing reactive ones left alone unless they're a pain point.

### Q: Why shouldn't you pool virtual threads, and how do you limit concurrency then?
Pools exist to reuse expensive resources; virtual threads are cheap to create and are meant to be one-per-task. Pooling them reintroduces queueing limits and ThreadLocal leakage across tasks. To limit concurrency to a downstream, use a `Semaphore` (bulkhead), connection-pool size, or a rate limiter — limiting the resource, not threads.

### Q: [Advanced] What does structured concurrency add over an ExecutorService?
Lifetimes: subtasks are confined to a lexical scope — the parent can't return until children complete; failure of one can automatically cancel siblings (short-circuit), cancellation/interrupt of the parent propagates to children, and observability tools show a task hierarchy. With a plain executor, leaked tasks, orphaned work after a failure and lost errors are common.
