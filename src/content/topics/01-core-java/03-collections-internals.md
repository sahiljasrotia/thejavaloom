---
slug: collections-internals
title: Collections Internals
level: Advanced
readTime: 13
tags: HashMap, ConcurrentHashMap, ArrayList, TreeMap, fail-fast
summary: HashMap treeification, ConcurrentHashMap's lock-free reads, ArrayList growth, ordering guarantees and picking the right structure for performance.
---

## HashMap — what really happens on `put`

```java
static final int hash(Object key) {
    int h;
    return (key == null) ? 0 : (h = key.hashCode()) ^ (h >>> 16); // spread high bits
}
// index = (n - 1) & hash   — n is always a power of two
```

```
table[] (default 16, load factor 0.75 → resize at 12)
 [0] → null
 [1] → Node(k1) → Node(k7) → …          linked list on collision
 [5] → TreeNode (red-black)             once a bin has ≥ 8 nodes AND table ≥ 64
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
