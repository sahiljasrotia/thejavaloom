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
  line,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Caching strategies and Redis, explained from zero.
 * The coffee shop's sandwiches, cache-aside, evicting after commit, stampedes, local vs shared caches,
 * Redis structures and locks, and the product cache that went stale and then melted the database.
 */

const intro = introScene({
  title: "Caching &\n**Redis**",
  subtitle: "The hard part is staleness and misses",
  emoji: "🥪 ⏰ 🐘 🔥 🔒",
  say: [
    [0.3, "Caching and Redis, explained from zero."],
    [
      3,
      "Adding a cache is easy. The hard parts are stale data, and what happens when many requests miss at once.",
    ],
  ],
});

/* ---------- 1. sandwiches ---------- */
const shop = scene(
  "sandwiches",
  "A coffee shop’s pre-made sandwiches",
  30,
  [
    box("make", 85, 64, 530, 110, "👨‍🍳 made to order: 3 min", {
      sub: "the database query",
      tone: "warn",
      size: 26,
      keys: enter(0.5),
    }),
    box("fridge", 665, 64, 530, 110, "🥪 ready in the fridge: seconds", {
      sub: "the cache",
      tone: "ok",
      size: 26,
      keys: enter(3),
    }),
    chip("ttl", 85, 200, "⏰ a “sell by” time on each: the TTL", "info", {
      size: 22,
      keys: enter(7),
    }),
    chip(
      "inv",
      85,
      260,
      "🗑️ recipe changed? throw the old ones out: invalidation",
      "warn",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "st",
      85,
      320,
      "🔥 all expire at 12:00 and 50 people arrive at 12:01: a stampede",
      "bad",
      { size: 22, keys: enter(16) },
    ),
    txt(
      "ask",
      85,
      400,
      1110,
      "ask: how stale may it be? · how do I invalidate it? · what happens on a miss?",
      22,
      { tone: "ghost", keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "Making a sandwich to order takes three minutes. That’s your database query.",
    ],
    [
      3,
      "Keeping a few ready in the fridge serves most customers in seconds. That’s your cache.",
    ],
    [
      7,
      "Each one has a “sell by” time: the TTL. After that, it’s thrown out, and the next order makes a fresh one.",
    ],
    [
      11,
      "When the recipe changes, you throw the old ones out at once. That’s invalidation.",
    ],
    [
      16,
      "And if every sandwich expires at noon sharp, and fifty people walk in at one minute past, the kitchen gets fifty orders at once. That’s a stampede.",
    ],
    [
      22,
      "So for every cache, ask three questions: how stale may it be, how do I invalidate it, and what happens on a miss?",
    ],
  ],
);

/* ---------- 2. cache-aside ---------- */
const aside = scene(
  "cache-aside",
  "Cache-aside: the default pattern",
  30,
  [
    box("app", 85, 64, 200, 110, "app", {
      tone: "spring",
      size: 28,
      keys: enter(0.5),
    }),
    box("cache", 505, 64, 260, 110, "⚡ cache", {
      sub: "Redis · ~1 ms",
      tone: "info",
      size: 26,
      keys: enter(1),
    }),
    box("db", 985, 64, 210, 110, "🗄️ database", {
      tone: "java",
      size: 24,
      keys: enter(1.5),
    }),
    arrow("a1", 285, 92, 505, 92, {
      tone: "spring",
      text: "① get",
      keys: drawIn(2),
    }),
    arrow("a2", 765, 119, 985, 119, {
      tone: "warn",
      text: "② miss → load",
      keys: drawIn(4),
    }),
    arrow("a3", 505, 150, 285, 150, {
      tone: "ok",
      text: "③ store with TTL",
      keys: drawIn(6),
    }),
    txt(
      "w",
      85,
      200,
      1110,
      "on write: update the database, then **delete** the cache entry",
      24,
      { tone: "warn", keys: enter(10) },
    ),
    chip(
      "del",
      85,
      260,
      "✗ don’t update it: two writers can leave the older value last",
      "bad",
      { size: 22, keys: enter(14) },
    ),
    chip(
      "l1",
      85,
      330,
      "🏎️ Caffeine: in-process, nanoseconds, one copy per pod",
      "ok",
      { size: 22, keys: enter(19) },
    ),
    chip("l2", 85, 390, "🌐 Redis: shared by every pod, about 1 ms", "ok", {
      size: 22,
      keys: enter(22),
    }),
    chip("bd", 85, 450, "📏 bound every cache by size and TTL", "info", {
      size: 22,
      keys: enter(26),
    }),
  ],
  [
    [0.3, "The default pattern is cache-aside."],
    [2, "The app asks the cache first."],
    [4, "On a miss, it loads from the database..."],
    [6, "and stores the result, with a TTL."],
    [10, "On a write, update the database, then delete the cache entry."],
    [
      14,
      "Don’t update it in place: two concurrent writers can leave the older value in the cache.",
    ],
    [
      19,
      "Caffeine is a local cache: nanoseconds, but a separate copy in each pod.",
    ],
    [
      22,
      "Redis is shared by every pod, at about a millisecond. Often you use both.",
    ],
    [
      26,
      "And bound every cache, by size and by TTL. An unbounded map is a memory leak.",
    ],
  ],
);

/* ---------- 3. stale after commit ---------- */
const EVICT = `@Transactional
public void updatePrice(UpdatePrice cmd) {
    products.updatePrice(cmd.id(), cmd.price());
    events.publishEvent(new ProductChanged(cmd.id()));
}

@TransactionalEventListener(phase = AFTER_COMMIT)
void evict(ProductChanged e) { cache.evict(e.id()); }`;
const TL: [string, Tone, number][] = [
  ["✍️ update price", "none", 4],
  ["🗑️ @CacheEvict runs", "warn", 6],
  ["👀 reader loads old row", "bad", 8],
  ["✅ COMMIT", "ok", 10],
];
const stale = scene(
  "evict-after-commit",
  "Stale prices: evict after the commit",
  33,
  [
    chip(
      "sym",
      85,
      64,
      "💸 a price changes, but the old one is served for an hour",
      "bad",
      { size: 22, keys: [...enter(0.5), ...exit(16)] },
    ),
    ...TL.map(([t, tone, a], i) =>
      box(`t${i}`, 85 + i * 280, 130, 260, 80, t, {
        tone,
        size: 22,
        keys: [...enter(a), ...exit(16)],
      }),
    ),
    ...[0, 1, 2].map((i) =>
      arrow(`ta${i}`, 345 + i * 280, 170, 365 + i * 280, 170, {
        tone: "spring",
        keys: [...drawIn(5 + i * 2), ...exit(16)],
      }),
    ),
    txt(
      "gap",
      85,
      235,
      1110,
      "the evict runs when the method returns, **before** the commit: the old row is cached again",
      22,
      { tone: "warn", keys: [...enter(12), ...exit(16)] },
    ),
    code("src", 85, 64, 1110, codeH(8, 18), EVICT, {
      size: 18,
      keys: [
        ...enter(16.5),
        at(17, { hl: 3 }),
        at(21, { hl: 6 }),
        at(26, { hl: -1 }),
      ],
    }),
    chip("ta", 85, 340, "✓ or: a transaction-aware cache manager", "ok", {
      size: 22,
      keys: enter(26),
    }),
    chip(
      "px",
      85,
      400,
      "⚠️ self-invocation bypasses @Cacheable: same proxy rule",
      "warn",
      { size: 22, keys: enter(29) },
    ),
  ],
  [
    [
      0.3,
      "A real case. A price is updated, but customers see the old price for an hour.",
    ],
    [4, "The method updates the row..."],
    [6, "and the cache evict runs when the method returns."],
    [
      8,
      "In that gap, another request misses the cache, reads the old row, and caches it again...",
    ],
    [10, "and only then does the transaction commit."],
    [12, "The evict happened before the commit."],
    [16.5, "The fix: publish an event inside the transaction..."],
    [21, "and evict in a listener that runs after commit."],
    [26, "Or use a transaction-aware cache manager."],
    [
      29,
      "And remember: calling a cached method from the same class skips the cache, just like transactions.",
    ],
  ],
);

/* ---------- 4. the stampede ---------- */
const FIXES: [string, string, number][] = [
  ["① @Cacheable(sync = true)", "one loader per key, per pod", 13],
  ["② TTL jitter: 50–70 min", "keys don’t expire together", 17],
  [
    "③ Caffeine 30 s in front of Redis",
    "the hottest keys never leave the pod",
    21,
  ],
  ["④ warm the top 1,000 before traffic", "after every deploy", 25],
];
const stampede = scene(
  "stampede",
  "The stampede that melted the database",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🔥 deploy flushes the cache → hundreds of misses → DB 5 ms → 2 s",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(30, { text: "✅ next deploy: database latency flat", tone: "ok" }),
        ],
      },
    ),
    ...Array.from({ length: 12 }, (_, i) =>
      chip(
        `m${i}`,
        85 + (i % 6) * 120,
        130 + Math.floor(i / 6) * 54,
        "miss",
        "bad",
        { w: 100, size: 20, keys: [...enter(3 + i * 0.15), ...exit(11)] },
      ),
    ),
    box("dbx", 840, 130, 355, 98, "🗄️ database", {
      sub: "all for the same key",
      tone: "bad",
      size: 26,
      keys: [...enter(5), ...exit(11)],
    }),
    ...FIXES.map(([t, sub, a], i) =>
      box(`f${i}`, 85, 130 + i * 92, 1110, 78, t, {
        sub,
        tone: "ok",
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "Then a second problem. A deploy flushes the cache."],
    [
      3,
      "At two thousand requests a second, hundreds of requests miss on the same hot products...",
    ],
    [
      5,
      "and all of them hit the database at once. Query latency goes from five milliseconds to two seconds.",
    ],
    [
      13,
      "Fix one: sync equals true on Cacheable, so only one caller per key loads it, and the rest wait.",
    ],
    [17, "Two: jitter the TTL, so keys don’t all expire together."],
    [
      21,
      "Three: a small local Caffeine cache in front of Redis, for the hottest products.",
    ],
    [
      25,
      "Four: warm the top thousand products after a deploy, before taking traffic.",
    ],
    [30, "On the next deploy, database latency stayed flat."],
  ],
);

