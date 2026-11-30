import { Btn, Group, Playground, Slider, Spark, Toggle, addLog, fmt, useSim, type Scenario, type SimBase } from '../kit';

interface Key {
  name: string;
  expires: number;
  loadingUntil: number;
  born: number;
}
interface Cfg {
  rate: number;
  ttl: number;
  load: number;
  singleFlight: boolean;
  jitter: boolean;
  refreshAhead: boolean;
  dbCap: number;
}
interface S extends SimBase {
  cfg: Cfg;
  keys: Key[];
  hits: number;
  misses: number;
  coalesced: number;
  dbHist: number[];
  peak: number;
  overload: number;
}
const N = 12;
const weights = Array.from({ length: N }, (_, i) => 1 / (i + 1));
const wsum = weights.reduce((a, b) => a + b, 0);
const pick = () => {
  let r = Math.random() * wsum;
  for (let i = 0; i < N; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return N - 1;
};
const DEF: Cfg = { rate: 150, ttl: 20, load: 3, singleFlight: false, jitter: false, refreshAhead: false, dbCap: 40 };
const init = (cfg: Cfg = DEF): S => ({
  tick: 0,
  log: [],
  cfg,
  keys: Array.from({ length: N }, (_, i) => ({ name: `product:${100 + i}`, expires: cfg.ttl, loadingUntil: -1, born: 0 })),
  hits: 0,
  misses: 0,
  coalesced: 0,
  dbHist: [],
  peak: 0,
  overload: 0,
});

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1, keys: s0.keys.map((k) => ({ ...k })) };
  const c = s.cfg;
  const t = s.tick;
  const overloaded = (s.dbHist[s.dbHist.length - 1] ?? 0) > c.dbCap;
  const loadTime = overloaded ? c.load * 3 : c.load;
  const ttlFor = () => c.ttl + (c.jitter ? Math.floor(Math.random() * c.ttl * 0.5) : 0);
  // finish loads
  for (const k of s.keys)
    if (k.loadingUntil >= 0 && k.loadingUntil <= t) {
      k.loadingUntil = -1;
      k.expires = t + ttlFor();
      k.born = t;
    }
  let db = 0;
  // refresh-ahead in the background
  if (c.refreshAhead)
    for (const k of s.keys)
      if (k.loadingUntil < 0 && t < k.expires && t - k.born > (k.expires - k.born) * 0.8) {
        db += 1;
        k.loadingUntil = t + loadTime;
        k.expires = t + loadTime + 1; // keep serving the current value until the refresh lands
      }
  let hits = 0;
  let misses = 0;
  let coalesced = 0;
  for (let r = 0; r < c.rate; r++) {
    const k = s.keys[pick()];
    if (t < k.expires) hits++;
    else if (k.loadingUntil >= 0 && c.singleFlight) coalesced++;
    else {
      misses++;
      db++;
      if (k.loadingUntil < 0) k.loadingUntil = t + loadTime;
    }
  }
  s.hits += hits;
  s.misses += misses;
  s.coalesced += coalesced;
  s.dbHist = [...s.dbHist, db].slice(-60);
  if (db > s.peak) s.peak = db;
  if (db > c.dbCap) {
    s.overload += 1;
    s = addLog(s, 'err', `${db} queries hit the DB in one tick (capacity ${c.dbCap}) → cache stampede; loads slow down, so even more requests miss`);
  }
  return s;
}

