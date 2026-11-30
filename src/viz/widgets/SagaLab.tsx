import { Group, Playground, Row, Seg, Toggle, useSim, type LogEntry, type LogLevel, type Scenario, type SimBase } from '../kit';

type Mode = 'orchestration' | 'choreography';
type Failure = 'none' | 'stock' | 'payment' | 'crash';
type Node = 'order' | 'orch' | 'inventory' | 'payment' | 'kafka';
interface Cfg {
  mode: Mode;
  failure: Failure;
  outbox: boolean;
}
interface States {
  order: string;
  inventory: string;
  payment: string;
  outbox: string;
}
interface StepX {
  from: Node;
  to: Node;
  text: string;
  level: LogLevel;
  kind: 'cmd' | 'evt' | 'local' | 'comp' | 'crash';
  st: States;
}

function script(c: Cfg): { steps: StepX[]; consistent: boolean; summary: string } {
  const steps: StepX[] = [];
  const st: States = { order: '—', inventory: 'available: 3', payment: '—', outbox: c.outbox ? 'empty' : 'n/a' };
  const add = (from: Node, to: Node, text: string, kind: StepX['kind'], level: LogLevel = 'info') => steps.push({ from, to, text, kind, level, st: { ...st } });
  const orch = c.mode === 'orchestration';
  const hub: Node = orch ? 'orch' : 'kafka';

  st.order = 'PENDING';
  if (c.outbox) st.outbox = '1 unsent: OrderCreated';
  add('order', 'order', c.outbox ? 'BEGIN; INSERT order(PENDING); INSERT outbox(OrderCreated); COMMIT' : 'INSERT order(PENDING); COMMIT', 'local');

  if (c.failure === 'crash') {
    add('order', 'order', '💥 process killed right after COMMIT, before kafkaTemplate.send()', 'crash', 'err');
    if (!c.outbox) {
      add('order', 'order', 'restart: nothing remembers the event that was never sent', 'local', 'err');
      return { steps, consistent: false, summary: 'Order stuck in PENDING forever: the dual write lost the event' };
    }
    add('order', 'order', 'restart: outbox relay finds 1 unsent row (SELECT … FOR UPDATE SKIP LOCKED)', 'local', 'warn');
  }
  st.outbox = c.outbox ? 'sent ✓' : st.outbox;
  add('order', hub, orch ? 'OrderCreated → saga orchestrator' : 'publish OrderCreated (key = orderId)', 'evt');

  // reserve stock
  if (orch) add('orch', 'inventory', 'ReserveStock(order 42, 1 × SKU-7)', 'cmd');
  else add('kafka', 'inventory', 'OrderCreated consumed by inventory-svc', 'evt');
  if (c.failure === 'stock') {
    st.inventory = 'available: 0 (no change)';
    add('inventory', hub, 'OutOfStock(order 42)', 'evt', 'warn');
    st.order = 'CANCELLED';
    add(hub, 'order', orch ? 'CancelOrder' : 'OutOfStock consumed by order-svc', orch ? 'cmd' : 'evt', 'warn');
    return { steps, consistent: true, summary: 'Cancelled before any money moved: nothing to compensate' };
  }
  st.inventory = 'available: 2 · reserved: 1';
  add('inventory', hub, 'StockReserved(order 42)', 'evt', 'ok');
  if (c.failure === 'crash' && c.outbox) add('kafka', 'inventory', 'duplicate OrderCreated (relay retried) → dedup by eventId, ignored', 'evt', 'warn');

  // charge
  if (orch) add('orch', 'payment', 'ChargePayment($49)', 'cmd');
  else add('kafka', 'payment', 'StockReserved consumed by payment-svc', 'evt');
  if (c.failure === 'payment') {
    st.payment = 'DECLINED';
    add('payment', hub, 'PaymentDeclined(card expired)', 'evt', 'warn');
    st.inventory = 'available: 3 · reserved: 0';
    add(hub, 'inventory', orch ? 'COMPENSATE: ReleaseStock(order 42)' : 'PaymentDeclined → inventory releases reservation', 'comp', 'warn');
    add('inventory', hub, 'StockReleased', 'evt', 'ok');
    st.order = 'CANCELLED';
    add(hub, 'order', orch ? 'CancelOrder' : 'PaymentDeclined consumed by order-svc', orch ? 'cmd' : 'evt', 'warn');
    return { steps, consistent: true, summary: 'Payment failed → reservation compensated → order cancelled. Eventually consistent.' };
  }
  st.payment = 'CHARGED $49';
  add('payment', hub, 'PaymentCharged(order 42)', 'evt', 'ok');
  st.order = 'CONFIRMED';
  add(hub, 'order', orch ? 'ConfirmOrder' : 'PaymentCharged consumed by order-svc', orch ? 'cmd' : 'evt', 'ok');
  return { steps, consistent: true, summary: c.failure === 'crash' ? 'Outbox recovered the event after the crash; duplicates were harmless thanks to idempotent consumers' : 'Order confirmed across three services without a distributed transaction' };
}

