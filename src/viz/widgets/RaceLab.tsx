import { Btn, Group, Playground, Row, Seg, Slider, Toggle, addLog, rand, useSim, type Scenario, type SimBase } from '../kit';

type Mode = 'plain' | 'volatile' | 'synchronized' | 'atomic' | 'adder';
type Program = 'counter' | 'visibility';
type Op = 'LOCK' | 'READ' | 'ADD' | 'WRITE' | 'UNLOCK' | 'CAS';

interface Th {
  pc: number;
  reg: number;
  done: number;
  blocked: boolean;
}
interface Cfg {
  program: Program;
  mode: Mode;
  threads: number;
  perThread: number;
  manual: boolean;
  hoist: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  shared: number;
  cells: number[]; // LongAdder cells
  lockOwner: number;
  th: Th[];
  lost: number;
  casFail: number;
  lockWaits: number;
  last: number;
  // visibility program
  mem: { data: number; ready: boolean };
  storeBuf: { k: 'data' | 'ready'; v: number | boolean }[];
  wPc: number;
  rPc: number;
  rReady: boolean | null; // reader's register copy
  rSpins: number;
  rResult: number | null;
  reordered: boolean;
}

const OPS: Record<Mode, Op[]> = {
  plain: ['READ', 'ADD', 'WRITE'],
  volatile: ['READ', 'ADD', 'WRITE'],
  synchronized: ['LOCK', 'READ', 'ADD', 'WRITE', 'UNLOCK'],
  atomic: ['READ', 'CAS'],
  adder: ['ADD'],
};
const CODE: Record<Mode, string[]> = {
  plain: ['int tmp = count;      // READ', 'tmp = tmp + 1;        // ADD', 'count = tmp;          // WRITE'],
  volatile: ['int tmp = count;      // volatile READ', 'tmp = tmp + 1;        // ADD', 'count = tmp;          // volatile WRITE'],
  synchronized: ['synchronized (lock) {', '  int tmp = count;', '  tmp = tmp + 1;', '  count = tmp;', '}'],
  atomic: ['int cur = count.get();', 'count.compareAndSet(cur, cur + 1) // retry if false'],
  adder: ['cells[threadHash].increment(); // LongAdder: no shared hot spot'],
};

const DEF: Cfg = { program: 'counter', mode: 'plain', threads: 2, perThread: 10, manual: false, hoist: true };

const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  shared: 0,
  cells: Array(cfg.threads).fill(0),
  lockOwner: -1,
  th: Array.from({ length: cfg.threads }, () => ({ pc: 0, reg: 0, done: 0, blocked: false })),
  lost: 0,
  casFail: 0,
  lockWaits: 0,
  last: -1,
  mem: { data: 0, ready: false },
  storeBuf: [],
  wPc: 0,
  rPc: 0,
  rReady: null,
  rSpins: 0,
  rResult: null,
  reordered: false,
});

function counterStep(s0: S, pick?: number): S {
  let s: S = { ...s0, th: s0.th.map((t) => ({ ...t })), cells: [...s0.cells] };
  const c = s.cfg;
  const ops = OPS[c.mode];
  const runnable = s.th.map((t, i) => (t.done < c.perThread ? i : -1)).filter((i) => i >= 0);
  if (!runnable.length) return s0;
  let i = pick ?? (runnable.includes(s.last) && Math.random() < 0.45 ? s.last : runnable[rand(runnable.length)]);
  if (!runnable.includes(i)) return s0;
  const t = s.th[i];
  const op = ops[t.pc];
  s.tick += 1;
  s.last = i;
  const name = `T${i + 1}`;
  switch (op) {
    case 'LOCK':
      if (s.lockOwner !== -1 && s.lockOwner !== i) {
        t.blocked = true;
        s.lockWaits += 1;
        return addLog(s, 'info', `${name} BLOCKED on monitor held by T${s.lockOwner + 1}`);
      }
      t.blocked = false;
      s.lockOwner = i;
      t.pc += 1;
      break;
    case 'READ':
      t.reg = s.shared;
      t.pc += 1;
      break;
    case 'ADD':
      if (c.mode === 'adder') {
        s.cells[i] += 1;
        t.done += 1;
        t.pc = 0;
        s.shared = s.cells.reduce((a, b) => a + b, 0);
        break;
      }
      t.reg += 1;
      t.pc += 1;
      break;
    case 'WRITE':
      if (s.shared >= t.reg) {
        const lostNow = s.shared - t.reg + 1;
        s.lost += lostNow;
        s = addLog(s, 'err', `${name} wrote count=${t.reg} over ${s.shared} → ${lostNow} increment${lostNow > 1 ? 's' : ''} LOST (read-modify-write race)`);
      }
      s.shared = t.reg;
      t.pc += 1;
      if (t.pc >= ops.length) {
        t.pc = 0;
        t.done += 1;
      }
      break;
    case 'UNLOCK':
      s.lockOwner = -1;
      s.th.forEach((x) => (x.blocked = false));
      t.pc = 0;
      t.done += 1;
      break;
    case 'CAS':
      if (s.shared === t.reg) {
        s.shared = t.reg + 1;
        t.pc = 0;
        t.done += 1;
      } else {
        s.casFail += 1;
        s = addLog(s, 'warn', `${name} CAS(${t.reg} → ${t.reg + 1}) failed: count is now ${s.shared}. Retrying (no update lost)`);
        t.pc = 0;
      }
      break;
  }
  const total = c.threads * c.perThread;
  if (s.th.every((x) => x.done >= c.perThread)) {
    s = addLog(s, s.shared === total ? 'ok' : 'err', `All threads finished: count = ${s.shared}, expected ${total}${s.shared === total ? ' ✓' : ` → ${total - s.shared} lost updates`}`);
  }
  return s;
}

