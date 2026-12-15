---
slug: hashmap-vs-concurrenthashmap
title: HashMap vs ConcurrentHashMap: Side by Side
level: Advanced
readTime: 18
tags: HashMap, ConcurrentHashMap, CAS, resize, Hashtable, thread safety
summary: The same hash table, built two ways — how put, get, resize, size, nulls and iteration differ between HashMap and ConcurrentHashMap, what goes wrong when a HashMap is shared between threads, and how to choose.
---

## Start here: the mental model

**In one sentence:** `ConcurrentHashMap` is the *same kind* of hash table as `HashMap` — an array of bins holding linked lists that turn into trees — but every read and write is engineered so that many threads can use it at once without losing entries, and without one big lock.

**An analogy: two cloakrooms with the same hooks.**

- **HashMap** is a cloakroom with one attendant. It's quick and simple, but if two attendants ever work it at once — both hanging coats on the same hook, or both moving the coats to a bigger room — coats go missing and nobody notices.
- **ConcurrentHashMap** is the same cloakroom built for a team:
  - an **empty hook** is claimed with a single atomic grab (a CAS): if two people reach for it, one gets it and the other tries again;
  - a **busy hook** has its own little lock, so people only wait if they want the *same* hook;
  - **looking** at a coat needs no lock at all;
  - when the room is full, **everyone who arrives helps move coats** to the bigger room, leaving "moved — look over there" signs on the old hooks.
- **Hashtable** (and `Collections.synchronizedMap`) is the old way: one key to the whole cloakroom, so only one person works at a time.

**The one-line rule:** a `HashMap` must never be modified while another thread can access it. If more than one thread writes — or one writes while others read — use a `ConcurrentHashMap` (or an immutable map published safely).

## Key terms

| Term | Plain meaning |
|---|---|
| Bin / bucket | One slot of the table array, holding a chain (or tree) of entries |
| CAS | Compare-and-swap: "set this slot to X only if it still holds what I read", atomically |
| Bin lock | ConcurrentHashMap's `synchronized` on the first node of a bin, for writes to a non-empty bin |
| `volatile` read | A read that always sees the latest published write — CHM's lock-free `get` relies on it |
| `ForwardingNode` | Marker left in an old bin during a CHM resize: "this bin has moved to the new table" |
| `helpTransfer` | A thread that runs into a resize helps move bins instead of waiting |
| `sizeCtl` | CHM's control field: initialisation lock, resize threshold, or count of resizing threads |
| `CounterCell` | Striped counters (like `LongAdder`) CHM uses to track its size |
| Weakly consistent | Iterators that never throw and may or may not see concurrent changes |
| Fail-fast | HashMap's iterators: throw `ConcurrentModificationException` on detected modification |
| Hashtable | Legacy map with every method `synchronized` |

## At a glance

| | `HashMap` | `ConcurrentHashMap` |
|---|---|---|
| Thread-safe | ❌ No — concurrent writes lose entries or corrupt the table | ✅ Yes |
| Table layout | Array of bins; lists → red-black trees at 8 (table ≥ 64) | Same, with `TreeBin` wrappers for tree bins |
| `put` into an empty bin | Plain write | **CAS**; retry on failure |
| `put` into a non-empty bin | Plain append / replace | `synchronized` on the bin's first node |
| `get` | No locking | No locking — `volatile` reads |
| Resize | One thread rehashes everything | Threads share the work in strides; `ForwardingNode`s redirect readers |
| `size()` | A plain `int` field, exact | Sum of `baseCount` + `CounterCell`s; an estimate while writes are in flight; `mappingCount()` returns `long` |
| `null` keys / values | One `null` key, any number of `null` values | ❌ Neither — `NullPointerException` |
| Iterators | Fail-fast (`ConcurrentModificationException`) | Weakly consistent, never throw |
| `compute` / `merge` / `computeIfAbsent` | Not atomic across threads | Atomic: run under the bin's lock |
| Load factor | Configurable | Always 0.75 internally (the constructor argument only sizes the initial table) |
| Single-thread speed | Fastest | Slightly slower (volatile reads, CAS), usually negligible |

## The put path, side by side