/* ---------- 5. Redis beyond key-value ---------- */
const STRUCT: [string, string][] = [
  ["🔢 INCR + EXPIRE", "counters, rate limits"],
  ["🗂️ hash", "objects, sessions"],
  ["🏆 sorted set", "leaderboards, windows"],
  ["🌊 stream", "queues with consumer groups"],
];
const redis = scene(
  "redis",
  "Redis beyond a cache, and its locks",
  30,
  [
    ...STRUCT.map(([t, sub], i) =>
      box(`r${i}`, 85 + i * 280, 64, 260, 96, t, {
        sub,
        tone: "info",
        size: 22,
        keys: enter(0.5 + i * 0.8),
      }),
    ),
    chip(
      "one",
      85,
      190,
      "🧵 one thread runs commands: avoid KEYS * and huge values · use SCAN",
      "warn",
      { size: 22, keys: enter(6) },
    ),
    chip(
      "rep",
      85,
      250,
      "↔️ replication is async: a failover can lose acknowledged writes",
      "warn",
      { size: 22, keys: enter(11) },
    ),
    box("lock", 85, 320, 1110, 80, "🔒 SET lock NX PX 30000", {
      sub: "a GC pause past the TTL → two holders",
      tone: "bad",
      size: 24,
      keys: enter(16),
    }),
    chip(
      "fence",
      85,
      425,
      "✓ correctness? fencing tokens, a DB constraint, or no lock at all",
      "ok",
      { size: 22, keys: enter(22) },
    ),
    line("shed", 500, "ShedLock for “run this job on one node” is fine", 20, {
      tone: "ghost",
      keys: enter(26),
    }),
  ],
  [
    [
      0.3,
      "Redis is more than a key-value cache: counters and rate limits, hashes for sessions, sorted sets for leaderboards, and streams for queues.",
    ],
    [
      6,
      "It runs commands on one thread, so avoid KEYS star and huge values. Use SCAN.",
    ],
    [
      11,
      "Replication is asynchronous, so a failover can lose writes that were already acknowledged.",
    ],
    [
      16,
      "Which matters for locks. A Redis lock with a TTL breaks if a GC pause outlasts the TTL: now two processes hold it.",
    ],
    [
      22,
      "If correctness matters, use fencing tokens, a database constraint, or design so you don’t need a lock.",
    ],
    [26, "For “run this scheduled job on one node”, ShedLock is fine."],
  ],
);

const recap = recapScene([
  [
    "🥪  Cache-aside + TTL; delete on write, don’t update",
    "Cache-aside with a TTL. Delete on write, don’t update.",
  ],
  ["✅  Evict after commit", "Evict after commit."],
  ["📏  Bound every cache by size and TTL", "Bound every cache."],
  [
    "🔥  Stampedes: sync = true, jitter, L1, warm-up",
    "Stop stampedes with single-flight, jitter and warm-up.",
  ],
  [
    "🏎️  Caffeine per pod, Redis shared: often both",
    "Caffeine per pod, Redis shared. Often both.",
  ],
  [
    "🔒  Redis locks aren’t safe for correctness alone",
    "And Redis locks alone aren’t safe for correctness.",
  ],
]);

const outro = outroScene({
  lab: "Cache stampede lab",
  blurb: "expire a hot key and stop the herd",
  said: "Now try it yourself: open the cache stampede lab on The Java Loom, expire a hot key, and stop the herd.",
});

const spec: ExplainerSpec = {
  slug: "caching-redis",
  title: "Caching & Redis",
  subtitle: "The hard part is staleness and misses",
  scenes: [intro, shop, aside, stale, stampede, redis, recap, outro],
};

export default spec;
