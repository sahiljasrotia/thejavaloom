import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, move, outroScene, panel, recapScene, row, scene, show, txt } from '../kit';
import type { Actor, Keyframe, Tone } from '../kit';

/*
 * Executors & thread pools, explained from zero.
 * Analogy: a coffee shop. Core baristas are always on shift, customers wait in a line (the queue),
 * extra baristas are called in only when the line is full, and after that orders are turned away.
 */

const intro = introScene({
  title: 'Executors &\n**Thread Pools**',
  subtitle: 'A coffee shop of worker threads: who brews, who waits, who gets turned away',
  emoji: '☕ 🧑‍🍳 📋 🚫 📏',
  say: [
    [0.3, 'Executors and thread pools, explained from zero.'],
    [3.5, 'We’ll run a coffee shop, and see why the size of the line matters more than the number of baristas.'],
  ],
});

/* ---------- 1. why pools ---------- */
const why = scene(
  'why-pools',
  'Why pools?',
  23,
  [
    txt('h', 140, 70, 1000, 'One new thread for every task?', 32, { weight: 800, keys: show(0.3, 10.5) }),
    ...row('t', 10, { y: 150, w: 92, h: 70, gap: 12, title: () => '🧵', tone: 'bad', appear: 3, exit: 10.5 }).actors,
    line('cost', 260, 'each one ≈ 1 MB of stack, plus start-up time', 26, { tone: 'ghost', keys: show(4, 10.5) }),
    txt('boom', 140, 330, 1000, '10,000 requests → 10,000 threads → 💥', 30, { tone: 'bad', keys: show(6.5, 10.5) }),
    txt('h2', 140, 70, 1000, 'A pool: a few workers, reused', 32, { weight: 800, keys: enter(11) }),
    ...row('w', 4, { y: 170, w: 170, h: 90, gap: 24, title: (i) => `🧑‍🍳 worker ${i + 1}`, tone: 'ok', appear: 11.4 }).actors,
    ...row('q', 6, { y: 340, w: 110, h: 60, gap: 10, title: (i) => `task ${i + 1}`, tone: 'ghost', appear: 13 }).actors,
    txt('ql', 140, 410, 1000, 'tasks wait in a line for the next free worker', 22, { tone: 'ghost', keys: enter(13.4) }),
    line('es', 480, '`ExecutorService`: you submit tasks, it picks the thread', 26, { tone: 'ok', keys: enter(17.5) }),
  ],
  [
    [0.3, 'Why do we need pools? Picture starting a brand-new thread for every request.'],
    [3, 'Each platform thread costs about a megabyte of stack, plus real start-up time.'],
    [6.5, 'Ten thousand requests means ten thousand threads, and the server falls over.'],
    [11, 'A thread pool keeps a few workers alive and reuses them. Tasks wait in a line, and a free worker picks up the next one.'],
    [17.5, 'In Java, that’s an `ExecutorService`. You submit tasks, and it decides which thread runs them.'],
  ],
);

/* ---------- the coffee shop layout, shared by the next scenes ---------- */
const SLOT_X = [90, 300, 510];
function shop(a: number[], o: { core?: Keyframe[][]; queue?: Keyframe[][]; extra?: Keyframe[][] } = {}): Actor[] {
  const [aq, ac, ax, ar] = a;
  return [
    panel('qp', 60, 70, 640, 160, '📋 The line · queue capacity 3', 'none', { keys: enter(aq) }),
    ...SLOT_X.map((x, i) => box(`q${i}`, x, 120, 180, 80, '', { tone: 'ghost', size: 22, keys: [...enter(aq + 0.3), ...(o.queue?.[i] ?? [])] })),
    panel('cp', 760, 70, 460, 160, '🧑‍🍳 Core baristas · 2', 'a', { keys: enter(ac) }),
    ...[790, 1000].map((x, i) => box(`c${i}`, x, 120, 190, 80, 'idle', { tone: 'ghost', size: 22, keys: [...enter(ac + 0.3), ...(o.core?.[i] ?? [])] })),
    panel('xp', 760, 270, 460, 160, '📞 Extra baristas · up to 4 in all', 'b', { keys: enter(ax) }),
    ...[790, 1000].map((x, i) => box(`x${i}`, x, 320, 190, 80, 'not hired', { tone: 'ghost', size: 22, keys: [...enter(ax + 0.3), ...(o.extra?.[i] ?? [])] })),
    panel('rp', 60, 270, 640, 160, '🚫 Turned away', 'none', { keys: enter(ar) }),
  ];
}

