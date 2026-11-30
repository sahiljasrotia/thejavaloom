---
slug: garbage-collection
title: Garbage Collection & Tuning
level: Expert
readTime: 16
tags: GC, G1, ZGC, Shenandoah, tuning, heap dump
summary: Generational theory, G1 vs ZGC vs Parallel, reading GC logs, choosing a collector for a workload and diagnosing memory leaks in production.
---

## Why generational?

The **weak generational hypothesis**: most objects die young. So the heap is split:

```diagram
{
 "type": "flow",
 "title": "Life of an object in a generational heap",
 "nodes": [
  {
   "id": "alloc",
   "label": "new Order() → Eden",
   "sub": "bump-pointer allocation in a TLAB",
   "detail": "Allocation is a pointer bump in the thread-local allocation buffer — nanoseconds, no locking."
  },
  {
   "id": "minor",
   "label": "Minor GC: still reachable?",
   "kind": "decision",
   "detail": "Young collections trace only from roots + the remembered set (old→young references). Cost is proportional to LIVE objects, not garbage."
  },
  {
   "id": "dead",
   "label": "Dies young — never copied",
   "kind": "ok",
   "detail": "The weak generational hypothesis: most objects die young, so they cost nothing to collect. Eden is simply reset."
  },
  {
   "id": "surv",
   "label": "Copied to survivor space, age++",
   "detail": "Live objects are copied (and compacted) from Eden + S(from) to S(to)."
  },
  {
   "id": "age",
   "label": "Age ≥ MaxTenuringThreshold or survivor full?",
   "kind": "decision",
   "detail": "Objects that survive enough young GCs are promoted. If the survivor space overflows, objects are promoted early — premature promotion."
  },
  {
   "id": "promote",
   "label": "Promoted (tenured) to old gen",
   "kind": "warn",
   "detail": "Copying into old gen is expensive, and garbage there is only reclaimed by concurrent marking + mixed/full collections."
  },
  {
   "id": "old",
   "label": "Old gen: reclaimed by mixed / full GC",
   "detail": "G1 marks concurrently above InitiatingHeapOccupancyPercent, then evacuates the old regions with the most garbage."
  }
 ],
 "variants": [
  {
   "label": "request-scoped DTO",
   "path": [
    "alloc",
    "minor",
    "dead"
   ],
   "answers": {
    "minor": "unreachable"
   },
   "tone": "ok",
   "note": "The common case: allocated, used for one request, gone at the next young GC for free."
  },
  {
   "label": "cache entry (long-lived)",
   "path": [
    "alloc",
    "minor",
    "surv",
    "minor",
    "surv",
    "age",
    "promote",
    "old"
   ],
   "answers": {
    "minor": "reachable",
    "age": "age 15"
   },
   "tone": "info",
   "note": "Long-lived objects belong in old gen; copying them a few times first is the price of generational GC."
  },
  {
   "label": "allocation spike",
   "path": [
    "alloc",
    "minor",
    "surv",
    "age",
    "promote",
    "old"
   ],
   "answers": {
    "minor": "reachable",
    "age": "survivor full"
   },
   "tone": "bad",
   "note": "Medium-lived objects overflow survivor space and are promoted early. Old gen fills with garbage → frequent mixed GCs or even Full GC."
  }
 ]
}
```

Young collections are cheap because cost ∝ **live** objects, not garbage. Cross-generation references (old → young) are tracked with **card tables / remembered sets** so a minor GC doesn't scan the whole old gen.

## Reachability, not reference counting

GC roots: thread stacks (locals), static fields, JNI refs, monitors, class loaders. Anything unreachable is garbage — cycles included. Reference strengths: **strong > soft** (cleared before OOM — caches) **> weak** (cleared next GC — `WeakHashMap`, canonical maps) **> phantom** (post-mortem cleanup — `Cleaner`, replaces `finalize()`, which is deprecated for removal).

## The collectors

| Collector | Flag | Model | Pause | Best for |
|---|---|---|---|---|
| Serial | `-XX:+UseSerialGC` | STW, single thread | High | Tiny heaps, CLI, 1 CPU containers |
| Parallel | `-XX:+UseParallelGC` | STW, multi-thread | Medium-high | Batch throughput |
| **G1** (default 9+) | `-XX:+UseG1GC` | Region-based, mostly concurrent marking, STW evacuation | Target `MaxGCPauseMillis` (200 ms) | General purpose, 4–64 GB |
| **ZGC** | `-XX:+UseZGC` | Concurrent compaction, coloured pointers, load barriers; **generational** by default in JDK 23+ | < 1 ms, independent of heap | Latency-sensitive, large heaps (to 16 TB) |
| Shenandoah | `-XX:+UseShenandoahGC` | Concurrent compaction (Brooks/LRB barriers) | < 10 ms | Low latency on OpenJDK builds |
| Epsilon | `-XX:+UseEpsilonGC` | No-op | 0 | Benchmarks, short jobs |

