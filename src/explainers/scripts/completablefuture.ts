import type { ExplainerSpec } from '../engine';
import { arrow, at, bar, box, chip, code, codeH, drawIn, enter, introScene, lane, line, move, outroScene, recapScene, scene, stack, txt } from '../kit';

/*
 * CompletableFuture, explained from zero.
 * Analogy: a food court. You order at several stalls, get a buzzer from each (the futures),
 * and plate everything when the buzzers go off.
 */

const intro = introScene({
  title: '**CompletableFuture**',
  subtitle: 'Order everything at once, then plate it when the buzzers go off',
  emoji: '🍔 🍟 🥤 📟 ⏱️',
  say: [
    [0.3, '`CompletableFuture`, explained from zero.'],
    [3.5, 'We’ll start slow calls at the same time, combine their results, and survive when one of them fails.'],
  ],
});

/* ---------- 1. the buzzer ---------- */
const buzzer = scene(
  'buzzer',
  'A buzzer for a result',
  20,
  [
    chip('you', 140, 140, '🙂 you', 'none', { size: 26, keys: enter(0.5) }),
    box('stall', 820, 100, 360, 120, '🍔 burger stall', { tone: 'a', keys: enter(0.8) }),
    arrow('order', 300, 162, 810, 162, { text: 'order a burger', keys: drawIn(3.5) }),
    chip('bz', 820, 240, '📟 not ready yet', 'ghost', {
      size: 26,
      keys: [...enter(5), ...move(5.6, 140, 240, 0.9), at(10, { text: '📟 ready: 🍔', tone: 'ok', glow: true }), at(13, { glow: false })],
    }),
    chip('free', 430, 240, 'free to do other things', 'ghost', { keys: enter(9.5) }),
    code('src', 100, 420, 1080, codeH(1, 22), 'CompletableFuture<Burger> burger = supplyAsync(() -> stall.cook(), io);', { size: 22, keys: enter(14) }),
  ],
  [
    [0.3, 'A `CompletableFuture` is like the buzzer you get at a food court.'],
    [3.5, 'You order a burger, and instead of the burger you get a buzzer: a placeholder for a result that isn’t ready yet.'],
    [9.5, 'You’re free to do other things. When the burger is ready, the buzzer goes off.'],
    [14, 'In code, `supplyAsync` starts the work on an executor and hands you the future straight away.'],
  ],
);

/* ---------- 2. one by one vs all at once ---------- */
const PX = 1.2; // pixels per millisecond
const SEQ = lane('seq', 'one by one', 'warn', 110, { appear: 0.5 });
const L1 = lane('l1', 'catalog', 'a', 280, { appear: 9.6 });
const L2 = lane('l2', 'pricing', 'b', 340, { appear: 9.7 });
const L3 = lane('l3', 'reviews', 'c', 400, { appear: 9.8 });
const fanout = scene(
  'fan-out',
  'One by one, or all at once',
  22,
  [
    ...SEQ.actors,
    bar('s1', SEQ, SEQ.x0, 200 * PX, 'catalog 200', 'a', { at: 4, d: 0.9 }),
    bar('s2', SEQ, SEQ.x0 + 200 * PX, 250 * PX, 'pricing 250', 'b', { at: 5.1, d: 0.9 }),
    bar('s3', SEQ, SEQ.x0 + 450 * PX, 300 * PX, 'reviews 300', 'c', { at: 6.2, d: 0.9 }),
    chip('st', 960, 150, 'total: 750 ms', 'bad', { size: 26, keys: enter(7.5) }),
    ...L1.actors,
    ...L2.actors,
    ...L3.actors,
    bar('p1', L1, L1.x0, 200 * PX, '200 ms', 'a', { at: 10.2, d: 1.1 }),
    bar('p2', L2, L2.x0, 250 * PX, '250 ms', 'b', { at: 10.2, d: 1.1 }),
    bar('p3', L3, L3.x0, 300 * PX, '300 ms', 'c', { at: 10.2, d: 1.1 }),
    chip('pt', 254, 440, 'total: 300 ms = the slowest', 'ok', { size: 26, keys: enter(12) }),
    line('fo', 510, '**fan-out, fan-in**: start together, gather at the end', 26, { tone: 'ok', keys: enter(16) }),
  ],
  [
    [0.3, 'Why bother? Say a product page needs three calls: 200, 250 and 300 milliseconds.'],
    [4, 'One after another, you wait for the sum: 750 milliseconds.'],
    [10, 'Start all three at once, and you wait only for the slowest one: 300 milliseconds.'],
    [16, 'That’s **fan-out, fan-in**: start the independent calls together, then gather the results.'],
  ],
);

