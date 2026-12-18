---
slug: concurrent-collections
title: Concurrent Collections & Iterators
level: Expert
readTime: 18
tags: ConcurrentHashMap, synchronizedMap, CopyOnWriteArrayList, BlockingQueue, LongAdder, ConcurrentModificationException
summary: Sharing collections between threads safely — synchronized wrappers vs ConcurrentHashMap, why check-then-act loses updates and how compute/merge fix it, copy-on-write lists, the BlockingQueue family, and the three iterator contracts (fail-fast, weakly consistent, snapshot).
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Concurrent collections in 2 minutes",
 "cards": [
  {
   "emoji": "🚦",
   "title": "Synchronized wrappers = one big lock",
   "text": "`Collections.synchronizedMap` locks the whole map for every call. Safe, but threads queue up, and iterating still needs a manual lock.",
   "tone": "warn"
  },
  {
   "emoji": "🏎️",
   "title": "Concurrent collections scale",
   "text": "`ConcurrentHashMap` locks per bucket; reads take no lock. Many threads work in parallel.",
   "punch": "Shared map → ConcurrentHashMap.",
   "tone": "ok"
  },
  {
   "emoji": "⚛️",
   "title": "Compound actions need atomic methods",
   "text": "`get` then `put` loses updates even on a CHM. Use `compute`, `merge` or `computeIfAbsent`: one atomic operation.",
   "tone": "bad"
  },
  {
   "emoji": "📸",
   "title": "Copy-on-write",
   "text": "`CopyOnWriteArrayList` copies the whole array on every write. Reads are free and never throw. Perfect for listener lists; terrible for busy writes.",
   "tone": "info"
  },
  {
   "emoji": "🤝",
   "title": "BlockingQueue = producer meets consumer",
   "text": "`put` waits when the queue is full, `take` waits when it's empty. A **bounded** queue gives you back-pressure for free.",
   "punch": "Always bound your queues.",
   "tone": "ok"
  },
  {
   "emoji": "🔁",
   "title": "3 iterator contracts",
   "text": "**Fail-fast** (HashMap): throws if changed. **Weakly consistent** (CHM): never throws, may or may not see changes. **Snapshot** (COW): sees the list as it was.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "Event listeners are registered once at startup and notified thousands of times a second from many threads. Best collection?",
  "options": [
   "ArrayList",
   "CopyOnWriteArrayList",
   "Collections.synchronizedList",
   "LinkedList"
  ],
  "answer": 1,
  "why": "Rare writes, constant reads: copy-on-write gives lock-free iteration with no ConcurrentModificationException."
 }
}
```

## Start here: the mental model

**In one sentence:** there are four ways to share a collection between threads — **lock all of it** (synchronized wrappers), **lock tiny parts of it** (ConcurrentHashMap), **never change it, only replace it** (copy-on-write and immutable collections), or **hand items over** (blocking queues) — and the bugs come from assuming that two thread-safe calls in a row are thread-safe together.

**An analogy: a shared office whiteboard.**

- **Synchronized wrapper:** one marker for the whole office. Only one person writes at a time; everyone else queues — safe but slow, and if you need to *read then write* you must keep holding the marker yourself.
- **ConcurrentHashMap:** a marker per column. People writing in different columns don't wait for each other; reading needs no marker at all.
- **Copy-on-write:** nobody writes on the board. To change it you photocopy it, edit the copy and swap it in. Readers always see a complete, consistent board, but every change costs a full copy.
- **Blocking queue:** an in-tray. Producers drop work in; consumers take it out; if the tray is full the producer waits (back-pressure), if empty the consumer waits.

**The bug interviewers want you to spot:** `if (!map.containsKey(k)) map.put(k, v)` or `map.put(k, map.get(k) + 1)` on a ConcurrentHashMap. Each call is atomic; the pair isn't. Two threads read the same old value and one increment disappears.

## Key terms

| Term | Plain meaning |
|---|---|
| Synchronized wrapper | `Collections.synchronizedMap/List`: every method holds one lock |
| Lock striping | Locking small parts (bins) instead of the whole structure |
| CAS | Compare-and-swap: atomic "set if still equal to what I read" |
| Check-then-act | Reading state and acting on it in two steps — a race between them |
| Atomic compound operation | `compute`, `merge`, `computeIfAbsent`, `putIfAbsent`: read-modify-write as one step |
| `LongAdder` | A counter striped across cells; fast under heavy contention |
| Copy-on-write | Every write copies the backing array; readers never lock |
| BlockingQueue | Queue whose `put`/`take` wait when full/empty |
| Back-pressure | Slowing producers down when consumers can't keep up |
| Fail-fast iterator | Throws `ConcurrentModificationException` if the collection changes underneath it |
| Weakly consistent iterator | Never throws; may or may not see changes made after it was created |
| Snapshot iterator | Iterates the array as it was when the iterator was created |

## Synchronized wrappers vs concurrent collections

| | `Collections.synchronizedMap` / `Hashtable` | `ConcurrentHashMap` |
|---|---|---|
| Locking | One lock for every operation | Lock-free reads; CAS or a per-bin lock for writes |
| Throughput under contention | Threads queue on one lock | Threads on different bins run in parallel |
| Compound actions | Need `synchronized (map) { … }` around them | Built in: `compute`, `merge`, `computeIfAbsent` |
| Iteration | Must hold `synchronized (map)` for the whole loop, or risk CME | Weakly consistent: never throws, no lock needed |
| `null` keys/values | Allowed (synchronizedMap of a HashMap) | Forbidden — `null` from `get` must mean "absent" |

```java
Map<String, Integer> m = Collections.synchronizedMap(new HashMap<>());
synchronized (m) {                       // required: iteration is NOT covered by the wrapper's lock
    for (var e : m.entrySet()) { … }
}
```

## ConcurrentHashMap in practice

How it works (covered in depth in the HashMap lesson): an array of bins; inserting into an empty bin is a single CAS; a non-empty bin is updated under `synchronized` on its first node; reads are lock-free `volatile` reads; resizing is shared by the threads that run into it; size is kept in striped counter cells.

How to use it:

```java
ConcurrentHashMap<String, LongAdder> hits = new ConcurrentHashMap<>();
hits.computeIfAbsent(path, k -> new LongAdder()).increment();   // hot keys: no bin lock on increment

