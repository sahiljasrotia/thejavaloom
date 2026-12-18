---
slug: locks-synchronizers
title: Locks, Synchronizers & Deadlocks
level: Advanced
readTime: 17
tags: synchronized, ReentrantLock, StampedLock, deadlock, AQS
summary: Intrinsic vs explicit locks, read/write and optimistic locking, the AQS framework behind them, and diagnosing deadlocks and contention in production.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Locks & deadlocks in 2 minutes",
 "cards": [
  {
   "emoji": "🔒",
   "title": "synchronized vs ReentrantLock",
   "text": "`synchronized` is simple and released automatically. `ReentrantLock` adds `tryLock` with a timeout, interruptible waits, fairness and multiple conditions.",
   "punch": "Need a timeout? ReentrantLock."
  },
  {
   "emoji": "📖",
   "title": "Read-write locks",
   "text": "Many readers **or** one writer. Great when reads vastly outnumber writes. `StampedLock` adds optimistic reads that take no lock at all.",
   "tone": "info"
  },
  {
   "emoji": "🧱",
   "title": "AQS powers them all",
   "text": "`ReentrantLock`, `Semaphore`, `CountDownLatch`: all built on **AbstractQueuedSynchronizer**, one state int plus a queue of waiting threads.",
   "tone": "info"
  },
  {
   "emoji": "🧰",
   "title": "Pick the right tool",
   "text": "**CountDownLatch:** wait for N things, once. **Semaphore:** max N at a time. **CyclicBarrier:** N threads meet, repeatedly.",
   "tone": "ok"
  },
  {
   "emoji": "💀",
   "title": "Deadlock",
   "text": "Thread 1 holds A and wants B. Thread 2 holds B and wants A. Both wait forever. A thread dump shows “Found one Java-level deadlock”.",
   "tone": "bad"
  },
  {
   "emoji": "🔢",
   "title": "The fix: lock ordering",
   "text": "Always take locks in the **same global order** (e.g. lower account ID first). Or use `tryLock` with a timeout and back off.",
   "punch": "Same order everywhere = no deadlock.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "Transfers between accounts sometimes freeze the service. Each transfer locks `from` then `to`. Simplest fix?",
  "options": [
   "Use volatile balances",
   "Always lock the account with the lower ID first",
   "Add more threads",
   "Use a bigger thread pool"
  ],
  "answer": 1,
  "why": "A→B and B→A in parallel lock in opposite orders: a deadlock. A consistent global order makes a cycle impossible."
 }
}
```

## Start here: the mental model

**In one sentence:** a lock lets only one thread at a time touch shared state, and synchronizers (latches, semaphores, barriers) let threads wait for each other in specific patterns — the art is using the simplest one that's correct and never holding locks in an order that can deadlock.

**An analogy.** A lock is a single key to a meeting room:

- **`synchronized`** — the key hangs by the door; you take it on the way in and it's returned automatically when you leave, even if you storm out (exception).
- **`ReentrantLock`** — you manage the key yourself: you can *wait at most 2 seconds* for it (`tryLock`), give up if someone interrupts you, and you **must** return it in a `finally` block.
- **Read-write lock** — many people can read the whiteboard at once, but only one can write and nobody reads while they do.
- **Deadlock** — Alice holds the key to room A and waits for room B; Bob holds B and waits for A. Both wait forever.

**The synchronizer toolbox in one line each:** *latch* = "wait until N things happened", *barrier* = "wait until all of us arrive", *semaphore* = "at most N at a time", *blocking queue* = "hand work from producers to consumers with back-pressure".

**How to think about it:** first try not to share mutable state (immutability, confinement, message passing). If you must share, prefer high-level tools (`ConcurrentHashMap`, `BlockingQueue`, atomics) over raw locks. If you must lock, keep the critical section tiny and acquire multiple locks in one global order.

## Key terms

| Term | Plain meaning |
|---|---|
| Critical section | Code that must run by one thread at a time |
| Mutual exclusion | Guarantee that only one thread holds a lock |
| Reentrant | The thread holding a lock can acquire it again without blocking itself |
| Fair lock | Grants the lock in arrival order (slower, but no starvation) |
| Condition | A wait/notify queue attached to a lock (`await`/`signal`) |
| Spurious wakeup | A waiting thread wakes without a signal — always re-check in a loop |
| Deadlock | Threads waiting on each other in a cycle, forever |
| Livelock | Threads keep reacting to each other but make no progress |
| Starvation | A thread never gets the resource because others always win |
| AQS | `AbstractQueuedSynchronizer`: the framework under most `java.util.concurrent` locks |
| Contention | Many threads competing for the same lock |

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

## Worked example: a money transfer that froze the service

**Symptom.** Under peak load, a wallet service stops responding. CPU is idle, the thread count is stable, health checks time out.

**Step 1 — take a thread dump.** `jcmd <pid> Thread.print` ends with:

```
Found one Java-level deadlock:
"http-nio-8080-exec-12": waiting to lock monitor 0x...(a Wallet id=7),
   which is held by "http-nio-8080-exec-31"
"http-nio-8080-exec-31": waiting to lock monitor 0x...(a Wallet id=3),
   which is held by "http-nio-8080-exec-12"
```

**Step 2 — read the code.**

```java
void transfer(Wallet from, Wallet to, BigDecimal amount) {
    synchronized (from) {
        synchronized (to) {
            from.debit(amount); to.credit(amount);
        }
    }
}
```

Transfer 3 → 7 locks wallet 3 then 7; transfer 7 → 3 at the same moment locks 7 then 3. Classic lock-ordering deadlock.

**Step 3 — fix by imposing a global order.**

```java
void transfer(Wallet from, Wallet to, BigDecimal amount) {
    Wallet first = from.id() < to.id() ? from : to;
    Wallet second = first == from ? to : from;
    synchronized (first) { synchronized (second) {
        from.debit(amount); to.credit(amount);
    }}
}
```

**Step 4 — question the design.** In-memory locks only protect one JVM. With three pods, the real fix is in the database: an atomic `UPDATE … WHERE balance >= :amount`, or `SELECT … FOR UPDATE` on both rows in id order, plus a ledger table.

**How to tell it in an interview.** "The thread dump showed a lock cycle from opposite transfer directions. Ordering locks by id removed the cycle, and because we run several instances we moved the invariant into the database with ordered row locks."

## Cheat sheet

- **Default to `synchronized`;** use `ReentrantLock` for `tryLock`, timeouts, interruptibility, multiple conditions, or virtual threads on JDK 21–23.
- **Always `unlock()` in `finally`;** always `await()`/`wait()` inside a `while` loop.
- **Deadlock needs all four:** mutual exclusion, hold-and-wait, no preemption, circular wait — break circular wait with a global lock order.
- **Never call unknown code** (callbacks, listeners, remote calls) while holding a lock.
- **`StampedLock`** = optimistic reads for tiny, read-heavy critical sections; not reentrant.
- **Pick the synchronizer:** `CountDownLatch` (one-shot), `CyclicBarrier` (repeat), `Semaphore` (limit concurrency), `BlockingQueue` (producer/consumer).
- **Diagnose:** `jcmd Thread.print` for deadlocks; JFR `JavaMonitorEnter` / async-profiler lock mode for contention.
- **Locks are per JVM** — for multiple instances, put the invariant in the database or use a proper distributed design.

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