function visibilityStep(s0: S): S {
  let s: S = { ...s0, mem: { ...s0.mem }, storeBuf: [...s0.storeBuf], tick: s0.tick + 1 };
  const vol = s.cfg.mode === 'volatile' || s.cfg.mode === 'synchronized';
  if (s.rResult !== null) return s0;
  // writer
  if (s.wPc < 2 && Math.random() < 0.6) {
    const w = s.wPc === 0 ? { k: 'data' as const, v: 42 } : { k: 'ready' as const, v: true };
    if (vol) {
      if (w.k === 'data') s.mem.data = 42;
      else s.mem.ready = true;
      s = addLog(s, 'info', `writer: ${w.k} = ${w.v}${w.k === 'ready' ? ' (volatile write: flushes everything before it)' : ''}`);
    } else {
      s.storeBuf.push(w);
      s = addLog(s, 'info', `writer: ${w.k} = ${w.v} → sits in CPU store buffer`);
    }
    s.wPc += 1;
  }
  // store buffer drains in arbitrary order for plain fields
  if (!vol && s.storeBuf.length && Math.random() < 0.5) {
    const idx = rand(s.storeBuf.length);
    const w = s.storeBuf.splice(idx, 1)[0];
    if (w.k === 'data') s.mem.data = 42;
    else s.mem.ready = true;
    if (w.k === 'ready' && s.storeBuf.some((x) => x.k === 'data')) s.reordered = true;
    s = addLog(s, s.reordered && w.k === 'ready' ? 'warn' : 'info', `memory ← ${w.k} = ${w.v}${s.reordered && w.k === 'ready' ? ' (BEFORE data: reordered!)' : ''}`);
  }
  // reader
  if (s.rPc === 0) {
    if (!vol && s.cfg.hoist) {
      if (s.rReady === null) {
        s.rReady = s.mem.ready;
        s = addLog(s, 'warn', `reader: JIT hoisted 'ready' out of the loop → register copy = ${s.rReady}`);
      }
    } else {
      s.rReady = s.mem.ready;
    }
    if (s.rReady) s.rPc = 1;
    else {
      s.rSpins += 1;
      if (s.rSpins === 25 && !vol && s.cfg.hoist) s = addLog(s, 'err', 'reader is spinning forever: it never re-reads ready (no happens-before edge)');
    }
  } else {
    s.rResult = s.mem.data;
    s = addLog(s, s.rResult === 42 ? 'ok' : 'err', `reader: ready == true, printed data = ${s.rResult}${s.rResult === 42 ? ' ✓' : ' ✗ saw the flag before the data'}`);
  }
  return s;
}

const step = (s: S) => (s.cfg.program === 'counter' ? counterStep(s) : visibilityStep(s));

