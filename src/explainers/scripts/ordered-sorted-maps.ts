import type { ExplainerSpec } from "../engine";
import {
  arrow,
  at,
  box,
  chip,
  code,
  codeH,
  drawIn,
  enter,
  exit,
  introScene,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * LinkedHashMap, TreeMap and friends, explained from zero.
 * Three coat checks, insertion vs access order and the LRU cache, the red-black tree, navigation and
 * the comparator that defines equality, the specialised maps, and the leaderboard that lost players.
 */

const intro = introScene({
  title: "Ordered &\n**Sorted Maps**",
  subtitle: "LinkedHashMap, TreeMap and friends",
  emoji: "🧥 🔗 🌳 🧭 🏆",
  say: [
    [0.3, "Ordered and sorted maps, explained from zero."],
    [
      3,
      "How to build an LRU cache in five lines, and why a sorted set can silently lose your data.",
    ],
  ],
});

/* ---------- 1. three coat checks ---------- */
const MAPS: [string, string, Tone, number][] = [
  [
    "#️⃣ HashMap",
    "hooks numbered by a hash of your name: instant, but no useful order",
    "info",
    2,
  ],
  [
    "🔗 LinkedHashMap",
    "the same hooks, plus a string tied from coat to coat in arrival (or use) order",
    "spring",
    6,
  ],
  [
    "🌳 TreeMap",
    "coats hung alphabetically on a branching rack: O(log n), and range questions",
    "java",
    11,
  ],
];
const coats = scene(
  "coat-check",
  "Three ways to run a coat check",
  22,
  [
    ...MAPS.map(([t, sub, tone, a], i) =>
      box(`m${i}`, 85, 64 + i * 110, 1110, 96, t, {
        sub,
        tone,
        size: 26,
        keys: enter(a),
      }),
    ),
    txt(
      "q",
      85,
      410,
      1110,
      "“who comes just before Miller?” · “everyone from K to M” → only the tree can answer",
      22,
      { tone: "warn", keys: enter(16) },
    ),
  ],
  [
    [0.3, "Think of three ways to run a coat check."],
    [
      2,
      "A HashMap numbers the hooks by a hash of your name. Finding your coat is instant, but the coats are in no useful order.",
    ],
    [
      6,
      "A LinkedHashMap uses the same hooks, plus a string tied from coat to coat, in the order they arrived, or the order they were last used.",
    ],
    [
      11,
      "A TreeMap hangs coats alphabetically on a branching rack. Finding one takes a few left or right decisions.",
    ],
    [
      16,
      "But it can answer questions a hash never can: who comes just before Miller, or everyone from K to M.",
    ],
  ],
);

/* ---------- 2. LinkedHashMap and the LRU cache ---------- */
const ORDER = [
  ["A", "B", "C", "D"],
  ["A", "C", "D", "B"],
  ["C", "D", "B", "E"],
];
const LRU = `final class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int max;
    LruCache(int max) { super(16, 0.75f, true); this.max = max; }      // true = access order
    @Override protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > max;                                           // evict the head
    }
}`;
const lru = scene(
  "lru",
  "LinkedHashMap and the LRU cache",
  34,
  [
    txt("lbl", 85, 64, 300, "eldest → newest", 20, {
      tone: "ghost",
      keys: enter(0.5),
    }),
    ...[0, 1, 2, 3].map((i) =>
      chip(`k${i}`, 385 + i * 150, 54, ORDER[0][i], "info", {
        w: 120,
        size: 24,
        keys: [
          ...enter(0.5 + i * 0.2),
          at(6, {
            text: ORDER[1][i],
            tone: i === 3 ? "ok" : "info",
            glow: i === 3,
          }),
          at(9, {
            text: ORDER[2][i],
            tone: i === 3 ? "spring" : "info",
            glow: i === 3,
          }),
          at(11, { glow: false }),
        ],
      }),
    ),
    chip("ev", 985, 54, "🗑️ A evicted", "bad", {
      size: 22,
      keys: [...enter(9), ...exit(13)],
    }),
    ...[0, 1, 2].map((i) =>
      arrow(`l${i}`, 505 + i * 150, 76, 535 + i * 150, 76, {
        tone: "ghost",
        keys: drawIn(1.2),
      }),
    ),
    txt(
      "st",
      85,
      120,
      1110,
      "default: insertion order · access order: get(B) moves B to the end · put(E) evicts the head",
      20,
      {
        tone: "ghost",
        keys: enter(3),
      },
    ),
    code("src", 85, 170, 1110, codeH(7, 18), LRU, {
      size: 18,
      keys: [
        ...enter(13),
        at(13.5, { hl: 2 }),
        at(17, { hl: 3 }),
        at(21, { hl: -1 }),
      ],
    }),
    chip(
      "lock",
      85,
      415,
      "🔒 not thread-safe · in access order even get() mutates the list",
      "warn",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "caf",
      85,
      475,
      "☕ production: Caffeine · concurrent, expiry, and scan-resistant eviction",
      "ok",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [
      0.3,
      "A LinkedHashMap is a HashMap whose entries also form a linked list. By default, it remembers insertion order.",
    ],
    [3, "In access order, every read moves the key to the end of the list."],
    [
      6,
      "Get B, and B moves to the end. The head of the list is now the least recently used entry.",
    ],
    [
      9,
      "After each put, it asks whether to remove the eldest. Put E into a full cache, and A is evicted.",
    ],
    [13, "So an LRU cache is five lines. Pass true for access order,"],
    [
      17,
      "and override remove eldest entry to return true once the map is too big.",
    ],
    [
      21,
      "But it isn’t thread-safe, and in access order even a get changes the list, so every read needs a lock.",
    ],
    [
      25,
      "In production, use Caffeine. It’s concurrent, supports expiry, and one big scan can’t flush out your hot keys.",
    ],
  ],
);

/* ---------- 3. TreeMap: a red-black tree ---------- */
const NODES: [string, number, number, "r" | "b"][] = [
  ["50", 590, 64, "b"],
  ["30", 340, 150, "r"],
  ["70", 840, 150, "r"],
  ["20", 215, 236, "b"],
  ["40", 465, 236, "b"],
  ["60", 715, 236, "b"],
  ["80", 965, 236, "b"],
];
const EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
  [2, 6],
];
const tree = scene(
  "red-black",
  "TreeMap: a red-black tree",
  28,
  [
    ...NODES.map(([t, x, y, c], i) =>
      box(`n${i}`, x, y, 100, 56, t, {
        tone: c === "r" ? "bad" : "ghost",
        size: 24,
        keys: [
          ...enter(0.5 + i * 0.15),
          at(4, { glow: true }),
          at(7, { glow: false }),
        ],
      }),
    ),
    ...EDGES.map(([a, b], i) => {
      const [, ax, ay] = NODES[a];
      const [, bx, by] = NODES[b];
      return arrow(`e${i}`, ax + 50, ay + 56, bx + 50, by, {
        tone: "ghost",
        keys: drawIn(1.5),
      });
    }),
    chip(
      "r1",
      85,
      330,
      "⚫ the root is black · 🔴 a red node never has a red child",
      "info",
      { size: 22, keys: enter(7) },
    ),
    chip(
      "r2",
      85,
      390,
      "⚖️ every path down has the same number of black nodes",
      "info",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "h",
      85,
      450,
      "📏 height ≤ 2·log₂(n + 1) → get, put, remove are O(log n), even for sorted input",
      "ok",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "deg",
      85,
      510,
      "🪜 a plain search tree fed sorted keys becomes a linked list of height n",
      "bad",
      { size: 22, keys: enter(21) },
    ),
  ],
  [
    [
      0.3,
      "A TreeMap stores its entries in a binary search tree. Smaller keys go left, larger keys go right.",
    ],
    [4, "To find a key, you make a few left or right decisions from the root."],
    [
      7,
      "It stays balanced through colour rules. The root is black, and a red node never has a red child.",
    ],
    [
      11,
      "And every path down to the leaves has the same number of black nodes.",
    ],
    [
      15,
      "Together, those rules cap the height at about twice log n. So get, put and remove are all log n, even if the keys arrive sorted.",
    ],
    [
      21,
      "A plain search tree fed sorted keys would lean to one side and become a linked list.",
    ],
  ],
);

/* ---------- 4. navigation, and the comparator ---------- */
const NAV = `String owner(String key) {                                  // consistent hashing ring
    var e = ring.ceilingEntry(hash(key));                   // first node clockwise
    return (e != null ? e : ring.firstEntry()).getValue();  // wrap around
}
BigDecimal rate = tiers.floorEntry(amount).getValue();      // highest tier ≤ amount
var lastHour = readings.subMap(now.minus(1, HOURS), now);   // a live view`;
const navigation = scene(
  "navigation",
  "Navigation, and the comparator that defines equality",
  34,
  [
    code("src", 85, 64, 1110, codeH(6, 18), NAV, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 1 }),
        at(6, { hl: 4 }),
        at(10, { hl: 5 }),
        at(14, { hl: -1 }),
      ],
    }),
    txt(
      "eq",
      85,
      290,
      1110,
      "TreeMap and TreeSet never call equals: **compare(a, b) == 0 means the same key**",
      22,
      { tone: "warn", keys: enter(14) },
    ),
    box("ts", 85, 340, 540, 96, "TreeSet of 1.0 and 1.00", {
      sub: "one element",
      tone: "warn",
      size: 24,
      keys: enter(18),
    }),
    box("hs", 655, 340, 540, 96, "HashSet of 1.0 and 1.00", {
      sub: "two elements",
      tone: "info",
      size: 24,
      keys: enter(18),
    }),
    chip(
      "null",
      85,
      470,
      "🚫 null keys are rejected under natural ordering",
      "warn",
      { size: 22, keys: enter(24) },
    ),
    chip(
      "csl",
      85,
      530,
      "🧵 thread-safe and sorted: ConcurrentSkipListMap / Set",
      "ok",
      { size: 22, keys: enter(27) },
    ),
  ],
  [
    [0.3, "Navigation is the real reason to use a TreeMap."],
    [
      1,
      "A consistent hashing ring: the ceiling entry finds the first node clockwise from a key, and wraps around at the end.",
    ],
    [
      6,
      "Pricing tiers: the floor entry finds the highest tier at or below an amount.",
    ],
    [
      10,
      "And sub map gives a live view of a range, like the last hour of readings.",
    ],
    [
      14,
      "One big gotcha. Sorted maps and sets never call equals. If the comparator says two keys are equal, they are the same key.",
    ],
    [
      18,
      "So a TreeSet of the big decimals one point zero and one point zero zero has one element, while a HashSet has two.",
    ],
    [24, "Null keys are rejected under natural ordering."],
    [27, "And for a thread-safe sorted map, use a concurrent skip list map."],
  ],
);

