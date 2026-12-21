import type { ExplainerSpec } from '../engine';
import { arrow, at, bar, box, chip, code, codeH, drawIn, enter, exit, introScene, lane, line, move, outroScene, recapScene, row, scene, stack, txt } from '../kit';
import type { Actor } from '../kit';

/*
 * Concurrent collections, explained from zero.
 * The shared-whiteboard analogy (one marker, a marker per column, photocopy and swap, an in-tray),
 * the get-then-put race, hot keys and LongAdder, copy-on-write, blocking queues and back-pressure,
 * the three iterator contracts, and the gateway-metrics incident from the lesson.
 */

const intro = introScene({
  title: 'Concurrent\n**Collections**',
  subtitle: 'Four ways to share a collection between threads',
  emoji: '🖊️ 🧩 📸 📥 🔢',
  say: [
    [0.3, 'Concurrent collections, explained from zero.'],
    [3, 'Four ways to share a collection between threads, and the race that hides between two thread-safe calls.'],
  ],
});

/* ---------- 1. four ways ---------- */
const WAYS: [string, string, string, number][] = [
  ['🖊️ Synchronized wrapper', 'one marker for the whole office: everyone queues', 'warn', 4],
  ['🧩 ConcurrentHashMap', 'a marker per column · reading needs no marker', 'ok', 10],
  ['📸 Copy-on-write', 'photocopy the board, edit the copy, swap it in', 'info', 17],
  ['📥 Blocking queue', 'an in-tray: producers drop work in, consumers take it', 'b', 23],
];
const ways = scene(
  'four-ways',
  'Four ways to share',
  29,
  WAYS.map(([t, sub, tone, at0], i) =>
    box(`w${i}`, i % 2 ? 655 : 85, i < 2 ? 70 : 310, 540, 210, t, { sub, tone: tone as Actor['tone'], size: 30, keys: enter(at0) }),
  ),
  [
    [0.3, 'There are four ways to share a collection between threads. Picture an office whiteboard.'],
    [4, 'A **synchronized wrapper** has one marker for the whole office. It’s safe, but everyone queues for it.'],
    [10, '**ConcurrentHashMap** has a marker per column. Writers in different columns don’t wait for each other, and reading needs no marker at all.'],
    [17, '**Copy-on-write**: nobody writes on the board. You photocopy it, edit the copy, and swap it in.'],
    [23, 'And a **blocking queue** is an in-tray: producers drop work in, consumers take it out.'],
  ],
);

/* ---------- 2. the get-then-put race ---------- */
const t1 = lane('t1', 'T1', 'c', 210, { appear: 4.5, x1: 920 });
const t2 = lane('t2', 'T2', 'a', 280, { appear: 4.7, x1: 920 });
const race = scene(
  'race',
  'Two safe calls, one race',
  30,
  [
    code('src', 85, 60, 1110, codeH(1, 24), 'counts.put(w, counts.get(w) + 1);     // ❌ two calls', {
      size: 24,
      tone: 'bad',
      keys: [...enter(0.5), at(14, { text: 'counts.merge(w, 1, Integer::sum);     // ✅ one atomic call', tone: 'ok' })],
    }),
    ...t1.actors,
    ...t2.actors,
    bar('g1', t1, 254, 200, 'get → 41', 'c', { at: 5, exit: 13.5 }),
    bar('g2', t2, 274, 200, 'get → 41', 'a', { at: 5.4, exit: 13.5 }),
    bar('p1', t1, 470, 180, 'put 42', 'c', { at: 7.5, exit: 13.5 }),
    bar('p2', t2, 490, 180, 'put 42', 'a', { at: 8.1, exit: 13.5 }),
    bar('m1', t1, 254, 320, '🔒 merge 41 → 42', 'ok', { at: 15 }),
    bar('w2', t2, 254, 320, 'waits for the bin', 'ghost', { at: 15.3 }),
    bar('m2', t2, 590, 300, '🔒 merge 42 → 43', 'ok', { at: 17.2 }),
    box('cnt', 960, 180, 240, 130, '"java" → 41', {
      tone: 'none',
      size: 26,
      keys: [
        ...enter(1),
        at(7.9, { text: '"java" → 42' }),
        at(8.5, { text: '"java" → 42', sub: 'expected 43', tone: 'bad' }),
        at(13.5, { text: '"java" → 41', sub: '', tone: 'none' }),
        at(16, { text: '"java" → 42' }),
        at(18, { text: '"java" → 43', sub: 'both counted', tone: 'ok' }),
      ],
    }),
    line('also', 400, 'also: `computeIfAbsent`, `putIfAbsent`, `Set.add` · never check-then-act', 24, { tone: 'ok', keys: enter(21) }),
  ],
  [
    [0.3, 'The bug interviewers want you to spot: a get, then a put, on a ConcurrentHashMap.'],
    [5, 'Both threads read 41. Both write 42. Each call was thread-safe, but the pair wasn’t. One increment is gone, with no exception and no log line.'],
    [14, 'Use one atomic call instead: `merge`. It reads, modifies and writes under the bin’s lock.'],
    [17, 'T2 waits for T1, sees 42, and writes 43.'],
    [21, 'Same idea everywhere: `computeIfAbsent` and `putIfAbsent`, never check-then-act.'],
  ],
);

