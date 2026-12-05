import { Btn, Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

/* One tick = one second. 4 replicas, 100 req/s, each ready pod comfortably serves 30 req/s. */
const REPLICAS = 4;
const RATE = 100;
const POD_CAP = 35;
const ENDPOINT_DELAY = 3; // seconds until every router has stopped sending to a terminating pod
const SHUTDOWN = 2; // seconds Spring's graceful shutdown needs to finish in-flight requests
const NODES = ['node-a', 'node-b', 'node-c'];

interface Cfg {
  maxSurge: number;
  maxUnavailable: number;
  startup: number; // seconds until ready
  preStop: number;
  graceful: boolean;
  grace: number; // terminationGracePeriodSeconds
  readiness: boolean;
  pdb: boolean;
  spread: boolean;
}
const DEF: Cfg = { maxSurge: 1, maxUnavailable: 1, startup: 8, preStop: 0, graceful: true, grace: 30, readiness: true, pdb: false, spread: true };

type PodState = 'starting' | 'ready' | 'terminating';
interface Pod {
  id: number;
  v: number;
  node: string;
  state: PodState;
  age: number; // seconds in current state
  evicted?: boolean;
  exited?: boolean; // process gone, but routers may still send traffic to it
}
interface S extends SimBase {
  cfg: Cfg;
  pods: Pod[];
  nextId: number;
  target: number; // desired version
  draining: string | null;
  failed: number;
  served: number;
  sigkills: number;
  errHist: number[];
  capHist: number[];
  rolloutStart: number | null;
  rolloutDone: number | null;
}

const place = (pods: Pod[], spread: boolean, draining: string | null): string => {
  const nodes = NODES.filter((n) => n !== draining);
  if (!spread) return nodes[0];
  const count = (n: string) => pods.filter((p) => p.node === n && p.state !== 'terminating').length;
  return [...nodes].sort((a, b) => count(a) - count(b))[0];
};

const init = (cfg: Cfg = DEF): S => {
  const pods: Pod[] = [];
  for (let i = 0; i < REPLICAS; i++) pods.push({ id: i + 1, v: 1, node: cfg.spread ? NODES[i % 3] : i < 3 ? 'node-a' : 'node-b', state: 'ready', age: 99 });
  return { tick: 0, log: [], cfg, pods, nextId: REPLICAS + 1, target: 1, draining: null, failed: 0, served: 0, sigkills: 0, errHist: [], capHist: [], rolloutStart: null, rolloutDone: null };
};

const name = (p: Pod) => `v${p.v}-${p.id}`;

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, pods: s0.pods.map((p) => ({ ...p, age: p.age + 1 })) };
  const c = s.cfg;

  // 1. lifecycle: starting → ready; terminating → gone (graceful exit or SIGKILL)
  for (const p of s.pods) {
    if (p.state === 'starting' && p.age >= c.startup) {
      p.state = 'ready';
      p.age = 0;
      s = addLog(s, 'ok', `${name(p)} on ${p.node}: readiness passed → added to endpoints`);
    }
  }
  const gone: Pod[] = [];
  let killed = 0; // in-flight requests lost to SIGKILL this second
  for (const p of s.pods) {
    if (p.state !== 'terminating') continue;
    const exitAt = c.preStop + (c.graceful ? SHUTDOWN : 0.5);
    if (!p.exited && p.age >= c.grace && exitAt > c.grace) {
      p.exited = true;
      s.sigkills++;
      killed += 8;
      s = addLog(s, 'err', `${name(p)}: grace period ${c.grace}s exceeded → SIGKILL (exit 137), in-flight requests cut off`);
    } else if (!p.exited && p.age >= exitAt) {
      p.exited = true;
      s = addLog(s, 'info', `${name(p)}: shut down cleanly (exit 143)`);
    }
    if (p.exited && p.age >= ENDPOINT_DELAY) gone.push(p);
  }
  s.pods = s.pods.filter((p) => !gone.includes(p));

  // 2. node drain: evict pods from the draining node, respecting the PDB (maxUnavailable 1)
  if (s.draining) {
    const victims = s.pods.filter((p) => p.node === s.draining && p.state !== 'terminating');
    for (const v of victims) {
      const availableAfter = s.pods.filter((p) => p.state === 'ready' && p !== v).length;
      if (c.pdb && availableAfter < REPLICAS - 1) {
        if (s.tick % 4 === 0) s = addLog(s, 'info', `eviction of ${name(v)} refused: PodDisruptionBudget allows 1 unavailable — retrying`);
        break;
      }
      v.state = 'terminating';
      v.age = 0;
      v.evicted = true;
      s = addLog(s, 'warn', `drain ${s.draining}: evicted ${name(v)}`);
      // the ReplicaSet replaces it right away, on another node
      s.pods.push({ id: s.nextId++, v: v.v, node: place(s.pods, c.spread, s.draining), state: 'starting', age: 0 });
    }
    if (!s.pods.some((p) => p.node === s.draining && p.state !== 'terminating')) {
      s = addLog(s, 'ok', `${s.draining} drained`);
      s.draining = null;
    }
  }

  // 3. rolling update controller
  const live = () => s.pods.filter((p) => p.state !== 'terminating');
  const newPods = () => live().filter((p) => p.v === s.target);
  const oldPods = () => live().filter((p) => p.v !== s.target);
  if (oldPods().length > 0) {
    // scale up the new ReplicaSet within maxSurge
    while (live().length < REPLICAS + c.maxSurge && newPods().length < REPLICAS) {
      const p: Pod = { id: s.nextId++, v: s.target, node: place(s.pods, c.spread, s.draining), state: 'starting', age: 0 };
      s.pods.push(p);
      s = addLog(s, 'info', `+ ${name(p)} created on ${p.node}`);
    }
    // scale down the old one while availability stays ≥ replicas − maxUnavailable (unready old pods can always go)
    for (;;) {
      const olds = oldPods().sort((x, y) => Number(x.state === 'ready') - Number(y.state === 'ready'));
      if (!olds.length) break;
      const victim = olds[0];
      const available = live().filter((p) => p.state === 'ready').length;
      if (victim.state === 'ready' && available - 1 < REPLICAS - c.maxUnavailable) break;
      victim.state = 'terminating';
      victim.age = 0;
      s = addLog(s, 'warn', `− ${name(victim)} terminating${c.preStop ? ` (preStop sleep ${c.preStop}s)` : ''}`);
    }
  } else if (live().length < REPLICAS) {
    // ReplicaSet keeps the replica count (after evictions)
    while (live().length < REPLICAS) s.pods.push({ id: s.nextId++, v: s.target, node: place(s.pods, c.spread, s.draining), state: 'starting', age: 0 });
  }
  if (s.rolloutStart != null && s.rolloutDone == null && newPods().length === REPLICAS && newPods().every((p) => p.state === 'ready') && !s.pods.some((p) => p.state === 'terminating')) {
    s.rolloutDone = s.tick;
    s = addLog(s, 'ok', `rollout to v${s.target} complete in ${s.tick - s.rolloutStart}s`);
  }

  // 4. traffic: routers send requests to pods they still think are endpoints
  const routed = s.pods.filter((p) => (p.state === 'ready') || (p.state === 'starting' && !c.readiness) || (p.state === 'terminating' && p.age < ENDPOINT_DELAY));
  let failed = 0;
  let healthy = 0;
  const perPod = routed.length ? RATE / routed.length : 0;
  for (const p of routed) {
    if (p.state === 'starting') failed += perPod; // no readiness probe: traffic hits a JVM that isn't up yet
    else if (p.state === 'terminating' && p.age >= c.preStop) failed += perPod; // already stopped accepting connections
    else healthy++;
  }
  // overload: the pods that can serve share the rest of the traffic
  const okLoad = RATE - failed;
  const cap = healthy * POD_CAP;
  if (okLoad > cap) failed += okLoad - cap;
  if (!routed.length) failed = RATE;
  // non-graceful shutdown drops in-flight requests of pods receiving SIGTERM this second
  if (!c.graceful) failed += s.pods.filter((p) => p.state === 'terminating' && p.age === c.preStop).length * 8;
  failed += killed;
  s.failed += Math.round(failed);
  s.served += RATE;
  s.errHist = [...s.errHist, Math.round(failed)].slice(-60);
  s.capHist = [...s.capHist, Math.round((s.pods.filter((p) => p.state === 'ready').length / REPLICAS) * 100)].slice(-60);
  if (failed >= 1 && s.tick % 2 === 0) s = addLog(s, 'err', `${Math.round(failed)} requests failed this second (${routed.some((p) => p.state === 'terminating' && p.age >= c.preStop) ? 'routed to a pod that already stopped accepting' : routed.some((p) => p.state === 'starting') ? 'routed to a pod that is still starting' : 'not enough ready pods'})`);
  return s;
}

