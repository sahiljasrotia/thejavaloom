import type { ExplainerSpec } from '../engine';
import { arrow, at, bar, box, chip, code, codeH, drawIn, enter, exit, introScene, lane, line, move, outroScene, panel, recapScene, row, scene, stack, txt } from '../kit';
import type { Actor, Tone } from '../kit';

/*
 * Garbage collection & tuning, explained from zero.
 * Reachability from GC roots, generations, stop-the-world vs concurrent, choosing a collector,
 * G1 regions, leak hunting, and the humongous-allocation incident from the lesson.
 */

const intro = introScene({
  title: 'Garbage\n**Collection**',
  subtitle: 'Who cleans the heap, and what it costs you',
  emoji: '🗑️ 👶 ⏸️ 🎛️ 📈',
  say: [
    [0.3, 'Garbage collection, explained from zero.'],
    [3, 'How the JVM decides what’s garbage, why pauses happen, how to pick a collector, and how to hunt a leak.'],
  ],
});

/* ---------- 1. reachability ---------- */
const objBox = (id: string, x: number, y: number, text: string, tone: Tone, keys: Actor['keys']) => box(id, x, y, 170, 70, text, { tone, size: 24, keys });
const reach = scene(
  'reachability',
  'Reachable, or garbage?',
  30,
  [
    txt('roots', 80, 80, 240, 'GC roots', 26, { tone: 'warn', keys: enter(4) }),
    chip('rs', 80, 150, '🪵 thread stack', 'c', { keys: enter(4.3) }),
    chip('rg', 80, 330, '📌 static field', 'a', { keys: enter(4.8) }),
    objBox('o1', 420, 130, 'Order', 'b', [...enter(0.5), at(12, { badge: '✓' })]),
    objBox('o2', 680, 130, 'Cart', 'b', [...enter(0.7), at(12.3, { badge: '✓' })]),
    objBox('o3', 940, 130, 'Item', 'b', [...enter(0.9), at(12.6, { badge: '✓' })]),
    objBox('o4', 420, 310, 'Config', 'b', [...enter(1.1), at(12.9, { badge: '✓' })]),
    objBox('na', 700, 420, 'Node A', 'b', [...enter(1.3), at(15, { tone: 'bad' }), at(18, { strike: true }), ...exit(21)]),
    objBox('nb', 960, 420, 'Node B', 'b', [...enter(1.5), at(15, { tone: 'bad' }), at(18, { strike: true }), ...exit(21)]),
    arrow('a1', 324, 172, 418, 165, { tone: 'c', keys: drawIn(9) }),
    arrow('a2', 592, 165, 678, 165, { tone: 'b', keys: drawIn(9.6) }),
    arrow('a3', 852, 165, 938, 165, { tone: 'b', keys: drawIn(10.2) }),
    arrow('a4', 324, 352, 418, 345, { tone: 'a', keys: drawIn(10.8) }),
    arrow('c1', 872, 442, 958, 442, { tone: 'bad', keys: [...drawIn(1.6), ...exit(21)] }),
    arrow('c2', 958, 470, 872, 470, { tone: 'bad', keys: [...drawIn(1.8), ...exit(21)] }),
    line('null', 540, 'setting a field to `null` only helps if it was the last path', 24, { tone: 'ghost', keys: enter(25) }),
  ],
  [
    [0.3, 'The garbage collector answers one question: which objects can your program still reach?'],
    [4, 'It starts from the **GC roots**: local variables on thread stacks, and static fields.'],
    [9, 'Then it follows every reference. Order, Cart, Item and Config are reachable, so they’re kept.'],
    [15, 'These two point at each other, but nothing reachable points at them. They’re garbage. Java traces from roots; it doesn’t count references, so cycles are no problem.'],
    [25, 'That’s also why setting a field to null only helps if it was the last path to the object.'],
  ],
);

