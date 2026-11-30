import { Group, Playground, Row, Seg, Toggle, fmt, useSim, type LogEntry, type Scenario, type SimBase } from '../kit';

type Kind = 'unit' | 'web' | 'jpa' | 'boot';
interface TestClass {
  name: string;
  kind: Kind;
  mocks: string; // distinct @MockitoBean set
  controllerOnly?: boolean; // a @SpringBootTest that only exercises one controller
  dirties?: boolean;
  tests: number;
}
const CLASSES: TestClass[] = [
  { name: 'PricingServiceTest', kind: 'unit', mocks: '', tests: 40 },
  { name: 'MoneyTest', kind: 'unit', mocks: '', tests: 25 },
  { name: 'OrderControllerIT', kind: 'boot', mocks: 'PaymentClient', controllerOnly: true, tests: 12 },
  { name: 'CustomerControllerIT', kind: 'boot', mocks: 'CrmClient', controllerOnly: true, tests: 10 },
  { name: 'OrderRepositoryTest', kind: 'jpa', mocks: '', tests: 15 },
  { name: 'CheckoutFlowIT', kind: 'boot', mocks: 'PaymentClient,CrmClient', tests: 6, dirties: true },
  { name: 'RefundFlowIT', kind: 'boot', mocks: 'PaymentClient', tests: 5 },
  { name: 'InventoryControllerIT', kind: 'boot', mocks: 'WarehouseClient', controllerOnly: true, tests: 8 },
  { name: 'CustomerRepositoryTest', kind: 'jpa', mocks: '', tests: 9 },
  { name: 'ShippingFlowIT', kind: 'boot', mocks: 'CarrierClient', tests: 6, dirties: true },
  { name: 'SecurityRulesTest', kind: 'web', mocks: 'OrderService', tests: 14 },
  { name: 'EventPublishingIT', kind: 'boot', mocks: 'CrmClient', tests: 4, dirties: true },
];
const CTX_COST: Record<Kind, number> = { unit: 0, web: 2.5, jpa: 4, boot: 9 };
const TEST_COST: Record<Kind, number> = { unit: 0.01, web: 0.08, jpa: 0.15, boot: 0.6 };

interface Cfg {
  sharedMocks: boolean;
  noDirties: boolean;
  slices: boolean;
  db: 'perClass' | 'singleton' | 'h2';
}
interface Seg2 {
  cls: TestClass;
  kind: Kind;
  ctx: number;
  db: number;
  run: number;
  newCtx: boolean;
}

function compute(c: Cfg) {
  const seen = new Set<string>();
  let dirtyCounter = 0;
  let dbStarted = false;
  const segs: Seg2[] = [];
  for (const t of CLASSES) {
    const kind: Kind = c.slices && t.controllerOnly ? 'web' : t.kind;
    const mocks = c.sharedMocks && kind !== 'unit' && kind !== 'jpa' ? `ALL-${kind}` : t.mocks;
    const key = `${kind}|${mocks}|${dirtyCounter}`;
    let ctx = 0;
    let newCtx = false;
    if (kind !== 'unit' && !seen.has(key)) {
      seen.add(key);
      ctx = CTX_COST[kind];
      newCtx = true;
    }
    let db = 0;
    if (kind === 'jpa' || kind === 'boot') {
      if (c.db === 'perClass') db = 6;
      else if (c.db === 'singleton' && !dbStarted) {
        db = 6;
        dbStarted = true;
      }
    }
    segs.push({ cls: t, kind, ctx, db, run: t.tests * TEST_COST[kind], newCtx });
    if (t.dirties && !c.noDirties) dirtyCounter += 1;
  }
  const total = segs.reduce((a, s) => a + s.ctx + s.db + s.run, 0);
  const contexts = segs.filter((s) => s.newCtx).length;
  const dbStarts = segs.filter((s) => s.db > 0).length;
  return { segs, total, contexts, dbStarts };
}

interface S extends SimBase {
  cfg: Cfg;
  t: number;
}
const BEFORE: Cfg = { sharedMocks: false, noDirties: false, slices: false, db: 'perClass' };
const AFTER: Cfg = { sharedMocks: true, noDirties: true, slices: true, db: 'singleton' };

