import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, move, outroScene, panel, recapScene, row, scene, txt } from '../kit';
import type { Actor, Tone } from '../kit';

/*
 * Collections internals, explained from zero.
 * HashMap as a cloakroom: hash → index → bucket, collisions, resize at 75%, treeification;
 * then ArrayList vs LinkedList, fail-fast iterators, immutable vs view, and the bad-hashCode incident.
 * (ConcurrentHashMap has its own video, so it is only mentioned here.)
 */

const intro = introScene({
  title: 'Collections\n**Internals**',
  subtitle: 'What HashMap really does, and why ArrayList usually wins',
  emoji: '🧥 🪝 🌳 📋 💥',
  say: [
    [0.3, 'Java collections internals, explained from zero.'],
    [3, 'What a HashMap does on every put, when it resizes, why buckets turn into trees, and why ArrayList beats LinkedList.'],
  ],
});

/* ---------- 1. put: hash → index → bucket ---------- */
const HASH = ['int h = key.hashCode();', 'h = h ^ (h >>> 16);       // mix the high bits into the low ones', 'int i = (n - 1) & h;       // n is a power of two: 16, 32, 64…'].join('\n');
const hooks = row('b', 8, { y: 290, w: 130, h: 150, gap: 10, appear: 0.6, label: (i) => `${i}` });
const put = scene(
  'put',
  'What put() does',
  30,
  [
    code('hash', 85, 60, 1110, codeH(3, 22), HASH, { size: 22, keys: [...enter(3.5), at(4, { hl: 0 }), at(6.5, { hl: 1 }), at(10, { hl: 2 }), at(16, { hl: -1 })] }),
    ...hooks.actors,
    chip('k1', 85, 225, '🧥 "alice"', 'b', { w: 120, keys: [...enter(1), at(13, { badge: 'i = 5' }), ...move(17, hooks.chipX(5, 120), hooks.chipY(0)), at(17.8, { badge: '' })] }),
    chip('k2', 85, 225, '🧥 "bob"', 'c', { w: 120, keys: [...enter(21.5), ...move(22, hooks.chipX(5, 120), hooks.chipY(1)), at(23.5, { badge: 'equals?' })] }),
    txt('coll', 85, 520, 1110, 'same bucket = a **collision**: entries hang one behind the other', 24, { tone: 'warn', keys: enter(23) }),
  ],
  [
    [0.3, 'A HashMap is a cloakroom with numbered hooks: an array of buckets.'],
    [4, 'On put, it first takes the key’s hashCode, and mixes the high bits into the low ones.'],
    [10, 'Then it masks that with the table size minus one. The size is always a power of two, so the mask is a cheap modulo. That’s the bucket.'],
    [17, 'An empty bucket? The entry goes straight in: one array write.'],
    [22, 'Another key on the same hook is a **collision**. Entries hang one behind the other, and a lookup checks each one with `equals`.'],
  ],
);

/* ---------- 2. resize ---------- */
const top = row('t', 8, { y: 80, w: 130, h: 90, gap: 10, appear: 0.4, label: (i) => `${i}` });
const big = row('n', 16, { y: 330, w: 64, h: 70, gap: 6, appear: 11.5, label: (i) => `${i}` });
const ENTRIES: [string, number, number, number][] = [
  // letter, old index, new index, appear time
  ['A', 1, 1, 1],
  ['B', 2, 10, 1.4],
  ['C', 4, 4, 1.8],
  ['D', 5, 13, 2.2],
  ['E', 6, 6, 2.6],
  ['F', 7, 15, 3],
  ['G', 3, 3, 7.5],
];
const resize = scene(
  'resize',
  'Doubling at 75% full',
  28,
  [
    ...top.actors,
    ...big.actors,
    ...ENTRIES.map(([k, from, to, t], i): Actor =>
      chip(`e${k}`, top.chipX(from, 50), 103, k, k === 'G' ? 'warn' : 'b', {
        w: 50,
        keys: [...enter(t), ...move(13 + i * 0.25, big.chipX(to, 50), 343), ...(to !== from ? [at(13.8 + i * 0.25, { badge: '+8' })] : [])],
      }),
    ),
    txt('cnt', 85, 220, 1110, 'size 6 · threshold = 8 × 0.75 = 6', 26, {
      keys: [...enter(1), at(7.5, { text: 'size **7** > 6 → **resize** to 16 buckets', tone: 'warn' as Tone })],
    }),
    line('pre', 500, '`HashMap.newHashMap(10_000)` · pre-size it, skip the resizes', 24, { tone: 'ok', keys: enter(20) }),
  ],
  [
    [0.3, 'A table can’t fill up forever. When the size passes capacity times 0.75, the **load factor**, it doubles.'],
    [7, 'Eight buckets times 0.75 is six. The seventh entry triggers a resize to sixteen.'],
    [12, 'No rehashing needed. One extra bit of each hash decides: the entry either stays at index i, or moves to i plus the old capacity.'],
    [20, 'Each resize touches every entry. If you know the size up front, pre-size the map with `HashMap.newHashMap`.'],
  ],
);

