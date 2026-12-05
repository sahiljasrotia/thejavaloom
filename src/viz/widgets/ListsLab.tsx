import { useState, type ReactNode } from 'react';
import { Btn, Group, Playground, Row, Seg, Slider, Toggle, fmt, type LogEntry, type LogLevel, type Scenario } from '../kit';

type Mode = 'arraylist' | 'linked' | 'deque' | 'heap';
const MODE_LABEL: Record<Mode, string> = { arraylist: 'ArrayList', linked: 'LinkedList', deque: 'ArrayDeque', heap: 'PriorityQueue' };

/* small shared helpers ------------------------------------------------ */
type Log = { level: LogLevel; text: string }[];
const toEntries = (log: Log): LogEntry[] => log.map((l, i) => ({ t: i + 1, level: l.level, text: l.text })).reverse();
const Cell = ({ v, cls, sub, title }: { v: ReactNode; cls?: string; sub?: ReactNode; title?: string }) => (
  <span title={title} style={{ display: 'inline-grid', justifyItems: 'center', gap: 2 }}>
    <span className={`vz-cell ${cls ?? ''}`} style={{ minWidth: 30, fontSize: '0.7rem', fontWeight: 600 }}>
      {v}
    </span>
    {sub !== undefined && <small style={{ fontSize: '0.6rem', color: 'var(--text-faint)' }}>{sub}</small>}
  </span>
);
function ModeSwitch({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return (
    <Group title="Structure">
      <Row label="">
        <Seg value={mode} options={['arraylist', 'linked', 'deque', 'heap'] as const} labels={MODE_LABEL} onChange={setMode} />
      </Row>
    </Group>
  );
}

/* ArrayList ------------------------------------------------------------ */
interface AL {
  arr: (number | null)[]; // backing array (length = capacity)
  size: number;
  next: number;
  resizes: number;
  copied: number; // elements copied by resizes
  shifted: number; // elements moved by inserts/removes
  hl: number[]; // highlighted indices from the last op
  hlKind: 'ok' | 'warn' | 'bad';
  log: Log;
}
const alInit = (cap: number | null): AL => ({ arr: cap ? Array(cap).fill(null) : [], size: 0, next: 1, resizes: 0, copied: 0, shifted: 0, hl: [], hlKind: 'ok', log: [{ level: 'info', text: cap ? `new ArrayList<>(${cap}) → Object[${cap}]` : 'new ArrayList<>() → empty array; 10 slots are allocated on the first add' }] });
function alGrow(s: AL, min: number): AL {
  const old = s.arr.length;
  if (min <= old) return s;
  const cap = old === 0 ? Math.max(10, min) : Math.max(min, old + (old >> 1));
  const arr: (number | null)[] = Array(cap).fill(null);
  for (let i = 0; i < s.size; i++) arr[i] = s.arr[i];
  return { ...s, arr, resizes: s.resizes + (old ? 1 : 0), copied: s.copied + s.size, log: [...s.log, { level: old ? 'warn' : 'info', text: old ? `full (${old}) → grow to ${cap} = ${old} + ${old} >> 1 · System.arraycopy of ${s.size} elements` : `first add → allocate Object[${cap}]` }] };
}
function alAdd(s0: AL, at: number | null): AL {
  let s = alGrow(s0, s0.size + 1);
  const arr = [...s.arr];
  const v = s.next;
  if (at === null || at >= s.size) {
    arr[s.size] = v;
    return { ...s, arr, size: s.size + 1, next: v + 1, hl: [s.size], hlKind: 'ok', log: [...s.log, { level: 'ok', text: `add(${v}) → slot ${s.size}: O(1)` }] };
  }
  for (let i = s.size; i > at; i--) arr[i] = arr[i - 1];
  arr[at] = v;
  const moved = s.size - at;
  s = { ...s, arr, size: s.size + 1, next: v + 1, shifted: s.shifted + moved, hl: Array.from({ length: moved + 1 }, (_, i) => at + i), hlKind: moved > 5 ? 'bad' : 'warn' };
  return { ...s, log: [...s.log, { level: moved > 5 ? 'err' : 'warn', text: `add(${at}, ${v}) → shift ${moved} element${moved === 1 ? '' : 's'} right: O(n)` }] };
}
function alRemoveFirst(s: AL): AL {
  if (!s.size) return { ...s, log: [...s.log, { level: 'info', text: 'remove(0) on an empty list → IndexOutOfBoundsException' }] };
  const arr = [...s.arr];
  const v = arr[0];
  for (let i = 0; i < s.size - 1; i++) arr[i] = arr[i + 1];
  arr[s.size - 1] = null;
  const moved = s.size - 1;
  return { ...s, arr, size: s.size - 1, shifted: s.shifted + moved, hl: Array.from({ length: moved }, (_, i) => i), hlKind: moved > 5 ? 'bad' : 'warn', log: [...s.log, { level: moved > 5 ? 'err' : 'warn', text: `remove(0) → ${v}, shift ${moved} element${moved === 1 ? '' : 's'} left: O(n)` }] };
}

function ArrayListMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [presize, setPresize] = useState(false);
  const [s, setS] = useState<AL>(() => alInit(null));
  const reset = (p = presize) => setS(alInit(p ? 32 : null));
  const many = (n: number, at: number | null) => setS((x) => Array.from({ length: n }).reduce<AL>((a) => alAdd(a, at), x));
  const scenarios: Scenario[] = [
    { id: 'grow', label: 'Add 30 elements to new ArrayList<>()', tag: 'basics', note: 'Capacity goes 10 → 15 → 22 → 33: three resizes, each copying everything so far. Amortised O(1) per add, but the copies are real work.', run: () => { setPresize(false); setS(Array.from({ length: 30 }).reduce<AL>((a) => alAdd(a, null), alInit(null))); } },
    { id: 'presize', label: 'Same 30 adds, pre-sized to 32', tag: 'fix', note: 'new ArrayList<>(32): one allocation, zero resizes, zero copies.', run: () => { setPresize(true); setS(Array.from({ length: 30 }).reduce<AL>((a) => alAdd(a, null), alInit(32))); } },
    { id: 'front', label: 'Insert at index 0, twenty times', tag: 'failure', note: 'Every add(0, x) shifts the whole list one slot right: the shifted count grows quadratically.', run: () => { setPresize(false); setS(Array.from({ length: 20 }).reduce<AL>((a) => alAdd(a, 0), alInit(null))); } },
    { id: 'drain', label: 'Drain from the front with remove(0)', tag: 'failure', note: 'Using an ArrayList as a FIFO queue: each remove(0) shifts everything left. Use ArrayDeque.', run: () => { setPresize(false); let a = Array.from({ length: 16 }).reduce<AL>((x) => alAdd(x, null), alInit(null)); for (let i = 0; i < 8; i++) a = alRemoveFirst(a); setS(a); } },
  ];
  return (
    <Playground
      id="lists-arraylist"
      title="ArrayList"
      metrics={[
        { label: 'size', value: s.size },
        { label: 'capacity', value: s.arr.length },
        { label: 'resizes', value: s.resizes, tone: s.resizes > 2 ? 'warn' : '' },
        { label: 'copied by resizes', value: s.copied, tone: s.copied > 30 ? 'warn' : '' },
        { label: 'shifted by inserts/removes', value: s.shifted, tone: s.shifted > 50 ? 'bad' : s.shifted ? 'warn' : 'ok' },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>Object[{s.arr.length}] backing array</span>
            <span className="vz-muted">{s.arr.length - s.size} unused slots</span>
          </div>
          <div className="vz-flex" style={{ gap: 3 }}>
            {s.arr.length === 0 && <span className="vz-muted">empty array (no slots yet)</span>}
            {s.arr.map((v, i) => (
              <Cell key={i} v={v ?? ''} sub={i} cls={s.hl.includes(i) ? s.hlKind : v === null ? 'ghost' : 'on'} />
            ))}
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Operations">
            <Row label="">
              <span className="vz-flex">
                <Btn onClick={() => setS((x) => alAdd(x, null))}>add(x)</Btn>
                <Btn onClick={() => many(10, null)}>add ×10</Btn>
                <Btn onClick={() => setS((x) => alAdd(x, 0))}>add(0, x)</Btn>
                <Btn onClick={() => setS(alRemoveFirst)}>remove(0)</Btn>
                <Btn onClick={() => setS((x) => ({ ...x, arr: x.arr.slice(0, x.size), hl: [], log: [...x.log, { level: 'info', text: `trimToSize() → capacity ${x.size}` }] }))}>trimToSize()</Btn>
              </span>
            </Row>
            <Toggle
              label="pre-size: new ArrayList<>(32)"
              checked={presize}
              onChange={(v) => {
                setPresize(v);
                reset(v);
              }}
            />
            <Btn kind="ghost" onClick={() => reset()}>
              ↺ New list
            </Btn>
          </Group>
        </>
      }
      log={toEntries(s.log)}
    />
  );
}

/* LinkedList vs ArrayList ----------------------------------------------- */
function LinkedMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [n, setN] = useState(16);
  const [idx, setIdx] = useState(9);
  const [log, setLog] = useState<Log>([{ level: 'info', text: 'Pick an index and call get(i) on both lists.' }]);
  const [visited, setVisited] = useState<number[]>([]);
  const i = Math.min(idx, n - 1);
  const fromHead = i < n >> 1;
  const steps = fromHead ? i : n - 1 - i;
  const get = () => {
    const path = fromHead ? Array.from({ length: i + 1 }, (_, k) => k) : Array.from({ length: n - i }, (_, k) => n - 1 - k);
    setVisited(path);
    setLog((l) => [...l, { level: 'ok', text: `arrayList.get(${i}) → base + ${i} × 4 bytes: 1 memory read` }, { level: steps > 4 ? 'err' : 'warn', text: `linkedList.get(${i}) → index ${fromHead ? '<' : '≥'} size/2, walk from the ${fromHead ? 'head' : 'tail'}: ${steps} hops, each a likely cache miss` }]);
  };
  const scenarios: Scenario[] = [
    { id: 'middle', label: 'get(middle) on 16 elements', tag: 'basics', note: 'LinkedList walks from the nearer end: up to n/2 hops. ArrayList computes the address directly.', run: () => { setN(16); setIdx(8); setVisited([]); } },
    { id: 'loop', label: 'for (i…) list.get(i) over 64 elements', tag: 'failure', note: 'Indexed loops over a LinkedList are O(n²): the sum of hops for every i. Use for-each (the iterator) instead.', run: () => { setN(64); setIdx(32); setVisited([]); const hops = Array.from({ length: 64 }, (_, k) => (k < 32 ? k : 63 - k)).reduce((a, b) => a + b, 0); setLog((l) => [...l, { level: 'err', text: `for (int i = 0; i < 64; i++) linkedList.get(i) → ${hops} hops in total (O(n²)); arrayList: 64 reads` }, { level: 'ok', text: 'for (var x : linkedList) → 64 hops: the iterator keeps its position' }]); } },
  ];
  const memLinked = n * 24;
  const memArray = Math.ceil(n * 1.25) * 4;
  return (
    <Playground
      id="lists-linked"
      title="LinkedList vs ArrayList"
      metrics={[
        { label: 'ArrayList get(i)', value: '1 read', tone: 'ok' },
        { label: 'LinkedList get(i)', value: `${steps} hops`, tone: steps > 4 ? 'bad' : 'warn' },
        { label: 'LinkedList overhead', value: `${fmt(memLinked)} B`, tone: 'warn' },
        { label: 'ArrayList overhead', value: `~${fmt(memArray)} B`, tone: 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>LinkedList: nodes scattered on the heap</span>
              <span className="vz-muted">24-byte Node(item, next, prev) each</span>
            </div>
            <div className="vz-flex" style={{ gap: 2 }}>
              {Array.from({ length: n }, (_, k) => (
                <span key={k} style={{ display: 'inline-flex', alignItems: 'center' }}>
                  <Cell v={k} sub={k === 0 ? 'head' : k === n - 1 ? 'tail' : undefined} cls={k === i && visited.length ? 'ok' : visited.includes(k) ? 'warn' : ''} />
                  {k < n - 1 && <span style={{ color: 'var(--text-faint)', fontSize: '0.7rem' }}>⇄</span>}
                </span>
              ))}
            </div>
          </div>
          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>ArrayList: one contiguous array</span>
              <span className="vz-muted">4-byte reference per slot</span>
            </div>
            <div className="vz-flex" style={{ gap: 3 }}>
              {Array.from({ length: n }, (_, k) => (
                <Cell key={k} v={k} cls={k === i && visited.length ? 'ok' : 'on'} />
              ))}
            </div>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="get(i)">
            <Slider label="size" value={n} min={4} max={64} onChange={(v) => { setN(v); setVisited([]); }} />
            <Slider label="index i" value={i} min={0} max={n - 1} onChange={(v) => { setIdx(v); setVisited([]); }} />
            <Row label="">
              <Btn kind="primary" onClick={get}>
                get({i}) on both
              </Btn>
            </Row>
          </Group>
        </>
      }
      log={toEntries(log)}
    />
  );
}

/* ArrayDeque ring buffer ------------------------------------------------ */
interface DQ {
  arr: (number | null)[];
  head: number;
  size: number;
  next: number;
  hl: number | null;
  log: Log;
}
const dqInit = (): DQ => ({ arr: Array(8).fill(null), head: 0, size: 0, next: 1, hl: null, log: [{ level: 'info', text: 'ArrayDeque with an 8-slot ring (demo size). head = 0, tail = 0' }] });
function dqGrow(s: DQ): DQ {
  if (s.size < s.arr.length) return s;
  const old = s.arr.length;
  const cap = old < 64 ? old * 2 + 2 : old + (old >> 1);
  const arr: (number | null)[] = Array(cap).fill(null);
  for (let k = 0; k < s.size; k++) arr[k] = s.arr[(s.head + k) % old];
  return { ...s, arr, head: 0, log: [...s.log, { level: 'warn', text: `ring full → grow to ${cap} and unwrap: elements copied in order, head reset to 0` }] };
}
const tailOf = (s: DQ) => (s.head + s.size) % s.arr.length;
function dqOp(s0: DQ, op: 'addFirst' | 'addLast' | 'pollFirst' | 'pollLast'): DQ {
  if (op === 'addFirst' || op === 'addLast') {
    const s = dqGrow(s0);
    const arr = [...s.arr];
    const v = s.next;
    if (op === 'addLast') {
      const t = tailOf(s);
      arr[t] = v;
      return { ...s, arr, size: s.size + 1, next: v + 1, hl: t, log: [...s.log, { level: 'ok', text: `addLast(${v}) → slot ${t}${t < s.head ? ' (wrapped around)' : ''}` }] };
    }
    const h = (s.head - 1 + s.arr.length) % s.arr.length;
    arr[h] = v;
    return { ...s, arr, head: h, size: s.size + 1, next: v + 1, hl: h, log: [...s.log, { level: 'ok', text: `addFirst(${v}) → head moves back to slot ${h}${h > s.head ? ' (wrapped around)' : ''}` }] };
  }
  if (!s0.size) return { ...s0, hl: null, log: [...s0.log, { level: 'info', text: `${op}() → null (empty)` }] };
  const arr = [...s0.arr];
  if (op === 'pollFirst') {
    const v = arr[s0.head];
    arr[s0.head] = null;
    return { ...s0, arr, head: (s0.head + 1) % arr.length, size: s0.size - 1, hl: s0.head, log: [...s0.log, { level: 'ok', text: `pollFirst() → ${v} from slot ${s0.head}; nothing shifts` }] };
  }
  const t = (s0.head + s0.size - 1) % arr.length;
  const v = arr[t];
  arr[t] = null;
  return { ...s0, arr, size: s0.size - 1, hl: t, log: [...s0.log, { level: 'ok', text: `pollLast() → ${v} from slot ${t}` }] };
}
function DequeMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [s, setS] = useState<DQ>(dqInit);
  const seq = (ops: ('addFirst' | 'addLast' | 'pollFirst' | 'pollLast')[]) => setS(ops.reduce(dqOp, dqInit()));
  const scenarios: Scenario[] = [
    { id: 'queue', label: 'FIFO queue that wraps around', tag: 'basics', note: 'Add 6, take 4, add 5 more: the tail wraps past the end of the array to slot 0. No element ever moves.', run: () => seq(['addLast', 'addLast', 'addLast', 'addLast', 'addLast', 'addLast', 'pollFirst', 'pollFirst', 'pollFirst', 'pollFirst', 'addLast', 'addLast', 'addLast', 'addLast', 'addLast']) },
    { id: 'stack', label: 'Stack with push = addFirst', tag: 'basics', note: 'push/pop work at the head: the head index moves backwards around the ring.', run: () => seq(['addFirst', 'addFirst', 'addFirst', 'pollFirst', 'addFirst']) },
    { id: 'grow', label: 'Fill past capacity', tag: 'basics', note: 'When the ring is full it grows (roughly doubling while small) and copies the elements out in order, unwrapping them.', run: () => seq(['addLast', 'addLast', 'addLast', 'addLast', 'addLast', 'pollFirst', 'pollFirst', 'addLast', 'addLast', 'addLast', 'addLast', 'addLast', 'addLast']) },
  ];
  const t = tailOf(s);
  return (
    <Playground
      id="lists-deque"
      title="ArrayDeque"
      metrics={[
        { label: 'size', value: s.size },
        { label: 'capacity', value: s.arr.length },
        { label: 'head', value: s.head },
        { label: 'tail', value: t },
        { label: 'elements shifted', value: 0, tone: 'ok' },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>Ring buffer · head = next pollFirst, tail = next addLast</span>
          </div>
          <div className="vz-flex" style={{ gap: 3 }}>
            {s.arr.map((v, k) => (
              <Cell key={k} v={v ?? ''} cls={k === s.hl ? 'ok' : v === null ? 'ghost' : 'on'} sub={`${k}${k === s.head ? ' H' : ''}${k === t && s.size < s.arr.length ? ' T' : ''}`} />
            ))}
          </div>
          <div className="vz-legend" style={{ marginTop: 8 }}>
            <span>H = head · T = tail · indices wrap modulo capacity</span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Operations">
            <Row label="">
              <span className="vz-flex">
                <Btn onClick={() => setS((x) => dqOp(x, 'addFirst'))}>addFirst</Btn>
                <Btn onClick={() => setS((x) => dqOp(x, 'addLast'))}>addLast</Btn>
                <Btn onClick={() => setS((x) => dqOp(x, 'pollFirst'))}>pollFirst</Btn>
                <Btn onClick={() => setS((x) => dqOp(x, 'pollLast'))}>pollLast</Btn>
              </span>
            </Row>
            <Btn kind="ghost" onClick={() => setS(dqInit())}>
              ↺ New deque
            </Btn>
          </Group>
        </>
      }
      log={toEntries(s.log)}
    />
  );
}

/* PriorityQueue binary heap -------------------------------------------- */
interface HP {
  heap: number[];
  hl: number[];
  swaps: number;
  log: Log;
}
const hpInit = (): HP => ({ heap: [], hl: [], swaps: 0, log: [{ level: 'info', text: 'Empty min-heap. Children of index i are at 2i + 1 and 2i + 2.' }] });
function offer(s: HP, v: number): HP {
  const h = [...s.heap, v];
  let i = h.length - 1;
  const path = [i];
  const log: Log = [{ level: 'info', text: `offer(${v}) → append at index ${i}` }];
  let swaps = 0;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p] <= h[i]) {
      log.push({ level: 'ok', text: `parent ${h[p]} (index ${p}) ≤ ${v} → stop` });
      break;
    }
    log.push({ level: 'warn', text: `${v} < parent ${h[p]} (index ${p}) → swap` });
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
    path.push(i);
    swaps++;
  }
  return { heap: h, hl: path, swaps, log: [...s.log, ...log, { level: 'ok', text: `sift-up done: ${swaps} swap${swaps === 1 ? '' : 's'} · peek() = ${h[0]}` }] };
}
function poll(s: HP): HP {
  if (!s.heap.length) return { ...s, hl: [], log: [...s.log, { level: 'info', text: 'poll() → null (empty)' }] };
  const h = [...s.heap];
  const top = h[0];
  const last = h.pop()!;
  const log: Log = [{ level: 'info', text: `poll() → ${top}; move last element ${last} to the root` }];
  let swaps = 0;
  const path = [0];
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < h.length && h[l] < h[m]) m = l;
      if (r < h.length && h[r] < h[m]) m = r;
      if (m === i) break;
      log.push({ level: 'warn', text: `${h[i]} > smaller child ${h[m]} (index ${m}) → swap` });
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
      path.push(i);
      swaps++;
    }
  }
  return { heap: h, hl: path, swaps, log: [...s.log, ...log, { level: 'ok', text: `sift-down done: ${swaps} swap${swaps === 1 ? '' : 's'}${h.length ? ` · new peek() = ${h[0]}` : ''}` }] };
}
function HeapTree({ heap, hl }: { heap: number[]; hl: number[] }) {
  if (!heap.length) return <span className="vz-muted">empty</span>;
  const depth = Math.floor(Math.log2(heap.length)) + 1;
  const W = 420;
  const H = depth * 46 + 10;
  const pos = (i: number) => {
    const d = Math.floor(Math.log2(i + 1));
    const k = i + 1 - 2 ** d;
    return { x: ((k + 0.5) / 2 ** d) * W, y: 22 + d * 46 };
  };
  return (
    <svg className="vz-svg" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: 520, margin: '0 auto' }} role="img" aria-label="Heap as a tree">
      {heap.map((_, i) => {
        if (!i) return null;
        const a = pos(i);
        const b = pos((i - 1) >> 1);
        return <line key={`e${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--border-strong)" />;
      })}
      {heap.map((v, i) => {
        const p = pos(i);
        const on = hl.includes(i);
        return (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={15} fill={on ? 'color-mix(in srgb, var(--pg-warn) 35%, var(--bg-elev))' : 'var(--bg-elev)'} stroke={i === 0 ? 'var(--pg-ok)' : on ? 'var(--pg-warn)' : 'var(--border-strong)'} strokeWidth={i === 0 ? 2.5 : 1.5} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={11} fontWeight={700}>
              {v}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
function HeapMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const [s, setS] = useState<HP>(() => [5, 8, 9, 12, 10].reduce(offer, hpInit()));
  const [val, setVal] = useState(3);
  const scenarios: Scenario[] = [
    { id: 'offer', label: 'offer(3) into [5, 8, 9, 12, 10]', tag: 'basics', note: '3 is appended at the end and sifts up past 9 and 5 to become the new root: 2 swaps.', run: () => setS(offer([5, 8, 9, 12, 10].reduce(offer, hpInit()), 3)) },
    { id: 'poll', label: 'poll() the minimum', tag: 'basics', note: 'The root is returned, the last element moves to the root and sifts down past its smaller child: O(log n).', run: () => setS(poll([3, 8, 5, 12, 10, 9].reduce(offer, hpInit()))) },
    { id: 'order', label: 'Iteration order isn’t sorted', tag: 'gotcha', note: 'The array (what toString() and the iterator show) is in heap order, not sorted order. Only repeated poll() returns sorted output.', run: () => setS({ ...[7, 3, 9, 1, 8, 2, 6].reduce(offer, hpInit()), hl: [] }) },
  ];
  const sorted = [...s.heap].sort((a, b) => a - b);
  return (
    <Playground
      id="lists-heap"
      title="PriorityQueue"
      metrics={[
        { label: 'size', value: s.heap.length },
        { label: 'peek()', value: s.heap.length ? s.heap[0] : '—', tone: 'ok' },
        { label: 'swaps in last op', value: s.swaps, tone: s.swaps > 2 ? 'warn' : '' },
        { label: 'max swaps (log₂ n)', value: s.heap.length ? Math.floor(Math.log2(s.heap.length)) : 0 },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Array (what the iterator and toString() show)</span>
              <span className="vz-muted">sorted would be [{sorted.join(', ')}]</span>
            </div>
            <div className="vz-flex" style={{ gap: 3 }}>
              {s.heap.map((v, i) => (
                <Cell key={i} v={v} sub={i} cls={i === 0 ? 'ok' : s.hl.includes(i) ? 'warn' : 'on'} />
              ))}
            </div>
          </div>
          <div className="vz-box" style={{ marginTop: 10 }}>
            <div className="vz-box-title">
              <span>The same array as a tree · root = minimum</span>
            </div>
            <HeapTree heap={s.heap} hl={s.hl} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Operations">
            <Slider label="value" value={val} min={1} max={40} onChange={setVal} />
            <Row label="">
              <span className="vz-flex">
                <Btn kind="primary" onClick={() => setS((x) => (x.heap.length >= 15 ? { ...x, log: [...x.log, { level: 'info', text: 'demo limit: 15 elements' }] } : offer(x, val)))}>
                  offer({val})
                </Btn>
                <Btn onClick={() => setS(poll)}>poll()</Btn>
                <Btn kind="ghost" onClick={() => setS(hpInit())}>
                  ↺ Empty
                </Btn>
              </span>
            </Row>
          </Group>
        </>
      }
      log={toEntries(s.log)}
    />
  );
}

export default function ListsLab() {
  const [mode, setMode] = useState<Mode>('arraylist');
  const sw = <ModeSwitch mode={mode} setMode={setMode} />;
  if (mode === 'linked') return <LinkedMode modeSwitch={sw} />;
  if (mode === 'deque') return <DequeMode modeSwitch={sw} />;
  if (mode === 'heap') return <HeapMode modeSwitch={sw} />;
  return <ArrayListMode modeSwitch={sw} />;
}
