import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, emo, enter, exit, introScene, line, move, outroScene, panel, recapScene, scene, show, stack, txt } from '../kit';

/*
 * Locks, synchronizers & deadlocks, explained from zero.
 * Analogy: a lock is the single key to a meeting room. The code inside the room is the critical section.
 */

const intro = introScene({
  title: 'Locks, Synchronizers\n& **Deadlocks**',
  subtitle: 'One key per room, and how two threads end up waiting forever',
  emoji: '🔑 🔒 🧵 🧰 💀',
  say: [
    [0.3, 'Locks, synchronizers and deadlocks, explained from zero.'],
    [3.5, 'We’ll see how threads take turns, and how two of them can end up waiting for each other forever.'],
  ],
});

/* ---------- 1. one key per room ---------- */
const room = scene(
  'room',
  'One key per room',
  26,
  [
    panel('room', 420, 90, 440, 300, '🚪 The room: the critical section', 'none', { keys: enter(0.4) }),
    txt('state', 440, 330, 400, 'shared state: `balance`', 22, { tone: 'ghost', keys: enter(0.8) }),
    chip('key', 960, 130, '🔑 the lock', 'warn', { keys: [...enter(0.8), ...move(4, 610, 260, 0.8)] }),
    txt('hook', 940, 185, 200, 'free key', 20, { tone: 'ghost', keys: show(0.8, 4) }),
    chip('ta', 120, 160, 'Thread A', 'a', { keys: [...enter(1.5), ...move(4, 566, 190, 0.8), ...move(14, 980, 420, 0.9), ...exit(17)] }),
    chip('tb', 120, 270, 'Thread B', 'b', { keys: [...enter(8.5), at(9, { badge: 'waits at the door', glow: true }), at(14.9, { badge: '', glow: false }), ...move(14.9, 566, 190, 0.9)] }),
    line('me', 470, 'Only the key holder runs the code inside: **mutual exclusion**', 26, { tone: 'ok', keys: enter(16) }),
  ],
  [
    [0.3, 'A lock is like the single key to a meeting room.'],
    [4, 'Thread A takes the key and goes in. The code inside the room is the **critical section**.'],
    [8.5, 'Thread B arrives and finds no key. It waits at the door.'],
    [14, 'A leaves and the key passes to B. Only one thread is ever inside: that’s **mutual exclusion**.'],
    [20.5, 'Java gives you this key in two flavours: `synchronized` and `ReentrantLock`.'],
  ],
);

/* ---------- 2. synchronized ---------- */
const WALLET = [
  'class Wallet {',
  '  private long balance;',
  '',
  '  synchronized void debit(long amt) {',
  '    if (amt > balance) throw new NoFunds();',
  '    balance -= amt;',
  '  }',
  '}',
].join('\n');
const sync = scene(
  'synchronized',
  'synchronized: the automatic key',
  29,
  [
    code('src', 50, 80, 720, codeH(8), WALLET, { keys: [...enter(0.4), at(2.5, { hl: 3 }), at(9.5, { hl: 4 }), at(14, { hl: 3 })] }),
    ...stack(
      's',
      [
        { text: '🔑 Taken on the way in', tone: 'a' },
        { text: '↩️ Given back on the way out', sub: 'even when an exception is thrown', tone: 'ok' },
        { text: '🔁 Reentrant', sub: 'the holder can enter again', tone: 'b' },
      ],
      { x: 820, y: 80, w: 410, h: 96, start: 5.5, step: 4.2, size: 24 },
    ),
    chip('hold', 880, 420, 'hold count: 0', 'none', {
      size: 26,
      keys: [...enter(19.5), at(20.5, { text: 'hold count: 1' }), at(21.8, { text: 'hold count: 2', glow: true }), at(23.1, { text: 'hold count: 1', glow: false }), at(24.4, { text: 'hold count: 0 · free', tone: 'ok' })],
    }),
  ],
  [
    [0.3, 'The simplest lock is `synchronized`. Mark a method or a block, and Java handles the key for you.'],
    [5.5, 'The key is taken when a thread enters the method, and given back when it leaves...'],
    [9.5, '...even if the code throws an exception halfway. You can’t forget to unlock.'],
    [14, 'It’s also **reentrant**. If `debit` calls another synchronized method on the same wallet, the same thread simply goes in again.'],
    [20.5, 'Java counts the holds: one, two, back to one, and only at zero is the key really free.'],
  ],
);

