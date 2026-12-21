import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, panel, recapScene, scene, stack } from '../kit';
import type { Actor } from '../kit';

/*
 * The IoC container and the bean lifecycle, explained from zero.
 * The general-contractor analogy, definitions vs instances, one bean's life step by step,
 * scopes and the scoped proxy, circular dependencies, and the @PostConstruct warm-up incident.
 */

const intro = introScene({
  title: 'IoC Container\n& **Bean Lifecycle**',
  subtitle: 'How Spring builds, wires and wraps your objects',
  emoji: '🏗️ 📐 🔍 🎁 🧹',
  say: [
    [0.3, 'The Spring IoC container and the bean lifecycle, explained from zero.'],
    [3.5, 'How Spring builds your objects, wires them, wraps them in proxies, and why the order matters.'],
  ],
});

/* ---------- 1. the contractor ---------- */
const HARD = ['class OrderService {', '    Repo repo = new JdbcRepo();  // hard-wired', '}'].join('\n');
const ASKS = ['class OrderService {', '    OrderService(Repo r) { … }   // just asks', '}'].join('\n');
const contractor = scene(
  'contractor',
  'Who builds the objects?',
  23,
  [
    code('hard', 85, 64, 540, codeH(3, 18), HARD, { size: 18, tone: 'bad', keys: [...enter(0.3), at(5, { hl: 1 }), at(9, { hl: -1 })] }),
    code('asks', 655, 64, 540, codeH(3, 18), ASKS, { size: 18, tone: 'ok', keys: [...enter(16), at(16.5, { hl: 1 })] }),
    panel('ctx', 85, 240, 1110, 270, '🏗️ ApplicationContext · the general contractor', 'spring', { keys: enter(9) }),
    box('ds', 140, 330, 260, 80, 'DataSource', { tone: 'none', size: 24, keys: enter(10) }),
    box('repo', 510, 330, 260, 80, 'JdbcRepo', { tone: 'none', size: 24, keys: enter(10.5) }),
    box('svc', 880, 330, 260, 80, 'OrderService', { tone: 'spring', size: 24, keys: enter(11) }),
    arrow('a1', 402, 370, 508, 370, { tone: 'spring', text: 'injects', keys: drawIn(12) }),
    arrow('a2', 772, 370, 878, 370, { tone: 'spring', text: 'injects', keys: drawIn(12.5) }),
    line('bp', 450, 'your config is the blueprint · Spring decides the build order', 22, { tone: 'ghost', keys: enter(13) }),
  ],
  [
    [0.3, 'Without Inversion of Control, every class builds its own dependencies with `new`.'],
    [5, 'Swap the database, and you edit every class that said new.'],
    [9, 'With IoC, you hand Spring a blueprint. The container creates each object, in the right order, and wires them together.'],
    [16, 'Your class just asks for what it needs, in its constructor. Spring delivers it.'],
  ],
);

/* ---------- 2. definitions first, instances later ---------- */
const DEFS = ['📄 dataSource', '📄 jdbcRepo', '📄 orderService'];
const BEANS = ['DataSource', 'JdbcRepo', 'OrderService'];
const passes = scene(
  'two-passes',
  'Definitions first, instances later',
  30,
  [
    panel('pl', 85, 64, 500, 450, '📐 Bean definitions · the blueprint', 'a', { keys: enter(0.3) }),
    ...DEFS.map((d, i) => chip(`d${i}`, 120, 150 + i * 70, d, 'a', { w: 300, keys: [...enter(1 + i * 0.3), ...(i === 0 ? [at(9, { badge: '${db.url} ✓' })] : [])] })),
    chip('bfpp', 120, 430, '🔍 BeanFactoryPostProcessor', 'warn', { keys: enter(7) }),
    arrow('build', 588, 290, 692, 290, { tone: 'ok', text: 'build', keys: drawIn(14) }),
    panel('pr', 695, 64, 500, 450, '🏠 Beans · real objects', 'ok', { keys: enter(14) }),
    ...BEANS.map((b, i) =>
      box(`b${i}`, 730, 125 + i * 90, 300, 70, b, {
        tone: 'none',
        size: 24,
        keys: [...enter(14.6 + i * 0.5), ...(i === 2 ? [at(23, { text: '🎁 proxy → OrderService', tone: 'spring', glow: true })] : [])],
      }),
    ),
    chip('bpp', 730, 430, '🔍 BeanPostProcessor', 'warn', { keys: enter(21) }),
  ],
  [
    [0.3, 'Spring works in two passes. First it reads your configuration into **bean definitions**: just the blueprint. No objects yet.'],
    [7, 'A **BeanFactoryPostProcessor** can edit the blueprint before anything is built. That’s how placeholders like `${db.url}` get resolved.'],
    [14, 'Then it creates every singleton, in dependency order. That’s where most startup time goes, and where wiring errors surface.'],
    [21, 'A **BeanPostProcessor** can then edit the finished object, or replace it. That’s where `@Transactional` gets its proxy wrapped around your bean.'],
  ],
);

