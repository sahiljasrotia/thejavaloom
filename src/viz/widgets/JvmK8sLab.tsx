import { Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

/* One tick = 5 s. Illustrative model of a Spring Boot pod on a 16-core node. */
const TICK = 5;
const NODE_CORES = 16;
const STARTUP_WORK = 18; // CPU-seconds to start (class loading, Spring context, early JIT)
const BURST_CORES = 3; // what a pod with no limit can grab from an idle node
const CPU_PER_REQ = 0.01; // CPU-seconds per request once warm
const LIVENESS_KILL = 30; // s: liveness kills a pod that isn't up by then (no startup probe)
const STARTUP_PROBE_MAX = 120; // s allowed by the startup probe
const MIN_REPLICAS = 3;
const MAX_REPLICAS = 12;

interface Cfg {
  request: number;
  limit: number; // 0 = no limit
  startupProbe: boolean;
  apc: boolean; // -XX:ActiveProcessorCount = request
  hpa: boolean;
  target: number; // % of request
  traffic: 'steady' | 'ramp';
}
const DEF: Cfg = { request: 0.5, limit: 0.5, startupProbe: false, apc: false, hpa: false, target: 70, traffic: 'steady' };

type PState = 'starting' | 'ready' | 'backoff';
interface Pod {
  id: number;
  state: PState;
  age: number; // s in state
  restarts: number;
  backoff: number;
  cpu: number; // cores used last tick
  throttle: number; // share of periods throttled
}
interface S extends SimBase {
  cfg: Cfg;
  pods: Pod[];
  nextId: number;
  rps: number;
  p99: number;
  failed: number;
  served: number;
  startTimes: number[];
  desiredHist: number[];
  repHist: number[];
  p99Hist: number[];
  thrHist: number[];
}
const mkPod = (id: number): Pod => ({ id, state: 'starting', age: 0, restarts: 0, backoff: 0, cpu: 0, throttle: 0 });
const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  pods: Array.from({ length: MIN_REPLICAS }, (_, i) => mkPod(i + 1)),
  nextId: MIN_REPLICAS + 1,
  rps: 0,
  p99: 0,
  failed: 0,
  served: 0,
  startTimes: [],
  desiredHist: [],
  repHist: [],
  p99Hist: [],
  thrHist: [],
});