/* ---------- 5. sets are maps, and the specialists ---------- */
const SPECIAL: [string, string, Tone, number][] = [
  ["EnumMap", "an array by ordinal: any enum key", "ok", 6],
  ["EnumSet", "a bit vector: flags, days", "ok", 9],
  ["IdentityHashMap", "== not equals: “this exact object?”", "info", 12],
  ["WeakHashMap", "metadata only: value → key = leak", "warn", 15],
  ["ConcurrentSkipListMap", "concurrent and sorted", "spring", 19],
  ["Set.of / Map.of", "immutable · random iteration order", "java", 22],
];
const specials = scene(
  "specials",
  "Sets are maps, and the specialists",
  30,
  [
    chip(
      "sets",
      85,
      64,
      "🪞 HashSet = HashMap · LinkedHashSet = LinkedHashMap · TreeSet = TreeMap",
      "spring",
      { size: 22, keys: enter(0.5) },
    ),
    ...SPECIAL.map(([t, sub, tone, a], i) =>
      box(
        `s${i}`,
        85 + (i % 2) * 570,
        130 + Math.floor(i / 2) * 108,
        540,
        94,
        t,
        { sub, tone, size: 24, keys: enter(a) },
      ),
    ),
    chip(
      "seq",
      85,
      470,
      "🔢 Java 21 sequenced collections: firstEntry(), pollLastEntry(), reversed()",
      "info",
      { size: 22, keys: enter(26) },
    ),
  ],
  [
    [
      0.3,
      "Sets are maps in disguise. A HashSet is a HashMap with a dummy value, and the same goes for the linked and tree versions. Same costs, same rules.",
    ],
    [
      6,
      "For enum keys, use an EnumMap: an array indexed by the constant’s ordinal. Faster and smaller.",
    ],
    [9, "An EnumSet is a bit vector, perfect for flags."],
    [
      12,
      "An IdentityHashMap compares with double equals, to ask: have I seen this exact object?",
    ],
    [
      15,
      "A WeakHashMap is for metadata, not caching. If a value references its key, the entry never goes away.",
    ],
    [19, "The concurrent skip list map is the thread-safe sorted map."],
    [
      22,
      "And Set of and Map of are immutable, and deliberately shuffle their order between runs, so nobody depends on it.",
    ],
    [
      26,
      "Java twenty-one added sequenced collections, with first, last and reversed views.",
    ],
  ],
);