export default function TestSuite() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: BEFORE, t: 0 }),
    (s) => {
      const r = compute(s.cfg);
      return s.t >= r.total ? s : { ...s, tick: s.tick + 1, t: Math.min(r.total, s.t + Math.max(1, r.total / 50)) };
    },
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const r = compute(c);
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, t: 0, tick: 0 }));
  const play = (cfg: Cfg) => {
    sim.reset({ tick: 0, log: [], cfg, t: 0 });
    setTimeout(() => {
      sim.setSpeed(8);
      sim.setRunning(true);
    }, 50);
  };
  const scale = Math.max(r.total, compute(BEFORE).total);
  const missed = c.db === 'h2' ? 2 : 0;
  const factor = 20; // the real suite is ~20x this sample

  let acc = 0;
  const log: LogEntry[] = [];
  for (const g of r.segs) {
    if (g.newCtx) log.push({ t: Math.round(acc), level: g.kind === 'boot' ? 'warn' : 'info', text: `${g.cls.name}: new ApplicationContext (${g.kind === 'boot' ? '@SpringBootTest' : g.kind === 'web' ? '@WebMvcTest' : '@DataJpaTest'}${g.cls.mocks && !(c.sharedMocks && g.kind !== 'unit') ? `, @MockitoBean ${g.cls.mocks}` : ''}) +${g.ctx}s` });
    if (g.db) log.push({ t: Math.round(acc), level: 'info', text: `${g.cls.name}: starting PostgreSQL container +${g.db}s` });
    acc += g.ctx + g.db + g.run;
  }
  if (missed) log.unshift({ t: 0, level: 'err', text: 'H2 instead of Postgres: suite is green, but 2 production bugs slip through (JSONB query, ON CONFLICT upsert).' });
  log.reverse();

  const scenarios: Scenario[] = [
    { id: 'before', label: 'The 25-minute suite', tag: 'basics', note: 'Every distinct @MockitoBean set and every @DirtiesContext forces a new context. Each class also starts its own database container.', run: () => play(BEFORE) },
    { id: 'mocks', label: 'Share one mock set in a base class', tag: 'fix', note: 'Same configuration → same context cache key → Spring reuses the context across classes.', run: () => play({ ...BEFORE, sharedMocks: true }) },
    { id: 'slices', label: 'Turn controller-only ITs into @WebMvcTest', tag: 'fix', note: 'A slice starts only the web layer: a fraction of a full @SpringBootTest.', run: () => play({ ...BEFORE, slices: true }) },
    { id: 'containers', label: 'Singleton Testcontainers', tag: 'fix', note: 'Start Postgres once per JVM (static container / @ServiceConnection in a shared config) instead of per class.', run: () => play({ ...BEFORE, db: 'singleton' }) },
    { id: 'all', label: 'All fixes together', tag: 'fix', note: 'Fewer contexts, one container, slices where possible: same coverage, a fraction of the time.', run: () => play(AFTER) },
    { id: 'h2', label: '“Just use H2, it’s faster”', tag: 'gotcha', note: 'Faster, but you are testing a different database. Dialect-specific bugs reach production.', run: () => play({ ...AFTER, db: 'h2' }) },
  ];

  return (
    <Playground
      id="tests"
      title="Test suite lab"
      sim={{ ...sim, tick: Math.round(s.t), tickLabel: 's' }}
      metrics={[
        { label: 'Spring contexts', value: r.contexts, tone: r.contexts > 5 ? 'bad' : r.contexts > 3 ? 'warn' : 'ok' },
        { label: 'DB container starts', value: r.dbStarts, tone: r.dbStarts > 1 ? 'warn' : 'ok' },
        { label: 'sample suite', value: `${fmt(r.total, 0)} s` },
        { label: `full suite (×${factor})`, value: `${fmt((r.total * factor) / 60, 0)} min`, tone: (r.total * factor) / 60 > 15 ? 'bad' : (r.total * factor) / 60 > 7 ? 'warn' : 'ok' },
        { label: 'prod bugs missed', value: missed, tone: missed ? 'bad' : 'ok' },
      ]}
      stage={
        <div className="vz-box">
          <div className="vz-box-title">
            <span>Test execution timeline (one JVM, context cache on)</span>
            <span>{fmt(s.t, 0)} s</span>
          </div>
          {(() => {
            let start = 0;
            return r.segs.map((g) => {
              const st = start;
              start += g.ctx + g.db + g.run;
              const vis = (from: number, len: number) => Math.max(0, Math.min(len, s.t - from));
              return (
                <div key={g.cls.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 190px) 1fr', gap: 8, alignItems: 'center', marginBottom: 3 }}>
                  <span className="vz-mono" style={{ fontSize: '0.68rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {g.cls.name} <span style={{ color: 'var(--text-faint)' }}>{g.kind === 'unit' ? 'unit' : g.kind === 'web' ? '@WebMvc' : g.kind === 'jpa' ? '@DataJpa' : '@SBT'}</span>
                  </span>
                  <div style={{ position: 'relative', height: 14, background: 'var(--bg-soft)', borderRadius: 4 }}>
                    <span style={{ position: 'absolute', left: `${(st / scale) * 100}%`, width: `${(vis(st, g.ctx) / scale) * 100}%`, top: 0, bottom: 0, background: '#f89820', borderRadius: 3 }} />
                    <span style={{ position: 'absolute', left: `${((st + g.ctx) / scale) * 100}%`, width: `${(vis(st + g.ctx, g.db) / scale) * 100}%`, top: 0, bottom: 0, background: '#a35cff' }} />
                    <span style={{ position: 'absolute', left: `${((st + g.ctx + g.db) / scale) * 100}%`, width: `${Math.max(vis(st + g.ctx + g.db, g.run) > 0 ? 0.3 : 0, (vis(st + g.ctx + g.db, g.run) / scale) * 100)}%`, top: 0, bottom: 0, background: '#6db33f' }} />
                  </div>
                </div>
              );
            });
          })()}
          <div className="vz-legend" style={{ marginTop: 8 }}>
            <span>
              <i style={{ background: '#f89820' }} />
              new Spring context
            </span>
            <span>
              <i style={{ background: '#a35cff' }} />
              DB container start
            </span>
            <span>
              <i style={{ background: '#6db33f' }} />
              running tests
            </span>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <Group title="Suite hygiene">
          <Toggle label="shared @MockitoBean set in a base class" checked={c.sharedMocks} onChange={(v) => setCfg({ sharedMocks: v })} />
          <Toggle label="remove @DirtiesContext" checked={c.noDirties} onChange={(v) => setCfg({ noDirties: v })} />
          <Toggle label="controller-only ITs → @WebMvcTest" checked={c.slices} onChange={(v) => setCfg({ slices: v })} />
          <Row label="database">
            <Seg value={c.db} options={['perClass', 'singleton', 'h2'] as const} labels={{ perClass: 'container/class', singleton: 'singleton', h2: 'H2' }} onChange={(v) => setCfg({ db: v })} />
          </Row>
        </Group>
      }
      log={log}
    />
  );
}