/* ---------- 2. the coffee shop ---------- */
const coffee = scene(
  'coffee-shop',
  'A thread pool is a coffee shop',
  24,
  shop([8, 3, 13, 18]),
  [
    [0.3, 'Think of a thread pool as a coffee shop.'],
    [3, '**Core threads** are the baristas always on shift. Here, there are two of them.'],
    [8, 'The **work queue** is the line of customers waiting to order. This line holds three.'],
    [13, '**Max threads** sets how many baristas you may have in total. Here, two extras can be called in.'],
    [18, 'And the **rejection policy** decides what happens when the line is full and every barista is busy.'],
  ],
);

/* ---------- 3. the order of decisions ---------- */
const fly = (n: number, t: number, x: number, y: number, tone: Tone = 'warn'): Actor =>
  chip(`o${n}`, 60, 470, `order ${n}`, tone, { keys: [...enter(t), ...move(t + 0.4, x, y, 0.7), ...exit(t + 1.1, 0.25)] });
const brew = (t: number, n: number, tone: Tone): Keyframe[] => [at(t, { text: `☕ order ${n}`, tone, glow: true }), at(t + 1.5, { glow: false })];
const decisions = scene(
  'decisions',
  'Core, then queue, then extra, then reject',
  35,
  [
    ...shop([0.1, 0.1, 0.1, 0.1], {
      core: [brew(4.1, 1, 'a'), brew(6.1, 2, 'a')],
      queue: [brew(10.1, 3, 'warn'), brew(11.6, 4, 'warn'), brew(13.1, 5, 'warn')],
      extra: [brew(18.1, 6, 'b'), brew(20.1, 7, 'b')],
    }),
    txt('door', 60, 520, 260, '🚪 new orders arrive here', 20, { tone: 'ghost', align: 'left', keys: show(1, 26) }),
    fly(1, 3, 818, 138),
    fly(2, 5, 1028, 138),
    fly(3, 9, 113, 138),
    fly(4, 10.5, 323, 138),
    fly(5, 12, 533, 138),
    fly(6, 17, 818, 338),
    fly(7, 19, 1028, 338),
    chip('o8', 60, 470, 'order 8', 'warn', { keys: [...enter(24), ...move(24.4, 310, 330, 0.7), at(25.1, { tone: 'bad', badge: 'rejected', glow: true })] }),
    ...['core', 'queue', 'extra', 'reject'].map((s, i) =>
      chip(`f${i}`, 250 + i * 210, 470, `${i + 1} · ${s}`, (['a', 'warn', 'b', 'bad'] as Tone[])[i], { size: 26, keys: enter(28.5 + i * 0.5) }),
    ),
  ],
  [
    [0.3, 'Let’s open the shop and watch the orders come in.'],
    [3, 'While fewer than two baristas are working, each new order gets a fresh core barista.'],
    [9, 'Both baristas are busy, so the next orders join the line. Notice: no extra barista yet.'],
    [16.5, 'Only when the line is **full** does the pool call in extra baristas, up to four in total.'],
    [23.5, 'Line full, all four busy: order eight is rejected.'],
    [28, 'So the order is: core threads, then the queue, then extra threads, then rejection. Most people guess the queue comes last.'],
  ],
);

