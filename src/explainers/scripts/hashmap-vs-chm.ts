import { at, enter, exit, move, type Actor, type ExplainerSpec, type Keyframe, type Tone } from '../engine';

/*
 * HashMap vs ConcurrentHashMap: explained from zero with a coat-check analogy.
 * Bucket numbers are the real ones HashMap computes for these names (String.hashCode, then
 * h ^ (h >>> 16), then & (n − 1)): Ann 0, Hal 2, Tom 3, Eli 3, Bob 4, Eve 5, Ivy 5, Kim 6;
 * after growing to 16 buckets Ivy goes to 13 and Kim to 14.
 */

/* ---------- small builders ---------- */

const box = (id: string, x: number, y: number, w: number, h: number, text: string, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'box',
  x,
  y,
  w,
  h,
  text,
  size: 30,
  ...extra,
});
const chip = (id: string, x: number, y: number, text: string, tone: Tone, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'chip',
  x,
  y,
  w: 96,
  h: 44,
  text,
  tone,
  size: 24,
  ...extra,
});
const txt = (id: string, x: number, y: number, w: number, text: string, size = 30, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'text',
  x,
  y,
  w,
  text,
  size,
  align: 'center',
  ...extra,
});
const emo = (id: string, x: number, y: number, text: string, size = 72, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'emoji',
  x,
  y,
  w: size * 1.6,
  text,
  size,
  ...extra,
});
const arrow = (id: string, x: number, y: number, x2: number, y2: number, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'arrow',
  x,
  y,
  x2,
  y2,
  size: 26,
  ...extra,
});
const code = (id: string, x: number, y: number, w: number, h: number, text: string, extra: Partial<Actor> = {}): Actor => ({
  id,
  kind: 'code',
  x,
  y,
  w,
  h,
  text,
  size: 26,
  ...extra,
});
/** draw an arrow from nothing to full length */
const drawIn = (t: number, d = 0.7): Keyframe[] => [
  { t: 0, draw: 0, o: 0 },
  { t, draw: 0, o: 1 },
  { t: t + d, draw: 1, e: 'out' },
];

/* ---------- the rack of hooks (buckets) ---------- */

interface Rack {
  actors: Actor[];
  /** left x of a chip sitting in bucket i, list slot j */
  cx: (i: number) => number;
  cy: (j?: number) => number;
  /** centre-top of bucket i, for arrows */
  top: (i: number) => [number, number];
  bottom: (i: number) => [number, number];
}

function rack(prefix: string, n: number, y: number, opts: { appear?: number; exit?: number; keys?: (i: number) => Keyframe[] } = {}): Rack {
  const wide = n <= 8;
  const bw = wide ? 120 : 66;
  const gap = wide ? 10 : 6;
  const x0 = (1280 - (n * (bw + gap) - gap)) / 2;
  const bh = wide ? 130 : 110;
  const cw = wide ? 96 : 58;
  const actors: Actor[] = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (bw + gap);
    const k = [...(opts.appear !== undefined ? enter(opts.appear + i * 0.06) : []), ...(opts.exit !== undefined ? exit(opts.exit) : [])];
    actors.push(box(`${prefix}b${i}`, x, y, bw, bh, '', { tone: 'ghost', keys: [...k, ...(opts.keys?.(i) ?? [])] }));
    actors.push(txt(`${prefix}n${i}`, x, y + bh + 6, bw, String(i), wide ? 22 : 18, { tone: 'ghost', keys: k }));
  }
  return {
    actors,
    cx: (i) => x0 + i * (bw + gap) + (bw - cw) / 2,
    cy: (j = 0) => y + 12 + j * 54,
    top: (i) => [x0 + i * (bw + gap) + bw / 2, y],
    bottom: (i) => [x0 + i * (bw + gap) + bw / 2, y + bh],
  };
}

/** a key chip already sitting in a bucket */
const parked = (r: Rack, id: string, name: string, i: number, j = 0, tone: Tone = 'java', keys: Keyframe[] = []): Actor =>
  chip(id, r.cx(i), r.cy(j), name, tone, { keys });

/** chips in a 16-bucket rack are narrower */
const small = { w: 58, size: 20 };

/* ---------- scenes ---------- */

