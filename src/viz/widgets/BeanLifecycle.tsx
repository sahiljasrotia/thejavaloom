import { Group, Playground, Row, Seg, Toggle, addLog, useSim, type LogLevel, type Scenario, type SimBase } from '../kit';

interface Cfg {
  transactional: boolean;
  scope: 'singleton' | 'prototype';
  injection: 'constructor' | 'field';
  circular: boolean;
  allowCircular: boolean;
  txInPostConstruct: boolean;
}
interface Phase {
  key: string;
  title: string;
  detail: string;
}
const PHASES: Phase[] = [
  { key: 'def', title: 'BeanDefinition registered', detail: 'ConfigurationClassPostProcessor parses @ComponentScan → metadata only, no object yet' },
  { key: 'bfpp', title: 'BeanFactoryPostProcessors', detail: 'Placeholders like ${payments.timeout} resolved on definitions' },
  { key: 'ctor', title: 'Instantiate (constructor)', detail: 'Constructor dependencies resolved first, then new OrderService(...)' },
  { key: 'populate', title: 'Populate properties', detail: '@Autowired fields / setters injected' },
  { key: 'aware', title: 'Aware callbacks', detail: 'setBeanName, setApplicationContext…' },
  { key: 'postconstruct', title: 'BPP before-init → @PostConstruct', detail: 'CommonAnnotationBeanPostProcessor calls @PostConstruct' },
  { key: 'init', title: 'afterPropertiesSet / init-method', detail: 'InitializingBean and custom init' },
  { key: 'proxy', title: 'BPP after-init → AOP proxy', detail: 'AbstractAutoProxyCreator wraps beans that have advisors' },
  { key: 'ready', title: 'Ready', detail: 'Singleton cached; prototype handed to caller' },
  { key: 'start', title: 'SmartLifecycle / ApplicationReadyEvent', detail: 'Context refreshed; web server accepting traffic' },
  { key: 'destroy', title: 'Context close → @PreDestroy', detail: 'Destruction callbacks in reverse dependency order' },
];

interface S extends SimBase {
  cfg: Cfg;
  phase: number; // index of last completed phase
  error: string | null;
  proxied: boolean;
  injected: string[];
}
const DEF: Cfg = { transactional: true, scope: 'singleton', injection: 'constructor', circular: false, allowCircular: false, txInPostConstruct: false };
const init = (cfg: Cfg = DEF): S => ({ tick: 0, log: [], cfg, phase: -1, error: null, proxied: false, injected: [] });

function step(s0: S): S {
  if (s0.error || s0.phase >= PHASES.length - 1) return s0;
  let s: S = { ...s0, tick: s0.tick + 1, phase: s0.phase + 1 };
  const c = s.cfg;
  const p = PHASES[s.phase];
  const L = (lvl: LogLevel, t: string) => (s = addLog(s, lvl, t));
  switch (p.key) {
    case 'def':
      L('info', `Registered BeanDefinition 'orderService' (scope=${c.scope}, deps: PaymentGateway${c.circular ? ', InventoryService' : ''})`);
      break;
    case 'bfpp':
      L('info', 'PropertySourcesPlaceholderConfigurer: ${payments.timeout} → 2s');
      break;
    case 'ctor':
      if (c.circular && c.injection === 'constructor') {
        s.error = 'BeanCurrentlyInCreationException';
        L('err', "Error creating bean 'orderService': Requested bean is currently in creation: Is there an unresolvable circular reference? (constructor injection can never break a cycle)");
        break;
      }
      if (c.injection === 'constructor') s.injected = ['PaymentGateway', ...(c.circular ? ['InventoryService'] : [])];
      L('ok', `new OrderService(${c.injection === 'constructor' ? 'paymentGateway' : ''}) — raw object exists, NOT proxied`);
      break;
    case 'populate':
      if (c.injection === 'field') s.injected = ['PaymentGateway', ...(c.circular ? ['InventoryService'] : [])];
      if (c.circular && c.injection === 'field') {
        if (!c.allowCircular) {
          s.error = 'Circular reference';
          L('err', 'The dependencies of some of the beans in the application context form a cycle: orderService ↔ inventoryService. Relying upon circular references is discouraged and they are prohibited by default (Boot 2.6+).');
          break;
        }
        L('warn', 'inventoryService received an EARLY reference to orderService from the 3rd-level singleton cache (possibly before it is fully initialized)');
      }
      L('info', c.injection === 'field' ? '@Autowired fields injected by AutowiredAnnotationBeanPostProcessor' : 'no field injection (constructor already did it)');
      break;
    case 'aware':
      L('info', 'setBeanName("orderService"), setApplicationContext(ctx)');
      break;
    case 'postconstruct':
      if (c.txInPostConstruct) {
        L('err', '@PostConstruct warmUp() → this.placeOrder(...) runs on the RAW object: @Transactional is ignored (no proxy yet, and self-invocation bypasses proxies anyway)');
      } else L('ok', '@PostConstruct init() called');
      break;
    case 'init':
      L('info', 'afterPropertiesSet() / init-method');
      break;
    case 'proxy':
      if (c.transactional) {
        s.proxied = true;
        L('ok', 'Wrapped in OrderService$$SpringCGLIB$$0 with TransactionInterceptor — callers get the proxy');
      } else L('info', 'No advisors match → bean is not proxied');
      break;
    case 'ready':
      L('ok', c.scope === 'singleton' ? "Stored in singleton cache; every getBean('orderService') returns this instance" : 'Prototype: a NEW instance per lookup; the container does not keep it');
      break;
    case 'start':
      L('info', 'ContextRefreshedEvent → ApplicationReadyEvent: safe place to call transactional warm-up logic');
      break;
    case 'destroy':
      if (c.scope === 'prototype') L('warn', 'Prototype beans get NO destroy callbacks — release resources yourself');
      else L('ok', '@PreDestroy close() called during context shutdown');
      break;
  }
  return s;
}