/* ---------- 4. the unbounded queue trap ---------- */
const trap = scene(
  'unbounded-queue',
  'The unbounded line',
  35,
  [
    code('src', 140, 60, 1000, codeH(2, 24), 'new ThreadPoolExecutor(10, 50, 60, SECONDS,\n    new LinkedBlockingQueue<>());      // no limit on the line', { size: 24, keys: [...enter(0.3), at(2, { hl: 1 })] }),
    box('core', 80, 220, 340, 100, '🧑‍🍳 core: 10 busy', { tone: 'a', size: 26, keys: enter(6) }),
    box('extra', 80, 350, 340, 100, '📞 extra: 0 of 40', { tone: 'ghost', size: 26, keys: [...enter(9.5), at(11, { badge: 'never hired', strike: true })] }),
    box('q', 470, 250, 160, 80, 'line: 12', {
      tone: 'warn',
      size: 24,
      keys: [...enter(16), { t: 16.5, w: 160 }, { t: 21, from: 17, w: 730, e: 'io' }, at(17.5, { text: 'line: 900' }), at(19.5, { text: 'line: 40,000', tone: 'bad', glow: true })],
    }),
    chip('lat', 480, 370, '⏱️ latency: 2 s → 9 min', 'bad', { keys: enter(22) }),
    chip('heap', 850, 370, '💾 heap: filling up', 'bad', { keys: enter(23.5) }),
    line('cached', 490, '`newCachedThreadPool`: no line, no limit → thousands of threads', 24, { tone: 'ghost', keys: enter(28.5) }),
  ],
  [
    [0.3, 'Here’s the trap behind many outages. Core ten, max fifty, and a `LinkedBlockingQueue` with no limit.'],
    [6, 'Under heavy load, how many threads run? Only ten.'],
    [9.5, 'An unbounded line never refuses an order, so the pool never calls in extra workers. Max fifty is simply ignored.'],
    [16, 'Instead, the line grows and grows. Every task waits longer, and each one holds memory.'],
    [22, 'Latency climbs from seconds to minutes, until the heap runs out. `Executors.newFixedThreadPool` uses exactly this kind of unbounded queue.'],
    [28.5, 'Its cousin, `newCachedThreadPool`, has the opposite problem: no line and no thread limit, so it can start thousands of threads.'],
  ],
);

/* ---------- 5. build it yourself + rejection policies ---------- */
const BUILD = [
  'ThreadPoolExecutor pool = new ThreadPoolExecutor(',
  '    16, 32, 60, TimeUnit.SECONDS,',
  '    new ArrayBlockingQueue<>(500),                 // a bounded line',
  '    Thread.ofPlatform().name("pricing-", 0).factory(),',
  '    new ThreadPoolExecutor.CallerRunsPolicy());   // back-pressure',
].join('\n');
const policy = (i: number, title: string, sub: string, tone: Tone, t: number) => box(`p${i}`, 90 + i * 280, 330, 260, 130, title, { sub, tone, size: 28, keys: enter(t) });
const build = scene(
  'build-it',
  'Build the pool yourself',
  31,
  [
    code('src', 90, 60, 1100, codeH(5, 22), BUILD, { size: 22, keys: [...enter(0.3), at(3, { hl: 1 }), at(6, { hl: 2 }), at(10, { hl: 3 }), at(13, { hl: 4 }), at(16, { hl: -1 })] }),
    policy(0, '`Abort`', 'the default: throws,\nso answer 503 fast', 'bad', 16),
    policy(1, '`CallerRuns`', 'the caller brews it:\nproducers slow down', 'ok', 19.5),
    policy(2, '`Discard`', 'drops the new task\nwithout a word', 'ghost', 24.5),
    policy(3, '`DiscardOldest`', 'drops the oldest\ntask in the line', 'ghost', 25.5),
  ],
  [
    [0.3, 'The senior default: build `ThreadPoolExecutor` yourself, so every choice is written down.'],
    [3, 'Sixteen core threads, up to thirty-two, and the extras retire after sixty idle seconds.'],
    [6, 'A bounded queue of five hundred. Now the pool really can grow, and memory has a ceiling.'],
    [10, 'Named threads, so thread dumps and logs tell you whose pool this is.'],
    [13, 'And a rejection policy chosen on purpose.'],
    [16, '`Abort`, the default, throws an exception. Catch it and answer 503 quickly.'],
    [19.5, '`CallerRuns` makes the submitting thread do the work itself, which slows producers down. Just never use it on an event loop.'],
    [24.5, '`Discard` and `DiscardOldest` throw work away. Use them only for work you can afford to lose.'],
  ],
);

