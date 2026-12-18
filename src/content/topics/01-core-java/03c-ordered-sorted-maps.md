---
slug: ordered-sorted-maps
title: Ordered & Sorted Maps: LinkedHashMap, TreeMap and Friends
level: Advanced
readTime: 18
tags: LinkedHashMap, LRU, TreeMap, red-black tree, NavigableMap, EnumMap, WeakHashMap
summary: When hash order isn't enough — LinkedHashMap's insertion and access order (and the 5-line LRU cache), TreeMap's red-black tree and range queries, sets built on maps, and the specialised maps (EnumMap, IdentityHashMap, WeakHashMap) seniors are expected to know.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Ordered & sorted maps in 2 minutes",
 "cards": [
  {
   "emoji": "🔗",
   "title": "LinkedHashMap remembers order",
   "text": "A HashMap plus a doubly linked list through the entries. Iteration follows **insertion order**, or **access order** if you ask for it.",
   "tone": "info"
  },
  {
   "emoji": "🧠",
   "title": "LRU cache in 5 lines",
   "text": "Access-order LinkedHashMap + override `removeEldestEntry` to return `size() > max`. The least recently used entry falls off automatically.",
   "punch": "LRU cache = LinkedHashMap(…, true) + removeEldestEntry.",
   "tone": "ok"
  },
  {
   "emoji": "🌳",
   "title": "TreeMap keeps keys sorted",
   "text": "A **red-black tree**: get and put are O(log n). Keys stay sorted, so you can ask for the smallest, the largest, or the next key after X."
  },
  {
   "emoji": "🎯",
   "title": "Range queries",
   "text": "`floorKey`, `ceilingKey`, `headMap`, `subMap`: “the price tier for 37 kg”, “all events between 9 and 10”. A HashMap can't do this.",
   "tone": "ok"
  },
  {
   "emoji": "⚖️",
   "title": "compareTo decides equality",
   "text": "TreeMap uses your **Comparator**, not `equals`. Two players with the same score compare as equal, so one silently replaces the other.",
   "punch": "Tie-break on a unique field.",
   "tone": "bad"
  },
  {
   "emoji": "🧰",
   "title": "Specialists",
   "text": "**EnumMap:** an array indexed by enum, super fast. **IdentityHashMap:** compares with `==`. **WeakHashMap:** entries vanish when the key is no longer used elsewhere.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "A TreeMap<Player, Integer> sorted by score keeps losing players who have the same score. Why?",
  "options": [
   "TreeMap isn't thread-safe",
   "hashCode() is wrong",
   "The tree needs rebalancing",
   "The comparator returns 0 for equal scores, so TreeMap treats them as the same key"
  ],
  "answer": 3,
  "why": "Sorted maps use compareTo/compare for equality. Add a tie-breaker like player ID so different players never compare as 0."
 }
}
```

## Start here: the mental model

**In one sentence:** a `HashMap` finds things fast but has no meaningful order; `LinkedHashMap` adds a **linked list through the entries** to remember *when* things were added or used, and `TreeMap` stores keys in a **balanced search tree** so they're always sorted and you can ask range questions.

**An analogy: three ways to run a coat check.**

- **HashMap:** hooks numbered by a hash of your name. Instant to find your coat, but the coats are in no useful order.
- **LinkedHashMap:** the same hooks, plus a string tied from coat to coat in the order they arrived (insertion order) — or re-tied each time someone *looks at* a coat (access order). The coat at the start of the string is the one nobody has touched for the longest: perfect for evicting in an LRU cache.
- **TreeMap:** coats hung alphabetically on a branching rack. Finding one takes a few left/right decisions (O(log n)), but you can also ask "who comes just before Miller?" or "everyone from K to M" — questions a hash can't answer.

**What interviewers probe:** building an LRU cache, choosing `TreeMap` for range lookups (e.g. a consistent-hashing ring), why the tree stays balanced, and the gotchas — comparators inconsistent with `equals`, `WeakHashMap` leaks, and which of these are not thread-safe.

## Key terms

| Term | Plain meaning |
|---|---|
| Insertion order / access order | LinkedHashMap's two orderings: when an entry was added vs last used |
| `removeEldestEntry` | Hook LinkedHashMap calls after each put; return `true` to evict the eldest |
| LRU | Least recently used: evict what hasn't been touched for longest |
| Red-black tree | Self-balancing binary search tree; height ≤ 2·log₂(n + 1) |
| Rotation | Local restructuring that rebalances a tree without breaking key order |
| `NavigableMap` | Sorted-map API: `floorKey`, `ceilingEntry`, `headMap`, `subMap`, `descendingMap`… |
| Comparator consistent with equals | `compare(a, b) == 0` exactly when `a.equals(b)` |
| `ConcurrentSkipListMap` | Thread-safe sorted map built on a skip list |
| `EnumMap` / `EnumSet` | Maps and sets of enum constants backed by an array / a bit vector |
| `IdentityHashMap` | Compares keys with `==`, not `equals` |
| `WeakHashMap` | Keys held by weak references; entries vanish when keys are garbage collected |

## LinkedHashMap and the LRU cache

`LinkedHashMap` is a `HashMap` whose entries also form a doubly linked list:

- **Insertion order** (default): iteration follows the order keys were first inserted; re-putting an existing key doesn't move it.
- **Access order** (`new LinkedHashMap<>(16, 0.75f, true)`): every `get`, `put` or `getOrDefault` on a key moves it to the end. The head of the list is the least recently used entry.
- After each insert it calls `removeEldestEntry(eldest)`; return `true` and the head is removed.

```java
final class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int maxEntries;
    LruCache(int maxEntries) {
        super(16, 0.75f, true);                // access order
        this.maxEntries = maxEntries;
    }
    @Override protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > maxEntries;
    }
}
```

```diagram
{
 "type": "flow",
 "title": "LruCache(capacity 3): get(\"A\"), then put(\"D\")",
 "logNote": "The list runs from eldest (head) to most recently used (tail).",
 "nodes": [
  { "id": "start", "label": "Cache holds A ⇄ B ⇄ C", "detail": "A is eldest (head), C most recent (tail)." },
  { "id": "get", "label": "get(\"A\")", "detail": "Hash lookup finds the entry in O(1)." },
  { "id": "mode", "label": "accessOrder = true?", "kind": "decision", "detail": "Third constructor argument." },
  { "id": "move", "label": "Move A to the tail: B ⇄ C ⇄ A", "kind": "ok", "detail": "Unlink + relink: O(1). B is now the least recently used." },
  { "id": "stay", "label": "Order unchanged: A ⇄ B ⇄ C", "kind": "warn", "detail": "Insertion order ignores reads, so A stays eldest even though it was just used." },
  { "id": "put", "label": "put(\"D\") → size 4 > 3", "detail": "`removeEldestEntry` returns true." },
  { "id": "evictB", "label": "Evict the head: B", "kind": "ok", "detail": "C ⇄ A ⇄ D — the hot key A survives." },
  { "id": "evictA", "label": "Evict the head: A", "kind": "bad", "detail": "B ⇄ C ⇄ D — the key we just used is gone: FIFO, not LRU." }
 ],
 "variants": [
  {
   "label": "access order (LRU)",
   "path": ["start", "get", "mode", "move", "put", "evictB"],
   "answers": { "mode": "yes" },
   "tone": "ok",
   "logs": ["list: A ⇄ B ⇄ C", "get(\"A\") → hit", "accessOrder = true → reads count as use", "afterNodeAccess(A): list = B ⇄ C ⇄ A", "put(\"D\") → list = B ⇄ C ⇄ A ⇄ D, size 4 > 3", "removeEldestEntry → evict B · list = C ⇄ A ⇄ D"]
  },
  {
   "label": "insertion order (FIFO)",
   "path": ["start", "get", "mode", "stay", "put", "evictA"],
   "answers": { "mode": "no" },
   "tone": "bad",
   "logs": ["list: A ⇄ B ⇄ C", "get(\"A\") → hit", "accessOrder = false → reads don't reorder", "list unchanged: A ⇄ B ⇄ C", "put(\"D\") → list = A ⇄ B ⇄ C ⇄ D, size 4 > 3", "removeEldestEntry → evict A (just used!) · list = B ⇄ C ⇄ D"]
  }
 ]
}
```

In production, prefer **Caffeine**: it's concurrent (a `LinkedHashMap` in access order is mutated by *every* `get`, so it needs a lock even for reads), supports expiry and size by weight, and uses W-TinyLFU, which resists "scan pollution" — one big sequential scan flushing all your hot keys out of a pure LRU. The playground above shows all three behaviours.

## TreeMap: a red-black tree

A `TreeMap` keeps entries in a **red-black tree**: a binary search tree (smaller keys left, larger right) with colouring rules that force rebalancing:

1. Every node is red or black; the root is black.
2. A red node never has a red child.
3. Every path from a node down to its leaves has the same number of black nodes.

Together these guarantee height ≤ 2·log₂(n + 1), so `get`, `put` and `remove` are O(log n) **even for sorted input**. A plain binary search tree fed keys in sorted order degenerates into a linked list of height n.

```diagram
{
 "type": "segments",
 "title": "Tree height after inserting 1, 2, 3 … 1,000 in order",
 "unit": "levels",
 "variants": [
  { "label": "plain BST", "note": "Every key goes to the right of the previous one: a 1,000-level 'tree' — lookups are O(n).", "segments": [{ "label": "1,000 levels", "size": 1000, "color": "#e5484d", "detail": "Each insert walks the whole right spine." }] },
  { "label": "red-black (TreeMap)", "note": "Rotations and recolouring keep it balanced: at most 2·log₂(1001) ≈ 20 levels, typically fewer.", "segments": [{ "label": "≤ 20 levels", "size": 20, "color": "#6db33f", "detail": "Guaranteed by the red-black rules." }] }
 ]
}
```

**Navigation is the real reason to use it:**

```java
NavigableMap<Integer, String> ring = new TreeMap<>();   // consistent hashing ring
ring.put(hash("node-a"), "node-a");
ring.put(hash("node-b"), "node-b");
ring.put(hash("node-c"), "node-c");

