import type { ExplainerSpec } from '../engine';
import type { Tone } from '../kit';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, move, outroScene, panel, recapScene, scene, stack, txt } from '../kit';

/*
 * JVM architecture & memory, explained from zero.
 * Analogy: a restaurant kitchen. Class loaders are the delivery entrance, the heap is the shared
 * cold room, each cook (thread) has a workbench (stack), and the JIT is the head chef.
 */

const intro = introScene({
  title: 'JVM Architecture\n& **Memory**',
  subtitle: 'Where your objects live, who cleans up, and why pods get OOMKilled',
  emoji: '🚚 🧊 🪵 👨‍🍳 💥',
  say: [
    [0.3, 'JVM architecture and memory, explained from zero.'],
    [3.5, 'We’ll map where your data lives, how each area fails, and why a pod with a healthy heap still gets killed.'],
  ],
});

/* ---------- 1. the kitchen ---------- */
const kitchen = scene(
  'kitchen',
  'The JVM is a kitchen',
  31,
  [
    panel('cl', 60, 70, 560, 200, '🚚 Class loaders → Metaspace', 'a', { keys: enter(3) }),
    chip('c1', 100, 150, '📄 Order.class', 'a', { keys: enter(4) }),
    chip('c2', 360, 150, '📄 Cart.class', 'a', { keys: enter(4.4) }),
    txt('cl2', 80, 215, 520, 'recipes arrive, get checked, get filed', 20, { tone: 'ghost', keys: enter(5) }),
    panel('hp', 660, 70, 560, 200, '🧊 Heap · shared by every thread', 'b', { keys: enter(10) }),
    chip('o1', 700, 150, 'Order', 'b', { keys: enter(10.6) }),
    chip('o2', 840, 150, 'Cart', 'b', { keys: enter(10.9) }),
    chip('o3', 970, 150, 'String', 'b', { keys: enter(11.2) }),
    txt('gc', 680, 215, 520, '🧹 the GC throws out what nobody uses', 20, { tone: 'ghost', keys: enter(12) }),
    panel('st', 60, 300, 560, 200, '🪵 Stacks · one per thread', 'c', { keys: enter(17) }),
    chip('s1', 100, 380, '🧑‍🍳 thread 1', 'c', { keys: enter(17.6) }),
    chip('s2', 330, 380, '🧑‍🍳 thread 2', 'c', { keys: enter(18) }),
    txt('st2', 80, 445, 520, 'locals, plus pointers into the heap', 20, { tone: 'ghost', keys: enter(19) }),
    panel('jit', 660, 300, 560, 200, '👨‍🍳 JIT compiler', 'warn', { keys: enter(24) }),
    chip('j1', 720, 380, '🔥 checkout() → machine code', 'warn', { keys: enter(25) }),
  ],
  [
    [0.3, 'Think of the JVM as a restaurant kitchen. Four parts matter.'],
    [3, '**Class loaders** are the delivery entrance. Recipes, your `.class` files, arrive, get checked, and are filed away in **Metaspace**.'],
    [10, 'The **heap** is the shared cold room where every object lives. The garbage collector throws out what nobody will use again.'],
    [17, 'Each thread is a cook with a small workbench of its own: its **stack**. It holds local variables, and pointers into the cold room.'],
    [24, 'And the **JIT compiler** is the head chef. It watches which recipes are ordered most, and turns them into fast machine code.'],
  ],
);

/* ---------- 2. stack vs heap ---------- */
const CHECKOUT = [
  'void checkout(Cart cart) {',
  '    int count = cart.size();           // lives in the stack frame',
  '    Order order = new Order(cart);     // reference on the stack, object on the heap',
  '    save(order);',
  '}',
].join('\n');
const stackHeap = scene(
  'stack-heap',
  'Stack or heap?',
  28,
  [
    code('src', 60, 56, 1160, codeH(5, 20), CHECKOUT, { size: 20, keys: [...enter(0.3), at(3.5, { hl: 1 }), at(9, { hl: 2 }), at(14.5, { hl: 3 }), at(20, { hl: -1 })] }),
    panel('sp', 60, 260, 460, 290, '🪵 Thread stack', 'c', { keys: enter(3.2) }),
    box('f1', 90, 440, 400, 84, '`checkout()`', { sub: 'count = 3 · order → ', tone: 'c', size: 24, keys: enter(3.5) }),
    box('f2', 90, 340, 400, 84, '`save()`', { sub: 'pushed on top', tone: 'c', size: 24, keys: [...enter(14.5), at(17.5, { strike: true }), ...exit(19.5)] }),
    panel('hp', 620, 260, 600, 290, '🧊 Heap', 'b', { keys: enter(9) }),
    chip('obj', 820, 380, 'Order object', 'b', { size: 26, keys: [...enter(9.3), at(22, { badge: 'lives on', glow: true })] }),
    arrow('ref', 492, 482, 816, 406, { tone: 'b', text: 'reference', keys: drawIn(10) }),
  ],
  [
    [0.3, 'Where does data live? Take this method.'],
    [3.5, 'Calling `checkout` pushes a **stack frame**. The local `count` lives right inside that frame.'],
    [9, '`new Order` creates the object on the **heap**. The frame only holds a reference to it.'],
    [14.5, 'Calling `save` pushes another frame on top. When it returns, that frame pops off and its locals are gone, instantly, with no garbage collector involved.'],
    [22, 'The Order object outlives the frame, for as long as something still points to it. Cleaning it up is the GC’s job.'],
  ],
);