/* ---------- 6. sizing ---------- */
const sizing = scene(
  'sizing',
  'How many threads?',
  31,
  [
    txt('h', 140, 66, 1000, 'threads ≈ arrival rate × time per task', 34, { weight: 800, keys: enter(0.3) }),
    box('l1', 140, 150, 280, 110, '200 / s', { sub: 'requests arriving', tone: 'a', size: 34, keys: enter(5.5) }),
    txt('x', 430, 180, 60, '×', 40, { keys: enter(6.5) }),
    box('l2', 500, 150, 280, 110, '0.25 s', { sub: 'time per task', tone: 'b', size: 34, keys: enter(6.5) }),
    txt('eq', 790, 180, 60, '=', 40, { keys: enter(9) }),
    box('l3', 860, 150, 280, 110, '≈ 50', { sub: 'tasks in flight', tone: 'ok', size: 34, keys: enter(9) }),
    box('cpu', 80, 320, 540, 120, '🔥 CPU-bound work', { sub: 'about one thread per core', tone: 'c', size: 26, keys: enter(14) }),
    box('down', 660, 320, 540, 120, '🗄️ Check what’s downstream', { sub: '200 threads, 20 DB connections\n= 20 queries at once', tone: 'warn', size: 26, keys: enter(19) }),
    line('bh', 490, 'One pool per slow dependency: a **bulkhead**', 26, { tone: 'ok', keys: enter(25) }),
  ],
  [
    [0.3, 'How big should a pool be? Use **Little’s Law**: work in flight equals arrival rate times time per task.'],
    [5.5, 'Two hundred requests a second, each taking a quarter of a second...'],
    [9, '...means about fifty tasks in flight. That’s your starting size. Add headroom for slow requests.'],
    [14, 'For pure CPU work, more threads than cores only adds switching. Stay near the core count.'],
    [19, 'And check what’s downstream. Two hundred threads calling a database with twenty connections still run only twenty queries at once.'],
    [25, 'Give each slow dependency its own pool, a **bulkhead**, so one slow service can’t take every thread.'],
  ],
);

/* ---------- 7. ForkJoinPool and work stealing ---------- */
const dq = (w: number, i: number, label: string, tone: Tone, extra: Keyframe[] = []) =>
  chip(`d${w}${i}`, [140, 530, 920][w], 170 + i * 52, label, tone, { keys: [...enter(1 + w * 0.3 + i * 0.15), ...extra] });
const fj = scene(
  'fork-join',
  'ForkJoinPool: work stealing',
  27,
  [
    panel('w0', 80, 110, 340, 270, '🧑‍🍳 worker 1', 'a', { keys: enter(0.4) }),
    panel('w1', 470, 110, 340, 270, '🧑‍🍳 worker 2', 'b', { keys: enter(0.6) }),
    panel('w2', 860, 110, 340, 270, '🧑‍🍳 worker 3', 'c', { keys: enter(0.8) }),
    dq(0, 0, 'task A · oldest', 'ghost', [...move(8, 920, 170, 0.8), at(8.8, { tone: 'c', glow: true }), at(10.5, { glow: false })]),
    dq(0, 1, 'task B', 'ghost'),
    dq(0, 2, 'task C', 'ghost'),
    dq(0, 3, 'task D · newest', 'a', [at(5, { glow: true }), ...exit(6.5)]),
    dq(1, 0, 'task E', 'ghost'),
    dq(1, 1, 'task F', 'b'),
    txt('idle', 860, 250, 340, 'nothing left 😴', 22, { tone: 'ghost', keys: show(2, 7.8) }),
    arrow('steal', 420, 92, 860, 92, { tone: 'warn', text: 'steal the oldest', keys: [...drawIn(7.4), ...exit(11)] }),
    line('cp', 440, '`ForkJoinPool.commonPool()`: parallel streams + `supplyAsync()` with no executor', 24, { tone: 'ghost', keys: enter(15) }),
    line('nb', 500, '⚠️ Never block in the common pool', 28, { tone: 'bad', keys: enter(22) }),
  ],
  [
    [0.3, 'One more pool: `ForkJoinPool`. Each worker has its own double-ended queue of tasks.'],
    [5, 'A worker takes its own newest task first. When it runs dry, it **steals** the oldest task from a busy neighbour.'],
    [11, 'That’s **work stealing**, perfect for splitting a big job into many small ones.'],
    [15, 'There’s a shared one, the **common pool**, sized to your cores minus one. Parallel streams and `supplyAsync` without an executor run there.'],
    [22, 'So never block in it. One slow call there stalls everyone who shares it.'],
  ],
);