/* ---------- 3. treeification ---------- */
const TREE: [number, number][] = [
  [790, 105],
  [620, 190],
  [960, 190],
  [535, 275],
  [705, 275],
  [875, 275],
  [1045, 275],
  [490, 360],
];
const EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
  [2, 6],
  [3, 7],
];
const NODE_W = 70;
const treeify = scene(
  'treeify',
  'When a bucket turns into a tree',
  28,
  [
    panel('list', 90, 60, 260, 430, '🪝 bucket 5 · a list', 'b', { keys: [...enter(0.3), ...exit(6.5)] }),
    panel('tree', 420, 60, 770, 430, '🌳 bucket 5 · a red-black tree', 'ok', { keys: enter(5.5) }),
    ...TREE.map(([x, y], i) =>
      chip(`n${i}`, 185, 110 + i * 46, `k${i + 1}`, i === 7 ? 'warn' : 'b', {
        w: NODE_W,
        keys: [...enter(0.6 + i * 0.4), ...move(6 + i * 0.08, x, y, 0.9)],
      }),
    ),
    ...EDGES.map(([a, b], i) => {
      const [ax, ay] = TREE[a];
      const [bx, by] = TREE[b];
      return arrow(`ed${i}`, ax + NODE_W / 2, ay + 44, bx + NODE_W / 2, by, { tone: 'ghost', keys: drawIn(7.5 + i * 0.1) });
    }),
    txt('cnt', 440, 430, 730, 'O(n) scan → **O(log n)**', 26, { tone: 'ok', keys: enter(9) }),
    line('rule', 515, '8+ entries in one bucket **and** 64+ buckets · back to a list at 6', 24, { tone: 'warn', keys: [...enter(13)] }),
  ],
  [
    [0.3, 'Collisions are normal, and short chains are cheap. But what if one bucket gets crowded?'],
    [5, 'Once a bucket holds **eight** entries, Java turns it into a red-black **tree**. A lookup goes from a list scan to log n.'],
    [13, 'Only if the table already has 64 buckets or more. A smaller table just resizes instead, which usually splits the chain.'],
    [20, 'It’s a defence against bad hashCodes, and against attackers who send keys that all collide. Shrink back to six, and it becomes a list again.'],
  ],
);