/* ---------- 2. generations ---------- */
const EDEN = Array.from({ length: 8 }, (_, i) => ({ x: 90 + (i % 4) * 120, y: 140 + Math.floor(i / 4) * 64 }));
const gens = scene(
  'generations',
  'Most objects die young',
  34,
  [
    panel('eden', 60, 70, 520, 230, '🐣 Eden', 'ok', { keys: enter(5) }),
    panel('surv', 620, 70, 250, 230, '🔁 Survivor', 'c', { keys: enter(17) }),
    panel('old', 910, 70, 310, 230, '🏛️ Old generation', 'b', { keys: enter(23) }),
    ...EDEN.map((p, i) =>
      i === 5
        ? chip(`e${i}`, p.x, p.y, 'cache', 'warn', {
            w: 100,
            keys: [...enter(5.5 + i * 0.15), ...move(17, 695, 150), at(17.6, { badge: 'age 1' }), ...move(23, 1015, 150), at(23.6, { badge: 'promoted' })],
          })
        : chip(`e${i}`, p.x, p.y, 'DTO', 'ok', { w: 100, keys: [...enter(5.5 + i * 0.15), at(10.5 + i * 0.1, { strike: true }), ...exit(12.5)] }),
    ),
    chip('ygc', 220, 330, '🧹 young GC: Eden is reset', 'ok', { keys: enter(10) }),
    line('cost', 420, 'a young GC costs what is **alive**, not what is garbage', 28, { keys: enter(29) }),
  ],
  [
    [0.3, 'Most objects die young. A request DTO lives for a few milliseconds. So the heap is split by age.'],
    [5, 'New objects go into **Eden**. Allocating one is just a pointer bump: nanoseconds, no lock.'],
    [10, 'When Eden fills, a **young GC** runs. Nearly everything there is already dead, and dead objects cost nothing: Eden is simply reset.'],
    [17, 'The few survivors are copied to a **survivor space**, and their age goes up by one.'],
    [23, 'Survive enough young GCs and an object is **promoted** to the old generation, which is collected rarely, at greater cost.'],
    [29, 'So a young GC costs what’s alive, not what’s garbage.'],
  ],
);

/* ---------- 3. stop-the-world vs concurrent ---------- */
const s1 = lane('s1', 'thread 1', 'c', 140, { appear: 2 });
const s2 = lane('s2', 'thread 2', 'c', 200, { appear: 2.2 });
const sg = lane('sg', 'GC', 'warn', 260, { appear: 2.4 });
const c1 = lane('c1', 'thread 1', 'c', 380, { appear: 13 });
const c2 = lane('c2', 'thread 2', 'c', 440, { appear: 13.2 });
const cg = lane('cg', 'GC', 'warn', 500, { appear: 13.4 });
const pauses = scene(
  'pauses',
  'Stop-the-world vs concurrent',
  31,
  [
    txt('h1', 60, 70, 700, '⏸️ Stop-the-world', 26, { align: 'left', tone: 'bad', keys: enter(1.8) }),
    ...s1.actors,
    ...s2.actors,
    ...sg.actors,
    bar('w1', s1, 254, 330, 'work', 'c', { at: 4 }),
    bar('w2', s2, 254, 330, 'work', 'c', { at: 4.2 }),
    bar('p1', sg, 590, 200, 'pause', 'bad', { at: 6.5 }),
    bar('w3', s1, 796, 380, 'work', 'c', { at: 9 }),
    bar('w4', s2, 796, 380, 'work', 'c', { at: 9.2 }),
    txt('h2', 60, 310, 900, '▶️ Mostly concurrent · G1 marking, ZGC', 26, { align: 'left', tone: 'ok', keys: enter(13) }),
    ...c1.actors,
    ...c2.actors,
    ...cg.actors,
    bar('v1', c1, 254, 922, 'work keeps going', 'c', { at: 13.5, d: 3 }),
    bar('v2', c2, 254, 922, 'work keeps going', 'c', { at: 13.7, d: 3 }),
    bar('g1', cg, 430, 480, 'GC works alongside', 'ok', { at: 14.5, d: 2 }),
    bar('q1', cg, 412, 14, '', 'bad', { at: 19, d: 0.3 }),
    bar('q2', cg, 914, 14, '', 'bad', { at: 19.3, d: 0.3 }),
    chip('l', 254, 545, '⏱️ latency', 'info', { keys: enter(24) }),
    chip('t', 480, 545, '🏭 throughput', 'info', { keys: enter(24.5) }),
    chip('f', 740, 545, '🧠 footprint', 'info', { keys: enter(25) }),
  ],
  [
    [0.3, 'Some GC work freezes every application thread. That’s a **stop-the-world** pause.'],
    [4, 'With a stop-the-world collector, your threads run, then everything stops while the GC works, then they carry on. A long pause is a latency spike.'],
    [13, 'Modern collectors do most of the work **concurrently**, while your threads keep running.'],
    [19, 'The pauses that remain are tiny: just enough to scan the roots and switch phases.'],
    [24, 'Every collector trades **latency**, **throughput** and **footprint**. You usually get to pick two.'],
  ],
);