/* ---------- 3. ReentrantLock ---------- */
const RLOCK = [
  'final ReentrantLock lock = new ReentrantLock();',
  '',
  'void debit(long amt) {',
  '  lock.lock();',
  '  try {',
  '    balance -= amt;',
  '  } finally {',
  '    lock.unlock();      // always!',
  '  }',
  '}',
].join('\n');
const reentrant = scene(
  'reentrant-lock',
  'ReentrantLock: you hold the key',
  30,
  [
    code('src', 50, 70, 720, codeH(10, 22), RLOCK, { size: 22, keys: [...enter(0.4), at(3.5, { hl: 3 }), at(5.5, { hl: 7 }), at(10.5, { hl: -1 })] }),
    ...stack(
      'f',
      [
        { text: '`tryLock(2, SECONDS)`', sub: 'give up after a timeout', tone: 'a' },
        { text: '`lockInterruptibly()`', sub: 'stop waiting when interrupted', tone: 'b' },
        { text: '`new ReentrantLock(true)`', sub: 'fair: first come, first served', tone: 'c' },
        { text: '`lock.newCondition()`', sub: 'several named waiting rooms', tone: 'ok' },
      ],
      { x: 810, y: 70, w: 420, h: 88, gap: 10, start: 10.5, step: 2.6, size: 22 },
    ),
    line('why', 470, 'Pick it for the features, not for speed', 28, { tone: 'warn', keys: enter(21.5) }),
  ],
  [
    [0.3, '`ReentrantLock` does the same job, but you handle the key yourself.'],
    [3.5, 'You call `lock()`, and you **must** call `unlock()` in a `finally` block. Forget it once, and that key is gone for good.'],
    [10.5, 'In return you get extras. `tryLock` waits at most a few seconds, then gives up.'],
    [13.1, 'A waiting thread can be interrupted instead of hanging.'],
    [15.7, 'A fair mode serves threads in the order they arrived, at some cost in speed.'],
    [18.3, 'And you can create several conditions, which we’ll see next.'],
    [21.5, 'Modern `synchronized` is fast, so choose `ReentrantLock` for these features, not for performance.'],
  ],
);

/* ---------- 4. conditions and spurious wakeups ---------- */
const TAKE = [
  'T take() throws InterruptedException {',
  '  lock.lockInterruptibly();',
  '  try {',
  '    while (items.isEmpty())',
  '      notEmpty.await();   // lets go of the lock',
  '    return items.removeFirst();',
  '  } finally { lock.unlock(); }',
  '}',
].join('\n');
const conditions = scene(
  'conditions',
  'Waiting for a condition',
  24,
  [
    code('src', 50, 80, 760, codeH(8, 22), TAKE, { size: 22, keys: [...enter(0.4), at(6, { hl: 4 }), at(11, { hl: 3 })] }),
    box('if', 860, 100, 360, 110, '`if`: checks once', { tone: 'bad', size: 24, sub: 'wakes up and trusts it blindly', keys: [...enter(12), at(14.5, { strike: true })] }),
    box('wh', 860, 250, 360, 110, '`while`: checks every time', { tone: 'ok', size: 24, sub: 'woke up? look again', keys: enter(15) }),
    line('rule', 450, 'Always wait inside a `while` loop', 28, { tone: 'ok', keys: enter(18) }),
  ],
  [
    [0.3, 'A lock can also hand out **conditions**: named waiting rooms. Here, `take` waits until the queue has an item.'],
    [6, '`await` lets go of the lock while it waits, so a producer can get in and add an item.'],
    [11, 'Notice the `while`, not an `if`. A thread can wake up with no signal at all. That’s a **spurious wakeup**.'],
    [18, 'Or another thread grabs the item first. So always check the condition again, in a loop.'],
  ],
);