/* ---------- 4. ArrayList vs LinkedList ---------- */
const arr = row('a', 12, {
  y: 110,
  w: 90,
  h: 64,
  gap: 2,
  tone: (i) => (i < 8 ? 'b' : 'ghost'),
  title: (i) => (i < 8 ? `${(i + 1) * 10}` : ''),
  keys: (i) => (i < 8 ? [...enter(0.5 + i * 0.06)] : [{ t: 0, o: 0 }, { t: 11, o: 0 }, { t: 11.4 + (i - 8) * 0.08, o: 1 }]),
});
const LNODES: [number, number][] = [
  [90, 340],
  [380, 440],
  [640, 330],
  [890, 450],
  [1090, 350],
];
const lists = scene(
  'array-vs-linked',
  'ArrayList vs LinkedList',
  33,
  [
    txt('ah', 85, 64, 600, '📋 **ArrayList** · one contiguous array', 24, { align: 'left', keys: enter(0.3) }),
    ...arr.actors,
    chip('cache', 85, 190, '⚡ one cache line pulls in the neighbours', 'ok', { keys: enter(5) }),
    chip('grow', 700, 190, '📈 full → grow by 50% and copy', 'warn', { keys: enter(11) }),
    txt('lh', 85, 282, 700, '🔗 **LinkedList** · nodes scattered around the heap', 24, { align: 'left', keys: enter(17) }),
    ...LNODES.map(([x, y], i) =>
      box(`l${i}`, x, y, 110, 56, `${(i + 1) * 10}`, {
        tone: 'c',
        size: 22,
        keys: [...enter(17.3 + i * 0.15), at(20 + i * 0.6, { glow: true }), at(20.6 + i * 0.6, { glow: false })],
      }),
    ),
    ...LNODES.slice(1).map(([x, y], i) => {
      const [px, py] = LNODES[i];
      return arrow(`la${i}`, px + 110, py + 28, x, y + 28, { tone: 'c', keys: drawIn(17.8 + i * 0.15) });
    }),
    line('rule', 530, 'default: **ArrayList**, and **ArrayDeque** for queues and stacks', 24, { tone: 'ok', keys: enter(25) }),
  ],
  [
    [0.3, 'Lists. An ArrayList keeps its elements side by side, in one array.'],
    [5, 'The CPU loves that: reading one element pulls its neighbours into the cache. Get by index is O(1).'],
    [11, 'When the array is full, it grows by half and copies everything over. Spread across all the adds, that’s still O(1) each.'],
    [17, 'A LinkedList scatters its nodes around the heap, each with extra pointers. Every step is a pointer chase, and often a cache miss.'],
    [25, 'So even inserting in the middle is usually faster with an ArrayList. Default to ArrayList, and to ArrayDeque for queues and stacks.'],
  ],
);

/* ---------- 5. fail-fast iterators & immutability ---------- */
const LOOP = [
  'for (String id : ids) {',
  '    if (id.isBlank()) ids.remove(id);   // 💥 ConcurrentModificationException',
  '}',
  '',
  'ids.removeIf(String::isBlank);          // ✅ safe',
].join('\n');
const iter = scene(
  'fail-fast',
  'Fail-fast iterators',
  30,
  [
    code('loop', 85, 60, 1110, codeH(5, 22), LOOP, { size: 22, keys: [...enter(0.3), at(1, { hl: 1 }), at(11, { hl: 4 }), at(17, { hl: -1 })] }),
    chip('mod', 85, 270, '🔢 modCount 41 → 42', 'warn', { keys: enter(4) }),
    chip('chk', 420, 270, '🔍 iterator expected 41 → throw', 'bad', { keys: enter(6.5) }),
    box('of', 85, 370, 540, 120, '🧊 `List.of(…)`', { sub: 'truly unmodifiable · rejects null', tone: 'ok', size: 26, keys: enter(18) }),
    box('view', 655, 370, 540, 120, '🪟 `Collections.unmodifiableList(list)`', { sub: 'a read-only view · the original can still change', tone: 'warn', size: 24, keys: enter(22) }),
  ],
  [
    [0.3, 'Change an ArrayList or a HashMap while you’re looping over it, and the iterator notices.'],
    [4, 'Each collection counts its structural changes. The iterator checks that count on every step, and throws `ConcurrentModificationException`.'],
    [11, 'Use `removeIf`, or the iterator’s own remove. Concurrent collections never throw; they iterate over a weakly consistent view instead.'],
    [18, 'And immutability: `List.of` is truly unmodifiable, and rejects nulls.'],
    [22, '`Collections.unmodifiableList` is only a read-only view. Change the original list, and the view changes too.'],
  ],
);

