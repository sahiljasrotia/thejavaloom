import { Group, Playground, Row, Seg, Slider, Spark, Toggle, addLog, fmt, pct, useSim, type Scenario, type SimBase } from '../kit';

type Mode = 'platform' | 'virtual';
interface Cfg {
  mode: Mode;
  threads: number; // platform pool size (server.tomcat.threads.max)
  rate: number; // requests per tick (tick = 100 ms)
  io: number; // ticks of blocking I/O per request
  dbPool: number;
  pinning: boolean; // synchronized around I/O on JDK 21–23
  carriers: number;
}
interface Req {
  arrive: number;
  stage: 'conn' | 'io';
  left: number;
}
interface S extends SimBase {
  cfg: Cfg;
  backlog: number[]; // arrival ticks waiting for a thread (platform) or a carrier (pinned)
  inflight: Req[];
  done: number[];
  lat: number[];
  thrHist: number[];
  pinnedNow: number;
}
const DEF: Cfg = { mode: 'platform', threads: 200, rate: 30, io: 10, dbPool: 400, pinning: false, carriers: 8 };

const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, backlog: [], inflight: [], done: [], lat: [], thrHist: [], pinnedNow: 0 });

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, backlog: [...s0.backlog], inflight: s0.inflight.map((r) => ({ ...r })) };
  const c = s.cfg;
  let completed = 0;
  // progress I/O
  for (const r of s.inflight) {
    if (r.stage === 'io') {
      r.left -= 1;
      if (r.left <= 0) {
        completed += 1;
        s.lat = [...s.lat, s.tick - r.arrive].slice(-400);
      }
    }
  }
  s.inflight = s.inflight.filter((r) => !(r.stage === 'io' && r.left <= 0));
  // arrivals
  for (let i = 0; i < c.rate; i++) s.backlog.push(s.tick);
  // admission
  const pinnedMode = c.mode === 'virtual' && c.pinning;
  const limit = c.mode === 'platform' ? c.threads : pinnedMode ? c.carriers : Infinity;
  while (s.backlog.length && s.inflight.length < limit) {
    s.inflight.push({ arrive: s.backlog.shift()!, stage: 'conn', left: 0 });
  }
  // grab connections
  let used = s.inflight.filter((r) => r.stage === 'io').length;
  for (const r of s.inflight) {
    if (r.stage === 'conn' && used < c.dbPool) {
      r.stage = 'io';
      r.left = c.io;
      used += 1;
    }
  }
  s.pinnedNow = pinnedMode ? s.inflight.length : 0;
  s.done = [...s.done, completed].slice(-60);
  s.thrHist = [...s.thrHist, completed * 10].slice(-60);

  const waitingConn = s.inflight.filter((r) => r.stage === 'conn').length;
  if (s.tick % 10 === 0) {
    if (s.backlog.length > c.rate * 5)
      s = addLog(
        s,
        'err',
        c.mode === 'platform'
          ? `All ${c.threads} request threads are blocked in I/O → ${s.backlog.length} requests queued in the acceptor (latency climbing)`
          : `All ${c.carriers} carrier threads are PINNED (synchronized + blocking I/O) → ${s.backlog.length} virtual threads can't run`,
      );
    else if (waitingConn > c.rate * 3) s = addLog(s, 'warn', `${waitingConn} requests parked waiting for a DB connection (pool=${c.dbPool}): the database pool is now the limit`);
    else s = addLog(s, 'ok', `serving ${fmt(completed * 10)} req/s with ${s.inflight.length} in flight`);
  }
  return s;
}

