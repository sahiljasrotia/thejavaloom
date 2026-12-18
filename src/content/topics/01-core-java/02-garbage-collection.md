---
slug: garbage-collection
title: Garbage Collection & Tuning
level: Expert
readTime: 21
tags: GC, G1, ZGC, Shenandoah, tuning, heap dump
summary: Generational theory, G1 vs ZGC vs Parallel, reading GC logs, choosing a collector for a workload and diagnosing memory leaks in production.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Garbage collection in 2 minutes",
 "cards": [
  {
   "emoji": "🗑️",
   "title": "What the GC does",
   "text": "It finds objects nothing can reach any more (starting from **GC roots**: thread stacks, static fields) and frees their memory.",
   "punch": "Unreachable = garbage. Reference counts don't matter."
  },
  {
   "emoji": "👶",
   "title": "Most objects die young",
   "text": "So the heap is split: a small **young generation** collected often and cheaply, and an **old generation** for long-lived objects, collected rarely.",
   "tone": "info"
  },
  {
   "emoji": "⏸️",
   "title": "Stop-the-world pauses",
   "text": "Some GC phases freeze every application thread (**STW**). Long pauses = latency spikes. Modern collectors do most of the work while your app keeps running.",
   "tone": "warn"
  },
  {
   "emoji": "🎛️",
   "title": "Pick a collector",
   "text": "**G1:** the default, good balance. **ZGC:** sub-millisecond pauses for big heaps and strict latency. **Parallel:** max throughput for batch jobs.",
   "punch": "Latency → ZGC. Throughput → Parallel. Unsure → G1."
  },
  {
   "emoji": "📈",
   "title": "Spotting a leak",
   "text": "Heap usage *after* each full GC keeps climbing = something is holding references. Take a **heap dump** and look at what dominates it.",
   "tone": "bad"
  },
  {
   "emoji": "🔧",
   "title": "Tune in this order",
   "text": "Turn on GC logs, size the heap, choose the collector, set a pause goal. Then measure. Most problems are allocation rate or a leak, not GC flags.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "A low-latency API with a 16 GB heap has 300 ms pauses with G1. What's the most direct fix to try?",
  "options": [
   "Switch to the Serial GC",
   "Call System.gc() every minute",
   "Double the young generation",
   "Try ZGC (generational), which keeps pauses under a millisecond"
  ],
  "answer": 3,
  "why": "ZGC does nearly all its work concurrently, so pauses barely depend on heap size. Check GC logs and allocation rate too."
 }
}
```

## Start here: the mental model

**In one sentence:** the garbage collector finds objects your program can no longer reach and reuses their memory — and most of the engineering is about doing that without pausing your application for too long.

**An analogy.** Imagine an office where people keep printing documents and leaving them on desks.

- Most printouts are thrown away within minutes (the **young generation** — cheap to clean because almost everything there is rubbish).
- A few documents are kept for months (the **old generation** — cleaned rarely, but each clean-up is more expensive).
- The cleaner decides what is rubbish by starting from what people are *holding right now* (GC roots: thread stacks, static fields) and following every reference. Anything not reachable is rubbish — even if two rubbish documents point at each other.
- Some cleaners make everyone stop working while they tidy (**stop-the-world** pauses); smarter ones tidy while people keep working (**concurrent** collectors like ZGC).

**The core trade-off.** Every collector balances three things — you can usually optimise two:

1. **Latency** — how long the application pauses.
2. **Throughput** — how much CPU goes to your code versus to GC.
3. **Footprint** — how much memory you need.

**How to think about any GC problem:** *How fast am I allocating? How much is still alive after a collection? Which collector, and what pause/throughput goal?* Most "GC tuning" is actually reducing the allocation rate or fixing a leak.

## Key terms

| Term | Plain meaning |
|---|---|
| GC roots | Starting points for reachability: thread stacks, static fields, JNI references |
| Young / old generation | Areas for new objects and long-lived (promoted) objects |
| Eden / survivor spaces | Where new objects are allocated / where young survivors are copied |
| Minor (young) GC | Collection of the young generation only — frequent and usually short |
| Promotion (tenuring) | Moving an object that survived several young GCs into the old generation |
| Mixed GC (G1) | A young GC that also reclaims some old-generation regions |
| Full GC | Collects the whole heap, usually stop-the-world and slow — a red flag in G1 |
| Stop-the-world (STW) | A pause where all application threads are stopped |
| Concurrent marking | Finding live objects while the application keeps running |
| Allocation rate | MB of new objects per second — the main driver of GC frequency |
| Live set | Data still reachable after a full collection — the minimum heap you need |
| Heap dump | Snapshot of every object in the heap, analysed with Eclipse MAT |

## Why generational?

The **weak generational hypothesis**: most objects die young. So the heap is split:

```diagram
{
 "type": "flow",
 "title": "Life of an object in a generational heap",
 "nodes": [
  {
   "id": "alloc",
   "label": "new object → Eden",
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
   "note": "The common case: allocated, used for one request, gone at the next young GC for free.",
   "logs": [
    "// new OrderDto() is allocated in Eden by bumping this thread's TLAB pointer (~20 ns, no lock, no GC)",
    "[0.512s][info][gc,start] GC(7) Pause Young (Normal) (G1 Evacuation Pause)\n// Eden is full, so a young GC starts. G1 traces from GC roots (thread stacks, statics):\n// the request already finished, so nothing references the OrderDto any more",
    "[0.518s][info][gc,heap ] GC(7) Eden regions: 25->0(24)\n[0.518s][info][gc,heap ] GC(7) Survivor regions: 1->1(4)\n[0.518s][info][gc      ] GC(7) Pause Young (Normal) (G1 Evacuation Pause) 140M->44M(512M) 5.912ms\n// the OrderDto was never copied: its Eden region was simply reset. Dead objects cost nothing to collect"
   ]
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
   "note": "Long-lived objects belong in old gen; copying them a few times first is the price of generational GC.",
   "logs": [
    "// new PriceEntry() is allocated in Eden (TLAB) and put into a static cache map, so it stays reachable",
    "[1.204s][info][gc,start] GC(12) Pause Young (Normal) (G1 Evacuation Pause)\n// young GC #1 for this object: it is reachable from a GC root (the static PriceCache map)",
    "[1.209s][debug][gc,age ] GC(12) - age   1:    1048576 bytes,    1048576 total\n[1.209s][info ][gc,heap] GC(12) Survivor regions: 1->2(4)\n// copied Eden -> survivor space; its age goes 0 -> 1",
    "[2.931s][info][gc,start] GC(13) Pause Young (Normal) (G1 Evacuation Pause)\n// next young GC: still reachable",
    "[2.936s][debug][gc,age ] GC(13) - age   2:    1048576 bytes,    1048576 total\n// copied survivor -> survivor again, age 1 -> 2. This repeats at every young GC while it stays alive",
    "[24.81s][debug][gc,age ] GC(26) Desired survivor size 2097152 bytes, new threshold 15 (max threshold 15)\n[24.81s][debug][gc,age ] GC(26) - age  15:    1048576 bytes,    1048576 total\n// after 15 young GCs it reaches the tenuring threshold",
    "[24.82s][info][gc,heap ] GC(26) Old regions: 10->11\n// promoted: copied one last time into an old-generation region. Young GCs no longer touch it",
    "[61.40s][info][gc      ] GC(40) Pause Young (Concurrent Start) (G1 Evacuation Pause) 402M->351M(512M) 7.1ms\n[61.40s][info][gc      ] GC(41) Concurrent Mark Cycle\n[62.95s][info][gc      ] GC(41) Concurrent Mark Cycle 1550.3ms\n[63.02s][info][gc      ] GC(43) Pause Young (Mixed) (G1 Evacuation Pause) 410M->262M(512M) 9.4ms\n// old gen passed the occupancy threshold: G1 marks it concurrently, then mixed GCs reclaim the\n// old regions with the most garbage. The cache entry survives because it is still referenced"
   ]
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
   "note": "Medium-lived objects overflow survivor space and are promoted early. Old gen fills with garbage → frequent mixed GCs or even Full GC.",
   "logs": [
    "// traffic burst: ~500 MB/s of short-lived request buffers, so Eden fills every ~0.1 s",
    "[5.101s][info][gc,start] GC(30) Pause Young (Normal) (G1 Evacuation Pause)\n// many buffers are still in use by in-flight requests at this instant, so lots of objects look live",
    "[5.110s][info][gc,heap ] GC(30) Survivor regions: 2->4(4)\n// survivor space is completely full",
    "[5.110s][debug][gc,age ] GC(30) Desired survivor size 2097152 bytes, new threshold 1 (max threshold 15)\n// survivor overflow: the JVM drops the tenuring threshold from 15 to 1",
    "[5.110s][info][gc,heap ] GC(30) Old regions: 40->58\n// objects only one GC old are promoted straight into old gen: premature promotion",
    "[6.880s][info][gc      ] GC(35) Pause Young (Concurrent Start) (G1 Evacuation Pause) 470M->430M(512M) 11.2ms\n[8.120s][info][gc      ] GC(39) Pause Young (Mixed) (G1 Evacuation Pause) 488M->301M(512M) 14.8ms\n// old gen fills with garbage that died right after promotion, so G1 needs frequent mixed GCs.\n// If marking can't keep up you'll see: Pause Full (G1 Compaction Pause) ... 800ms"
   ]
  }
 ],
 "logNote": "Lines in [brackets] are what the JVM prints with -Xlog:gc*,gc+age=debug (G1, 512 MB heap). Lines starting with // explain what happened."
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

## Worked example: p99 latency spikes every few minutes

**Symptom.** A pricing API on G1 with an 8 GB heap normally answers in 40 ms, but every 3–5 minutes p99 jumps to 900 ms for a few seconds.

**Step 1 — correlate with GC.** Enable unified GC logging (`-Xlog:gc*:file=gc.log:time,uptime`) and plot `jvm.gc.pause` from Micrometer. The spikes line up exactly with entries like:

```
[gc] GC(482) Pause Full (G1 Compaction Pause) 6120M->2310M(8192M) 860.214ms
```

A **Full GC** in G1 means it fell behind — normally G1 should handle the old generation with concurrent marking and mixed collections.

**Step 2 — find out why it fell behind.** Earlier in the log:

```
[gc] GC(479) To-space exhausted
[gc,humongous] Humongous region allocation ... 4 regions
```

The service builds a 12 MB `byte[]` per request to serialise a report. With 4 MB regions, each array is a **humongous object** that goes straight into old-generation regions, so old gen fills much faster than concurrent marking can clean it.

**Step 3 — fix the cause, not the symptom.**

1. Stream the report straight to the response instead of buffering it in one array (removes the humongous allocations).
2. As a safety net, raise the region size so fewer objects count as humongous: `-XX:G1HeapRegionSize=16m`.
3. Verify in staging under the same load: Full GCs disappear, mixed GCs reclaim old regions, p99 back to 60 ms.

**How to tell it in an interview.** "Spikes correlated with G1 Full GCs. The logs showed humongous allocations from a 12 MB buffer per request filling old gen faster than marking could keep up. We streamed the payload instead and raised the region size — the Full GCs disappeared and p99 fell from 900 to 60 ms. Lesson: read the GC log before touching flags."

## Cheat sheet

- **Reachability, not reference counting:** cycles of unreachable objects are collected fine.
- **Weak generational hypothesis:** most objects die young → young GCs are cheap.
- **Pick the collector by goal:** Parallel = throughput/batch, G1 = balanced default, ZGC = sub-millisecond pauses on big heaps.
- **G1 Full GC or "to-space exhausted"** = it lost the race: heap too small, marking too late, or humongous allocations.
- **First lever is allocation rate**, not flags: avoid boxing, giant buffers, needless copies.
- **Leak test:** old-gen usage *after* GC keeps rising → class histogram ×2, heap dump, MAT dominator tree.
- **Server JVMs:** set `-Xms` = `-Xmx`, always log GC, `-XX:+HeapDumpOnOutOfMemoryError`.
- **Never call `System.gc()`**; `finalize()` is deprecated — use `Cleaner` or try-with-resources.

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
