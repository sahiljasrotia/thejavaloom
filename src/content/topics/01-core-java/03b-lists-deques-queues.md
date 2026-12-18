---
slug: lists-deques-queues
title: Lists, Deques & Priority Queues
level: Advanced
readTime: 18
tags: ArrayList, LinkedList, ArrayDeque, PriorityQueue, Big-O, cache locality
summary: What really sits under ArrayList, LinkedList, ArrayDeque and PriorityQueue — growth and copying, why linked nodes lose to arrays on real hardware, the ring buffer behind every good queue, and the binary heap behind top-K and scheduling.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Lists & queues in 2 minutes",
 "cards": [
  {
   "emoji": "📦",
   "title": "ArrayList = growing array",
   "text": "Full? It allocates an array **1.5× bigger** and copies everything over. Adding is amortised O(1); get by index is O(1).",
   "punch": "Know the size? `new ArrayList<>(n)`."
  },
  {
   "emoji": "🐌",
   "title": "LinkedList rarely wins",
   "text": "Each element is a separate node scattered around memory. Walking it misses the CPU cache constantly. In practice ArrayList wins even for middle inserts.",
   "tone": "bad"
  },
  {
   "emoji": "🔁",
   "title": "ArrayDeque = ring buffer",
   "text": "Head and tail indexes chase each other around an array. Fast push and pop at **both ends**. It's the stack *and* queue you should use (not `Stack`).",
   "tone": "ok"
  },
  {
   "emoji": "⛰️",
   "title": "PriorityQueue = binary heap",
   "text": "The smallest item is always at the top. `offer` and `poll` are O(log n); `peek` is O(1). Iterating it does **not** give sorted order.",
   "tone": "info"
  },
  {
   "emoji": "🏆",
   "title": "Top-K trick",
   "text": "Want the 10 largest of a million? Keep a **min-heap of size 10** and evict the smallest when a bigger item arrives. O(n log 10) instead of sorting everything.",
   "punch": "Top-K = small heap of the opposite kind."
  },
  {
   "emoji": "🐢",
   "title": "The O(n²) trap",
   "text": "`list.remove(0)` in a loop on an ArrayList shifts every element each time. Use an ArrayDeque, or iterate and build a new list.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "You need a FIFO work queue used by a single thread. Best choice?",
  "options": [
   "ArrayDeque",
   "LinkedList",
   "Stack",
   "Vector"
  ],
  "answer": 0,
  "why": "ArrayDeque is a ring buffer: O(1) at both ends, cache-friendly, no per-node objects. (For multiple threads, use a BlockingQueue.)"
 }
}
```

## Start here: the mental model

**In one sentence:** almost every list or queue in Java is either an **array** (fast to read, costly to grow or shift) or a chain of **linked nodes** (cheap to splice in theory, slow to walk in practice) — and on modern CPUs the array wins far more often than Big-O tables suggest.

**An analogy: a bookshelf vs a treasure hunt.**

- An **array** (`ArrayList`, `ArrayDeque`, `PriorityQueue`) is a bookshelf: book 57 is exactly 57 slots from the left. Reading it is instant; inserting a book at the front means shuffling every other book one slot right. When the shelf is full you buy a bigger one and move everything (a **resize**).
- A **linked list** (`LinkedList`) is a treasure hunt: each clue tells you where the next one is. Adding a clue in the middle is easy *once you're standing there*, but getting to clue 57 means following 56 clues — and each one is somewhere random in memory, so the CPU's cache can't help.
- A **ring buffer** (`ArrayDeque`) is a round table: people join at one end and leave at the other, and the "front" just moves around the table. Nobody has to shuffle seats.
- A **binary heap** (`PriorityQueue`) is a tournament bracket stored in an array: the winner (smallest item) is always on top, and adding or removing a player only replays one path of the bracket — about log₂(n) matches.

**The senior instinct:** default to `ArrayList` for lists and `ArrayDeque` for stacks and queues; reach for `PriorityQueue` when you need "the smallest / most urgent next"; treat `LinkedList` as almost never the answer.

## Key terms

| Term | Plain meaning |
|---|---|
| Capacity vs size | Slots allocated in the backing array vs elements actually stored |
| Amortised O(1) | Usually constant time; the occasional expensive resize is spread over many cheap adds |
| `System.arraycopy` | The fast native copy used to grow arrays and shift elements |
| Cache locality | Neighbouring elements sit in neighbouring memory, so the CPU loads them together |
| Node | One element of a linked list plus its `next`/`prev` pointers |
| Ring (circular) buffer | Array where head and tail indices wrap around the end |
| Deque | Double-ended queue: add and remove at both ends |
| Binary heap | Array-backed tree where every parent ≤ its children |
| Sift up / sift down | Restoring heap order after an insert / after removing the top |
| Top-K | Keeping the K largest (or smallest) items seen so far |
| Sequenced collection | Java 21 interface with `getFirst`, `getLast`, `addFirst`, `reversed()` |

## ArrayList: an array that grows

- Backed by an `Object[]`. `new ArrayList<>()` starts with an empty array and allocates **10** slots on the first `add`.
- When full, it grows to **old + old/2** (1.5×) and copies everything across with `System.arraycopy`. Each resize is O(n), but they're rare enough that `add` at the end is amortised O(1).
- `add(0, x)` and `remove(0)` shift every element: O(n). `get(i)` and `set(i, x)` are O(1).
- Capacity never shrinks on its own: a list that once held a million elements keeps the big array until `trimToSize()` or it's discarded.
- **Pre-size** when you know the count (`new ArrayList<>(expected)`) to skip the resize-and-copy steps.

```java
List<Order> orders = new ArrayList<>(rows.size());   // one allocation, no copies
for (Row r : rows) orders.add(map(r));

