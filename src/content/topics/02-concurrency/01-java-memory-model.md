---
slug: java-memory-model
title: Java Memory Model & happens-before
level: Expert
readTime: 13
tags: JMM, volatile, happens-before, visibility, reordering
summary: Visibility, atomicity and ordering — why code that "obviously works" breaks on multicore CPUs, what volatile really guarantees and how safe publication works.
---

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