export default function RaceLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(init({ ...c, ...p }));
    if (run) setTimeout(() => sim.setRunning(true), 50);
  };
  const total = c.threads * c.perThread;
  const finished = c.program === 'counter' && s.th.every((t) => t.done >= c.perThread);

  const scenarios: Scenario[] = [
    { id: 'plain', label: 'count++ from 2 threads', tag: 'atomicity', note: 'count++ is READ, ADD, WRITE. When threads interleave between READ and WRITE, one overwrites the other.', run: () => restart({ program: 'counter', mode: 'plain', threads: 2, perThread: 10 }) },
    {
      id: 'volatile',
      label: 'Make it volatile — still broken',
      tag: 'atomicity',
      note: 'volatile gives visibility and ordering, not atomicity. The read-modify-write window is still there.',
      run: () => restart({ program: 'counter', mode: 'volatile', threads: 2, perThread: 10 }),
    },
    { id: 'sync', label: 'synchronized block', tag: 'fix', note: 'Correct result. The cost: threads BLOCK waiting for the monitor (see lock waits).', run: () => restart({ program: 'counter', mode: 'synchronized', threads: 3, perThread: 8 }) },
    { id: 'atomic', label: 'AtomicInteger (CAS)', tag: 'fix', note: 'Lock-free: a failed compareAndSet just retries. Correct, but under contention you see CAS failures (wasted spins).', run: () => restart({ program: 'counter', mode: 'atomic', threads: 4, perThread: 8 }) },
    { id: 'adder', label: 'LongAdder under heavy contention', tag: 'fix', note: 'Each thread increments its own cell; sum() adds them. No retries, no blocking: ideal for metrics counters.', run: () => restart({ program: 'counter', mode: 'adder', threads: 4, perThread: 8 }) },
    {
      id: 'hoist',
      label: 'Stop flag without volatile',
      tag: 'visibility',
      note: 'The reader loops on a plain boolean. The JIT may hoist the read out of the loop, so the reader never sees the update.',
      run: () => restart({ program: 'visibility', mode: 'plain', hoist: true }),
    },
    {
      id: 'reorder',
      label: 'Publish data + flag without volatile',
      tag: 'visibility',
      note: 'Even without hoisting, plain writes can become visible out of order: the reader may see ready=true but data=0. Run it a few times.',
      run: () => restart({ program: 'visibility', mode: 'plain', hoist: false }),
    },
    { id: 'vol-flag', label: 'Same with volatile ready', tag: 'fix', note: 'volatile write → volatile read creates happens-before: the reader is guaranteed to see data = 42.', run: () => restart({ program: 'visibility', mode: 'volatile', hoist: true }) },
  ];

  const counterStage = (
    <>
      <div className="vz-grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {s.th.map((t, i) => (
          <div key={i} className="vz-box" style={{ borderColor: s.last === i ? 'var(--pg-accent)' : undefined }}>
            <div className="vz-box-title">
              <span>
                Thread T{i + 1} {t.blocked && <span className="vz-status warn">BLOCKED</span>}
              </span>
              <span>
                {t.done}/{c.perThread}
              </span>
            </div>
            <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.68rem' }}>
              {CODE[c.mode].map((line, li) => {
                const pcLine = c.mode === 'synchronized' ? t.pc : c.mode === 'adder' ? 0 : t.pc;
                const on = li === pcLine && t.done < c.perThread;
                return (
                  <span key={li} className={on ? 'hl' : ''}>
                    {line}
                    {'\n'}
                  </span>
                );
              })}
            </pre>
            <div className="vz-flex" style={{ marginTop: 6 }}>
              <span className="vz-cell info">reg = {t.reg}</span>
              {c.manual && (
                <Btn onClick={() => setState((x) => counterStep(x, i))} disabled={t.done >= c.perThread}>
                  step T{i + 1}
                </Btn>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="vz-box">
        <div className="vz-box-title">
          <span>Shared memory</span>
          {finished && <span className={`vz-status ${s.shared === total ? 'ok' : 'bad'}`}>{s.shared === total ? '✓ correct' : `✗ ${total - s.shared} lost`}</span>}
        </div>
        <div className="vz-flex">
          <span className={`vz-cell ${finished ? (s.shared === total ? 'ok' : 'bad') : 'on'}`} style={{ fontSize: '1rem', height: 40, minWidth: 90 }}>
            count = {s.shared}
          </span>
          {c.mode === 'synchronized' && <span className="vz-cell">monitor: {s.lockOwner >= 0 ? `T${s.lockOwner + 1}` : 'free'}</span>}
          {c.mode === 'adder' && s.cells.map((v, i) => <span key={i} className="vz-cell">cell[{i}]={v}</span>)}
          <span className="vz-muted">expected at the end: {total}</span>
        </div>
      </div>
    </>
  );

  const visStage = (
    <div className="vz-grid-3">
      <div className="vz-box">
        <div className="vz-box-title">Writer thread</div>
        <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem' }}>
          <span className={s.wPc === 0 ? 'hl' : ''}>{'data = 42;\n'}</span>
          <span className={s.wPc === 1 ? 'hl' : ''}>{`ready = true;${c.mode === 'plain' ? '' : ' // volatile'}\n`}</span>
        </pre>
        {c.mode === 'plain' && (
          <>
            <div className="vz-muted" style={{ marginTop: 6 }}>
              store buffer
            </div>
            <div className="vz-flex">
              {s.storeBuf.length ? s.storeBuf.map((w, i) => <span key={i} className="vz-cell warn">{`${w.k}=${w.v}`}</span>) : <span className="vz-muted">empty</span>}
            </div>
          </>
        )}
      </div>
      <div className="vz-box">
        <div className="vz-box-title">Main memory</div>
        <div className="vz-flex">
          <span className={`vz-cell ${s.mem.data ? 'on' : ''}`}>data = {s.mem.data}</span>
          <span className={`vz-cell ${s.mem.ready ? 'on' : ''}`}>ready = {String(s.mem.ready)}</span>
        </div>
      </div>
      <div className="vz-box">
        <div className="vz-box-title">Reader thread</div>
        <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem' }}>
          <span className={s.rPc === 0 ? 'hl' : ''}>{'while (!ready) { }  \n'}</span>
          <span className={s.rPc === 1 ? 'hl' : ''}>{'print(data);\n'}</span>
        </pre>
        <div className="vz-flex" style={{ marginTop: 6 }}>
          <span className="vz-cell info">reg ready = {String(s.rReady)}</span>
          <span className="vz-cell">spins {s.rSpins}</span>
          {s.rResult !== null && <span className={`vz-cell ${s.rResult === 42 ? 'ok' : 'bad'}`}>printed {s.rResult}</span>}
        </div>
      </div>
    </div>
  );

  return (
    <Playground
      id="race"
      title="Race condition lab"
      sim={{ ...sim, tick: s.tick, tickLabel: 'step' }}
      metrics={
        c.program === 'counter'
          ? [
              { label: 'expected', value: total },
              { label: 'actual count', value: s.shared, tone: finished ? (s.shared === total ? 'ok' : 'bad') : '' },
              { label: 'lost updates', value: s.lost, tone: s.lost ? 'bad' : 'ok' },
              { label: 'CAS retries', value: s.casFail, tone: s.casFail ? 'warn' : '' },
              { label: 'lock waits', value: s.lockWaits, tone: s.lockWaits ? 'warn' : '' },
            ]
          : [
              { label: 'reader spins', value: s.rSpins, tone: s.rSpins > 20 ? 'bad' : '' },
              { label: 'reordered', value: s.reordered ? 'yes' : 'no', tone: s.reordered ? 'warn' : '' },
              { label: 'printed', value: s.rResult ?? '–', tone: s.rResult === null ? '' : s.rResult === 42 ? 'ok' : 'bad' },
              { label: 'happens-before', value: c.mode === 'plain' ? 'none' : 'volatile edge', tone: c.mode === 'plain' ? 'bad' : 'ok' },
            ]
      }
      stage={c.program === 'counter' ? counterStage : visStage}
      scenarios={scenarios}
      controls={
        <>
          <Group title="Program">
            <Row label="demo">
              <Seg value={c.program} options={['counter', 'visibility'] as const} labels={{ counter: 'count++', visibility: 'flag + data' }} onChange={(v) => restart({ program: v, mode: v === 'visibility' && c.mode !== 'volatile' ? 'plain' : c.mode }, false)} />
            </Row>
            {c.program === 'counter' ? (
              <Row label="field">
                <Seg
                  value={c.mode}
                  options={['plain', 'volatile', 'synchronized', 'atomic', 'adder'] as const}
                  labels={{ plain: 'int', volatile: 'volatile', synchronized: 'sync', atomic: 'Atomic', adder: 'LongAdder' }}
                  onChange={(v) => restart({ mode: v }, false)}
                />
              </Row>
            ) : (
              <>
                <Row label="ready field">
                  <Seg value={c.mode === 'plain' ? 'plain' : 'volatile'} options={['plain', 'volatile'] as const} onChange={(v) => restart({ mode: v }, false)} />
                </Row>
                <Toggle label="JIT hoists the loop read" checked={c.hoist} onChange={(v) => restart({ hoist: v }, false)} />
              </>
            )}
          </Group>
          {c.program === 'counter' && (
            <Group title="Threads">
              <Slider label="threads" value={c.threads} min={2} max={4} onChange={(v) => restart({ threads: v }, false)} />
              <Slider label="increments each" value={c.perThread} min={3} max={30} onChange={(v) => restart({ perThread: v }, false)} />
              <Toggle label="manual scheduling (you are the OS scheduler)" checked={c.manual} onChange={(v) => restart({ manual: v }, false)} />
            </Group>
          )}
        </>
      }
      log={s.log}
    />
  );
}
