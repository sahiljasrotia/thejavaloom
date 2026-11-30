import { Btn, Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

type Breaker = 'CLOSED' | 'OPEN' | 'HALF_OPEN';
interface Cfg {
  rate: number;
  capacity: number;
  retries: number;
  jitter: boolean;
  breaker: boolean;
  fallback: boolean;
  timeout: number; // ticks a failing call holds a thread
}
interface S extends SimBase {
  cfg: Cfg;
  outage: number;
  slow: number;
  thrash: number;
  q: number[][]; // q[level][delay] retries waiting
  br: Breaker;
  openLeft: number;
  win: { ok: number; fail: number }[];
  okTotal: number;
  failTotal: number;
  fbTotal: number;
  shortTotal: number;
  offeredHist: number[];
  okHist: number[];
  threads: number;
  retriesNow: number;
}
const DEF: Cfg = { rate: 50, capacity: 70, retries: 0, jitter: true, breaker: false, fallback: false, timeout: 3 };
const POOL = 200;
const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  outage: 0,
  slow: 0,
  thrash: 0,
  q: [Array(8).fill(0), Array(8).fill(0), Array(8).fill(0)],
  br: 'CLOSED',
  openLeft: 0,
  win: [],
  okTotal: 0,
  failTotal: 0,
  fbTotal: 0,
  shortTotal: 0,
  offeredHist: [],
  okHist: [],
  threads: 0,
  retriesNow: 0,
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, q: s0.q.map((x) => [...x]) };
  const c = s.cfg;
  // pull due retries
  const due = s.q.map((lvl) => lvl.shift() ?? 0);
  s.q.forEach((lvl) => lvl.push(0));
  const levels = [c.rate, ...due]; // attempt level 0 = new requests
  s.retriesNow = due.reduce((a, b) => a + b, 0);
  const attemptsTotal = levels.reduce((a, b) => a + b, 0);

  // breaker gate
  let allowedFrac = 1;
  if (c.breaker) {
    if (s.br === 'OPEN') {
      s.openLeft -= 1;
      allowedFrac = 0;
      if (s.openLeft <= 0) {
        s.br = 'HALF_OPEN';
        s = addLog(s, 'info', 'Circuit HALF_OPEN: letting 5 trial calls through');
      }
    } else if (s.br === 'HALF_OPEN') allowedFrac = Math.min(1, 5 / Math.max(1, attemptsTotal));
  }
  const shortCircuited = Math.round(attemptsTotal * (1 - allowedFrac));
  s.shortTotal += shortCircuited;
  const offered = attemptsTotal - shortCircuited;

  // client thread budget
  const holdOk = 1;
  const holdFail = s.outage > 0 || s.slow > 0 ? c.timeout : 1;
  // downstream behaviour
  let effCap = c.capacity;
  if (s.thrash > 0) effCap = Math.round(c.capacity * 0.45);
  let ok = 0;
  if (s.outage > 0) {
    ok = 0;
    s.outage -= 1;
    if (s.outage === 0) s = addLog(s, 'ok', 'Downstream process is healthy again (if load allows it to recover)');
  } else if (s.slow > 0) {
    s.slow -= 1;
    ok = c.timeout >= 6 ? Math.min(offered, effCap) : 0;
  } else ok = Math.min(offered, effCap);
  const fail = offered - ok;
  if (offered > c.capacity * 1.15 && s.outage === 0) {
    if (s.thrash === 0) s = addLog(s, 'err', `Downstream overloaded: ${offered} req/tick vs capacity ${c.capacity} → it thrashes and serves even less`);
    s.thrash = 3;
  } else if (s.thrash > 0) s.thrash -= 1;

  s.threads = Math.min(POOL * 2, ok * holdOk + fail * holdFail);
  let poolRejected = 0;
  if (s.threads > POOL) {
    poolRejected = Math.round(((s.threads - POOL) / s.threads) * c.rate);
    if (s.tick % 4 === 0) s = addLog(s, 'err', `Caller’s own thread pool exhausted (${POOL}) waiting on timeouts → our service fails too (cascading failure)`);
  }

  // distribute failures across levels proportionally and schedule retries
  const failFrac = offered ? fail / offered : 0;
  let finalFail = poolRejected;
  levels.forEach((n, lvl) => {
    const passed = Math.round(n * allowedFrac);
    const failedHere = Math.round(passed * failFrac);
    const short = n - passed;
    const exhausted = lvl >= c.retries;
    if (exhausted) finalFail += failedHere;
    else {
      // schedule into next level
      for (let k = 0; k < failedHere; k++) {
        const base = c.jitter ? 1 + Math.floor(Math.random() * (2 ** (lvl + 1))) : 1;
        s.q[lvl][Math.min(7, base - 1)] += 1;
      }
    }
    if (lvl === 0) finalFail += short; // new requests short-circuited
  });
  let fb = 0;
  if (c.fallback) {
    fb = finalFail;
    finalFail = 0;
  }
  s.okTotal += Math.min(c.rate, ok); // a success on any attempt answers one user request
  s.failTotal += finalFail;
  s.fbTotal += fb;

  // breaker accounting
  if (c.breaker && s.br !== 'OPEN') {
    s.win = [...s.win, { ok, fail }].slice(-3);
    const tot = s.win.reduce((a, w) => a + w.ok + w.fail, 0);
    const fr = tot ? s.win.reduce((a, w) => a + w.fail, 0) / tot : 0;
    if (s.br === 'HALF_OPEN') {
      if (fail === 0 && ok > 0) {
        s.br = 'CLOSED';
        s.win = [];
        s = addLog(s, 'ok', 'Trial calls succeeded → circuit CLOSED');
      } else if (offered > 0) {
        s.br = 'OPEN';
        s.openLeft = 6;
        s = addLog(s, 'warn', 'Trial call failed → circuit OPEN again');
      }
    } else if (tot >= 20 && fr >= 0.5) {
      s.br = 'OPEN';
      s.openLeft = 6;
      s.win = [];
      s = addLog(s, 'warn', `Failure rate ${Math.round(fr * 100)}% ≥ 50% → circuit OPEN: failing fast for 6 ticks, downstream gets breathing room`);
    }
  }
  s.offeredHist = [...s.offeredHist, offered].slice(-60);
  s.okHist = [...s.okHist, Math.round(((Math.min(c.rate, ok) + fb) / c.rate) * 100)].slice(-60);
  return s;
}