interface S extends SimBase {
  cfg: Cfg;
  i: number;
}
const DEF: Cfg = { mode: 'orchestration', failure: 'none', outbox: true };
const POS: Record<Node, [number, number]> = { order: [90, 70], orch: [300, 70], kafka: [300, 70], inventory: [510, 40], payment: [510, 150] };
const LABEL: Record<Node, string> = { order: 'order-svc', orch: 'saga orchestrator', kafka: 'Kafka', inventory: 'inventory-svc', payment: 'payment-svc' };

export default function SagaLab() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, i: 0 }),
    (s) => (s.i >= script(s.cfg).steps.length ? s : { ...s, tick: s.tick + 1, i: s.i + 1 }),
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const sc = script(c);
  const cur = sc.steps[s.i - 1];
  const st = cur?.st ?? { order: '—', inventory: 'available: 3', payment: '—', outbox: c.outbox ? 'empty' : 'n/a' };
  const done = s.i >= sc.steps.length;
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, i: 0, tick: 0 }));
  const play = (p: Partial<Cfg>) => {
    sim.reset({ tick: 0, log: [], cfg: { ...DEF, ...p }, i: 0 });
    setTimeout(() => {
      sim.setSpeed(1.5);
      sim.setRunning(true);
    }, 50);
  };
  const hub: Node = c.mode === 'orchestration' ? 'orch' : 'kafka';
  const nodes: Node[] = ['order', hub, 'inventory', 'payment'];

  const log: LogEntry[] = sc.steps
    .slice(0, s.i)
    .map((x, k) => ({ t: k + 1, level: x.level, text: `${LABEL[x.from]}${x.from !== x.to ? ` → ${LABEL[x.to]}` : ''}: ${x.text}` }))
    .reverse();
  if (done) log.unshift({ t: s.i, level: sc.consistent ? 'ok' : 'err', text: sc.summary });

  const scenarios: Scenario[] = [
    { id: 'happy', label: 'Happy path (orchestrated)', tag: 'basics', note: 'A central orchestrator sends commands and listens for replies; each step is a local transaction.', run: () => play({}) },
    { id: 'choreo', label: 'Same flow, choreographed', tag: 'basics', note: 'No coordinator: services react to each other’s events on Kafka. Less coupling, but the flow is only visible across services.', run: () => play({ mode: 'choreography' }) },
    { id: 'declined', label: 'Payment declined → compensation', tag: 'failure', note: 'Stock was already reserved, so the saga runs a compensating action (release) before cancelling. Semantic undo, not rollback.', run: () => play({ failure: 'payment' }) },
    { id: 'stock', label: 'Out of stock', tag: 'failure', note: 'Fails at the first step, before anything needs compensating. Order retryable steps before the “pivot” (the charge).', run: () => play({ failure: 'stock' }) },
    { id: 'dual', label: 'Crash between DB commit and Kafka send', tag: 'failure', note: 'The dual-write problem: the order row is committed but the event is never published. The saga never starts.', run: () => play({ failure: 'crash', outbox: false }) },
    { id: 'outbox', label: 'Same crash with a transactional outbox', tag: 'fix', note: 'The event was committed in the same transaction as the order. The relay publishes it after restart; consumers dedupe the duplicate.', run: () => play({ failure: 'crash', outbox: true }) },
  ];

  return (
    <Playground
      id="saga"
      title="Saga & outbox"
      sim={{ ...sim, tick: s.i, tickLabel: 'step' }}
      metrics={[
        { label: 'order', value: st.order, tone: st.order === 'CONFIRMED' ? 'ok' : st.order === 'CANCELLED' ? 'warn' : done && st.order === 'PENDING' ? 'bad' : '' },
        { label: 'inventory', value: st.inventory.replace('available: ', 'avail ').split(' (')[0].split(' · ')[0] },
        { label: 'payment', value: st.payment, tone: st.payment.startsWith('CHARGED') ? 'ok' : st.payment === 'DECLINED' ? 'warn' : '' },
        { label: 'outbox', value: st.outbox.split(':')[0] },
        { label: 'consistent', value: done ? (sc.consistent ? 'yes' : 'NO') : '…', tone: done ? (sc.consistent ? 'ok' : 'bad') : '' },
      ]}
      stage={
        <div className="vz-box">
          <svg className="vz-svg" viewBox="0 0 600 200" role="img" aria-label="Saga participants">
            <defs>
              <marker id="saga-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
              </marker>
            </defs>
            {nodes.slice(1).map((n) => (
              <line key={n} x1={POS[n === hub ? 'order' : hub][0]} y1={POS[n === hub ? 'order' : hub][1]} x2={POS[n][0]} y2={POS[n][1]} stroke="var(--border)" strokeWidth={1.5} />
            ))}
            {cur && cur.from !== cur.to && (
              <line
                x1={POS[cur.from][0]}
                y1={POS[cur.from][1]}
                x2={POS[cur.to][0]}
                y2={POS[cur.to][1]}
                stroke={cur.kind === 'comp' ? 'var(--pg-warn)' : cur.level === 'ok' ? 'var(--pg-ok)' : 'var(--pg-info)'}
                strokeWidth={3.5}
                markerEnd="url(#saga-arr)"
                strokeDasharray={cur.kind === 'comp' ? '7 4' : undefined}
              />
            )}
            {nodes.map((n) => {
              const [x, y] = POS[n];
              const active = cur && (cur.from === n || cur.to === n);
              const crashed = cur?.kind === 'crash' && n === 'order';
              const state = n === 'order' ? st.order : n === 'inventory' ? st.inventory.split(' · ')[0] : n === 'payment' ? st.payment : n === 'kafka' ? 'topic: orders' : 'state machine';
              return (
                <g key={n}>
                  <rect x={x - 70} y={y - 24} width={140} height={48} rx={10} fill="var(--bg-elev)" stroke={crashed ? 'var(--pg-bad)' : active ? 'var(--pg-info)' : 'var(--border-strong)'} strokeWidth={active ? 2.5 : 1.5} />
                  <text x={x} y={y - 4} textAnchor="middle" fontSize={12} fontWeight={700}>
                    {crashed ? '💥 ' : ''}
                    {LABEL[n]}
                  </text>
                  <text x={x} y={y + 13} textAnchor="middle" fontSize={10} style={{ fill: 'var(--text-muted)' }}>
                    {state}
                  </text>
                </g>
              );
            })}
            {cur && (
              <text x={300} y={192} textAnchor="middle" fontSize={11} style={{ fill: cur.level === 'err' ? 'var(--pg-bad)' : 'var(--text)' }}>
                {cur.text.length > 90 ? `${cur.text.slice(0, 88)}…` : cur.text}
              </text>
            )}
          </svg>
          {done && <span className={`vz-status ${sc.consistent ? 'ok' : 'bad'}`}>{sc.summary}</span>}
        </div>
      }
      scenarios={scenarios}
      controls={
        <Group title="Saga">
          <Row label="style">
            <Seg value={c.mode} options={['orchestration', 'choreography'] as const} labels={{ orchestration: 'orchestrated', choreography: 'choreographed' }} onChange={(v) => setCfg({ mode: v })} />
          </Row>
          <Row label="inject failure">
            <Seg value={c.failure} options={['none', 'stock', 'payment', 'crash'] as const} labels={{ none: 'none', stock: 'no stock', payment: 'declined', crash: 'crash' }} onChange={(v) => setCfg({ failure: v })} />
          </Row>
          <Toggle label="transactional outbox" checked={c.outbox} onChange={(v) => setCfg({ outbox: v })} />
        </Group>
      }
      log={log}
    />
  );
}