/* ---------- 4. choosing a collector ---------- */
const collectors = scene(
  'collectors',
  'Pick a collector by goal',
  34,
  [
    ...stack(
      'k',
      [
        { text: '🏭 Parallel', sub: 'stops the world, uses every core · best throughput · batch jobs', tone: 'a' },
        { text: '⚖️ G1 · the default', sub: 'regions, concurrent marking, a pause goal (200 ms) · most services', tone: 'b' },
        { text: '⚡ ZGC', sub: 'moves objects while you run · pauses under 1 ms at any heap size', tone: 'ok' },
        { text: '🐢 Serial', sub: 'single thread · what you silently get in a tiny container', tone: 'ghost' },
      ],
      { x: 100, y: 60, w: 1080, h: 96, gap: 14, start: 0, step: 0, size: 28 },
    ).map((a, i) => ({ ...a, keys: enter([3, 9, 16, 25][i]) })),
    line('pick', 520, 'Latency → **ZGC** · Throughput → **Parallel** · Not sure → **G1**', 28, { keys: enter(29.5) }),
  ],
  [
    [0.3, 'Which collector? Start from your goal, not from flags.'],
    [3, '**Parallel** stops the world but uses every core to finish fast. Best raw throughput, so it suits batch jobs.'],
    [9, '**G1** is the default. It splits the heap into regions, marks concurrently, and aims for a pause goal: 200 milliseconds by default.'],
    [16, '**ZGC** moves objects while your code runs, using load barriers. Pauses stay under a millisecond, whatever the heap size, and it’s generational by default since JDK 23.'],
    [25, 'And in a tiny container, under two CPUs, the JVM quietly picks **Serial**. Be explicit.'],
    [29.5, 'Latency, ZGC. Throughput, Parallel. Not sure? G1.'],
  ],
);

/* ---------- 5. G1 regions ---------- */
const KIND: Record<string, [string, Tone]> = { E: ['Eden', 'ok'], S: ['Surv', 'c'], O: ['Old', 'b'], H: ['Huge', 'bad'], _: ['', 'ghost'] };
const R1 = 'EESOOE_OE_';
const R2 = 'O_HHEO_O_E';
const regionKeys = (k: string, i: number, rowN: number) => {
  const t = (s: number) => s + (rowN * 10 + i) * 0.03;
  if (k === 'E') return [at(t(4), { glow: true }), at(t(9), { glow: false })];
  if (k === 'O' && (i + rowN) % 2 === 0) return [at(t(12), { glow: true, badge: '🧹' }), at(t(16), { glow: false, tone: 'ghost' as Tone, text: '', badge: '' })];
  if (k === 'H') return [at(20, { glow: true })];
  return [];
};
const rr1 = row('r', 10, { y: 80, w: 104, h: 84, gap: 10, appear: 0.6, tone: (i) => KIND[R1[i]][1], title: (i) => KIND[R1[i]][0], keys: (i) => regionKeys(R1[i], i, 0) });
const rr2 = row('q', 10, { y: 176, w: 104, h: 84, gap: 10, appear: 1, tone: (i) => KIND[R2[i]][1], title: (i) => KIND[R2[i]][0], keys: (i) => regionKeys(R2[i], i, 1) });
const g1 = scene(
  'g1-regions',
  'Inside G1',
  28,
  [
    ...rr1.actors,
    ...rr2.actors,
    txt('n1', 100, 310, 1080, '🐣 **young GC**: evacuate the Eden regions', 26, { align: 'left', keys: enter(4) }),
    txt('n2', 100, 370, 1080, '🧹 **mixed GC**: plus the old regions with the most garbage', 26, { align: 'left', keys: enter(10) }),
    txt('n3', 100, 430, 1080, '🐘 **humongous**: half a region or more goes straight to old', 26, { align: 'left', tone: 'bad', keys: enter(20) }),
  ],
  [
    [0.3, 'A closer look at G1. The heap is a grid of equal **regions**, a few megabytes each.'],
    [4, 'Any region can be Eden, survivor or old. A young GC evacuates the Eden regions.'],
    [10, 'When the old generation passes a threshold, G1 marks it concurrently, then runs **mixed** collections that clean the old regions with the most garbage first. Hence the name: Garbage First.'],
    [20, 'An object of half a region or more is **humongous**: it goes straight into old regions. Remember that. It comes back in a minute.'],
  ],
);

