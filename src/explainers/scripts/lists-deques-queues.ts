import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, move, outroScene, recapScene, row, scene, txt } from '../kit';
import type { Actor, Tone } from '../kit';

/*
 * Lists, deques and priority queues, explained from zero.
 * Bookshelf (ArrayList), treasure hunt (LinkedList), round table (ArrayDeque) and tournament
 * bracket (PriorityQueue), then top-K and the O(n²) export incident from the lesson.
 */

const intro = introScene({
  title: 'Lists, Deques\n& **Queues**',
  subtitle: 'Bookshelves, treasure hunts, round tables and tournaments',
  emoji: '📚 🗺️ 🔄 🏆 🐢',
  say: [
    [0.3, 'Lists, deques and priority queues, explained from zero.'],
    [3, 'Four structures, four pictures, and one export job that took forty minutes for no reason.'],
  ],
});

/* ---------- 1. ArrayList ---------- */
const shelf = row('s', 10, { y: 140, w: 100, h: 80, gap: 8, appear: 0.5, label: (i) => `${i}` });
const BOOKS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const arrayList = scene(
  'arraylist',
  'ArrayList: a bookshelf',
  31,
  [
    txt('h', 104, 70, 900, '📚 **ArrayList** · an `Object[]` with spare room', 24, { align: 'left', keys: enter(0.3) }),
    ...shelf.actors,
    ...BOOKS.map((b, i) =>
      chip(`b${i}`, shelf.chipX(i, 60), 158, b, 'b', {
        w: 60,
        keys: [...enter(0.8 + i * 0.1), ...(i === 4 ? [at(6, { glow: true, badge: 'get(4)' }), at(10.5, { glow: false, badge: '' })] : []), ...move(11.5 + (6 - i) * 0.15, shelf.chipX(i + 1, 60), 158, 0.5)],
      }),
    ),
    chip('z', shelf.chipX(0, 60), 158, 'Z', 'warn', { w: 60, keys: [{ t: 0, o: 0 }, { t: 12.6, o: 0, y: 100 }, { t: 13.2, o: 1, y: 158, e: 'out' }] }),
    txt('size', 104, 268, 1072, 'size 7 · capacity 10', 26, { keys: [...enter(1.5), at(13, { text: '`add(0, Z)` shifts every book: **O(n)** · size 8' })] }),
    chip('grow', 104, 340, '📦 full → a 50% bigger array, everything copied', 'warn', { keys: enter(19) }),
    line('pre', 450, 'pre-size it: `new ArrayList<>(rows.size())`', 26, { tone: 'ok', keys: enter(24) }),
  ],
  [
    [0.3, 'An ArrayList is a bookshelf: an array with spare room. Size is how many books, capacity is how many slots.'],
    [6, 'Book number four is exactly four slots from the left. Get and set are O(1).'],
    [11, 'But add at the front, and every book shifts one slot to the right. That’s O(n), even if one fast `System.arraycopy` does it.'],
    [19, 'When the shelf is full, it gets one 50% bigger and moves everything. That’s rare, so adding at the end is still O(1) on average.'],
    [24, 'And if you know the count up front, pre-size it and skip the copies.'],
  ],
);

/* ---------- 2. LinkedList ---------- */
const CLUES: [number, number][] = [
  [90, 110],
  [400, 200],
  [700, 100],
  [980, 210],
];
const linked = scene(
  'linkedlist',
  'LinkedList: a treasure hunt',
  28,
  [
    ...CLUES.map(([x, y], i) =>
      box(`n${i}`, x, y, 200, 70, `node ${i}`, {
        tone: 'c',
        size: 22,
        sub: 'item · next · prev',
        keys: [...enter(0.5 + i * 0.3), at(6 + i * 1.2, { glow: true }), at(6.9 + i * 1.2, { glow: i === 3 }), ...(i === 3 ? [at(9.6, { badge: 'get(3)' })] : [])],
      }),
    ),
    ...CLUES.slice(1).map(([x, y], i) => {
      const [px, py] = CLUES[i];
      return arrow(`a${i}`, px + 200, py + 35, x, y + 35, { tone: 'c', keys: drawIn(1 + i * 0.3) });
    }),
    chip('miss', 400, 320, '🎯 3 hops, each one a likely cache miss', 'bad', { keys: enter(10) }),
    txt('al', 85, 412, 200, 'ArrayList', 22, { align: 'left', keys: enter(14) }),
    box('ab', 300, 400, 80, 50, '4 B', { tone: 'b', size: 20, keys: enter(14.3) }),
    txt('ll', 85, 482, 200, 'LinkedList', 22, { align: 'left', keys: enter(15) }),
    box('lb', 300, 470, 480, 50, '24 B · header 12 + item + next + prev', { tone: 'c', size: 20, keys: enter(15.3) }),
    txt('per', 820, 470, 380, 'per element', 20, { tone: 'ghost', align: 'left', keys: enter(16) }),
  ],
  [
    [0.3, 'A LinkedList is a treasure hunt. Each node holds your item, plus pointers to the next and the previous clue.'],
    [6, 'To reach element three, you follow the clues from the start, one by one. Each clue is somewhere random in memory, so the cache can’t help.'],
    [14, 'And each element costs a whole 24-byte node, against a 4-byte slot in an ArrayList: six times the overhead, and more objects for the GC to trace.'],
    [22, 'Insert is O(1) only if you’re already standing at the spot. `add(i, x)` has to walk there first.'],
  ],
);