/* ---------- 6. the incident ---------- */
const BAD_KEY = ['class PermissionKey {', '    String userId; String resource;', '    public int hashCode() { return resource.length(); }   // ← the bug', '}'].join('\n');
const slots = row('s', 8, { y: 500, w: 130, h: 50, gap: 10, appear: 12.5 });
const PILES = [0, 1, 6, 0, 0, 7, 1, 0];
const incident = scene(
  'bad-hashcode',
  'The cache that ate the CPU',
  34,
  [
    chip('cpu', 85, 64, '🔥 CPU inside HashMap.get · 60%', 'bad', {
      w: 440,
      keys: [...enter(0.5), at(30, { text: '✅ CPU in lookups · under 2%', tone: 'ok' })],
    }),
    chip('caf', 600, 64, '🧊 bounded Caffeine cache', 'ok', { keys: enter(27) }),
    code('key', 85, 124, 1110, codeH(4, 20), BAD_KEY, {
      size: 20,
      keys: [...enter(5.5), at(6, { hl: 2 }), at(21, { text: 'record PermissionKey(String userId, String resource) {}\n\n// equals + hashCode from both fields, and immutable', hl: 0, tone: 'ok' })],
    }),
    ...slots.actors,
    ...PILES.map((p, i) => {
      const hBad = p * 30;
      return box(`p${i}`, slots.x(i) + 15, 500 - hBad, 100, hBad, p > 2 ? '~10,000' : '', {
        tone: 'bad',
        size: 20,
        keys: [
          { t: 0, o: 0, h: 0, y: 500 },
          { t: 13, o: 0, h: 0, y: 500 },
          { t: 13.2, o: 1 },
          { t: 14.5, from: 13, h: hBad, y: 500 - hBad, e: 'out' },
          at(21.5, { tone: 'ok', text: '' }),
          { t: 23, from: 21.5, h: 40, y: 460, e: 'io' },
        ],
      });
    }),
  ],
  [
    [0.3, 'A real incident. A permissions service gets slower every week, and sixty percent of its CPU is inside HashMap.get.'],
    [6, 'The key’s hashCode only used the length of the resource name. Two hundred thousand keys shared about twenty hash values.'],
    [13, 'So thousands of entries piled into the same few buckets. Even as trees, the keys weren’t Comparable and shared a hash, so lookups searched almost everything.'],
    [21, 'The fix: make the key a **record**. It generates equals and hashCode from both fields, and it’s immutable.'],
    [27, 'And the map grew forever, so it became a bounded Caffeine cache. CPU in lookups fell from sixty percent to under two.'],
  ],
);

const recap = recapScene([
  ['🪝  bucket = (n − 1) & spread(hashCode)', 'The bucket is the spread hash, masked by the table size minus one.'],
  ['📏  Doubles past 75% full: pre-size when you know the count', 'It doubles past seventy-five percent full, so pre-size it when you know the count.'],
  ['🌳  8+ in a bucket (table ≥ 64) → a red-black tree', 'Eight or more entries in a bucket, in a table of at least sixty-four, become a tree.'],
  ['📋  ArrayList beats LinkedList: memory locality', 'ArrayList beats LinkedList, thanks to memory locality.'],
  ['💥  Don’t modify while iterating: use removeIf', 'Don’t modify a collection while you iterate it. Use removeIf.'],
  ['🔑  Keys: immutable, with good equals and hashCode: records', 'Keys must be immutable, with good equals and hashCode. Records do both.'],
]);

const outro = outroScene({
  lab: 'HashMap playground',
  blurb: 'put keys, force collisions, watch it resize and treeify',
  said: 'Now try it yourself: open the HashMap playground on The Java Loom, force some collisions, and watch it resize and treeify.',
});

const spec: ExplainerSpec = {
  slug: 'collections-internals',
  title: 'Collections Internals',
  subtitle: 'What HashMap really does, and why ArrayList usually wins',
  scenes: [intro, put, resize, treeify, lists, iter, incident, recap, outro],
};

export default spec;
