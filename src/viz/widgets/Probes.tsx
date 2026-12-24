import { Btn, Group, Playground, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

interface Pod {
  id: number;
  state: 'running' | 'starting' | 'backoff';
  timer: number;
  fails: number;
  restarts: number;
  ready: boolean;
}
interface Cfg {
  livenessDb: boolean;
  readinessDb: boolean;
  startup: number;
  threshold: number;
  pods: number;
}
interface S extends SimBase {
  cfg: Cfg;
  pods: Pod[];
  dbDown: number;
  ok: number;
  err: number;
  hist: number[];
}
const DEF: Cfg = { livenessDb: false, readinessDb: true, startup: 8, threshold: 3, pods: 6 };
const RATE = 100;
const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  pods: Array.from({ length: cfg.pods }, (_, i) => ({ id: i + 1, state: 'running', timer: 0, fails: 0, restarts: 0, ready: true })),
  dbDown: 0,
  ok: 0,
  err: 0,
  hist: [],
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, pods: s0.pods.map((p) => ({ ...p })) };
  const c = s.cfg;
  const dbUp = s.dbDown <= 0;
  if (s.dbDown > 0) {
    s.dbDown -= 1;
    if (s.dbDown === 0) s = addLog(s, 'ok', 'Database is back');
  }
  for (const p of s.pods) {
    if (p.state === 'starting') {
      p.timer -= 1;
      p.ready = false;
      if (p.timer <= 0) {
        p.state = 'running';
        p.fails = 0;
      }
      continue;
    }
    if (p.state === 'backoff') {
      p.timer -= 1;
      p.ready = false;
      if (p.timer <= 0) {
        p.state = 'starting';
        p.timer = c.startup;
      }
      continue;
    }
    // running: liveness
    const live = !(c.livenessDb && !dbUp);
    if (!live) {
      p.fails += 1;
      if (p.fails >= c.threshold) {
        p.restarts += 1;
        const backoff = p.restarts > 2 ? Math.min(16, 2 ** (p.restarts - 2)) : 0;
        p.state = backoff ? 'backoff' : 'starting';
        p.timer = backoff || c.startup;
        p.ready = false;
        s = addLog(s, 'err', `pod-${p.id}: liveness probe failed ${c.threshold}× → kubelet KILLS and restarts the container${backoff ? ` (CrashLoopBackOff ${backoff} ticks)` : ''}`);
        continue;
      }
    } else p.fails = 0;
    p.ready = !(c.readinessDb && !dbUp);
  }
  // traffic
  const ready = s.pods.filter((p) => p.ready);
  let ok = 0;
  let err = 0;
  if (!ready.length) err = RATE;
  else if (!dbUp) {
    ok = Math.round(RATE * 0.25); // cached / degraded endpoints still work
    err = RATE - ok;
  } else ok = RATE;
  s.ok += ok;
  s.err += err;
  s.hist = [...s.hist, Math.round((ok / RATE) * 100)].slice(-60);
  if (!ready.length && s.tick % 5 === 0) s = addLog(s, 'warn', 'No ready endpoints behind the Service → 503 for every request');
  return s;
}