/* ---------- 6. the leaderboard that lost players ---------- */
const FIX: [string, number][] = [
  ["① .thenComparing(Player::id): a total order, ties broken by id", 19],
  ["② remove(p) with the old score, then add(p.withScore(newScore))", 23],
  ["③ later, under concurrency: ConcurrentSkipListSet, same comparator", 27],
];
const leaderboard = scene(
  "leaderboard",
  "The leaderboard that lost players",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🏆 10,000 registered players · about 9,400 on the leaderboard",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(31, {
            text: "✅ all 10,000 present, ties ordered by id, updates correct",
            tone: "ok",
          }),
        ],
      },
    ),
    box("cmp", 85, 130, 540, 100, "TreeSet<Player> by score", {
      sub: "equal scores compare as 0 → “the same player”",
      tone: "bad",
      size: 24,
      keys: [...enter(4), ...exit(17.5)],
    }),
    box("mut", 655, 130, 540, 100, "setScore() inside the set", {
      sub: "the node is now in the wrong place",
      tone: "bad",
      size: 24,
      keys: [...enter(10), ...exit(17.5)],
    }),
    txt(
      "add",
      85,
      260,
      1110,
      "the second add with a tied score is **silently ignored** · equals is never consulted",
      22,
      {
        tone: "warn",
        keys: [...enter(6), ...exit(17.5)],
      },
    ),
    txt(
      "stale",
      85,
      310,
      1110,
      "lookups and removals for that player fail · stale entries pile up",
      22,
      { tone: "ghost", keys: [...enter(13), ...exit(17.5)] },
    ),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. A game leaderboard, kept in a sorted set, silently lost players. Ten thousand registered, about nine thousand four hundred shown.",
    ],
    [4, "The set was sorted by score only."],
    [
      6,
      "Two players with the same score compared as equal, so the set treated them as the same player, and ignored the second one.",
    ],
    [
      10,
      "A second bug. Scores were updated while the player was inside the set.",
    ],
    [
      13,
      "The tree was now ordered wrongly at that node, so lookups and removals for that player failed.",
    ],
    [
      19,
      "The fix. Add a tie-breaker on the player ID, so the comparator is a total order, consistent with equals.",
    ],
    [
      23,
      "Never change a sort field inside the tree. Remove the player with the old score, then add an updated, immutable copy.",
    ],
    [
      27,
      "Later, under concurrency, it moved to a concurrent skip list set, with the same comparator.",
    ],
    [31, "All ten thousand players were back, with ties ordered by ID."],
  ],
);