### G1 in one minute
Heap divided into equal **regions** (1–32 MB). Young, old and **humongous** (objects ≥ ½ region) regions. Phases: young GC → concurrent marking triggered at `InitiatingHeapOccupancyPercent` (adaptive) → **mixed GCs** that evacuate young + the old regions with most garbage ("Garbage First"). A **Full GC** in G1 means it lost the race (evacuation failure / to-space exhausted) — treat as an incident.

### ZGC in one minute
Uses **coloured pointers** (metadata bits in the reference) and **load barriers**: when a thread loads a reference to a relocated object, the barrier fixes it up. So relocation is concurrent and pauses only scan roots. Cost: some throughput (barriers) and more CPU headroom required. With generational ZGC (JDK 21 opt-in, default 23) the throughput gap with G1 is largely closed.

## Tuning playbook (what you'd actually do)

1. **Define the SLO** – p99 latency? throughput? footprint? You can usually pick two.
2. **Get data first** – `-Xlog:gc*:file=gc.log:time,uptime,level,tags:filecount=5,filesize=20m`, JFR (`-XX:StartFlightRecording`), GC metrics via Micrometer (`jvm.gc.pause`).
3. **Right-size the heap** – start with live-set after full GC × 3–4. Set `-Xms = -Xmx` on servers to avoid resize pauses.
4. **Pick the collector** for the SLO; avoid flag soup. With G1, mostly tune `MaxGCPauseMillis` and heap size; let ergonomics handle the rest.
5. **Reduce allocation rate** – often the biggest win: avoid boxing, needless `String` concatenation in hot paths, streams in tight loops, oversized buffers, logging with eager string formatting.
6. **Verify** under production-like load; compare GC logs (GCeasy, GCViewer, JDK Mission Control).

```bash
# Sensible modern defaults for a latency-sensitive Spring Boot service in k8s
-XX:+UseZGC -XX:MaxRAMPercentage=70 -XX:+AlwaysPreTouch \
-Xlog:gc*:file=/logs/gc.log:time,uptime:filecount=5,filesize=20m \
-XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps -XX:+ExitOnOutOfMemoryError
```

## Diagnosing a memory leak

```diagram
{
 "type": "flow",
 "title": "Hunting a memory leak in production",
 "nodes": [
  {
   "id": "sym",
   "label": "Symptom: rising floor after each GC",
   "sub": "sawtooth whose minimum keeps climbing",
   "detail": "High heap usage alone is not a leak. A leak is when old-gen usage **after** GC keeps growing (Micrometer `jvm.memory.used` per area, GC logs)."
  },
  {
   "id": "hist",
   "label": "Class histogram, twice",
   "sub": "`jcmd <pid> GC.class_histogram`",
   "detail": "Cheap, no dump. Diff two snapshots minutes apart to see which classes grow."
  },
  {
   "id": "dump",
   "label": "Heap dump",
   "sub": "`jcmd <pid> GC.heap_dump /tmp/h.hprof`",
   "detail": "Stop-the-world and roughly heap-sized on disk: take it from a drained/canary pod. Or rely on `-XX:+HeapDumpOnOutOfMemoryError`."
  },
  {
   "id": "mat",
   "label": "Eclipse MAT: dominator tree",
   "sub": "Leak Suspects → path to GC roots",
   "detail": "Find the object retaining the most memory and the reference chain keeping it alive (exclude weak/soft refs)."
  },
  {
   "id": "jfr",
   "label": "JFR Old Object Sample",
   "sub": "who allocated the survivors?",
   "detail": "Gives allocation stack traces for long-lived objects with ~1% overhead — safe to leave on in production."
  },
  {
   "id": "fix",
   "label": "Fix + guard rail",
   "kind": "ok",
   "detail": "Typical culprits: unbounded static maps, listeners never removed, ThreadLocals on pooled threads, high-cardinality metric tags. Add bounds (Caffeine maximumSize, `MeterFilter.maximumAllowableTags`) and an alert on post-GC old-gen."
  }
 ]
}
```

