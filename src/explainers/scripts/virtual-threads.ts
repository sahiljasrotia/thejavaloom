import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, move, outroScene, panel, recapScene, row, scene, txt } from '../kit';
import type { Actor, Keyframe, Tone } from '../kit';

/*
 * Virtual threads, explained from zero.
 * Analogy: a restaurant. Platform threads are waiters who stand at the kitchen door until the food is ready.
 * Virtual threads drop the ticket in the kitchen and go serve other tables.
 */

const intro = introScene({
  title: 'Virtual\n**Threads**',
  subtitle: 'Waiters who don’t stand at the kitchen door',
  emoji: '🧵 🍽️ 🧑‍🍳 📌 🚦',
  say: [
    [0.3, 'Virtual threads, explained from zero.'],
    [3.5, 'We’ll see why they let simple blocking code handle tens of thousands of requests, and the three catches that come with them.'],
  ],
});

/* ---------- 1. platform threads: waiters who wait ---------- */
const T1 = row('ta', 4, { y: 110, w: 130, h: 90, gap: 16, x0: 60, title: (i) => `🍽️ ${i + 1}`, tone: 'a', appear: 4.5 });
const T2 = row('tb', 4, { y: 280, w: 130, h: 90, gap: 16, x0: 60, title: (i) => `🍽️ ${i + 5}`, tone: 'ghost', appear: 9.5 });
const platform = scene(
  'platform',
  'Platform threads: waiters who wait',
  23,
  [
    panel('k', 860, 80, 360, 380, '🧑‍🍳 Kitchen: DB and APIs', 'none', { keys: enter(0.5) }),
    ...[0, 1, 2, 3].map((i) => chip(`w${i}`, 670, 112 + i * 88, `waiter ${i + 1}`, 'a', { keys: [...enter(1 + i * 0.2), at(6, { badge: 'just waiting' })] })),
    ...T1.actors,
    ...T2.actors,
    txt('nf', 60, 390, 570, 'tables 5 to 8: no free waiter', 24, { tone: 'bad', keys: enter(10.5) }),
    line('cost', 490, 'one OS thread each · about 1 MB of stack · a few hundred per server', 24, { tone: 'ghost', keys: enter(15) }),
  ],
  [
    [0.3, 'Picture a restaurant. A classic **platform thread** is a waiter backed by a real OS thread.'],
    [4.5, 'Each waiter takes an order, then stands at the kitchen door until the food is ready.'],
    [9.5, 'With four waiters, only four tables get served, even though every waiter is just standing there.'],
    [15, 'In a server, that waiting is a database query or an HTTP call. Each platform thread costs about a megabyte, so you get a few hundred of them.'],
  ],
);

/* ---------- 2. virtual threads: mount, unmount, remount ---------- */
const C1: [number, number] = [283, 375];
const C2: [number, number] = [603, 375];
const Q = (i: number): [number, number] => [90 + i * 120, 140];
const P = (i: number): [number, number] => [900, 140 + i * 62];
const vt = (n: number, start: [number, number], keys: Keyframe[], tone: Tone = 'b'): Actor => chip(`v${n}`, start[0], start[1], `VT ${n}`, tone, { keys: [...enter(n <= 2 ? 1.5 : 2.5), ...keys] });
const to = (t: number, p: [number, number], d = 0.8) => move(t, p[0], p[1], d);
const virtual = scene(
  'virtual',
  'Virtual threads: step aside while waiting',
  27,
  [
    panel('rq', 60, 80, 680, 140, '🧾 Ready to run', 'none', { keys: enter(0.4) }),
    panel('c1', 180, 300, 300, 150, '⚙️ carrier 1 · OS thread', 'ok', { keys: enter(1) }),
    panel('c2', 500, 300, 300, 150, '⚙️ carrier 2 · OS thread', 'ok', { keys: enter(1.2) }),
    panel('pk', 860, 80, 360, 380, '💤 Parked on the heap', 'none', { keys: enter(0.6) }),
    vt(1, C1, [...to(6, P(0)), at(13, { badge: 'I/O ready', tone: 'ok' }), ...to(13, Q(4)), at(17.4, { badge: 'resumed' }), ...to(17.4, C1)]),
    vt(2, C2, [...to(8, P(1))]),
    vt(3, Q(0), [...to(6.8, C1), ...to(10, P(2))]),
    vt(4, Q(1), [...to(8.8, C2), ...to(15, P(3))]),
    vt(5, Q(2), [...to(10.8, C1), ...exit(16.8)]),
    vt(6, Q(3), [...to(15.8, C2)]),
    txt('cheap', 860, 470, 360, 'each one: a little heap', 22, { tone: 'ghost', keys: enter(22) }),
  ],
  [
    [0.3, 'A **virtual thread** is a waiter who drops the ticket in the kitchen and goes to serve other tables.'],
    [2, 'Underneath, a few real OS threads, the **carriers**, run whichever virtual thread is ready.'],
    [6, 'When a virtual thread makes a blocking call, like a database query, the JVM **unmounts** it. Its stack is saved on the heap, and the carrier is free.'],
    [13, 'When the answer comes back, that virtual thread is ready to run again...'],
    [16.5, '...and it mounts again, maybe on a different carrier. Two OS threads, many requests in flight.'],
    [22, 'And a parked virtual thread costs only a little heap, not a megabyte of stack.'],
  ],
);