/* ---------- 6. hunting a leak ---------- */
const FLOORS = Array.from({ length: 8 }, (_, i) => i);
const leak = scene(
  'leak',
  'Is it a leak?',
  32,
  [
    txt('ax', 120, 408, 640, 'heap after each GC →', 20, { tone: 'ghost', align: 'left', keys: enter(0.3) }),
    ...FLOORS.map((i) =>
      box(`f${i}`, 140 + i * 75, 330, 50, 70, '', {
        tone: 'ok',
        keys: [...enter(0.5 + i * 0.12), at(5, { tone: 'bad' }), { t: 5.8 + i * 0.3, from: 5 + i * 0.3, h: 70 + i * 35, y: 330 - i * 35, e: 'io' }],
      }),
    ),
    txt('lab', 780, 150, 420, 'a flat floor: healthy', 28, { tone: 'ok', align: 'left', keys: [...enter(1.5), at(5, { text: 'the floor keeps rising:\na **leak**', tone: 'bad' })] }),
    chip('w1', 100, 460, '📊 class histogram ×2', 'info', { keys: enter(12) }),
    arrow('wa', 412, 482, 470, 482, { keys: drawIn(16.6) }),
    chip('w2', 474, 460, '💾 heap dump', 'info', { keys: enter(17) }),
    arrow('wb', 682, 482, 740, 482, { keys: drawIn(19.6) }),
    chip('w3', 744, 460, '🔍 MAT dominator tree', 'info', { keys: enter(20) }),
    line('sus', 540, 'usual suspects: static maps · listeners · ThreadLocals · metric tags', 22, { tone: 'warn', keys: enter(25) }),
  ],
  [
    [0.3, 'High heap usage isn’t a leak. Objects pile up, a GC clears them, and what’s left after each GC stays flat.'],
    [5, 'A leak is when that **floor** keeps rising: the heap *after* each GC climbs, because something still holds references.'],
    [12, 'To hunt it, take a class histogram twice, minutes apart, and see which classes grow.'],
    [17, 'Then take a heap dump, from a drained pod, because it pauses the JVM. Open it in Eclipse MAT and follow the dominator tree back to the GC root holding it.'],
    [25, 'The usual suspects: unbounded static maps, listeners never removed, ThreadLocals on pooled threads, and metric tags with user IDs.'],
  ],
);

