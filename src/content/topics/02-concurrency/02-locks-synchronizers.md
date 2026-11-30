---
slug: locks-synchronizers
title: Locks, Synchronizers & Deadlocks
level: Advanced
readTime: 12
tags: synchronized, ReentrantLock, StampedLock, deadlock, AQS
summary: Intrinsic vs explicit locks, read/write and optimistic locking, the AQS framework behind them, and diagnosing deadlocks and contention in production.
---

## `synchronized` vs `ReentrantLock`

| | `synchronized` | `ReentrantLock` |
|---|---|---|
| Acquire/release | Implicit, block-scoped | Explicit `lock()` / `unlock()` in `finally` |
| Try / timeout | ❌ | `tryLock()`, `tryLock(timeout)` |
| Interruptible wait | ❌ | `lockInterruptibly()` |
| Fairness | Unfair | Optional fair mode (lower throughput) |
| Conditions | One wait set (`wait/notify`) | Multiple `Condition`s |
| Virtual threads | Pinned the carrier before JDK 24 (JEP 491 fixed it) | Never pins |
| Diagnostics | Thread dumps show owner | `getQueueLength`, `isHeldByCurrentThread` |

Modern HotSpot `synchronized` is fast (thin locks; biased locking removed in JDK 15/18). Choose `ReentrantLock` for the features, not speed.

```java
private final ReentrantLock lock = new ReentrantLock();
private final Condition notEmpty = lock.newCondition();

public T take() throws InterruptedException {
    lock.lockInterruptibly();
    try {
        while (items.isEmpty()) notEmpty.await();   // ALWAYS loop: spurious wakeups
        return items.removeFirst();
    } finally { lock.unlock(); }
}
```

## Read-write & optimistic locks

- `ReentrantReadWriteLock` – many readers or one writer. Can starve writers; read lock can't be upgraded to write (deadlock).
- `StampedLock` (Java 8) – adds **optimistic reads**: read without locking, then `validate(stamp)`; fall back to a read lock if a write happened. Not reentrant, no conditions.

```java
double distanceFromOrigin() {
    long stamp = sl.tryOptimisticRead();
    double cx = x, cy = y;
    if (!sl.validate(stamp)) {
        stamp = sl.readLock();
        try { cx = x; cy = y; } finally { sl.unlockRead(stamp); }
    }
    return Math.hypot(cx, cy);
}
```

## AQS — AbstractQueuedSynchronizer

Most `j.u.c` synchronizers are built on **AQS**: a `volatile int state` + a CLH-style FIFO queue of waiting threads, parked via `LockSupport.park`. `ReentrantLock` (state = hold count), `Semaphore` (permits), `CountDownLatch` (count), `ReentrantReadWriteLock` (split 16/16 bits).

## Synchronizers cheat-sheet

| Tool | Use for |
|---|---|
| `CountDownLatch` | Wait for N events once (startup, tests) — not reusable |
| `CyclicBarrier` | N threads meet repeatedly at a barrier (phased computation) |
| `Phaser` | Dynamic number of parties, multiple phases |
| `Semaphore` | Limit concurrency to a resource (bulkhead, connection cap) |
| `Exchanger` | Two threads swap buffers |
| `BlockingQueue` | Producer–consumer with back-pressure (`ArrayBlockingQueue` bounded!) |

## Deadlocks

Four Coffman conditions: mutual exclusion, hold-and-wait, no preemption, **circular wait**. Break any one:

- **Global lock ordering** (e.g. lock accounts by ascending ID in a transfer).
- `tryLock` with timeout + back-off.
- Reduce lock scope; never call alien methods (callbacks, listeners) while holding a lock.
- Prefer higher-level concurrency (actors, queues, immutable data).

```java
void transfer(Account a, Account b, BigDecimal amt) {
    Account first = a.id() < b.id() ? a : b, second = first == a ? b : a;
    synchronized (first) { synchronized (second) { a.debit(amt); b.credit(amt); } }
}
```

### Diagnosing in prod
`jstack <pid>` / `jcmd <pid> Thread.print` reports "Found one Java-level deadlock". For contention: JFR events `jdk.JavaMonitorEnter`, `jdk.ThreadPark`; async-profiler in `lock` mode. In databases, deadlocks are the **DB's** — detect via DB logs and order updates consistently.

<!-- signals -->
- Picks the simplest correct primitive and justifies when ReentrantLock/StampedLock are worth it.
- Always uses `while` around `await`/`wait`, `unlock()` in `finally`.
- Knows AQS as the common engine and can sketch how a latch or semaphore uses `state`.
- Has diagnosed a deadlock or lock contention from a thread dump / JFR.

<!-- pitfalls -->
- Locking on `this` or on a publicly reachable object, or on boxed `Integer`/interned `String` literals.
- Calling `notify()` instead of `notifyAll()` with multiple condition predicates → missed signals.
- Holding a lock while doing remote I/O.
- Trying to upgrade a read lock to a write lock in `ReentrantReadWriteLock`.

<!-- questions -->
### Q: When would you choose ReentrantLock over synchronized?
When you need timed or interruptible acquisition (avoid indefinite blocking, deadlock recovery), multiple condition queues (bounded buffer with `notFull`/`notEmpty`), fairness, non-block-structured locking (acquire in one method, release in another — careful), or on JDK 21–23 with virtual threads to avoid carrier pinning. Otherwise `synchronized` is simpler and less error-prone.

### Q: How do you detect and prevent deadlocks?
Detect: thread dump (`jcmd Thread.print`) shows cycles; `ThreadMXBean.findDeadlockedThreads()` can be exposed as a health check. Prevent: consistent global lock ordering, `tryLock` with timeouts, minimizing nested locks and lock scope, not invoking callbacks under locks, using lock-free/immutable designs or a single-writer principle. For DB deadlocks: consistent ordering of row updates, shorter transactions, retry on `DeadlockLoserDataAccessException`.

### Q: [Expert] Explain StampedLock's optimistic read. When is it a bad idea?
`tryOptimisticRead()` returns a stamp without blocking writers; you copy fields into locals, then `validate(stamp)` checks that no write lock was acquired since. If invalid, retry under a real read lock. It's great for read-dominant, tiny critical sections of primitive fields. Bad ideas: reading object graphs that could be in inconsistent states (you might follow a half-updated pointer before validating), needing reentrancy or conditions, or using it from virtual threads with complex flows; misuse is subtle.

### Q: CountDownLatch vs CyclicBarrier vs Phaser?
Latch: one-shot; one or more threads wait until a count reaches zero (counted down by others). Barrier: a fixed number of parties wait for **each other**, reusable, optional barrier action. Phaser: generalizes both with dynamic registration/deregistration and numbered phases.

### Q: [Core] What are spurious wakeups and how do you handle them?
A thread in `wait()`/`await()` may wake without a signal (allowed by the spec and OS primitives). Always re-check the condition in a `while` loop, which also protects against another thread consuming the state between signal and reacquiring the lock.
