import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, emo, enter, exit, introScene, lane, bar, line, move, outroScene, panel, recapScene, row, scene, show, txt } from '../kit';

/*
 * Java Memory Model & happens-before, explained from zero.
 * Analogy: every CPU core works from its own notebook (registers + caches) and only now and then
 * syncs with a shared whiteboard (main memory).
 */

const intro = introScene({
  title: 'Java Memory Model\n& **happens-before**',
  subtitle: 'Why one thread can’t see another thread’s write, explained from zero',
  emoji: '📓 🧑‍🏫 🧵 ⚡ 🔒',
  say: [
    [0.3, 'The Java Memory Model, explained from zero.'],
    [3.5, 'It answers one question: when does one thread see what another thread wrote?'],
  ],
});

/* ---------- 1. notebooks and a whiteboard ---------- */
const notebooks = scene(
  'notebooks',
  'Notebooks and a whiteboard',
  26,
  [
    panel('wb', 340, 80, 600, 150, '🧑‍🏫 Main memory: the shared whiteboard', 'none', { keys: enter(4.5) }),
    chip('wbv', 540, 150, 'ready = false', 'ghost', { keys: enter(5.2) }),
    panel('ca', 80, 320, 480, 200, '🧵 Thread A · CPU core 1', 'a', { keys: enter(0.5) }),
    panel('cb', 720, 320, 480, 200, '🧵 Thread B · CPU core 2', 'b', { keys: enter(0.9) }),
    txt('nla', 100, 370, 440, '📓 its notebook (cache)', 22, { tone: 'ghost', keys: enter(1.5) }),
    txt('nlb', 740, 370, 440, '📓 its notebook (cache)', 22, { tone: 'ghost', keys: enter(1.5) }),
    chip('na', 230, 445, 'ready = false', 'a', { keys: [...enter(1.8), at(10.5, { text: 'ready = true', tone: 'ok', glow: true }), at(14, { glow: false })] }),
    chip('nb', 870, 445, 'ready = false', 'b', { keys: [...enter(1.8), at(14.5, { glow: true, badge: 'still false?' })] }),
    line('why', 548, 'Allowed on purpose: it makes single-threaded code fast', 26, { tone: 'ghost', keys: enter(19.5) }),
  ],
  [
    [0.3, 'Picture each CPU core working from its own notebook: its registers and caches.'],
    [4.5, 'All cores share one whiteboard: main memory. Notebooks are fast and the whiteboard is slow, so cores sync with it only now and then.'],
    [10, 'Thread A sets `ready = true`. It writes that in its own notebook first.'],
    [14, 'Thread B checks `ready` in *its* notebook and still sees false. It might keep seeing false for a long time.'],
    [19.5, 'Nothing is broken. The CPU and the compiler are allowed to work this way, because it makes single-threaded code fast.'],
  ],
);

/* ---------- 2. three problems ---------- */
const three = scene(
  'three',
  'Three different problems',
  24,
  [
    txt('h', 140, 80, 1000, 'When threads share data, three things can go wrong', 32, { weight: 800, keys: enter(0.3) }),
    box('p1', 80, 170, 350, 230, '1 · Atomicity', { sub: 'can another thread\nslip in mid-way?\n`count++` is 3 steps', tone: 'a', keys: enter(3.5) }),
    box('p2', 465, 170, 350, 230, '2 · Visibility', { sub: 'will the other thread\never see my write?', tone: 'b', keys: enter(9) }),
    box('p3', 850, 170, 350, 230, '3 · Ordering', { sub: 'will it see my writes\nin the order I made them?', tone: 'c', keys: enter(14) }),
    line('k', 450, 'Name the problem first, then pick the tool', 28, { tone: 'warn', keys: enter(19) }),
  ],
  [
    [0.3, 'When threads share data, three different things can go wrong. Mixing them up leads to the wrong fix.'],
    [3.5, 'One: **atomicity**. `count++` is really three steps, read, add, write, and another thread can slip in between.'],
    [9, 'Two: **visibility**. Will the other thread *ever* see my write? That’s the notebook problem we just saw.'],
    [14, 'Three: **ordering**. Even if it sees my writes, will it see them in the order I made them?'],
    [19, 'Keep these three apart. Each tool in Java fixes a different mix of them.'],
  ],
);