/* ---------- 7. the incident ---------- */
const regs = row('h', 8, {
  y: 220,
  w: 130,
  h: 84,
  gap: 10,
  appear: 13.5,
  title: () => 'free',
  keys: (i) => (i >= 3 ? [at(21 + (i - 3) * 0.4, { tone: 'b' as Tone, text: 'Old' }), at(27, { tone: 'ghost' as Tone, text: 'free' })] : []),
});
const incident = scene(
  'full-gc',
  'The p99 spike every few minutes',
  40,
  [
    chip('p99', 85, 64, '🟢 p99 · 40 ms', 'ok', { w: 460, keys: [...enter(0.5), at(3.5, { text: '🔴 p99 · 900 ms, every 3–5 min', tone: 'bad' }), at(33, { text: '🟢 p99 · 60 ms', tone: 'ok' })] }),
    code('log', 85, 124, 1110, codeH(1, 20), '[gc] GC(482) Pause Full (G1 Compaction Pause) 6120M->2310M(8192M) 860.214ms', { size: 20, tone: 'bad', keys: [...enter(7), at(9, { glow: true }), at(13, { glow: false })] }),
    ...regs.actors,
    txt('rl', 85, 312, 400, 'regions · 4 MB each', 20, { tone: 'ghost', align: 'left', keys: enter(13.5) }),
    box('hum', regs.x(0), 220, 3 * 140 - 10, 84, '`byte[12 MB]` · humongous', { tone: 'bad', size: 24, keys: [...enter(15), at(27, { strike: true }), ...exit(28.5)] }),
    chip('tse', 85, 360, '💥 no free regions → Full GC', 'bad', { keys: [...enter(23), ...exit(28.5)] }),
    chip('fix1', 85, 450, '✅ stream the report, no 12 MB buffer', 'ok', { keys: enter(27) }),
    code('fix2', 680, 446, 515, codeH(1, 22), '-XX:G1HeapRegionSize=16m', { size: 22, tone: 'ok', keys: enter(30) }),
    line('moral', 530, 'read the GC log before touching flags', 26, { tone: 'warn', keys: enter(35) }),
  ],
  [
    [0.3, 'A real incident. A pricing API on G1, with an 8 GB heap, answers in 40 milliseconds. But every few minutes, p99 jumps to 900.'],
    [7, 'The GC log lines up exactly: a **Full GC**, 860 milliseconds. In G1, a Full GC means it fell behind. Treat it as an incident.'],
    [14, 'Why? Each request builds a 12 megabyte byte array. With 4 megabyte regions, that’s humongous: it goes straight into old regions.'],
    [21, 'Old gen fills faster than concurrent marking can clean it. G1 runs out of free regions, and falls back to a slow full compaction.'],
    [27, 'The fix: stream the report to the response instead of buffering it. As a safety net, raise the region size to 16 megabytes.'],
    [33, 'Full GCs gone, and p99 back to 60 milliseconds. Read the GC log before you touch a flag.'],
  ],
);

const recap = recapScene([
  ['🌳  Reachable from a GC root = alive; cycles don’t matter', 'An object is alive if it’s reachable from a GC root. Cycles of garbage are collected fine.'],
  ['👶  Most objects die young, so young GCs are cheap', 'Most objects die young, so young collections are cheap.'],
  ['⏸️  Stop-the-world pauses vs concurrent work', 'Stop-the-world pauses freeze your threads. Concurrent collectors do the work alongside them.'],
  ['🎛️  Latency → ZGC · Throughput → Parallel · Unsure → G1', 'Latency, ZGC. Throughput, Parallel. Not sure, G1.'],
  ['📈  A leak = the heap after GC keeps rising', 'A leak is when the heap after each GC keeps rising. Histogram, heap dump, dominator tree.'],
  ['🧾  G1 Full GC = it fell behind: read the log first', 'A Full GC in G1 means it fell behind. Read the log, and cut allocation before adding flags.'],
]);

const outro = outroScene({
  lab: 'GC playground',
  blurb: 'follow objects through Eden, survivor and old gen',
  said: 'Now try it yourself: open the GC playground on The Java Loom, and follow objects from Eden all the way to the old generation.',
});

const spec: ExplainerSpec = {
  slug: 'garbage-collection',
  title: 'Garbage Collection & Tuning',
  subtitle: 'Who cleans the heap, and what it costs you',
  scenes: [intro, reach, gens, pauses, collectors, g1, leak, incident, recap, outro],
};

export default spec;