export default function CacheLab() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const runWith = (p: Partial<Cfg>) => {
    sim.reset(init({ ...DEF, ...p }));
    setTimeout(() => sim.setRunning(true), 50);
  };
  const total = s.hits + s.misses + s.coalesced;
  const hitRatio = total ? ((s.hits + s.coalesced) / total) * 100 : 100;
  const now = s.dbHist[s.dbHist.length - 1] ?? 0;

  const scenarios: Scenario[] = [
    {
      id: 'stampede',
      label: 'Synchronized expiry → stampede',
      tag: 'failure',
      note: 'All keys were cached at deploy time with the same TTL, so they expire together. Every concurrent miss goes to the DB until the first load finishes.',
      run: () => runWith({}),
    },
    { id: 'single', label: 'Single-flight (@Cacheable(sync = true))', tag: 'fix', note: 'Only one request per key loads from the DB; concurrent callers wait for that result. Spikes drop to ~1 query per key.', run: () => runWith({ singleFlight: true }) },
    { id: 'jitter', label: 'TTL jitter', tag: 'fix', note: 'Randomizing TTLs spreads expirations out over time, so there is no synchronized wave.', run: () => runWith({ singleFlight: true, jitter: true }) },
    { id: 'refresh', label: 'Refresh-ahead', tag: 'fix', note: 'Hot keys are refreshed in the background before they expire (Caffeine refreshAfterWrite). Users never see a miss.', run: () => runWith({ refreshAhead: true, jitter: true }) },
    { id: 'slow-db', label: 'Stampede against a slow DB', tag: 'failure', note: 'Slower loads keep keys missing for longer, so the herd is bigger: the stampede feeds itself.', run: () => runWith({ load: 6, rate: 250 }) },
  ];

  return (
    <Playground
      id="cache"
      title="Cache stampede lab"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'hit ratio', value: `${fmt(hitRatio, 1)}%`, tone: hitRatio > 97 ? 'ok' : hitRatio > 90 ? 'warn' : 'bad' },
        { label: 'DB queries now', value: now, tone: now > c.dbCap ? 'bad' : now > c.dbCap / 2 ? 'warn' : 'ok' },
        { label: 'peak DB queries', value: s.peak, tone: s.peak > c.dbCap ? 'bad' : 'ok' },
        { label: 'overloaded ticks', value: s.overload, tone: s.overload ? 'bad' : 'ok' },
        { label: 'coalesced waits', value: fmt(s.coalesced) },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>Redis keys (bar = remaining TTL)</span>
              <span>Zipf traffic: product:100 is the hottest</span>
            </div>
            <div className="vz-grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
              {s.keys.map((k) => {
                const left = Math.max(0, k.expires - s.tick);
                const loading = k.loadingUntil >= 0;
                const expired = left === 0 && !loading;
                return (
                  <div key={k.name} className={`vz-stage ${loading ? 'warn' : expired ? 'bad' : 'ok'}`} style={{ minWidth: 0, padding: '6px 8px' }}>
                    <b className="vz-mono" style={{ fontSize: '0.72rem' }}>
                      {k.name}
                    </b>
                    <div className="vz-bar" style={{ height: 8, marginTop: 4 }}>
                      <span style={{ width: `${Math.min(100, (left / (c.ttl * 1.5)) * 100)}%`, background: loading ? '#f5a524' : '#6db33f' }} />
                    </div>
                    <small>{loading ? 'loading from DB…' : expired ? 'EXPIRED' : `ttl ${left}`}</small>
                  </div>
                );
              })}
            </div>
          </div>
          <Spark label={`DB queries per tick (dashed = capacity ${c.dbCap})`} data={s.dbHist} threshold={c.dbCap} color={(v) => (v > c.dbCap ? '#e5484d' : '#3e9bff')} />
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Cache-aside policy">
            <Slider label="TTL" value={c.ttl} min={5} max={40} unit=" ticks" onChange={(v) => setCfg({ ttl: v })} />
            <Toggle label="single-flight per key (sync = true / lock)" checked={c.singleFlight} onChange={(v) => setCfg({ singleFlight: v })} />
            <Toggle label="TTL jitter (+0–50%)" checked={c.jitter} onChange={(v) => setCfg({ jitter: v })} />
            <Toggle label="refresh-ahead" checked={c.refreshAhead} onChange={(v) => setCfg({ refreshAhead: v })} />
          </Group>
          <Group title="Load">
            <Slider label="requests" value={c.rate} min={20} max={400} step={10} unit="/tick" onChange={(v) => setCfg({ rate: v })} />
            <Slider label="DB load time" value={c.load} min={1} max={8} unit=" ticks" onChange={(v) => setCfg({ load: v })} />
            <Btn kind="danger" onClick={() => setState((x) => addLog({ ...x, keys: x.keys.map((k) => ({ ...k, expires: x.tick })) }, 'warn', 'FLUSHALL / cold deploy: every key expired at once'))}>
              🧹 Flush cache
            </Btn>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