String owner(String key) {
    var e = ring.ceilingEntry(hash(key));                 // first node clockwise
    return (e != null ? e : ring.firstEntry()).getValue(); // wrap around
}

NavigableMap<Integer, BigDecimal> tiers = new TreeMap<>(Map.of(0, rate0, 1_000, rate1, 10_000, rate2));
BigDecimal rate = tiers.floorEntry(amount).getValue();    // highest tier ≤ amount

SortedMap<Instant, Reading> lastHour = readings.subMap(now.minus(1, HOURS), now);   // a live view
```

- `floorKey`/`ceilingKey`/`lowerKey`/`higherKey`, `firstEntry`/`lastEntry`, `pollFirstEntry`, `headMap`/`tailMap`/`subMap` (views), `descendingMap`.
- **The comparator defines equality.** `TreeMap` and `TreeSet` never call `equals`: two keys that compare as 0 are the same key. `new TreeSet<>(List.of(new BigDecimal("1.0"), new BigDecimal("1.00")))` has **one** element, while a `HashSet` of the same has two.
- Keys must be mutually comparable, and `null` keys are rejected under natural ordering.
- `ConcurrentSkipListMap` / `ConcurrentSkipListSet` are the thread-safe sorted equivalents (expected O(log n), lock-free).

## Sets are maps

- `HashSet` is a `HashMap` with a shared dummy value; `LinkedHashSet` a `LinkedHashMap`; `TreeSet` a `TreeMap`. Same costs, same ordering rules, same `equals`/`hashCode` (or comparator) requirements.
- `Set.of(...)` and `Map.of(...)` are immutable, reject nulls and duplicates, and deliberately **randomise iteration order** between JVM runs so nobody depends on it.
- Java 21's **Sequenced** interfaces give ordered collections a common API: `LinkedHashMap.firstEntry()`, `pollLastEntry()`, `putFirst()`, `reversed()`; `LinkedHashSet.getFirst()`; `TreeMap` already had most of it.

## Specialised maps worth knowing

| Map | How it works | Use it for | Watch out |
|---|---|---|---|
| `EnumMap` | Array indexed by `ordinal()` | Any map keyed by an enum: faster and smaller than HashMap | Keys must be one enum type |
| `EnumSet` | Bit vector (a single `long` for ≤ 64 constants) | Sets of flags, permissions, days | — |
| `IdentityHashMap` | Linear probing, `==` and `System.identityHashCode` | Graph traversal, serialisation, proxies — "have I seen this exact object?" | Breaks the `Map` contract on purpose |
| `WeakHashMap` | Keys held by weak references | Metadata attached to objects you don't own | If the value references the key, the entry never goes away; not a cache (use Caffeine with weak/soft values) |
| `ConcurrentSkipListMap` | Skip list | Concurrent sorted maps, leaderboards, time-ordered events | Higher constant cost than `ConcurrentHashMap` |

## Worked example: the leaderboard that lost players

**Symptom.** A game leaderboard kept in a `TreeSet<Player>` sorted by score silently "lost" players: 10,000 registered, ~9,400 shown.

**Step 1 — the comparator.**

```java
Comparator<Player> byScore = Comparator.comparingInt(Player::score).reversed();
```

Two players with the same score compare as 0, so `TreeSet` treats them as **the same element** and the second `add` is ignored. `equals` is never consulted.

**Step 2 — a second bug.** Score updates were done with `player.setScore(…)` while the player was inside the set. The tree's ordering was then wrong for that node: lookups and removals for that player failed, and the set slowly filled with stale entries.

**Step 3 — fix.**

```java
Comparator<Player> byScore = Comparator.comparingInt(Player::score).reversed()
        .thenComparing(Player::id);                   // a total order, consistent with equals

