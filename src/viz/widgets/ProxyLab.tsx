import { Btn, Group, Playground, Row, Seg, Toggle, useSim, type LogEntry, type LogLevel, type Scenario, type SimBase } from '../kit';

type Aspect = 'Security' | 'Retry' | 'Transaction' | 'Cache';
type Path = 'direct' | 'self' | 'otherBean';
type Modifier = 'public' | 'final' | 'private';
interface Cfg {
  path: Path;
  modifier: Modifier;
  order: Aspect[]; // outer → inner
  enabled: Record<Aspect, boolean>;
  failFirst: boolean;
}
interface TraceStep {
  node: string;
  text: string;
  level: LogLevel;
}
interface S extends SimBase {
  cfg: Cfg;
  i: number;
}

const DEF: Cfg = {
  path: 'direct',
  modifier: 'public',
  order: ['Security', 'Retry', 'Transaction', 'Cache'],
  enabled: { Security: true, Retry: false, Transaction: true, Cache: false },
  failFirst: false,
};

function trace(c: Cfg): { steps: TraceStep[]; outcome: string; tone: 'ok' | 'warn' | 'bad'; skipped: boolean } {
  const steps: TraceStep[] = [];
  const add = (node: string, text: string, level: LogLevel = 'info') => steps.push({ node, text, level });
  const chain = c.order.filter((a) => c.enabled[a]);
  const interceptable = c.modifier === 'public';
  add('caller', c.path === 'direct' ? 'OrderController → orderService.place(order)' : 'OrderController → orderService.placeAll(orders)');

  const runChain = (proxyName: string): { outcome: string; tone: 'ok' | 'warn' | 'bad' } => {
    if (!interceptable) {
      add(proxyName, `CGLIB cannot override a ${c.modifier} method → call goes straight to the target. No advice runs.`, 'err');
      add('target', 'place(order) executes with NO transaction / security / retry', 'warn');
      return { outcome: `${c.modifier} method: advice silently skipped`, tone: 'bad' };
    }
    const retryIdx = chain.indexOf('Retry');
    const txIdx = chain.indexOf('Transaction');
    for (const a of chain) {
      add(a, a === 'Transaction' ? 'TransactionInterceptor: BEGIN (REQUIRED)' : a === 'Retry' ? 'RetryInterceptor: attempt 1' : a === 'Security' ? 'MethodSecurityInterceptor: @PreAuthorize ✓' : 'CacheInterceptor: miss → proceed');
    }
    if (!c.failFirst) {
      add('target', 'OrderService.place(order) runs inside the advice chain', 'ok');
      for (const a of [...chain].reverse()) if (a === 'Transaction') add(a, 'COMMIT', 'ok');
      return { outcome: chain.includes('Transaction') ? 'committed in a transaction' : 'ran (no transaction advice enabled)', tone: chain.includes('Transaction') ? 'ok' : 'warn' };
    }
    add('target', 'place() throws OptimisticLockingFailureException (attempt 1)', 'err');
    if (retryIdx < 0) {
      if (txIdx >= 0) add('Transaction', 'ROLLBACK', 'warn');
      return { outcome: 'failed: no retry configured', tone: 'bad' };
    }
    if (txIdx < 0) {
      add('Retry', 'attempt 2 → target', 'info');
      add('target', 'place() succeeds (attempt 2)', 'ok');
      return { outcome: 'succeeded on retry (no transaction)', tone: 'warn' };
    }
    if (retryIdx < txIdx) {
      add('Transaction', 'ROLLBACK attempt 1', 'warn');
      add('Retry', 'retry is OUTSIDE the transaction → attempt 2 starts a fresh one', 'info');
      add('Transaction', 'BEGIN (new transaction)', 'info');
      add('target', 'place() succeeds (attempt 2)', 'ok');
      add('Transaction', 'COMMIT', 'ok');
      return { outcome: 'retry wraps the transaction → committed on attempt 2', tone: 'ok' };
    }
    add('Transaction', 'Retry is INSIDE the TX, so TransactionInterceptor never sees the exception — but the repository call (a participating @Transactional) already marked the shared TX rollback-only', 'warn');
    add('Retry', 'attempt 2 inside the SAME transaction', 'warn');
    add('target', 'place() returns normally (attempt 2)', 'info');
    add('Transaction', 'COMMIT → UnexpectedRollbackException: Transaction silently rolled back because it has been marked as rollback-only', 'err');
    return { outcome: 'retry inside the transaction → UnexpectedRollbackException', tone: 'bad' };
  };

  if (c.path === 'direct') {
    add('proxy', 'OrderService$$SpringCGLIB$$0 intercepts place()');
    const r = runChain('proxy');
    return { steps, ...r, skipped: !interceptable };
  }
  if (c.path === 'self') {
    add('proxy', 'proxy intercepts placeAll() — it has no annotations, so it just delegates');
    add('target', 'OrderService.placeAll() → this.place(order)', 'info');
    add('bypass', '`this` is the raw target, not the proxy → interceptors are NEVER invoked for place()', 'err');
    add('target', 'place(order) runs without transaction / security / retry', 'warn');
    return { steps, outcome: 'self-invocation bypassed every aspect', tone: 'bad', skipped: true };
  }
  add('proxy', 'proxy delegates placeAll()');
  add('target', 'OrderService.placeAll() → orderPlacer.place(order)  // injected bean = proxy', 'info');
  add('proxy', 'OrderPlacer$$SpringCGLIB$$0 intercepts place()');
  const r = runChain('proxy');
  return { steps, ...r, skipped: !interceptable };
}