/* ---------- 3. chaining steps ---------- */
const vocab = scene(
  'chaining',
  'Chaining steps',
  24,
  [
    box('t1', 80, 70, 540, 150, '`thenApply`', { sub: 'transform the result · like map', tone: 'a', size: 30, keys: enter(3) }),
    box('t2', 660, 70, 540, 150, '`thenCompose`', { sub: 'start a next async call that needs it\nlike flatMap', tone: 'b', size: 30, keys: enter(7.5) }),
    box('t3', 80, 250, 540, 150, '`thenCombine`', { sub: 'merge two independent results · like zip', tone: 'c', size: 30, keys: enter(14.5) }),
    box('t4', 660, 250, 540, 150, '`allOf`', { sub: 'wait until every future is done · fan-in', tone: 'ok', size: 30, keys: enter(19) }),
  ],
  [
    [0.3, 'Once you have futures, you chain steps onto them.'],
    [3, '`thenApply` transforms the result when it arrives, like `map`.'],
    [7.5, '`thenCompose` starts another async call that needs the first result, like fetching a user and then their orders. Think `flatMap`.'],
    [14.5, '`thenCombine` merges two independent results, like `zip`.'],
    [19, 'And `allOf` waits until every future is done. That’s the fan-in.'],
  ],
);

/* ---------- 3b. which thread runs a step ---------- */
const threads = scene(
  'which-thread',
  'Which thread runs each step?',
  20,
  [
    ...stack(
      'w',
      [
        { text: '`thenApply(fn)`', sub: 'runs on whichever thread finished the step before', tone: 'a' },
        { text: '`thenApplyAsync(fn)`', sub: 'no executor given: the shared common pool', tone: 'warn' },
        { text: '`thenApplyAsync(fn, io)`', sub: 'runs on your own executor', tone: 'ok' },
      ],
      { x: 160, y: 80, w: 960, h: 110, gap: 20, start: 3, step: 6, size: 28 },
    ),
  ],
  [
    [0.3, 'Which thread runs each step? It depends on the method name.'],
    [3, 'A plain `thenApply` runs on whichever thread finished the step before it, or on your own thread if that step was already done.'],
    [9, 'The `Async` versions hand the step to an executor. Leave the executor out, and that’s the shared common pool.'],
    [15, 'So for anything slow, pass your own executor.'],
  ],
);

/* ---------- 4. a real product page ---------- */
const PAGE = [
  'var product = supplyAsync(() -> catalog.get(id), io)',
  '                .orTimeout(400, MILLISECONDS);                      // required',
  'var price   = supplyAsync(() -> pricing.get(id), io)',
  '                .completeOnTimeout(Price.unavailable(), 300, MILLISECONDS);',
  'var reviews = supplyAsync(() -> reviewsApi.top(id), io)',
  '                .exceptionally(ex -> List.of());                    // optional',
  '',
  'return allOf(product, price, reviews)',
  '    .thenApply(v -> new Page(product.join(), price.join(), reviews.join()))',
  '    .join();',
].join('\n');
const page = scene(
  'product-page',
  'A real product page',
  36,
  [
    code('src', 90, 56, 1100, codeH(10, 20), PAGE, { size: 20, keys: [...enter(0.3), at(5, { hl: 1 }), at(11, { hl: 3 }), at(17, { hl: 5 }), at(22.5, { hl: 8 }), at(30, { hl: -1 })] }),
    box('r1', 60, 420, 370, 90, '🔴 product: required', { sub: 'too slow? the page fails', tone: 'bad', size: 24, keys: enter(5) }),
    box('r2', 455, 420, 370, 90, '🟡 price: nice to have', { sub: 'too slow? “price unavailable”', tone: 'warn', size: 24, keys: enter(11) }),
    box('r3', 850, 420, 370, 90, '🟢 reviews: optional', { sub: 'failed? an empty list', tone: 'ok', size: 24, keys: enter(17) }),
  ],
  [
    [0.3, 'Here’s a real product page. Each call starts on our own executor, `io`, and each one gets its own rule.'],
    [5, 'The product is required. If it takes more than 400 milliseconds, `orTimeout` fails the future.'],
    [11, 'Price is nice to have. `completeOnTimeout` waits 300 milliseconds, then answers “price unavailable”.'],
    [17, 'Reviews are optional. If that call fails, `exceptionally` returns an empty list.'],
    [22.5, 'Then `allOf` waits for all three, and `thenApply` builds the page. The `join` calls inside don’t block, because everything is already done.'],
    [30, 'Latency is now the slowest call, and a slow pricing service no longer drags the whole page down.'],
  ],
);

