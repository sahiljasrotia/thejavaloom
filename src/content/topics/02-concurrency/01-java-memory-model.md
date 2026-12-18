---
slug: java-memory-model
title: Java Memory Model & happens-before
level: Expert
readTime: 18
tags: JMM, volatile, happens-before, visibility, reordering
summary: Visibility, atomicity and ordering — why code that "obviously works" breaks on multicore CPUs, what volatile really guarantees and how safe publication works.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "The Java Memory Model in 2 minutes",
 "cards": [
  {
   "emoji": "🧠",
   "title": "Each core has its own view",
   "text": "CPU caches and compiler reordering mean one thread's write may **not be seen** by another thread, or may be seen out of order.",
   "punch": "“It obviously works” isn't proof on a multicore CPU.",
   "tone": "warn"
  },
  {
   "emoji": "3️⃣",
   "title": "Three separate problems",
   "text": "**Visibility:** do others see my write? **Atomicity:** is `count++` one step? (No, it's three.) **Ordering:** do things happen in the order I wrote them?",
   "tone": "info"
  },
  {
   "emoji": "➡️",
   "title": "happens-before",
   "text": "The JMM's promise: if A happens-before B, B sees everything A did. Unlocking → locking, a volatile write → a later read, `start()`, `join()` all create it.",
   "punch": "No happens-before = no guarantee."
  },
  {
   "emoji": "📣",
   "title": "volatile",
   "text": "Gives **visibility and ordering**, not atomicity. Perfect for a `running` flag. Useless for `count++` from many threads.",
   "tone": "warn"
  },
  {
   "emoji": "⚛️",
   "title": "Atomics and CAS",
   "text": "`AtomicLong.incrementAndGet()` uses compare-and-swap: lock-free, safe counters. Under heavy contention, `LongAdder` is faster.",
   "tone": "ok"
  },
  {
   "emoji": "🛑",
   "title": "The flag that never stopped",
   "text": "A non-volatile `while (!stop)` loop can be optimised to `while (true)`. The other thread sets `stop = true`… forever ignored.",
   "punch": "Cross-thread flags must be volatile.",
   "tone": "bad"
  }
 ],
 "quiz": {
  "q": "Ten threads each run `counter++` 1,000 times on a `volatile int`. The total is below 10,000. Why?",
  "options": [
   "volatile is broken",
   "The JIT removed some increments",
   "Threads ran out of time",
   "++ is read-modify-write; volatile doesn't make it atomic"
  ],
  "answer": 3,
  "why": "Two threads read the same value and both write +1. Use AtomicInteger, LongAdder or a lock."
 }
}
```

## Start here: the mental model

**In one sentence:** on a multicore machine each thread can see a slightly out-of-date, reordered view of memory, and the Java Memory Model tells you exactly which actions (`volatile`, locks, thread start/join…) force one thread's writes to become visible to another.

**An analogy.** Imagine each CPU core working from its own notebook (registers and caches) and only occasionally syncing with a shared whiteboard (main memory):

- Thread A writes `ready = true` in its notebook. Thread B is still reading its *own* notebook and keeps seeing `false`.
- To save time, A might copy lines to the whiteboard in a different order than it wrote them. B can see `ready = true` before it sees the `data` A wrote first.
- A `volatile` write is like A saying "publish everything I've written so far to the whiteboard, in order". A `volatile` read is B saying "refresh my notebook from the whiteboard before I continue".

**Three separate problems** — mix them up and you will pick the wrong tool:

1. **Atomicity:** can another thread interleave in the middle? (`count++` is three steps.)
2. **Visibility:** will the other thread *ever* see my write?
3. **Ordering:** will it see my writes in the order I made them?

`volatile` fixes 2 and 3 for one variable, **not** 1. `synchronized`/locks fix all three for everything inside the block. Atomics (`AtomicInteger`) fix all three for one variable using CAS.

## Key terms

| Term | Plain meaning |
|---|---|
| Data race | Two threads access the same variable, at least one writes, and nothing orders them |
| Happens-before (HB) | Guarantee that one action's effects are visible to, and ordered before, another |
| Visibility | Whether a write by one thread is seen by another |
| Reordering | Compiler/CPU executing independent instructions in a different order |
| `volatile` | Field whose reads/writes are never cached or reordered across — gives visibility and ordering |
| Monitor / intrinsic lock | The lock behind `synchronized` |
| Atomic operation | Indivisible read-modify-write (e.g. `incrementAndGet`) |
| CAS | Compare-and-swap: "set to B only if it's still A", the basis of lock-free code |
| Safe publication | Making a new object visible to other threads only after it's fully constructed |
| False sharing | Independent variables on the same cache line slowing each other down |

## Three problems, not one

1. **Atomicity** – is the operation indivisible? (`count++` is read-modify-write → not atomic.)
2. **Visibility** – will another thread *see* the write? (Values can sit in registers / store buffers.)
3. **Ordering** – compilers and CPUs **reorder** independent instructions; other threads may observe them out of program order.

The JMM defines when a write is guaranteed visible to a read via the **happens-before** (HB) relation.

## Happens-before rules (memorize these)

| Rule | Meaning |
|---|---|
| Program order | Each action in a thread HB every later action in that thread |
| Monitor lock | `unlock(m)` HB every subsequent `lock(m)` |
| Volatile | A write to volatile `v` HB every subsequent read of `v` |
| Thread start | `t.start()` HB any action in `t` |
| Thread join | All actions in `t` HB `t.join()` returning |
| Final fields | Constructor's writes to `final` fields are visible once the reference is seen (if `this` didn't escape) |
| Transitivity | A HB B and B HB C ⇒ A HB C |
| Concurrency utils | e.g. `executor.submit()` HB task run; `future.get()` sees task's writes; `BlockingQueue.put` HB `take` |

**Piggybacking**: everything written *before* a volatile write is visible to a thread that *reads that volatile* afterwards.

```java
class Config {
    private Map<String,String> data;      // plain
    private volatile boolean ready;       // the "publication flag"

