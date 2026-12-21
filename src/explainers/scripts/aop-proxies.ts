import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, panel, recapScene, scene, txt } from '../kit';

/*
 * Spring AOP and proxies, explained from zero.
 * The receptionist analogy, JDK vs CGLIB proxies, the self-invocation trap, writing an @Around
 * aspect, and the retry-inside-the-transaction incident from the lesson.
 */

const intro = introScene({
  title: 'AOP\n& **Proxies**',
  subtitle: 'The receptionist in front of every Spring bean',
  emoji: '🛎️ 🎁 🔁 🔒 ⏱️',
  say: [
    [0.3, 'Spring AOP and proxies, explained from zero.'],
    [3, 'How one annotation adds transactions, caching and security, and why it sometimes silently does nothing.'],
  ],
});

/* ---------- 1. the receptionist ---------- */
const ANNOS: [string, number][] = [
  ['@Transactional', 85],
  ['@Cacheable', 296],
  ['@PreAuthorize', 462],
  ['@Retryable', 662],
  ['@Async', 828],
  ['@Timed', 949],
];
const reception = scene(
  'receptionist',
  'A receptionist in front of your bean',
  29,
  [
    box('caller', 60, 200, 190, 90, 'OrderController', { sub: 'the caller', tone: 'none', size: 22, keys: enter(0.5) }),
    panel('proxy', 300, 150, 630, 200, '🛎️ proxy · OrderService$$SpringCGLIB$$0', 'warn', { keys: enter(6) }),
    chip('i1', 330, 230, '🔒 security', 'warn', { keys: [...enter(10), at(10.3, { glow: true }), at(12, { glow: false })] }),
    chip('i2', 520, 230, '📝 BEGIN tx', 'spring', { keys: [...enter(11), at(11.3, { glow: true }), at(13, { glow: false }), at(17.5, { text: '📝 COMMIT' })] }),
    chip('i3', 710, 230, '🗄️ cache', 'info', { keys: [...enter(12), at(12.3, { glow: true }), at(14, { glow: false })] }),
    box('target', 980, 200, 240, 90, 'OrderService', { sub: 'your real code', tone: 'ok', size: 22, keys: [...enter(1), at(17, { glow: true }), at(19, { glow: false })] }),
    arrow('a1', 252, 245, 298, 245, { tone: 'warn', keys: drawIn(6.5) }),
    arrow('a2', 932, 245, 978, 245, { tone: 'ok', keys: drawIn(16.5) }),
    txt('out', 300, 370, 630, '↩ on the way out: **commit**, or **roll back** on an exception', 22, { keys: enter(18) }),
    ...ANNOS.map(([t, x], i) => chip(`n${i}`, x, 470, t, 'spring', { size: 20, keys: enter(23 + i * 0.3) })),
  ],
  [
    [0.3, 'How does `@Transactional` actually start a transaction? Spring puts a **proxy** in front of your bean, like a receptionist.'],
    [6, 'Your controller never talks to the real bean. It holds the proxy.'],
    [10, 'The proxy runs the extra behaviour first: it checks security, begins the transaction, and looks in the cache.'],
    [17, 'Then it calls your real method. On the way out, it commits, or rolls back on an exception.'],
    [23, 'Transactions, caching, security, retries, async, metrics: all of it works through proxies.'],
  ],
);

/* ---------- 2. JDK vs CGLIB ---------- */
const kinds = scene(
  'jdk-vs-cglib',
  'Two ways to build a proxy',
  23,
  [
    panel('jdk', 85, 64, 530, 420, '☕ JDK dynamic proxy', 'b', { keys: enter(3) }),
    box('if', 150, 130, 400, 80, 'OrderOps', { sub: '«interface»', tone: 'b', size: 24, keys: enter(3.3) }),
    box('jp', 150, 300, 400, 80, '$Proxy42', { sub: 'implements OrderOps', tone: 'warn', size: 24, keys: enter(4) }),
    arrow('ji', 350, 298, 350, 212, { tone: 'b', text: 'implements', keys: drawIn(4.5) }),
    txt('jn', 110, 410, 480, 'only methods on the interface', 22, { tone: 'ghost', keys: enter(6) }),
    panel('cg', 665, 64, 530, 420, '🧬 CGLIB · Spring Boot’s default', 'ok', { keys: enter(9) }),
    box('cls', 730, 130, 400, 80, 'OrderService', { sub: 'your class', tone: 'ok', size: 24, keys: enter(9.3) }),
    box('sub', 730, 300, 400, 80, 'OrderService$$SpringCGLIB$$0', { sub: 'extends OrderService', tone: 'warn', size: 22, keys: enter(10) }),
    arrow('ce', 930, 298, 930, 212, { tone: 'ok', text: 'extends', keys: drawIn(10.5) }),
    chip('fin', 690, 400, '✗ final or private: not intercepted', 'bad', { size: 22, keys: enter(15) }),
  ],
  [
    [0.3, 'Spring builds the proxy one of two ways.'],
    [3, 'A **JDK dynamic proxy** implements your interface. So it can only intercept methods on that interface.'],
    [9, '**CGLIB**, Spring Boot’s default, generates a subclass of your class, and overrides each method.'],
    [15, 'A subclass can’t override `final` or `private` methods. Put `@Transactional` on one, and it’s silently ignored.'],
  ],
);

