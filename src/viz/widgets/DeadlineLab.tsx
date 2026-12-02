import { Group, Playground, Slider, Spark, Toggle, addLog, fmt, pct, useSim, type Scenario, type SimBase } from '../kit';

interface Cfg {
  deadline: number; // client deadline, ms
  propagate: boolean; // orders → inventory call keeps the gRPC Context
  cancelAware: boolean; // inventory checks Context.isCancelled()
  hopTimeout: number; // orders' own timeout for the inventory call, ms
  retries: number; // extra attempts orders makes to inventory
  invLatency: number; // normal inventory latency, ms
  slowPct: number; // % of inventory calls that take 6× longer
  rate: number; // requests per second
}
const DEF: Cfg = { deadline: 300, propagate: true, cancelAware: true, hopTimeout: 1000, retries: 0, invLatency: 80, slowPct: 0, rate: 40 };
const WORKERS = 10; // inventory worker threads → 10,000 busy-ms of capacity per second

interface Bar {
  row: string;
  from: number;
  to: number;
  tone: 'ok' | 'bad' | 'warn' | 'info';
  label?: string;
}
interface Req {
  ok: boolean;
  latency: number; // what the client saw
  invCalls: number;
  busy: number; // inventory busy ms
  wasted: number; // inventory busy ms after the client gave up
  bars: Bar[];
  outcome: string;
}
interface S extends SimBase {
  cfg: Cfg;
  load: number; // inventory utilisation (smoothed), drives queueing delay
  recent: Req[];
  last: Req | null;
  okHist: number[];
  utilHist: number[];
  total: number;
}
const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, load: 0, recent: [], last: null, okHist: [], utilHist: [], total: 0 });

function simulate(c: Cfg, load: number): Req {
  const D = c.deadline;
  // queueing delay as inventory saturates: calls wait for a worker (latency grows, work doesn't)
  const queue = load > 0.75 ? Math.min(4, 1 + (load - 0.75) * 6) : 1;
  const bars: Bar[] = [];
  const gwStart = 1;
  const ordStart = gwStart + 20;
  let t = ordStart + 40; // orders calls inventory after its own 40 ms of work
  let invCalls = 0;
  let busy = 0;
  let wasted = 0;
  let result = { ok: false, at: t };
  for (let attempt = 0; attempt <= c.retries; attempt++) {
    // with the inherited deadline, orders only retries while budget remains
    if (c.propagate && t >= D) break;
    invCalls++;
    const slow = Math.random() * 100 < c.slowPct;
    const service = c.invLatency * (slow ? 6 : 1) * (0.8 + Math.random() * 0.4); // CPU/DB time
    const work = Math.round(service * queue); // what the caller waits, including queueing
    const attemptDeadline = c.propagate ? Math.min(t + c.hopTimeout, D) : t + c.hopTimeout;
    const done = t + work + 2;
    if (done <= attemptDeadline) {
      busy += service;
      wasted += Math.max(0, t + work - Math.max(t, D)) / queue;
      bars.push({ row: `inventory #${attempt + 1}`, from: t, to: t + work, tone: done + 7 <= D ? 'ok' : 'warn', label: done + 7 <= D ? `${work} ms` : `${work} ms · too late` });
      result = { ok: true, at: done };
      break;
    }
    // the attempt times out: the stream is cancelled; inventory stops only if it checks for cancellation
    const end = c.cancelAware ? attemptDeadline : t + work;
    busy += Math.min(service, (end - t) / queue);
    wasted += Math.max(0, end - Math.max(t, D)) / queue;
    bars.push({ row: `inventory #${attempt + 1}`, from: t, to: end, tone: 'bad', label: c.cancelAware ? 'cancelled' : `${work} ms, result dropped` });
    result = { ok: false, at: attemptDeadline };
    t = attemptDeadline + 20; // back-off before the next attempt
  }
  return finish(c, D, bars, invCalls, busy, wasted, result, ordStart, gwStart);
}