/* ---------- 5. read-write and optimistic locks ---------- */
const rw = scene(
  'read-write',
  'Many readers, one writer',
  31,
  [
    panel('room', 380, 70, 540, 210, '📖 Read-write lock', 'none', { keys: enter(0.3) }),
    chip('r1', 420, 140, 'Reader 1', 'b', { keys: [...enter(1.5), ...move(12.5, 1060, 90, 0.8), ...exit(13.6)] }),
    chip('r2', 590, 140, 'Reader 2', 'b', { keys: [...enter(2.2), ...move(12.5, 1060, 150, 0.8), ...exit(13.6)] }),
    chip('r3', 760, 140, 'Reader 3', 'b', { keys: [...enter(2.9), ...move(12.5, 1060, 210, 0.8), ...exit(13.6)] }),
    chip('w', 110, 140, 'Writer', 'a', { keys: [...enter(7.5), at(8, { badge: 'waits for readers', glow: true }), at(13.4, { badge: '', glow: false }), ...move(13.4, 590, 140, 0.8)] }),
    chip('r4', 110, 210, 'Reader 4', 'b', { keys: [...enter(15), at(15.5, { badge: 'waits' })] }),
    box('o1', 60, 370, 340, 100, 'Read with no lock', { sub: '`tryOptimisticRead()`', tone: 'b', size: 24, keys: enter(18.5) }),
    arrow('a1', 404, 420, 466, 420, { keys: drawIn(20) }),
    box('o2', 470, 370, 340, 100, 'Check the stamp', { sub: '`validate(stamp)`', tone: 'warn', size: 24, keys: enter(20.5) }),
    arrow('a2', 814, 420, 876, 420, { keys: drawIn(23) }),
    box('o3', 880, 370, 340, 100, 'Changed? Read again', { sub: 'under a real read lock', tone: 'ok', size: 24, keys: enter(23.5) }),
    txt('sl', 60, 330, 220, '`StampedLock`', 24, { align: 'left', tone: 'ghost', keys: enter(18.5) }),
  ],
  [
    [0.3, 'Many workloads read far more than they write. A **read-write lock** lets many readers in at once.'],
    [7.5, 'A writer has to wait until every reader has left...'],
    [12.5, '...and while it writes, it’s alone. New readers wait at the door.'],
    [18.5, '`StampedLock` goes further with **optimistic reads**: read without taking any lock at all...'],
    [23.2, '...then check the stamp. If a write happened meanwhile, read again under a real read lock.'],
    [27.5, 'It’s fast, but not reentrant, so keep it for tiny, read-heavy sections.'],
  ],
);

/* ---------- 6. AQS ---------- */
const aqs = scene(
  'aqs',
  'One engine underneath: AQS',
  25,
  [
    panel('p', 80, 70, 1120, 210, '🧱 AbstractQueuedSynchronizer (AQS)', 'none', { keys: enter(0.3) }),
    box('state', 120, 130, 320, 110, '`volatile int state`', { tone: 'warn', size: 24, sub: 'one number', keys: enter(5) }),
    txt('ql', 500, 120, 660, 'a first-in, first-out queue of parked threads', 22, { tone: 'ghost', keys: enter(8.5) }),
    chip('q1', 520, 170, 'Thread 2 💤', 'b', { keys: enter(9) }),
    chip('q2', 720, 170, 'Thread 3 💤', 'b', { keys: enter(9.4) }),
    chip('q3', 920, 170, 'Thread 4 💤', 'b', { keys: enter(9.8) }),
    box('m1', 80, 360, 360, 120, '`ReentrantLock`', { sub: 'state = hold count', tone: 'a', size: 24, keys: enter(13) }),
    box('m2', 460, 360, 360, 120, '`Semaphore`', { sub: 'state = permits left', tone: 'c', size: 24, keys: enter(16) }),
    box('m3', 840, 360, 360, 120, '`CountDownLatch`', { sub: 'state = count to zero', tone: 'ok', size: 24, keys: enter(19) }),
    arrow('u1', 260, 356, 260, 284, { keys: drawIn(13.3) }),
    arrow('u2', 640, 356, 640, 284, { keys: drawIn(16.3) }),
    arrow('u3', 1020, 356, 1020, 284, { keys: drawIn(19.3) }),
  ],
  [
    [0.3, 'Under the hood, most of these tools share one engine: **AQS**, the AbstractQueuedSynchronizer.'],
    [5, 'It’s just one `volatile int`, called the state...'],
    [8.5, '...plus a first-in, first-out queue of threads that are parked, waiting their turn.'],
    [13, 'Each tool reads that number its own way. For `ReentrantLock`, it’s the hold count.'],
    [16, 'For a `Semaphore`, it’s the permits left.'],
    [19, 'For a `CountDownLatch`, it’s the count down to zero. Same engine, different meaning.'],
  ],
);