/* ---------- 3. self-invocation ---------- */
const SELF = [
  '@Service class OrderService {',
  '    public void placeAll(List<Order> orders) {',
  '        orders.forEach(this::place);             // `this` is the raw bean',
  '    }',
  '    @Transactional(propagation = REQUIRES_NEW)',
  '    public void place(Order o) { … }',
  '}',
].join('\n');
const selfCall = scene(
  'self-invocation',
  'The self-invocation trap',
  31,
  [
    code('src', 85, 56, 1110, codeH(7, 18), SELF, { size: 18, keys: [...enter(0.3), at(4, { hl: 1 }), at(7, { hl: 2 }), at(17, { hl: 4 }), at(22, { hl: -1 })] }),
    box('c', 85, 360, 200, 80, 'caller', { tone: 'none', size: 22, keys: enter(3.5) }),
    box('p', 360, 360, 200, 80, '🛎️ proxy', { tone: 'warn', size: 22, keys: enter(3.7) }),
    panel('t', 640, 290, 555, 190, 'OrderService · the raw bean', 'ok', { keys: enter(3.9) }),
    chip('pa', 670, 380, 'placeAll()', 'ok', { keys: enter(4.2) }),
    chip('pl', 990, 380, 'place()', 'none', { keys: [...enter(4.4), at(10, { badge: 'no new tx', tone: 'bad' })] }),
    arrow('cp', 287, 400, 358, 400, { tone: 'warn', keys: drawIn(4.5) }),
    arrow('pt', 562, 400, 666, 400, { tone: 'ok', keys: drawIn(5) }),
    arrow('self', 830, 402, 986, 402, { tone: 'bad', text: 'this.place()', keys: drawIn(7.5) }),
    line('fix', 520, 'fix: move `place()` to **another bean** · or use `TransactionTemplate`', 24, { tone: 'ok', keys: enter(22) }),
  ],
  [
    [0.3, 'Now the trap behind most “my annotation doesn’t work” questions.'],
    [4, 'placeAll comes in through the proxy. Fine. But inside, it calls place on `this`.'],
    [10, '`this` is the raw bean, not the proxy. Nobody passes the reception desk, so no new transaction starts.'],
    [17, 'It’s the same trap for `@Async`, `@Cacheable`, `@Retryable` and `@PreAuthorize`.'],
    [22, 'The best fix: move the method to another bean, so the call goes through a proxy. Or use TransactionTemplate in code.'],
  ],
);

/* ---------- 4. writing an aspect ---------- */
const ASPECT = [
  '@Around("@annotation(audited)")',
  'Object around(ProceedingJoinPoint pjp, Audited audited) throws Throwable {',
  '    long start = System.nanoTime();',
  '    try {',
  '        Object result = pjp.proceed();                  // the real method',
  '        audit.success(audited.action(), elapsed(start));',
  '        return result;',
  '    } catch (Throwable t) {',
  '        audit.failure(audited.action(), t, elapsed(start));',
  '        throw t;                                        // never swallow',
  '    }',
  '}',
].join('\n');
const aspect = scene(
  'around-advice',
  'Writing an @Around aspect',
  27,
  [
    code('src', 85, 56, 1110, codeH(12, 18), ASPECT, { size: 18, keys: [...enter(0.3), at(5, { hl: 0 }), at(8, { hl: 1 }), at(11, { hl: 4 }), at(16, { hl: 9 }), at(21, { hl: -1 })] }),
    chip('pc', 85, 440, '🎯 pointcut: which methods', 'info', { keys: enter(5) }),
    chip('ad', 610, 440, '🧩 advice: what runs around it', 'info', { keys: enter(8) }),
    line('use', 520, 'for cross-cutting concerns: audit, metrics, security · **not** business logic', 22, { tone: 'warn', keys: enter(21) }),
  ],
  [
    [0.3, 'You can write your own aspect. This one audits any method annotated with Audited.'],
    [5, 'The **pointcut** chooses which methods. The **advice** is the code that runs around them.'],
    [11, '`proceed` calls the real method. Time it, and record the result.'],
    [16, 'And if it throws, record the failure, then rethrow. Never swallow the exception.'],
    [21, 'Keep aspects for cross-cutting concerns, like auditing, metrics and security. Not for business logic.'],
  ],
);

