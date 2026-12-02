import { Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

type Strategy = 'jvm' | 'snap' | 'native';
type Traffic = 'steady' | 'burst' | 'sparse';
interface Cfg {
  strategy: Strategy;
  priming: boolean;
  memory: number;
  provisioned: number;
  traffic: Traffic;
}
const DEF: Cfg = { strategy: 'jvm', priming: false, memory: 1024, provisioned: 0, traffic: 'burst' };
const IDLE_TICKS = 45; // idle environments get reclaimed (real Lambda: unspecified, often minutes)

interface Env {
  id: number;
  lastUsed: number;
  provisioned: boolean;
  born: number;
  busyUntil: number; // absolute ms
}
interface Sample {
  lat: number;
  n: number;
}
interface S extends SimBase {
  cfg: Cfg;
  envs: Env[];
  nextId: number;
  samples: Sample[][]; // per tick
  reqHist: number[];
  coldHist: number[];
  billed: { gbs: number; pcGbs: number; reqs: number }[];
  coldNow: number;
  busyNow: number;
}

/* Illustrative model: CPU scales with memory (≈1 vCPU at 1,769 MB). */
const cpuFactor = (mem: number) => Math.min(3.5, Math.max(0.7, 1769 / mem));
function timings(c: Cfg) {
  const f = cpuFactor(c.memory);
  // CPU-bound work speeds up with memory until ~1 vCPU, then barely (single-threaded request handling)
  const warm = (c.strategy === 'native' ? 90 : 100) * Math.max(f, 0.85);
  const init = c.strategy === 'jvm' ? 2500 * f : c.strategy === 'snap' ? 380 * (0.8 + 0.2 * f) : 220 * (0.8 + 0.2 * f);
  const first = c.strategy === 'jvm' ? 700 * f : c.strategy === 'snap' ? (c.priming ? 90 : 650 * f) : 25;
  return { warm, init, first };
}

function arrivals(c: Cfg, tick: number): number {
  if (c.traffic === 'steady') return Math.round(60 * (0.9 + Math.random() * 0.2));
  if (c.traffic === 'burst') return tick % 40 >= 30 && tick % 40 < 35 ? Math.round(400 * (0.9 + Math.random() * 0.2)) : Math.round(6 * (0.7 + Math.random() * 0.6));
  return Math.random() < 0.06 ? 1 : 0; // ~1 request every 15–20 s
}

const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  envs: Array.from({ length: cfg.provisioned }, (_, i) => ({ id: i, lastUsed: 0, provisioned: true, born: -1, busyUntil: 0 })),
  nextId: cfg.provisioned,
  samples: [],
  reqHist: [],
  coldHist: [],
  billed: [],
  coldNow: 0,
  busyNow: 0,
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, envs: s0.envs.map((e) => ({ ...e })) };
  const c = s.cfg;
  const t = timings(c);
  const n = arrivals(c, s.tick);
  const t0 = s.tick * 1000;
  // reclaim on-demand environments that have been idle for a while
  const before = s.envs.length;
  s.envs = s.envs.filter((e) => e.provisioned || s.tick - e.lastUsed <= IDLE_TICKS || e.busyUntil > t0);
  if (s.envs.length < before && c.traffic !== 'burst') s = addLog(s, 'info', `${before - s.envs.length} idle environment(s) reclaimed`);
  // requests arrive spread over the second; each needs a FREE environment (one request at a time).
  // An environment that is still initialising is busy — so bursts during cold starts need many more.
  let cold = 0;
  let warmN = 0;
  let initMs = 0;
  const coldLat = t.init + t.first + t.warm;
  for (let i = 0; i < n; i++) {
    const at = t0 + (i * 1000) / Math.max(1, n);
    let best: Env | null = null;
    for (const e of s.envs) {
      if (e.busyUntil <= at && (!best || Number(e.provisioned) > Number(best.provisioned) || (e.provisioned === best.provisioned && e.lastUsed > best.lastUsed))) best = e;
    }
    if (best) {
      best.busyUntil = at + t.warm;
      best.lastUsed = s.tick;
      warmN++;
    } else {
      s.envs.push({ id: s.nextId++, lastUsed: s.tick, provisioned: false, born: s.tick, busyUntil: at + coldLat });
      cold++;
      initMs += t.init + t.first;
    }
  }
  const samples: Sample[] = [];
  if (cold) samples.push({ lat: coldLat, n: cold });
  if (warmN) samples.push({ lat: t.warm * (0.85 + Math.random() * 0.3), n: warmN });
  s.samples = [...s.samples, samples].slice(-90);
  s.reqHist = [...s.reqHist, n].slice(-60);
  s.coldHist = [...s.coldHist, cold].slice(-90);
  s.coldNow = cold;
  s.busyNow = s.envs.filter((e) => e.busyUntil > t0).length;
  const gb = c.memory / 1024;
  // on-demand: duration + (since Aug 2025) the init phase is billed; provisioned envs bill allocation all the time
  const onDemandMs = n * t.warm + initMs;
  s.billed = [...s.billed, { gbs: (onDemandMs / 1000) * gb, pcGbs: c.provisioned * gb, reqs: n }].slice(-90);
  if (cold >= 20) s = addLog(s, 'warn', `Burst: ${n} req/s while new environments are still initialising → ${cold} cold starts of ~${fmt(coldLat / 1000, 1)} s`);
  else if (cold > 0 && c.traffic === 'sparse') s = addLog(s, 'warn', `Request after an idle period: cold start ${fmt(coldLat)} ms (the environment had been reclaimed)`);
  else if (cold > 0 && s.tick % 5 === 0) s = addLog(s, 'info', `${cold} cold start(s) of ~${fmt(coldLat)} ms`);
  return s;
}