/* ---------- 3. atomicity: lost update ---------- */
const LA = lane('la', 'Thread A', 'a', 250, { appear: 0.6 });
const LB = lane('lb', 'Thread B', 'b', 360, { appear: 0.8 });
const lost = scene(
  'lost-update',
  'Lost updates: count++',
  27,
  [
    ...LA.actors,
    ...LB.actors,
    txt('time', 254, 410, 960, 'time →', 22, { tone: 'ghost', align: 'right', keys: enter(1) }),
    chip('cnt', 545, 90, 'count = 5', 'none', { size: 28, keys: [...enter(0.4), at(10.6, { text: 'count = 6', glow: true }), at(12.4, { text: 'count = 6', tone: 'bad', badge: 'should be 7' }), at(15, { glow: false })] }),
    bar('a1', LA, 280, 170, 'read 5', 'a', { at: 3 }),
    bar('b1', LB, 380, 170, 'read 5', 'b', { at: 4.6 }),
    bar('a2', LA, 470, 170, 'add → 6', 'a', { at: 7 }),
    bar('b2', LB, 570, 170, 'add → 6', 'b', { at: 7.8 }),
    bar('a3', LA, 660, 170, 'write 6', 'a', { at: 10 }),
    bar('b3', LB, 760, 170, 'write 6', 'b', { at: 11.6 }),
    code('fix', 190, 470, 900, codeH(1), 'count.incrementAndGet();   // one atomic step (CAS)', { tone: 'ok', keys: enter(20.5) }),
  ],
  [
    [0.3, 'Start with atomicity. Two threads run `count++` on a shared counter that holds 5.'],
    [3, 'Thread A reads 5. A moment later, Thread B also reads 5.'],
    [7, 'Both add one: each now holds 6.'],
    [10, 'A writes 6. Then B writes 6 too. Two increments, but the counter only went up by one.'],
    [15, 'This is a **lost update**. `volatile` can’t fix it, because the problem is the gap between the read and the write.'],
    [20.5, 'The fix is one indivisible step: `AtomicInteger.incrementAndGet()` uses compare-and-swap. Or put a lock around the whole update.'],
  ],
);

/* ---------- 4. visibility: the loop that never stops ---------- */
const POLLER = [
  'class Poller implements Runnable {',
  '  private boolean running = true;',
  '  public void stop() { running = false; }',
  '  public void run() {',
  '    while (running) { pollQueue(); }',
  '  }',
  '}',
].join('\n');
const visibility = scene(
  'never-stops',
  'The loop that never stops',
  33,
  [
    code('src', 50, 80, 700, codeH(7, 24), POLLER, {
      size: 24,
      keys: [
        ...enter(0.4),
        at(5, { hl: 2 }),
        at(7, { hl: 4 }),
        at(10, { hl: -1 }),
        at(27, { hl: 1, tone: 'ok', text: POLLER.replace('private boolean', 'private volatile boolean') }),
      ],
    }),
    txt('dbg', 50, 400, 700, 'In the debugger: stops ✅     In production: runs forever ❌', 24, { align: 'left', keys: enter(10) }),
    txt('jl', 800, 110, 430, 'What the JIT may run instead', 22, { tone: 'ghost', keys: show(15, 26.5) }),
    code('jit', 800, 150, 430, codeH(3, 24), 'if (running)\n  while (true)\n    pollQueue();', { size: 24, tone: 'bad', keys: show(15.6, 26.5) }),
    txt('why', 800, 320, 430, 'Legal: inside this thread,\nnothing changes `running`', 24, { keys: show(22, 26.5) }),
    txt('fx', 800, 170, 430, '`volatile` = every read goes\nto the whiteboard', 28, { tone: 'ok', keys: enter(27.5) }),
  ],
  [
    [0.3, 'Now visibility. Here’s a real production bug: a background poller that should stop when the app shuts down.'],
    [5, 'The shutdown thread calls `stop()`, which sets `running` to false. The poller thread loops while `running` is true.'],
    [10, 'In production the loop never ends, and the JVM hangs on exit. In the debugger, it works fine.'],
    [15, 'Why? Nothing connects the write in one thread to the read in the other. Once the loop is hot, the JIT compiler may read the flag once and loop forever.'],
    [22, 'That’s legal: as far as one thread can tell, nobody changes `running` inside the loop.'],
    [27, 'The fix is one word: make the field `volatile`. Every read then sees the latest write.'],
  ],
);

