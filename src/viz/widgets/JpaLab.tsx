import { Group, Playground, Row, Seg, Slider, Toggle, fmt, useSim, type LogEntry, type Scenario, type SimBase } from '../kit';

type Strategy = 'lazy' | 'joinFetch' | 'batch' | 'projection';
interface Cfg {
  strategy: Strategy;
  orders: number;
  lines: number;
  paginate: boolean;
  eagerCustomer: boolean;
}
interface S extends SimBase {
  cfg: Cfg;
  shown: number;
}
const DEF: Cfg = { strategy: 'lazy', orders: 100, lines: 4, paginate: false, eagerCustomer: false };
const PAGE = 20;
const CUSTOMERS = 30;

interface Plan {
  sql: string[];
  queries: number;
  rows: number;
  entities: number;
  ms: number;
  warn?: string;
}

function plan(c: Cfg, strategy: Strategy = c.strategy): Plan {
  const n = c.paginate ? Math.min(PAGE, c.orders) : c.orders;
  const sql: string[] = [];
  let rows = 0;
  let entities = 0;
  let warn: string | undefined;
  const cust = c.eagerCustomer && strategy !== 'projection' ? Math.min(n, CUSTOMERS) : 0;
  const custSql = () => {
    for (let i = 0; i < cust; i++) sql.push(`select c.* from customer c where c.id = ${101 + i}   -- EAGER @ManyToOne`);
    rows += cust;
    entities += cust;
  };
  const limit = c.paginate ? ` limit ${PAGE}` : '';
  switch (strategy) {
    case 'lazy':
      sql.push(`select o.* from orders o order by o.created_at desc${limit}`);
      rows += n;
      entities += n;
      custSql();
      for (let i = 0; i < n; i++) sql.push(`select l.* from order_line l where l.order_id = ${1000 + i}`);
      rows += n * c.lines;
      entities += n * c.lines;
      break;
    case 'joinFetch': {
      const fetched = c.paginate ? c.orders : n; // in-memory pagination loads everything
      sql.push(`select o.*, l.* from orders o join order_line l on l.order_id = o.id order by o.created_at desc${c.paginate ? '   -- no LIMIT!' : ''}`);
      rows += fetched * c.lines;
      entities += fetched + fetched * c.lines;
      if (c.paginate) warn = `HHH90003004: firstResult/maxResults specified with collection fetch; applying in memory! Loaded ${fmt(c.orders * c.lines)} rows to show ${PAGE} orders.`;
      if (cust) {
        sql.push(`select c.* from customer c where c.id in (…)   -- still extra round trip(s) for EAGER`);
        rows += cust;
        entities += cust;
      }
      break;
    }
    case 'batch':
      sql.push(`select o.* from orders o order by o.created_at desc${limit}`);
      rows += n;
      entities += n;
      for (let i = 0; i < n; i += 50) sql.push(`select l.* from order_line l where l.order_id in (${Math.min(50, n - i)} ids)   -- default_batch_fetch_size=50`);
      rows += n * c.lines;
      entities += n * c.lines;
      if (cust) {
        sql.push(`select c.* from customer c where c.id in (${cust} ids)`);
        rows += cust;
        entities += cust;
      }
      break;
    case 'projection':
      sql.push(`select new OrderSummary(o.id, o.createdAt, count(l), sum(l.price)) from Order o join o.lines l group by o.id${limit}`);
      rows += n;
      break;
  }
  const queries = sql.length;
  const ms = queries * 0.8 + rows * 0.012 + entities * 0.004;
  return { sql, queries, rows, entities, ms, warn };
}

