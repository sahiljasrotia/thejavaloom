import { Group, Playground, Row, Seg, Slider, Toggle, fmt, useSim, type LogEntry, type Scenario, type SimBase } from '../kit';

type Mode = 'sequential' | 'parallel';
interface Call {
  name: string;
  required: boolean;
  latency: number;
  fails: boolean;
  fallback: boolean; // completeOnTimeout / exceptionally
  timeout: number;
}
interface Cfg {
  mode: Mode;
  budget: number;
  calls: Call[];
}
interface S extends SimBase {
  cfg: Cfg;
  ms: number;
}

const DEF: Cfg = {
  mode: 'parallel',
  budget: 800,
  calls: [
    { name: 'catalog.get(id)', required: true, latency: 180, fails: false, fallback: false, timeout: 300 },
    { name: 'pricing.get(id)', required: false, latency: 220, fails: false, fallback: true, timeout: 250 },
    { name: 'reviews.top(id)', required: false, latency: 260, fails: false, fallback: true, timeout: 300 },
  ],
};

interface Bar {
  call: Call;
  start: number;
  end: number; // when the future completes (value / fallback / error)
  realEnd: number; // when the underlying work actually finishes
  outcome: 'ok' | 'fallback-timeout' | 'fallback-error' | 'error';
}

function plan(c: Cfg) {
  const bars: Bar[] = [];
  let t = 0;
  for (const call of c.calls) {
    const start = c.mode === 'parallel' ? 5 : t;
    let end = start + call.latency;
    let outcome: Bar['outcome'] = call.fails ? 'error' : 'ok';
    if (!call.required && call.fallback) {
      if (call.fails) outcome = 'fallback-error';
      else if (call.latency > call.timeout) {
        end = start + call.timeout;
        outcome = 'fallback-timeout';
      }
    }
    bars.push({ call, start, end, realEnd: start + call.latency, outcome });
    t = end;
    if (c.mode === 'sequential' && outcome === 'error') break; // the exception stops the method
  }
  const allDone = Math.max(...bars.map((b) => b.end));
  const failed = bars.find((b) => b.outcome === 'error');
  let status: '200' | 'degraded' | '500' | '504' = failed ? '500' : bars.some((b) => b.outcome.startsWith('fallback')) ? 'degraded' : '200';
  let ready = allDone;
  if (allDone > c.budget) {
    status = '504';
    ready = c.budget;
  }
  const wasted = bars.reduce((a, b) => a + Math.max(0, b.realEnd - Math.max(b.end, status === '504' ? c.budget : 0)), 0);
  return { bars, ready, status, failed, wasted, end: Math.max(...bars.map((b) => b.realEnd), c.budget) };
}