/* ---------- 3. one bean's life ---------- */
const STEPS: { text: string; sub: string; tone: Actor['tone'] }[] = [
  { text: '🔨 Constructor', sub: 'constructor dependencies are resolved first', tone: 'none' },
  { text: '🔌 Inject', sub: '@Autowired fields and setters', tone: 'none' },
  { text: '🚀 @PostConstruct', sub: 'you hold the RAW object: there is no proxy yet', tone: 'warn' },
  { text: '🎁 Proxy wrapped', sub: 'post-processors add @Transactional, @Async, @Cacheable', tone: 'spring' },
  { text: '✅ Ready', sub: 'a singleton is cached, and shared by every thread', tone: 'ok' },
  { text: '🧹 @PreDestroy', sub: 'on shutdown · never for prototype beans', tone: 'none' },
];
const STEP_AT = [3, 8, 12, 19, 25, 31, 37];
const lifecycle = scene(
  'lifecycle',
  'One bean’s life',
  37,
  stack('s', STEPS, { x: 100, y: 60, w: 1080, h: 66, gap: 10, start: 0, step: 0, size: 24 }).map((a, i) => ({
    ...a,
    keys: [...enter(STEP_AT[i]), at(STEP_AT[i] + 0.2, { glow: true }), at(STEP_AT[i + 1], { glow: false })],
  })),
  [
    [0.3, 'Now one bean’s life, step by step.'],
    [3, 'First the constructor, with its dependencies resolved before it’s called.'],
    [8, 'Then field and setter injection.'],
    [12, 'Then `@PostConstruct`. Careful: at this point you hold the raw object. The proxy doesn’t exist yet.'],
    [19, 'After that, post-processors wrap the proxy around it. From now on, every caller gets the proxy.'],
    [25, 'The bean is ready. A singleton is cached and shared by every thread, so keep it stateless.'],
    [31, 'And on shutdown, `@PreDestroy` runs. Except for prototype beans: Spring forgets those as soon as it hands them out.'],
  ],
);

/* ---------- 4. scopes ---------- */
const REQS = ['request #1 · user A', 'request #2 · user B', 'request #3 · user C'];
const scopes = scene(
  'scopes',
  'Scopes, and the scoped proxy',
  29,
  [
    chip('sc0', 85, 64, '🧍 singleton · one per container', 'spring', { keys: enter(0.5) }),
    chip('sc1', 570, 64, '🧬 prototype · new per lookup', 'none', { keys: enter(2.5) }),
    chip('sc2', 85, 120, '🌐 request', 'info', { keys: enter(5) }),
    chip('sc3', 280, 120, '🗂️ session', 'info', { keys: enter(5.4) }),
    box('single', 85, 260, 300, 110, 'PricingService', { sub: 'singleton · built once', tone: 'spring', size: 26, keys: enter(8) }),
    ...REQS.map((r, i) => box(`r${i}`, 860, 210 + i * 100, 330, 70, r, { tone: 'info', size: 22, keys: [...enter(9 + i * 0.3), ...(i > 0 ? [at(19 + i * 1.2, { glow: true }), at(20 + i * 1.2, { glow: false })] : [at(18.5, { glow: true }), at(19.5, { glow: false })])] })),
    arrow('cap', 387, 300, 856, 245, { tone: 'bad', text: 'captured forever', keys: [...drawIn(10), ...exit(15.5)] }),
    box('proxy', 470, 280, 280, 70, '🪞 scoped proxy', { tone: 'warn', size: 24, keys: enter(16) }),
    arrow('p0', 387, 315, 468, 315, { tone: 'warn', keys: drawIn(16.4) }),
    ...REQS.map((_, i) => arrow(`pr${i}`, 752, 315, 856, 245 + i * 100, { tone: 'info', keys: drawIn(18 + i * 1.2) })),
    line('fix', 530, '`@RequestScope` does it for you · or `ObjectProvider<T>.getObject()`', 22, { tone: 'ok', keys: enter(23) }),
  ],
  [
    [0.3, 'Most beans are singletons: one per container. Prototype gives you a new one per lookup. Web apps add request and session scopes.'],
    [8, 'Trouble starts when a shorter-lived bean goes into a longer-lived one. The singleton is built once, so it captures one request’s bean, forever.'],
    [16, 'The fix is a **scoped proxy**. The singleton holds a stand-in, and on every call, the stand-in looks up the current request’s bean.'],
    [23, '`@RequestScope` does this for you. Or inject an `ObjectProvider`, and call `getObject` when you need it.'],
  ],
);