ConcurrentHashMap<String, Integer> counts = new ConcurrentHashMap<>();
counts.merge(word, 1, Integer::sum);                             // atomic read-modify-write

Set<String> seen = ConcurrentHashMap.newKeySet();                 // concurrent set
if (seen.add(id)) process(id);                                    // add() is the atomic check

long n = counts.mappingCount();                                   // size() is an int and an estimate
```

Rules:

- **Never** `get` then `put` to update a value — use `merge`/`compute`. Never `containsKey` then `put` — use `putIfAbsent`/`computeIfAbsent`.
- Mapping functions in `compute*`/`merge` run **while holding the bin lock**: keep them short, never do I/O in them, and never modify the same map from inside (recursive updates throw `IllegalStateException`).
- **Hot keys:** every update to one key contends on one bin. Use `LongAdder` values (or `AtomicLong`) so increments don't need the bin lock.
- `size()` and iteration reflect *some* recent state, not a snapshot — fine for metrics, not for invariants.

```diagram
{
 "type": "flow",
 "title": "Two threads count the same word at the same moment",
 "logNote": "counts is a ConcurrentHashMap; counts.get(\"java\") is 41 before either thread runs.",
 "nodes": [
  {
   "id": "start",
   "label": "T1 and T2 both see the word \"java\"",
   "detail": "Two request threads, same key, same instant."
  },
  {
   "id": "how",
   "label": "How is the update written?",
   "kind": "decision",
   "detail": "Two separate calls, or one atomic call?"
  },
  {
   "id": "r",
   "label": "Both get(\"java\") → 41",
   "detail": "Lock-free reads: nothing stops both threads reading the same value."
  },
  {
   "id": "w",
   "label": "Both put(\"java\", 42)",
   "detail": "Each put is atomic, but both computed from 41."
  },
  {
   "id": "lost",
   "label": "Final value 42 — one increment lost",
   "kind": "bad",
   "detail": "No exception, no log line: the count is just wrong."
  },
  {
   "id": "m1",
   "label": "T1 merge: locks the bin, 41 → 42",
   "detail": "The read-modify-write happens under the bin's lock."
  },
  {
   "id": "m2",
   "label": "T2 merge: waits, then 42 → 43",
   "detail": "The second thread sees T1's result."
  },
  {
   "id": "ok",
   "label": "Final value 43",
   "kind": "ok",
   "detail": "Both increments counted."
  }
 ],
 "variants": [
  {
   "label": "get + put",
   "path": [
    "start",
    "how",
    "r",
    "w",
    "lost"
   ],
   "answers": {
    "how": "get, then put"
   },
   "tone": "bad",
   "logs": [
    "T1, T2: counts.get(\"java\") + 1 …",
    "// two separate calls: each is atomic, the pair isn't",
    "T1 get(\"java\") = 41\nT2 get(\"java\") = 41  // T1 hasn't written yet",
    "T1 put(\"java\", 42)\nT2 put(\"java\", 42)  // overwrites T1's write",
    "final: 42 (expected 43)"
   ]
  },
  {
   "label": "merge",
   "path": [
    "start",
    "how",
    "m1",
    "m2",
    "ok"
   ],
   "answers": {
    "how": "one atomic merge"
   },
   "tone": "ok",
   "logs": [
    "T1, T2: counts.merge(\"java\", 1, Integer::sum)",
    "// one call: read-modify-write under the bin lock",
    "T1 locks the bin, reads 41, writes 42, unlocks\n(T2 waits for the bin lock)",
    "T2 locks the bin, reads 42, writes 43",
    "final: 43 ✓"
   ]
  }
 ]
}
```

The playground above runs 8 threads incrementing counters with each strategy — plain HashMap, a synchronized map, ConcurrentHashMap with get + put, with `merge`, and with `LongAdder` — and counts lost updates and throughput.

## Copy-on-write collections

`CopyOnWriteArrayList` and `CopyOnWriteArraySet` copy the whole backing array on every write and publish the new array through a `volatile` field.

- **Reads and iteration never lock** and never throw: an iterator walks the array that existed when it was created (a snapshot), so it never sees later writes — and `iterator.remove()` throws `UnsupportedOperationException`.
- **Writes are O(n)** and allocate a full copy: perfect for listener lists, routing tables and configuration that's read constantly and changed rarely; terrible for anything written often.

## Blocking queues: handing work between threads

| Queue | Bounded? | How | Use for |
|---|---|---|---|
| `ArrayBlockingQueue` | Yes (fixed) | Array, one lock, two conditions | Bounded producer/consumer with back-pressure |
| `LinkedBlockingQueue` | Optional — **default `Integer.MAX_VALUE`** | Linked nodes, separate put and take locks | Higher throughput; always pass a capacity |
| `SynchronousQueue` | Zero capacity | Direct hand-off | `newCachedThreadPool`, rendezvous |
| `PriorityBlockingQueue` | No | Heap + lock | Prioritised work |
| `DelayQueue` | No | Heap of `Delayed` items | Scheduling, retries after a delay |
| `ConcurrentLinkedQueue` / `Deque` | No, non-blocking | Lock-free (CAS) linked nodes | Fast non-blocking queues where you poll |

```java
BlockingQueue<Job> jobs = new ArrayBlockingQueue<>(1_000);
// producer: wait up to 50 ms, then shed load instead of growing without bound
if (!jobs.offer(job, 50, MILLISECONDS)) reject(job);
// consumer
Job next = jobs.poll(1, SECONDS);
```

An unbounded queue hides overload until the heap fills: `Executors.newFixedThreadPool` uses an unbounded `LinkedBlockingQueue`, which is why production code builds a `ThreadPoolExecutor` with a bounded queue (see the executors lesson).

## The three iterator contracts

```diagram
{
 "type": "tree",
 "title": "What happens if the collection changes while you iterate?",
 "root": {
  "label": "Iterator over a collection that another code path modifies",
  "children": [
   { "label": "Fail-fast", "sub": "ArrayList, HashMap, TreeMap, LinkedList…", "tone": "bad", "detail": "The iterator remembers the collection's `modCount`; on the next `next()` after a structural change it throws `ConcurrentModificationException`. Best effort, not a guarantee — never rely on it for correctness. Modify through `iterator.remove()` or `removeIf` instead.", "children": [
     { "label": "Single thread, modify inside a for-each", "tone": "bad", "detail": "Classic CME: `for (x : list) if (…) list.remove(x);`" },
     { "label": "Two threads, no locking", "tone": "bad", "detail": "May throw CME, may silently corrupt the structure. The fix is real synchronisation, not catching CME." }
   ] },
   { "label": "Weakly consistent", "sub": "ConcurrentHashMap, ConcurrentLinkedQueue, ConcurrentSkipListMap…", "tone": "ok", "detail": "Never throws. Reflects the state at some point at or after creation; may or may not show changes made during iteration; each element at most once." },
   { "label": "Snapshot", "sub": "CopyOnWriteArrayList, CopyOnWriteArraySet", "tone": "info", "detail": "Iterates the array as it was when the iterator was created: completely consistent, never sees later writes, `remove()` unsupported." }
  ]
 }
}
```

## Immutable collections and safe publication

- `List.copyOf`, `Map.copyOf`, `Set.of` are deeply unmodifiable containers — share them freely between threads once they're **safely published** (assigned to a `final` field, a `volatile` field, or handed over through a concurrent collection).
- A common pattern for read-mostly data: build a new immutable map and swap it in with one `volatile` write (or an `AtomicReference`). Readers never lock and always see a complete version.
- `Collections.unmodifiableMap(m)` is only a read-only **view**: if someone still holds `m` and changes it, readers see torn updates.

## Worked example: the metrics that didn't add up

**Symptom.** An API gateway counted requests per route in a `ConcurrentHashMap<String, Integer>`. Under load the dashboard showed ~8% fewer requests than the load balancer logs, and the gap grew with traffic.

**Step 1 — the code.**

```java
Integer c = counts.get(route);
counts.put(route, c == null ? 1 : c + 1);
```

Every call is thread-safe; the sequence isn't. Two threads reading the same count both write `c + 1`.

**Step 2 — first fix, new problem.** `counts.merge(route, 1, Integer::sum)` fixed the numbers, but p99 rose under load: the top route took 60% of traffic, so every request contended on one bin's lock.

**Step 3 — final fix.**

```java
ConcurrentHashMap<String, LongAdder> counts = new ConcurrentHashMap<>();
counts.computeIfAbsent(route, r -> new LongAdder()).increment();
```

`computeIfAbsent` finds the existing adder without locking in the common case, and `LongAdder` spreads increments across cells, so even a single hot key scales. (In real code, use Micrometer counters, which do this for you.)

**How to tell it in an interview.** "A get followed by a put is a check-then-act race even on a ConcurrentHashMap. `merge` made it atomic, but a hot key serialised on one bin, so the value became a LongAdder: correct and contention-free."

## Cheat sheet

- **Thread-safe calls don't compose:** use `merge`, `compute`, `computeIfAbsent`, `putIfAbsent`, `Set.add` as the atomic check.
- **ConcurrentHashMap:** lock-free reads, CAS/per-bin writes, no nulls, short mapping functions, no recursive updates, `mappingCount()`.
- **Hot counters:** `LongAdder` values (or Micrometer).
- **Synchronized wrappers:** one lock; hold `synchronized (map)` while iterating or doing compound actions.
- **Copy-on-write:** read-mostly lists (listeners); O(n) writes; snapshot iterators.
- **Blocking queues:** always bounded; `offer` with timeout for back-pressure; `LinkedBlockingQueue` is unbounded by default.
- **Iterators:** fail-fast (CME, best effort) vs weakly consistent vs snapshot.
- **Immutable + volatile swap** for read-mostly shared data.

<!-- signals -->
- Spots check-then-act races immediately and fixes them with atomic compound operations.
- Compares synchronized wrappers and ConcurrentHashMap in terms of locking, iteration and compound actions.
- Handles hot-key contention (LongAdder) and knows the constraints on mapping functions.
- Chooses bounded blocking queues and explains back-pressure.
- States the three iterator contracts precisely and uses immutable collections with safe publication.

<!-- pitfalls -->
- `get` + `put` or `containsKey` + `put` on a ConcurrentHashMap.
- Iterating a synchronized wrapper without holding its lock.
- Slow or I/O work inside `computeIfAbsent`; modifying the same map from its mapping function.
- Unbounded `LinkedBlockingQueue` (or `newFixedThreadPool`) hiding overload.
- `CopyOnWriteArrayList` for write-heavy data.
- Catching `ConcurrentModificationException` instead of fixing the concurrent access.

<!-- questions -->
### Q: Why can updates be lost on a ConcurrentHashMap, and how do you prevent it?
Each method is atomic, but a sequence like `get` then `put` (or `containsKey` then `put`) is a check-then-act race: two threads read the same old value and both write their result, so one update disappears. Use the atomic compound operations — `merge(k, 1, Integer::sum)`, `compute`, `computeIfAbsent`, `putIfAbsent` — which perform the read-modify-write under the bin's lock, or store `LongAdder`/`AtomicLong` values and increment them.

### Q: [Core] Collections.synchronizedMap vs ConcurrentHashMap?
synchronizedMap guards every method with one lock: correct but contended, compound actions and iteration need external `synchronized (map)` blocks, and nulls are allowed. ConcurrentHashMap has lock-free reads and fine-grained per-bin locking (CAS for empty bins), atomic compound operations, weakly consistent iterators that never throw, and rejects nulls. It scales much better under concurrent access.

### Q: What's the difference between fail-fast, weakly consistent and snapshot iterators?
Fail-fast iterators (ArrayList, HashMap) check a modification count and throw `ConcurrentModificationException` when the collection is structurally modified outside the iterator — on a best-effort basis. Weakly consistent iterators (concurrent collections) never throw and reflect the state at some point since creation, possibly including concurrent changes. Snapshot iterators (CopyOnWrite collections) traverse the array as it was at creation and never see later changes; they don't support `remove()`.

### Q: [Advanced] When would you use CopyOnWriteArrayList?
When reads and iteration vastly outnumber writes and the list is small to moderate: event listener lists, configuration, routing tables. Readers never lock and get consistent snapshots; each write copies the whole array (O(n) time and allocation), so it's a bad fit for frequently modified or large lists.

### Q: Which BlockingQueue would you use for a producer/consumer pipeline, and why?
A bounded one — usually `ArrayBlockingQueue` (or `LinkedBlockingQueue` with an explicit capacity for higher throughput thanks to separate put/take locks). Bounding gives back-pressure: producers block or time out (`offer` with a timeout) instead of filling the heap. `SynchronousQueue` for direct hand-off, `PriorityBlockingQueue`/`DelayQueue` for ordering or delays. Avoid the unbounded default of `LinkedBlockingQueue`.

### Q: [Expert] What should you never do inside ConcurrentHashMap.computeIfAbsent?
Long or blocking work (I/O, remote calls) — the mapping function runs while holding the bin lock, blocking other writers to that bin and possibly the whole map during resizes; and modifying the same map (directly or via recursion), which can deadlock or throw `IllegalStateException("Recursive update")`. Compute expensive values outside, then `putIfAbsent`, or cache futures (`computeIfAbsent(k, x -> CompletableFuture.supplyAsync(...))`) — or use Caffeine's `LoadingCache`.