/* ---------- 3. every area fails differently ---------- */
const areas = scene(
  'memory-areas',
  'Not just the heap',
  35,
  [
    ...stack(
      'm',
      [
        { text: '🧊 Heap', sub: 'objects · OutOfMemoryError: Java heap space', tone: 'b' },
        { text: '📚 Metaspace', sub: 'class metadata, off-heap · leaks when a class loader can’t be freed', tone: 'a' },
        { text: '⚙️ Code cache', sub: 'JIT machine code · when full, the JIT stops compiling', tone: 'warn' },
        { text: '🪵 Thread stacks', sub: 'about 1 MB per thread · StackOverflowError, or native OOM', tone: 'c' },
        { text: '📦 Direct memory', sub: 'NIO and Netty buffers · OOM: Direct buffer memory', tone: 'ok' },
      ],
      { x: 100, y: 60, w: 1080, h: 86, gap: 12, start: 3, step: 0, size: 26 },
    ).map((a, i) => ({ ...a, keys: enter([3, 8, 16, 22, 30][i]) })),
  ],
  [
    [0.3, 'The heap isn’t the only memory a JVM uses, and each area fails in its own way.'],
    [3, 'The heap holds objects. Fill it, and you get `OutOfMemoryError: Java heap space`.'],
    [8, '**Metaspace** holds class metadata, outside the heap. A class loader that can’t be freed, often after redeploys, leaks it until you hit a Metaspace out-of-memory error.'],
    [16, 'The **code cache** holds JIT-compiled code. If it fills up, the JIT stops compiling and everything gets slower.'],
    [22, 'Every thread reserves about a megabyte of stack. Recurse too deep and you get `StackOverflowError`. Start too many threads and native memory runs out.'],
    [30, 'And direct buffers, used by NIO and Netty, live off the heap too.'],
  ],
);

/* ---------- 4. class loading ---------- */
const loading = scene(
  'class-loading',
  'How a class gets in',
  28,
  [
    box('l1', 80, 70, 330, 110, '1 · Load', { sub: 'find the bytes', tone: 'a', size: 28, keys: enter(2.5) }),
    arrow('a1', 412, 125, 473, 125, { keys: drawIn(5.6) }),
    box('l2', 475, 70, 330, 110, '2 · Link', { sub: 'verify · prepare · resolve', tone: 'b', size: 28, keys: enter(6) }),
    arrow('a2', 807, 125, 868, 125, { keys: drawIn(11.1) }),
    box('l3', 870, 70, 330, 110, '3 · Initialise', { sub: 'static initialisers, once', tone: 'ok', size: 28, keys: enter(11.5) }),
    ...stack(
      'p',
      [
        { text: 'Bootstrap loader', sub: 'core JDK classes', tone: 'none' },
        { text: 'Platform loader', sub: 'JDK modules', tone: 'none' },
        { text: 'Application loader', sub: 'your classpath', tone: 'c' },
      ],
      { x: 340, y: 240, w: 480, h: 70, gap: 14, start: 17.5, step: 0.4, size: 24 },
    ),
    arrow('up', 860, 450, 860, 270, { tone: 'warn', text: 'ask the parent first', keys: drawIn(18.5) }),
    line('fake', 520, 'so nobody can slip in a fake `java.lang.String`', 24, { tone: 'ok', keys: enter(20) }),
  ],
  [
    [0.3, 'How does a class get in? Three steps.'],
    [2.5, '**Load**: find the bytes and create a `Class` object.'],
    [6, '**Link**: check the bytecode is safe, give static fields their default values, and resolve references lazily.'],
    [11.5, '**Initialise**: run the static initialisers, exactly once and thread-safely. That’s why the holder-class singleton works.'],
    [17.5, 'Loaders ask their parent first: application, then platform, then bootstrap. So nobody can sneak in a fake `java.lang.String`.'],
    [23.5, 'Tomcat and Spring Boot’s fat jar bend this rule on purpose, to load per-app and nested jars.'],
  ],
);