```diagram
{
 "type": "flow",
 "title": "put(\"k\", v) in each map",
 "logNote": "Both maps compute the bin the same way: index = (n − 1) & spread(hashCode).",
 "nodes": [
  {
   "id": "hash",
   "label": "Hash the key and pick the bin",
   "detail": "HashMap: `h ^ (h >>> 16)`. CHM: the same, masked to keep the hash non-negative, because negative hashes mark special nodes (`MOVED` = −1, `TREEBIN` = −2)."
  },
  {
   "id": "which",
   "label": "Which map, and what's in the bin?",
   "kind": "decision",
   "detail": "The paths diverge here."
  },
  {
   "id": "hmwrite",
   "label": "HashMap: write or append directly",
   "kind": "warn",
   "detail": "No synchronisation at all. Two threads doing this to the same bin at the same moment overwrite each other."
  },
  {
   "id": "cas",
   "label": "CHM, empty bin: CAS the new node in",
   "kind": "ok",
   "detail": "`casTabAt(tab, i, null, node)`. No lock. If another thread won the race, the CAS fails and the loop retries — now finding a non-empty bin."
  },
  {
   "id": "lock",
   "label": "CHM, non-empty bin: synchronized (first node)",
   "kind": "ok",
   "detail": "Locks only this bin. Re-checks the head is unchanged, then walks the list or tree and appends or replaces. Other bins stay fully available."
  },
  {
   "id": "help",
   "label": "CHM, bin is a ForwardingNode: help resize",
   "kind": "info",
   "detail": "The table is being resized. The thread joins the transfer (`helpTransfer`), then retries the put on the new table."
  },
  {
   "id": "count",
   "label": "Count the new entry, maybe resize",
   "detail": "HashMap: `++size`, resize if > threshold. CHM: `addCount` updates baseCount or a CounterCell, and starts or joins a resize past 0.75 × capacity."
  },
  {
   "id": "treeify",
   "label": "Bin ≥ 8 nodes and table ≥ 64 → tree",
   "kind": "ok",
   "detail": "Same thresholds in both maps; CHM wraps the tree in a `TreeBin` with its own read/write lock so lock-free readers stay safe."
  }
 ],
 "variants": [
  {
   "label": "HashMap",
   "path": [
    "hash",
    "which",
    "hmwrite",
    "count",
    "treeify"
   ],
   "answers": {
    "which": "HashMap, any bin"
   },
   "tone": "warn",
   "logs": [
    "putVal(hash(\"k\"), \"k\", v)",
    "i = (n − 1) & hash",
    "tab[i] == null ? tab[i] = newNode(…) : append to the chain\n// plain writes: fine for one thread, a race for two",
    "++modCount; if (++size > threshold) resize()",
    "binCount ≥ 8 → treeifyBin (or resize while the table < 64)"
   ]
  },
  {
   "label": "CHM, empty bin",
   "path": [
    "hash",
    "which",
    "cas",
    "count",
    "treeify"
   ],
   "answers": {
    "which": "CHM, bin is empty"
   },
   "tone": "ok",
   "logs": [
    "putVal(\"k\", v, false) · h = spread(hashCode)",
    "f = tabAt(tab, i) → null",
    "casTabAt(tab, i, null, new Node(h, \"k\", v))\n// one atomic instruction, no lock",
    "addCount(1L, 0) → CounterCell or baseCount",
    "(a single node: nothing to treeify)"
   ]
  },
  {
   "label": "CHM, occupied bin",
   "path": [
    "hash",
    "which",
    "lock",
    "count",
    "treeify"
   ],
   "answers": {
    "which": "CHM, bin has nodes"
   },
   "tone": "ok",
   "logs": [
    "putVal(\"k\", v, false) · h = spread(hashCode)",
    "f = tabAt(tab, i) → existing node, f.hash ≥ 0 (an ordinary list)",
    "synchronized (f) { if (tabAt(tab, i) == f) walk the list: replace or append }\n// only threads writing to this same bin wait",
    "addCount(1L, binCount)",
    "binCount ≥ 8 → treeifyBin: TreeBin with its own read/write lock"
   ]
  },
  {
   "label": "CHM, during a resize",
   "path": [
    "hash",
    "which",
    "help",
    "cas",
    "count"
   ],
   "answers": {
    "which": "CHM, bin was moved"
   },
   "tone": "info",
   "logs": [
    "putVal(\"k\", v, false) · h = spread(hashCode)",
    "f = tabAt(tab, i) → ForwardingNode (hash == MOVED)",
    "tab = helpTransfer(tab, f)\n// claim a stride of bins, move them, then retry",
    "retry on nextTable: the target bin is empty → casTabAt(…)",
    "addCount(1L, 0)"
   ]
  }
 ]
}
```

**Why not lock every write?** Most writes land in an empty or lightly used bin. A CAS costs about as much as an uncontended write, and per-bin locks mean contention only happens between threads writing to the same bin — with a good hash and a large table, that's rare.

