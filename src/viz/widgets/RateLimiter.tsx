import { Btn, Group, Playground, Row, Seg, Slider, addLog, rand, useSim, type Scenario, type SimBase } from '../kit';

type Algo = 'fixed' | 'sliding' | 'bucket';
type Traffic = 'steady' | 'bursty' | 'boundary';
interface Cfg {
  algo: Algo;
  traffic: Traffic;
  limit: number; // per window
  window: number; // ticks
  rate: number; // steady arrivals per tick
  failOpen: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  tokens: number;
  count: number;
  windowStart: number;
  log2: number[]; // allowed timestamps (sliding)
  allowed: number[];
  rejected: number[];
  totalA: number;
  totalR: number;
  peak: number;
  redisDown: number;
}
const DEF: Cfg = { algo: 'fixed', traffic: 'boundary', limit: 20, window: 10, rate: 2, failOpen: true };
const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, tokens: cfg.limit, count: 0, windowStart: 0, log2: [], allowed: [], rejected: [], totalA: 0, totalR: 0, peak: 0, redisDown: 0 });

function arrivals(c: Cfg, t: number): number {
  if (c.traffic === 'steady') return c.rate;
  if (c.traffic === 'bursty') return Math.random() < 0.15 ? 10 + rand(15) : rand(3);
  // boundary attack: a full limit just before and just after each window boundary
  const pos = t % c.window;
  if (pos === c.window - 1) return c.limit;
  if (pos === 0 && t > 0) return c.limit;
  return Math.random() < 0.3 ? 1 : 0;
}

function step(s0: S): S {
  let s: S = { ...s0, tick: s0.tick + 1 };
  const c = s.cfg;
  const t = s.tick;
  const a = arrivals(c, t);
  let ok = 0;
  if (s.redisDown > 0) {
    s.redisDown -= 1;
    ok = c.failOpen ? a : 0;
    if (s.redisDown === 0) s = addLog(s, 'ok', 'Redis reachable again');
  } else if (c.algo === 'fixed') {
    const ws = Math.floor(t / c.window) * c.window;
    if (ws !== s.windowStart) {
      s.windowStart = ws;
      s.count = 0;
    }
    ok = Math.max(0, Math.min(a, c.limit - s.count));
    s.count += ok;
  } else if (c.algo === 'sliding') {
    s.log2 = s.log2.filter((x) => x > t - c.window);
    ok = Math.max(0, Math.min(a, c.limit - s.log2.length));
    s.log2 = [...s.log2, ...Array(ok).fill(t)];
  } else {
    s.tokens = Math.min(c.limit, s.tokens + c.limit / c.window);
    ok = Math.min(a, Math.floor(s.tokens));
    s.tokens -= ok;
  }
  const rej = a - ok;
  s.allowed = [...s.allowed, ok].slice(-60);
  s.rejected = [...s.rejected, rej].slice(-60);
  s.totalA += ok;
  s.totalR += rej;
  const lastW = s.allowed.slice(-c.window).reduce((x, y) => x + y, 0);
  if (lastW > s.peak) {
    s.peak = lastW;
    if (lastW > c.limit) s = addLog(s, 'err', `${lastW} requests allowed within ${c.window} consecutive ticks — ${(lastW / c.limit).toFixed(1)}× the advertised limit (window boundary effect)`);
  }
  return s;
}