/* ---------- 5. the JIT ---------- */
const jit = scene(
  'jit',
  'Interpreter, C1, C2',
  33,
  [
    box('t0', 80, 70, 330, 120, '📖 Interpreter', { sub: 'runs at once, collects a profile', tone: 'ghost', size: 28, keys: enter(0.3) }),
    arrow('a1', 412, 130, 473, 130, { keys: drawIn(5.6) }),
    box('t1', 475, 70, 330, 120, '⚡ C1', { sub: 'quick compile, light optimisation', tone: 'b', size: 28, keys: enter(6) }),
    arrow('a2', 807, 130, 868, 130, { keys: drawIn(10.1) }),
    box('t2', 870, 70, 330, 120, '🚀 C2', { sub: 'hot code, aggressive optimisation', tone: 'ok', size: 28, keys: enter(10.5) }),
    chip('m', 160, 220, 'checkout()', 'warn', { size: 26, keys: [...enter(1), ...move(6, 555, 220), at(10.5, { glow: true }), ...move(10.5, 950, 220), at(14, { glow: false })] }),
    ...['inlining', 'escape analysis', 'lock elision', 'intrinsics'].map((s, i) => chip(`o${i}`, [140, 340, 600, 830][i], 320, s, 'ok', { keys: enter(15 + i * 0.6) })),
    chip('deopt', 440, 410, '↩️ assumption broken → deoptimise', 'bad', { keys: enter(22) }),
    line('warm', 500, 'slow first minutes after a deploy = JIT warm-up', 26, { tone: 'warn', keys: enter(27) }),
  ],
  [
    [0.3, 'Your code starts out interpreted: slow, but it runs immediately and collects a profile.'],
    [6, 'Methods that get hot are compiled by **C1**: a quick compile with light optimisation.'],
    [10.5, 'The hottest code is compiled again by **C2**, which uses the profile to optimise aggressively.'],
    [15, 'It inlines small methods, and with **escape analysis**, an object that never leaves a method may never be allocated on the heap at all.'],
    [22, 'These optimisations are bets. If an assumption breaks, the JVM **deoptimises** and falls back to slower code.'],
    [27, 'That’s why the first minutes after a deploy are slower: the JIT is still warming up. CDS and CRaC help with startup.'],
  ],
);

/* ---------- 6. how big is an object ---------- */
const B = 45; // pixels per byte
const seg = (id: string, x: number, y: number, bytes: number, text: string, tone: Tone, t: number) =>
  box(id, x, y, bytes * B, 80, text, { tone, size: 22, keys: enter(t) });
const objSize = scene(
  'object-size',
  'How big is an object?',
  24,
  [
    txt('h1', 100, 66, 1000, '`new Object()` · 16 bytes', 26, { align: 'left', keys: enter(0.3) }),
    seg('a0', 100, 110, 8, 'mark word · 8', 'warn', 4),
    seg('a1', 100 + 8 * B, 110, 4, 'class · 4', 'b', 5),
    seg('a2', 100 + 12 * B, 110, 4, 'padding · 4', 'ghost', 6),
    txt('h2', 100, 246, 1000, '`record Point(int x, int y)` · 24 bytes', 26, { align: 'left', keys: enter(11) }),
    seg('b0', 100, 290, 8, 'mark word · 8', 'warn', 11.3),
    seg('b1', 100 + 8 * B, 290, 4, 'class · 4', 'b', 11.6),
    seg('b2', 100 + 12 * B, 290, 4, 'int x · 4', 'ok', 12.4),
    seg('b3', 100 + 16 * B, 290, 4, 'int y · 4', 'ok', 12.8),
    seg('b4', 100 + 20 * B, 290, 4, 'padding · 4', 'ghost', 13.4),
    line('oops', 450, 'over ~32 GB of heap: no compressed references, so each one doubles', 24, { tone: 'warn', keys: enter(17) }),
  ],
  [
    [0.3, 'How big is an object? Even an empty `new Object()` takes 16 bytes.'],
    [4, 'An 8-byte mark word holds the hash, the lock state and the GC age. Then a 4-byte compressed pointer to its class, and padding to a multiple of 8.'],
    [11, 'A record with two ints is 24 bytes: the 12-byte header, 8 bytes of fields, and 4 bytes of padding.'],
    [17, 'And above about 32 GB of heap, references stop being compressed and double in size. A 33 GB heap can hold less than a 31 GB one.'],
  ],
);