/* ---------- 3. ArrayDeque ---------- */
const ring = row('r', 8, { y: 200, w: 120, h: 90, gap: 10, appear: 0.5, label: (i) => `${i}` });
const ringChip = (id: string, slot: number, text: string, keys: Actor['keys'] = []) => chip(id, ring.chipX(slot, 70), 223, text, 'b', { w: 70, keys });
const marker = (id: string, text: string, tone: Tone, slots: [number, number][]) =>
  chip(id, ring.chipX(slots[0][1], 110), 330, text, tone, {
    w: 110,
    keys: [...enter(slots[0][0]), ...slots.slice(1).flatMap(([t, s]) => move(t, ring.chipX(s, 110), 330, 0.5))],
  });
const deque = scene(
  'arraydeque',
  'ArrayDeque: a round table',
  30,
  [
    ...ring.actors,
    ringChip('qa', 2, 'a', [...enter(1), at(8.5, { strike: true }), ...exit(9.2)]),
    ringChip('qb', 3, 'b', enter(1.2)),
    ringChip('qc', 4, 'c', enter(1.4)),
    ringChip('qd', 5, 'd', enter(1.6)),
    ringChip('qe', 6, 'e', enter(6.3)),
    ringChip('qf', 7, 'f', enter(13.3)),
    ringChip('qg', 0, 'g', enter(15)),
    marker('head', '▲ head', 'ok', [
      [1.8, 2],
      [9.3, 3],
    ]),
    marker('tail', '▲ tail', 'warn', [
      [1.8, 6],
      [6.5, 7],
      [13.6, 0],
      [15.3, 1],
    ]),
    arrow('wrap', ring.x(7) + 60, 170, ring.x(0) + 60, 170, { tone: 'warn', text: 'the tail wraps around', keys: drawIn(13.6, 1) }),
    code('use', 125, 410, 1030, codeH(1, 22), 'Deque<Task> q = new ArrayDeque<>();   q.offer(t);   q.poll();   // or push / pop', { size: 22, keys: enter(20) }),
    line('rules', 510, 'no `null` elements · not thread-safe', 24, { tone: 'warn', keys: enter(24) }),
  ],
  [
    [0.3, 'For stacks and queues, use ArrayDeque. It’s a round table: a circular array with a head and a tail.'],
    [6, '**Offer** writes at the tail. **Poll** reads at the head. Nobody shuffles seats; only the two indices move.'],
    [13, 'When the tail reaches the end of the array, it wraps around to the start. All four end operations are O(1).'],
    [20, 'It beats LinkedList as a queue, and the old Stack class as a stack.'],
    [24, 'Two rules: no nulls, because null is how poll says the queue is empty. And it’s not thread-safe.'],
  ],
);