export default function VirtualThreads() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => sim.setRunning(true), 50);
  };

  const win = s.done.slice(-10);
  const rps = win.length ? (win.reduce((a, b) => a + b, 0) / win.length) * 10 : 0;
  const p95 = pct(s.lat, 95) * 100;
  const inIo = s.inflight.filter((r) => r.stage === 'io').length;
  const waitConn = s.inflight.length - inIo;
  const memMb = c.mode === 'platform' ? c.threads : Math.max(1, Math.round((s.inflight.length + s.backlog.length) * 0.002 * 10) / 10);
  const demand = c.rate * c.io;

  const scenarios: Scenario[] = [
    {
      id: 'platform-sat',
      label: '200 platform threads, 300 req/s, 1 s I/O',
      tag: 'basics',
      note: 'Little’s Law: 300 req/s × 1 s = 300 concurrent requests, but only 200 threads. Threads sit blocked in I/O and the backlog grows.',
      run: () => runWith({ mode: 'platform' }),
    },
    {
      id: 'virtual',
      label: 'Same load on virtual threads',
      tag: 'basics',
      note: 'Each request gets a cheap virtual thread; blocking I/O unmounts it and frees the carrier. Throughput matches demand with only a handful of OS threads.',
      run: () => runWith({ mode: 'virtual' }),
    },
    {
      id: 'db-limit',
      label: 'Virtual threads + 50-connection DB pool',
      tag: 'gotcha',
      note: 'Virtual threads don’t make the database faster. The limit moves to the connection pool: requests park waiting for a connection.',
      run: () => runWith({ mode: 'virtual', dbPool: 50 }),
    },
    {
      id: 'pinning',
      label: 'Pinning: synchronized around I/O (JDK 21)',
      tag: 'failure',
      note: 'A virtual thread blocking inside synchronized can’t unmount, so it holds its carrier. With 8 carriers you are back to 8 concurrent requests: worse than platform threads.',
      run: () => runWith({ mode: 'virtual', pinning: true }),
    },
    { id: 'jdk24', label: 'Upgrade to JDK 24 (JEP 491)', tag: 'fix', note: 'Monitors no longer pin: the same synchronized code scales again. On 21–23, swap synchronized for ReentrantLock.', run: () => runWith({ mode: 'virtual', pinning: false }) },
  ];

  const platformSlots = Math.min(c.threads, 400);
  return (
    <Playground
      id="vthreads"
      title="Virtual threads"
      sim={{ ...sim, tick: s.tick * 100, tickLabel: 'ms' }}
      metrics={[
        { label: 'throughput', value: `${fmt(rps)} req/s`, tone: s.tick < c.io + 2 ? '' : rps >= c.rate * 10 * 0.95 ? 'ok' : 'warn' },
        { label: 'demand', value: `${c.rate * 10} req/s` },
        { label: 'p95 latency', value: `${fmt(p95)} ms`, tone: p95 > c.io * 100 * 2 ? 'bad' : p95 > c.io * 120 ? 'warn' : 'ok' },
        { label: 'backlog', value: s.backlog.length, tone: s.backlog.length > c.rate * 3 ? 'bad' : '' },
        { label: 'waiting for DB conn', value: waitConn, tone: waitConn > c.rate * 2 ? 'warn' : '' },
        { label: c.mode === 'platform' ? 'OS threads' : 'virtual threads', value: c.mode === 'platform' ? c.threads : s.inflight.length + s.backlog.length },
        { label: 'thread stacks', value: `~${fmt(memMb, 1)} MB` },
        { label: 'carriers pinned', value: c.mode === 'virtual' ? `${Math.min(s.pinnedNow, c.carriers)}/${c.carriers}` : '–', tone: s.pinnedNow >= c.carriers ? 'bad' : '' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>{c.mode === 'platform' ? `Tomcat pool: ${c.threads} platform threads` : `Virtual threads → ${c.carriers} carrier threads (ForkJoinPool)`}</span>
              <span>needed concurrency = {demand}</span>
            </div>
            {c.mode === 'platform' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(9px, 1fr))', gap: 2 }}>
                {Array.from({ length: platformSlots }, (_, i) => {
                  const r = s.inflight[i];
                  return <span key={i} style={{ height: 9, borderRadius: 2, background: r ? (r.stage === 'io' ? '#f89820' : '#e5484d') : 'var(--bg-soft)', border: '1px solid var(--border)' }} title={r ? r.stage : 'idle'} />;
                })}
              </div>
            ) : (
              <>
                <div className="vz-flex" style={{ marginBottom: 8 }}>
                  {Array.from({ length: c.carriers }, (_, i) => (
                    <span key={i} className={`vz-cell ${c.pinning && i < s.pinnedNow ? 'bad' : 'ok'}`} style={{ minWidth: 70, height: 34 }}>
                      carrier {i + 1}
                      {c.pinning && i < s.pinnedNow ? ' 📌' : ''}
                    </span>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(6px, 1fr))', gap: 1 }}>
                  {s.inflight.slice(0, 600).map((r, i) => (
                    <span key={i} style={{ height: 6, borderRadius: 3, background: r.stage === 'io' ? '#6db33f' : '#a35cff' }} />
                  ))}
                </div>
                <div className="vz-muted" style={{ marginTop: 4 }}>
                  {s.inflight.length} virtual threads mounted or parked{s.inflight.length > 600 ? ' (showing 600)' : ''}
                </div>
              </>
            )}
            <div className="vz-legend" style={{ marginTop: 8 }}>
              {c.mode === 'platform' ? (
                <>
                  <span>
                    <i style={{ background: '#f89820' }} />
                    thread blocked in I/O
                  </span>
                  <span>
                    <i style={{ background: '#e5484d' }} />
                    thread waiting for DB connection
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <i style={{ background: '#6db33f' }} />
                    VT parked in I/O (no carrier used)
                  </span>
                  <span>
                    <i style={{ background: '#a35cff' }} />
                    VT parked waiting for a connection
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="vz-grid-2">
            <div className="vz-box">
              <div className="vz-box-title">
                <span>HikariCP · {c.dbPool} connections</span>
                <span>{inIo} in use</span>
              </div>
              <div className="vz-bar">
                <span style={{ width: `${(inIo / c.dbPool) * 100}%`, background: inIo >= c.dbPool ? '#e5484d' : '#6db33f' }} />
              </div>
              <div className="vz-muted" style={{ marginTop: 6 }}>
                backlog (no thread / carrier): {s.backlog.length}
              </div>
            </div>
            <Spark label="completed req/s" data={s.thrHist} threshold={c.rate * 10} color="#3e9bff" />
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Threading model">
            <Row label="mode">
              <Seg value={c.mode} options={['platform', 'virtual'] as const} labels={{ platform: 'platform', virtual: 'virtual' }} onChange={(v) => setCfg({ mode: v })} />
            </Row>
            {c.mode === 'platform' ? (
              <Slider label="server.tomcat.threads.max" value={c.threads} min={10} max={400} step={10} onChange={(v) => setCfg({ threads: v })} />
            ) : (
              <>
                <Slider label="carrier threads (cores)" value={c.carriers} min={2} max={16} onChange={(v) => setCfg({ carriers: v })} />
                <Toggle label="synchronized around blocking I/O (JDK 21 pinning)" checked={c.pinning} onChange={(v) => setCfg({ pinning: v })} />
              </>
            )}
          </Group>
          <Group title="Workload">
            <Slider label="arrival rate" value={c.rate * 10} min={50} max={600} step={10} unit=" req/s" onChange={(v) => setCfg({ rate: Math.round(v / 10) })} />
            <Slider label="blocking I/O per request" value={c.io * 100} min={100} max={2000} step={100} unit=" ms" onChange={(v) => setCfg({ io: Math.round(v / 100) })} />
            <Slider label="DB pool size" value={c.dbPool} min={10} max={500} step={10} onChange={(v) => setCfg({ dbPool: v })} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
