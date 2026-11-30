---
slug: virtual-threads
title: Virtual Threads & Structured Concurrency
level: Expert
readTime: 12
tags: Loom, virtual threads, pinning, StructuredTaskScope, ScopedValue
summary: Project Loom from the inside — mounting, carrier threads, pinning, when virtual threads help (and don't), Spring Boot integration and structured concurrency.
---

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