/* ---------- 5. ordering: writes arrive out of order ---------- */
const ordering = scene(
  'reordering',
  'Writes can arrive out of order',
  24,
  [
    panel('wb', 340, 70, 600, 160, '🧑‍🏫 Main memory', 'none', { keys: enter(0.3) }),
    chip('wd', 400, 140, 'data = 0', 'ghost', { keys: [...enter(0.5), at(14.8, { text: 'data = 42', tone: 'ok' })] }),
    chip('wr', 690, 140, 'ready = false', 'ghost', { keys: [...enter(0.5), at(8.8, { text: 'ready = true', tone: 'warn', glow: true }), at(12, { glow: false })] }),
    panel('pa', 60, 330, 520, 230, '🧵 Thread A', 'a', { keys: enter(0.6) }),
    panel('pb', 700, 330, 520, 230, '🧵 Thread B', 'b', { keys: enter(0.8) }),
    chip('ad', 110, 400, '① data = 42', 'a', { keys: enter(4) }),
    chip('ar', 110, 470, '② ready = true', 'a', { keys: enter(5.4) }),
    chip('fr', 110, 470, 'ready = true', 'warn', { keys: [{ t: 0, o: 0 }, { t: 8, o: 0 }, { t: 8.1, o: 1 }, ...move(8, 690, 140, 0.7), ...exit(8.8, 0.2)] }),
    chip('fd', 110, 400, 'data = 42', 'ok', { keys: [{ t: 0, o: 0 }, { t: 14, o: 0 }, { t: 14.1, o: 1 }, ...move(14, 400, 140, 0.7), ...exit(14.8, 0.2)] }),
    chip('br', 750, 400, 'ready? → true ✓', 'b', { keys: enter(10.6) }),
    chip('bd', 750, 470, 'data? → 0 ✗', 'bad', { keys: [...enter(12), at(12, { glow: true }), at(17, { glow: false })] }),
  ],
  [
    [0.3, 'Third, ordering. Thread A prepares some data, then raises a flag to say it’s ready.'],
    [4, 'In A’s own code the order is clear: first `data = 42`, then `ready = true`.'],
    [8, 'But the compiler and the CPU may publish those writes in a different order. Here the flag reaches main memory first.'],
    [10.5, 'Thread B sees that `ready` is true and goes to read the data… and gets the old value, zero.'],
    [14, 'The data arrives a moment later. Too late: B already used the wrong value.'],
    [18, 'A single thread can never notice this reordering. Only another thread can, and that’s exactly what bites us.'],
  ],
);