const recap = recapScene([
  [
    "🔗  LinkedHashMap: insertion or access order",
    "LinkedHashMap remembers insertion or access order.",
  ],
  [
    "🗑️  Access order + removeEldestEntry = LRU",
    "Access order plus remove eldest entry is an LRU cache.",
  ],
  ["☕  Production caches: Caffeine", "In production, use Caffeine."],
  [
    "🌳  TreeMap: red-black, O(log n), floor / ceiling / subMap",
    "TreeMap is a red-black tree with range queries.",
  ],
  [
    "⚖️  The comparator defines equality: make it total",
    "The comparator defines equality, so make it a total order.",
  ],
  [
    "🧵  Concurrent and sorted: ConcurrentSkipListMap",
    "And use a concurrent skip list map when threads share it.",
  ],
]);

const outro = outroScene({
  lab: "LRU & TreeMap lab",
  blurb: "evict from an LRU and walk a red-black tree",
  said: "Now try it yourself: open the LRU and TreeMap lab on The Java Loom, evict from a cache, and watch the tree rebalance.",
});

const spec: ExplainerSpec = {
  slug: "ordered-sorted-maps",
  title: "Ordered & Sorted Maps",
  subtitle: "LinkedHashMap, TreeMap and friends",
  scenes: [
    intro,
    coats,
    lru,
    tree,
    navigation,
    specials,
    leaderboard,
    recap,
    outro,
  ],
};

export default spec;
