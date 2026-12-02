import { Btn, Group, Playground, Row, Seg, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

type Mode = 'l4' | 'rr' | 'mesh';
interface Cfg {
  mode: Mode;
  maxAge: boolean;
}
interface Pod {
  id: number;
  name: string;
  alive: boolean;
  load: number;
}
interface Client {
  name: string;
  pod: number; // L4: the pod its single connection landed on
  known: number[]; // round_robin: pod ids from the last DNS resolution
  age: number; // ticks since the connection / resolution was made
  ttl: number; // max connection age (+ jitter) for this client
  flows: Record<number, number>; // calls/s to each pod this tick
}
interface S extends SimBase {
  cfg: Cfg;
  pods: Pod[];
  clients: Client[];
  errors: number;
  errNow: number;
  nextId: number;
  hotHist: number[];
}
const RATE = 25; // calls/s per client
const CAP = 40; // calls/s a pod handles comfortably
const AGE = 12; // "max connection age" in ticks
const NAMES = 'abcdefghij';

const mkPods = (n: number): Pod[] => Array.from({ length: n }, (_, i) => ({ id: i, name: `orders-${NAMES[i]}`, alive: true, load: 0 }));
const init = (cfg: Cfg = { mode: 'l4', maxAge: false }): S => {
  const pods = mkPods(3);
  const placement = [0, 0, 1, 2]; // a typical uneven result of random connection placement
  return {
    tick: 0,
    log: [],
    cfg,
    pods,
    clients: placement.map((p, i) => ({ name: `checkout-${i + 1}`, pod: p, known: pods.map((x) => x.id), age: i * 3, ttl: AGE + i * 2, flows: {} })),
    errors: 0,
    errNow: 0,
    nextId: 3,
    hotHist: [],
  };
};

const alive = (s: S) => s.pods.filter((p) => p.alive);
const randomAlive = (s: S) => {
  const a = alive(s);
  return a[Math.floor(Math.random() * a.length)].id;
};
const podName = (s: S, id: number) => s.pods.find((p) => p.id === id)?.name ?? '?';

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, pods: s0.pods.map((p) => ({ ...p, load: 0 })), clients: s0.clients.map((c) => ({ ...c, flows: {}, age: c.age + 1 })) };
  const { mode, maxAge } = s.cfg;
  let err = 0;
  const live = new Set(alive(s).map((p) => p.id));

  for (const c of s.clients) {
    // connection lifecycle
    if (mode === 'l4') {
      if (!live.has(c.pod)) {
        err += RATE; // calls in flight on the dead connection fail this tick
        const np = randomAlive(s);
        s = addLog(s, 'warn', `${c.name}: connection to ${podName(s, c.pod)} reset → UNAVAILABLE for in-flight calls, reconnects via ClusterIP → lands on ${podName(s, np)}`);
        c.pod = np;
        c.age = 0;
        continue;
      }
      if (maxAge && c.age >= c.ttl) {
        const np = randomAlive(s);
        s = addLog(s, 'info', `${podName(s, c.pod)} → ${c.name}: GOAWAY (max connection age) · reconnect lands on ${podName(s, np)}`);
        c.pod = np;
        c.age = 0;
      }
      c.flows[c.pod] = RATE;
    } else if (mode === 'rr') {
      const dead = c.known.filter((id) => !live.has(id));
      if (dead.length) {
        // a failed subchannel triggers re-resolution; round_robin skips it meanwhile
        c.known = [...live];
        c.age = 0;
        s = addLog(s, 'info', `${c.name}: subchannel to ${dead.map((d) => podName(s, d)).join(', ')} failed → re-resolve DNS → ${c.known.length} pods`);
      } else if (maxAge && c.age >= c.ttl) {
        const before = c.known.length;
        c.known = [...live];
        c.age = 0;
        if (c.known.length !== before) s = addLog(s, 'ok', `${c.name}: GOAWAY (max connection age) → re-resolve DNS → now spreading over ${c.known.length} pods`);
      }
      const targets = c.known.filter((id) => live.has(id));
      targets.forEach((id) => (c.flows[id] = RATE / targets.length));
    } else {
      // mesh: the sidecar balances every request over live endpoints pushed by the control plane
      const targets = [...live];
      targets.forEach((id) => (c.flows[id] = RATE / targets.length));
    }
    for (const [id, n] of Object.entries(c.flows)) {
      const p = s.pods.find((x) => x.id === Number(id));
      if (p) p.load += n;
    }
  }
  s.errNow = err;
  s.errors += err;
  const hot = Math.max(0, ...alive(s).map((p) => p.load));
  s.hotHist = [...s.hotHist, Math.round((hot / CAP) * 100)].slice(-60);
  return s;
}

const latency = (load: number) => {
  const u = load / CAP;
  return 20 + 10 * u + (u > 0.8 ? (u - 0.8) * 400 : 0);
};