void updateScore(Player p, int newScore) {
    board.remove(p);                                   // remove while the old score is still in place
    board.add(p.withScore(newScore));                  // immutable record, re-inserted
}
```

**Result.** All 10,000 players present, ties ordered by id, updates correct. Under concurrency it later moved to a `ConcurrentSkipListSet` with the same comparator.

**How to tell it in an interview.** "Sorted collections use the comparator for equality, so ties collapsed players into one. A tie-breaker made it a total order, and since the key's sort field must never change inside the tree, updates became remove-then-insert of an immutable value."

## Cheat sheet

- **LinkedHashMap:** insertion order by default; `accessOrder = true` + `removeEldestEntry` = LRU in 5 lines; not thread-safe, and in access order even `get` mutates it.
- **Production caches:** Caffeine (concurrent, W-TinyLFU, expiry) instead of a hand-rolled LRU.
- **TreeMap:** red-black tree, O(log n), height ≤ 2·log₂(n + 1); `floor`/`ceiling`/`subMap` for range questions.
- **Comparator defines equality** in TreeMap/TreeSet — make it a total order consistent with `equals`; never mutate a key's sort fields inside the tree.
- **Sets are maps** (HashSet, LinkedHashSet, TreeSet); `Set.of`/`Map.of` are immutable with randomised order.
- **EnumMap/EnumSet** for enum keys; **IdentityHashMap** for identity; **WeakHashMap** only for metadata, not caches.
- **Concurrent sorted:** `ConcurrentSkipListMap`/`Set`.

<!-- signals -->
- Builds an LRU with LinkedHashMap and explains why production uses Caffeine (concurrency, admission policy, expiry).
- Explains red-black invariants and why they bound height, and contrasts with an unbalanced BST.
- Reaches for NavigableMap operations for range and nearest-key problems (consistent hashing, tiers, time windows).
- Knows comparator-vs-equals semantics in sorted collections and the mutable-key hazard.
- Picks specialised maps (EnumMap, IdentityHashMap, WeakHashMap) appropriately and knows their traps.

<!-- pitfalls -->
- Expecting LinkedHashMap's default (insertion) order to behave as LRU.
- Sharing an access-ordered LinkedHashMap between threads, even for "read-only" gets.
- Comparators that return 0 for distinct elements (ties) in TreeSet/TreeMap.
- Mutating fields used by the comparator while the object is in a sorted collection.
- Using WeakHashMap as a cache, or with values that reference their keys.
- Relying on `Set.of` / `Map.of` iteration order.

<!-- questions -->
### Q: How would you implement an LRU cache in Java?
Extend `LinkedHashMap` with `accessOrder = true` (so `get` and `put` move the entry to the tail) and override `removeEldestEntry` to return `size() > capacity`, which evicts the head after each insert — O(1) for both operations. It isn't thread-safe (in access order even reads mutate the list), so wrap it with a lock or, in production, use Caffeine, which is concurrent, supports expiry and weights, and uses W-TinyLFU to avoid scan pollution.

### Q: [Core] HashMap vs LinkedHashMap vs TreeMap?
HashMap: O(1) average operations, no meaningful iteration order. LinkedHashMap: HashMap plus a doubly linked list through the entries — predictable insertion (or access) order, slightly more memory. TreeMap: red-black tree, O(log n) operations, keys always sorted by natural order or a comparator, plus navigation methods (`floorKey`, `ceilingEntry`, `subMap`). None are thread-safe.

### Q: How does a red-black tree stay balanced?
Nodes are coloured red or black with invariants: the root is black, no red node has a red child, and every root-to-leaf path has the same number of black nodes. After an insert or delete, the tree repairs violations with recolouring and rotations (constant number per level, O(log n) total). The invariants mean the longest path is at most twice the shortest, so height ≤ 2·log₂(n + 1) and operations are O(log n) even for sorted input.

### Q: [Advanced] Why might a TreeSet contain fewer elements than you added?
TreeSet (and TreeMap) use the comparator — or `compareTo` — for equality, not `equals`. If the comparator returns 0 for two distinct objects (e.g. equal scores, or `BigDecimal` "1.0" vs "1.00" with natural ordering), the second is treated as a duplicate and dropped. Make comparators total orders consistent with `equals` (add tie-breakers such as an id). Also, mutating an element's sort fields while it's inside the set corrupts ordering so lookups and removals fail.

### Q: What are EnumMap, IdentityHashMap and WeakHashMap for?
EnumMap stores values in an array indexed by the enum's ordinal: faster and more compact than HashMap for enum keys, iteration in declaration order. IdentityHashMap compares keys with `==` and identity hash codes — for object-graph algorithms (serialisation, cycle detection). WeakHashMap holds keys weakly so entries disappear after the key is garbage collected — for attaching metadata to objects you don't control; it leaks if values reference keys and isn't a good cache.

### Q: [Expert] How would you implement a consistent-hashing ring in Java?
Put each node (and its virtual nodes) into a `TreeMap<Long, Node>` (or `ConcurrentSkipListMap` if it changes concurrently) keyed by a good hash. To place a key, hash it and take `ceilingEntry(hash)`, wrapping to `firstEntry()` if null — O(log n). Virtual nodes smooth the distribution; adding or removing a node only remaps the keys between it and its predecessor. Rebuild into an immutable structure (or copy-on-write) if lookups vastly outnumber membership changes.