orders.removeIf(Order::isCancelled);   // one pass, shifts each survivor at most once
// vs. calling orders.remove(i) in a loop: O(n²) shifting
```

Watch out for views: `Arrays.asList(array)` is a fixed-size view (`add` throws), `subList` is a view into the original (structural changes to the parent invalidate it), and `List.of` is immutable.

## LinkedList: why it rarely wins

`LinkedList` is a doubly linked list of `Node(item, next, prev)` objects.

- `get(i)` walks from the nearer end: O(n). There is no cheap "jump to index".
- Insert/remove are O(1) **only when you already hold the position** (via a `ListIterator`). `list.add(i, x)` first walks to `i`.
- Each element costs a 24-byte node (with compressed pointers) on top of the element itself, versus 4 bytes for a slot in an `ArrayList`'s array.
- Nodes are scattered across the heap, so iterating means a cache miss per element, and every node is one more object for the GC to trace.

```diagram
{
 "type": "segments",
 "title": "Memory per element, excluding the element object itself (bytes, compressed oops)",
 "unit": "bytes",
 "variants": [
  {
   "label": "ArrayList",
   "note": "One 4-byte reference per element, plus unused capacity (up to 50% right after a resize, ~25% on average).",
   "segments": [
    { "label": "reference", "size": 4, "color": "#3e9bff", "detail": "A compressed pointer in the backing `Object[]`." },
    { "label": "spare", "size": 1, "color": "#8a94a3", "detail": "Average unused capacity from 1.5× growth (about 1 extra byte per element)." }
   ]
  },
  {
   "label": "LinkedList",
   "note": "A whole object per element: header + item + next + prev. Six times the overhead, and scattered in memory.",
   "segments": [
    { "label": "object header", "size": 12, "color": "#a35cff", "detail": "Mark word + compressed class pointer." },
    { "label": "item", "size": 4, "color": "#3e9bff", "detail": "Reference to your element." },
    { "label": "next", "size": 4, "color": "#f5a524", "detail": "Pointer to the next node, somewhere else on the heap." },
    { "label": "prev", "size": 4, "color": "#f5a524", "detail": "Pointer to the previous node." }
   ]
  },
  {
   "label": "ArrayDeque",
   "note": "Like ArrayList: a reference per slot in a circular array, plus spare capacity.",
   "segments": [
    { "label": "reference", "size": 4, "color": "#3e9bff", "detail": "A slot in the ring buffer." },
    { "label": "spare", "size": 2, "color": "#8a94a3", "detail": "Unused capacity; ArrayDeque roughly doubles while small, then grows by 50%." }
   ]
  }
 ]
}
```

Benchmarks almost always show `ArrayList` beating `LinkedList` even for inserts in the middle of lists of a few thousand elements: shifting a contiguous block with `arraycopy` is cheaper than walking pointers through cold memory. Use `LinkedList` only if you genuinely splice through a `ListIterator` on huge lists — and measure.

## ArrayDeque: the queue and stack you should use

- A **circular array** with `head` and `tail` indices. `addLast` writes at `tail`, `pollFirst` reads at `head`, and both indices wrap around the end of the array, so nothing ever shifts.
- All four end operations are amortised O(1); when the ring is full it grows (roughly doubling while small, then by 50%) and the elements are unwrapped into the new array.
- Faster than `LinkedList` as a queue and than the legacy `Stack` (a synchronized `Vector`) as a stack.
- **No `null` elements** — `null` is how `poll()` says "empty". Not thread-safe; for producer/consumer use a `BlockingQueue` (see the concurrent collections lesson).

```java
Deque<Task> stack = new ArrayDeque<>();
stack.push(a); stack.push(b); stack.pop();          // LIFO: b

