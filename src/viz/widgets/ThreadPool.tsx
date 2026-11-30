import { Btn, Group, Playground, Row, Seg, Slider, Spark, addLog, fmt, pct, useSim, type Scenario, type SimBase } from '../kit';

type QueueType = 'unbounded' | 'bounded' | 'synchronous';
type Policy = 'abort' | 'callerRuns' | 'discard' | 'discardOldest';
interface Cfg {
  core: number;
  max: number;
  queue: QueueType;
  capacity: number;
  policy: Policy;
  rate: number; // tasks per tick
  duration: number; // ticks per task
  keepAlive: number;
}
interface Worker {
  id: number;
  core: boolean;
  left: number;
  idle: number;
}
interface S extends SimBase {
  cfg: Cfg;
  workers: Worker[];
  queue: number[]; // enqueue tick
  completed: number;
  rejected: number;
  dropped: number;
  callerBusy: number;
  callerRan: number;
  waits: number[];
  burst: number;
  nextId: number;
  peakThreads: number;
  queueHist: number[];
  threadHist: number[];
  carry: number;
}
const DEF: Cfg = { core: 4, max: 8, queue: 'bounded', capacity: 20, policy: 'abort', rate: 3, duration: 4, keepAlive: 6 };

const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  workers: [],
  queue: [],
  completed: 0,
  rejected: 0,
  dropped: 0,
  callerBusy: 0,
  callerRan: 0,
  waits: [],
  burst: 0,
  nextId: 1,
  peakThreads: 0,
  queueHist: [],
  threadHist: [],
  carry: 0,
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, workers: s0.workers.map((w) => ({ ...w })), queue: [...s0.queue] };
  const c = s.cfg;
  // workers progress
  for (const w of s.workers) {
    if (w.left > 0) {
      w.left -= 1;
      if (w.left === 0) s.completed += 1;
    }
    if (w.left === 0) {
      if (s.queue.length) {
        const enq = s.queue.shift()!;
        s.waits = [...s.waits, s.tick - enq].slice(-300);
        w.left = c.duration;
        w.idle = 0;
      } else w.idle += 1;
    }
  }
  // non-core idle threads die after keepAlive
  const before = s.workers.length;
  s.workers = s.workers.filter((w) => w.core || w.idle < c.keepAlive);
  if (s.workers.length < before) s = addLog(s, 'info', `${before - s.workers.length} non-core thread(s) idle for keepAliveTime → terminated`);

  // arrivals
  const exact = c.rate + s.carry + (s.burst > 0 ? c.rate * 4 : 0);
  let arrivals = Math.floor(exact);
  s.carry = exact - arrivals;
  if (s.burst > 0) s.burst -= 1;
  if (s.callerBusy > 0) {
    s.callerBusy -= 1;
    arrivals = Math.floor(arrivals / 3); // submitting thread is busy running a task itself
  }
  let rejectedNow = 0;
  for (let k = 0; k < arrivals; k++) {
    const running = s.workers.length;
    const coreCount = s.workers.filter((w) => w.core).length;
    if (coreCount < c.core) {
      s.workers.push({ id: s.nextId++, core: true, left: c.duration, idle: 0 });
      s.waits = [...s.waits, 0].slice(-300);
      continue;
    }
    const idleWorker = c.queue === 'synchronous' ? s.workers.find((w) => w.left === 0) : undefined;
    if (idleWorker) {
      idleWorker.left = c.duration;
      idleWorker.idle = 0;
      s.waits = [...s.waits, 0].slice(-300);
      continue;
    }
    const cap = c.queue === 'unbounded' ? Infinity : c.queue === 'synchronous' ? 0 : c.capacity;
    if (s.queue.length < cap) {
      s.queue.push(s.tick);
      continue;
    }
    if (running < c.max) {
      s.workers.push({ id: s.nextId++, core: false, left: c.duration, idle: 0 });
      s.waits = [...s.waits, 0].slice(-300);
      continue;
    }
    // rejection
    rejectedNow += 1;
    if (c.policy === 'abort') s.rejected += 1;
    else if (c.policy === 'discard') s.dropped += 1;
    else if (c.policy === 'discardOldest') {
      s.queue.shift();
      s.queue.push(s.tick);
      s.dropped += 1;
    } else {
      s.callerRan += 1;
      s.callerBusy = Math.max(s.callerBusy, c.duration);
      s.completed += 1;
    }
  }
  if (rejectedNow) {
    const msg =
      c.policy === 'abort'
        ? `${rejectedNow} task(s) → RejectedExecutionException (return 503 / 429 upstream)`
        : c.policy === 'callerRuns'
          ? `${rejectedNow} task(s) run on the CALLER thread → submissions slow down (back-pressure)`
          : `${rejectedNow} task(s) silently dropped`;
    s = addLog(s, c.policy === 'callerRuns' ? 'warn' : 'err', msg);
  }
  if (s.workers.length > s.peakThreads) {
    if (s.workers.length > c.core && s.peakThreads <= c.core) s = addLog(s, 'info', `queue full → growing beyond core: ${s.workers.length} threads`);
    s.peakThreads = s.workers.length;
  }
  if (c.queue === 'unbounded' && s.queue.length > 200 && s.queue.length - arrivals <= 200) s = addLog(s, 'err', `queue has ${s.queue.length} tasks and keeps growing; the pool never grows past core=${c.core} (heap will run out)`);
  if (c.queue === 'synchronous' && c.max >= 200 && s.workers.length > 100 && s0.workers.length <= 100) s = addLog(s, 'err', `${s.workers.length} threads (~${s.workers.length} MB of stacks): newCachedThreadPool thread explosion`);
  s.queueHist = [...s.queueHist, s.queue.length].slice(-60);
  s.threadHist = [...s.threadHist, s.workers.length].slice(-60);
  return s;
}

