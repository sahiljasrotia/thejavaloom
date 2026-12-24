import { useState, type ReactNode } from 'react';
import { Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, useSim, type LogEntry, type Scenario, type SimBase } from '../kit';

type Mode = 'counters' | 'iterators';
function ModeSwitch({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return (
    <Group title="Experiment">
      <Row label="">
        <Seg value={mode} options={['counters', 'iterators'] as const} labels={{ counters: '8 threads counting', iterators: 'iterate while modifying' }} onChange={setMode} />
      </Row>
    </Group>
  );
}

/* 8 threads incrementing counters ----------------------------------------- */
type Strat = 'hashmap' | 'sync' | 'getput' | 'merge' | 'adder';
const STRAT: Record<Strat, { label: string; code: string }> = {
  hashmap: { label: 'HashMap', code: 'map.put(k, map.getOrDefault(k, 0) + 1);   // HashMap' },
  sync: { label: 'synchronizedMap', code: 'synchronized (map) { map.merge(k, 1, Integer::sum); }   // one lock for everything' },
  getput: { label: 'CHM get + put', code: 'chm.put(k, chm.getOrDefault(k, 0) + 1);   // two atomic calls ≠ one atomic update' },
  merge: { label: 'CHM merge', code: 'chm.merge(k, 1, Integer::sum);   // locks only k’s bin' },
  adder: { label: 'CHM + LongAdder', code: 'chm.computeIfAbsent(k, x -> new LongAdder()).increment();   // no bin lock on the hot path' },
};
const THREADS = 8;
interface CCfg {
  strat: Strat;
  keys: number; // distinct keys the threads pick from
  hot: boolean; // 70% of updates hit key 0
}
type TState = 'done' | 'wait' | 'lost';
interface CS extends SimBase {
  cfg: CCfg;
  counts: number[];
  expected: number;
  actual: number;
  lost: number;
  threads: { key: number; st: TState }[];
  tpHist: number[];
  waitHist: number[];
  corrupt: boolean;
}
const cInit = (cfg: CCfg): CS => ({ tick: 0, log: [], cfg, counts: Array(cfg.keys).fill(0), expected: 0, actual: 0, lost: 0, threads: Array.from({ length: THREADS }, () => ({ key: 0, st: 'done' as TState })), tpHist: [], waitHist: [], corrupt: false });
function cStep(s0: CS): CS {
  let s: CS = { ...s0, tick: s0.tick + 1, counts: [...s0.counts] };
  const c = s.cfg;
  const pick = () => (c.hot && Math.random() < 0.7 ? 0 : Math.floor(Math.random() * c.keys));
  // each thread wants to increment one key this tick
  const want = Array.from({ length: THREADS }, pick);
  const threads: { key: number; st: TState }[] = want.map((k) => ({ key: k, st: 'done' }));
  let done = 0;
  let lost = 0;
  const byKey = new Map<number, number[]>();
  want.forEach((k, t) => byKey.set(k, [...(byKey.get(k) ?? []), t]));
  if (c.strat === 'sync') {
    // one global lock: one update per tick, everyone else waits
    const winner = Math.floor(Math.random() * THREADS);
    threads.forEach((t, i) => (t.st = i === winner ? 'done' : 'wait'));
    s.counts[want[winner]]++;
    done = 1;
  } else if (c.strat === 'merge') {
    // a lock per bin: one update per key per tick
    for (const [k, ts] of byKey) {
      const w = ts[Math.floor(Math.random() * ts.length)];
      ts.forEach((t) => (threads[t].st = t === w ? 'done' : 'wait'));
      s.counts[k]++;
      done++;
    }
  } else if (c.strat === 'adder') {
    // LongAdder cells: every increment succeeds without waiting
    want.forEach((k) => s.counts[k]++);
    done = THREADS;
  } else {
    // get + put races: threads that read the same key in the same tick overwrite each other
    // threads on the same key only race if their read and write interleave (~35% of the time here)
    for (const [k, ts] of byKey) {
      ts.forEach((t, i) => {
        const raced = i > 0 && Math.random() < 0.35;
        threads[t].st = raced ? 'lost' : 'done';
        if (raced) lost++;
        else s.counts[k]++;
      });
      done += ts.length;
    }
    if (c.strat === 'hashmap' && !s.corrupt && s.tick > 3 && Math.random() < 0.08) {
      s.corrupt = true;
      const k = Math.floor(Math.random() * c.keys);
      lost += s.counts[k];
      s.counts[k] = 0;
      s = addLog(s, 'err', `HashMap: two threads resized the table at once — key-${k}'s entry was lost entirely (and before Java 8, a resize race could even loop forever)`);
    }
  }
  s.expected += c.strat === 'sync' || c.strat === 'merge' ? done : THREADS;
  s.actual = s.counts.reduce((a, b) => a + b, 0);
  s.lost += lost;
  s.threads = threads;
  const waiting = threads.filter((t) => t.st === 'wait').length;
  s.tpHist = [...s.tpHist, done].slice(-60);
  s.waitHist = [...s.waitHist, waiting].slice(-60);
  if (lost && s.tick % 3 === 0) s = addLog(s, 'err', `${lost} update${lost > 1 ? 's' : ''} lost this tick: threads read the same old value, then both wrote value + 1`);
  if (waiting >= 6 && s.tick % 4 === 0) s = addLog(s, 'warn', `${waiting} of ${THREADS} threads blocked waiting for a lock`);
  return s;
}

function CountersMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const DEF: CCfg = { strat: 'getput', keys: 4, hot: false };
  const sim = useSim(() => cInit(DEF), cStep);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const runWith = (p: Partial<CCfg>) => {
    sim.reset(cInit({ ...DEF, ...p }));
    setTimeout(() => {
      sim.setSpeed(4);
      sim.setRunning(true);
    }, 60);
  };
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const tp = avg(s.tpHist.slice(-20));
  const scenarios: Scenario[] = [
    { id: 'getput', label: 'ConcurrentHashMap with get + put', tag: 'failure', note: 'Every call is thread-safe, the pair isn’t: threads that read the same key in the same instant both write value + 1. The total drifts below the number of increments.', run: () => runWith({ strat: 'getput' }) },
    { id: 'hashmap', label: 'Plain HashMap', tag: 'failure', note: 'Lost updates like get + put, plus structural corruption: concurrent resizes can drop whole entries.', run: () => runWith({ strat: 'hashmap' }) },
    { id: 'sync', label: 'synchronizedMap', tag: 'basics', note: 'Correct, but one lock: only one thread makes progress at a time while seven wait.', run: () => runWith({ strat: 'sync' }) },
    { id: 'merge', label: 'ConcurrentHashMap.merge', tag: 'fix', note: 'Correct and parallel: threads only wait for each other when they update the same key (bin).', run: () => runWith({ strat: 'merge' }) },
    { id: 'hot', label: 'merge with one hot key', tag: 'gotcha', note: '70% of updates hit one key, so most threads queue on that single bin’s lock: throughput drops towards the synchronized map’s.', run: () => runWith({ strat: 'merge', hot: true }) },
    { id: 'adder', label: 'Hot key with LongAdder values', tag: 'fix', note: 'computeIfAbsent finds the existing LongAdder without locking and its striped cells absorb the contention: all 8 threads progress every tick.', run: () => runWith({ strat: 'adder', hot: true }) },
  ];
  const ok = s.actual === s.expected;
  return (
    <Playground
      id="conc-counters"
      title="Concurrent counters"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'increments made', value: fmt(s.expected) },
        { label: 'sum of counters', value: fmt(s.actual), tone: ok ? 'ok' : 'bad' },
        { label: 'lost updates', value: fmt(s.expected - s.actual), tone: ok ? 'ok' : 'bad' },
        { label: 'updates per tick', value: fmt(tp, 1), tone: tp > 5 ? 'ok' : tp > 2 ? 'warn' : 'bad' },
        { label: 'threads waiting', value: fmt(avg(s.waitHist.slice(-20)), 1), tone: avg(s.waitHist.slice(-20)) > 4 ? 'bad' : avg(s.waitHist.slice(-20)) > 1 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {STRAT[c.strat].code}
          </pre>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <div className="vz-box">
              <div className="vz-box-title">
                <span>Threads this tick</span>
              </div>
              <div style={{ display: 'grid', gap: 3 }}>
                {s.threads.map((t, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.74rem' }}>
                    <span className="vz-mono" style={{ width: 24 }}>T{i + 1}</span>
                    <span className={`vz-status ${t.st === 'done' ? 'ok' : t.st === 'lost' ? 'bad' : 'warn'}`} style={{ fontSize: '0.66rem', padding: '1px 8px' }}>
                      {s.tick === 0 ? 'idle' : t.st === 'done' ? `+1 key-${t.key}` : t.st === 'lost' ? `key-${t.key}: update lost` : `waiting for lock (key-${t.key})`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="vz-box">
              <div className="vz-box-title">
                <span>Counters</span>
                <span className="vz-muted">{c.hot ? '70% of updates hit key-0' : 'uniform keys'}</span>
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {s.counts.map((v, k) => (
                  <div key={k} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 48px', gap: 6, alignItems: 'center', fontSize: '0.74rem' }}>
                    <span className="vz-mono">key-{k}</span>
                    <div className="vz-bar" style={{ height: 12 }}>
                      <span style={{ width: `${(v / Math.max(1, ...s.counts)) * 100}%`, background: 'var(--pg-info)' }} />
                    </div>
                    <span className="vz-mono" style={{ textAlign: 'right' }}>{fmt(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Spark label="successful updates per tick (max 8)" data={s.tpHist} max={THREADS} color={(v) => (v > 5 ? '#6db33f' : v > 2 ? '#f5a524' : '#e5484d')} />
            <Spark label="threads blocked on a lock" data={s.waitHist} max={THREADS} color="#f5a524" />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Strategy">
            <Row label="">
              <Seg value={c.strat} options={['hashmap', 'sync', 'getput', 'merge', 'adder'] as const} labels={{ hashmap: 'HashMap', sync: 'sync map', getput: 'get+put', merge: 'merge', adder: 'LongAdder' }} onChange={(v) => setState(cInit({ ...c, strat: v }))} />
            </Row>
            <Slider label="distinct keys" value={c.keys} min={1} max={8} onChange={(v) => setState(cInit({ ...c, keys: v }))} />
            <Toggle label="one hot key (70% of updates)" checked={c.hot} onChange={(v) => setState(cInit({ ...c, hot: v }))} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}

/* Iterating while the collection changes ------------------------------------ */
type Who = 'other' | 'iterator';
interface Col {
  name: string;
  kind: string;
  results: { text: string; cls: 'ok' | 'bad' | 'warn' | 'info' }[];
}
function script(who: Who): { steps: string[]; cols: Col[] } {
  if (who === 'other')
    return {
      steps: ['it.next()', 'another code path: add("E"), remove("B")', 'it.next()', 'it.next()', 'it.next()', 'it.hasNext()'],
      cols: [
        {
          name: 'ArrayList',
          kind: 'fail-fast',
          results: [
            { text: 'A', cls: 'ok' },
            { text: 'modCount 4 → 6 (two structural changes)', cls: 'warn' },
            { text: 'ConcurrentModificationException: expectedModCount 4 ≠ modCount 6', cls: 'bad' },
            { text: '— (loop aborted)', cls: 'info' },
            { text: '—', cls: 'info' },
            { text: '—', cls: 'info' },
          ],
        },
        {
          name: 'ConcurrentHashMap.keySet()',
          kind: 'weakly consistent',
          results: [
            { text: 'A', cls: 'ok' },
            { text: 'bins updated in place; no exception possible', cls: 'info' },
            { text: 'C (B was removed before the iterator reached it)', cls: 'ok' },
            { text: 'D', cls: 'ok' },
            { text: 'E — may or may not appear, depending on where it landed', cls: 'warn' },
            { text: 'false', cls: 'ok' },
          ],
        },
        {
          name: 'CopyOnWriteArrayList',
          kind: 'snapshot',
          results: [
            { text: 'A', cls: 'ok' },
            { text: 'two writes → two full array copies; the iterator keeps the old array', cls: 'warn' },
            { text: 'B (the snapshot still has it)', cls: 'ok' },
            { text: 'C', cls: 'ok' },
            { text: 'D', cls: 'ok' },
            { text: 'false — never sees E', cls: 'ok' },
          ],
        },
      ],
    };
  return {
    steps: ['it.next()', 'it.remove() — through the iterator', 'it.next()', 'it.next()', 'it.next()', 'it.hasNext()'],
    cols: [
      {
        name: 'ArrayList',
        kind: 'fail-fast',
        results: [
          { text: 'A', cls: 'ok' },
          { text: 'removed A; iterator updates expectedModCount', cls: 'ok' },
          { text: 'B', cls: 'ok' },
          { text: 'C', cls: 'ok' },
          { text: 'D', cls: 'ok' },
          { text: 'false · list = [B, C, D]', cls: 'ok' },
        ],
      },
      {
        name: 'ConcurrentHashMap.keySet()',
        kind: 'weakly consistent',
        results: [
          { text: 'A', cls: 'ok' },
          { text: 'removed A', cls: 'ok' },
          { text: 'B', cls: 'ok' },
          { text: 'C', cls: 'ok' },
          { text: 'D', cls: 'ok' },
          { text: 'false', cls: 'ok' },
        ],
      },
      {
        name: 'CopyOnWriteArrayList',
        kind: 'snapshot',
        results: [
          { text: 'A', cls: 'ok' },
          { text: 'UnsupportedOperationException: snapshot iterators can’t remove', cls: 'bad' },
          { text: '— (use list.removeIf instead)', cls: 'info' },
          { text: '—', cls: 'info' },
          { text: '—', cls: 'info' },
          { text: '—', cls: 'info' },
        ],
      },
    ],
  };
}
interface IS extends SimBase {
  who: Who;
  i: number;
}
function IteratorsMode({ modeSwitch }: { modeSwitch: ReactNode }) {
  const sim = useSim<IS>(
    () => ({ tick: 0, log: [], who: 'other', i: 0 }),
    (s) => (s.i >= 6 ? s : { ...s, tick: s.tick + 1, i: s.i + 1 }),
  );
  const { state: s } = sim;
  const sc = script(s.who);
  const play = (who: Who) => {
    sim.reset({ tick: 0, log: [], who, i: 0 });
    setTimeout(() => {
      sim.setSpeed(1);
      sim.setRunning(true);
    }, 50);
  };
  const log: LogEntry[] = [];
  for (let k = 0; k < s.i; k++) for (const col of sc.cols) log.push({ t: k + 1, level: col.results[k].cls === 'bad' ? 'err' : col.results[k].cls === 'warn' ? 'warn' : col.results[k].cls === 'ok' ? 'ok' : 'info', text: `${col.name}: ${sc.steps[k]} → ${col.results[k].text}` });
  log.reverse();
  const scenarios: Scenario[] = [
    { id: 'other', label: 'Modify while a loop iterates', tag: 'gotcha', note: 'Another code path adds E and removes B mid-iteration. ArrayList fails fast, ConcurrentHashMap carries on with whatever it sees, CopyOnWriteArrayList keeps iterating its snapshot.', run: () => play('other') },
    { id: 'iterator', label: 'Remove through the iterator', tag: 'fix', note: 'Removing via it.remove() is allowed for fail-fast iterators, because the iterator updates its own expected count. Snapshot iterators can’t remove at all.', run: () => play('iterator') },
  ];
  const crashed = sc.cols.filter((col) => col.results.slice(0, s.i).some((r) => r.cls === 'bad')).length;
  return (
    <Playground
      id="conc-iterators"
      title="Iterator contracts"
      sim={{ ...sim, tick: s.i, tickLabel: 'step' }}
      metrics={[
        { label: 'step', value: `${s.i} / ${sc.steps.length}` },
        { label: 'iterators that threw', value: crashed, tone: crashed ? 'bad' : 'ok' },
        { label: 'scenario', value: s.who === 'other' ? 'modified elsewhere' : 'it.remove()' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>All three start as [A, B, C, D]</span>
            </div>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: '0.78rem' }}>
              {sc.steps.map((st, k) => (
                <li key={k} style={{ fontWeight: k === s.i - 1 ? 700 : 400, color: k < s.i ? 'var(--text)' : 'var(--text-faint)' }}>
                  <code>{st}</code>
                </li>
              ))}
            </ol>
          </div>
          <div className="vz-grid-3" style={{ marginTop: 10 }}>
            {sc.cols.map((col) => (
              <div key={col.name} className="vz-box">
                <div className="vz-box-title" style={{ flexWrap: 'wrap', gap: 4 }}>
                  <span>{col.name}</span>
                  <span className="vz-muted">{col.kind}</span>
                </div>
                <div style={{ display: 'grid', gap: 4 }}>
                  {col.results.slice(0, s.i).map((r, k) => (
                    <div key={k} className={`vz-stage ${r.cls === 'info' ? 'skip' : r.cls}`} style={{ minWidth: 0, flex: 'none' }}>
                      <small style={{ color: 'var(--text)' }}>
                        <b style={{ display: 'inline', fontSize: '0.7rem' }}>{k + 1}.</b> {r.text}
                      </small>
                    </div>
                  ))}
                  {s.i === 0 && <span className="vz-muted" style={{ fontSize: '0.74rem' }}>Press ▶ Run or pick a scenario.</span>}
                </div>
              </div>
            ))}
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          {modeSwitch}
          <Group title="Who modifies the collection?">
            <Row label="">
              <Seg value={s.who} options={['other', 'iterator'] as const} labels={{ other: 'another code path', iterator: 'the iterator itself' }} onChange={(v) => sim.reset({ tick: 0, log: [], who: v, i: 0 })} />
            </Row>
          </Group>
        </>
      }
      log={log}
    />
  );
}

export default function ConcurrentLab() {
  const [mode, setMode] = useState<Mode>('counters');
  const sw = <ModeSwitch mode={mode} setMode={setMode} />;
  return mode === 'iterators' ? <IteratorsMode modeSwitch={sw} /> : <CountersMode modeSwitch={sw} />;
}