## The get path

Both maps read without locking, but only one of them is *allowed* to:

- **HashMap** reads plain fields. With a concurrent writer, a reader can see a half-built node, a stale table, or — in the middle of a resize — miss an entry that is present.
- **ConcurrentHashMap** reads the table slot with a `volatile` read (`tabAt`), and `Node.val` and `Node.next` are `volatile`. A reader always sees fully constructed nodes. If the bin's head is a `ForwardingNode`, the read is redirected to the new table; if it's a `TreeBin`, the reader walks it under a lightweight read lock, or falls back to its linked list while a writer restructures it.

Reads never block writes, and writes block reads only in that rare tree-restructuring moment.

## Resizing: one thread vs a team

**HashMap** doubles the table when `size > capacity × loadFactor`: one thread allocates the new array and moves every node, splitting each bin into a "low" and "high" list by one hash bit. With two threads resizing at once, each builds its own new table and the last one to publish wins — entries inserted by the other are gone. (Before Java 8, head-insertion during resize could even create a cycle, and `get` would loop forever at 100% CPU.)

**ConcurrentHashMap** turns resizing into shared work:

1. The thread that pushes the size past the threshold (tracked in `sizeCtl`) allocates `nextTable` (2× capacity) and starts transferring bins from the **end** of the old table.
2. Work is handed out in **strides** (at least 16 bins each) by CAS on `transferIndex`.
3. Each moved bin is locked, split into low/high lists in the new table, and replaced in the old table with a **`ForwardingNode`**.
4. **Readers** that hit a `ForwardingNode` follow it to the new table. **Writers** that hit one call `helpTransfer` and take a stride themselves.
5. When the last stride is done, `table = nextTable` and the new threshold is set.

The result: no stop-the-world pause, more CPUs make the resize faster, and concurrent readers never miss an entry.

The playground above inserts the same keys into both maps from up to four threads at once, so you can watch the HashMap lose entries on collisions and during a racing resize, while ConcurrentHashMap shows CAS retries, bin-lock waits and helpers transferring bins.

## Size, nulls and iteration

**Size.** HashMap keeps an `int size` — exact for one thread, wrong under races (`size++` is itself a read-modify-write). CHM keeps `baseCount` plus a `CounterCell[]` (the same idea as `LongAdder`): uncontended updates CAS `baseCount`; contended ones go to a per-thread cell. `size()` sums them, so it's a moment-in-time estimate while writes are in flight; `mappingCount()` returns a `long`.

**Nulls.** HashMap allows one `null` key (always in bin 0) and `null` values. CHM rejects both with `NullPointerException`, because in a concurrent map `get(k) == null` must unambiguously mean "absent" — there's no safe way to then call `containsKey(k)` and get a consistent answer.

**Iteration.** HashMap iterators are fail-fast: they compare `modCount` and throw `ConcurrentModificationException` on a detected structural change (best effort, not a guarantee). CHM iterators are weakly consistent: they never throw, see each entry at most once, and may or may not reflect changes made after the iterator was created. See the *Concurrent Collections & Iterators* lesson for all three contracts side by side.

## Compound operations

Both maps have `putIfAbsent`, `compute`, `computeIfAbsent`, `computeIfPresent` and `merge` — but only CHM makes them **atomic across threads**:

```java
// HashMap shared between threads: both lines are races, even with the "atomic-looking" API
map.merge(word, 1, Integer::sum);
map.computeIfAbsent(key, k -> load(k));     // may call load(k) twice and lose one result

// ConcurrentHashMap: each call runs under the bin's lock
chm.merge(word, 1, Integer::sum);                      // never loses an increment
chm.computeIfAbsent(key, k -> load(k));                // load runs once per key
chm.computeIfAbsent(path, p -> new LongAdder()).increment();   // hot counters
```

Rules for CHM's mapping functions: keep them short (they hold the bin lock), never do I/O in them, and never update the same map from inside one (`IllegalStateException: Recursive update`). HashMap's `computeIfAbsent` throws `ConcurrentModificationException` if the function modifies the map, even single-threaded.

CHM also has parallel bulk operations HashMap lacks: `forEach`, `search`, `reduce` with a `parallelismThreshold`, plus `ConcurrentHashMap.newKeySet()` for a concurrent `Set`.

## A short history