/* ---------- 5. circular dependencies ---------- */
const cycles = scene(
  'circular',
  'Circular dependencies',
  21,
  [
    box('A', 200, 110, 280, 90, 'OrderService', { tone: 'b', size: 26, keys: enter(0.5) }),
    box('B', 800, 110, 280, 90, 'BillingService', { tone: 'b', size: 26, keys: enter(0.8) }),
    arrow('ab', 482, 140, 798, 140, { tone: 'bad', text: 'needs', keys: [...drawIn(1.5), ...exit(14)] }),
    arrow('ba', 798, 172, 482, 172, { tone: 'bad', text: 'needs', keys: [...drawIn(2), ...exit(14)] }),
    chip('err', 420, 240, '💥 Boot 2.6+: startup fails', 'bad', { keys: [...enter(10), ...exit(14)] }),
    box('C', 490, 330, 300, 90, 'PricingRules', { sub: 'the shared logic, extracted', tone: 'ok', size: 26, keys: enter(14) }),
    arrow('ac', 340, 202, 560, 328, { tone: 'ok', keys: drawIn(14.5) }),
    arrow('bc', 940, 202, 720, 328, { tone: 'ok', keys: drawIn(14.7) }),
  ],
  [
    [0.3, 'Circular dependencies: A needs B, and B needs A.'],
    [4, 'With constructors, that could never work. With fields, Spring used to patch it with early references.'],
    [10, 'Since Spring Boot 2.6, it’s an error by default. Don’t switch it back on: it’s a design smell.'],
    [14, 'Extract the shared logic into a third bean, or publish an event instead.'],
  ],
);

/* ---------- 6. the incident ---------- */
const WARM = ['@PostConstruct', 'void warmUp() { refreshAll(); }          // ← runs during initialisation', '', '@Transactional', 'public void refreshAll() { repo.deleteAll(); repo.saveAll(load()); }'].join('\n');
const FIXED = ['@EventListener(ApplicationReadyEvent.class)', 'void warmUp() { cache.refreshAll(); }    // another bean: through the proxy'].join('\n');
const MINI: [string, number][] = [
  ['🔨 constructor', 85],
  ['🚀 @PostConstruct', 315],
  ['🎁 proxy wrapped', 610],
  ['✅ ready', 870],
];
const incident = scene(
  'warm-up',
  'The warm-up that wasn’t transactional',
  34,
  [
    chip('sym', 85, 64, '💥 crash at startup: half the prices written', 'bad', { w: 560, keys: [...enter(0.5), at(26, { text: '✅ all or nothing', tone: 'ok' })] }),
    code('src', 85, 124, 1110, codeH(5, 20), WARM, { size: 20, keys: [...enter(1), at(9, { hl: 1 }), at(17, { hl: 1 }), at(24, { text: FIXED, hl: -1, tone: 'ok' })] }),
    ...MINI.map(([t, x], i) =>
      chip(`m${i}`, x, 330, t, i === 1 ? 'warn' : i === 2 ? 'spring' : 'none', {
        keys: [...enter(9 + i * 0.2), ...(i === 1 ? [at(10, { glow: true, badge: 'no proxy yet' }), at(24, { glow: false, badge: '' })] : []), ...(i === 3 ? [at(24.5, { glow: true, badge: 'warm up here' })] : [])],
      }),
    ),
    chip('self', 85, 420, '🔁 `this.refreshAll()` never goes through the proxy', 'bad', { keys: [...enter(17), ...exit(24)] }),
  ],
  [
    [0.3, 'A real incident. A catalog service preloads prices at startup. After a crash mid-startup, half the price rows are written and half are missing, as if there were no transaction.'],
    [9, 'Place the call on the lifecycle. `@PostConstruct` runs before the proxy exists, so Spring calls the raw object. No proxy, no transaction.'],
    [17, 'And even later, warmUp calls refreshAll on `this`. A call on this never goes through the proxy either.'],
    [24, 'The fix: warm up from another bean, on `ApplicationReadyEvent`. It calls through the proxy, so the transaction is real.'],
  ],
);

const recap = recapScene([
  ['🏗️  Spring builds and wires; your class just asks', 'Spring builds and wires your objects. Your class just asks for what it needs.'],
  ['🔨  Constructor injection by default', 'Use constructor injection by default.'],
  ['📐  Definitions first, then instances', 'Bean definitions come first, then the instances.'],
  ['🎁  Proxies are wrapped after @PostConstruct', 'Proxies are wrapped after @PostConstruct, so never rely on them inside it.'],
  ['🪞  Short-lived into long-lived → scoped proxy', 'A short-lived bean inside a long-lived one needs a scoped proxy.'],
  ['🔁  Circular dependency? Extract a bean, don’t re-enable', 'For a circular dependency, extract a bean. Don’t re-enable cycles.'],
]);

const outro = outroScene({
  lab: 'Bean lifecycle stepper',
  blurb: 'step a bean from blueprint to proxy to shutdown',
  said: 'Now try it yourself: open the bean lifecycle stepper on The Java Loom, and step a bean from blueprint to shutdown.',
});

const spec: ExplainerSpec = {
  slug: 'ioc-bean-lifecycle',
  title: 'IoC Container & Bean Lifecycle',
  subtitle: 'How Spring builds, wires and wraps your objects',
  scenes: [intro, contractor, passes, lifecycle, scopes, cycles, incident, recap, outro],
};

export default spec;