/* ---------- 7. the synchronizer toolbox ---------- */
const toolbox = scene(
  'toolbox',
  'The synchronizer toolbox',
  30,
  [
    box('t1', 80, 70, 540, 150, '⏳ `CountDownLatch`', { sub: 'wait until N things happened · once', tone: 'a', size: 28, keys: enter(3.5) }),
    box('t2', 660, 70, 540, 150, '🚧 `CyclicBarrier`', { sub: 'N threads meet, then all go on · repeats', tone: 'b', size: 28, keys: enter(9) }),
    box('t3', 80, 250, 540, 150, '🎟️ `Semaphore`', { sub: 'at most N at a time · a cap on calls', tone: 'c', size: 28, keys: enter(15) }),
    box('t4', 660, 250, 540, 150, '📬 `BlockingQueue`', { sub: 'producers hand work to consumers', tone: 'ok', size: 28, keys: enter(20) }),
    line('k', 460, 'Pick by the shape of the waiting', 28, { tone: 'warn', keys: enter(25) }),
  ],
  [
    [0.3, 'On top of that engine sits a toolbox. Pick a tool by the shape of the waiting.'],
    [3.5, '`CountDownLatch`: wait until N things have happened, like services finishing start-up. It only works once.'],
    [9, '`CyclicBarrier`: N threads wait for each other, then all go on together. It resets, so it works round after round.'],
    [15, '`Semaphore`: at most N threads at a time. For example, a cap on calls to a slow downstream service.'],
    [20, '`BlockingQueue`: producers hand work to consumers. A bounded queue pushes back when it’s full.'],
    [25, 'Reach for these before you write your own `wait` and `notify` code.'],
  ],
);