function finish(c: Cfg, D: number, bars: Bar[], invCalls: number, busy: number, wasted: number, r: { ok: boolean; at: number }, ordStart: number, gwStart: number): Req {
  const ordersEnd = r.at + 5;
  const clientEnd = ordersEnd + 2;
  const ok = r.ok && clientEnd <= D;
  const clientSaw = Math.min(clientEnd, D);
  const ordersStop = c.propagate ? Math.min(ordersEnd, D) : ordersEnd;
  const all: Bar[] = [
    { row: 'client', from: 0, to: clientSaw, tone: ok ? 'ok' : 'bad', label: ok ? `OK ${clientSaw} ms` : `DEADLINE_EXCEEDED ${D} ms` },
    { row: 'gateway', from: gwStart, to: Math.min(ordersEnd + 1, D), tone: 'info' },
    { row: 'orders', from: ordStart, to: ordersStop, tone: ordersStop > D ? 'warn' : 'info', label: ordersStop > D ? 'still working after client gave up' : undefined },
    ...bars,
  ];
  return {
    ok,
    latency: clientSaw,
    invCalls,
    busy,
    wasted,
    bars: all,
    outcome: ok ? 'OK' : r.ok ? 'answer arrived after the client deadline' : 'inventory timed out',
  };
}

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1 };
  const c = s.cfg;
  const reqs: Req[] = [];
  for (let i = 0; i < c.rate; i++) reqs.push(simulate(c, s.load));
  const busy = reqs.reduce((a, r) => a + r.busy, 0);
  const util = busy / (WORKERS * 1000);
  const prevLoad = s.load;
  s.load = s.load * 0.5 + util * 0.5;
  s.recent = [...s.recent, ...reqs].slice(-400);
  s.last = reqs[reqs.length - 1];
  s.total += reqs.length;
  const okPct = (reqs.filter((r) => r.ok).length / reqs.length) * 100;
  s.okHist = [...s.okHist, Math.round(okPct)].slice(-60);
  s.utilHist = [...s.utilHist, Math.round(util * 100)].slice(-60);
  const calls = reqs.reduce((a, r) => a + r.invCalls, 0);
  if (util > 1 && prevLoad <= 1) s = addLog(s, 'err', `Inventory saturated: ${fmt(util * 100)}% of its ${WORKERS} workers → queueing makes every call slower`);
  else if (util < 0.8 && prevLoad >= 1) s = addLog(s, 'ok', 'Inventory back under capacity');
  if (s.tick % 3 === 1) {
    const waste = reqs.reduce((a, r) => a + r.wasted, 0);
    s = addLog(
      s,
      okPct > 95 ? 'ok' : okPct > 70 ? 'warn' : 'err',
      `${c.rate} requests: ${fmt(okPct)}% OK · ${calls} inventory calls${calls > c.rate ? ` (×${fmt(calls / c.rate, 1)})` : ''}${waste ? ` · ${fmt(waste)} ms of inventory work after clients gave up` : ''}`,
    );
  }
  return s;
}

const TONE_COLOR = { ok: 'var(--pg-ok)', bad: 'var(--pg-bad)', warn: 'var(--pg-warn)', info: 'var(--pg-info)' };