/* ---------- 4. PriorityQueue ---------- */
const POS: [number, number][] = [
  [600, 70],
  [410, 165],
  [790, 165],
  [320, 260],
  [500, 260],
  [700, 260],
];
const P = (i: number) => POS[i];
const HEAP_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
];
const NW = 80;
const node = (v: string, idx: number, tone: Tone, keys: Actor['keys']) => chip(`v${v}`, P(idx)[0], P(idx)[1], v, tone, { w: NW, keys });
const arrSlots = row('x', 6, {
  y: 380,
  w: 90,
  h: 60,
  gap: 10,
  appear: 1,
  label: (i) => `[${i}]`,
  title: (i) => ['5', '8', '9', '12', '10', ''][i],
  tone: 'b',
  keys: (i) =>
    i === 5 ? [at(6, { text: '3', tone: 'warn' as Tone }), at(11, { text: '9', tone: 'b' as Tone })] : i === 2 ? [at(11, { text: '3', tone: 'warn' as Tone }), at(16, { text: '5', tone: 'b' as Tone })] : i === 0 ? [at(16, { text: '3', tone: 'warn' as Tone })] : [],
});
const pq = scene(
  'priorityqueue',
  'PriorityQueue: a tournament',
  33,
  [
    ...HEAP_EDGES.map(([a, b], i) => arrow(`he${i}`, P(a)[0] + NW / 2, P(a)[1] + 44, P(b)[0] + NW / 2, P(b)[1], { tone: 'ghost', keys: drawIn(i === 4 ? 6 : 0.6 + i * 0.1) })),
    node('5', 0, 'b', [...enter(0.4), ...move(16, P(2)[0], P(2)[1], 0.7)]),
    node('8', 1, 'b', enter(0.5)),
    node('9', 2, 'b', [...enter(0.6), ...move(11, P(5)[0], P(5)[1], 0.7)]),
    node('12', 3, 'b', enter(0.7)),
    node('10', 4, 'b', enter(0.8)),
    node('3', 5, 'warn', [...enter(6), at(11, { badge: '3 < 9' }), ...move(11, P(2)[0], P(2)[1], 0.7), at(16, { badge: '3 < 5' }), ...move(16, P(0)[0], P(0)[1], 0.7), at(17.5, { badge: 'top', glow: true })]),
    ...arrSlots.actors,
    txt('kids', 960, 120, 280, 'children of **i**:\n2i + 1 and 2i + 2', 22, { align: 'left', tone: 'ghost', keys: enter(1.5) }),
    txt('cost', 960, 230, 280, 'offer, poll: **O(log n)**\npeek: **O(1)**', 22, { align: 'left', keys: enter(21) }),
    line('trap', 510, 'iterating a PriorityQueue is **not** sorted: it walks the array', 24, { tone: 'warn', keys: enter(26) }),
  ],
  [
    [0.3, 'A PriorityQueue is a tournament bracket, stored in an array. The smallest item always sits on top.'],
    [6, 'Offer three. It goes into the next free slot at the end: index five.'],
    [11, 'Smaller than its parent, nine? Swap. That’s a **sift up**.'],
    [16, 'Smaller than five? Swap again. Three reaches the top, after at most log n swaps.'],
    [21, 'Poll takes the top, moves the last element up, and sifts it down. Also log n. Peek is O(1).'],
    [26, 'One trap: iterating a PriorityQueue isn’t sorted. It just walks the array. For order, poll repeatedly.'],
  ],
);

/* ---------- 5. top-K ---------- */
const TOPK = [
  'PriorityQueue<Trade> top = new PriorityQueue<>(comparingLong(Trade::amount));',
  'for (Trade t : trades) {',
  '    top.offer(t);',
  '    if (top.size() > 10) top.poll();     // drop the smallest of the 11',
  '}',
].join('\n');
const kept = row('k', 10, {
  y: 330,
  w: 100,
  h: 60,
  gap: 8,
  appear: 8,
  tone: 'ok',
  title: (i) => `${[41, 52, 57, 60, 66, 70, 73, 80, 88, 95][i]}`,
  keys: (i) => (i === 0 ? [at(11, { strike: true, tone: 'bad' as Tone, badge: 'smallest' }), at(12.4, { strike: false, text: '87', tone: 'ok' as Tone, badge: '' })] : []),
});
const topK = scene(
  'top-k',
  'Top 10 of 100 million',
  25,
  [
    code('src', 85, 60, 1110, codeH(5, 20), TOPK, { size: 20, keys: [...enter(3.5), at(4, { hl: 0 }), at(7, { hl: 2 }), at(10.5, { hl: 3 }), at(15, { hl: -1 })] }),
    txt('heap', 85, 290, 600, 'the heap: the 10 largest so far', 20, { align: 'left', tone: 'ghost', keys: enter(8) }),
    ...kept.actors,
    chip('new', 1000, 270, '➕ 87', 'warn', { keys: [...enter(9.5), ...exit(12.4)] }),
    chip('t1', 300, 470, '⏱️ O(n log k) time', 'info', { keys: enter(17) }),
    chip('t2', 640, 470, '🧠 O(k) memory', 'info', { keys: enter(18) }),
  ],
  [
    [0.3, 'A classic interview question: find the ten largest values out of a hundred million.'],
    [4, 'Don’t sort them all. Keep a min-heap of size ten, ordered by amount.'],
    [7, 'Offer each value. If the heap grows past ten, poll: that drops the smallest of the eleven.'],
    [12.5, 'So the heap always holds the ten largest seen so far, and its top is the one to beat.'],
    [17, 'Time, n log k. Memory, just ten items.'],
  ],
);