export default function JpaLab() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, shown: 0 }),
    (s) => {
      const p = plan(s.cfg);
      return s.shown >= p.sql.length ? s : { ...s, tick: s.tick + 1, shown: Math.min(p.sql.length, s.shown + Math.max(1, Math.ceil(p.sql.length / 40))) };
    },
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const p = plan(c);
  const setCfg = (x: Partial<Cfg>) => setState((st) => ({ ...st, cfg: { ...st.cfg, ...x }, shown: 0, tick: 0 }));
  const play = (x: Partial<Cfg>) => {
    sim.reset({ tick: 0, log: [], cfg: { ...DEF, ...x }, shown: 0 });
    setTimeout(() => {
      sim.setSpeed(8);
      sim.setRunning(true);
    }, 50);
  };
  const strategies: Strategy[] = ['lazy', 'joinFetch', 'batch', 'projection'];
  const labels: Record<Strategy, string> = { lazy: 'lazy loop (N+1)', joinFetch: 'join fetch / @EntityGraph', batch: '@BatchSize(50)', projection: 'DTO projection' };
  const all = strategies.map((k) => ({ k, p: plan(c, k) }));
  const maxMs = Math.max(...all.map((a) => a.p.ms));

  const log: LogEntry[] = [];
  if (p.warn) log.push({ t: 0, level: 'err', text: p.warn });
  if (c.strategy === 'lazy' && p.queries > 10) log.push({ t: 0, level: 'warn', text: `N+1: 1 query for orders + ${p.queries - 1 - (c.eagerCustomer ? Math.min(c.paginate ? PAGE : c.orders, CUSTOMERS) : 0)} lazy loads, one per order, triggered by order.getLines()` });
  if (c.eagerCustomer && c.strategy !== 'projection') log.push({ t: 0, level: 'warn', text: '@ManyToOne is EAGER by default: JPQL queries can’t join it implicitly, so Hibernate issues secondary selects. Mark it LAZY.' });
  log.push({ t: 0, level: p.queries <= 3 && !p.warn ? 'ok' : 'info', text: `${p.queries} statement(s), ${fmt(p.rows)} rows, ${fmt(p.entities)} managed entities, ~${fmt(p.ms, 1)} ms DB time` });

  const scenarios: Scenario[] = [
    { id: 'n1', label: 'Loop over orders, call getLines()', tag: 'failure', note: '1 query for the orders, then one more per order when the lazy collection is touched. Fine with 3 rows in dev; 501 queries in prod.', run: () => play({ strategy: 'lazy' }) },
    { id: 'eager', label: 'Plus the default EAGER @ManyToOne', tag: 'failure', note: 'Each distinct customer is another select. EAGER doesn’t mean “joined”.', run: () => play({ strategy: 'lazy', eagerCustomer: true }) },
    { id: 'join', label: 'Fix with join fetch', tag: 'fix', note: 'One statement, but each order is repeated per line (row multiplication). Great for a bounded result set.', run: () => play({ strategy: 'joinFetch' }) },
    { id: 'join-page', label: 'Join fetch + pagination', tag: 'gotcha', note: 'LIMIT can’t be applied to multiplied rows, so Hibernate fetches everything and pages in memory. A memory bomb on big tables.', run: () => play({ strategy: 'joinFetch', paginate: true, orders: 5000 }) },
    { id: 'batch', label: 'Batch fetching (default_batch_fetch_size)', tag: 'fix', note: 'Lazy loads are grouped into IN (…) queries: N+1 becomes 1 + N/50. Pagination keeps working. A great global default.', run: () => play({ strategy: 'batch', paginate: true, orders: 5000 }) },
    { id: 'dto', label: 'Read model: DTO projection', tag: 'fix', note: 'Select exactly what the screen needs: no entities, no dirty checking, aggregation done by the database.', run: () => play({ strategy: 'projection', paginate: true, orders: 5000 }) },
  ];

  return (
    <Playground
      id="jpa"
      title="N+1 query lab"
      sim={{ ...sim, tick: s.shown, tickLabel: 'statements' }}
      metrics={[
        { label: 'SQL statements', value: p.queries, tone: p.queries > 20 ? 'bad' : p.queries > 3 ? 'warn' : 'ok' },
        { label: 'rows fetched', value: fmt(p.rows), tone: p.warn ? 'bad' : '' },
        { label: 'managed entities', value: fmt(p.entities), tone: p.entities > 5000 ? 'warn' : '' },
        { label: 'est. DB time', value: `${fmt(p.ms, 1)} ms`, tone: p.ms > 100 ? 'bad' : p.ms > 20 ? 'warn' : 'ok' },
        { label: 'orders shown', value: c.paginate ? Math.min(PAGE, c.orders) : c.orders },
      ]}
      stage={
        <>
          <div className="vz-box">
            <div className="vz-box-title">
              <span>spring.jpa.show-sql — Hibernate statements</span>
              <span>
                {s.shown}/{p.sql.length}
              </span>
            </div>
            <pre tabIndex={0} className="vz-code" style={{ maxHeight: 230, overflowY: 'auto', fontSize: '0.68rem', whiteSpace: 'pre-wrap' }}>
              {p.sql.slice(0, Math.min(s.shown, 14)).map((q, i) => (
                <span key={i} className={i === 0 ? '' : c.strategy === 'lazy' ? 'hl-bad' : ''}>
                  {`Hibernate: ${q}\n`}
                </span>
              ))}
              {s.shown > 14 && <span className="hl-bad">{`… ${s.shown - 14} more statements\n`}</span>}
              {s.shown === 0 && <span className="dim">Press ▶ Run to execute the repository call.</span>}
            </pre>
          </div>
          <div className="vz-box">
            <div className="vz-box-title">Same use case, every strategy</div>
            {all.map(({ k, p: q }) => (
              <div key={k} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 170px) 1fr auto', gap: 8, alignItems: 'center', marginBottom: 6, fontWeight: k === c.strategy ? 700 : 400 }}>
                <span style={{ fontSize: '0.8rem' }}>{labels[k]}</span>
                <div className="vz-bar" style={{ height: 16 }}>
                  <span style={{ width: `${Math.max(1, (q.ms / maxMs) * 100)}%`, background: q.warn ? '#e5484d' : q.queries > 10 ? '#f5a524' : '#6db33f' }} />
                </div>
                <span className="vz-mono" style={{ fontSize: '0.72rem' }}>
                  {q.queries} q · {fmt(q.ms, 0)} ms
                </span>
              </div>
            ))}
          </div>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Fetch strategy">
            <Row label="">
              <Seg value={c.strategy} options={strategies} labels={{ lazy: 'lazy', joinFetch: 'join fetch', batch: '@BatchSize', projection: 'DTO' }} onChange={(v) => setCfg({ strategy: v })} />
            </Row>
            <Toggle label="customer is @ManyToOne (default EAGER)" checked={c.eagerCustomer} onChange={(v) => setCfg({ eagerCustomer: v })} />
            <Toggle label={`paginate (page size ${PAGE})`} checked={c.paginate} onChange={(v) => setCfg({ paginate: v })} />
          </Group>
          <Group title="Data">
            <Slider label="orders in table" value={c.orders} min={10} max={5000} step={10} onChange={(v) => setCfg({ orders: v })} />
            <Slider label="lines per order" value={c.lines} min={1} max={20} onChange={(v) => setCfg({ lines: v })} />
          </Group>
        </>
      }
      log={log}
    />
  );
}