function Timeline({ req, deadline }: { req: Req; deadline: number }) {
  const max = Math.max(deadline * 1.25, ...req.bars.map((b) => b.to)) * 1.04;
  const rows = Array.from(new Set(req.bars.map((b) => b.row)));
  const x = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="vz-box">
      <div className="vz-box-title">
        <span>Last request · {req.outcome}</span>
        <span className={`vz-status ${req.ok ? 'ok' : 'bad'}`}>{req.ok ? 'OK' : 'failed'}</span>
      </div>
      <div style={{ position: 'relative', display: 'grid', gap: 5 }}>
        {rows.map((row) => (
          <div key={row} style={{ display: 'grid', gridTemplateColumns: '86px minmax(0,1fr)', alignItems: 'center', gap: 6 }}>
            <span className="vz-mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {row}
            </span>
            <div style={{ position: 'relative', height: 20, background: 'var(--bg-soft)', borderRadius: 5 }}>
              {req.bars
                .filter((b) => b.row === row)
                .map((b, i) => (
                  <div
                    key={i}
                    title={b.label}
                    style={{
                      position: 'absolute',
                      left: x(b.from),
                      width: `max(3px, ${((b.to - b.from) / max) * 100}%)`,
                      top: 2,
                      bottom: 2,
                      borderRadius: 4,
                      background: `color-mix(in srgb, ${TONE_COLOR[b.tone]} 45%, transparent)`,
                      border: `1px solid ${TONE_COLOR[b.tone]}`,
                    }}
                  />
                ))}
              {req.bars
                .filter((b) => b.row === row && b.label)
                .map((b, i) => (
                  // the label starts at the bar and may run past it; if it can't fit before the edge it is hidden, never cut
                  <span
                    key={`l${i}`}
                    className="vz-fit"
                    style={{ position: 'absolute', left: x(b.from), right: 0, top: 0, bottom: 0, paddingLeft: 5, fontSize: '0.64rem', lineHeight: '20px', fontWeight: 600, color: 'var(--text)', textShadow: '0 0 3px var(--bg-elev), 0 0 2px var(--bg-elev)', pointerEvents: 'none' }}
                  >
                    {b.label}
                  </span>
                ))}
              <div style={{ position: 'absolute', left: x(deadline), top: -3, bottom: -3, width: 2, background: 'var(--pg-bad)' }} />
            </div>
          </div>
        ))}
        <div style={{ display: 'grid', gridTemplateColumns: '86px minmax(0,1fr)', gap: 6 }}>
          <span />
          <div style={{ position: 'relative', height: 14, fontSize: '0.64rem', color: 'var(--text-faint)' }}>
            <span style={{ position: 'absolute', left: 0 }}>0 ms</span>
            <span style={{ position: 'absolute', left: x(deadline), transform: 'translateX(-50%)', color: 'var(--pg-bad)', fontWeight: 700 }}>deadline {deadline} ms</span>
            <span style={{ position: 'absolute', right: 0 }}>{fmt(max)} ms</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DeadlineLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => sim.setRunning(true), 60);
  };
  const r = s.recent.slice(-200);
  const okPct = r.length ? (r.filter((x) => x.ok).length / r.length) * 100 : 100;
  const p99 = pct(
    r.map((x) => x.latency),
    99,
  );
  const amp = r.length ? r.reduce((a, x) => a + x.invCalls, 0) / r.length : 1;
  const waste = r.length ? r.reduce((a, x) => a + x.wasted, 0) / r.length : 0;
  const util = s.utilHist[s.utilHist.length - 1] ?? 0;

  const scenarios: Scenario[] = [
    { id: 'healthy', label: 'Healthy: 300 ms budget, fast inventory', tag: 'basics', note: 'Each hop sees a smaller remaining budget. Requests finish around 150 ms, well inside the deadline.', run: () => runWith({}) },
    {
      id: 'slow-prop',
      label: 'Inventory slow, deadline propagated',
      tag: 'basics',
      note: '30% of inventory calls take ~480 ms. Those requests fail at exactly 300 ms, and inventory is cancelled at the same moment: no wasted work.',
      run: () => runWith({ slowPct: 30 }),
    },
    {
      id: 'slow-lost',
      label: 'Inventory slow, deadline lost (new thread)',
      tag: 'failure',
      note: 'Orders calls inventory from a pool thread without the gRPC Context, so the call uses its own 5 s timeout. The client still fails at 300 ms, but inventory keeps working on answers nobody reads. Watch “wasted work”.',
      run: () => runWith({ slowPct: 30, propagate: false, hopTimeout: 5000 }),
    },
    {
      id: 'storm',
      label: 'Lost deadline + 3 retries → overload',
      tag: 'failure',
      note: 'Orders doesn’t know the client’s deadline, so it keeps retrying (250 ms per attempt, up to 4 attempts) long after the client gave up — and inventory never checks for cancellation, so every abandoned attempt still runs to the end. Inventory saturates, queueing pushes even the fast calls past 250 ms, and success collapses.',
      run: () => runWith({ slowPct: 40, propagate: false, hopTimeout: 250, retries: 3, cancelAware: false }),
    },
    { id: 'tight', label: 'Deadline tighter than normal latency', tag: 'gotcha', note: 'A 110 ms budget is below the normal end-to-end time (~150 ms), so healthy requests fail too. Deadlines come from SLOs and measured p99s, not guesses.', run: () => runWith({ deadline: 110 }) },
    {
      id: 'fix',
      label: 'Fix: propagate, cap each attempt, 1 retry',
      tag: 'fix',
      note: 'Context propagated, inventory stops on cancellation, a 110 ms cap per attempt (just above inventory’s normal p99) and 1 retry inside the same 300 ms deadline. Most slow calls now succeed on the retry.',
      run: () => runWith({ slowPct: 30, hopTimeout: 110, retries: 1 }),
    },
  ];

  return (
    <Playground
      id="grpc-deadlines"
      title="Deadline propagation"
      sim={{ ...sim, tick: s.tick, tickLabel: 'second' }}
      metrics={[
        { label: 'requests OK', value: `${fmt(okPct, 1)}%`, tone: okPct > 97 ? 'ok' : okPct > 80 ? 'warn' : 'bad' },
        { label: 'client p99', value: `${fmt(p99)} ms`, tone: p99 >= c.deadline ? 'bad' : '' },
        { label: 'inventory calls / request', value: `×${fmt(amp, 2)}`, tone: amp > 1.5 ? 'bad' : amp > 1.05 ? 'warn' : 'ok' },
        { label: 'wasted work / request', value: `${fmt(waste)} ms`, tone: waste > 50 ? 'bad' : waste > 0 ? 'warn' : 'ok' },
        { label: 'inventory load', value: `${util}%`, tone: util > 100 ? 'bad' : util > 75 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-pipeline" style={{ marginBottom: 10 }}>
            <div className="vz-stage ok">
              <b>client</b>
              <small>deadline {c.deadline} ms</small>
            </div>
            <span className="vz-arrow">→</span>
            <div className="vz-stage">
              <b>gateway</b>
              <small>20 ms · inherits deadline</small>
            </div>
            <span className="vz-arrow">→</span>
            <div className="vz-stage">
              <b>orders</b>
              <small>40 ms · {c.propagate ? 'Context propagated' : 'calls from a pool thread: Context lost'}</small>
            </div>
            <span className="vz-arrow">→</span>
            <div className={`vz-stage ${util > 100 ? 'bad' : c.slowPct ? 'warn' : ''}`}>
              <b>inventory</b>
              <small>
                {c.invLatency} ms{c.slowPct ? ` · ${c.slowPct}% take 6×` : ''} · {WORKERS} workers
              </small>
            </div>
          </div>
          {s.last ? <Timeline req={s.last} deadline={c.deadline} /> : <p className="vz-muted">Press ▶ Run or pick a scenario: each second, {c.rate} requests go through the chain.</p>}
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Spark label="requests OK per second (%)" data={s.okHist} max={100} color={(v) => (v > 95 ? '#6db33f' : v > 70 ? '#f5a524' : '#e5484d')} />
            <Spark label="inventory load (%) · dashed = capacity" data={s.utilHist} threshold={100} color={(v) => (v > 100 ? '#e5484d' : v > 75 ? '#f5a524' : '#3e9bff')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Client">
            <Slider label="deadline" value={c.deadline} min={100} max={1000} step={10} unit=" ms" onChange={(v) => setCfg({ deadline: v })} />
          </Group>
          <Group title="orders → inventory call">
            <Toggle label="propagate Context (deadline + cancellation)" checked={c.propagate} onChange={(v) => setCfg({ propagate: v })} />
            <Toggle label="inventory stops when cancelled" checked={c.cancelAware} onChange={(v) => setCfg({ cancelAware: v })} />
            <Slider label="per-attempt timeout" value={c.hopTimeout} min={100} max={5000} step={50} unit=" ms" onChange={(v) => setCfg({ hopTimeout: v })} />
            <Slider label="retries" value={c.retries} min={0} max={3} onChange={(v) => setCfg({ retries: v })} />
          </Group>
          <Group title="Inventory">
            <Slider label="normal latency" value={c.invLatency} min={20} max={200} step={10} unit=" ms" onChange={(v) => setCfg({ invLatency: v })} />
            <Slider label="slow calls" value={c.slowPct} min={0} max={60} step={5} unit="%" onChange={(v) => setCfg({ slowPct: v })} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