export default function FanOut() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, ms: 0 }),
    (s) => {
      const p = plan(s.cfg);
      if (s.ms >= p.end) return s;
      return { ...s, tick: s.tick + 1, ms: Math.min(p.end, s.ms + 25) };
    },
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const p = plan(c);
  const setCfg = (cfg: Cfg) => setState((x) => ({ ...x, cfg, ms: 0, tick: 0 }));
  const setCall = (i: number, patch: Partial<Call>) => setCfg({ ...c, calls: c.calls.map((k, j) => (j === i ? { ...k, ...patch } : k)) });
  const play = (cfg: Cfg) => {
    sim.reset({ tick: 0, log: [], cfg, ms: 0 });
    setTimeout(() => {
      sim.setSpeed(6);
      sim.setRunning(true);
    }, 50);
  };
  const scale = p.end * 1.05;
  const done = s.ms >= p.ready;

  const log: LogEntry[] = [];
  if (done) {
    for (const b of p.bars) {
      if (b.outcome === 'fallback-timeout') log.push({ t: b.end, level: 'warn', text: `${b.call.name}: completeOnTimeout fired at ${b.call.timeout} ms → fallback value. The call itself keeps running until ${b.realEnd} ms (cancel() does not interrupt).` });
      if (b.outcome === 'fallback-error') log.push({ t: b.end, level: 'warn', text: `${b.call.name}: failed → exceptionally(ex -> fallback). Page degrades gracefully.` });
      if (b.outcome === 'error') log.push({ t: b.end, level: 'err', text: `${b.call.name}: failed and it is required → CompletionException propagates.` });
    }
    if (p.failed && c.mode === 'parallel' && p.bars.some((b) => b.end > p.failed!.end))
      log.push({ t: p.ready, level: 'info', text: 'allOf() waited for the slower futures even though one already failed. StructuredTaskScope (fail-fast) would cancel siblings.' });
    if (p.status === '504') log.push({ t: c.budget, level: 'err', text: `orTimeout(${c.budget} ms) → TimeoutException: the page budget was exceeded.` });
    else
      log.push({
        t: p.ready,
        level: p.status === '200' ? 'ok' : p.status === 'degraded' ? 'warn' : 'err',
        text: `Response ${p.status === 'degraded' ? '200 (degraded)' : p.status} after ${fmt(p.ready)} ms${c.mode === 'sequential' ? ' — latency is the SUM of calls' : ' — latency is the MAX of calls'}`,
      });
  }

  const scenarios: Scenario[] = [
    { id: 'seq', label: 'Sequential blocking calls', tag: 'basics', note: 'Each call waits for the previous one: latency = sum of all calls.', run: () => play({ ...DEF, mode: 'sequential' }) },
    { id: 'par', label: 'Fan out with supplyAsync + allOf', tag: 'basics', note: 'Independent calls run concurrently on your I/O executor: latency = slowest call.', run: () => play(DEF) },
    {
      id: 'slow-pricing',
      label: 'Pricing slows to 1.2 s',
      tag: 'failure',
      note: 'completeOnTimeout(Price.unavailable(), 250ms) keeps the page fast. The hatched bar is work still burning a thread in the background.',
      run: () => play({ ...DEF, calls: DEF.calls.map((k) => (k.name.startsWith('pricing') ? { ...k, latency: 1200 } : k)) }),
    },
    {
      id: 'no-fallback',
      label: 'Same, without a fallback',
      tag: 'failure',
      note: 'One slow optional dependency now blows the whole page budget → 504.',
      run: () => play({ ...DEF, calls: DEF.calls.map((k) => (k.name.startsWith('pricing') ? { ...k, latency: 1200, fallback: false } : k)) }),
    },
    {
      id: 'reviews-down',
      label: 'Reviews service throws',
      tag: 'failure',
      note: 'exceptionally(ex -> List.of()) turns a failure in an optional enrichment into an empty section, not an error page.',
      run: () => play({ ...DEF, calls: DEF.calls.map((k) => (k.name.startsWith('reviews') ? { ...k, fails: true } : k)) }),
    },
    {
      id: 'catalog-down',
      label: 'Catalog (required) fails',
      tag: 'failure',
      note: 'The mandatory part failing fails the response. Note allOf still waits for the others.',
      run: () => play({ ...DEF, calls: DEF.calls.map((k) => (k.required ? { ...k, fails: true, latency: 60 } : k)) }),
    },
  ];

  return (
    <Playground
      id="fanout"
      title="CompletableFuture fan-out"
      sim={{ ...sim, tick: s.ms, tickLabel: 'ms' }}
      metrics={[
        { label: 'page latency', value: `${fmt(p.ready)} ms`, tone: p.ready > 500 ? 'warn' : 'ok' },
        { label: 'response', value: p.status === 'degraded' ? '200*' : p.status, tone: p.status === '200' ? 'ok' : p.status === 'degraded' ? 'warn' : 'bad' },
        { label: 'degraded parts', value: p.bars.filter((b) => b.outcome.startsWith('fallback')).length },
        { label: 'wasted thread-ms', value: fmt(p.wasted), tone: p.wasted > 300 ? 'warn' : '' },
        { label: 'budget', value: `${c.budget} ms` },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>Timeline · {c.mode === 'parallel' ? 'supplyAsync(..., ioExecutor) × 3 → allOf' : 'call(); call(); call();'}</span>
            <span>{fmt(s.ms)} ms</span>
          </div>
          <div style={{ position: 'relative', paddingTop: 4 }}>
            {p.bars.map((b) => {
              const shownEnd = Math.min(s.ms, b.end);
              const shownReal = Math.min(s.ms, b.realEnd);
              const color = b.outcome === 'ok' ? 'var(--pg-ok)' : b.outcome === 'error' ? 'var(--pg-bad)' : 'var(--pg-warn)';
              return (
                <div key={b.call.name} style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <span className="vz-mono" style={{ fontSize: '0.72rem' }}>
                    {b.call.name}
                    {b.call.required ? ' *' : ''}
                  </span>
                  <div style={{ position: 'relative', height: 24, background: 'var(--bg-soft)', borderRadius: 6, border: '1px solid var(--border)' }}>
                    {shownReal > b.end && (
                      <span
                        title="still running in the background"
                        style={{
                          position: 'absolute',
                          left: `${(b.end / scale) * 100}%`,
                          width: `${((shownReal - b.end) / scale) * 100}%`,
                          top: 3,
                          bottom: 3,
                          borderRadius: 4,
                          background: 'repeating-linear-gradient(45deg, transparent, transparent 4px, color-mix(in srgb, var(--pg-warn) 45%, transparent) 4px, color-mix(in srgb, var(--pg-warn) 45%, transparent) 8px)',
                        }}
                      />
                    )}
                    {shownEnd > b.start && (
                      <span
                        style={{
                          position: 'absolute',
                          left: `${(b.start / scale) * 100}%`,
                          width: `${((shownEnd - b.start) / scale) * 100}%`,
                          top: 3,
                          bottom: 3,
                          borderRadius: 4,
                          background: s.ms >= b.end ? color : 'var(--pg-info)',
                          opacity: s.ms >= b.end ? 0.9 : 0.6,
                        }}
                      />
                    )}
                    {s.ms >= b.end && (
                      <span style={{ position: 'absolute', left: `calc(${(b.end / scale) * 100}% + 4px)`, top: 3, fontSize: 10, whiteSpace: 'nowrap' }}>
                        {b.outcome === 'ok' ? '✓' : b.outcome === 'error' ? '✗ error' : b.outcome === 'fallback-timeout' ? '⏱ fallback' : '↩ fallback'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 8 }}>
              <span />
              <div style={{ position: 'relative', height: 18 }}>
                <span style={{ position: 'absolute', left: `${(c.budget / scale) * 100}%`, top: -110, bottom: 0, borderLeft: '2px dashed var(--pg-bad)' }} />
                <span style={{ position: 'absolute', left: `calc(${(c.budget / scale) * 100}% - 4px)`, transform: 'translateX(-100%)', top: 0, fontSize: 10, color: 'var(--pg-bad)', whiteSpace: 'nowrap' }}>
                  orTimeout {c.budget} ms
                </span>
                <span style={{ position: 'absolute', left: `${(Math.min(s.ms, p.end) / scale) * 100}%`, top: -110, bottom: 0, borderLeft: '2px solid var(--pg-info)' }} />
              </div>
            </div>
          </div>
          <div className="vz-legend">
            <span>
              <i style={{ background: 'var(--pg-ok)' }} />
              value
            </span>
            <span>
              <i style={{ background: 'var(--pg-warn)' }} />
              fallback used
            </span>
            <span>
              <i style={{ background: 'var(--pg-bad)' }} />
              exception
            </span>
            <span>
              <i style={{ background: 'repeating-linear-gradient(45deg, #f5a524, #f5a524 2px, transparent 2px, transparent 4px)' }} />
              orphaned work (thread still busy)
            </span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Composition">
            <Row label="mode">
              <Seg value={c.mode} options={['sequential', 'parallel'] as const} onChange={(v) => setCfg({ ...c, mode: v })} />
            </Row>
            <Slider label="orTimeout (page budget)" value={c.budget} min={200} max={2000} step={50} unit=" ms" onChange={(v) => setCfg({ ...c, budget: v })} />
          </Group>
          {c.calls.map((k, i) => (
            <Group key={k.name} title={`${k.name}${k.required ? ' (required)' : ' (optional)'}`}>
              <Slider label="latency" value={k.latency} min={20} max={1500} step={20} unit=" ms" onChange={(v) => setCall(i, { latency: v })} />
              <Toggle label="throws an exception" checked={k.fails} onChange={(v) => setCall(i, { fails: v })} />
              {!k.required && (
                <>
                  <Toggle label="fallback (completeOnTimeout + exceptionally)" checked={k.fallback} onChange={(v) => setCall(i, { fallback: v })} />
                  {k.fallback && <Slider label="per-call timeout" value={k.timeout} min={50} max={1000} step={25} unit=" ms" onChange={(v) => setCall(i, { timeout: v })} />}
                </>
              )}
            </Group>
          ))}
        </>
      }
      log={done ? log : []}
    />
  );
}