/* ---------- 3. using them ---------- */
const USE = [
  'try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {',
  '    IntStream.range(0, 10_000).forEach(i ->',
  '        executor.submit(() -> { Thread.sleep(Duration.ofSeconds(1)); return i; }));',
  '}   // about 1 second: 10,000 tasks on a handful of OS threads',
].join('\n');
const usage = scene(
  'using-them',
  'Using them',
  23,
  [
    code('src', 90, 60, 1100, codeH(4, 20), USE, { size: 20, keys: [...enter(0.3), at(1, { hl: 0 }), at(4.5, { hl: 3 }), at(10, { hl: -1 })] }),
    box('boot', 160, 270, 960, 130, 'Spring Boot 3.2+: `spring.threads.virtual.enabled=true`', { sub: 'Tomcat, `@Async`, schedulers and message listeners', tone: 'spring', size: 26, keys: enter(10) }),
    line('np', 470, '🚫 Never pool them: one virtual thread per task', 28, { tone: 'warn', keys: enter(17) }),
  ],
  [
    [0.3, 'Using them is easy. This executor starts a new virtual thread for every task.'],
    [4.5, 'Ten thousand tasks that each sleep for a second finish in about one second, on a handful of OS threads.'],
    [10, 'In Spring Boot 3.2 and later, one property switches Tomcat, `@Async`, schedulers and message listeners to virtual threads.'],
    [17, 'And never pool virtual threads. Pools exist because threads were expensive. These are cheap, so create one per task.'],
  ],
);

/* ---------- 4. when they help ---------- */
const item = (id: string, x: number, i: number, text: string, t: number) => txt(id, x, 140 + i * 90, 510, text, 24, { align: 'left', keys: enter(t) });
const helps = scene(
  'when-they-help',
  'When they help, and when they don’t',
  26,
  [
    panel('ok', 60, 70, 560, 400, '✅ Helps', 'ok', { keys: enter(0.3) }),
    item('h0', 90, 0, 'many requests that mostly wait', 0.8),
    item('h1', 90, 1, 'plain blocking code instead of reactive', 5.5),
    item('h2', 90, 2, 'thread per request, at huge scale', 7.5),
    panel('no', 660, 70, 560, 400, '❌ Doesn’t help', 'bad', { keys: enter(11) }),
    item('n0', 690, 0, 'CPU-heavy work: still limited by cores', 11),
    item('n1', 690, 1, 'a slow database: still 20 connections', 15),
    item('n2', 690, 2, 'big `ThreadLocal` caches × every thread', 20.5),
  ],
  [
    [0.3, 'Virtual threads shine when requests spend most of their time waiting: HTTP calls, JDBC, messaging.'],
    [5.5, 'They let you replace complex async code with plain blocking code, and keep one thread per request at huge scale.'],
    [11, 'But CPU-heavy work is still limited by your cores.'],
    [15, 'They don’t make the database faster, either. Ten thousand virtual threads still share a twenty-connection pool.'],
    [20.5, 'And big `ThreadLocal` caches get multiplied by every thread. `ScopedValue` is the lighter replacement.'],
  ],
);

/* ---------- 5. pinning ---------- */
const PIN = ['synchronized (cache) {', '    var row = jdbc.query(sql);   // blocking I/O', '}'].join('\n');
const pinning = scene(
  'pinning',
  'Pinning',
  29,
  [
    code('src', 50, 80, 690, codeH(3, 22), PIN, { size: 22, keys: [...enter(6), at(6.5, { hl: 1 })] }),
    panel('c', 760, 70, 440, 170, '⚙️ carrier 1', 'ok', { keys: enter(0.3) }),
    chip('vt', 880, 140, 'VT 7 📌 pinned', 'bad', { size: 26, keys: [...enter(0.8), at(2, { glow: true })] }),
    txt('stuck', 760, 250, 440, 'can’t unmount: the carrier is stuck too', 22, { tone: 'bad', keys: enter(2.5) }),
    box('fix', 60, 320, 560, 150, '🔧 Fix', { sub: 'JDK 24+: `synchronized` no longer pins\nJDK 21–23: `ReentrantLock` around the I/O', tone: 'ok', size: 26, keys: enter(17.5) }),
    box('find', 660, 320, 560, 150, '🔍 Find it', { sub: 'JFR event `jdk.VirtualThreadPinned`', tone: 'b', size: 26, keys: enter(24.5) }),
  ],
  [
    [0.3, 'One catch: **pinning**. A pinned virtual thread can’t unmount, so it blocks its carrier while it waits.'],
    [6, 'On JDK 21 to 23, the classic cause is blocking I/O inside `synchronized`. Native code pins too.'],
    [12, 'If every carrier gets pinned, throughput collapses, even with thousands of virtual threads.'],
    [17.5, 'The fix: JDK 24 removed pinning for `synchronized`. On older versions, use a `ReentrantLock` around the I/O, or upgrade old libraries.'],
    [24.5, 'Find it with the JFR event `jdk.VirtualThreadPinned`.'],
  ],
);