Usual suspects: unbounded caches/maps (`static Map`), listeners never removed, `ThreadLocal` on pooled threads, Hibernate first-level cache in long sessions/batch jobs, metrics with unbounded tag cardinality (user IDs as tags!), `String.substring` pre-7u6 (historical).

<!-- signals -->
- Starts from SLOs (latency vs throughput vs footprint) before naming flags.
- Explains *how* G1 and ZGC achieve their pause goals (regions/remembered sets vs coloured pointers/load barriers).
- Knows a G1 Full GC or "to-space exhausted" is a red flag and what causes it (humongous allocations, too small heap, late marking).
- Treats allocation rate as the main lever; can name code-level fixes.
- Has a repeatable leak-hunting workflow with MAT/JFR and has used it.

<!-- pitfalls -->
- Calling `System.gc()` (or relying on `finalize()`) — usually ignored or harmful; disable with `-XX:+DisableExplicitGC` if libraries do it (but beware direct-buffer cleanup).
- Copy-pasting 20 GC flags from a blog for a JDK version they weren't written for.
- Giant heaps "to be safe" with Parallel GC → multi-second full pauses.
- Taking a heap dump of a 30 GB heap on a production node without considering the STW pause and disk.

<!-- questions -->
### Q: How would you choose between G1, ZGC and Parallel GC for a new service?
Start with the SLO. **Batch / throughput** (ETL, offline jobs) where pauses don't matter → Parallel. **General request/response with p99 in the 100s of ms** and heaps up to a few tens of GB → G1 (default; well understood). **Tight tail-latency** (p99.9 < 10 ms, trading, real-time APIs) or **very large heaps** → generational ZGC, accepting ~5–15% more CPU. Validate with load tests and GC logs, not intuition. In small containers (< 2 CPUs, < 1.7 GB) the JVM defaults to Serial — be explicit.

### Q: [Expert] Your G1 logs show "to-space exhausted" followed by a Full GC. What's happening and how do you fix it?
During evacuation G1 couldn't find free regions to copy surviving objects into, so it fails over to an expensive full, single-pass compaction. Causes: heap too small for the live set + promotion rate; concurrent marking started too late (mixed GCs couldn't reclaim old regions in time); bursts of **humongous** allocations eating regions. Fixes: increase heap; lower `InitiatingHeapOccupancyPercent` or `G1ReservePercent` headroom; increase `G1HeapRegionSize` so large arrays aren't humongous; reduce allocation of giant arrays (stream instead of buffering, paginate). Confirm with `-Xlog:gc+humongous=debug`.

### Q: Explain soft, weak and phantom references with real use-cases.
**Soft**: cleared only under memory pressure — memory-sensitive caches (but unpredictable; prefer a bounded Caffeine cache). **Weak**: cleared at the next GC once only weakly reachable — `WeakHashMap` for metadata keyed by objects you don't own, canonicalizing maps, listener registries. **Phantom**: enqueued after the object is finalized-unreachable and `get()` always returns null — used for post-mortem resource cleanup via `java.lang.ref.Cleaner` (e.g. freeing native memory), the replacement for `finalize()`.

### Q: How do you find a memory leak in a production Spring Boot app?
Confirm it's a leak: old-gen usage **after GC** keeps rising (not just high usage). Take a class histogram twice and diff, then a heap dump (prefer from a canary / drained pod). In MAT, look at the dominator tree and path to GC roots. Common Spring culprits: a `@Component` singleton holding a growing `Map`, request-scoped data put in a singleton, unbounded `@Cacheable` with `ConcurrentMapCacheManager`, Micrometer tags with high cardinality, `ThreadLocal`s not removed in filters. Add a regression guard: bounded caches, cardinality limits (`MeterFilter.maximumAllowableTags`).

### Q: What does a GC pause consist of, and why may it be longer than the collector suggests?
Pause = time-to-safepoint + root scanning + the collector's STW work (evacuation, reference processing, class unloading) + leaving safepoint. Hidden contributors: long time-to-safepoint, huge numbers of threads (stack scanning), many `Reference` objects or finalizers, JNI critical regions, swapping (never let a JVM swap), and transparent huge pages compaction stalls. Use `-Xlog:safepoint` and `-Xlog:gc+phases=debug`.

### Q: [Core] What makes an object eligible for GC?
When it's no longer reachable from any GC root through strong references. Setting a reference to `null` only helps if that variable was the last path; cyclic references between unreachable objects are collected fine since Java uses tracing, not reference counting.