/* ---------- 5. retries inside a transaction ---------- */
const incident = scene(
  'retry-order',
  'Retries that made it worse',
  34,
  [
    chip('sym', 85, 64, '💥 UnexpectedRollbackException on every retry', 'bad', { w: 560, keys: [...enter(0.5), at(30, { text: '✅ retries succeed', tone: 'ok' })] }),
    panel('outer', 85, 130, 1110, 260, '📝 TransactionInterceptor · BEGIN', 'spring', {
      keys: [...enter(9), at(16, { badge: 'rollback-only' }), at(24, { text: '🔁 RetryInterceptor · OrderFacade', tone: 'warn', badge: '' })],
    }),
    panel('inner', 130, 190, 1020, 160, '🔁 RetryInterceptor', 'warn', { keys: [...enter(9.5), at(24, { text: '📝 a new transaction for each attempt', tone: 'spring' })] }),
    chip('a1', 170, 260, '❌ attempt 1', 'bad', { w: 360, keys: [...enter(15), at(24, { text: '❌ attempt 1 · rolled back' })] }),
    chip('a2', 580, 260, '🔁 attempt 2', 'none', { w: 360, keys: [...enter(18), at(24, { text: '✅ attempt 2 · committed', tone: 'ok' })] }),
    chip('err', 85, 420, '💥 COMMIT → transaction was rollback-only', 'bad', { keys: [...enter(20), ...exit(24)] }),
    line('fix', 520, 'retry must **wrap** the transaction · simplest: retry on a facade bean', 24, { tone: 'ok', keys: enter(26) }),
  ],
  [
    [0.3, 'A real incident. An order service retries placeOrder on an optimistic locking failure. But every retried order fails with UnexpectedRollbackException.'],
    [9, 'Draw the interceptor chain. The transaction interceptor ran outside, and the retry ran inside it.'],
    [15, 'Attempt one fails, and marks the shared transaction rollback-only. Attempt two runs in that same doomed transaction. It succeeds, then the commit fails.'],
    [24, 'Retry must wrap the transaction, so each attempt gets a fresh one. Simplest: put the retry on a facade bean that calls the transactional service.'],
  ],
);

const recap = recapScene([
  ['🛎️  Callers hold the proxy, not your bean', 'Callers hold the proxy, not your bean.'],
  ['🧬  CGLIB by default: final and private aren’t intercepted', 'CGLIB is the default, so final and private methods aren’t intercepted.'],
  ['🔁  this.method() skips the proxy: use another bean', 'A call on this skips the proxy. Move the method to another bean.'],
  ['🎯  Pointcut picks the methods; advice runs around them', 'The pointcut picks the methods, and the advice runs around them.'],
  ['📐  Order matters: retry must wrap the transaction', 'Order matters: retry must wrap the transaction.'],
  ['🧭  Aspects for cross-cutting concerns, not business logic', 'Use aspects for cross-cutting concerns, not business logic.'],
]);

const outro = outroScene({
  lab: 'Proxy call lab',
  blurb: 'send calls through the proxy, and around it',
  said: 'Now try it yourself: open the proxy call lab on The Java Loom, and see which calls go through the proxy, and which go around it.',
});

const spec: ExplainerSpec = {
  slug: 'aop-proxies',
  title: 'AOP & Proxies',
  subtitle: 'The receptionist in front of every Spring bean',
  scenes: [intro, reception, kinds, selfCall, aspect, incident, recap, outro],
};

export default spec;
