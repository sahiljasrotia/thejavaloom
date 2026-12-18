---
slug: collections-internals
title: Collections Internals: HashMap & Friends
level: Advanced
readTime: 18
tags: HashMap, ConcurrentHashMap, ArrayList, TreeMap, fail-fast
summary: HashMap treeification, ConcurrentHashMap's lock-free reads, ArrayList growth, ordering guarantees and picking the right structure for performance.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Collections internals in 2 minutes",
 "cards": [
  {
   "emoji": "🗄️",
   "title": "HashMap = array of buckets",
   "text": "`hashCode()` picks a bucket. Keys in the same bucket form a list, which turns into a **red-black tree** once it holds 8+ entries.",
   "punch": "Good hashCode = O(1). Bad hashCode = slow."
  },
  {
   "emoji": "📏",
   "title": "Resize at 75% full",
   "text": "When size > capacity × 0.75, the table **doubles** and every entry moves. Know the size up front? Pre-size it and skip the resizes.",
   "tone": "info"
  },
  {
   "emoji": "🔒",
   "title": "ConcurrentHashMap",
   "text": "Reads take no lock. Writes lock just **one bucket**. Many threads can work at once, and it never allows `null` keys or values.",
   "tone": "ok"
  },
  {
   "emoji": "📋",
   "title": "ArrayList beats LinkedList",
   "text": "ArrayList stores items side by side in memory, which CPUs love. LinkedList chases pointers around memory. Even inserting in the middle is usually faster with ArrayList.",
   "punch": "Default to ArrayList and ArrayDeque."
  },
  {
   "emoji": "💥",
   "title": "Fail-fast iterators",
   "text": "Change a `HashMap` or `ArrayList` while looping over it and you get `ConcurrentModificationException`. Use `iterator.remove()` or `removeIf`.",
   "tone": "warn"
  },
  {
   "emoji": "🧊",
   "title": "Immutable collections",
   "text": "`List.of()`, `Map.of()` and `copyOf()` are truly unmodifiable and reject `null`. `Collections.unmodifiableList` is just a read-only *view*: the original can still change.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "Every key in your HashMap returns the same hashCode(). What happens to get()?",
  "options": [
   "Nothing, it's still O(1)",
   "Everything lands in one bucket, so lookups degrade to a tree walk (or a list scan)",
   "It throws an exception",
   "Keys silently overwrite each other"
  ],
  "answer": 1,
  "why": "One bucket holds everything. Java 8+ treeifies it (O(log n)), which still beats a list but is far from O(1)."
 }
}
```

## Start here: the mental model

**In one sentence:** Java collections are a handful of data structures — arrays, linked nodes, hash tables, trees and skip lists — and choosing well means knowing which one sits underneath and what each operation really costs.

**An analogy for a hash map.** Picture a cloakroom with numbered hooks:

- You hand over a coat (a value) with a name tag (the key).
- The attendant turns the name into a hook number (the **hash**, reduced to an index).
- If two names land on the same hook, the coats hang one behind the other (a **collision chain**). Finding your coat means checking each tag on that hook with `equals()`.
- When the room gets ~75% full, the attendant moves to a room with twice as many hooks and re-hangs everything (**resize**).
- If one hook ever gets absurdly crowded, the coats on it are arranged in sorted order so finding one stays fast (**treeification**).

**Why it matters.** Collections sit on every hot path. A badly chosen structure turns O(1) into O(n), a missing `equals`/`hashCode` creates duplicates, and an unsynchronised `HashMap` shared between threads silently loses updates. Senior interviews probe *why* the implementation works the way it does.

**How to choose, quickly:**

1. Need key → value lookup? `HashMap` (or `ConcurrentHashMap` if shared between threads).
2. Need sorted keys or range queries? `TreeMap`.
3. Need a list you index into? `ArrayList`. Need a queue or stack? `ArrayDeque`.
4. Read-mostly, rarely modified, shared between threads? `CopyOnWriteArrayList` or an immutable `List.of`.

**This lesson goes deep on `HashMap`.** The next lesson, *HashMap vs ConcurrentHashMap*, compares it with its thread-safe twin; the three after that cover the rest, each with its own playground: *Lists, Deques & Priority Queues* (ArrayList, LinkedList, ArrayDeque, PriorityQueue), *Ordered & Sorted Maps* (LinkedHashMap LRU, TreeMap's red-black tree, EnumMap and friends) and *Concurrent Collections & Iterators* (ConcurrentHashMap in practice, copy-on-write, blocking queues, iterator contracts).

## Key terms

| Term | Plain meaning |
|---|---|
| Bucket / bin | One slot of the hash table array |
| Hash spreading | `h ^ (h >>> 16)`: mixes high bits into the low bits used for the index |
| Load factor | How full the table may get (0.75) before it doubles |
| Threshold | capacity × load factor — the size that triggers a resize |
| Collision | Two keys landing in the same bucket |
| Treeification | Turning a long bucket chain (≥ 8) into a red-black tree |
| CAS | Compare-and-swap: atomic CPU instruction used by lock-free code |
| Fail-fast iterator | Throws `ConcurrentModificationException` if the collection changes underneath it |
| Weakly consistent iterator | Never throws, may or may not see concurrent changes (concurrent collections) |
| Amortised O(1) | Usually constant time, with occasional expensive operations (like resize) spread out |

## HashMap — what really happens on `put`

```java
static final int hash(Object key) {
    int h;
    return (key == null) ? 0 : (h = key.hashCode()) ^ (h >>> 16); // spread high bits
}
// index = (n - 1) & hash   — n is always a power of two
```

```diagram
{
 "type": "flow",
 "title": "What HashMap.put(key, value) does",
 "nodes": [
  {
   "id": "hash",
   "label": "hash = h ^ (h >>> 16)",
   "detail": "Spreads the high bits into the low bits, because only the low bits pick the bucket."
  },
  {
   "id": "index",
   "label": "index = (n − 1) & hash",
   "detail": "Table size is always a power of two, so a mask replaces the modulo."
  },
  {
   "id": "empty",
   "label": "Bucket empty?",
   "kind": "decision",
   "detail": "A null slot means no collision."
  },
  {
   "id": "place",
   "label": "Place new Node in the slot",
   "kind": "ok",
   "detail": "O(1)."
  },
  {
   "id": "walk",
   "label": "Walk the bin: equal key found?",
   "kind": "decision",
   "detail": "Compares stored hash first, then `==`, then `equals()`."
  },
  {
   "id": "replace",
   "label": "Replace the value",
   "kind": "ok",
   "detail": "Size doesn't change; the old value is returned."
  },
  {
   "id": "append",
   "label": "Append Node to the bin's tail",
   "detail": "Java 8+ appends at the tail (Java 7 inserted at the head, which could form cycles during concurrent resize)."
  },
  {
   "id": "count",
   "label": "Bin now has ≥ 8 nodes?",
   "kind": "decision",
   "detail": "TREEIFY_THRESHOLD = 8."
  },
  {
   "id": "cap",
   "label": "Table capacity ≥ 64?",
   "kind": "decision",
   "detail": "MIN_TREEIFY_CAPACITY = 64. Small tables resize instead of building trees."
  },
  {
   "id": "tree",
   "label": "treeifyBin → red-black tree",
   "kind": "warn",
   "detail": "Worst-case lookups become O(log n) — a defence against hash flooding."
  },
  {
   "id": "resize1",
   "label": "resize() instead of treeifying",
   "kind": "warn",
   "detail": "Doubling the table usually splits the long bin."
  },
  {
   "id": "thresh",
   "label": "++size > capacity × 0.75 → resize()",
   "detail": "Each node moves to index i or i + oldCap, decided by one bit of its hash: no rehashing."
  }
 ],
 "variants": [
  {
   "label": "empty bucket",
   "path": [
    "hash",
    "index",
    "empty",
    "place",
    "thresh"
   ],
   "answers": {
    "empty": "yes"
   },
   "tone": "ok",
   "note": "The fast path: one array write."
  },
  {
   "label": "same key again",
   "path": [
    "hash",
    "index",
    "empty",
    "walk",
    "replace"
   ],
   "answers": {
    "empty": "no",
    "walk": "found"
   },
   "tone": "ok",
   "note": "Keys must have consistent equals/hashCode or this lookup misses and you get duplicates."
  },
  {
   "label": "collision",
   "path": [
    "hash",
    "index",
    "empty",
    "walk",
    "append",
    "count",
    "thresh"
   ],
   "answers": {
    "empty": "no",
    "walk": "not found",
    "count": "no (3 nodes)"
   },
   "tone": "info",
   "note": "Collisions are normal; short lists are cheap."
  },
  {
   "label": "8th collision, large table",
   "path": [
    "hash",
    "index",
    "empty",
    "walk",
    "append",
    "count",
    "cap",
    "tree"
   ],
   "answers": {
    "empty": "no",
    "walk": "not found",
    "count": "yes",
    "cap": "yes (128)"
   },
   "tone": "warn",
   "note": "A bad hashCode() or an attack: the bin becomes a tree to keep lookups O(log n)."
  },
  {
   "label": "8th collision, small table",
   "path": [
    "hash",
    "index",
    "empty",
    "walk",
    "append",
    "count",
    "cap",
    "resize1"
   ],
   "answers": {
    "empty": "no",
    "walk": "not found",
    "count": "yes",
    "cap": "no (16)"
   },
   "tone": "warn",
   "note": "Below 64 buckets HashMap prefers to grow the table."
  }
 ]
}
```

- **Treeification** (Java 8): bins with ≥ `TREEIFY_THRESHOLD` (8) become red-black trees, giving O(log n) worst case — a defence against hash-flooding. Untreeify at ≤ 6. If the table is < 64, it **resizes** instead.
- **Resize** doubles capacity; each node either stays at index `i` or moves to `i + oldCap` (one bit check — no rehash).
- Null key allowed (bucket 0); one null key, many null values.
- Pre-size when you know the count: `HashMap.newHashMap(expected)` (Java 19+) or `new HashMap<>((int)(n / 0.75f) + 1)`.

### Why Java 7 HashMap could infinite-loop
Concurrent resize with head-insertion could create a cycle in a bucket's list → 100% CPU on `get`. Java 8 uses tail-insertion and preserves order on split, but **HashMap is still not thread-safe** (lost updates, corrupt size).

## ConcurrentHashMap (Java 8+)

- No segments anymore. **CAS** to insert into an empty bin; **`synchronized` on the bin's head node** for collisions — lock striping at bin granularity.
- **Reads are lock-free** (`volatile` reads of `Node.val` / `next`).
- `size()` uses a `LongAdder`-style `CounterCell[]` — an estimate under concurrency; prefer `mappingCount()`.
- **Cooperative resizing**: threads that encounter a `ForwardingNode` help transfer bins.
- Null keys/values are **forbidden** — `get` returning `null` must unambiguously mean "absent".
- Use atomic compound ops: `computeIfAbsent`, `merge`, `compute`. Don't do `if (!map.containsKey(k)) map.put(k, v)`.

```java
// Frequency count, thread-safe and contention friendly
ConcurrentHashMap<String, LongAdder> counts = new ConcurrentHashMap<>();
counts.computeIfAbsent(word, k -> new LongAdder()).increment();
```

> ⚠️ `computeIfAbsent`'s mapping function runs while holding the bin lock — keep it short, never call back into the same map (recursive update → `IllegalStateException` / historically livelock).

## Lists & queues

| Type | Get | Insert middle | Notes |
|---|---|---|---|
| `ArrayList` | O(1) | O(n) | Grows by 1.5× (`old + old >> 1`); cache-friendly — usually beats `LinkedList` even for inserts |
| `LinkedList` | O(n) | O(1) at a node | Pointer chasing, 24+ bytes overhead per node; rarely the right choice |
| `ArrayDeque` | — | — | Best stack/queue; no nulls |
| `CopyOnWriteArrayList` | O(1) | O(n) copy | Read-mostly lists (listeners) |
| `PriorityQueue` | peek O(1) | O(log n) | Binary heap, not sorted on iteration |

## Sorted & ordered maps

- `LinkedHashMap` – insertion or **access order** (`accessOrder=true`) + `removeEldestEntry` → a 5-line LRU cache.
- `TreeMap` – red-black tree; `floorKey`, `ceilingEntry`, `subMap` — useful for range lookups (e.g. consistent hashing ring).
- `ConcurrentSkipListMap` – concurrent sorted map, lock-free.
- Java 21 **Sequenced Collections**: `getFirst()`, `getLast()`, `reversed()` on `List`, `Deque`, `LinkedHashMap`, `SortedSet`…

```java
class Lru<K, V> extends LinkedHashMap<K, V> {
    private final int max;
    Lru(int max) { super(16, 0.75f, true); this.max = max; }
    @Override protected boolean removeEldestEntry(Map.Entry<K, V> e) { return size() > max; }
}
```

## Fail-fast vs fail-safe iterators

Fail-fast iterators (`ArrayList`, `HashMap`) check `modCount` and throw `ConcurrentModificationException` on structural modification outside the iterator — best effort, not a guarantee. Weakly-consistent iterators (`ConcurrentHashMap`) never throw and may or may not reflect concurrent updates. Snapshot iterators (`CopyOnWriteArrayList`) see the array at creation time.

## Immutable collections

`List.of`, `Map.of`, `Set.copyOf` — truly immutable, null-hostile, compact field-based implementations for small sizes, randomized iteration order for `Set.of`/`Map.of`. `Collections.unmodifiableList` is only a **view** — the backing list can still change.

## Worked example: a cache that slowly ate the CPU

**Symptom.** An internal permissions service gets slower each week; profiling shows 60% of CPU inside `HashMap.get`.

**Step 1 — look at the key.** The map is `Map<PermissionKey, Boolean>` where:

```java
class PermissionKey {
    String userId; String resource;
    @Override public int hashCode() { return resource.length(); }   // ← the bug
    @Override public boolean equals(Object o) { /* compares both fields */ }
}
```

`hashCode()` only uses the resource name's length, so thousands of keys share a handful of hash values. Every lookup walks a long chain (or a tree) comparing with `equals`.

**Step 2 — measure the damage.** With 200,000 entries and ~20 distinct hash values, each bucket holds ~10,000 entries. The buckets do get treeified, but tree bins order entries by hash first and then by `compareTo` — and this key isn't `Comparable` and most entries share the same hash. So the tree can't tell entries apart, lookups have to search both subtrees, and in the worst case they degrade to scanning thousands of entries with `equals`.

**Step 3 — fix the key.** Use a record, which generates a good `hashCode` from both fields and is immutable:

```java
record PermissionKey(String userId, String resource) {}
```

**Step 4 — fix the cache itself.** The map also grew forever. Replace it with a bounded Caffeine cache:

```java
Cache<PermissionKey, Boolean> cache = Caffeine.newBuilder()
    .maximumSize(100_000).expireAfterWrite(Duration.ofMinutes(10)).build();