const startCores = (c: Cfg) => (c.limit ? c.limit : BURST_CORES);
const startupSecs = (c: Cfg) => STARTUP_WORK / startCores(c);
const seenCpus = (c: Cfg) => (c.limit ? Math.ceil(c.limit) : c.apc ? Math.max(1, Math.ceil(c.request)) : NODE_CORES);
const traffic = (c: Cfg, t: number) => (c.traffic === 'steady' ? 120 : Math.round(120 + Math.min(1, Math.max(0, (t - 6) / 40)) * 360));

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, pods: s0.pods.map((p) => ({ ...p, age: p.age + TICK })) };
  const c = s.cfg;
  const startT = startupSecs(c);
  const allowed = c.startupProbe ? STARTUP_PROBE_MAX : LIVENESS_KILL;

  // 1. start-up, liveness kills and back-off
  for (const p of s.pods) {
    if (p.state === 'backoff' && p.age >= p.backoff) {
      p.state = 'starting';
      p.age = 0;
    } else if (p.state === 'starting') {
      if (p.age >= startT) {
        p.state = 'ready';
        p.age = 0;
        s.startTimes = [...s.startTimes, startT].slice(-20);
        s = addLog(s, 'ok', `pod-${p.id} ready after ${fmt(startT)} s (${fmt(STARTUP_WORK)} CPU-s of start-up at ${fmt(startCores(c), 1)} cores)`);
      } else if (p.age >= allowed) {
        p.restarts++;
        p.state = 'backoff';
        p.backoff = Math.min(300, 10 * 2 ** (p.restarts - 1));
        p.age = 0;
        s = addLog(s, 'err', `pod-${p.id}: Liveness probe failed — killed at ${allowed}s, start-up needs ${fmt(startT)}s → CrashLoopBackOff (restart #${p.restarts}, back-off ${p.backoff}s)`);
      }
    }
  }

  // 2. traffic over ready pods
  const ready = s.pods.filter((p) => p.state === 'ready');
  s.rps = traffic(c, s.tick);
  let p99 = 0;
  let failed = 0;
  if (!ready.length) failed = s.rps * TICK;
  else {
    const per = s.rps / ready.length;
    const lat: number[] = [];
    for (const p of ready) {
      const warm = p.age < 60 ? 1.8 : 1; // JIT still compiling during the first minute
      const want = per * CPU_PER_REQ * warm;
      const cap = c.limit ? c.limit : Math.min(BURST_CORES, NODE_CORES);
      p.cpu = Math.min(want, cap);
      const uLimit = c.limit ? want / c.limit : 0;
      // bursty GC/JIT threads exhaust the CFS quota early in a period → whole JVM paused
      p.throttle = c.limit ? Math.min(0.92, Math.max(0, (uLimit - 0.3) * 1.3 + (seenCpus(c) > 1 ? 0.04 : 0))) : 0;
      const over = want > cap ? (want - cap) / want : 0;
      failed += over * per * TICK;
      let l = 25 + p.throttle * 80 + (want / cap > 0.85 ? Math.min(400, (want / cap - 0.85) * 500) : 0);
      if (!c.limit && !c.apc) l += 8; // pools sized for 16 cores: context switching, more GC threads
      lat.push(l);
    }
    p99 = Math.max(...lat);
  }
  s.p99 = p99;
  s.failed += Math.round(failed);
  s.served += s.rps * TICK;

  // 3. HPA every 15 s: utilisation relative to the CPU request, ready pods only, 10% tolerance, 5-min scale-down window
  let desired = s.pods.length;
  if (c.hpa && s.tick % 3 === 0 && ready.length) {
    const util = (ready.reduce((a, p) => a + p.cpu, 0) / ready.length / c.request) * 100;
    const ratio = util / c.target;
    desired = Math.abs(ratio - 1) <= 0.1 ? s.pods.length : Math.ceil(s.pods.length * ratio);
    desired = Math.max(MIN_REPLICAS, Math.min(MAX_REPLICAS, desired));
    const windowMax = Math.max(desired, ...s.desiredHist.slice(-20)); // 20 × 15 s = 5 min
    const next = desired > s.pods.length ? Math.min(desired, s.pods.length * 2) : Math.min(windowMax, s.pods.length);
    s.desiredHist = [...s.desiredHist, desired].slice(-40);
    if (next > s.pods.length) {
      const before = s.pods.length;
      for (let i = before; i < next; i++) s.pods.push(mkPod(s.nextId++));
      s = addLog(s, 'info', `HPA: CPU ${fmt(util)}% of request (target ${c.target}%) → scale up ${before} → ${next}`);
    } else if (next < s.pods.length) {
      const drop = s.pods.length - next;
      s.pods = s.pods.slice(0, next);
      s = addLog(s, 'info', `HPA: CPU ${fmt(util)}% of request → scale down by ${drop} to ${next}`);
    }
  }
  if (c.hpa && s.tick % 3 === 0 && s.pods.length >= MAX_REPLICAS && s.tick % 12 === 0) s = addLog(s, 'warn', `HPA at maxReplicas (${MAX_REPLICAS}) — utilisation is measured against a ${c.request}-CPU request`);

  const thr = ready.length ? ready.reduce((a, p) => a + p.throttle, 0) / ready.length : 0;
  s.repHist = [...s.repHist, s.pods.length].slice(-60);
  s.p99Hist = [...s.p99Hist, Math.round(p99)].slice(-60);
  s.thrHist = [...s.thrHist, Math.round(thr * 100)].slice(-60);
  if (s.tick % 4 === 0 && thr > 0.3) s = addLog(s, 'warn', `CFS throttling in ${fmt(thr * 100)}% of periods at ${fmt((ready.reduce((a, p) => a + p.cpu, 0) / Math.max(1, ready.length)) * 100 / (c.limit || 1))}% of the CPU limit → p99 ${fmt(p99)} ms`);
  return s;
}