/* ---------- 7. the pod that kept getting OOMKilled ---------- */
const MB = 0.45; // pixels per MB
const X0 = 90;
const LIMIT = X0 + 2048 * MB;
const oom = scene(
  'oomkilled',
  'The pod that kept getting OOMKilled',
  38,
  [
    box('heap', X0, 190, 1800 * MB, 90, 'heap · 1800 MB', {
      tone: 'b',
      size: 24,
      keys: [...enter(0.5), { t: 28, from: 27, w: 1434 * MB, e: 'io' }, at(27.5, { text: 'heap · 70% ≈ 1430 MB' })],
    }),
    box('meta', X0 + 1800 * MB, 190, 150 * MB, 90, '', { tone: 'a', keys: [...enter(19.5), ...move(27, X0 + 1434 * MB, 190, 1)] }),
    box('thr', X0 + 1950 * MB, 190, 400 * MB, 90, '', {
      tone: 'c',
      keys: [...enter(20.5), ...move(27, X0 + 1584 * MB, 190, 1), { t: 28, from: 27, w: 200 * MB, e: 'io' }],
    }),
    box('oth', X0 + 2350 * MB, 190, 150 * MB, 90, '', { tone: 'warn', keys: [...enter(21.5), ...move(27, X0 + 1784 * MB, 190, 1)] }),
    arrow('lim', LIMIT, 150, LIMIT, 316, { tone: 'bad', keys: drawIn(0.8) }),
    txt('liml', LIMIT - 160, 112, 320, 'pod limit · 2 GiB', 22, { tone: 'bad', keys: enter(0.8) }),
    chip('k137', 120, 110, '💥 exit 137 · OOMKilled', 'bad', { keys: [...enter(6), at(28.5, { text: '✅ no more restarts', tone: 'ok' })] }),
    chip('l1', X0, 330, '📚 Metaspace ~150 MB', 'a', { size: 22, keys: enter(19.5) }),
    chip('l2', X0 + 306, 330, '🪵 400 threads × 1 MB', 'c', { size: 22, keys: [...enter(20.5), at(27.5, { text: '🪵 bounded pool: ~200 MB' })] }),
    chip('l3', X0 + 636, 330, '⚙️ code cache, GC, buffers ~150 MB', 'warn', { size: 22, keys: enter(21.5) }),
    code('fix', X0, 410, 1100, codeH(1, 22), '-XX:MaxRAMPercentage=70  -XX:MaxMetaspaceSize=256m  -XX:+ExitOnOutOfMemoryError', { size: 22, tone: 'ok', keys: enter(27) }),
    line('nmt', 510, 'see off-heap memory: `jcmd <pid> VM.native_memory summary`', 24, { tone: 'ghost', keys: enter(33) }),
  ],
  [
    [0.3, 'A real incident. An order service on Kubernetes has a 2 GiB memory limit and an 1800 megabyte heap.'],
    [6, 'It keeps restarting with exit code 137: OOMKilled. Yet the heap never goes above 1.3 GB, and there’s no OutOfMemoryError in the logs.'],
    [13, 'Exit 137 means the Linux kernel killed the process for using too much memory in total. The JVM never got a say.'],
    [19, 'Add it up: the heap, plus Metaspace, plus four hundred threads at a megabyte each, plus code cache and buffers. About 2.5 GB.'],
    [27, 'The fix: size the heap as a share of the container, about 70 percent, cap Metaspace, and bound the thread pool that kept growing.'],
    [33, 'To see off-heap memory, turn on Native Memory Tracking and ask `jcmd` for a summary.'],
  ],
);

const recap = recapScene([
  ['🗺️  Heap · stacks · Metaspace · code cache · direct memory', 'The JVM has several memory areas: the heap, stacks, Metaspace, the code cache and direct memory.'],
  ['🪵  Frames vanish on return; heap objects wait for the GC', 'Stack frames vanish when a method returns. Heap objects wait for the garbage collector.'],
  ['🔥  Interpreter → C1 → C2: the first minutes are warm-up', 'Code goes from the interpreter to C1 to C2, so the first minutes after a deploy are warm-up.'],
  ['📏  An empty object is 16 bytes; mind the ~32 GB line', 'An empty object takes 16 bytes, and heaps above about 32 GB lose compressed references.'],
  ['💥  Exit 137: the kernel killed you, so look off-heap', 'Exit 137 means the kernel killed you on total memory, so look off the heap.'],
  ['📐  In containers: `MaxRAMPercentage` ≈ 70, not a fixed heap', 'In containers, size the heap as a percentage, around 70, not as a fixed number.'],
]);

const outro = outroScene({
  lab: 'Container memory budget',
  blurb: 'fit the heap, threads and off-heap memory inside a pod',
  said: 'Now try it yourself: open the container memory budget on The Java Loom, and fit everything inside the pod.',
});

const spec: ExplainerSpec = {
  slug: 'jvm-architecture-memory',
  title: 'JVM Architecture & Memory',
  subtitle: 'Where your objects live, who cleans up, and why pods get OOMKilled',
  scenes: [intro, kitchen, stackHeap, areas, loading, jit, objSize, oom, recap, outro],
};

export default spec;