/* ---------- 6. happens-before ---------- */
const hb = scene(
  'happens-before',
  'The rule: happens-before',
  31,
  [
    txt('ta', 100, 80, 380, '🧵 Thread A', 26, { tone: 'a', weight: 800, keys: enter(9) }),
    txt('tb', 800, 240, 380, '🧵 Thread B', 26, { tone: 'b', weight: 800, keys: enter(13) }),
    box('a1', 100, 125, 380, 80, 'data = 42', { tone: 'a', size: 26, keys: enter(9) }),
    box('a2', 100, 295, 380, 80, '`volatile` write: ready = true', { tone: 'a', size: 24, keys: enter(10) }),
    box('b1', 800, 295, 380, 80, '`volatile` read: ready → true', { tone: 'b', size: 24, keys: enter(13.5) }),
    box('b2', 800, 465, 380, 80, 'read data → 42 ✓', { tone: 'ok', size: 26, keys: enter(18.5) }),
    arrow('e1', 290, 207, 290, 292, { text: 'program order', keys: drawIn(10.4) }),
    arrow('e2', 482, 335, 797, 335, { tone: 'warn', text: 'happens-before', keys: drawIn(14.2) }),
    arrow('e3', 990, 377, 990, 462, { text: 'program order', keys: drawIn(18.5) }),
    txt('def', 100, 470, 600, 'X happens-before Y ⇒\nY sees everything X did, in order', 26, { align: 'left', keys: show(4, 24.6) }),
    txt('pig', 100, 470, 600, '**Piggybacking:** everything before a\nvolatile write rides along with it', 26, { align: 'left', keys: enter(25) }),
  ],
  [
    [0.3, 'The Java Memory Model fixes all this with one rule, called **happens-before**.'],
    [4, 'If action X happens-before action Y, then Y is guaranteed to see everything X did, in the right order.'],
    [9, 'Inside one thread, every action happens-before the next one. That’s program order.'],
    [13, 'And a write to a `volatile` field happens-before every later read of that same field, in any thread.'],
    [18, 'Chain them together: data, then the volatile write, then B’s volatile read, then B’s read of data. So B is guaranteed to see 42.'],
    [25, 'This is called **piggybacking**: everything written before a volatile write becomes visible to whoever reads that volatile.'],
  ],
);

/* ---------- 7. the edges to know ---------- */
const EDGES: [number, string][] = [
  [3, '🔒  Unlocking a lock  →  the next lock of the same lock'],
  [9, '⚡  Writing a `volatile`  →  every later read of it'],
  [13, '🚀  `thread.start()`  →  everything that thread does'],
  [15.5, '🏁  Everything a thread did  →  `thread.join()` returning'],
  [19.5, '📦  `executor.submit()`  →  the task  →  `future.get()`'],
  [26, '🧊  A constructor finishing  →  its `final` fields, for everyone'],
];
const edges = scene(
  'edges',
  'The happens-before edges to know',
  33,
  [
    txt('h', 140, 60, 1000, 'Happens-before edges you get for free', 32, { weight: 800, keys: enter(0.3) }),
    ...EDGES.map(([t, l], i) => txt(`e${i}`, 110, 135 + i * 72, 1060, l, 27, { align: 'left', keys: enter(t) })),
  ],
  [
    [0.3, 'You don’t need to memorise the spec, just these edges.'],
    [3, 'Releasing a lock happens-before the next time anyone takes the same lock. So everything written inside `synchronized` is visible to the next holder.'],
    [9, 'A `volatile` write happens-before every later read of that field.'],
    [13, 'Starting a thread happens-before everything that thread does. And everything the thread did happens-before `join()` returns.'],
    [19.5, 'Handing a task to an executor happens-before the task runs, and the task’s work happens-before `future.get()` returns.'],
    [26, 'And once a constructor finishes, every thread sees its `final` fields correctly, as long as `this` didn’t escape during construction.'],
  ],
);