export default function GrpcLbLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) =>
    setState((x) => {
      const cfg = { ...x.cfg, ...p };
      const live = x.pods.filter((q) => q.alive).map((q) => q.id);
      // switching mode rebuilds connections the way that mode would
      const clients = p.mode && p.mode !== x.cfg.mode ? x.clients.map((cl) => ({ ...cl, known: live, age: 0 })) : x.clients;
      return addLog({ ...x, cfg, clients }, 'info', p.mode ? `Mode: ${MODE_LABEL[cfg.mode]}` : `Server maxConnectionAge ${cfg.maxAge ? 'on' : 'off'}`);
    });
  const scaleOut = () =>
    setState((x) => {
      const add = 3;
      const pods = [...x.pods];
      for (let i = 0; i < add && pods.filter((p) => p.alive).length < 9; i++) pods.push({ id: x.nextId + i, name: `orders-${NAMES[x.nextId + i] ?? x.nextId + i}`, alive: true, load: 0 });
      return addLog({ ...x, pods, nextId: x.nextId + add }, 'ok', `HPA: scaled orders to ${pods.filter((p) => p.alive).length} pods (new pods READY)`);
    });
  const kill = () =>
    setState((x) => {
      const busiest = [...x.pods].filter((p) => p.alive).sort((a, b) => b.load - a.load)[0];
      if (!busiest || x.pods.filter((p) => p.alive).length < 2) return x;
      return addLog({ ...x, pods: x.pods.map((p) => (p.id === busiest.id ? { ...p, alive: false } : p)) }, 'err', `${busiest.name} crashed (OOMKilled)`);
    });
  const run = (cfg: Cfg, scale = true) => {
    sim.reset(init(cfg));
    setTimeout(() => {
      for (let i = 0; i < 3; i++) sim.stepOnce();
      if (scale) scaleOut();
      sim.setRunning(true);
    }, 60);
  };

  const live = alive(s);
  const hot = Math.max(0, ...live.map((p) => p.load));
  const idle = live.filter((p) => p.load === 0).length;
  const p99 = live.some((p) => p.load > 0) ? Math.max(...live.filter((p) => p.load > 0).map((p) => latency(p.load))) : 0;

  const scenarios: Scenario[] = [
    { id: 'l4-uneven', label: 'ClusterIP (L4): uneven from the start', tag: 'basics', note: 'Each client’s single connection landed on a random pod. Two clients share orders-a, which runs at 125% while the others idle along.', run: () => run({ mode: 'l4', maxAge: false }, false) },
    { id: 'l4-scale', label: 'ClusterIP (L4): scale out to 6 pods', tag: 'failure', note: 'The 3 new pods are READY but receive nothing: no new connections are opened, so kube-proxy never gets to choose them.', run: () => run({ mode: 'l4', maxAge: false }) },
    { id: 'l4-age', label: 'L4 + server maxConnectionAge', tag: 'fix', note: 'Connections are recycled every few ticks; each reconnect is placed again, so load drifts onto new pods. Better, but still lumpy: one connection per client is coarse.', run: () => run({ mode: 'l4', maxAge: true }) },
    { id: 'rr-noage', label: 'round_robin without maxConnectionAge', tag: 'gotcha', note: 'Clients spread calls over the pods they resolved at startup. DNS is only re-resolved on connection failure, so the new pods stay unused.', run: () => run({ mode: 'rr', maxAge: false }) },
    { id: 'rr-age', label: 'round_robin + headless Service + maxConnectionAge', tag: 'fix', note: 'GOAWAY at max age makes each client re-resolve the headless Service and add the new pods. Load becomes even within one age period.', run: () => run({ mode: 'rr', maxAge: true }) },
    { id: 'mesh', label: 'Service mesh (L7, per request)', tag: 'fix', note: 'Sidecars get the endpoint list from the control plane and balance every request. New pods take traffic immediately.', run: () => run({ mode: 'mesh', maxAge: false }) },
    {
      id: 'kill',
      label: 'Pod crash with L4',
      tag: 'failure',
      note: 'Clients connected to the crashed pod lose their in-flight calls (UNAVAILABLE) and reconnect, possibly piling onto the same surviving pod.',
      run: () => {
        sim.reset(init({ mode: 'l4', maxAge: false }));
        setTimeout(() => {
          for (let i = 0; i < 3; i++) sim.stepOnce();
          kill();
          sim.setRunning(true);
        }, 60);
      },
    },
  ];

  // drawing
  const rows = Math.max(s.clients.length, s.pods.length);
  const H = Math.max(200, rows * 40 + 20);
  const cy = (i: number) => ((i + 0.5) * H) / s.clients.length;
  const py = (i: number) => ((i + 0.5) * H) / s.pods.length;
  const tone = (p: Pod) => (!p.alive ? 'var(--text-faint)' : p.load > CAP ? 'var(--pg-bad)' : p.load > CAP * 0.8 ? 'var(--pg-warn)' : p.load === 0 ? 'var(--border-strong)' : 'var(--pg-ok)');

  return (
    <Playground
      id="grpc-lb"
      title="gRPC load balancing"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'hottest pod', value: `${fmt((hot / CAP) * 100)}%`, tone: hot > CAP ? 'bad' : hot > CAP * 0.8 ? 'warn' : 'ok' },
        { label: 'READY pods with 0 calls', value: idle, tone: idle ? 'warn' : 'ok' },
        { label: 'p99 latency (est.)', value: `${fmt(p99)} ms`, tone: p99 > 120 ? 'bad' : p99 > 45 ? 'warn' : 'ok' },
        { label: 'failed calls', value: fmt(s.errors), tone: s.errors ? 'bad' : 'ok' },
        { label: 'pods', value: live.length },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>{MODE_LABEL[c.mode]}</span>
              <span className="vz-muted">
                4 clients × {RATE} calls/s · pod capacity {CAP}/s
              </span>
            </div>
            <svg className="vz-svg" viewBox={`0 0 420 ${H}`} style={{ maxWidth: 560, margin: "0 auto" }} role="img" aria-label="Clients, connections and pods">
              {s.clients.map((cl, i) =>
                Object.entries(cl.flows).map(([id, n]) => {
                  const pi = s.pods.findIndex((p) => p.id === Number(id));
                  if (pi < 0 || n <= 0) return null;
                  return (
                    <line
                      key={`${i}-${id}`}
                      x1={110}
                      y1={cy(i)}
                      x2={250}
                      y2={py(pi)}
                      stroke={c.mode === 'mesh' ? 'var(--pg-info)' : 'var(--brand)'}
                      strokeOpacity={0.55}
                      strokeWidth={Math.max(1, n / 3)}
                      strokeDasharray={c.mode === 'mesh' ? '5 3' : undefined}
                    />
                  );
                }),
              )}
              {s.clients.map((cl, i) => (
                <g key={cl.name}>
                  <rect x={4} y={cy(i) - 15} width={106} height={30} rx={8} fill="var(--bg-elev)" stroke="var(--border-strong)" />
                  <text x={57} y={cy(i) + 4} textAnchor="middle" fontSize={12} fontWeight={600}>
                    {cl.name}
                  </text>
                  {c.mode === 'mesh' && (
                    <text x={57} y={cy(i) + 25} textAnchor="middle" fontSize={9.5} style={{ fill: 'var(--text-muted)' }}>
                      + sidecar
                    </text>
                  )}
                </g>
              ))}
              {s.pods.map((p, i) => (
                <g key={p.id} opacity={p.alive ? 1 : 0.4}>
                  <rect x={250} y={py(i) - 15} width={166} height={30} rx={8} fill="var(--bg-elev)" stroke={tone(p)} strokeWidth={2} />
                  <rect x={251} y={py(i) - 14} width={Math.min(164, (p.load / CAP) * 164)} height={28} rx={7} fill={tone(p)} opacity={0.22} />
                  <text x={258} y={py(i) + 4} fontSize={12} fontWeight={600}>
                    {p.name}
                  </text>
                  <text x={410} y={py(i) + 4} textAnchor="end" fontSize={11} style={{ fill: 'var(--text-muted)' }}>
                    {p.alive ? `${fmt(p.load)}/s · ${fmt((p.load / CAP) * 100)}%` : 'crashed'}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <Spark label="hottest pod load (%) · dashed = capacity" data={s.hotHist} threshold={100} color={(v) => (v > 100 ? '#e5484d' : v > 80 ? '#f5a524' : '#6db33f')} />
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Balancing">
            <Row label="who balances">
              <Seg value={c.mode} options={['l4', 'rr', 'mesh'] as const} labels={{ l4: 'ClusterIP', rr: 'client RR', mesh: 'mesh' }} onChange={(v) => setCfg({ mode: v })} />
            </Row>
            <Toggle label={`server maxConnectionAge (${AGE} ticks)`} checked={c.maxAge} onChange={(v) => setCfg({ maxAge: v })} />
          </Group>
          <Group title="Events">
            <Row label="">
              <span className="vz-flex">
                <Btn onClick={scaleOut}>＋ Scale out 3 pods</Btn>
                <Btn kind="danger" onClick={kill}>
                  💥 Kill busiest pod
                </Btn>
              </span>
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}

const MODE_LABEL: Record<Mode, string> = {
  l4: 'ClusterIP Service (L4): one connection per client',
  rr: 'Headless Service + client-side round_robin',
  mesh: 'Service mesh: sidecars balance each request (L7)',
};
