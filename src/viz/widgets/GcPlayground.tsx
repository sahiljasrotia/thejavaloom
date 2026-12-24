import { Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, pct, useSim, type Scenario, type SimBase } from '../kit';

// bar labels sit on a light chip so they stay readable whether the fill behind them is coloured or empty (dark theme)
const BAR_LABEL = { position: 'relative', background: 'rgba(255,255,255,.86)', color: '#0f1720', padding: '1px 5px', borderRadius: 4, lineHeight: 1.3 } as const;

type Collector = 'parallel' | 'g1' | 'zgc';
interface Cfg {
  heap: number; // MB
  collector: Collector;
  alloc: number; // MB per tick
  survival: number; // % of eden live at young GC
  leak: number; // MB per tick that never dies
  smallSurvivor: boolean;
  humongous: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  eden: number;
  surv: number;
  oldLive: number;
  oldGarbage: number;
  marking: number; // ticks left of concurrent mark
  mixedLeft: number;
  young: number;
  mixed: number;
  full: number;
  pauses: number[]; // all pauses ms
  pauseHist: number[]; // per tick total pause
  oldHist: number[]; // old occupancy % per tick
  gcMs: number;
  oom: boolean;
  promotedPremature: number;
}

const DEF: Cfg = { heap: 2048, collector: 'g1', alloc: 150, survival: 6, leak: 0, smallSurvivor: false, humongous: false };

const sizes = (c: Cfg) => {
  const young = c.collector === 'zgc' ? c.heap * 0.3 : c.heap / 3;
  const survCap = young * (c.smallSurvivor ? 0.025 : 0.1);
  const eden = young - 2 * survCap;
  return { young, eden, survCap, oldCap: c.heap - young };
};

const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  eden: 0,
  surv: 0,
  oldLive: 60,
  oldGarbage: 0,
  marking: 0,
  mixedLeft: 0,
  young: 0,
  mixed: 0,
  full: 0,
  pauses: [],
  pauseHist: [],
  oldHist: [],
  gcMs: 0,
  oom: false,
  promotedPremature: 0,
});

function step(s0: S): S {
  if (s0.oom) return s0;
  let s: S = { ...s0, tick: s0.tick + 1 };
  const c = s.cfg;
  const z = sizes(c);
  let tickPause = 0;
  const pause = (ms: number) => {
    tickPause += ms;
    s.pauses = [...s.pauses, ms].slice(-400);
    s.gcMs += ms;
  };

  s.eden += c.alloc;
  s.oldLive += c.leak;
  if (c.humongous && c.collector === 'g1') {
    s.oldGarbage += Math.round(c.alloc * 0.35); // ≥ half-region arrays go straight to old regions
  }

  while (s.eden >= z.eden) {
    const live = (s.eden * c.survival) / 100;
    const aged = s.surv * 0.35; // survivors that reach tenuring threshold
    let nextSurv = live + s.surv * 0.35; // survivors that keep living
    let promoted = aged;
    if (nextSurv > z.survCap) {
      const overflow = nextSurv - z.survCap;
      promoted += overflow;
      s.promotedPremature += overflow;
      nextSurv = z.survCap;
    }
    s.oldLive += promoted * 0.15;
    s.oldGarbage += promoted * 0.85; // medium-lived: die later in old gen
    s.surv = nextSurv;
    s.eden -= z.eden;
    s.young += 1;
    const copied = live + s.surv;
    const ms = c.collector === 'zgc' ? 0.2 + copied * 0.0005 : c.collector === 'parallel' ? 4 + copied * 0.09 : 6 + copied * 0.08;
    // mixed GC piggybacks on young GC in G1
    if (c.collector === 'g1' && s.mixedLeft > 0) {
      const reclaimed = s.oldGarbage * 0.4;
      s.oldGarbage -= reclaimed;
      s.mixedLeft -= 1;
      s.mixed += 1;
      pause(ms + 10 + reclaimed * 0.03);
      if (s.mixedLeft === 0) s = addLog(s, 'ok', `G1 mixed GCs done: old gen at ${fmt(s.oldLive + s.oldGarbage)} MB`);
    } else {
      pause(ms);
    }
    if (promoted > z.survCap * 0.8 && promoted > 30)
      s = addLog(s, 'warn', `Premature promotion: ${fmt(promoted)} MB copied into old gen (survivor space overflowed)`);
  }

  const old = () => s.oldLive + s.oldGarbage;

  // concurrent cycles
  if (c.collector === 'g1') {
    if (s.marking === 0 && s.mixedLeft === 0 && old() > c.heap * 0.45) {
      s.marking = 3;
      s = addLog(s, 'info', `Old gen ${Math.round((old() / c.heap) * 100)}% of heap > IHOP 45% → concurrent marking started`);
    } else if (s.marking > 0) {
      s.marking -= 1;
      if (s.marking === 0) {
        pause(3); // remark + cleanup
        s.mixedLeft = 4;
        s = addLog(s, 'info', 'Concurrent marking finished (remark pause) → scheduling 4 mixed GCs');
      }
    }
  }
  if (c.collector === 'zgc' && old() > z.oldCap * 0.6 && s.oldGarbage > 0) {
    s.oldGarbage *= 0.35; // concurrent relocation
    pause(0.4);
    if (s.tick % 4 === 0) s = addLog(s, 'ok', 'ZGC concurrent cycle reclaimed old garbage (pauses < 1 ms)');
  }

  // old full?
  if (old() >= z.oldCap) {
    if (c.collector === 'zgc') {
      const stall = 40 + Math.random() * 60;
      pause(stall);
      s.oldGarbage = 0;
      s = addLog(s, 'warn', `Allocation stall ${fmt(stall)} ms: application threads waited for ZGC to free memory`);
    } else {
      const ms = (c.collector === 'parallel' ? 60 : 120) + old() * (c.collector === 'parallel' ? 0.45 : 0.7);
      pause(ms);
      s.full += 1;
      s.oldGarbage = 0;
      s.mixedLeft = 0;
      s.marking = 0;
      s = addLog(
        s,
        c.collector === 'parallel' ? 'warn' : 'err',
        c.collector === 'parallel'
          ? `Full GC (major): ${fmt(ms)} ms stop-the-world, old gen now ${fmt(s.oldLive)} MB live`
          : `Pause Full (G1 Evacuation Failure / to-space exhausted): ${fmt(ms)} ms — G1 lost the race`,
      );
    }
    if (s.oldLive >= z.oldCap) {
      s.oom = true;
      s = addLog(s, 'err', 'java.lang.OutOfMemoryError: Java heap space — live data exceeds old gen. (-XX:+HeapDumpOnOutOfMemoryError would write a dump now)');
    }
  }

  s.pauseHist = [...s.pauseHist, tickPause].slice(-60);
  s.oldHist = [...s.oldHist, Math.round((old() / z.oldCap) * 100)].slice(-60);
  return s;
}

