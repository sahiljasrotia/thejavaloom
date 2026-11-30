import { Group, Playground, Slider, Spark, Toggle, addLog, fmt, pct, useSim, type Scenario, type SimBase } from '../kit';

interface Cfg {
  rate: number; // requests per tick per pod
  base: number; // query ticks
  pool: number;
  pods: number;
  dbCores: number;
  timeout: number;
  slow: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  conns: number[]; // remaining ticks, 0 = idle
  waiting: number[]; // arrival ticks
  lat: number[];
  done: number;
  timeouts: number;
  hist: number[];
  latHist: number[];
  carry: number;
  contention: number;
}
const DEF: Cfg = { rate: 4, base: 2, pool: 10, pods: 4, dbCores: 16, timeout: 10, slow: false };
const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, conns: Array(cfg.pool).fill(0), waiting: [], lat: [], done: 0, timeouts: 0, hist: [], latHist: [], carry: 0, contention: 1 });

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, conns: [...s0.conns], waiting: [...s0.waiting] };
  const c = s.cfg;
  if (s.conns.length !== c.pool) s.conns = Array.from({ length: c.pool }, (_, i) => s.conns[i] ?? 0);
  let completed = 0;
  s.conns = s.conns.map((t) => {
    if (t > 0 && t - 1 <= 0) completed += 1;
    return Math.max(0, t - 1);
  });
  const exact = c.rate + s.carry;
  const arrivals = Math.floor(exact);
  s.carry = exact - arrivals;
  for (let i = 0; i < arrivals; i++) s.waiting.push(s.tick);
  // timeouts
  const before = s.waiting.length;
  s.waiting = s.waiting.filter((t) => s.tick - t < c.timeout);
  const to = before - s.waiting.length;
  if (to) {
    s.timeouts += to;
    if (s.tick % 3 === 0) s = addLog(s, 'err', `${to} request(s): SQLTransientConnectionException — Connection is not available, request timed out after ${c.timeout} ticks`);
  }
  // DB contention: total active connections across all pods vs what the DB can run efficiently
  const activePerPod = s.conns.filter((t) => t > 0).length;
  const dbActive = activePerPod * c.pods;
  const optimal = c.dbCores * 2;
  s.contention = Math.max(1, Math.pow(dbActive / optimal, 1.3));
  for (let i = 0; i < s.conns.length && s.waiting.length; i++) {
    if (s.conns[i] === 0) {
      const t = s.waiting.shift()!;
      const q = Math.max(1, Math.round(c.base * (c.slow ? 5 : 1) * s.contention));
      s.conns[i] = q;
      s.lat = [...s.lat, s.tick - t + q].slice(-300);
    }
  }
  s.done += completed;
  s.hist = [...s.hist, completed * c.pods].slice(-60);
  s.latHist = [...s.latHist, pct(s.lat.slice(-30), 95)].slice(-60);
  if (s.contention > 2 && s.tick % 6 === 0) s = addLog(s, 'warn', `DB has ${dbActive} active connections for ${c.dbCores} cores → each query is ${fmt(s.contention, 1)}× slower (context switching, lock contention)`);
  return s;
}