export default function RateLimiter() {
  const sim = useSim(() => init(), step);
  const { state: s, setState } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(init({ ...c, ...p }));
    if (run) setTimeout(() => sim.setRunning(true), 50);
  };
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p } }));
  const maxBar = Math.max(c.limit, ...s.allowed.map((v, i) => v + s.rejected[i]));
  const firstTick = s.tick - s.allowed.length + 1;

  const scenarios: Scenario[] = [
    { id: 'fixed-boundary', label: 'Fixed window vs. a boundary burst', tag: 'algorithms', note: 'A client sends the full limit at the end of one window and again at the start of the next: 2× the limit in a few ticks, all allowed.', run: () => restart({ ...DEF, algo: 'fixed' }) },
    { id: 'sliding', label: 'Sliding window log', tag: 'algorithms', note: 'Counting requests in the trailing window makes the limit exact: the second burst is rejected. Cost: one timestamp per request (Redis sorted set).', run: () => restart({ ...DEF, algo: 'sliding' }) },
    { id: 'bucket', label: 'Token bucket with bursty traffic', tag: 'algorithms', note: 'Bursts are allowed up to the bucket size, then traffic is shaped to the refill rate. What most public APIs use (Bucket4j, Gateway).', run: () => restart({ ...DEF, algo: 'bucket', traffic: 'bursty' }) },
    { id: 'steady', label: 'Steady traffic under the limit', tag: 'basics', note: 'All three algorithms behave the same when traffic is smooth; the differences only show at the edges.', run: () => restart({ ...DEF, algo: 'fixed', traffic: 'steady', rate: 2 }) },
    {
      id: 'redis-down',
      label: 'Redis outage: fail open vs closed',
      tag: 'failure',
      note: 'Fail-open keeps the API up but unprotected; fail-closed protects downstreams but turns a Redis blip into a full outage. Usually: fail open with a local per-pod fallback limit.',
      run: () => {
        restart({ ...DEF, algo: 'bucket', traffic: 'bursty' });
        setTimeout(() => setState((x) => addLog({ ...x, redisDown: 12 }, 'err', `Redis unreachable for 12 ticks → ${x.cfg.failOpen ? 'FAIL OPEN: everything allowed' : 'FAIL CLOSED: everything rejected'}`)), 1500);
      },
    },
  ];

  return (
    <Playground
      id="ratelimiter"
      title="Rate limiter"
      sim={{ ...sim, tick: s.tick }}
      metrics={[
        { label: 'limit', value: `${c.limit} / ${c.window} ticks` },
        { label: 'allowed', value: s.totalA },
        { label: 'rejected (429)', value: s.totalR, tone: s.totalR ? 'warn' : '' },
        { label: `max in any ${c.window} ticks`, value: s.peak, tone: s.peak > c.limit ? 'bad' : 'ok' },
        { label: c.algo === 'bucket' ? 'tokens' : c.algo === 'fixed' ? 'window count' : 'log size', value: c.algo === 'bucket' ? Math.floor(s.tokens) : c.algo === 'fixed' ? s.count : s.log2.length },
        { label: 'redis', value: s.redisDown ? `down (${s.redisDown})` : 'up', tone: s.redisDown ? 'bad' : 'ok' },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>requests per tick: allowed vs 429</span>
              <span>{c.algo === 'fixed' ? 'dashed = window boundary' : c.algo === 'sliding' ? 'trailing window' : 'bucket refills continuously'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 140, borderBottom: '1px solid var(--border)' }}>
              {s.allowed.map((v, i) => {
                const r = s.rejected[i];
                const tk = firstTick + i;
                const boundary = c.algo === 'fixed' && tk % c.window === 0;
                return (
                  <div key={tk} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%', borderLeft: boundary ? '1px dashed var(--pg-info)' : undefined, minWidth: 0 }}>
                    <span style={{ height: `${(r / maxBar) * 100}%`, background: '#e5484d', borderRadius: '2px 2px 0 0' }} />
                    <span style={{ height: `${(v / maxBar) * 100}%`, background: '#6db33f' }} />
                  </div>
                );
              })}
            </div>
            <div className="vz-legend" style={{ marginTop: 6 }}>
              <span>
                <i style={{ background: '#6db33f' }} />
                allowed
              </span>
              <span>
                <i style={{ background: '#e5484d' }} />
                rejected 429 + Retry-After
              </span>
            </div>
          </div>
          {c.algo === 'bucket' && (
            <div className="vz-box">
              <div className="vz-box-title">
                <span>token bucket</span>
                <span>
                  {Math.floor(s.tokens)}/{c.limit} · +{(c.limit / c.window).toFixed(1)}/tick
                </span>
              </div>
              <div className="vz-bar">
                <span style={{ width: `${(s.tokens / c.limit) * 100}%`, background: '#f89820' }} />
              </div>
            </div>
          )}
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Algorithm">
            <Row label="">
              <Seg value={c.algo} options={['fixed', 'sliding', 'bucket'] as const} labels={{ fixed: 'fixed window', sliding: 'sliding log', bucket: 'token bucket' }} onChange={(v) => restart({ algo: v }, false)} />
            </Row>
            <Slider label="limit per window / bucket size" value={c.limit} min={5} max={50} onChange={(v) => restart({ limit: v }, false)} />
            <Slider label="window" value={c.window} min={4} max={20} unit=" ticks" onChange={(v) => restart({ window: v }, false)} />
          </Group>
          <Group title="Traffic">
            <Row label="">
              <Seg value={c.traffic} options={['steady', 'bursty', 'boundary'] as const} labels={{ steady: 'steady', bursty: 'bursty', boundary: 'boundary attack' }} onChange={(v) => setCfg({ traffic: v })} />
            </Row>
            {c.traffic === 'steady' && <Slider label="rate" value={c.rate} min={1} max={8} unit="/tick" onChange={(v) => setCfg({ rate: v })} />}
          </Group>
          <Group title="Redis failure policy">
            <Row label="when Redis is down">
              <Seg value={c.failOpen ? 'open' : 'closed'} options={['open', 'closed'] as const} labels={{ open: 'fail open', closed: 'fail closed' }} onChange={(v) => setCfg({ failOpen: v === 'open' })} />
            </Row>
            <Btn kind="danger" onClick={() => setState((x) => addLog({ ...x, redisDown: 12 }, 'err', `Redis unreachable for 12 ticks → ${x.cfg.failOpen ? 'FAIL OPEN' : 'FAIL CLOSED'}`))}>
              💥 Redis outage
            </Btn>
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