export default function GcPlayground() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const z = sizes(c);
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => sim.setRunning(true), 50);
  };

  const p99 = pct(s.pauses.slice(-200), 99);
  const maxPause = Math.max(0, ...s.pauses.slice(-200));
  const throughput = s.tick ? 100 - (s.gcMs / (s.tick * 1000)) * 100 : 100;
  const oldUsed = s.oldLive + s.oldGarbage;
  const scale = c.heap;

  const scenarios: Scenario[] = [
    { id: 'healthy', label: 'Healthy service on G1', tag: 'basics', note: 'Sawtooth: eden fills, young GC copies the few survivors, old gen stays flat. Pauses well under the 200 ms target.', run: () => runWith({}) },
    {
      id: 'leak',
      label: 'Memory leak (static Map grows)',
      tag: 'failure',
      note: 'Watch the old-gen floor after each collection rise. Mixed GCs reclaim less each time, then Full GCs, then OutOfMemoryError.',
      run: () => runWith({ leak: 12 }),
    },
    {
      id: 'premature',
      label: 'Allocation spike → premature promotion',
      tag: 'failure',
      note: 'Survivor space overflows, so medium-lived objects get promoted early. Old gen churns and G1 needs frequent mixed GCs.',
      run: () => runWith({ alloc: 450, survival: 14, smallSurvivor: true }),
    },
    {
      id: 'humongous',
      label: 'Humongous allocations in G1',
      tag: 'gotcha',
      note: 'Arrays ≥ half a region go straight into old-gen humongous regions, filling old gen fast. Fix: larger G1HeapRegionSize or stream instead of buffering.',
      run: () => runWith({ humongous: true, alloc: 250 }),
    },
    {
      id: 'parallel-big',
      label: 'Parallel GC on a big heap',
      tag: 'latency',
      note: 'Great throughput, but each major GC is a long stop-the-world pause proportional to the old gen.',
      run: () => runWith({ collector: 'parallel', heap: 6144, alloc: 400, survival: 10 }),
    },
    {
      id: 'zgc',
      label: 'Switch to generational ZGC',
      tag: 'latency',
      note: 'Same workload: pauses stay sub-millisecond because relocation is concurrent. The cost is extra CPU (throughput).',
      run: () => runWith({ collector: 'zgc', heap: 6144, alloc: 400, survival: 10 }),
    },
    { id: 'small-heap', label: 'Heap too small for the live set', tag: 'failure', note: 'Constant collections and Full GCs: GC overhead dominates and the service crawls (GC thrashing).', run: () => runWith({ heap: 768, alloc: 200, survival: 12, leak: 2 }) },
  ];

  return (
    <Playground
      id="gc"
      title="GC playground"
      sim={{ ...sim, tick: s.tick, tickLabel: 'second' }}
      metrics={[
        { label: 'young GCs', value: s.young },
        { label: 'mixed GCs', value: s.mixed },
        { label: 'full GCs', value: s.full, tone: s.full ? 'bad' : 'ok' },
        { label: 'p99 pause', value: `${fmt(p99, 1)} ms`, tone: p99 > 200 ? 'bad' : p99 > 50 ? 'warn' : 'ok' },
        { label: 'max pause', value: `${fmt(maxPause, 1)} ms`, tone: maxPause > 500 ? 'bad' : '' },
        { label: 'throughput', value: `${fmt(throughput, 1)}%`, tone: throughput < 90 ? 'bad' : throughput < 97 ? 'warn' : 'ok' },
        { label: 'old gen used', value: `${fmt(oldUsed)} MB` },
        { label: 'premature promo', value: `${fmt(s.promotedPremature)} MB`, tone: s.promotedPremature > 500 ? 'warn' : '' },
        { label: 'status', value: s.oom ? 'OOM' : 'running', tone: s.oom ? 'bad' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Heap layout · {c.collector.toUpperCase()} · {fmt(c.heap)} MB</span>
              {s.marking > 0 && <span className="vz-status info vz-pulse">concurrent marking</span>}
              {s.mixedLeft > 0 && <span className="vz-status info">mixed GCs pending: {s.mixedLeft}</span>}
              {s.oom && <span className="vz-status bad">OutOfMemoryError</span>}
            </div>
            <div className="vz-bar" style={{ height: 46 }}>
              <span style={{ width: `${(z.eden / scale) * 100}%`, background: 'transparent', position: 'relative' }}>
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, (s.eden / z.eden) * 100)}%`, background: '#f89820', transition: 'width .3s' }} />
                <span style={BAR_LABEL}>Eden</span>
              </span>
              <span style={{ width: `${(z.survCap / scale) * 100}%`, background: `rgba(62,155,255,${0.25 + Math.min(1, s.surv / z.survCap) * 0.75})`, borderLeft: '1px solid var(--border)' }}>
                {z.survCap / scale > 0.04 ? <span style={BAR_LABEL}>S0</span> : ''}
              </span>
              <span style={{ width: `${(z.survCap / scale) * 100}%`, background: 'var(--bg-soft)', borderLeft: '1px solid var(--border)' }}>{z.survCap / scale > 0.04 ? <span style={BAR_LABEL}>S1</span> : ''}</span>
              <span style={{ width: `${(z.oldCap / scale) * 100}%`, background: 'transparent', position: 'relative', borderLeft: '2px solid var(--border-strong)' }}>
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, (s.oldLive / z.oldCap) * 100)}%`, background: '#e5484d', transition: 'width .3s' }} />
                <span
                  style={{
                    position: 'absolute',
                    left: `${Math.min(100, (s.oldLive / z.oldCap) * 100)}%`,
                    top: 0,
                    bottom: 0,
                    width: `${Math.min(100 - Math.min(100, (s.oldLive / z.oldCap) * 100), (s.oldGarbage / z.oldCap) * 100)}%`,
                    background: 'repeating-linear-gradient(45deg,#f5a3a6,#f5a3a6 4px,#fbd3d4 4px,#fbd3d4 8px)',
                    transition: 'width .3s',
                  }}
                />
                <span style={BAR_LABEL}>Old gen</span>
              </span>
            </div>
            <div className="vz-legend" style={{ marginTop: 8 }}>
              <span>
                <i style={{ background: '#f89820' }} />
                Eden {fmt(s.eden)}/{fmt(z.eden)} MB
              </span>
              <span>
                <i style={{ background: '#3e9bff' }} />
                Survivor {fmt(s.surv)}/{fmt(z.survCap)} MB
              </span>
              <span>
                <i style={{ background: '#e5484d' }} />
                Old live {fmt(s.oldLive)} MB
              </span>
              <span>
                <i style={{ background: '#f5a3a6' }} />
                Old garbage {fmt(s.oldGarbage)} MB
              </span>
            </div>
          </div>
          <div className="vz-grid-2">
            <Spark label="GC pause per second (ms) · dashed = 200 ms target" data={s.pauseHist} threshold={200} color={(v) => (v > 200 ? '#e5484d' : v > 50 ? '#f5a524' : '#3e9bff')} />
            <Spark label="Old gen occupancy (%)" data={s.oldHist} max={100} threshold={c.collector === 'g1' ? 67 : undefined} color="#e5484d" />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="JVM">
            <Row label="collector">
              <Seg value={c.collector} options={['parallel', 'g1', 'zgc'] as const} labels={{ parallel: 'Parallel', g1: 'G1', zgc: 'ZGC' }} onChange={(v) => setCfg({ collector: v })} />
            </Row>
            <Slider label="heap size" value={c.heap} min={512} max={8192} step={256} unit=" MB" onChange={(v) => setCfg({ heap: v })} />
            <Toggle label="tiny survivor spaces" checked={c.smallSurvivor} onChange={(v) => setCfg({ smallSurvivor: v })} />
          </Group>
          <Group title="Workload">
            <Slider label="allocation rate" value={c.alloc} min={20} max={800} step={10} unit=" MB/s" onChange={(v) => setCfg({ alloc: v })} />
            <Slider label="young survival" value={c.survival} min={1} max={30} unit="%" onChange={(v) => setCfg({ survival: v })} />
            <Slider label="leak (never freed)" value={c.leak} min={0} max={30} unit=" MB/s" onChange={(v) => setCfg({ leak: v })} />
            <Toggle label="humongous arrays (G1)" checked={c.humongous} onChange={(v) => setCfg({ humongous: v })} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