const intro = {
  id: 'intro',
  title: 'HashMap vs ConcurrentHashMap',
  dur: 9,
  actors: [
    txt('t', 140, 190, 1000, 'HashMap  vs\n**ConcurrentHashMap**', 68, { weight: 800, keys: enter(0.3, 0.6) }),
    txt('s', 140, 380, 1000, 'Same idea, two rulebooks: explained from zero', 30, { tone: 'ghost', keys: enter(1.3) }),
    emo('e', 440, 450, '🧥 🎫 🪝 🧵 🔒', 52, { w: 400, keys: enter(2.2) }),
  ],
  say: [
    [0.4, 'HashMap vs ConcurrentHashMap, explained from zero in about seven minutes.'],
    [4.5, 'No prior knowledge needed. Pause whenever you like: every chapter is marked on the timeline.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const whatIsAMap = {
  id: 'map',
  title: 'What is a map?',
  dur: 26,
  actors: [
    emo('ann', 110, 190, '🙋', 84, { sub: 'Ann', keys: enter(0.3) }),
    emo('coat', 260, 205, '🧥', 64, { keys: [...enter(0.6), ...move(5, 505, 205, 1.2), ...exit(6.6), at(15, { o: 0 }), { t: 15.6, o: 1, x: 260, from: 15 }] }),
    box('counter', 440, 170, 250, 150, 'Coat check', { sub: 'the map', tone: 'java', keys: enter(1) }),
    chip('ticket', 500, 345, '🎫 Ann', 'java', { w: 140, keys: [...enter(6.6), ...move(7, 130, 345, 1.1), at(13, { glow: true }), at(16.5, { glow: false })] }),
    { id: 'panel', kind: 'panel', x: 770, y: 150, w: 440, h: 270, text: 'What the map remembers', keys: enter(1.4) },
    chip('k1', 800, 215, 'Ann', 'java', { w: 110, keys: enter(7.4) }),
    arrow('a1', 920, 237, 990, 237, { keys: drawIn(7.8) }),
    chip('v1', 1000, 215, 'red coat', 'spring', { w: 180, keys: enter(8.2) }),
    chip('k2', 800, 290, 'Bob', 'java', { w: 110, keys: enter(17.5) }),
    arrow('a2', 920, 312, 990, 312, { keys: drawIn(17.8) }),
    chip('v2', 1000, 290, 'backpack', 'spring', { w: 180, keys: enter(18.1) }),
    txt('more', 790, 365, 400, '…and a million more?', 26, { tone: 'ghost', keys: enter(19.5) }),
    code('code', 300, 450, 680, 110, 'map.put("Ann", "red coat");\nmap.get("Ann");   // → "red coat"', {
      keys: [...enter(10.5), at(10.5, { hl: 0 }), at(13, { hl: 1 }), at(16.5, { hl: -1 })],
    }),
  ],
  say: [
    [0.3, 'A **map** stores pairs: a **key** and a **value**. Think of a coat check.'],
    [5, 'You hand over your coat (the value) and get a ticket with your name on it (the key).'],
    [10.5, 'In Java that’s `put(key, value)`. Later, `get(key)` hands the value back.'],
    [16.5, 'Storing pairs is easy. The hard part is finding the right one fast, even when there are millions.'],
    [22, 'That’s the job of a **HashMap**. Let’s look behind the counter.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const R3 = rack('r', 8, 360, { appear: 0.4, keys: (i) => (i === 5 ? [at(15, { glow: true }), at(19, { glow: false })] : []) });
const hashing = {
  id: 'hashing',
  title: 'Hooks and hashing',
  dur: 36,
  actors: [
    ...R3.actors,
    chip('eve', 592, 130, 'Eve', 'java', { keys: [...enter(6), ...move(17.5, R3.cx(5), R3.cy(0), 1.1)] }),
    txt('h1', 290, 200, 700, '`"Eve".hashCode()`  =  70068', 30, { keys: [...enter(8), ...exit(18.5)] }),
    txt('h2', 290, 245, 700, 'mix the bits  →  70069', 30, { keys: [...enter(11.5), ...exit(18.5)] }),
    txt('h3', 290, 290, 700, 'keep the last 3 bits:  70069 & 7  =  **5**', 30, { keys: [...enter(14.2), ...exit(18.5)] }),
    chip('ann', 592, 130, 'Ann', 'java', { keys: [...enter(20), ...move(20.8, R3.cx(0), R3.cy(0), 1)] }),
    chip('bob', 592, 130, 'Bob', 'java', { keys: [...enter(22), ...move(22.8, R3.cx(4), R3.cy(0), 1)] }),
    txt('n1', 190, 180, 900, 'No searching: compute the number, walk straight to the hook.', 32, { tone: 'ok', keys: [...enter(25), ...exit(29)] }),
    txt('n2', 190, 180, 900, 'About the same speed with 10 keys or 10 million.', 32, { tone: 'ok', keys: enter(29.6) }),
  ],
  say: [
    [0.3, 'Behind the counter is a rack of numbered hooks. Java calls them **buckets**. This one has 8.'],
    [6, 'To choose a hook for the key "Eve", Java first turns the key into a number: its **hashCode**.'],
    [11.5, 'It mixes the bits a little, so that similar keys spread out better…'],
    [14.2, '…then keeps just the last 3 bits, because there are 8 hooks. That gives hook number 5.'],
    [20, '"Ann" works out to hook 0 and "Bob" to hook 4. Every key finds its hook the same way.'],
    [25, 'So a HashMap never searches. It calculates the hook number and goes straight there.'],
    [29.6, 'That’s why `get` and `put` take about the same time with 10 keys or 10 million.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const R4 = rack('r', 8, 360, { keys: (i) => (i === 5 ? [at(5.5, { glow: true }), at(16, { glow: false })] : []) });
const collisions = {
  id: 'collisions',
  title: 'Two keys, one hook',
  dur: 27,
  actors: [
    ...R4.actors,
    parked(R4, 'ann', 'Ann', 0),
    parked(R4, 'bob', 'Bob', 4),
    parked(R4, 'eve', 'Eve', 5),
    chip('ivy', 592, 130, 'Ivy', 'java', { keys: [...enter(1.5), ...move(5.5, R4.cx(5), R4.cy(1), 1.1), at(12, { glow: true }), at(16, { glow: false })] }),
    txt('c1', 190, 210, 900, '`"Ivy"`  →  hook **5** as well', 30, { keys: [...enter(3), ...exit(7)] }),
    txt('c2', 190, 210, 900, 'Same hook = a **collision**: keys share a short list', 30, { keys: [...enter(7.6), ...exit(11.4)] }),
    txt('c3', 190, 210, 900, 'Finding Ivy: go to hook 5, compare each key with `equals()`', 30, { keys: [...enter(12), ...exit(17.4)] }),
    txt('c4', 140, 190, 900, '8+ keys on one hook  →  the list becomes a **tree**', 30, { keys: [...enter(18), ...exit(22.6)] }),
    emo('tree', 1060, 170, '🌳', 72, { keys: [...enter(18.6), ...exit(22.6)] }),
    txt('c5', 190, 210, 900, 'A good `hashCode()` spreads keys out, so lists stay short.', 30, { tone: 'ok', keys: enter(23) }),
  ],
  say: [
    [0.3, 'What if two keys pick the same hook? Let’s add "Ivy".'],
    [3, 'Its hash also ends up at 5, so Ivy goes onto hook 5, right next to Eve.'],
    [7.6, 'That’s called a **collision**. Keys that share a hook are kept in a short list.'],
    [12, 'To find Ivy, Java goes to hook 5 and checks each key in that list with `equals()`.'],
    [18, 'If one hook ever collects 8 or more keys, the list turns into a small tree, so lookups stay fast.'],
    [23, 'A good `hashCode()` spreads keys across the hooks, so these lists stay very short.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const OLD = rack('o', 8, 150, { exit: 24 });
const NEW = rack('n', 16, 420, { appear: 9 });
/** move a chip from the old rack to the new one, shrinking it to fit */
const migrate = (r: Rack, i: number, j: number, t: number): Keyframe[] => [{ t: t + 0.9, from: t, x: r.cx(i), y: r.cy(j), w: small.w, size: small.size }];
const resize = {
  id: 'resize',
  title: 'Growing the rack',
  dur: 30,
  actors: [
    ...OLD.actors,
    ...NEW.actors,
    txt('count', 60, 62, 360, '6 keys / 8 hooks = 75%', 24, { align: 'left', tone: 'warn', keys: [at(5.4, { text: '7 keys: over 75%!', tone: 'bad' })] }),
    parked(OLD, 'ann', 'Ann', 0, 0, 'java', migrate(NEW, 0, 0, 12.5)),
    parked(OLD, 'hal', 'Hal', 2, 0, 'java', migrate(NEW, 2, 0, 13.1)),
    parked(OLD, 'tom', 'Tom', 3, 0, 'java', migrate(NEW, 3, 0, 13.7)),
    parked(OLD, 'bob', 'Bob', 4, 0, 'java', migrate(NEW, 4, 0, 14.3)),
    parked(OLD, 'eve', 'Eve', 5, 0, 'java', migrate(NEW, 5, 0, 14.9)),
    parked(OLD, 'ivy', 'Ivy', 5, 1, 'java', [...migrate(NEW, 13, 0, 15.5), at(18, { glow: true }), at(23, { glow: false })]),
    chip('kim', 1100, 80, 'Kim', 'java', { keys: [...enter(3.6), ...move(4.2, OLD.cx(6), OLD.cy(0), 1), ...migrate(NEW, 14, 0, 16.1), at(18, { glow: true }), at(23, { glow: false })] }),
    txt('g1', 140, 330, 1000, 'Build a new rack, **twice as big**: 16 hooks', 28, { keys: [...enter(9), ...exit(17.6)] }),
    txt('g2', 90, 330, 1100, 'Each key stays at the **same number** or moves **8 further**:  Ivy 5 → 13,  Kim 6 → 14', 26, { keys: [...enter(18), ...exit(23)] }),
    txt('g3', 140, 200, 1000, 'One thread? Fine.  Two threads at once?  **Trouble.**', 32, { keys: enter(24.2) }),
  ],
  say: [
    [0.3, 'Hooks fill up. A HashMap grows once it’s more than 75% full: here, more than 6 keys on 8 hooks.'],
    [4, 'Adding "Kim" makes 7 keys. Time to grow.'],
    [9, 'Java builds a new rack, twice as big: 16 hooks.'],
    [12.5, 'Then it moves every key across, using one more bit of each key’s hash to pick the new hook.'],
    [18, 'So each key either keeps its number or moves exactly 8 further. Ivy goes from 5 to 13.'],
    [24, 'Growing touches the whole table. With one thread, that’s fine. With two threads at once, it’s trouble.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

/* two threads racing on bucket 3 (used for the HashMap race and the ConcurrentHashMap rerun) */
const R6 = rack('r', 8, 330, { keys: (i) => (i === 3 ? [at(6.5, { glow: true }), at(10, { glow: false })] : []) });
const [b3x, b3y] = R6.top(3);
const race = {
  id: 'race',
  title: 'Two threads, one HashMap',
  dur: 35,
  actors: [
    ...R6.actors,
    parked(R6, 'ann', 'Ann', 0),
    parked(R6, 'bob', 'Bob', 4),
    parked(R6, 'eve', 'Eve', 5),
    chip('ta', 100, 100, 'Thread A', 'a', { w: 180, keys: [...enter(0.4), ...exit(21)] }),
    chip('tb', 1000, 100, 'Thread B', 'b', { w: 180, keys: [...enter(0.8), ...exit(21)] }),
    chip('eli', 142, 165, 'Eli', 'a', { keys: [...enter(4), ...move(10, R6.cx(3), R6.cy(0), 1), at(13.6, { strike: true, badge: 'lost', tone: 'bad' }), ...move(13.6, R6.cx(3), 520, 0.8)] }),
    chip('tom', 1042, 165, 'Tom', 'b', { keys: [...enter(4.4), ...move(12.5, R6.cx(3), R6.cy(0), 1)] }),
    arrow('la', 240, 215, b3x - 20, b3y - 6, { tone: 'a', keys: [...drawIn(6.5), ...exit(10)] }),
    arrow('lb', 1040, 215, b3x + 20, b3y - 6, { tone: 'b', keys: [...drawIn(6.5), ...exit(10)] }),
    txt('ea', 250, 250, 240, 'empty ✓', 28, { tone: 'a', keys: [...enter(7.2), ...exit(10)] }),
    txt('eb', 790, 250, 240, 'empty ✓', 28, { tone: 'b', keys: [...enter(7.2), ...exit(10)] }),
    txt('size', 440, 100, 400, 'size = 3', 30, { weight: 800, keys: [...enter(1), at(16, { text: 'size = 4   (should be 5)', tone: 'bad' })] }),
    txt('w1', 140, 175, 1000, 'No exception. No warning. Just missing data.', 34, { tone: 'bad', weight: 800, keys: [...enter(21.5), ...exit(26.6)] }),
    txt('w2', 140, 175, 1000, 'A **race condition**: two threads, one HashMap, no coordination.', 30, { keys: enter(27) }),
  ],
  say: [
    [0.3, 'Now the problem. Two threads, A and B, share one HashMap and call `put` at the same moment.'],
    [4, 'A wants to add "Eli" and B wants to add "Tom". Both keys belong on hook 3.'],
    [6.5, 'Both threads look at hook 3 at the same moment, and both see the same thing: empty.'],
    [10, 'Thread A hangs Eli on hook 3…'],
    [12.5, '…and a split second later, Thread B, still sure the hook is empty, hangs Tom there instead. Eli is gone.'],
    [16.5, 'Both threads also added 1 to the size starting from 3, so it says 4 when it should be 5.'],
    [21.5, 'No exception, no warning, no log line. Just missing data that someone finds weeks later.'],
    [27, 'That’s a **race condition**. A HashMap assumes only one thread changes it at a time.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const resizeRace = {
  id: 'resize-race',
  title: 'Growing at the same time',
  dur: 20,
  actors: [
    { id: 'pa', kind: 'panel', x: 90, y: 130, w: 500, h: 260, text: 'A’s new rack', tone: 'a', keys: enter(3) },
    { id: 'pb', kind: 'panel', x: 690, y: 130, w: 500, h: 260, text: 'B’s new rack', tone: 'b', keys: [...enter(3.4), at(8.5, { tone: 'bad' }), { t: 9.3, o: 0.35, from: 8.5 }] },
    chip('a1', 130, 210, 'Ann', 'java', { keys: enter(4.2) }),
    chip('a2', 250, 210, 'Bob', 'java', { keys: enter(4.6) }),
    chip('a3', 370, 210, 'Eve', 'java', { keys: enter(5) }),
    chip('b1', 730, 210, 'Hal', 'java', { keys: [...enter(4.4), at(8.5, { strike: true, tone: 'bad' })] }),
    chip('b2', 850, 210, 'Tom', 'java', { keys: [...enter(4.8), at(8.5, { strike: true, tone: 'bad' })] }),
    chip('b3', 970, 210, 'Kim', 'java', { keys: [...enter(5.2), at(8.5, { strike: true, tone: 'bad' })] }),
    txt('win', 90, 300, 500, 'this one is kept', 26, { tone: 'ok', keys: enter(8.5) }),
    txt('lose', 690, 300, 500, 'keys in here: gone', 26, { tone: 'bad', keys: enter(8.5) }),
    emo('loop', 380, 430, '🔁🔥', 64, { w: 160, keys: enter(13) }),
    txt('j7', 560, 440, 640, 'Java 7: a list could become a **loop**:\n`get()` spun at 100% CPU forever', 26, { align: 'left', keys: enter(13.4) }),
  ],
  say: [
    [0.3, 'It gets worse when two threads decide to grow the map at the same time.'],
    [3.5, 'Each one builds its own new rack and starts moving keys into it.'],
    [8.5, 'Only one rack ends up being used. Every key that was moved into the other one is simply gone.'],
    [13, 'In Java 7 it was even worse: a list could turn into a loop, and `get()` would spin at 100% CPU forever.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const chmRules = {
  id: 'rules',
  title: 'ConcurrentHashMap’s three rules',
  dur: 17,
  actors: [
    txt('title', 140, 90, 1000, 'ConcurrentHashMap', 52, { tone: 'spring', weight: 800, keys: enter(0.3) }),
    txt('sub', 140, 165, 1000, 'Same rack of hooks, plus three rules for sharing', 28, { tone: 'ghost', keys: enter(0.9) }),
    box('r1', 80, 250, 350, 220, '🪝 Empty hook', { sub: 'claim it in one\natomic step (CAS)', tone: 'ok', keys: enter(3) }),
    box('r2', 465, 250, 350, 220, '🔒 Used hook', { sub: 'lock only\nthat one hook', tone: 'warn', keys: enter(6.6) }),
    box('r3', 850, 250, 350, 220, '👀 Reading', { sub: 'never takes\na lock', tone: 'info', keys: enter(10.6) }),
  ],
  say: [
    [0.3, 'ConcurrentHashMap fixes this. Same rack of hooks, plus three rules for sharing it.'],
    [3, 'Rule 1: to claim an **empty** hook, use one atomic step called compare-and-swap, or **CAS**.'],
    [6.6, 'Rule 2: to add to a hook that’s **already in use**, lock just that one hook, never the whole map.'],
    [10.6, 'Rule 3: **reading** never takes a lock. Let’s watch each rule in action.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const R9 = rack('r', 8, 330, { keys: (i) => (i === 3 ? [at(15.5, { glow: true, badge: '🔒' }), at(21, { glow: false, badge: '' })] : []) });
const cas = {
  id: 'cas',
  title: 'The same race, done safely',
  dur: 32,
  actors: [
    ...R9.actors,
    parked(R9, 'ann', 'Ann', 0, 0, 'spring'),
    parked(R9, 'bob', 'Bob', 4, 0, 'spring'),
    parked(R9, 'eve', 'Eve', 5, 0, 'spring'),
    chip('ta', 100, 100, 'Thread A', 'a', { w: 180, keys: [...enter(0.4), at(8.6, { badge: 'CAS ✓' })] }),
    chip('tb', 1000, 100, 'Thread B', 'b', { w: 180, keys: [...enter(0.8), at(11, { badge: 'CAS ✗' }), at(15, { badge: '🔒 hook 3' }), at(21, { badge: '' })] }),
    chip('eli', 142, 165, 'Eli', 'a', { keys: [...enter(1.5), ...move(8.6, R9.cx(3), R9.cy(0), 1)] }),
    chip('tom', 1042, 165, 'Tom', 'b', { keys: [...enter(1.9), ...move(19, R9.cx(3), R9.cy(1), 1)] }),
    txt('casx', 330, 175, 620, 'CAS = “put my key here **only if it’s still empty**”, as one indivisible step', 24, { keys: [...enter(3.2), ...exit(8.2)] }),
    arrow('la', 240, 215, b3x - 20, b3y - 6, { tone: 'a', keys: [...drawIn(5.5), ...exit(9.6)] }),
    arrow('lb', 1040, 215, b3x + 20, b3y - 6, { tone: 'b', keys: [...drawIn(5.5), ...exit(12)] }),
    txt('nb', 760, 250, 320, 'not empty any more → retry', 22, { tone: 'warn', keys: [...enter(11.2), ...exit(15)] }),
    txt('size', 440, 100, 400, 'size = 3', 30, { weight: 800, keys: [...enter(1), at(10, { text: 'size = 4' }), at(22, { text: 'size = 5 ✓', tone: 'ok' })] }),
    txt('ok', 140, 535, 1000, 'Both keys kept. Nothing lost. Nobody else was blocked.', 30, { tone: 'ok', weight: 800, keys: enter(25.5) }),
  ],
  say: [
    [0.3, 'The same race again, this time on a ConcurrentHashMap. A adds Eli and B adds Tom, both on hook 3.'],
    [3.2, 'Hook 3 is empty, so each thread tries a CAS: “put my key here, but *only if* the hook is still empty.”'],
    [8.6, 'The CPU lets only one CAS win. Thread A’s succeeds: Eli is on the hook.'],
    [11, 'Thread B’s CAS fails, because the hook isn’t empty any more. Nothing is damaged: B simply tries again.'],
    [15, 'This time the hook is in use, so B follows rule 2: it locks hook 3, and only hook 3.'],
    [19, 'While holding that lock, B adds Tom to the list, then unlocks.'],
    [22, 'The size is counted safely as well: 5, exactly as it should be.'],
    [25.5, 'Both keys kept. Nothing lost. And no other thread had to wait.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const R10 = rack('r', 8, 330, {
  keys: (i) =>
    [0, 2, 6, 7].includes(i)
      ? [at(3.4, { badge: '🔒', tone: 'warn' }), at(7.6, { badge: '', tone: 'ghost' })]
      : i === 5
        ? [at(11.5, { badge: '🔒', tone: 'warn' }), at(19, { badge: '', tone: 'ghost' })]
        : [],
});
const writer = (id: string, i: number, name: string, label: string, tone: Tone) => [
  chip(`${id}t`, R10.cx(i) - 13, 110, label, tone, { w: 122, size: 20, keys: [...enter(1), ...exit(9)] }),
  chip(`${id}k`, R10.cx(i), 175, name, tone, { keys: [...enter(1.4), ...move(4, R10.cx(i), R10.cy(name === 'Ann' ? 1 : 0), 0.9)] }),
];
const locks = {
  id: 'locks',
  title: 'Many writers, readers never wait',
  dur: 26,
  actors: [
    ...R10.actors,
    parked(R10, 'ann', 'Ann', 0, 0, 'spring'),
    parked(R10, 'eve', 'Eve', 5, 0, 'spring'),
    ...writer('w1', 0, 'Uma', 'Thread A', 'a'),
    ...writer('w2', 2, 'Pat', 'Thread B', 'b'),
    ...writer('w3', 6, 'Sam', 'Thread C', 'c'),
    ...writer('w4', 7, 'Leo', 'Thread D', 'd'),
    txt('par', 140, 535, 1000, '4 threads, 4 different hooks: all write **at the same time**', 28, { keys: [...enter(4.6), ...exit(10.4)] }),
    chip('wr', R10.cx(5) - 40, 110, 'Thread E', 'a', { w: 176, size: 22, badge: '', keys: [...enter(11), at(11.5, { badge: 'holds 🔒 5' })] }),
    chip('rd', R10.cx(2) - 40, 110, '👀 get("Eve")', 'info', { w: 210, size: 22, keys: [...enter(12.8), at(15.6, { badge: '“Eve” ✓' })] }),
    arrow('ra', R10.cx(2) + 120, 158, R10.cx(5) + 30, 336, { tone: 'info', keys: drawIn(13.6, 1) }),
    txt('nw', 140, 535, 1000, '`get()` never waits, even while hook 5 is locked', 28, { tone: 'info', keys: [...enter(15.4), ...exit(20)] }),
    txt('fast', 140, 535, 1000, 'Most calls never block: that’s why it’s fast under heavy reads', 28, { tone: 'ok', keys: enter(20.4) }),
  ],
  say: [
    [0.3, 'Because locks are per hook, threads writing to *different* hooks never wait for each other.'],
    [3.4, 'Here, four threads write to four different hooks at the very same moment. All four go ahead.'],
    [11, 'Now Thread E is holding the lock on hook 5, and another thread calls `get("Eve")`…'],
    [15.4, '…the reader doesn’t wait at all. Reads never lock: they see the most recent finished write.'],
    [20.4, 'That’s why ConcurrentHashMap stays fast under heavy traffic: most calls never block.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const OLD2 = rack('o', 8, 150, {
  keys: (i) => {
    const t = { 7: 6.2, 6: 7, 5: 8.4, 4: 9.2, 3: 6.6, 2: 7.6, 1: 8.8, 0: 9.8 }[i] ?? 9;
    return [at(t + 0.9, { text: '→', tone: 'ghost', size: 38 })];
  },
});
const NEW2 = rack('n', 16, 420, { appear: 4.2 });
const coop = {
  id: 'coop-resize',
  title: 'Growing together',
  dur: 31,
  actors: [
    ...OLD2.actors,
    ...NEW2.actors,
    { id: 'pa', kind: 'panel', x: OLD2.cx(4) - 18, y: 136, w: 4 * 130 + 6, h: 186, text: '', tone: 'a', keys: [...enter(3), ...exit(11)] },
    { id: 'pb', kind: 'panel', x: OLD2.cx(0) - 18, y: 136, w: 4 * 130 + 6, h: 186, text: '', tone: 'b', keys: [...enter(3.3), ...exit(11)] },
    chip('ta', OLD2.cx(4) + 120, 82, 'A moves 4–7', 'a', { w: 210, size: 22, keys: [...enter(3), ...exit(11)] }),
    chip('tb', OLD2.cx(0) + 120, 82, 'B moves 0–3', 'b', { w: 210, size: 22, keys: [...enter(3.3), ...exit(11)] }),
    parked(OLD2, 'kim', 'Kim', 6, 0, 'spring', migrate(NEW2, 14, 0, 7)),
    parked(OLD2, 'eve', 'Eve', 5, 0, 'spring', migrate(NEW2, 5, 0, 8.4)),
    parked(OLD2, 'ivy', 'Ivy', 5, 1, 'spring', migrate(NEW2, 13, 0, 8.4)),
    parked(OLD2, 'bob', 'Bob', 4, 0, 'spring', migrate(NEW2, 4, 0, 9.2)),
    parked(OLD2, 'tom', 'Tom', 3, 0, 'spring', migrate(NEW2, 3, 0, 6.6)),
    parked(OLD2, 'hal', 'Hal', 2, 0, 'spring', migrate(NEW2, 2, 0, 7.6)),
    parked(OLD2, 'ann', 'Ann', 0, 0, 'spring', migrate(NEW2, 0, 0, 9.8)),
    txt('fw', 140, 70, 1000, 'Each finished hook gets a signpost **→** pointing at the new rack', 26, { keys: [...enter(13), ...exit(17.4)] }),
    chip('rd', OLD2.cx(5) - 60, 70, '👀 get("Ivy")', 'info', { w: 200, size: 22, keys: [...enter(17.4), at(21.5, { badge: '“Ivy” ✓' }), ...exit(24)] }),
    arrow('r1', OLD2.cx(5) + 40, 116, OLD2.cx(5) + 48, 152, { tone: 'info', keys: [...drawIn(18.2, 0.5), ...exit(24)] }),
    arrow('r2', OLD2.cx(5) + 48, 284, NEW2.cx(13) + 29, 424, { tone: 'info', text: 'follow →', keys: [...drawIn(19.4, 1), ...exit(24)] }),
    txt('done', 140, 70, 1000, 'Shared work, readers keep going, no keys lost', 28, { tone: 'ok', keys: enter(24.5) }),
  ],
  say: [
    [0.3, 'Growing works differently too. Instead of one thread doing all of it, threads share the work.'],
    [3, 'Each helper claims a range of hooks. Here, A takes hooks 4 to 7 and B takes 0 to 3.'],
    [6.6, 'They move keys into the new rack in parallel, locking one old hook at a time while they move it.'],
    [13, 'Every finished hook is left with a signpost pointing to the new rack, called a **ForwardingNode**.'],
    [17.4, 'A reader looking for Ivy lands on old hook 5, sees the signpost, and follows it to the new rack.'],
    [24.5, 'So the map keeps answering while it grows: no long pause, and no lost keys.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const compound = {
  id: 'compound',
  title: 'The get-then-put trap',
  dur: 30,
  actors: [
    code('bad', 140, 90, 1000, 70, 'map.put(page, map.get(page) + 1);   // count a page view', { keys: [...enter(0.4), at(14, { tone: 'bad' })] }),
    chip('ta', 160, 210, 'Thread A', 'a', { w: 180, keys: enter(3.4) }),
    chip('tb', 160, 290, 'Thread B', 'b', { w: 180, keys: enter(3.6) }),
    txt('a1', 370, 214, 420, 'get → 41', 28, { align: 'left', tone: 'a', keys: [...enter(4.4), at(9, { text: 'get → 41,  put 42' })] }),
    txt('b1', 370, 294, 420, 'get → 41', 28, { align: 'left', tone: 'b', keys: [...enter(4.8), at(9.6, { text: 'get → 41,  put 42' })] }),
    txt('n', 860, 190, 300, '42', 96, { weight: 800, tone: 'bad', keys: [...enter(10), at(19.5, { text: '43 ✓', tone: 'ok' })] }),
    txt('ns', 860, 310, 300, 'should be 43', 24, { tone: 'bad', keys: [...enter(10.3), ...exit(19)] }),
    code('good', 140, 420, 1000, 70, 'map.merge(page, 1, Integer::sum);   // one atomic step', { tone: 'ok', keys: enter(18.5) }),
    txt('also', 140, 520, 1000, 'Also atomic:  `computeIfAbsent`,  `compute`,  `putIfAbsent`', 26, { keys: enter(23.5) }),
  ],
  say: [
    [0.3, 'One more trap. ConcurrentHashMap makes each *single* call safe, but not the logic you build around it.'],
    [4.4, 'Counting page views like this: both threads read 41 at the same moment…'],
    [9, '…both add 1, and both write 42. One page view just vanished.'],
    [14, 'Every call was thread-safe on its own. The read-then-write *combination* wasn’t.'],
    [18.5, 'The fix: let the map do it in one atomic step. `merge` adds 1 while holding that hook. Now it’s 43.'],
    [23.5, 'Same idea for `computeIfAbsent`, `compute` and `putIfAbsent`: one step, no gap for another thread.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const nulls = {
  id: 'nulls',
  title: 'No nulls, and size is a snapshot',
  dur: 20,
  actors: [
    code('n', 140, 90, 1000, 110, 'chm.put("x", null);   // ❌ NullPointerException\nchm.get("x");         // null always means “not there”', { keys: [...enter(0.4), at(0.4, { hl: 0 }), at(4.6, { hl: 1 })] }),
    txt('why', 140, 225, 1000, 'With threads, `null` from `get()` must mean **absent**:\nchecking twice would be another race', 26, { keys: enter(4.8) }),
    code('s', 140, 360, 1000, 110, 'chm.size();           // a snapshot while others write\nchm.mappingCount();   // same idea, returns a long', { keys: [...enter(10), at(10, { hl: 0 }), at(15, { hl: 1 })] }),
  ],
  say: [
    [0.3, 'Two smaller differences. ConcurrentHashMap refuses null keys and null values.'],
    [4.6, 'Why? If `get()` returns null, it has to mean “not there”. Otherwise you’d need a second check, and that’s a race.'],
    [10, 'And `size()` while other threads are writing is a snapshot: an estimate of a moving target.'],
    [15, 'For very large maps there’s `mappingCount()`, which does the same but returns a long.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const choose = {
  id: 'choose',
  title: 'Which one should you use?',
  dur: 22,
  actors: [
    box('c1', 80, 120, 350, 270, 'HashMap', { sub: 'one thread only,\ne.g. a local variable\ninside a method', tone: 'java', keys: enter(2.5) }),
    box('c2', 465, 120, 350, 270, 'ConcurrentHashMap', { size: 28, sub: 'shared and changed\nby many threads:\ncaches, counters', tone: 'spring', keys: enter(7.5) }),
    box('c3', 850, 120, 350, 270, 'Map.copyOf(…)', { sub: 'shared but never\nchanged after startup:\nimmutable, no locks', tone: 'info', keys: enter(12.5) }),
    txt('avoid', 80, 450, 1120, 'Skip `Hashtable` and `Collections.synchronizedMap`: one big lock for everything', 26, { tone: 'ghost', keys: enter(16.8) }),
  ],
  say: [
    [0.3, 'So which one should you use?'],
    [2.5, 'Only one thread ever touches it, like a local variable? **HashMap**: fastest and simplest.'],
    [7.5, 'Shared and changed by several threads, like a cache or a counter? **ConcurrentHashMap**.'],
    [12.5, 'Shared but never changed after startup? An immutable map such as `Map.copyOf`: no locks needed.'],
    [16.8, 'And skip `Hashtable` and `synchronizedMap`: one big lock for everything makes every thread queue up.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const RECAP = [
  '🪝  A HashMap is a rack of hooks; `hashCode()` picks the hook',
  '💥  A shared HashMap with many writers silently loses data',
  '⚛️  ConcurrentHashMap: CAS for empty hooks, lock only the hook it changes',
  '👀  Reads never lock; growing is shared work that never blocks readers',
  '🧩  For read-then-write logic, use `merge` / `compute`, not get-then-put',
];
const recap = {
  id: 'recap',
  title: 'Recap',
  dur: 20,
  actors: [
    txt('h', 140, 70, 1000, 'Recap', 44, { weight: 800, keys: enter(0.2) }),
    ...RECAP.map((line, i) => txt(`r${i}`, 130, 150 + i * 82, 1040, line, 28, { align: 'left', keys: enter(2.5 + i * 3) })),
  ],
  say: [
    [0.3, 'Quick recap.'],
    [2.5, 'A HashMap is a rack of hooks, and the key’s hashCode picks the hook.'],
    [5.5, 'Share a plain HashMap between threads that write, and you’ll silently lose data.'],
    [8.5, 'ConcurrentHashMap claims empty hooks with CAS and locks only the hook it’s changing.'],
    [11.5, 'Reads never lock, and growing is shared work that never blocks readers.'],
    [14.5, 'And for read-then-write logic, use `merge` or `compute`, never get-then-put.'],
  ],
} satisfies ExplainerSpec['scenes'][number];

const outro = {
  id: 'outro',
  title: 'Try it yourself',
  dur: 8,
  actors: [
    txt('t', 140, 170, 1000, 'Now break it yourself', 48, { weight: 800, keys: enter(0.3) }),
    txt('u', 140, 270, 1000, 'thejavaloom.vercel.app', 44, { tone: 'java', weight: 800, keys: enter(1) }),
    txt('s', 140, 350, 1000, 'HashMap vs ConcurrentHashMap lab · race the threads, watch keys vanish', 26, { tone: 'ghost', keys: enter(1.8) }),
  ],
  say: [[0.3, 'Now try it yourself: race the threads in the HashMap vs ConcurrentHashMap lab on The Java Loom.']],
} satisfies ExplainerSpec['scenes'][number];

const spec: ExplainerSpec = {
  slug: 'hashmap-vs-concurrenthashmap',
  title: 'HashMap vs ConcurrentHashMap',
  subtitle: 'Same idea, two rulebooks: explained from zero',
  scenes: [intro, whatIsAMap, hashing, collisions, resize, race, resizeRace, chmRules, cas, locks, coop, compound, nulls, choose, recap, outro],
};

export default spec;