export default function Resilience() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const outage = () => setState((x) => addLog({ ...x, outage: 12 }, 'err', 'Downstream outage: every call fails for 12 ticks'));
  const slowdown = () => setState((x) => addLog({ ...x, slow: 15 }, 'warn', 'Downstream slowdown: responses take 6 ticks for 15 ticks'));
  const runWith = (p: Partial<Cfg>, ev: 'outage' | 'slow' = 'outage') => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      for (let i = 0; i < 4; i++) sim.stepOnce();
      if (ev === 'outage') outage();
      else slowdown();
      sim.setRunning(true);
    }, 60);
  };
  const total = s.okTotal + s.failTotal + s.fbTotal;
  const succ = total ? ((s.okTotal + s.fbTotal) / total) * 100 : 100;
  const lastOffered = s.offeredHist[s.offeredHist.length - 1] ?? 0;

  const scenarios: Scenario[] = [
    { id: 'naked', label: 'Outage with no protection', tag: 'basics', note: 'Every request during the outage fails. Afterwards traffic returns to normal immediately because nothing amplified it.', run: () => runWith({}) },
    {
      id: 'storm',
      label: '3 retries, no jitter → retry storm',
      tag: 'failure',
      note: 'Each failure becomes up to 3 more calls, arriving in synchronized waves. Offered load exceeds capacity even after the outage ends, so the dependency can’t recover.',
      run: () => runWith({ retries: 3, jitter: false }),
    },
    { id: 'breaker', label: 'Circuit breaker + fallback', tag: 'fix', note: 'Once the failure rate crosses 50% the breaker opens and calls fail fast to a fallback. The downstream gets no load and recovers; half-open probes close the circuit.', run: () => runWith({ retries: 1, breaker: true, fallback: true }) },
    {
      id: 'slow-no-timeout',
      label: 'Slow dependency, long timeouts',
      tag: 'failure',
      note: 'Calls hang for the full timeout and hold caller threads. Your own thread pool exhausts: the slow dependency takes your service down too.',
      run: () => runWith({ timeout: 8 }, 'slow'),
    },
    { id: 'slow-timeout', label: 'Slow dependency, tight timeout + breaker', tag: 'fix', note: 'A short timeout bounds how long threads are held; the breaker stops calling a dependency that is timing out.', run: () => runWith({ timeout: 2, breaker: true, fallback: true }, 'slow') },
  ];

  const bx = (st: Breaker) => (st === 'CLOSED' ? 70 : st === 'OPEN' ? 250 : 430);
  return (
    <Playground
      id="resilience"
      title="Resilience"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'user success', value: `${fmt(succ, 1)}%`, tone: succ > 95 ? 'ok' : succ > 80 ? 'warn' : 'bad' },
        { label: 'fallbacks served', value: fmt(s.fbTotal), tone: s.fbTotal ? 'warn' : '' },
        { label: 'errors', value: fmt(s.failTotal), tone: s.failTotal ? 'bad' : 'ok' },
        { label: 'load on downstream', value: `${fmt((lastOffered / c.capacity) * 100)}%`, tone: lastOffered > c.capacity ? 'bad' : '' },
        { label: 'retries this tick', value: s.retriesNow, tone: s.retriesNow > c.rate ? 'bad' : s.retriesNow ? 'warn' : '' },
        { label: 'short-circuited', value: fmt(s.shortTotal) },
        { label: 'caller threads', value: `${Math.min(s.threads, POOL)}/${POOL}`, tone: s.threads > POOL ? 'bad' : s.threads > POOL * 0.7 ? 'warn' : '' },
        { label: 'downstream', value: s.outage > 0 ? 'DOWN' : s.slow > 0 ? 'SLOW' : s.thrash > 0 ? 'overloaded' : 'healthy', tone: s.outage || s.thrash ? 'bad' : s.slow ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Circuit breaker {c.breaker ? '' : '(disabled)'}</span>
              {c.breaker && s.br === 'OPEN' && <span className="vz-status bad">open for {s.openLeft}</span>}
            </div>
            <svg className="vz-svg" viewBox="0 0 500 90" style={{ opacity: c.breaker ? 1 : 0.35 }} role="img" aria-label="Breaker states">
              <defs>
                <marker id="cb-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill="var(--text-faint)" />
                </marker>
              </defs>
              <path d="M120 35 L200 35" stroke="var(--text-faint)" markerEnd="url(#cb-arr)" />
              <text x={160} y={28} textAnchor="middle" fontSize={9} style={{ fill: 'var(--text-muted)' }}>
                failure ≥ 50%
              </text>
              <path d="M300 35 L380 35" stroke="var(--text-faint)" markerEnd="url(#cb-arr)" />
              <text x={340} y={28} textAnchor="middle" fontSize={9} style={{ fill: 'var(--text-muted)' }}>
                wait elapsed
              </text>
              <path d="M430 62 Q 250 100 70 62" stroke="var(--text-faint)" fill="none" markerEnd="url(#cb-arr)" />
              <text x={250} y={88} textAnchor="middle" fontSize={9} style={{ fill: 'var(--text-muted)' }}>
                trials succeed
              </text>
              {(['CLOSED', 'OPEN', 'HALF_OPEN'] as Breaker[]).map((st) => (
                <g key={st}>
                  <rect
                    x={bx(st) - 50}
                    y={14}
                    width={100}
                    height={42}
                    rx={21}
                    fill={s.br === st && c.breaker ? (st === 'CLOSED' ? 'color-mix(in srgb, var(--pg-ok) 25%, var(--bg-elev))' : st === 'OPEN' ? 'color-mix(in srgb, var(--pg-bad) 25%, var(--bg-elev))' : 'color-mix(in srgb, var(--pg-warn) 25%, var(--bg-elev))') : 'var(--bg-elev)'}
                    stroke={s.br === st && c.breaker ? (st === 'CLOSED' ? 'var(--pg-ok)' : st === 'OPEN' ? 'var(--pg-bad)' : 'var(--pg-warn)') : 'var(--border-strong)'}
                    strokeWidth={2}
                  />
                  <text x={bx(st)} y={40} textAnchor="middle" fontSize={12} fontWeight={700}>
                    {st}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="vz-grid-2">
            <Spark label={`calls reaching downstream (dashed = capacity ${c.capacity})`} data={s.offeredHist} threshold={c.capacity} color={(v) => (v > c.capacity ? '#e5484d' : '#3e9bff')} />
            <Spark label="requests answered OK or by fallback (%)" data={s.okHist} max={100} color={(v) => (v > 90 ? '#6db33f' : v > 40 ? '#f5a524' : '#e5484d')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Client policy (Resilience4j)">
            <Slider label="retries" value={c.retries} min={0} max={3} onChange={(v) => setCfg({ retries: v })} />
            <Toggle label="exponential back-off with jitter" checked={c.jitter} onChange={(v) => setCfg({ jitter: v })} />
            <Slider label="timeout" value={c.timeout} min={1} max={8} unit=" ticks" onChange={(v) => setCfg({ timeout: v })} />
            <Toggle label="circuit breaker" checked={c.breaker} onChange={(v) => setCfg({ breaker: v })} />
            <Toggle label="fallback (cached value)" checked={c.fallback} onChange={(v) => setCfg({ fallback: v })} />
          </Group>
          <Group title="Traffic & chaos">
            <Slider label="requests" value={c.rate} min={10} max={100} step={5} unit="/tick" onChange={(v) => setCfg({ rate: v })} />
            <Row label="">
              <span className="vz-flex">
                <Btn kind="danger" onClick={outage}>
                  💥 Outage
                </Btn>
                <Btn onClick={slowdown}>🐢 Slowdown</Btn>
              </span>
            </Row>
            <Row label="downstream capacity">
              <Seg value={c.capacity} options={[60, 70, 100] as const} onChange={(v) => setCfg({ capacity: v })} />
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