export default function ProxyLab() {
  const sim = useSim<S>(
    () => ({ tick: 0, log: [], cfg: DEF, i: 0 }),
    (s) => {
      const t = trace(s.cfg);
      return s.i >= t.steps.length ? s : { ...s, tick: s.tick + 1, i: s.i + 1 };
    },
  );
  const { state: s, setState } = sim;
  const c = s.cfg;
  const t = trace(c);
  const setCfg = (p: Partial<Cfg>) => setState((x) => ({ ...x, cfg: { ...x.cfg, ...p }, i: 0, tick: 0 }));
  const play = (p: Partial<Cfg>) => {
    sim.reset({ tick: 0, log: [], cfg: { ...DEF, ...p }, i: 0 });
    setTimeout(() => {
      sim.setSpeed(2);
      sim.setRunning(true);
    }, 50);
  };
  const current = t.steps[Math.max(0, s.i - 1)];
  const finished = s.i >= t.steps.length;
  const chain = c.order.filter((a) => c.enabled[a]);
  const move = (a: Aspect, d: -1 | 1) => {
    const o = [...c.order];
    const i = o.indexOf(a);
    const j = i + d;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    setCfg({ order: o });
  };
  const nodeClass = (node: string) => {
    if (!s.i) return '';
    if (current?.node === node) return current.level === 'err' ? 'bad' : 'active';
    const visited = t.steps.slice(0, s.i).some((x) => x.node === node);
    if (!visited && finished && chain.includes(node as Aspect) && t.skipped) return 'skip';
    return visited ? 'ok' : '';
  };

  const log: LogEntry[] = t.steps
    .slice(0, s.i)
    .map((x, k) => ({ t: k + 1, level: x.level, text: `[${x.node}] ${x.text}` }))
    .reverse();

  const scenarios: Scenario[] = [
    { id: 'direct', label: 'Controller calls place() through the proxy', tag: 'basics', note: 'The caller holds the proxy, so every enabled interceptor runs around the target method.', run: () => play({}) },
    { id: 'self', label: 'placeAll() calls this.place()', tag: 'gotcha', note: '“My @Transactional doesn’t work.” Internal calls go through `this`, the raw object, so the proxy is never involved.', run: () => play({ path: 'self' }) },
    { id: 'fix', label: 'Fix: move place() to another bean', tag: 'fix', note: 'Injecting OrderPlacer gives you its proxy, so the advice runs again.', run: () => play({ path: 'otherBean' }) },
    { id: 'final', label: '@Transactional on a final method', tag: 'gotcha', note: 'CGLIB proxies are subclasses: final and private methods can’t be overridden, so the annotation is silently ignored.', run: () => play({ modifier: 'final' }) },
    {
      id: 'retry-inside',
      label: '@Retryable inside @Transactional',
      tag: 'ordering',
      note: 'Attempt 1 fails and marks the shared transaction rollback-only. Attempt 2 “succeeds”, then commit blows up with UnexpectedRollbackException.',
      run: () => play({ failFirst: true, enabled: { Security: true, Retry: true, Transaction: true, Cache: false }, order: ['Security', 'Transaction', 'Retry', 'Cache'] }),
    },
    {
      id: 'retry-outside',
      label: 'Fix: retry wraps the transaction',
      tag: 'ordering',
      note: 'Give the retry advice higher precedence (lower @Order) so each attempt runs in a fresh transaction.',
      run: () => play({ failFirst: true, enabled: { Security: true, Retry: true, Transaction: true, Cache: false }, order: ['Security', 'Retry', 'Transaction', 'Cache'] }),
    },
  ];

  return (
    <Playground
      id="proxy"
      title="Proxy call lab"
      sim={{ ...sim, tick: s.i, tickLabel: 'step' }}
      metrics={[
        { label: 'advice chain', value: chain.length ? chain.join(' → ') : 'none' },
        { label: 'aspects bypassed', value: t.skipped ? 'yes' : 'no', tone: t.skipped ? 'bad' : 'ok' },
        { label: 'outcome', value: finished ? (t.tone === 'ok' ? '✓' : t.tone === 'warn' ? '!' : '✗') : '…', tone: finished ? t.tone : '' },
      ]}
      stage={
        <>
          <div className="vz-pipeline">
            <div className={`vz-stage ${nodeClass('caller')}`}>
              <b>Caller</b>
              <small>OrderController</small>
            </div>
            <span className="vz-arrow">→</span>
            <div className={`vz-stage ${nodeClass('proxy')}`} style={{ flex: '3 1 300px', borderStyle: 'double', borderWidth: 3 }}>
              <b>Proxy {c.path === 'otherBean' ? '(OrderService → OrderPlacer)' : '(OrderService$$SpringCGLIB$$0)'}</b>
              <div className="vz-pipeline" style={{ marginTop: 6 }}>
                {c.order.map((a) => (
                  <div key={a} className={`vz-stage ${c.enabled[a] ? nodeClass(a) : 'skip'}`} style={{ minWidth: 80 }}>
                    <b>{a}</b>
                    <small>{c.enabled[a] ? 'interceptor' : 'disabled'}</small>
                  </div>
                ))}
              </div>
            </div>
            <span className="vz-arrow">→</span>
            <div className={`vz-stage ${nodeClass('target')}`}>
              <b>Target</b>
              <small>
                {c.modifier} {c.path === 'otherBean' ? 'OrderPlacer' : 'OrderService'}.place()
              </small>
            </div>
          </div>
          {(c.path === 'self' && s.i >= 4) || nodeClass('bypass') ? (
            <div className="pg-note" style={{ borderColor: 'var(--pg-bad)' }}>
              <b>↩ this.place() — bypass</b>
              <span>The call never leaves the target object, so the proxy (and its interceptors) cannot see it.</span>
            </div>
          ) : null}
          {finished && <div className={`vz-status ${t.tone}`}>{t.outcome}</div>}
          <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.7rem' }}>
            {`@Service
public class OrderService {
  ${c.path === 'otherBean' ? 'private final OrderPlacer orderPlacer;\n  ' : ''}public void placeAll(List<Order> orders) {
    orders.forEach(${c.path === 'otherBean' ? 'orderPlacer::place' : 'this::place'});   ${c.path === 'self' ? '// ← self-invocation' : ''}
  }
${c.path === 'otherBean' ? '}\n@Service class OrderPlacer {\n' : ''}  ${chain.includes('Retry') ? '@Retryable ' : ''}${chain.includes('Transaction') ? '@Transactional ' : ''}${chain.includes('Security') ? "@PreAuthorize(\"hasRole('USER')\") " : ''}
  ${c.modifier === 'public' ? 'public' : c.modifier === 'final' ? 'public final' : 'private'} void place(Order o) { … }
}`}
          </pre>
        </>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Call path">
            <Row label="">
              <Seg value={c.path} options={['direct', 'self', 'otherBean'] as const} labels={{ direct: 'place()', self: 'this.place()', otherBean: 'other bean' }} onChange={(v) => setCfg({ path: v })} />
            </Row>
            <Row label="place() is">
              <Seg value={c.modifier} options={['public', 'final', 'private'] as const} onChange={(v) => setCfg({ modifier: v })} />
            </Row>
            <Toggle label="first attempt throws OptimisticLockingFailureException" checked={c.failFirst} onChange={(v) => setCfg({ failFirst: v })} />
          </Group>
          <Group title="Aspects (outer → inner)">
            {c.order.map((a) => (
              <Row key={a} label={<Toggle label={a} checked={c.enabled[a]} onChange={(v) => setCfg({ enabled: { ...c.enabled, [a]: v } })} />}>
                <span className="vz-flex">
                  <Btn kind="ghost" onClick={() => move(a, -1)} title="outer">
                    ↑
                  </Btn>
                  <Btn kind="ghost" onClick={() => move(a, 1)} title="inner">
                    ↓
                  </Btn>
                </span>
              </Row>
            ))}
          </Group>
        </>
      }
      log={log}
    />
  );
}