/* ---------- 8. shutdown and Spring gotchas ---------- */
const SHUT = ['pool.shutdown();                          // no new tasks', 'if (!pool.awaitTermination(30, SECONDS))', '    pool.shutdownNow();                   // interrupt the rest'].join('\n');
const spring = scene(
  'shutdown-spring',
  'Shutting down, and Spring gotchas',
  31,
  [
    code('src', 100, 60, 1080, codeH(3, 22), SHUT, { size: 22, keys: [...enter(0.3), at(0.8, { hl: 0 }), at(5, { hl: 1 }), at(8, { hl: 2 }), at(12, { hl: -1 })] }),
    box('s1', 60, 250, 380, 170, '`@Async` is a proxy', { sub: 'calling it from the same class\nruns it on the same thread', tone: 'b', size: 28, keys: enter(12) }),
    box('s2', 450, 250, 380, 170, 'Boot’s default queue', { sub: 'unbounded: set queue-capacity,\nor max-size does nothing', tone: 'warn', size: 28, keys: enter(18.5) }),
    box('s3', 840, 250, 380, 170, 'Logs lose trace ids', { sub: 'MDC lives in a ThreadLocal:\ncopy it with a TaskDecorator', tone: 'a', size: 28, keys: enter(24.5) }),
  ],
  [
    [0.3, 'Shut pools down properly. `shutdown` stops new tasks and lets queued ones finish.'],
    [5, '`awaitTermination` waits a while. If time runs out, `shutdownNow` interrupts the rest, so your tasks must respect interruption.'],
    [12, 'In Spring, watch for three gotchas. `@Async` works through a proxy, so calling it from the same class isn’t async at all.'],
    [18.5, 'Boot’s default executor has an unbounded queue, so the max pool size does nothing until you set a queue capacity.'],
    [24.5, 'And log context, like MDC trace ids, lives in thread-locals. Copy it across with a `TaskDecorator`.'],
  ],
);

const recap = recapScene([
  ['☕  Core threads → queue → extra threads → rejection', 'The order is core threads, then the queue, then extra threads, then rejection.'],
  ['⚠️  Unbounded queue: max size ignored, the line eats memory', 'With an unbounded queue, max size is ignored and the line grows until memory runs out.'],
  ['🛠️  Build pools yourself: bounded queue, names, a policy', 'Build pools yourself, with a bounded queue, named threads and a deliberate rejection policy.'],
  ['📏  Size with Little’s Law, then check downstream limits', 'Size with Little’s Law, then check what the downstream can handle.'],
  ['🚫  Never block in the common ForkJoinPool', 'Never block inside the common ForkJoinPool.'],
  ['🌱  `@Async`: a proxy, an unbounded queue, and copy MDC', 'And in Spring, remember the proxy, the unbounded default queue, and copying MDC.'],
]);

const outro = outroScene({
  lab: 'Thread pool playground',
  blurb: 'change core, max and queue size, then flood it',
  said: 'Now try it yourself: open the thread pool playground on The Java Loom, change the queue size, and flood it with tasks.',
});

const spec: ExplainerSpec = {
  slug: 'executors-thread-pools',
  title: 'Executors & Thread Pools',
  subtitle: 'A coffee shop of worker threads: who brews, who waits, who gets turned away',
  scenes: [intro, why, coffee, decisions, trap, build, sizing, fj, spring, recap, outro],
};

export default spec;