export default function HikariLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => sim.setRunning(true), 50);
  };
  const thr = s.hist.slice(-10);
  const rps = thr.length ? thr.reduce((a, b) => a + b, 0) / thr.length : 0;
  const p95 = pct(s.lat.slice(-100), 95);
  const active = s.conns.filter((t) => t > 0).length;
  const littles = c.rate * c.base * (c.slow ? 5 : 1);

  const scenarios: Scenario[] = [
    { id: 'right', label: 'Right-sized: 4 pods × 10 connections', tag: 'basics', note: 'Little’s Law: 4 req/tick × 2 ticks ≈ 8 busy connections per pod. 40 total active on a 16-core DB is fine.', run: () => runWith({}) },
    { id: 'small', label: 'Pool too small (3)', tag: 'failure', note: 'Requests queue for a connection, latency climbs, and once waits exceed connectionTimeout they fail.', run: () => runWith({ pool: 3 }) },
    {
      id: 'huge',
      label: '“Bigger is better”: 12 pods × 60 connections',
      tag: 'failure',
      note: 'Hundreds of active connections on 16 cores: the database thrashes and every query slows down, so the pools stay full. More connections → lower throughput.',
      run: () => runWith({ pods: 12, pool: 60, rate: 6 }),
    },
    { id: 'slow', label: 'A slow query ships (5× slower)', tag: 'failure', note: 'The pool is sized for 2-tick queries. One regression and the same traffic needs 5× the connections. Fix the query, don’t raise the pool.', run: () => runWith({ slow: true }) },
    { id: 'failfast', label: 'Short connectionTimeout', tag: 'basics', note: 'Failing fast (2 ticks) sheds load instead of piling up threads waiting for connections.', run: () => runWith({ pool: 4, timeout: 2 }) },
  ];

  return (
    <Playground
      id="hikari"
      title="Connection pool"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'throughput (all pods)', value: `${fmt(rps, 1)}/tick` },
        { label: 'demand', value: `${c.rate * c.pods}/tick` },
        { label: 'p95 latency', value: `${fmt(p95)} ticks`, tone: p95 > 10 ? 'bad' : p95 > 5 ? 'warn' : 'ok' },
        { label: 'pending (per pod)', value: s.waiting.length, tone: s.waiting.length > c.pool ? 'bad' : s.waiting.length ? 'warn' : 'ok' },
        { label: 'timeouts', value: s.timeouts, tone: s.timeouts ? 'bad' : 'ok' },
        { label: 'DB active conns', value: active * c.pods, tone: active * c.pods > c.dbCores * 4 ? 'bad' : active * c.pods > c.dbCores * 2 ? 'warn' : 'ok' },
        { label: 'query slowdown', value: `${fmt(s.contention, 1)}×`, tone: s.contention > 2 ? 'bad' : s.contention > 1.2 ? 'warn' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-grid-2">
            <div className="vz-box">
              <div className="vz-box-title">
                <span>pod-1 HikariCP ({c.pool})</span>
                <span>Little’s Law needs ≈ {fmt(littles, 1)}</span>
              </div>
              <div className="vz-flex" style={{ gap: 3 }}>
                {s.conns.slice(0, 80).map((t, i) => (
                  <span key={i} className={`vz-cell ${t > 0 ? 'on' : ''}`} style={{ minWidth: 18, height: 22, padding: 0, fontSize: 9 }}>
                    {t || ''}
                  </span>
                ))}
              </div>
              <div className="vz-muted" style={{ marginTop: 8 }}>
                waiting for a connection: {s.waiting.length}
              </div>
              <div className="vz-flex" style={{ gap: 2 }}>
                {s.waiting.slice(0, 60).map((t, i) => (
                  <span key={i} style={{ width: 8, height: 8, borderRadius: 2, background: s.tick - t > c.timeout * 0.7 ? '#e5484d' : '#f5a524' }} />
                ))}
              </div>
            </div>
            <div className="vz-box">
              <div className="vz-box-title">
                <span>PostgreSQL · {c.dbCores} cores</span>
                <span>optimal ≈ {c.dbCores * 2} active</span>
              </div>
              <div className="vz-bar" style={{ height: 30 }}>
                <span style={{ width: `${Math.min(100, ((active * c.pods) / (c.dbCores * 8)) * 100)}%`, background: s.contention > 2 ? '#e5484d' : s.contention > 1.2 ? '#f5a524' : '#6db33f' }}>
                  {active * c.pods} active
                </span>
                <i className="vz-limit" style={{ left: `${((c.dbCores * 2) / (c.dbCores * 8)) * 100}%`, background: 'var(--pg-info)' }} />
              </div>
              <div className="vz-muted" style={{ marginTop: 6 }}>
                {c.pods} pods × pool {c.pool} = {c.pods * c.pool} max connections
              </div>
            </div>
          </div>
          <div className="vz-grid-2">
            <Spark label="completed per tick" data={s.hist} threshold={c.rate * c.pods} color="#3e9bff" />
            <Spark label="p95 latency (ticks)" data={s.latHist} color={(v) => (v > 10 ? '#e5484d' : v > 5 ? '#f5a524' : '#6db33f')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="HikariCP">
            <Slider label="maximum-pool-size" value={c.pool} min={1} max={80} onChange={(v) => setCfg({ pool: v })} />
            <Slider label="connection-timeout" value={c.timeout} min={1} max={20} unit=" ticks" onChange={(v) => setCfg({ timeout: v })} />
            <Slider label="pods" value={c.pods} min={1} max={20} onChange={(v) => setCfg({ pods: v })} />
          </Group>
          <Group title="Workload & DB">
            <Slider label="requests per pod" value={c.rate} min={0.5} max={15} step={0.5} unit="/tick" onChange={(v) => setCfg({ rate: v })} />
            <Slider label="query time" value={c.base} min={1} max={6} unit=" ticks" onChange={(v) => setCfg({ base: v })} />
            <Slider label="DB cores" value={c.dbCores} min={4} max={64} step={4} onChange={(v) => setCfg({ dbCores: v })} />
            <Toggle label="slow query regression (5×)" checked={c.slow} onChange={(v) => setCfg({ slow: v })} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