/* ---------- 8. deadlock ---------- */
const TRANSFER = ['void transfer(Wallet from, Wallet to, long amt) {', '  synchronized (from) {', '    synchronized (to) { from.debit(amt); to.credit(amt); }', '  }', '}'].join('\n');
const deadlock = scene(
  'deadlock',
  'Deadlock',
  30,
  [
    code('src', 140, 110, 1000, codeH(5), TRANSFER, { keys: [...enter(0.4), at(2.5, { hl: 1 }), at(4.5, { hl: 2 }), ...exit(7.4)] }),
    box('w3', 160, 110, 300, 120, '💼 Wallet 3', { tone: 'none', keys: [...enter(8), at(11.8, { tone: 'a', glow: true }), at(14, { glow: false })] }),
    box('w7', 820, 110, 300, 120, '💼 Wallet 7', { tone: 'none', keys: [...enter(8.2), at(12.3, { tone: 'b', glow: true }), at(14, { glow: false })] }),
    chip('ta', 180, 400, 'Thread A · 3 → 7', 'a', { keys: enter(8.5) }),
    chip('tb', 840, 400, 'Thread B · 7 → 3', 'b', { keys: enter(9) }),
    arrow('h3', 308, 396, 308, 236, { tone: 'ok', text: 'holds', keys: drawIn(11.5) }),
    arrow('h7', 968, 396, 968, 236, { tone: 'ok', text: 'holds', keys: drawIn(12) }),
    arrow('wa', 440, 400, 830, 236, { tone: 'bad', keys: drawIn(14.5) }),
    arrow('wb', 840, 400, 450, 236, { tone: 'bad', keys: drawIn(15) }),
    emo('skull', 595, 470, '💀', 56, { keys: enter(19) }),
  ],
  [
    [0.3, 'Now the scary part: **deadlock**. Here’s a money transfer that locks the sender’s wallet, then the receiver’s.'],
    [8, 'Thread A moves money from wallet 3 to wallet 7. At the same moment, Thread B moves money from 7 to 3.'],
    [11.5, 'A locks wallet 3. B locks wallet 7.'],
    [14.5, 'Now A wants 7, which B holds. And B wants 3, which A holds.'],
    [19, 'Neither will ever let go, so both wait forever. The CPU sits idle while requests pile up and health checks fail.'],
    [25, 'It rarely shows up in tests, and often under peak load, because the timing has to line up.'],
  ],
);

/* ---------- 9. four conditions ---------- */
const coffman = scene(
  'four-conditions',
  'A deadlock needs all four',
  23,
  [
    txt('h', 140, 66, 1000, 'A deadlock needs all four at once', 32, { weight: 800, keys: enter(0.3) }),
    ...stack(
      'c',
      [
        { text: '1 · Mutual exclusion', sub: 'one thread per lock' },
        { text: '2 · Hold and wait', sub: 'keep one lock, wait for another' },
        { text: '3 · No preemption', sub: 'nobody can take a lock away' },
        { text: '4 · Circular wait', sub: 'A waits for B, B waits for A', tone: 'bad' },
      ],
      { x: 260, y: 130, w: 760, h: 80, gap: 14, start: 3, step: 3.5, size: 24 },
    ),
    line('k', 520, 'Break any one, and deadlock can’t happen', 28, { tone: 'ok', keys: enter(17) }),
  ],
  [
    [0.3, 'A deadlock needs four things at once.'],
    [3, '**Mutual exclusion**: only one thread can hold a lock.'],
    [6.5, '**Hold and wait**: a thread keeps one lock while waiting for another.'],
    [10, '**No preemption**: nobody can take a lock away from its holder.'],
    [13.5, '**Circular wait**: A waits for B, and B waits for A.'],
    [17, 'Break any one of the four and deadlock can’t happen. The easiest one to break is the circle.'],
  ],
);

/* ---------- 10. the fix: lock ordering ---------- */
const ORDERED = [
  'void transfer(Wallet from, Wallet to, long amt) {',
  '  Wallet first  = from.id() < to.id() ? from : to;',
  '  Wallet second = first == from ? to : from;',
  '  synchronized (first) {',
  '    synchronized (second) { from.debit(amt); to.credit(amt); }',
  '  }',
  '}',
].join('\n');
const ordering = scene(
  'lock-ordering',
  'The fix: one global lock order',
  29,
  [
    code('src', 140, 60, 1000, codeH(7, 22), ORDERED, { size: 22, keys: [...enter(0.4), at(4, { hl: 1 }), at(6.5, { hl: 3 })] }),
    chip('fa', 459, 370, 'Thread A: lock 3, then 7', 'a', { keys: enter(6.5) }),
    chip('fb', 459, 450, 'Thread B: lock 3, then 7', 'b', { keys: [...enter(7), at(11, { badge: 'waits, holding nothing', glow: true }), at(16.5, { glow: false })] }),
    line('alt', 530, '⏱️ Or `tryLock(1, SECONDS)`: give up, back off, retry', 24, { tone: 'ghost', keys: enter(17) }),
  ],
  [
    [0.3, 'The fix: always take locks in the **same global order**. Here, the wallet with the lower id goes first.'],
    [6.5, 'Now both transfers lock wallet 3 first, then wallet 7.'],
    [11, 'If B arrives second, it waits for wallet 3 while holding nothing. No circle, so no deadlock.'],
    [17, 'Another option is `tryLock` with a timeout. If you can’t get the second lock, let go of the first, back off and retry.'],
    [23.5, 'And never call unknown code, like listeners or remote calls, while holding a lock.'],
  ],
);