/* ---------- 6. the O(n²) export ---------- */
const BAD = ['for (int i = 0; i < orders.size(); i++) {', '    if (orders.get(i).isTest()) orders.remove(i--);   // shifts the tail every time', '}'].join('\n');
const lane = row('o', 10, { y: 300, w: 100, h: 64, gap: 8, appear: 11.5 });
// [label, original index, index after the first remove, index after removeIf (-1 = removed)]
const ORDERS: [string, number, number, number][] = [
  ['o', 0, 0, 0],
  ['o', 1, 1, 1],
  ['T', 2, -1, -1],
  ['o', 3, 2, 2],
  ['o', 4, 3, 3],
  ['T', 5, 4, -1],
  ['o', 6, 5, 4],
  ['o', 7, 6, 5],
  ['o', 8, 7, 6],
  ['T', 9, 8, -1],
];
const ox = (i: number) => lane.chipX(i, 60);
const exportScene = scene(
  'quadratic-export',
  'The forty-minute export',
  34,
  [
    chip('time', 85, 64, '🐢 export · 40 min of CPU', 'bad', { w: 420, keys: [...enter(0.5), at(30, { text: '⚡ filtering · 0.3 s', tone: 'ok' })] }),
    chip('prof', 560, 64, '🔬 85% in System.arraycopy', 'warn', { keys: enter(7) }),
    code('src', 85, 124, 1110, codeH(3, 20), BAD, {
      size: 20,
      keys: [...enter(7.5), at(8, { hl: 1 }), at(26, { text: 'orders.removeIf(Order::isTest);     // one pass: each survivor moves once', hl: 0, tone: 'ok' })],
    }),
    ...lane.actors,
    ...ORDERS.map(([l, i0, i1, i2], k): Actor => {
      const keys: Actor['keys'] = [...enter(11.7 + k * 0.05)];
      if (i1 === -1) keys.push(at(12.5, { strike: true }), ...exit(13.2));
      else if (i1 !== i0) keys.push(...move(13.3 + (k - 3) * 0.12, ox(i1), 310, 0.4));
      if (i1 !== -1 && i2 === -1) keys.push(at(26.3, { strike: true }), ...exit(27));
      else if (i1 !== -1 && i2 !== i1) keys.push(...move(27, ox(i2), 310, 0.6));
      return chip(`c${k}`, ox(i0), 310, l, l === 'T' ? 'bad' : 'b', { w: 60, keys });
    }),
    chip('sq', 85, 400, '🔁 each remove shifts the tail: ~n²/2 moves', 'bad', { keys: [...enter(14.5)] }),
    chip('ll', 85, 460, '🔗 LinkedList? get(i) is O(n): still n²', 'bad', { keys: enter(19) }),
  ],
  [
    [0.3, 'A real incident. A nightly export of four hundred thousand orders spends forty minutes on CPU, before writing a single byte.'],
    [7, 'The profiler says 85 percent of that is `System.arraycopy`, called from `ArrayList.remove`.'],
    [12, 'Removing by index inside a loop shifts the whole tail, every time. Thousands of removals, times thousands of shifts: quadratic.'],
    [19, 'Someone had already tried LinkedList, since removal is O(1). But `get(i)` became O(n), so the loop stayed quadratic, with cache misses on top.'],
    [26, 'The fix: one call to `removeIf`. It compacts the survivors in a single pass. Forty minutes became 0.3 seconds.'],
  ],
);

const recap = recapScene([
  ['📚  ArrayList: O(1) get, grows 1.5×, pre-size it', 'ArrayList: O(1) get, it grows by half when full, so pre-size it.'],
  ['🗺️  LinkedList: O(n) get, 24 bytes a node: rarely right', 'LinkedList: O(n) get, and 24 bytes a node. Rarely the right choice.'],
  ['🔄  ArrayDeque: a ring buffer, your default stack and queue', 'ArrayDeque is a ring buffer, and your default stack and queue.'],
  ['🏆  PriorityQueue: a heap; log n offer and poll; not sorted', 'PriorityQueue is a heap: log n offer and poll, and its iteration isn’t sorted.'],
  ['🔝  Top-K: a min-heap of size K', 'For top K, keep a min-heap of size K.'],
  ['🐢  remove(i) in a loop is O(n²): use removeIf', 'Removing by index in a loop is quadratic. Use removeIf.'],
]);

const outro = outroScene({
  lab: 'Lists & queues lab',
  blurb: 'grow, walk, wrap and sift each structure',
  said: 'Now try it yourself: open the lists and queues lab on The Java Loom, and grow, walk, wrap and sift each structure.',
});

const spec: ExplainerSpec = {
  slug: 'lists-deques-queues',
  title: 'Lists, Deques & Priority Queues',
  subtitle: 'Bookshelves, treasure hunts, round tables and tournaments',
  scenes: [intro, arrayList, linked, deque, pq, topK, exportScene, recap, outro],
};

export default spec;