export default function Probes() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const outage = () => setState((x) => addLog({ ...x, dbDown: 15 }, 'err', 'Database failover: unavailable for 15 ticks'));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      outage();
      sim.setRunning(true);
    }, 60);
  };
  const total = s.ok + s.err;
  const avail = total ? (s.ok / total) * 100 : 100;
  const restarts = s.pods.reduce((a, p) => a + p.restarts, 0);

  const scenarios: Scenario[] = [
    {
      id: 'db-liveness',
      label: 'DB check inside the liveness probe',
      tag: 'failure',
      note: 'A 15-tick DB blip makes every pod fail liveness, so Kubernetes restarts all of them. When the DB returns, pods are still cold-starting or in CrashLoopBackOff: the outage gets longer.',
      run: () => runWith({ livenessDb: true, readinessDb: false }),
    },
    {
      id: 'readiness',
      label: 'DB only in readiness',
      tag: 'fix',
      note: 'Pods stay alive. During the outage they’re marked not-ready (or serve degraded); the moment the DB is back, they serve again with warm caches and no restarts.',
      run: () => runWith({ livenessDb: false, readinessDb: true }),
    },
    {
      id: 'neither',
      label: 'DB in neither probe',
      tag: 'basics',
      note: 'Pods keep receiving traffic and fail DB-dependent requests fast while cached endpoints still work. Often the best behaviour for partial dependencies.',
      run: () => runWith({ livenessDb: false, readinessDb: false }),
    },
    { id: 'slow-start', label: 'DB in liveness + slow startup (20 ticks)', tag: 'failure', note: 'Slow-starting apps amplify the restart storm. Use a startupProbe and keep liveness local.', run: () => runWith({ livenessDb: true, readinessDb: false, startup: 20 }) },
  ];

  return (
    <Playground
      id="probes"
      title="Kubernetes probe lab"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'availability', value: `${fmt(avail, 1)}%`, tone: avail > 95 ? 'ok' : avail > 80 ? 'warn' : 'bad' },
        { label: 'failed requests', value: fmt(s.err), tone: s.err ? 'bad' : 'ok' },
        { label: 'ready pods', value: `${s.pods.filter((p) => p.ready).length}/${s.pods.length}` },
        { label: 'container restarts', value: restarts, tone: restarts ? 'bad' : 'ok' },
        { label: 'database', value: s.dbDown > 0 ? `down (${s.dbDown})` : 'up', tone: s.dbDown > 0 ? 'bad' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Deployment: orders-api</span>
              <span className={`vz-status ${s.dbDown > 0 ? 'bad vz-pulse' : 'ok'}`}>🛢 PostgreSQL {s.dbDown > 0 ? 'DOWN' : 'up'}</span>
            </div>
            <div className="vz-grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
              {s.pods.map((p) => (
                <div
                  key={p.id}
                  className={`vz-stage ${p.state === 'running' ? (p.ready ? 'ok' : 'warn') : 'bad'}`}
                  style={{ minWidth: 0 }}
                >
                  <b>pod-{p.id}</b>
                  <small>
                    {p.state === 'running' ? (p.ready ? 'Running · Ready' : 'Running · NotReady') : p.state === 'starting' ? `Starting (${p.timer})` : `CrashLoopBackOff (${p.timer})`}
                  </small>
                  <small>
                    restarts: {p.restarts}
                    {p.fails ? ` · liveness fails ${p.fails}` : ''}
                  </small>
                </div>
              ))}
            </div>
          </div>
          <Spark label="successful requests % per tick" data={s.hist} max={100} color={(v) => (v > 90 ? '#6db33f' : v > 20 ? '#f5a524' : '#e5484d')} />
          <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.68rem' }}>
            {`livenessProbe:   httpGet: { path: /actuator/health/liveness }   # ${c.livenessDb ? 'includes db  ⚠' : 'process-local only'}
readinessProbe:  httpGet: { path: /actuator/health/readiness }  # ${c.readinessDb ? 'includes db' : 'no db'}
management.endpoint.health.group.${c.livenessDb ? 'liveness.include: livenessState,db   # ⚠ anti-pattern' : 'readiness.include: readinessState' + (c.readinessDb ? ',db' : '')}`}
          </pre>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Probes">
            <Toggle label="liveness includes DB health" checked={c.livenessDb} onChange={(v) => setCfg({ livenessDb: v })} />
            <Toggle label="readiness includes DB health" checked={c.readinessDb} onChange={(v) => setCfg({ readinessDb: v })} />
            <Slider label="failureThreshold" value={c.threshold} min={1} max={6} onChange={(v) => setCfg({ threshold: v })} />
            <Slider label="startup time" value={c.startup} min={2} max={25} unit=" ticks" onChange={(v) => setCfg({ startup: v })} />
          </Group>
          <Group title="Chaos">
            <Btn kind="danger" onClick={outage}>
              💥 Database outage (15 ticks)
            </Btn>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