export default function JvmK8sLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      sim.setSpeed(3);
      sim.setRunning(true);
    }, 60);
  };
  const ready = s.pods.filter((p) => p.state === 'ready');
  const restarts = s.pods.reduce((a, p) => a + p.restarts, 0);
  const thr = s.thrHist[s.thrHist.length - 1] ?? 0;
  const seen = seenCpus(c);
  const errPct = s.served ? (s.failed / s.served) * 100 : 0;

  const scenarios: Scenario[] = [
    { id: 'tight', label: 'request = limit = 0.5 CPU, no startup probe', tag: 'failure', note: 'Start-up needs ~18 CPU-seconds; at 0.5 CPU that is 36 s, but liveness kills the pod at 30 s. Every pod crash-loops and the service never comes up.', run: () => runWith({}) },
    { id: 'probe', label: '…add a startup probe', tag: 'basics', note: 'Pods now survive the slow start (36 s). But at 40 req/s each they use 80% of a 0.5-CPU quota: GC and JIT bursts exhaust it and p99 suffers from throttling.', run: () => runWith({ startupProbe: true }) },
    { id: 'limit1', label: 'request 1, limit 1', tag: 'basics', note: 'Start-up halves to 18 s and throttling drops — but average CPU is low, and spikes still appear when GC runs in parallel.', run: () => runWith({ request: 1, limit: 1, startupProbe: true }) },
    { id: 'nolimit', label: 'request 1, no CPU limit', tag: 'gotcha', note: 'Fast start (bursts to 3 cores) and no throttling. But the JVM now sees all 16 node cores: GC threads, the common pool and Netty loops are sized for 16.', run: () => runWith({ request: 1, limit: 0, startupProbe: true }) },
    { id: 'nolimit-apc', label: '…plus -XX:ActiveProcessorCount', tag: 'fix', note: 'The JVM sizes its pools for the CPU it is actually guaranteed. Fast start, no throttling, sane thread counts.', run: () => runWith({ request: 1, limit: 0, startupProbe: true, apc: true }) },
    { id: 'hpa-tiny', label: 'HPA with a 0.25-CPU request', tag: 'gotcha', note: 'Utilisation is measured against the request. 0.4 cores used / 0.25 requested = 160%, so the HPA scales to its maximum even though pods are mostly idle.', run: () => runWith({ request: 0.25, limit: 0, startupProbe: true, apc: true, hpa: true }) },
    { id: 'hpa-ramp', label: 'HPA on a traffic ramp, realistic request', tag: 'fix', note: 'Request 1, no limit, startup probe, ActiveProcessorCount. Traffic ramps from 120 to 480 req/s: the HPA adds pods; new pods burn extra CPU while the JIT warms up, so watch for a small overshoot.', run: () => runWith({ request: 1, limit: 0, startupProbe: true, apc: true, hpa: true, traffic: 'ramp' }) },
  ];

  return (
    <Playground
      id="jvm-k8s-resources"
      title="JVM resources on Kubernetes"
      sim={{ ...sim, tick: s.tick * TICK, tickLabel: 'seconds' }}
      metrics={[
        { label: 'ready pods', value: `${ready.length} / ${s.pods.length}`, tone: ready.length === 0 ? 'bad' : ready.length < s.pods.length ? 'warn' : 'ok' },
        { label: 'restarts', value: restarts, tone: restarts ? 'bad' : 'ok' },
        { label: 'start-up time', value: `${fmt(startupSecs(c))} s`, tone: startupSecs(c) > (c.startupProbe ? STARTUP_PROBE_MAX : LIVENESS_KILL) ? 'bad' : startupSecs(c) > 15 ? 'warn' : 'ok' },
        { label: 'throttled periods', value: `${thr}%`, tone: thr > 25 ? 'bad' : thr > 5 ? 'warn' : 'ok' },
        { label: 'p99 latency', value: ready.length ? `${fmt(s.p99)} ms` : '—', tone: !ready.length ? 'bad' : s.p99 > 80 ? 'bad' : s.p99 > 40 ? 'warn' : 'ok' },
        { label: 'failed / slow requests', value: `${fmt(errPct, 1)}%`, tone: errPct > 1 ? 'bad' : 'ok' },
        { label: 'JVM sees', value: `${seen} CPU${seen > 1 ? 's' : ''}`, tone: seen > 4 && !c.limit ? 'warn' : '' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>
                Pods · {s.rps} req/s · request {c.request} CPU · limit {c.limit ? `${c.limit} CPU` : 'none'}
              </span>
              <span className="vz-muted">{c.hpa ? `HPA target ${c.target}% of request` : `${s.pods.length} fixed replicas`}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
              {s.pods.map((p) => {
                const scale = Math.max(c.limit || BURST_CORES, c.request) * 1.1;
                const pct = (v: number) => `${Math.min(100, (v / scale) * 100)}%`;
                return (
                  <div key={p.id} className={`vz-stage ${p.state === 'ready' ? (p.throttle > 0.25 ? 'warn' : 'ok') : p.state === 'backoff' ? 'bad' : ''}`} style={{ minWidth: 0 }}>
                    <b>
                      pod-{p.id}
                      {p.restarts ? ` · ${p.restarts} restart${p.restarts > 1 ? 's' : ''}` : ''}
                    </b>
                    <small>
                      {p.state === 'starting'
                        ? `starting ${Math.min(100, Math.round((p.age / startupSecs(c)) * 100))}% (${p.age}s)`
                        : p.state === 'backoff'
                          ? `CrashLoopBackOff ${Math.max(0, p.backoff - p.age)}s`
                          : `${fmt(p.cpu, 2)} cores${p.throttle ? ` · throttled ${fmt(p.throttle * 100)}%` : ''}${p.age < 60 ? ' · JIT warming' : ''}`}
                    </small>
                    <div style={{ position: 'relative', height: 8, marginTop: 5, background: 'var(--bg-soft)', borderRadius: 4 }}>
                      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(p.state === 'starting' ? startCores(c) : p.cpu), background: p.state === 'starting' ? 'var(--pg-info)' : p.throttle > 0.25 ? 'var(--pg-warn)' : 'var(--pg-ok)', borderRadius: 4, opacity: 0.8 }} />
                      <div title="request" style={{ position: 'absolute', left: pct(c.request), top: -3, bottom: -3, width: 2, background: 'var(--text-muted)' }} />
                      {c.limit > 0 && <div title="limit" style={{ position: 'absolute', left: pct(c.limit), top: -3, bottom: -3, width: 2, background: 'var(--pg-bad)' }} />}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: 'var(--text-muted)' }} />
                request
              </span>
              <span>
                <i style={{ background: 'var(--pg-bad)' }} />
                limit (CFS quota)
              </span>
              <span>bar = CPU in use</span>
            </div>
          </div>
          {!c.limit && !c.apc && (
            <div className="pg-note" style={{ marginTop: 10 }}>
              <b>The JVM sees {NODE_CORES} CPUs</b>
              <span>
                With no CPU limit, recent JDKs ignore CPU shares, so G1 starts {8 + Math.round(((NODE_CORES - 8) * 5) / 8)} parallel GC threads and the common pool gets {NODE_CORES - 1} threads — sized for the whole node, not your {c.request}-CPU request. Set -XX:ActiveProcessorCount.
              </span>
            </div>
          )}
          <div className="vz-grid-3" style={{ marginTop: 10 }}>
            <Spark label="replicas" data={s.repHist} max={MAX_REPLICAS} color="#3e9bff" />
            <Spark label="p99 latency (ms)" data={s.p99Hist} threshold={80} color={(v) => (v > 80 ? '#e5484d' : v > 40 ? '#f5a524' : '#6db33f')} />
            <Spark label="throttled periods (%)" data={s.thrHist} max={100} color={(v) => (v > 25 ? '#e5484d' : v > 5 ? '#f5a524' : '#6db33f')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Resources">
            <Row label="CPU request">
              <Seg value={c.request} options={[0.25, 0.5, 1, 2] as const} onChange={(v) => setCfg({ request: v })} />
            </Row>
            <Row label="CPU limit">
              <Seg value={c.limit} options={[0, 0.5, 1, 2, 4] as const} labels={{ 0: 'none' }} onChange={(v) => setCfg({ limit: v })} />
            </Row>
            <Toggle label="-XX:ActiveProcessorCount = request" checked={c.apc} onChange={(v) => setCfg({ apc: v })} />
          </Group>
          <Group title="Probes">
            <Toggle label={`startup probe (allows ${STARTUP_PROBE_MAX}s)`} checked={c.startupProbe} onChange={(v) => setCfg({ startupProbe: v })} />
            <span className="vz-muted" style={{ fontSize: '0.72rem' }}>Without it, liveness kills pods not up after {LIVENESS_KILL}s.</span>
          </Group>
          <Group title="Autoscaling">
            <Toggle label="HPA on CPU" checked={c.hpa} onChange={(v) => setCfg({ hpa: v })} />
            {c.hpa && <Slider label="target" value={c.target} min={40} max={90} step={5} unit="%" onChange={(v) => setCfg({ target: v })} />}
            <Row label="traffic">
              <Seg value={c.traffic} options={['steady', 'ramp'] as const} labels={{ steady: '120 req/s', ramp: '120 → 480' }} onChange={(v) => setCfg({ traffic: v })} />
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