/* ---------- 5. four traps ---------- */
const traps = scene(
  'traps',
  'Four traps',
  34,
  [
    ...stack(
      'tr',
      [
        { text: '🏊 No executor? You get the common pool', sub: 'tiny and shared by the whole JVM: pass your own for I/O', tone: 'bad' },
        { text: '⏱️ A timeout stops the waiting, not the work', sub: '`orTimeout` and `cancel(true)` don’t interrupt: set client timeouts too', tone: 'warn' },
        { text: '📦 Errors arrive wrapped', sub: 'in a `CompletionException`: unwrap with `getCause()`', tone: 'b' },
        { text: '🔒 No `join()` inside a stage on the same small pool', sub: 'threads wait for tasks that can’t start: starvation deadlock', tone: 'bad' },
      ],
      { x: 100, y: 60, w: 1080, h: 100, gap: 14, start: 3, step: 8, size: 26 },
    ),
  ],
  [
    [0.3, 'Four traps catch almost everyone.'],
    [3, 'One: without an executor, async stages run on the common pool. It’s tiny and shared by the whole JVM, so blocking I/O there starves everyone.'],
    [11, 'Two: a timeout only stops the *waiting*. `orTimeout`, and even `cancel(true)`, don’t interrupt the running call. Put timeouts on the HTTP or database client too.'],
    [19, 'Three: exceptions arrive wrapped in a `CompletionException`. Unwrap them with `getCause`. And `allOf` doesn’t cancel the others when one fails.'],
    [27, 'Four: don’t call `join` inside a stage running on the same small pool. Every thread ends up waiting for tasks that can never start.'],
  ],
);

/* ---------- 6. compared with the alternatives ---------- */
const compare = scene(
  'compare',
  'CompletableFuture, reactive or virtual threads?',
  22,
  [
    box('c1', 60, 90, 370, 200, '`CompletableFuture`', { sub: 'async callbacks, built into the JDK\ngreat for fanning out a few calls', tone: 'a', size: 28, keys: enter(3) }),
    box('c2', 455, 90, 370, 200, 'Reactive (Reactor)', { sub: 'streams with back-pressure\nharder to read and debug', tone: 'b', size: 28, keys: enter(9.5) }),
    box('c3', 850, 90, 370, 200, 'Virtual threads', { sub: 'plain blocking code, cheap threads\nJava 21 and later', tone: 'ok', size: 28, keys: enter(15) }),
    txt('next', 140, 360, 1000, 'next video: virtual threads ▶', 26, { tone: 'ghost', keys: enter(17) }),
  ],
  [
    [0.3, 'How does this compare with the other options?'],
    [3, '`CompletableFuture` is built in and great for fanning out a few calls, but long callback chains get hard to read.'],
    [9.5, 'Reactive libraries like Reactor add streaming and back-pressure, at the cost of harder debugging.'],
    [15, 'On Java 21 and later, virtual threads let you write plain blocking code with the same speed-up. That’s the next video.'],
  ],
);

const recap = recapScene([
  ['📟  A future is a buzzer: a result that arrives later', 'A future is a buzzer: a placeholder for a result that arrives later.'],
  ['⚡  Fan out: wait for the slowest call, not the sum', 'Fan out independent calls, and you wait for the slowest one, not the sum.'],
  ['🔗  `thenApply` = map · `thenCompose` = flatMap · `allOf` = fan-in', '`thenApply` is map, `thenCompose` is flatMap, and `allOf` is the fan-in.'],
  ['🧰  Always pass your own executor for I/O', 'Always pass your own executor for I/O.'],
  ['⏱️  Timeouts on the future and on the client', 'Put timeouts on the future and on the client underneath.'],
  ['🎚️  Required or optional? Decide per dependency', 'And decide, per dependency, whether a failure breaks the page or falls back.'],
]);

const outro = outroScene({
  lab: 'Fan-out timeline',
  blurb: 'fan calls out and watch the total drop to the slowest',
  said: 'Now try it yourself: open the fan-out timeline on The Java Loom and watch the total drop to the slowest call.',
});

const spec: ExplainerSpec = {
  slug: 'completablefuture',
  title: 'CompletableFuture',
  subtitle: 'Order everything at once, then plate it when the buzzers go off',
  scenes: [intro, buzzer, fanout, vocab, threads, page, traps, compare, recap, outro],
};

export default spec;