    void load()  { data = readFile(); ready = true; }        // writer
    String get(String k) { return ready ? data.get(k) : null; } // reader sees data
}
```

## volatile: what it is and isn't

✅ Visibility + ordering (acts as a fence; prevents reordering around it).
✅ Atomic reads/writes of `long`/`double` (otherwise may tear on 32-bit).
❌ **Not** atomic compound actions: `volatileCount++` loses updates → use `AtomicInteger`/`LongAdder`.

## Double-checked locking (the classic)

```java
class Registry {
    private static volatile Registry instance;           // volatile is REQUIRED
    static Registry get() {
        Registry r = instance;                            // single volatile read
        if (r == null) {
            synchronized (Registry.class) {
                r = instance;
                if (r == null) instance = r = new Registry();
            }
        }
        return r;
    }
}
```

Without `volatile`, the reference assignment can be reordered before the constructor finishes → another thread sees a non-null, **partially constructed** object. Simpler & lazier: the **holder idiom** (class init is thread-safe) or an `enum` singleton. In Spring, just use a singleton bean.

## Safe publication idioms

- Initialize in a **static initializer**.
- Store into a **`volatile`** field or `AtomicReference`.
- Store into a **`final`** field of a properly constructed object.
- Store into a field guarded by a **lock**.
- Put into a **thread-safe collection** (`ConcurrentHashMap`, `BlockingQueue`).

## Atomics, CAS & VarHandles

`AtomicInteger.incrementAndGet()` uses **CAS** (`lock cmpxchg` on x86): retry until no one else changed the value. Under heavy contention CAS loops spin — `LongAdder` spreads updates across cells and sums on read (great for counters, not for "compare" logic). `VarHandle` (Java 9) gives fine-grained modes: plain, opaque, acquire/release, volatile — used inside JDK and high-performance libs.

**ABA problem**: value goes A → B → A; CAS succeeds though state changed. Use `AtomicStampedReference` or immutable nodes.

## False sharing

Two hot fields on the same 64-byte cache line written by different cores ping-pong the line. Fix with padding or `@jdk.internal.vm.annotation.Contended` (`-XX:-RestrictContended`). `LongAdder`'s cells are `@Contended`.

## Worked example: the shutdown flag that never stopped

**Symptom.** A background poller is supposed to stop when the app shuts down, but in production it keeps running and the JVM hangs on exit. It works fine in the debugger.

```java
class Poller implements Runnable {
    private boolean running = true;           // ← plain field
    public void stop() { running = false; }  // called from the shutdown hook thread
    public void run() {
        while (running) { pollQueue(); }
    }
}
```

**Step 1 — find the missing happens-before.** `stop()` runs on one thread and `run()` on another. Nothing orders the write with the read, so this is a data race. Once `run()` is hot, the JIT may legally hoist the read out of the loop — effectively `if (running) while (true) {...}`. In the debugger the JIT doesn't optimise the same way, which is why the bug hides.

**Step 2 — fix with the smallest correct tool.** We need visibility of one flag, not mutual exclusion:

```java
private volatile boolean running = true;
```

The `volatile` write in `stop()` happens-before every later `volatile` read in `run()`, so the loop is guaranteed to see the change.

**Step 3 — even better in modern code.** Let interruption do the work, which also wakes the thread if it is blocked:

```java
public void run() {
    while (!Thread.currentThread().isInterrupted()) { pollQueue(); }
}
// shutdown: executor.shutdownNow()  → interrupts the worker
```

**How to tell it in an interview.** "The flag had no happens-before edge, so the JIT could hoist the read and the loop never saw the update. `volatile` gives visibility for a single flag; for counters or multi-field invariants you need atomics or a lock."

## Cheat sheet

- **Atomicity ≠ visibility ≠ ordering.** Name which one you need before choosing a tool.
- **`volatile`:** visibility + ordering for one variable; does **not** make `x++` safe.
- **Locks:** unlock happens-before the next lock of the same monitor → everything written inside is visible.
- **Other HB edges:** `Thread.start()`, `Thread.join()`, executor submit → task, `Future.get()`, concurrent collections, `final` fields after construction.
- **Counters:** `AtomicLong` for exact values, `LongAdder` for high-contention metrics.
- **Double-checked locking needs `volatile`**; prefer the holder idiom, an enum, or just a Spring singleton.
- **Never let `this` escape a constructor** (listeners, starting threads) — you lose the `final` field guarantee.
- **"Works in the debugger"** is a classic sign of a visibility bug.

<!-- signals -->
- Separates atomicity, visibility and ordering and gives a bug example for each.
- Can state the HB rules and explain piggybacking on a volatile write.
- Explains *why* DCL needs volatile (constructor reordering) rather than reciting it.
- Knows LongAdder vs AtomicLong trade-offs and false sharing.

<!-- pitfalls -->
- "volatile makes `++` thread-safe."
- Letting `this` escape from a constructor (registering a listener, starting a thread) — final-field guarantees are lost.
- Busy-wait loops on a non-volatile flag — the JIT may hoist the read and loop forever.
- Assuming x86's strong memory model means you can skip `volatile` — the **compiler** still reorders.

<!-- questions -->
### Q: What is happens-before? Give an example of a data race that it explains.
HB is a partial order guaranteeing that the effects of one action are visible to and ordered before another. If two threads access a variable, at least one writes, and the accesses aren't ordered by HB, it's a **data race** and the reader may see stale or out-of-order values. Example: thread A sets `data = x; ready = true;` with a non-volatile `ready`; thread B loops on `while(!ready);` then reads `data`. B may spin forever (hoisted read) or see `ready == true` but old `data` (reordering). Making `ready` volatile creates HB: A's write to `data` → (program order) A's volatile write → B's volatile read → B's read of `data`.

### Q: Why is `volatile` insufficient for a counter, and what would you use instead?
`count++` is load, add, store. Two threads can both load 5, both store 6 — volatile guarantees each sees the latest value at load time but not that the sequence is atomic. Use `AtomicLong.incrementAndGet()` (CAS) for low/moderate contention or when you need the exact value at each step; `LongAdder` for high-contention write-heavy counters (metrics) where reads are rare; or a lock if the counter is part of a bigger invariant.

### Q: [Expert] What guarantees do `final` fields give and when are they lost?
Once a constructor completes, any thread that obtains a reference to the object (even via a data race) sees the correctly initialized values of its `final` fields and of objects reachable through them as of the end of the constructor ("freeze"). The guarantee is lost if `this` escapes during construction (e.g. the constructor registers `this` with a listener or starts a thread that reads fields), or if fields are modified later via reflection.

### Q: Explain false sharing and how you'd detect it.
Independent variables written by different threads that sit on the same cache line cause the line to bounce between cores' caches (coherence traffic), killing scalability although there is no logical contention. Detect with hardware counters (`perf c2c`), or notice that throughput falls as threads increase on supposedly independent counters. Fix by padding, `@Contended`, or per-thread aggregation (`LongAdder`, thread-confined accumulators).

### Q: [Core] Difference between `synchronized` and `volatile`?
`synchronized` provides **mutual exclusion and** visibility (lock release HB subsequent acquire); `volatile` provides only visibility and ordering for a single variable, no mutual exclusion and no atomic compound actions. Use volatile for flags/publication; locks or atomics when you need invariants across multiple steps or variables.