/* ---------- 11. diagnosing in production ---------- */
const DUMP = [
  '$ jcmd <pid> Thread.print',
  'Found one Java-level deadlock:',
  '"http-nio-8080-exec-12": waiting to lock (a Wallet id=7),',
  '   which is held by "http-nio-8080-exec-31"',
  '"http-nio-8080-exec-31": waiting to lock (a Wallet id=3),',
  '   which is held by "http-nio-8080-exec-12"',
].join('\n');
const prod = scene(
  'production',
  'Finding it in production',
  31,
  [
    code('dump', 140, 60, 1000, codeH(6, 20), DUMP, { size: 20, keys: [...enter(0.4), at(5, { hl: 1 }), at(8, { hl: 2 }), at(9.5, { hl: 4 }), at(11, { hl: -1 })] }),
    box('cont', 80, 340, 540, 140, '🔍 Slow, not stuck?', { sub: 'that’s contention: JFR monitor events\nor async-profiler in lock mode', tone: 'b', size: 26, keys: enter(11) }),
    box('pods', 660, 340, 540, 140, '🗄️ Several pods?', { sub: 'a Java lock protects one JVM:\nput the rule in the database', tone: 'warn', size: 26, keys: enter(18.5) }),
  ],
  [
    [0.3, 'In production, take a thread dump with `jcmd Thread.print`, or `jstack`.'],
    [5, 'The JVM finds the cycle for you: “Found one Java-level deadlock”, with who holds what and who waits for what.'],
    [11, 'If threads aren’t stuck but just slow, that’s **contention**. JFR’s monitor events, or async-profiler in lock mode, show which lock is hot.'],
    [18.5, 'One last catch: a Java lock only protects one JVM. Run three pods, and each pod has its own copy of the lock.'],
    [24.5, 'So for money, put the rule in the database: an atomic `UPDATE … WHERE balance >= amount`, or row locks taken in id order.'],
  ],
);

const recap = recapScene([
  ['🔑  A lock is one key: keep the critical section tiny', 'A lock is one key to a room. Keep the code inside it small.'],
  ['🔒  `synchronized` by default; `ReentrantLock` for its extras', 'Default to `synchronized`. Use `ReentrantLock` when you need `tryLock`, timeouts, interruptible waits or several conditions.'],
  ['🔁  `unlock()` in `finally`, `await()` in a `while` loop', 'Always unlock in a `finally` block, and always wait inside a `while` loop.'],
  ['🧰  Latch · Barrier · Semaphore · BlockingQueue: pick by shape', 'Latch for once, barrier for rounds, semaphore for a cap, blocking queue for hand-offs.'],
  ['💀  Deadlock is a cycle: one lock order everywhere breaks it', 'A deadlock is a cycle of waiting. Take locks in the same order everywhere, and the cycle can’t form.'],
  ['🗄️  Several instances? The real lock lives in the database', 'And with several instances, the real lock belongs in the database.'],
]);

const outro = outroScene({
  lab: 'Deadlock lab',
  blurb: 'cross two transfers, then fix them with lock ordering',
  said: 'Now try it yourself: open the deadlock lab on The Java Loom, cause a deadlock, then fix it with lock ordering.',
});

const spec: ExplainerSpec = {
  slug: 'locks-synchronizers',
  title: 'Locks, Synchronizers & Deadlocks',
  subtitle: 'One key per room, and how two threads end up waiting forever',
  scenes: [intro, room, sync, reentrant, conditions, rw, aqs, toolbox, deadlock, coffman, ordering, prod, recap, outro],
};

export default spec;