/* ---------- 8. which tool fixes what ---------- */
const COLS = ['Atomicity', 'Visibility', 'Ordering'];
const ROWS: [string, string[], number, string][] = [
  ['`volatile`', ['❌', '✅', '✅'], 3, 'b'],
  ['`synchronized` / locks', ['✅', '✅', '✅'], 9.5, 'a'],
  ['`AtomicInteger`, `AtomicLong`', ['✅', '✅', '✅'], 15.5, 'c'],
];
const tools = scene(
  'tools',
  'volatile vs locks vs atomics',
  28,
  [
    ...COLS.map((c, i) => txt(`c${i}`, 480 + i * 240, 100, 220, c, 26, { weight: 800, keys: enter(0.5) })),
    ...ROWS.flatMap(([name, cells, t, tone], r) => [
      box(`r${r}`, 70, 160 + r * 100, 390, 80, name, { tone: tone as 'a', size: 24, keys: enter(t) }),
      ...cells.map((c, i) => txt(`v${r}${i}`, 480 + i * 240, 177 + r * 100, 220, c, 34, { keys: enter(t + 0.6 + i * 0.25) })),
    ]),
    line('la', 480, '`count++` on a `volatile` still loses updates', 26, { tone: 'bad', keys: show(5, 9.4) }),
    line('lb', 480, 'Locks: all three for a whole block, but threads wait', 26, { tone: 'warn', keys: show(10.5, 15.4) }),
    line('lc', 480, 'Atomics: all three for one variable, no blocking (CAS)', 26, { tone: 'ok', keys: show(16.5, 21.4) }),
    line('ld', 480, 'Hot counters: `LongAdder` spreads writes across cells', 26, { tone: 'ok', keys: enter(21.5) }),
  ],
  [
    [0.3, 'So which tool fixes which problem?'],
    [3, '`volatile` gives visibility and ordering for one variable, but not atomicity. A volatile `count++` still loses updates.'],
    [9.5, '`synchronized` and other locks give all three, for everything inside the block, at the cost of threads waiting their turn.'],
    [15.5, 'Atomics like `AtomicInteger` and `AtomicLong` give all three for a single variable, without blocking, using compare-and-swap.'],
    [21.5, 'Busy counters under heavy contention? `LongAdder` spreads the updates across cells and adds them up when you read.'],
  ],
);

/* ---------- 9. double-checked locking ---------- */
const DCL = [
  'class Registry {',
  '  private static volatile Registry instance;',
  '  static Registry get() {',
  '    Registry r = instance;',
  '    if (r == null) {',
  '      synchronized (Registry.class) {',
  '        r = instance;',
  '        if (r == null) instance = r = new Registry();',
  '      }',
  '    }',
  '    return r;',
  '  }',
  '}',
].join('\n');
const STEP_Y = [150, 215, 280];
const dcl = scene(
  'dcl',
  'Double-checked locking',
  34,
  [
    code('src', 40, 70, 740, codeH(13, 20), DCL, { size: 20, keys: [...enter(0.4), at(5, { hl: 3 }), at(7, { hl: 5 }), at(8.5, { hl: 7 }), at(10, { hl: 1 }), at(28, { hl: -1 })] }),
    txt('nh', 810, 100, 420, '`new Registry()` is really:', 24, { keys: enter(10.5) }),
    box('s1', 830, STEP_Y[0], 380, 54, '1 · allocate memory', { size: 22, keys: enter(11) }),
    box('s2', 830, STEP_Y[1], 380, 54, '2 · run the constructor', { size: 22, keys: [...enter(11.5), ...move(16, 830, STEP_Y[2], 0.8), at(16, { tone: 'bad' }), ...move(22.5, 830, STEP_Y[1], 0.8), at(22.5, { tone: 'ok' })] }),
    box('s3', 830, STEP_Y[2], 380, 54, '3 · store the reference', { size: 22, keys: [...enter(12), ...move(16, 830, STEP_Y[1], 0.8), at(16, { tone: 'bad' }), ...move(22.5, 830, STEP_Y[2], 0.8), at(22.5, { tone: 'ok' })] }),
    box('hb', 830, 380, 380, 110, 'Thread B gets a Registry…', { size: 24, sub: '…whose fields are still empty ⚠️', tone: 'bad', keys: show(17.5, 22.4) }),
    box('ok', 830, 380, 380, 110, 'Thread B gets a Registry', { size: 24, sub: 'fully built ✓', tone: 'ok', keys: show(23.5, 28) }),
    txt('alt', 810, 380, 420, 'Simpler: holder class · `enum`\n· a Spring singleton bean', 24, { tone: 'ok', keys: enter(28.4) }),
  ],
  [
    [0.3, 'A classic interview question: double-checked locking, a lazy singleton that avoids taking a lock on every call.'],
    [5, 'Check once without the lock. If it’s null, take the lock, check again, and create the object.'],
    [10, 'Why must `instance` be `volatile`? Because creating an object is several steps: allocate memory, run the constructor, store the reference.'],
    [16, 'Without `volatile`, those steps can be reordered. Another thread can see a non-null reference to an object whose constructor hasn’t finished.'],
    [22.5, 'With `volatile`, the store happens-before the other thread’s read, so it always sees a fully built object.'],
    [28, 'Simpler options: the holder-class idiom, an `enum`, or in Spring, just a singleton bean.'],
  ],
);