function weightedPct(samples: Sample[], p: number) {
  const all = samples.filter((x) => x.n > 0).sort((a, b) => a.lat - b.lat);
  const total = all.reduce((a, x) => a + x.n, 0);
  if (!total) return 0;
  let acc = 0;
  for (const x of all) {
    acc += x.n;
    if (acc >= (p / 100) * total) return x.lat;
  }
  return all[all.length - 1].lat;
}

export default function LambdaLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) =>
    setState((x) => {
      const cfg = { ...x.cfg, ...p };
      let envs = x.envs;
      if (p.provisioned !== undefined) {
        const od = envs.filter((e) => !e.provisioned);
        envs = [...Array.from({ length: cfg.provisioned }, (_, i) => ({ id: 10_000 + i, lastUsed: x.tick, provisioned: true, born: -1, busyUntil: 0 })), ...od];
      }
      if (p.strategy && p.strategy === 'snap' && cfg.provisioned) {
        cfg.provisioned = 0;
        envs = envs.filter((e) => !e.provisioned);
        return addLog({ ...x, cfg, envs }, 'warn', 'SnapStart can’t be combined with provisioned concurrency → provisioned set to 0');
      }
      return { ...x, cfg, envs };
    });
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => {
      sim.setSpeed(4);
      sim.setRunning(true);
    }, 60);
  };

  const flat = s.samples.flat();
  const total = flat.reduce((a, x) => a + x.n, 0);
  const coldTotal = s.coldHist.slice(-90).reduce((a, b) => a + b, 0);
  const coldPct = total ? (Math.min(coldTotal, total) / total) * 100 : 0;
  const p50 = weightedPct(flat, 50);
  const p99 = weightedPct(flat, 99);
  const t = timings(c);
  const reqs = s.billed.reduce((a, b) => a + b.reqs, 0);
  const cost = s.billed.reduce((a, b) => a + b.gbs * 0.0000166667 + b.pcGbs * 0.0000041667, 0) + reqs * 0.0000002;
  const perMillion = reqs ? (cost / reqs) * 1e6 : 0;
  const prov = s.envs.filter((e) => e.provisioned).length;
  const warmOD = s.envs.length - prov;

  const scenarios: Scenario[] = [
    { id: 'jvm-512', label: 'Spring Boot on plain JVM, 512 MB, bursty', tag: 'basics', note: 'At 512 MB the function gets under a third of a vCPU, so a cold start takes ~11 s. During a burst every new request lands while the new environments are still initialising, so Lambda keeps creating more: thousands of cold starts.', run: () => runWith({ memory: 512 }) },
    { id: 'jvm-2048', label: 'Same, 2,048 MB', tag: 'basics', note: 'More memory = more CPU. Cold starts roughly halve, warm requests get faster, and cost per million requests barely moves (it can even drop).', run: () => runWith({ memory: 2048 }) },
    { id: 'sparse', label: 'Sparse traffic (1 request every ~20 s)', tag: 'gotcha', note: 'Environments are reclaimed after being idle, so with sparse traffic a large share of requests are cold.', run: () => runWith({ traffic: 'sparse', memory: 2048 }) },
    { id: 'snap', label: 'SnapStart, no priming', tag: 'fix', note: 'The initialised environment is restored from a snapshot: no Spring context start-up. The first request is still slow because classes load and the JIT warms up after restore.', run: () => runWith({ strategy: 'snap', memory: 2048 }) },
    { id: 'snap-prime', label: 'SnapStart + priming in beforeCheckpoint', tag: 'fix', note: 'Priming runs your hot code paths before the snapshot, so the restored JVM is already warm. Cold starts drop to a few hundred ms, at no extra charge for Java.', run: () => runWith({ strategy: 'snap', priming: true, memory: 2048 }) },
    { id: 'pc', label: 'Provisioned concurrency = 20', tag: 'fix', note: '20 environments are always initialised. Base traffic never cold-starts — but bursts that need more than 20 at once spill over to on-demand environments, which do. And you pay for the 20 all day.', run: () => runWith({ provisioned: 20, memory: 2048 }) },
    { id: 'native', label: 'GraalVM native image', tag: 'fix', note: 'No JVM start, no JIT warm-up: cold starts of a few hundred ms. The cost is in the build (long, reflection config) and lower peak throughput.', run: () => runWith({ strategy: 'native', memory: 1024 }) },
  ];

  const cells = s.envs.slice(0, 160);
  return (
    <Playground
      id="lambda-cold-start"
      title="Lambda cold starts"
      sim={{ ...sim, tick: s.tick, tickLabel: 'second' }}
      metrics={[
        { label: 'cold starts', value: `${fmt(coldPct, 1)}%`, tone: coldPct > 5 ? 'bad' : coldPct > 0.5 ? 'warn' : 'ok' },
        { label: 'p50', value: `${fmt(p50)} ms` },
        { label: 'p99', value: p99 >= 1000 ? `${fmt(p99 / 1000, 1)} s` : `${fmt(p99)} ms`, tone: p99 > 2000 ? 'bad' : p99 > 600 ? 'warn' : 'ok' },
        { label: 'cold start time', value: `${fmt((t.init + t.first) / 1000, 2)} s`, tone: t.init + t.first > 2000 ? 'bad' : t.init + t.first > 700 ? 'warn' : 'ok' },
        { label: 'environments', value: `${warmOD}${prov ? ` + ${prov} prov.` : ''}` },
        { label: 'est. $ per 1M requests', value: `$${fmt(perMillion, 2)}` },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Execution environments · {s.busyNow} busy this second</span>
              <span className="vz-muted">one request at a time each</span>
            </div>
            <div className="vz-flex" style={{ gap: 3, minHeight: 30 }}>
              {cells.length === 0 && <span className="vz-muted">No environments yet — press ▶ Run.</span>}
              {cells.map((e) => {
                const isNew = e.born === s.tick && !e.provisioned;
                const busy = e.busyUntil > s.tick * 1000;
                const cls = isNew ? 'bad' : e.provisioned ? (busy ? 'info' : 'info ghost') : busy ? 'ok' : 'ghost';
                return <span key={e.id} className={`vz-cell ${cls}`} style={{ minWidth: 12, width: 12, height: 12, padding: 0, borderRadius: 3 }} title={isNew ? 'cold start' : e.provisioned ? 'provisioned' : busy ? 'warm, busy' : 'warm, idle'} />;
              })}
              {s.envs.length > cells.length && <span className="vz-muted">+{s.envs.length - cells.length}</span>}
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: 'var(--pg-bad)' }} />
                cold start now
              </span>
              <span>
                <i style={{ background: 'var(--pg-ok)' }} />
                warm, busy
              </span>
              <span>
                <i style={{ border: '1px dashed var(--border-strong)' }} />
                warm, idle (reclaimed after a while)
              </span>
              <span>
                <i style={{ background: 'var(--pg-info)' }} />
                provisioned
              </span>
            </div>
          </div>
          <div className="vz-grid-2" style={{ marginTop: 10 }}>
            <Spark label="requests per second" data={s.reqHist} color="#3e9bff" />
            <Spark label="cold starts per second" data={s.coldHist} color="#e5484d" />
          </div>
          <div className="vz-legend" style={{ marginTop: 6 }}>
            <span>
              Cold start = init {fmt(t.init)} ms + first request {fmt(t.first)} ms · warm request ≈ {fmt(t.warm)} ms. Illustrative numbers for a Spring Boot function; costs use x86 list prices and include billed init.
            </span>
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Function">
            <Row label="start-up">
              <Seg value={c.strategy} options={['jvm', 'snap', 'native'] as const} labels={{ jvm: 'plain JVM', snap: 'SnapStart', native: 'native' }} onChange={(v) => setCfg({ strategy: v })} />
            </Row>
            {c.strategy === 'snap' && <Toggle label="priming in beforeCheckpoint" checked={c.priming} onChange={(v) => setCfg({ priming: v })} />}
            <Row label="memory">
              <Seg value={c.memory} options={[512, 1024, 2048, 3008] as const} labels={{ 512: '512', 1024: '1024', 2048: '2048', 3008: '3008 MB' }} onChange={(v) => setCfg({ memory: v })} />
            </Row>
            <Slider label="provisioned concurrency" value={c.provisioned} min={0} max={80} step={5} onChange={(v) => setCfg({ provisioned: c.strategy === 'snap' ? 0 : v })} />
          </Group>
          <Group title="Traffic">
            <Row label="pattern">
              <Seg value={c.traffic} options={['steady', 'burst', 'sparse'] as const} onChange={(v) => setCfg({ traffic: v })} />
            </Row>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