Deque<Task> queue = new ArrayDeque<>();
queue.offer(a); queue.offer(b); queue.poll();        // FIFO: a
```

## PriorityQueue: a binary heap

- An array viewed as a complete binary tree: the children of index `i` are `2i + 1` and `2i + 2`, and every parent is ≤ its children (by natural order or a `Comparator`).
- `peek()` is O(1) — the minimum is always at index 0. `offer` adds at the end and **sifts up**; `poll` moves the last element to the root and **sifts down**: both O(log n).
- `remove(Object)` and `contains` are O(n). Iteration order is the array order — **not sorted**. To get sorted output, `poll` repeatedly.
- Not thread-safe; `PriorityBlockingQueue` is the concurrent version, and `DelayQueue` builds delayed scheduling on top of it.

```diagram
{
 "type": "flow",
 "title": "PriorityQueue.offer(3) into the min-heap [5, 8, 9, 12, 10]",
 "logNote": "The array is the heap: children of index i live at 2i + 1 and 2i + 2.",
 "nodes": [
  { "id": "append", "label": "Place 3 at the end (index 5)", "detail": "Keeps the tree complete: [5, 8, 9, 12, 10, 3]." },
  { "id": "cmp1", "label": "Smaller than its parent?", "kind": "decision", "detail": "Parent of index i is (i − 1) / 2." },
  { "id": "swap1", "label": "Swap with parent 9 (index 2)", "detail": "[5, 8, 3, 12, 10, 9]" },
  { "id": "cmp2", "label": "Smaller than its new parent?", "kind": "decision", "detail": "Now at index 2; parent is index 0." },
  { "id": "swap2", "label": "Swap with parent 5 (index 0)", "detail": "[3, 8, 5, 12, 10, 9] — 3 is the new minimum." },
  { "id": "done", "label": "Heap order restored", "kind": "ok", "detail": "At most log₂(n) swaps. `peek()` now returns 3." }
 ],
 "variants": [
  {
   "label": "offer(3)",
   "path": ["append", "cmp1", "swap1", "cmp2", "swap2", "done"],
   "answers": { "cmp1": "3 < 9: yes", "cmp2": "3 < 5: yes" },
   "tone": "ok",
   "logs": [
    "heap = [5, 8, 9, 12, 10]  → append 3 at index 5\nheap = [5, 8, 9, 12, 10, 3]",
    "parent(5) = 2 → compare 3 with heap[2] = 9",
    "swap → heap = [5, 8, 3, 12, 10, 9]",
    "parent(2) = 0 → compare 3 with heap[0] = 5",
    "swap → heap = [3, 8, 5, 12, 10, 9]",
    "reached the root: 2 swaps (log₂ 6 ≈ 2.6) · peek() = 3"
   ]
  }
 ]
}
```

**Top-K in O(n log K):** keep a min-heap of size K; for each item, `offer` it and `poll` when the size exceeds K. The heap always holds the K largest items seen so far, and memory stays O(K).

```java
PriorityQueue<Trade> top = new PriorityQueue<>(Comparator.comparingLong(Trade::amount));
for (Trade t : trades) {
    top.offer(t);
    if (top.size() > 10) top.poll();       // drop the smallest of the 11
}
```

The playground above has a mode for each of these structures: grow an `ArrayList`, walk a `LinkedList`, wrap an `ArrayDeque` and sift a `PriorityQueue`.

## Choosing a list or queue

```diagram
{
 "type": "flow",
 "title": "Which list or queue?",
 "nodes": [
  { "id": "shared", "label": "Shared between threads?", "kind": "decision", "detail": "None of ArrayList, LinkedList, ArrayDeque or PriorityQueue are thread-safe." },
  { "id": "conc", "label": "BlockingQueue / ConcurrentLinkedQueue / CopyOnWriteArrayList", "kind": "warn", "detail": "Covered in the concurrent collections lesson." },
  { "id": "order", "label": "Need 'smallest / most urgent first'?", "kind": "decision", "detail": "Scheduling, Dijkstra, top-K, merging sorted streams." },
  { "id": "pq", "label": "PriorityQueue", "kind": "ok", "detail": "Binary heap: O(log n) offer/poll, O(1) peek." },
  { "id": "ends", "label": "Only add/remove at the ends (stack or queue)?", "kind": "decision", "detail": "BFS queues, undo stacks, work queues within one thread." },
  { "id": "deque", "label": "ArrayDeque", "kind": "ok", "detail": "Ring buffer: O(1) at both ends, no nulls." },
  { "id": "list", "label": "ArrayList", "kind": "ok", "detail": "Indexed access, iteration, appends. Pre-size if you know the count; `removeIf` for bulk removal." }
 ],
 "variants": [
  { "label": "orders to render", "path": ["shared", "order", "ends", "list"], "answers": { "shared": "no", "order": "no", "ends": "no, indexed" }, "tone": "ok", "note": "ArrayList." },
  { "label": "BFS over a graph", "path": ["shared", "order", "ends", "deque"], "answers": { "shared": "no", "order": "no", "ends": "yes" }, "tone": "ok", "note": "ArrayDeque as a FIFO queue." },
  { "label": "next job by deadline", "path": ["shared", "order", "pq"], "answers": { "shared": "no", "order": "yes" }, "tone": "ok", "note": "PriorityQueue with a deadline comparator." },
  { "label": "hand-off between threads", "path": ["shared", "conc"], "answers": { "shared": "yes" }, "tone": "warn", "note": "A bounded BlockingQueue, not a synchronized ArrayDeque." }
 ]
}
```

## Worked example: the O(n²) export

**Symptom.** A nightly export of 400,000 orders took 40 minutes, almost all of it CPU, before writing a single byte.

**Step 1 — profile.** Async-profiler showed 85% of CPU in `System.arraycopy`, called from `ArrayList.remove(int)`.

**Step 2 — read the code.**

```java
for (int i = 0; i < orders.size(); i++) {
    if (orders.get(i).isTest()) orders.remove(i--);   // shifts the tail every time
}
```

Each `remove(i)` shifts every element after `i`. With ~30% test orders spread through the list, that's on the order of n²/2 element moves — tens of billions.

**Step 3 — an earlier "fix" that made it worse.** Someone had switched to `LinkedList` "because removal is O(1)" — but `get(i)` became O(n), so the loop was still quadratic, plus cache misses on every node.

**Step 4 — fix.** `orders.removeIf(Order::isTest)` on an `ArrayList`: one pass that compacts the survivors once. Or build a new filtered list with a stream.

**Result.** 40 minutes → 0.3 seconds for the filtering step.

**How to tell it in an interview.** "Removing by index inside a loop over an ArrayList shifts the tail each time, so it was quadratic; LinkedList didn't help because indexed access is linear. `removeIf` compacts in a single pass."

## Cheat sheet

- **ArrayList:** O(1) get/append (amortised), O(n) insert/remove in the middle; grows 1.5×; pre-size; `removeIf` for bulk removal.
- **LinkedList:** O(n) indexed access, 24 bytes per node, cache-unfriendly — almost never the right choice.
- **ArrayDeque:** ring buffer, O(1) at both ends, the default stack and queue, no nulls.
- **PriorityQueue:** binary heap; O(1) peek, O(log n) offer/poll, O(n) remove(Object); iteration isn't sorted; top-K with a size-K min-heap.
- **Views vs copies:** `Arrays.asList` (fixed size), `subList` (view), `List.of` / `List.copyOf` (immutable).
- **None of these are thread-safe** — see concurrent collections.

<!-- signals -->
- Explains ArrayList growth, amortised cost and shifting, and pre-sizes deliberately.
- Argues ArrayList vs LinkedList with memory layout and cache behaviour, not just Big-O.
- Uses ArrayDeque for stacks/queues and knows why `Stack` and `LinkedList` are worse.
- Knows the binary heap layout, sift up/down costs, and uses a bounded heap for top-K.
- Spots accidental O(n²) loops (`remove(i)` in a loop, `get(i)` on a LinkedList).

<!-- pitfalls -->
- `list.remove(i)` inside a loop over an ArrayList (quadratic shifting).
- `LinkedList.get(i)` in a loop (quadratic traversal).
- Expecting a PriorityQueue's iterator or `toString()` to be sorted.
- Adding to `Arrays.asList(...)` or modifying the parent of a `subList` while using it.
- Using `Stack`/`Vector` in new code; sharing ArrayDeque between threads.

<!-- questions -->
### Q: How does ArrayList grow, and what is the cost of `add`?
It's backed by an `Object[]`; the default constructor allocates 10 slots on the first add. When full, it allocates a new array of about 1.5× (old + old >> 1) and copies elements with `System.arraycopy`. A single resize is O(n), but because capacity grows geometrically the total copying over n adds is O(n), so `add` at the end is amortised O(1). Inserting or removing anywhere else shifts the tail: O(n). Pre-sizing avoids the resize copies, and `trimToSize()` releases unused capacity.

### Q: [Core] What's the difference between ArrayDeque and LinkedList as a queue?
Both implement `Deque`. ArrayDeque is a circular array: O(1) amortised at both ends, contiguous memory, no per-element allocation, so it is faster and lighter. LinkedList allocates a node per element (more garbage, cache misses) and allows `null`. ArrayDeque forbids `null`. Prefer ArrayDeque for single-threaded stacks and queues.

### Q: How does PriorityQueue work internally?
It's a binary min-heap stored in an array: element `i`'s children are at `2i + 1` and `2i + 2`, and each parent compares ≤ its children by natural order or the supplied comparator. `offer` appends and sifts up, `poll` moves the last element to the root and sifts down — O(log n); `peek` is O(1); `remove(Object)`/`contains` are O(n). The iterator walks the array, so it isn't in priority order. It isn't thread-safe (use `PriorityBlockingQueue`).

### Q: [Advanced] How would you find the top 10 largest values in a stream of 100 million?
Keep a min-heap (PriorityQueue) of size 10: offer each value and poll when the size exceeds 10, so the heap always holds the 10 largest seen and its root is the smallest of them (you can skip the offer if the value is ≤ the root). Time O(n log K), memory O(K). Sorting everything would be O(n log n) time and O(n) memory.

### Q: Why is removing elements by index in a loop over an ArrayList slow, and what should you do instead?
Each `remove(i)` shifts all later elements left with `arraycopy`, so removing many elements is O(n²). Use `removeIf` (single pass compaction), an `Iterator` with `iterator.remove()` (still shifts per removal in ArrayList, so `removeIf` is better), or build a new filtered list. Switching to LinkedList doesn't help if you still access by index.

### Q: [Expert] When, if ever, is LinkedList the right choice?
Rarely: when you hold a `ListIterator` and splice many elements in the middle of a very large list without indexed access, or need a list that is also a deque and allows nulls. Even then, measure — ArrayList's contiguous memory, lower allocation rate and fast `arraycopy` usually win, and ArrayDeque beats it as a queue. Memory per element (a 24-byte node) and GC cost also count against it.