```

CPU in lookups dropped from 60% to under 2%.

**How to tell it in an interview.** "A hand-written `hashCode` used one low-entropy field, so the HashMap degraded into long chains. Switching the key to a record fixed the distribution, and we bounded the cache with Caffeine because it had no eviction."

## Cheat sheet

- **HashMap:** index = `(n − 1) & (h ^ h >>> 16)`; resize at 75% full; bins ≥ 8 become trees only if the table is ≥ 64.
- **Keys must be immutable** with consistent `equals`/`hashCode` — records are ideal.
- **Pre-size** when you know the count: `HashMap.newHashMap(expected)`.
- **ConcurrentHashMap:** lock-free reads, CAS or per-bin locking on writes, no `null` keys/values, use `compute`/`merge` for atomic updates.
- **ArrayList beats LinkedList** almost always (cache locality); use `ArrayDeque` for queues and stacks.
- **LRU in 5 lines:** `LinkedHashMap(accessOrder = true)` + `removeEldestEntry`; in production use Caffeine.
- **`List.of` is immutable; `Collections.unmodifiableList` is only a read-only view.**
- **Iterators:** fail-fast (`ArrayList`, `HashMap`) vs weakly consistent (`ConcurrentHashMap`) vs snapshot (`CopyOnWriteArrayList`).

<!-- signals -->
- Explains hash spreading, power-of-two indexing, treeification thresholds and why the table must be ≥ 64.
- Can describe ConcurrentHashMap's CAS + per-bin locking and why nulls are forbidden.
- Chooses structures with cache locality in mind (ArrayList vs LinkedList) and pre-sizes collections.
- Knows the contract between `equals`/`hashCode` and what happens with mutable keys.
- Uses atomic compound operations instead of check-then-act.

<!-- pitfalls -->
- Using mutable objects as `HashMap` keys and mutating them after insertion — entry becomes unreachable.
- `Collections.synchronizedMap` + iterating without synchronizing on the map.
- Assuming `ConcurrentHashMap.size()` is exact or that a sequence of individually thread-safe calls is atomic.
- Using `LinkedList` "because inserts are O(1)".

<!-- questions -->
### Q: Walk me through `HashMap.put` in Java 17.
Compute `hash(key)` = `h ^ (h >>> 16)`; lazily allocate the table on first put; index = `(n-1) & hash`. If the bin is empty, place a new `Node`. Otherwise walk the bin: if a node with equal hash and `equals` key exists, replace the value; else append at the tail (or insert into the red-black tree if the bin is a `TreeNode`). If the list length reaches 8, `treeifyBin` (or resize if capacity < 64). Increment `modCount` and `size`; if `size > threshold` (capacity × load factor), resize to double, splitting each bin into "lo" and "hi" lists based on `hash & oldCap`.

### Q: How does ConcurrentHashMap achieve thread safety without locking the whole map?
Reads use volatile semantics and don't lock. Writes to an empty bin use **CAS**; writes to a non-empty bin `synchronized` on the first node of that bin, so contention is per bin. Counting uses striped counter cells to avoid a hot `size` field. Resizing is incremental and cooperative: a `ForwardingNode` marks moved bins and other writers help. Compound operations (`compute`, `merge`) are atomic per key.

### Q: [Expert] Why doesn't ConcurrentHashMap allow null keys or values?
Ambiguity under concurrency. In a `HashMap`, `get(k) == null` can mean "absent" or "mapped to null", and you can disambiguate with `containsKey` — but in a concurrent map, the state may change between the two calls, so the check is meaningless. Disallowing nulls makes `null` always mean "absent", which makes methods like `putIfAbsent`, `computeIfAbsent` and `get` unambiguous.

### Q: What happens if you put a key in a HashMap and then mutate the field used by `hashCode`?
The entry stays in the bucket computed from the old hash. Lookups with the mutated (or an equal) key compute a different bucket and miss; the entry is effectively leaked until a resize happens to re-place it (still under the old stored hash). That's why keys should be immutable — records, `String`, value objects.

### Q: Design an LRU cache. What would you use in production?
In an interview: `LinkedHashMap` with `accessOrder=true` and `removeEldestEntry`, or a `HashMap` + doubly-linked list for O(1) ops (wrap with a lock for thread-safety). In production: **Caffeine**, which uses W-TinyLFU (better hit rates than LRU), is concurrent, supports size/weight/time eviction, refresh-after-write and stats, and integrates with Spring's `CaffeineCacheManager`.

### Q: [Core] ArrayList vs LinkedList — when would you pick LinkedList?
Almost never. ArrayList has O(1) random access, contiguous memory and great cache locality; even mid-list inserts (a `System.arraycopy`) are fast for typical sizes. LinkedList only wins if you already hold a `ListIterator` at the position and do many inserts/removals there; for queue/deque use `ArrayDeque`.