/* ---------- 3. a hot key ---------- */
const THREADS = Array.from({ length: 6 }, (_, i) => i);
const CELL_Y = [100, 240, 380];
const hot = scene(
  'hot-key',
  'One hot key',
  25,
  [
    ...THREADS.map((i) => chip(`th${i}`, 85, 100 + i * 66, `T${i + 1}`, 'c', { keys: enter(0.5 + i * 0.1) })),
    box('bin', 560, 230, 300, 100, '🔒 one bin: "/checkout"', { tone: 'bad', size: 24, keys: [...enter(1), ...exit(8)] }),
    ...THREADS.map((i) => arrow(`ta${i}`, 171, 122 + i * 66, 556, 280, { tone: 'bad', keys: [...drawIn(1.4 + i * 0.1), ...exit(8)] })),
    ...CELL_Y.map((y, j) => box(`cell${j}`, 560, y, 300, 80, `cell ${j}`, { tone: 'ok', size: 22, keys: enter(8.5 + j * 0.2) })),
    ...THREADS.map((i) => {
      const y = CELL_Y[Math.floor(i / 2)] + 40;
      return arrow(`tc${i}`, 171, 122 + i * 66, 556, y, { tone: 'ok', keys: drawIn(9.3 + i * 0.1) });
    }),
    chip('sum', 920, 258, '➕ sum() = the total', 'info', { keys: enter(12) }),
    code('use', 85, 500, 1110, codeH(1, 20), 'counts.computeIfAbsent(route, r -> new LongAdder()).increment();', { size: 20, tone: 'ok', keys: enter(15) }),
  ],
  [
    [0.3, 'Now a subtler problem: one hot key. If most requests update the same route, every merge queues on that one bin’s lock.'],
    [8, 'Make the value a **LongAdder**. It spreads increments across several cells, so threads rarely collide. You read the total with `sum`.'],
    [15, '`computeIfAbsent` finds the existing adder without locking, and the increment touches only one cell. Correct, and no queue.'],
  ],
);

/* ---------- 4. copy-on-write ---------- */
const v1 = row('v', 5, { y: 140, w: 110, h: 70, gap: 8, x0: 300, appear: 0.5, tone: 'info', title: (i) => `L${i + 1}`, keys: (i) => [at(9 + i * 0.6, { glow: true }), at(9.6 + i * 0.6, { glow: false })] });
const v2 = row('u', 6, { y: 330, w: 110, h: 70, gap: 8, x0: 300, appear: 3, tone: (i) => (i < 5 ? 'info' : 'ok'), title: (i) => `L${i + 1}` });
const cow = scene(
  'copy-on-write',
  'Copy-on-write',
  25,
  [
    ...v1.actors,
    ...v2.actors,
    txt('l1', 200, 160, 90, 'v1', 24, { tone: 'ghost', keys: enter(0.5) }),
    txt('l2', 200, 350, 90, 'v2', 24, { tone: 'ghost', keys: enter(3) }),
    chip('ref', 910, 153, '◀ volatile ref', 'warn', { w: 170, keys: [...enter(1), ...move(6, 1028, 343)] }),
    chip('rd', 910, 90, '🔍 iterator', 'b', { w: 170, keys: [...enter(8.5), at(9.5, { badge: 'snapshot' })] }),
    line('use', 470, 'read-mostly: listeners, routing tables · each write copies: **O(n)**', 24, { keys: enter(15) }),
  ],
  [
    [0.3, 'A CopyOnWriteArrayList never changes its array. Every write copies the whole thing, then swaps the new array in with a volatile write.'],
    [8.5, 'Readers never lock, and never throw. An iterator walks the array as it was when it started: a snapshot.'],
    [15, 'Perfect for listener lists and routing tables, read constantly and changed rarely. Terrible for anything written often: every write is O(n).'],
  ],
);