export default function BeanLifecycle() {
  const sim = useSim(() => init(), step);
  const { state: s } = sim;
  const c = s.cfg;
  const restart = (p: Partial<Cfg>, run = true) => {
    sim.reset(init({ ...c, ...p }));
    if (run)
      setTimeout(() => {
        sim.setSpeed(1.5);
        sim.setRunning(true);
      }, 50);
  };
  const exists = s.phase >= 2 && !(s.error && s.phase === 2);

  const scenarios: Scenario[] = [
    { id: 'happy', label: 'Singleton with @Transactional', tag: 'basics', note: 'The proxy is created at the very end (post-processor after-init). Until then you hold the raw object.', run: () => restart(DEF) },
    {
      id: 'pc-tx',
      label: 'Call @Transactional from @PostConstruct',
      tag: 'gotcha',
      note: 'At @PostConstruct time the proxy doesn’t exist yet, so no transaction. Use ApplicationReadyEvent or SmartInitializingSingleton instead.',
      run: () => restart({ ...DEF, txInPostConstruct: true }),
    },
    { id: 'ctor-cycle', label: 'Constructor circular dependency', tag: 'failure', note: 'A needs B to be constructed and B needs A. No instance exists to hand out early: fails at startup.', run: () => restart({ ...DEF, circular: true, injection: 'constructor' }) },
    { id: 'field-cycle', label: 'Field-injection cycle (Boot ≥ 2.6)', tag: 'failure', note: 'Spring could break this cycle with early references, but Boot 2.6 forbids it by default.', run: () => restart({ ...DEF, circular: true, injection: 'field' }) },
    {
      id: 'allow',
      label: 'allow-circular-references=true',
      tag: 'gotcha',
      note: 'Starts, but InventoryService got an early reference to a bean whose init hasn’t run. Treat it as a design smell: extract a third bean or use events.',
      run: () => restart({ ...DEF, circular: true, injection: 'field', allowCircular: true }),
    },
    { id: 'prototype', label: 'Prototype scope', tag: 'basics', note: 'Created per lookup and never cached. The container does not call destroy callbacks on prototypes.', run: () => restart({ ...DEF, scope: 'prototype' }) },
  ];

  return (
    <Playground
      id="lifecycle"
      title="Bean lifecycle"
      sim={{ ...sim, tick: s.phase + 1, tickLabel: 'phase' }}
      metrics={[
        { label: 'phase', value: s.phase >= 0 ? `${s.phase + 1}/${PHASES.length}` : 'start' },
        { label: 'object exists', value: exists ? 'yes' : 'no' },
        { label: 'proxied', value: s.proxied ? 'yes' : 'no', tone: s.proxied ? 'ok' : '' },
        { label: 'scope', value: c.scope },
        { label: 'startup', value: s.error ? 'FAILED' : s.phase >= 9 ? 'ready' : '…', tone: s.error ? 'bad' : s.phase >= 9 ? 'ok' : '' },
      ]}
      stage={
        <div className="vz-grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {PHASES.map((p, i) => {
              const state = s.error && i === s.phase ? 'bad' : i < s.phase || (i === s.phase && !s.error) ? 'ok' : i === s.phase + 1 && !s.error ? 'active' : '';
              const warn = (p.key === 'postconstruct' && c.txInPostConstruct && i <= s.phase) || (p.key === 'destroy' && c.scope === 'prototype' && i <= s.phase);
              return (
                <li key={p.key} className={`vz-stage ${warn ? 'warn' : state}`} style={{ flex: 'none' }}>
                  <b>
                    {i + 1}. {p.title}
                  </b>
                  <small>{p.detail}</small>
                </li>
              );
            })}
          </ol>
          <div className="vz-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="vz-box-title">The bean</div>
            <div
              style={{
                border: s.proxied ? '3px double var(--pg-info)' : '1px dashed transparent',
                borderRadius: 14,
                padding: s.proxied ? 8 : 0,
                transition: 'all .3s',
              }}
            >
              {s.proxied && <div className="vz-mono" style={{ fontSize: 10, color: 'var(--pg-info)', marginBottom: 6 }}>OrderService$$SpringCGLIB$$0 · TransactionInterceptor</div>}
              <div
                style={{
                  border: exists ? '2px solid var(--pg-accent)' : '2px dashed var(--border-strong)',
                  borderRadius: 10,
                  padding: 12,
                  background: exists ? 'color-mix(in srgb, var(--pg-accent) 8%, var(--bg-elev))' : 'transparent',
                  opacity: s.phase < 0 ? 0.4 : 1,
                  transition: 'all .3s',
                }}
              >
                <b>OrderService</b>
                <div className="vz-muted">{s.phase < 0 ? 'nothing yet' : exists ? 'instance (raw target)' : 'BeanDefinition (metadata)'}</div>
                <div className="vz-flex" style={{ marginTop: 6 }}>
                  {s.injected.map((d) => (
                    <span key={d} className={`vz-cell ${d === 'InventoryService' && c.allowCircular && c.circular ? 'warn' : 'ok'}`}>
                      → {d}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <pre tabIndex={0} className="vz-code" style={{ fontSize: '0.68rem' }}>
              {`@Service${c.scope === 'prototype' ? ' @Scope("prototype")' : ''}
public class OrderService {
${c.injection === 'field' ? `  @Autowired PaymentGateway gateway;${c.circular ? '\n  @Autowired InventoryService inventory; // ↔ cycle' : ''}` : `  OrderService(PaymentGateway gateway${c.circular ? ', InventoryService inventory /* ↔ cycle */' : ''}) {…}`}
  @PostConstruct void warmUp() { ${c.txInPostConstruct ? 'placeOrder(DEMO); // ⚠ raw object' : 'cache.load();'} }
  ${c.transactional ? '@Transactional ' : ''}public void placeOrder(Order o) {…}
  @PreDestroy void close() {…}
}`}
            </pre>
          </div>
        </div>
      }
      scenarios={scenarios}
      controls={
        <>
          <Group title="Bean definition">
            <Toggle label="has @Transactional methods (needs proxy)" checked={c.transactional} onChange={(v) => restart({ transactional: v }, false)} />
            <Row label="scope">
              <Seg value={c.scope} options={['singleton', 'prototype'] as const} onChange={(v) => restart({ scope: v }, false)} />
            </Row>
            <Row label="injection">
              <Seg value={c.injection} options={['constructor', 'field'] as const} onChange={(v) => restart({ injection: v }, false)} />
            </Row>
          </Group>
          <Group title="Trouble">
            <Toggle label="circular dependency with InventoryService" checked={c.circular} onChange={(v) => restart({ circular: v }, false)} />
            <Toggle label="spring.main.allow-circular-references=true" checked={c.allowCircular} onChange={(v) => restart({ allowCircular: v }, false)} />
            <Toggle label="@PostConstruct calls placeOrder()" checked={c.txInPostConstruct} onChange={(v) => restart({ txInPostConstruct: v }, false)} />
          </Group>
        </>
      }
      log={s.log}
    />
  );
}