export default function ThreadPool() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>, burst = 0) => {
    sim.reset({ ...init({ ...DEF, ...p }), burst });
    setTimeout(() => sim.setRunning(true), 50);
  };
  const busy = s.workers.filter((w) => w.left > 0).length;
  const p95 = pct(s.waits, 95);
  const capacityPerTick = c.max / c.duration;

  const scenarios: Scenario[] = [
    { id: 'right', label: 'Right-sized pool, bounded queue', tag: 'basics', note: 'Load (3/tick × 4 ticks = 12 concurrent) fits core + a short queue. Latency stays flat.', run: () => runWith({ rate: 2, core: 8, max: 12 }) },
    {
      id: 'fixed',
      label: 'Executors.newFixedThreadPool under a burst',
      tag: 'failure',
      note: 'Unbounded LinkedBlockingQueue: the pool never grows past core, the queue (and wait time) grows without bound. Max size is meaningless here.',
      run: () => runWith({ queue: 'unbounded', core: 4, max: 32, rate: 2 }, 15),
    },
    { id: 'bounded', label: 'Bounded queue lets the pool grow', tag: 'basics', note: 'Only when the bounded queue is full does the pool start non-core threads, up to max.', run: () => runWith({ queue: 'bounded', capacity: 10, core: 4, max: 12, rate: 2 }, 12) },
    {
      id: 'cached',
      label: 'Executors.newCachedThreadPool',
      tag: 'failure',
      note: 'SynchronousQueue + unbounded max: every burst spawns new threads. Hundreds of platform threads = memory and context-switch explosion.',
      run: () => runWith({ queue: 'synchronous', core: 0, max: 1000, rate: 4, duration: 6 }, 20),
    },
    { id: 'abort', label: 'Saturated: AbortPolicy', tag: 'overload', note: 'Once threads and queue are full, extra tasks fail fast with RejectedExecutionException. Map it to 503/429.', run: () => runWith({ rate: 5, policy: 'abort' }) },
    {
      id: 'caller',
      label: 'Saturated: CallerRunsPolicy',
      tag: 'overload',
      note: 'The submitting thread runs the task itself, which slows down submissions: natural back-pressure. Dangerous on event loops or Kafka consumer threads.',
      run: () => runWith({ rate: 5, policy: 'callerRuns' }),
    },
  ];

  return (
    <Playground
      id="threadpool"
      title="ThreadPoolExecutor"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'threads (core/max)', value: `${s.workers.length} (${c.core}/${c.max >= 1000 ? '∞' : c.max})`, tone: s.workers.length > 100 ? 'bad' : '' },
        { label: 'active', value: busy },
        { label: 'queued', value: s.queue.length, tone: s.queue.length > 100 ? 'bad' : s.queue.length > c.capacity ? 'warn' : '' },
        { label: 'completed', value: s.completed, tone: 'ok' },
        { label: 'rejected', value: s.rejected, tone: s.rejected ? 'bad' : '' },
        { label: 'dropped', value: s.dropped, tone: s.dropped ? 'bad' : '' },
        { label: 'ran on caller', value: s.callerRan, tone: s.callerRan ? 'warn' : '' },
        { label: 'p95 queue wait', value: `${fmt(p95)} ticks`, tone: p95 > 10 ? 'bad' : p95 > 3 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Caller → queue → workers</span>
              <span>
                demand {fmt(c.rate * c.duration, 1)} concurrent · capacity {fmt(capacityPerTick * c.duration)}
              </span>
            </div>
            <div className="vz-flex" style={{ alignItems: 'stretch', flexWrap: 'nowrap', gap: 10 }}>
              <div style={{ minWidth: 70 }}>
                <div className="vz-muted">caller</div>
                <span className={`vz-cell ${s.callerBusy ? 'warn vz-pulse' : 'info'}`} style={{ width: 64, height: 40 }}>
                  {s.callerBusy ? 'running task' : `+${c.rate}/tick`}
                </span>
                {s.burst > 0 && <div className="vz-status bad" style={{ marginTop: 6 }}>burst!</div>}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="vz-muted">
                  {c.queue === 'unbounded' ? 'LinkedBlockingQueue (unbounded)' : c.queue === 'synchronous' ? 'SynchronousQueue (no capacity)' : `ArrayBlockingQueue(${c.capacity})`} · {s.queue.length}
                </div>
                <div className="vz-flex" style={{ gap: 3 }}>
                  {s.queue.slice(0, 60).map((t, i) => (
                    <span key={i} className={`vz-cell ${s.tick - t > 8 ? 'bad' : 'on'}`} style={{ minWidth: 12, height: 18, padding: 0 }} title={`waiting ${s.tick - t} ticks`} />
                  ))}
                  {s.queue.length > 60 && <span className="vz-cell bad">+{s.queue.length - 60}</span>}
                  {c.queue === 'bounded' &&
                    Array.from({ length: Math.max(0, c.capacity - s.queue.length) }).slice(0, 40).map((_, i) => <span key={`e${i}`} className="vz-cell ghost" style={{ minWidth: 12, height: 18, padding: 0 }} />)}
                  {c.queue === 'synchronous' && <span className="vz-muted">hand-off only</span>}
                </div>
              </div>
            </div>
            <div className="vz-muted" style={{ marginTop: 10 }}>
              workers
            </div>
            <div className="vz-flex" style={{ gap: 4 }}>
              {s.workers.slice(0, 80).map((w) => (
                <span
                  key={w.id}
                  className={`vz-cell ${w.left > 0 ? (w.core ? 'on' : 'warn') : 'ghost'}`}
                  style={{ minWidth: 30, height: 26, fontSize: 10 }}
                  title={`${w.core ? 'core' : 'non-core'} thread ${w.left > 0 ? `busy ${w.left} more ticks` : `idle ${w.idle}`}`}
                >
                  {w.left > 0 ? w.left : '·'}
                </span>
              ))}
              {s.workers.length > 80 && <span className="vz-cell bad">+{s.workers.length - 80} threads</span>}
              {Array.from({ length: Math.max(0, Math.min(c.max, 40) - s.workers.length) }).map((_, i) => (
                <span key={`slot${i}`} className="vz-cell ghost" style={{ minWidth: 30, height: 26 }} />
              ))}
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: 'var(--pg-accent)' }} />
                core thread busy
              </span>
              <span>
                <i style={{ background: 'var(--pg-warn)' }} />
                non-core thread busy
              </span>
              <span>
                <i style={{ background: 'var(--pg-bad)' }} />
                task waiting &gt; 8 ticks
              </span>
            </div>
          </div>
          <div className="vz-grid-2">
            <Spark label="queue length" data={s.queueHist} color="#f89820" />
            <Spark label="live threads (dashed = core)" data={s.threadHist} threshold={c.core} color="#3e9bff" />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Pool">
            <Slider label="corePoolSize" value={c.core} min={0} max={16} onChange={(v) => setCfg({ core: v, max: Math.max(v, c.max) })} />
            <Slider label="maximumPoolSize" value={Math.min(c.max, 64)} min={Math.max(1, c.core)} max={64} onChange={(v) => setCfg({ max: v })} />
            <Row label="workQueue">
              <Seg value={c.queue} options={['unbounded', 'bounded', 'synchronous'] as const} labels={{ unbounded: 'unbounded', bounded: 'bounded', synchronous: 'Synchronous' }} onChange={(v) => setCfg({ queue: v })} />
            </Row>
            {c.queue === 'bounded' && <Slider label="queue capacity" value={c.capacity} min={1} max={100} onChange={(v) => setCfg({ capacity: v })} />}
            <Row label="rejection">
              <Seg value={c.policy} options={['abort', 'callerRuns', 'discard', 'discardOldest'] as const} labels={{ abort: 'Abort', callerRuns: 'CallerRuns', discard: 'Discard', discardOldest: 'Oldest' }} onChange={(v) => setCfg({ policy: v })} />
            </Row>
          </Group>
          <Group title="Load">
            <Slider label="arrivals" value={c.rate} min={0.5} max={10} step={0.5} unit="/tick" onChange={(v) => setCfg({ rate: v })} />
            <Slider label="task duration" value={c.duration} min={1} max={12} unit=" ticks" onChange={(v) => setCfg({ duration: v })} />
            <Btn kind="danger" onClick={() => setState((x) => addLog({ ...x, burst: 10 }, 'warn', 'Traffic burst: 5× arrivals for 10 ticks'))}>
              ⚡ Traffic burst
            </Btn>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