/* ---------- 5. blocking queues ---------- */
const tray = row('q', 6, { y: 200, w: 90, h: 80, gap: 8, x0: 330, appear: 0.8 });
const JOBS = [0, 1, 2, 3, 4, 5];
const queues = scene(
  'blocking-queues',
  'Blocking queues and back-pressure',
  27,
  [
    chip('prod', 85, 218, '🏭 producer', 'a', { keys: [...enter(0.5), at(6, { badge: 'waits' }), at(9.5, { badge: '' })] }),
    chip('cons', 960, 218, '🧑‍🍳 consumer', 'c', { keys: enter(0.7) }),
    ...tray.actors,
    ...JOBS.map((i) => chip(`j${i}`, tray.chipX(5 - i, 60), 218, `j${i + 1}`, 'b', { w: 60, keys: enter(1.2 + i * (i < 3 ? 0.5 : 0.3)) })),
    chip('j7', 245, 160, 'j7', 'bad', { w: 60, keys: [...enter(6), at(9, { strike: true }), ...exit(10)] }),
    txt('shed', 85, 310, 500, '⏱️ full for 50 ms → reject: shed load', 22, { tone: 'warn', align: 'left', keys: enter(9) }),
    chip('lbq', 85, 370, '⚠️ new LinkedBlockingQueue<>() · capacity = Integer.MAX_VALUE', 'bad', { keys: enter(13) }),
    code('use', 85, 450, 1110, codeH(1, 22), 'if (!jobs.offer(job, 50, MILLISECONDS)) reject(job);     // bounded queue', { size: 22, tone: 'ok', keys: enter(21) }),
  ],
  [
    [0.3, 'To hand work between threads, use a BlockingQueue. Producers put, consumers take.'],
    [5, 'Being bounded is the point. When the tray is full, the producer waits, or gives up after a timeout and sheds load. That’s back-pressure.'],
    [13, 'Careful: LinkedBlockingQueue is unbounded by default, and so is the queue behind newFixedThreadPool. Overload hides there until the heap fills.'],
    [21, 'Always pass a capacity, and use `offer` with a timeout.'],
  ],
);

/* ---------- 6. iterator contracts ---------- */
const iterators = scene(
  'iterators',
  'Three iterator contracts',
  21,
  [
    ...stack(
      'i',
      [
        { text: '💥 Fail-fast', sub: 'ArrayList, HashMap · throws ConcurrentModificationException, best effort', tone: 'bad' },
        { text: '🌊 Weakly consistent', sub: 'ConcurrentHashMap, ConcurrentLinkedQueue · never throws, may or may not see changes', tone: 'ok' },
        { text: '📸 Snapshot', sub: 'CopyOnWriteArrayList · the array as it was, never sees later writes', tone: 'info' },
      ],
      { x: 100, y: 70, w: 1080, h: 140, gap: 24, start: 0, step: 0, size: 32 },
    ).map((a, i) => ({ ...a, keys: enter([3, 9, 15][i]) })),
  ],
  [
    [0.3, 'What if the collection changes while you iterate? There are three contracts.'],
    [3, '**Fail-fast**: ArrayList and HashMap throw ConcurrentModificationException. It’s best effort only, so never rely on it.'],
    [9, '**Weakly consistent**: concurrent collections never throw, and may or may not show changes made during the loop.'],
    [15, '**Snapshot**: copy-on-write collections iterate the array as it was. Fully consistent, but it never sees later writes.'],
  ],
);

/* ---------- 7. the incident ---------- */
const incident = scene(
  'gateway-metrics',
  'The metrics that didn’t add up',
  25,
  [
    ...stack(
      'f',
      [
        { text: '❌ get, then put', sub: 'lost updates · the dashboard is 8% short', tone: 'bad' },
        { text: '⚠️ merge', sub: 'correct, but the top route queues on one bin · p99 up', tone: 'warn' },
        { text: '✅ LongAdder values', sub: 'correct and contention-free · or a Micrometer counter', tone: 'ok' },
      ],
      { x: 100, y: 70, w: 1080, h: 140, gap: 24, start: 0, step: 0, size: 32 },
    ).map((a, i) => ({ ...a, keys: enter([1, 8, 15][i]) })),
  ],
  [
    [0.3, 'Put together, that’s a real incident. A gateway counted requests per route with a get and a put. The dashboard showed 8 percent fewer requests than the load balancer.'],
    [8, '`merge` fixed the numbers, but p99 rose: the top route took 60 percent of the traffic, and every request queued on one bin.'],
    [15, 'LongAdder values fixed both: correct, and contention-free. In real code, a Micrometer counter does this for you.'],
  ],
);

const recap = recapScene([
  ['🧩  Two safe calls aren’t one: use merge or compute', 'Two thread-safe calls aren’t one. Use merge, compute or computeIfAbsent.'],
  ['🔢  A hot counter? LongAdder values, or Micrometer', 'For a hot counter, use LongAdder values, or a Micrometer counter.'],
  ['🖊️  Synchronized wrapper: one lock; hold it to iterate', 'A synchronized wrapper has one lock, and you must hold it while you iterate.'],
  ['📸  Copy-on-write: read-mostly data, snapshot iterators', 'Copy-on-write is for read-mostly data, with snapshot iterators.'],
  ['📥  Blocking queues: always bounded, offer with a timeout', 'Blocking queues: always bounded, and offer with a timeout.'],
  ['🔁  Iterators: fail-fast · weakly consistent · snapshot', 'Iterators are fail-fast, weakly consistent, or snapshots.'],
]);

const outro = outroScene({
  lab: 'Concurrent collections lab',
  blurb: '8 threads, five strategies, count the lost updates',
  said: 'Now try it yourself: open the concurrent collections lab on The Java Loom, and count the lost updates for each strategy.',
});

const spec: ExplainerSpec = {
  slug: 'concurrent-collections',
  title: 'Concurrent Collections',
  subtitle: 'Four ways to share a collection between threads',
  scenes: [intro, ways, race, hot, cow, queues, iterators, incident, recap, outro],
};

export default spec;