/* ---------- 6. protect the downstream ---------- */
const LIMIT = [
  'private final Semaphore inventoryLimit = new Semaphore(200);',
  '',
  'Stock stock(String sku) throws InterruptedException {',
  '    inventoryLimit.acquire();',
  '    try { return inventoryClient.get(sku); } finally { inventoryLimit.release(); }',
  '}',
].join('\n');
const flood = row('f', 8, { y: 80, w: 80, h: 60, gap: 10, x0: 60, title: () => 'VT', tone: 'b', appear: 1 });
const downstream = scene(
  'downstream',
  'Limit resources, not threads',
  24,
  [
    ...flood.actors,
    arrow('to', 785, 110, 902, 110, { tone: 'bad', text: '3,000', keys: drawIn(5.5) }),
    box('inv', 910, 65, 290, 90, '📦 inventory', { tone: 'warn', size: 26, keys: [...enter(0.5), at(7.5, { text: '📦 inventory 🔥', tone: 'bad', glow: true }), at(12, { text: '📦 inventory ✅', tone: 'ok', glow: false })] }),
    chip('gate', 600, 170, '🚦 at most 200 at a time', 'ok', { keys: enter(12) }),
    code('src', 90, 250, 1100, codeH(6, 20), LIMIT, { size: 20, keys: [...enter(12), at(13, { hl: 0 }), at(15, { hl: 3 }), at(18.5, { hl: -1 })] }),
  ],
  [
    [0.3, 'Here’s the twist. With platform threads, the pool size quietly limited how hard you hit other services.'],
    [5.5, 'With virtual threads, that limit is gone. One service sent three thousand calls at once to inventory, and inventory fell over.'],
    [12, 'So limit the resource, not the threads. A `Semaphore` lets at most two hundred calls through at a time.'],
    [18.5, 'The same goes for databases: your connection pool size is now the real limit, so set it on purpose.'],
  ],
);

/* ---------- 7. structured concurrency ---------- */
const SCOPE = [
  'try (var scope = StructuredTaskScope.open()) {          // JDK 25 preview',
  '    Subtask<User>   user   = scope.fork(() -> users.find(id));',
  '    Subtask<Orders> orders = scope.fork(() -> orderService.recent(id));',
  '    scope.join();                   // one fails → the other is cancelled',
  '    return new Response(user.get(), orders.get());',
  '}',
].join('\n');
const structured = scene(
  'structured',
  'Structured concurrency',
  26,
  [
    code('src', 90, 60, 1100, codeH(6, 20), SCOPE, { size: 20, keys: [...enter(0.3), at(5.5, { hl: 1 }), at(7, { hl: 2 }), at(10, { hl: 3 }), at(15, { hl: -1 })] }),
    box('u1', 60, 330, 370, 110, '🧩 one unit of work', { tone: 'a', size: 26, keys: enter(0.8) }),
    box('u2', 455, 330, 370, 110, '✂️ a failure cancels the rest', { tone: 'bad', size: 26, keys: enter(10) }),
    box('u3', 850, 330, 370, 110, '🧹 nothing outlives the block', { tone: 'ok', size: 26, keys: enter(15) }),
  ],
  [
    [0.3, 'Virtual threads pair well with **structured concurrency**: a group of subtasks treated as one unit.'],
    [5.5, 'Fork the user lookup and the orders lookup, each on its own virtual thread.'],
    [10, '`join` waits for both. If one fails, the other is cancelled automatically.'],
    [15, 'And no subtask can outlive the block, so nothing leaks. The API is still a preview, so check your JDK version.'],
    [21.5, 'Compared with `CompletableFuture`, it’s plain blocking code with normal stack traces.'],
  ],
);

const recap = recapScene([
  ['🍽️  A virtual thread steps aside while it waits', 'A virtual thread steps aside while it waits, and frees its carrier.'],
  ['⚙️  A few carrier threads run many virtual threads', 'A few carrier threads run many virtual threads.'],
  ['🚫  Never pool them: one per task', 'Never pool them. Create one per task.'],
  ['🔥  No help for CPU-bound work', 'They don’t help CPU-bound work.'],
  ['📌  Pinning: blocking inside `synchronized` before JDK 24', 'Watch for pinning: blocking inside `synchronized` before JDK 24.'],
  ['🚦  Limit resources, not threads', 'And limit resources, not threads, with semaphores and connection pools.'],
]);

const outro = outroScene({
  lab: 'Virtual threads playground',
  blurb: 'platform vs virtual threads under the same load',
  said: 'Now try it yourself: open the virtual threads playground on The Java Loom and compare both kinds of thread under the same load.',
});

const spec: ExplainerSpec = {
  slug: 'virtual-threads',
  title: 'Virtual Threads',
  subtitle: 'Waiters who don’t stand at the kitchen door',
  scenes: [intro, platform, virtual, usage, helps, pinning, downstream, structured, recap, outro],
};

export default spec;