- **Java 1.0 `Hashtable`:** every method `synchronized` — one lock for everything.
- **Java 5–7 `ConcurrentHashMap`:** the table was split into **segments** (16 by default, the `concurrencyLevel`), each a mini hash table guarded by its own `ReentrantLock`. At most 16 writers could proceed at once.
- **Java 8+ `ConcurrentHashMap`:** segments removed. CAS for empty bins, `synchronized` per bin, cooperative resizing, tree bins, `CounterCell` sizing. `concurrencyLevel` survives only as a sizing hint. HashMap also changed in Java 8: tail insertion and tree bins, which removed the infinite-loop-on-resize bug (but not the lost-entry races).

## Which one to use

```diagram
{
 "type": "flow",
 "title": "Choosing a map",
 "nodes": [
  { "id": "shared", "label": "Can more than one thread touch it?", "kind": "decision", "detail": "Including one writer + many readers. Static fields, singletons and Spring beans are shared by default." },
  { "id": "local", "label": "HashMap", "kind": "ok", "detail": "Method-local or thread-confined maps. Fastest, allows nulls, simplest." },
  { "id": "changes", "label": "Does it change after start-up?", "kind": "decision", "detail": "Configuration and lookup tables often don't." },
  { "id": "immutable", "label": "Map.copyOf / Map.of, published once", "kind": "ok", "detail": "Build once, assign to a final (or volatile) field. No locking, no races; swap in a new map to update." },
  { "id": "chm", "label": "ConcurrentHashMap", "kind": "ok", "detail": "Caches, registries, counters, session tables. Use atomic methods (`merge`, `compute*`)." },
  { "id": "sorted", "label": "Need sorted keys? ConcurrentSkipListMap", "kind": "info", "detail": "The concurrent sorted map." }
 ],
 "variants": [
  { "label": "local to a method", "path": ["shared", "local"], "answers": { "shared": "no" }, "tone": "ok", "note": "HashMap." },
  { "label": "lookup table loaded at start-up", "path": ["shared", "changes", "immutable"], "answers": { "shared": "yes", "changes": "no" }, "tone": "ok", "note": "An immutable map is the simplest thread-safe option." },
  { "label": "request counters per endpoint", "path": ["shared", "changes", "chm"], "answers": { "shared": "yes", "changes": "yes" }, "tone": "ok", "note": "ConcurrentHashMap with LongAdder values." },
  { "label": "leaderboard by score", "path": ["shared", "changes", "sorted"], "answers": { "shared": "yes", "changes": "yes, and sorted" }, "tone": "info", "note": "ConcurrentSkipListMap." }
 ]
}
```

`Hashtable` and `Collections.synchronizedMap` are rarely the right answer in new code: one lock for everything, and iteration still needs external locking.

## Worked example: the cache that lost users

**Symptom.** A Spring `@Service` cached user profiles in a `private final Map<Long, Profile> cache = new HashMap<>()`. Under load, a few requests per minute fetched profiles from the database that "should" have been cached, `cache.size()` drifted from the number of distinct users, and once (on an old Java 7 service with the same pattern) a pod sat at 100% CPU inside `HashMap.get`.

**Step 1 — why it happened.** The service is a singleton, so every request thread shares the map. Two threads `put`-ing into the same empty bin both wrote `tab[i] = node`, and the second overwrote the first. When two puts crossed the resize threshold together, both threads resized, and entries inserted into the losing table vanished. On Java 7, concurrent head-insertion during resize created a cycle in a bin, so `get` looped forever.

**Step 2 — the obvious fix, and a better one.** `Collections.synchronizedMap` would have been correct but put every request through one lock. They switched to:

```java
private final ConcurrentHashMap<Long, Profile> cache = new ConcurrentHashMap<>();

Profile get(long id) {
    return cache.computeIfAbsent(id, repo::load);   // one load per id, atomic per key
}
```

…and later to Caffeine for size limits and expiry, since an unbounded map is a memory leak waiting to happen.

**How to tell it in an interview.** "A HashMap in a singleton is shared by all request threads. Concurrent puts to the same bin and racing resizes lose entries silently, and on Java 7 a resize race could loop forever. ConcurrentHashMap fixes it with CAS for empty bins, per-bin locks and cooperative resizing, and `computeIfAbsent` makes load-once-per-key atomic."

## Cheat sheet