export default function RolloutLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const deploy = () =>
    setState((x) => (x.pods.some((p) => p.v !== x.target) ? x : addLog({ ...x, target: x.target + 1, rolloutStart: x.tick, rolloutDone: null }, 'info', `kubectl set image … → rolling out v${x.target + 1} (maxSurge ${x.cfg.maxSurge}, maxUnavailable ${x.cfg.maxUnavailable})`)));
  const drain = () =>
    setState((x) => {
      const node = [...NODES].sort((a, b) => x.pods.filter((p) => p.node === b).length - x.pods.filter((p) => p.node === a).length)[0];
      return addLog({ ...x, draining: node }, 'warn', `kubectl drain ${node} (node upgrade)${x.cfg.pdb ? ' — PDB: maxUnavailable 1' : ' — no PodDisruptionBudget'}`);
    });
  const run = (p: Partial<Cfg>, action: 'deploy' | 'drain') => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      sim.stepOnce();
      sim.stepOnce();
      if (action === 'deploy') deploy();
      else drain();
      sim.setSpeed(3);
      sim.setRunning(true);
    }, 60);
  };

  const errPct = s.served ? (s.failed / s.served) * 100 : 0;
  const ready = s.pods.filter((p) => p.state === 'ready').length;
  const scenarios: Scenario[] = [
    { id: 'race', label: 'Rolling update, no preStop', tag: 'failure', note: 'Each old pod stops accepting at SIGTERM, but routers keep sending it requests for ~3 s while endpoint removal propagates. A burst of errors per pod.', run: () => run({}, 'deploy') },
    { id: 'prestop', label: 'Rolling update with preStop sleep 10s', tag: 'fix', note: 'The pod keeps serving during the preStop sleep while routers catch up, then shuts down gracefully. Zero errors.', run: () => run({ preStop: 10 }, 'deploy') },
    { id: 'safe', label: 'maxSurge 1, maxUnavailable 0', tag: 'fix', note: 'A new pod must be ready before an old one goes: capacity never drops below 4. Slower, but nothing is lost.', run: () => run({ preStop: 10, maxUnavailable: 0 }, 'deploy') },
    { id: 'unavail', label: 'maxSurge 0, maxUnavailable 2', tag: 'failure', note: 'Two old pods go at once and no extra pods are added: 2 pods at ~35 req/s each carry 100 req/s, so about a third of the traffic fails until new pods are ready.', run: () => run({ preStop: 10, maxSurge: 0, maxUnavailable: 2 }, 'deploy') },
    { id: 'noready', label: 'No readiness probe', tag: 'gotcha', note: 'New pods get traffic the moment the container starts, while Spring is still booting: requests to them fail for the whole start-up time.', run: () => run({ preStop: 10, readiness: false }, 'deploy') },
    { id: 'sigkill', label: 'preStop 10s with a 10s grace period', tag: 'gotcha', note: 'terminationGracePeriodSeconds includes the preStop hook. 10 + shutdown > 10, so every pod is SIGKILLed mid-shutdown.', run: () => run({ preStop: 10, grace: 10 }, 'deploy') },
    { id: 'drain-bad', label: 'Node drain, pods packed, no PDB', tag: 'failure', note: '3 of 4 replicas sit on one node. The drain evicts all 3 at once: one pod is left for 100 req/s until replacements start.', run: () => run({ preStop: 10, spread: false, pdb: false }, 'drain') },
    { id: 'drain-good', label: 'Node drain with a PDB', tag: 'fix', note: 'The eviction API refuses to take a second pod until the first replacement is ready. Capacity dips by at most one pod.', run: () => run({ preStop: 10, spread: false, pdb: true }, 'drain') },
  ];

  const pill = (p: Pod) => {
    const term = p.state === 'terminating';
    const phase = term ? (p.age < c.preStop ? `preStop ${c.preStop - p.age}s` : p.age < ENDPOINT_DELAY ? (p.exited ? 'exited, still routed!' : 'stopped accepting, still routed!') : p.exited ? 'exited' : 'shutting down') : p.state === 'starting' ? `starting ${Math.min(100, Math.round((p.age / c.startup) * 100))}%` : 'ready';
    const routedBad = term && p.age >= c.preStop && p.age < ENDPOINT_DELAY;
    const cls = routedBad ? 'bad' : term ? 'warn' : p.state === 'starting' ? (c.readiness ? 'info' : 'bad') : 'ok';
    return (
      <div key={p.id} className={`vz-stage ${cls}`} style={{ flex: 'none', minWidth: 0, padding: '5px 8px' }}>
        <b>
          {name(p)}
          {p.evicted ? ' · evicted' : ''}
        </b>
        <small>{phase}</small>
      </div>
    );
  };

  return (
    <Playground
      id="k8s-rollout"
      title="Rollouts & drains"
      sim={{ ...sim, tick: s.tick, tickLabel: 'second' }}
      metrics={[
        { label: 'failed requests', value: fmt(s.failed), tone: s.failed ? 'bad' : 'ok' },
        { label: 'error rate', value: `${fmt(errPct, 2)}%`, tone: errPct > 1 ? 'bad' : errPct > 0 ? 'warn' : 'ok' },
        { label: 'ready / desired', value: `${ready} / ${REPLICAS}`, tone: ready < REPLICAS - 1 ? 'bad' : ready < REPLICAS ? 'warn' : 'ok' },
        { label: 'rollout time', value: s.rolloutDone != null && s.rolloutStart != null ? `${s.rolloutDone - s.rolloutStart} s` : s.rolloutStart != null ? 'in progress' : '—' },
        { label: 'SIGKILLs', value: s.sigkills, tone: s.sigkills ? 'bad' : '' },
      ]}
      stage={
        <>
          <div className="vz-grid-3">
            {NODES.map((n) => (
              <div key={n} className="vz-box" style={{ opacity: s.draining === n ? 0.85 : 1, borderStyle: s.draining === n ? 'dashed' : undefined }}>
                <div className="vz-box-title">
                  <span>{n}</span>
                  {s.draining === n && <span className="vz-status warn">draining</span>}
                </div>
                <div style={{ display: 'grid', gap: 4 }}>
                  {s.pods.filter((p) => p.node === n).map(pill)}
                  {!s.pods.some((p) => p.node === n) && <span className="vz-muted" style={{ fontSize: '0.72rem' }}>no pods</span>}
                </div>
              </div>
            ))}
          </div>
          <div className="vz-legend" style={{ marginTop: 8 }}>
            <span>{RATE} req/s through the Service · each ready pod handles ~{POD_CAP} req/s · routers stop sending to a deleted pod after ~{ENDPOINT_DELAY}s</span>
          </div>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Spark label="failed requests per second" data={s.errHist} color="#e5484d" />
            <Spark label="ready pods (% of desired)" data={s.capHist} max={125} threshold={100} color={(v) => (v >= 100 ? '#6db33f' : v >= 75 ? '#f5a524' : '#e5484d')} />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Actions">
            <Row label="">
              <span className="vz-flex">
                <Btn kind="primary" onClick={deploy}>
                  🚀 Deploy v{s.target + 1}
                </Btn>
                <Btn onClick={drain}>🔧 Drain busiest node</Btn>
              </span>
            </Row>
          </Group>
          <Group title="Deployment strategy">
            <Row label="maxSurge">
              <Seg value={c.maxSurge} options={[0, 1, 2] as const} onChange={(v) => setCfg({ maxSurge: v, maxUnavailable: v === 0 && c.maxUnavailable === 0 ? 1 : c.maxUnavailable })} />
            </Row>
            <Row label="maxUnavailable">
              <Seg value={c.maxUnavailable} options={[0, 1, 2] as const} onChange={(v) => setCfg({ maxUnavailable: v, maxSurge: v === 0 && c.maxSurge === 0 ? 1 : c.maxSurge })} />
            </Row>
            <Toggle label="readiness probe" checked={c.readiness} onChange={(v) => setCfg({ readiness: v })} />
            <Slider label="start-up time" value={c.startup} min={3} max={30} unit=" s" onChange={(v) => setCfg({ startup: v })} />
          </Group>
          <Group title="Shutdown">
            <Slider label="preStop sleep" value={c.preStop} min={0} max={15} unit=" s" onChange={(v) => setCfg({ preStop: v })} />
            <Slider label="grace period" value={c.grace} min={5} max={60} step={5} unit=" s" onChange={(v) => setCfg({ grace: v })} />
            <Toggle label="server.shutdown=graceful" checked={c.graceful} onChange={(v) => setCfg({ graceful: v })} />
          </Group>
          <Group title="Disruptions">
            <Toggle label="PodDisruptionBudget (maxUnavailable 1)" checked={c.pdb} onChange={(v) => setCfg({ pdb: v })} />
            <Toggle label="spread pods across nodes" checked={c.spread} onChange={(v) => setCfg({ spread: v })} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