/* ---------- 10. false sharing ---------- */
const LINE = row('cl', 8, { y: 390, w: 72, h: 64, gap: 4, title: (i) => (i === 2 ? 'x' : i === 3 ? 'y' : ''), tone: (i) => (i === 2 ? 'a' : i === 3 ? 'b' : 'ghost'), appear: 3 });
const pingPong = [7, 8.2, 9.4, 10.6, 11.8].flatMap((t, i) => move(t, i % 2 === 0 ? 930 : 110, 250, 0.7));
const falseSharing = scene(
  'false-sharing',
  'Bonus: false sharing',
  20,
  [
    box('c1', 80, 90, 320, 120, 'CPU core 1', { sub: 'Thread A writes `x`', tone: 'a', size: 26, keys: enter(0.4) }),
    box('c2', 880, 90, 320, 120, 'CPU core 2', { sub: 'Thread B writes `y`', tone: 'b', size: 26, keys: enter(0.6) }),
    ...LINE.actors,
    txt('cll', 140, 470, 1000, 'one 64-byte cache line: `x` and `y` are neighbours', 24, { tone: 'ghost', keys: enter(3.4) }),
    chip('tok', 110, 250, '📦 the cache line', 'warn', { keys: [...enter(6.6), ...pingPong] }),
    emo('slow', 590, 230, '🐢', 56, { keys: enter(13) }),
  ],
  [
    [0.3, 'One more performance trap: false sharing.'],
    [3, 'Memory moves between cores in 64-byte blocks called cache lines.'],
    [7, 'If two threads write two different variables that happen to sit on the same line, the whole line ping-pongs between the cores on every write.'],
    [13, 'There’s no real sharing, but throughput falls as you add threads. Padding, `@Contended`, or `LongAdder`’s spread-out cells fix it.'],
  ],
);

const recap = recapScene([
  ['🧠  Atomicity, visibility and ordering are three different problems', 'Atomicity, visibility and ordering are three different problems. Name the one you have before picking a tool.'],
  ['🔗  Happens-before: if X → Y, then Y sees everything X did', 'Happens-before is the rule: if X happens-before Y, then Y sees everything X did, in order.'],
  ['⚡  `volatile`: visibility + ordering for one variable, not `count++`', 'A `volatile` field gives visibility and ordering for one variable, but it doesn’t make `count++` safe.'],
  ['🔒  Locks fix all three for a block; atomics for one variable', 'Locks fix all three for a whole block; atomics fix all three for a single variable.'],
  ['🐞  “Works in the debugger” often means a missing happens-before', 'And if something works in the debugger but not in production, suspect a missing happens-before.'],
]);

const outro = outroScene({
  lab: 'Race condition lab',
  blurb: 'run count++ on many threads and watch updates vanish',
  said: 'Now try it yourself: run the race condition lab on The Java Loom and watch the updates vanish.',
});

const spec: ExplainerSpec = {
  slug: 'java-memory-model',
  title: 'Java Memory Model & happens-before',
  subtitle: 'Why one thread can’t see another thread’s write, explained from zero',
  scenes: [intro, notebooks, three, lost, visibility, ordering, hb, edges, tools, dcl, falseSharing, recap, outro],
};

export default spec;