- **Same structure, different concurrency:** array of bins, lists → trees at 8 (table ≥ 64), 0.75 load factor.
- **CHM writes:** CAS into empty bins, `synchronized` on the bin's head otherwise; **CHM reads:** lock-free `volatile` reads.
- **CHM resize:** shared by threads in strides; `ForwardingNode`s redirect readers and recruit writers.
- **HashMap shared between threads:** lost entries, wrong `size`, (Java 7) infinite loops — never do it.
- **Nulls:** HashMap yes, CHM no.
- **Iterators:** HashMap fail-fast, CHM weakly consistent.
- **Atomic compound ops** only on CHM: `merge`, `compute*`, `putIfAbsent`; keep mapping functions short, no recursion.
- **`size()`** exact on HashMap (single thread), an estimate on CHM; use `mappingCount()`.
- **History:** Hashtable (one lock) → CHM with segments (Java 5–7) → CHM with CAS + bin locks (Java 8+).

<!-- signals -->
- Explains how CHM's put differs from HashMap's: CAS for empty bins, per-bin `synchronized`, re-check under the lock.
- Describes cooperative resizing with ForwardingNodes and how reads stay correct during it.
- Knows why CHM forbids nulls and why its size is an estimate.
- Can describe exactly how a shared HashMap fails (lost puts, racing resizes, Java 7 cycles).
- Chooses between HashMap, ConcurrentHashMap, immutable maps and ConcurrentSkipListMap by access pattern.

<!-- pitfalls -->
- A `HashMap` field in a singleton (Spring bean, static cache) updated by request threads.
- Thinking `HashMap.merge`/`computeIfAbsent` are thread-safe because they're single calls.
- Using `Hashtable` or `synchronizedMap` where ConcurrentHashMap fits.
- Relying on CHM's `size()` for exact invariants.
- Putting `null` into a ConcurrentHashMap; slow or recursive mapping functions in `computeIfAbsent`.
- Describing Java 8 CHM in terms of segments (that was Java 7).

<!-- questions -->
### Q: What are the main differences between HashMap and ConcurrentHashMap?
Both are arrays of bins with chains that become trees. HashMap has no synchronisation: concurrent writes lose entries or corrupt the table, its iterators are fail-fast, and it allows a null key and null values. ConcurrentHashMap uses CAS to fill empty bins and locks only a bin's first node for other writes, reads lock-free through volatile fields, resizes cooperatively, keeps its size in striped counters (so `size()` is an estimate under concurrency), has weakly consistent iterators, forbids nulls, and makes `compute`/`merge`/`computeIfAbsent` atomic.

### Q: [Core] Why shouldn't you share a HashMap between threads?
Its operations aren't atomic and its fields aren't safely published. Two threads putting into the same bin can overwrite each other's nodes; `size++` races; two threads resizing at once each build a new table and one set of entries is lost; readers can see partially constructed or stale state. Before Java 8, a resize race could even create a cycle and make `get` loop forever. Use ConcurrentHashMap, an immutable map, or external synchronisation.

### Q: How does ConcurrentHashMap put an entry without locking the whole map?
It computes the bin index; if the bin is empty it inserts the node with a CAS (retrying if another thread won); if the bin holds a ForwardingNode it helps the ongoing resize and retries; otherwise it synchronises on the bin's first node, re-checks it's still the head, and appends or replaces in the list or tree. Afterwards `addCount` updates the size counters and may start or join a resize. Only threads writing to the same bin ever wait for each other.

### Q: [Expert] How does ConcurrentHashMap resize?
When the count passes the threshold held in `sizeCtl`, a thread allocates a table twice the size and transfers bins from the end of the old table in strides claimed by CAS on `transferIndex`. Each bin is locked, split into low and high lists in the new table, and replaced in the old table by a ForwardingNode. Readers that hit a ForwardingNode look in the new table; writers that hit one join the transfer via `helpTransfer`. When all strides are done the new table is published and the threshold updated. No global pause, and more threads finish it faster.

### Q: Why doesn't ConcurrentHashMap allow null keys or values?
In a concurrent map, `get(k)` returning null must mean "absent": with nulls allowed you'd need a separate `containsKey(k)` call to disambiguate, and another thread could change the map between the two calls, so the answer would be unreliable. Forbidding nulls keeps single-call semantics unambiguous (and simplifies the implementation, which uses null internally to mean empty).

### Q: [Advanced] How did ConcurrentHashMap change in Java 8?
Java 5–7 split the map into segments (16 by default), each a small hash table guarded by a ReentrantLock, so concurrency was limited to the number of segments. Java 8 removed segments: a single table with CAS for empty bins and `synchronized` on individual bins, lock-free reads, red-black tree bins for long chains, cooperative multi-threaded resizing with ForwardingNodes, `LongAdder`-style size counting, and new atomic and bulk operations (`compute`, `merge`, `forEach`/`reduce`/`search` with parallelism thresholds). `concurrencyLevel` became just a sizing hint.
