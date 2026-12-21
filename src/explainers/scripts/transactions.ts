import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, introScene, line, outroScene, panel, recapScene, scene, txt } from '../kit';

/*
 * Spring transactions, explained from zero.
 * All-or-nothing, the thread-bound transaction, propagation and the pool deadlock, rollback rules and
 * rollback-only, and the flash-sale lost-update incident from the lesson.
 */

const intro = introScene({
  title: 'Transactions\n**Deep Dive**',
  subtitle: 'All or nothing, and the races it doesn’t stop',
  emoji: '📋 🔗 ↩️ 🔒 🛒',
  say: [
    [0.3, 'Spring transactions, explained from zero.'],
    [3, 'What `@Transactional` really does, the rollback that didn’t happen, and the race that oversold a flash sale.'],
  ],
});

/* ---------- 1. all or nothing ---------- */
const bank = scene(
  'bank-form',
  'All or nothing',
  24,
  [
    panel('tx', 85, 64, 1110, 300, '📋 one transaction · all or nothing', 'spring', { keys: enter(3) }),
    box('sav', 130, 130, 320, 120, 'Savings', {
      sub: '€500',
      tone: 'b',
      keys: [...enter(0.5), at(6, { sub: '€400 · debited', glow: true }), at(8, { glow: false }), at(14, { sub: '€500 · restored', tone: 'ok' })],
    }),
    box('cur', 830, 130, 320, 120, 'Current', { sub: '€200', tone: 'b', keys: [...enter(0.8), at(12, { sub: '💥 crash before credit', tone: 'bad' })] }),
    arrow('mv', 455, 190, 825, 190, { tone: 'spring', text: '€100', keys: drawIn(6.5) }),
    chip('rb', 130, 290, '↩ ROLLBACK: both steps undone', 'warn', { keys: enter(14) }),
    line('race', 430, 'but two clerks on the **same account** can still lose an update', 24, { tone: 'warn', keys: enter(19) }),
  ],
  [
    [0.3, 'A transaction groups several database changes, so they either all happen, or none do.'],
    [3, 'Think of a bank transfer form. Moving a hundred euros takes two steps.'],
    [6, 'Debit savings. Then credit current.'],
    [12, 'If anything fails between the two steps, the transaction rolls back, and both are undone.'],
    [19, 'But a transaction alone doesn’t stop two clerks working on the same account. Remember that. It comes back.'],
  ],
);

/* ---------- 2. bound to the thread ---------- */
const JOIN = ['orderRepo.save()', 'jdbcTemplate.update()', 'stockRepo.save()'];
const thread = scene(
  'thread-bound',
  'A transaction lives on one thread',
  27,
  [
    chip('ti', 85, 70, '📝 TransactionInterceptor', 'spring', { size: 22, keys: enter(0.5) }),
    chip('tm', 480, 70, '🏦 JpaTransactionManager', 'spring', { size: 22, keys: enter(2) }),
    chip('cn', 860, 70, '🔌 connection', 'info', { size: 22, keys: enter(4) }),
    arrow('a1', 435, 92, 476, 92, { tone: 'spring', keys: drawIn(2) }),
    arrow('a2', 805, 92, 856, 92, { tone: 'info', keys: drawIn(4) }),
    panel('th', 85, 150, 1110, 180, '🧵 thread http-nio-exec-1 · its ThreadLocal holds the connection', 'ok', { keys: enter(7) }),
    ...JOIN.map((t, i) => chip(`j${i}`, 130 + i * 360, 240, t, 'info', { size: 22, keys: [...enter(11 + i * 0.6), at(12 + i * 0.6, { badge: 'joins' })] })),
    panel('as', 85, 370, 1110, 150, '🧵 @Async thread · its ThreadLocal is empty', 'bad', { keys: enter(17) }),
    chip('au', 130, 450, 'auditRepo.save()', 'bad', { size: 22, keys: [...enter(18), at(19, { badge: 'no transaction' })] }),
  ],
  [
    [0.3, 'How does Spring know which transaction you’re in? The proxy’s transaction interceptor asks a transaction manager to open one.'],
    [7, 'The manager binds the connection to the current thread, in a ThreadLocal.'],
    [11, 'Any repository or JdbcTemplate call on that same thread finds it, and joins.'],
    [17, 'So a new thread sees nothing. Work inside `@Async`, a CompletableFuture or a parallel stream runs with no transaction at all.'],
  ],
);

/* ---------- 3. propagation ---------- */
const prop = scene(
  'propagation',
  'Propagation: join, or start fresh?',
  32,
  [
    panel('rq', 85, 64, 530, 270, '🔗 REQUIRED · the default', 'spring', { keys: enter(2.5) }),
    box('ro', 125, 120, 450, 70, 'outer() · tx A', { tone: 'spring', size: 22, keys: enter(3) }),
    box('ri', 165, 210, 410, 70, 'inner() · joins tx A', { tone: 'ok', size: 22, keys: enter(4) }),
    txt('rqn', 110, 292, 480, 'one transaction · one connection · one fate', 20, { tone: 'ghost', keys: enter(5) }),
    panel('rn', 665, 64, 530, 270, '🆕 REQUIRES_NEW', 'warn', { keys: enter(9) }),
    box('no', 705, 120, 450, 70, 'outer() · tx A', { tone: 'spring', size: 22, keys: [...enter(9.3), at(10, { badge: '⏸ suspended' })] }),
    box('ni', 745, 210, 410, 70, 'inner() · tx B · 2nd connection', { tone: 'warn', size: 22, keys: enter(10.5) }),
    txt('rnn', 690, 292, 480, 'commits on its own · audit logs', 20, { tone: 'ghost', keys: enter(12) }),
    ...[1, 2, 3, 4].map((n, i) => chip(`t${i}`, 85 + i * 280, 370, `T${n} 🔌 → waits 🔌`, 'bad', { size: 22, w: 262, keys: enter(18 + i * 0.4) })),
    line('dl', 440, 'pool of 4 · 4 requests · each holds one and waits for another: **deadlock**', 22, { tone: 'bad', keys: enter(21) }),
    line('fix', 495, 'fix: size the pool for it, or keep `REQUIRES_NEW` off hot paths', 22, { tone: 'ok', keys: enter(27) }),
  ],
  [
    [0.3, 'Propagation: what happens when one transactional method calls another.'],
    [3, 'The default, REQUIRED, joins the existing transaction. One transaction, one connection, and one fate.'],
    [9, 'REQUIRES_NEW suspends the outer transaction, and starts a fresh one that commits on its own. Handy for audit logs.'],
    [18, 'But it needs a second connection while the first is still held. Four requests, a pool of four: each holds one connection, and waits forever for another.'],
    [27, 'Size the pool for it, or keep REQUIRES_NEW off hot paths.'],
  ],
);

/* ---------- 4. rollback rules ---------- */
const SWALLOW = [
  '@Transactional',
  'void outer() {',
  '    try { inner.save(); }                       // REQUIRED, throws',
  '    catch (Exception e) { log.warn("ignored"); }',
  '}   // COMMIT → UnexpectedRollbackException',
].join('\n');
const rollback = scene(
  'rollback',
  'The rollback that didn’t happen',
  31,
  [
    chip('r1', 85, 70, '💥 RuntimeException, Error → rollback', 'ok', { size: 24, keys: enter(0.5) }),
    chip('r2', 85, 130, '📄 checked Exception → **commit**', 'bad', { size: 24, keys: enter(5) }),
    chip('r3', 640, 130, 'fix: rollbackFor = Exception.class', 'info', { size: 22, keys: enter(9) }),
    code('src', 85, 210, 1110, codeH(5, 20), SWALLOW, { size: 20, keys: [...enter(13), at(14, { hl: 2 }), at(18, { hl: 3 }), at(23, { hl: 4 })] }),
    chip('ro', 85, 420, '🚫 shared transaction marked rollback-only', 'bad', { size: 22, keys: enter(18.5) }),
    line('fix', 495, 'don’t swallow · or give the risky part its own transaction', 22, { tone: 'ok', keys: enter(26) }),
  ],
  [
    [0.3, 'Which exceptions roll back? By default, only unchecked ones: RuntimeException, and Error.'],
    [5, 'Throw a checked exception, and Spring commits. Half-finished data is saved.'],
    [9, 'Add rollbackFor, or throw unchecked exceptions.'],
    [13, 'Now a trap. outer calls inner, which joins the same transaction, and throws.'],
    [18, 'The interceptor marks the shared transaction rollback-only. outer catches the exception, and carries on.'],
    [23, 'At commit, Spring rolls back anyway, and throws UnexpectedRollbackException. Don’t swallow it, or give the risky part its own transaction.'],
  ],
);

/* ---------- 5. the flash sale ---------- */
const race = scene(
  'flash-sale',
  'The flash sale that oversold',
  38,
  [
    chip('sym', 85, 64, '🛒 5 in stock · 9 sold · table still says 4', 'bad', { w: 620, keys: [...enter(0.5), at(37, { text: '✅ 0 rows updated = out of stock', tone: 'ok' })] }),
    ...Array.from({ length: 9 }, (_, i) =>
      box(`b${i}`, 85 + i * 122, 140, 110, 70, `buyer ${i + 1}`, {
        size: 18,
        tone: 'none',
        keys: [...enter(6 + i * 0.15), at(8, { sub: 'reads 5', tone: 'info' }), at(11, { sub: 'writes 4', tone: 'bad' })],
      }),
    ),
    box('stock', 490, 250, 300, 80, 'product.stock', {
      sub: '5',
      tone: 'b',
      size: 22,
      keys: [...enter(6), at(11.5, { sub: '4', tone: 'bad', badge: '8 updates lost' })],
    }),
    chip('f1', 85, 375, '🧮 atomic: SET stock = stock - :q WHERE stock >= :q', 'ok', { size: 22, keys: enter(22) }),
    chip('f2', 85, 430, '🔢 optimistic: @Version → conflict → retry or 409', 'info', { size: 22, keys: enter(28) }),
    chip('f3', 85, 485, '🔒 pessimistic: SELECT … FOR UPDATE · keep it short', 'warn', { size: 22, keys: enter(33) }),
  ],
  [
    [0.3, 'A real incident. In a flash sale, a product with five in stock sold nine units. And the stock table still says four.'],
    [6, 'The code reads the product, checks the stock, and saves stock minus one. Nine requests read five at the same moment.'],
    [11, 'Each one passes the check, and each writes four. Every transaction is fine on its own. Together, eight updates are lost.'],
    [18, 'Transactions give you all or nothing, not protection from this race. Pick a fix by contention.'],
    [22, 'For a hot counter, let the database do the maths with a conditional update, and check the row count.'],
    [28, 'For user edits, a version column: the losing writer gets an exception, and retries, or returns a 409.'],
    [33, 'Or lock the row with select for update, and keep the transaction short.'],
  ],
);

/* ---------- 6. keep it short ---------- */
const RULES: [string, 'ok' | 'info' | 'warn'][] = [
  ['📤 DB write + message: the transactional outbox', 'ok'],
  ['👓 readOnly = true on queries', 'info'],
  ['🪟 spring.jpa.open-in-view=false', 'warn'],
];
const short = scene(
  'keep-short',
  'Keep transactions short',
  24,
  [
    box('tx', 85, 80, 1110, 100, 'BEGIN · save order · 🌐 call payments API (3 s) · COMMIT', {
      sub: 'connection and row locks held the whole time',
      tone: 'warn',
      size: 24,
      keys: [...enter(0.5), at(3, { glow: true }), at(9, { glow: false })],
    }),
    chip('nr', 85, 210, '↩ and you can’t roll back the HTTP call', 'bad', { size: 22, keys: enter(7) }),
    ...RULES.map(([t, tone], i) => chip(`r${i}`, 85, 300 + i * 65, t, tone, { size: 24, keys: enter([11, 15, 19][i]) })),
  ],
  [
    [0.3, 'Last rule: keep transactions short.'],
    [2, 'An HTTP call inside a transaction holds a database connection, and row locks, while you wait on the network.'],
    [7, 'And you can’t roll back the HTTP call.'],
    [11, 'For a database write plus a message, use the transactional outbox.'],
    [15, 'Mark queries read-only, so Hibernate skips dirty checking.'],
    [19, 'And turn off open-in-view, which holds a connection for the whole web request.'],
  ],
);

const recap = recapScene([
  ['📋  A transaction is all or nothing, on one thread', 'A transaction is all or nothing, and it lives on one thread.'],
  ['🔗  REQUIRED joins; REQUIRES_NEW needs a second connection', 'REQUIRED joins. REQUIRES_NEW takes a second connection.'],
  ['📄  Checked exceptions commit unless you say rollbackFor', 'Checked exceptions commit, unless you say rollbackFor.'],
  ['🚫  Swallowed inner failures: UnexpectedRollbackException', 'Swallow an inner failure, and you get UnexpectedRollbackException.'],
  ['🛒  Lost updates need atomic SQL, @Version or a row lock', 'Lost updates need atomic SQL, a version column, or a row lock.'],
  ['🐢  No network calls inside a transaction', 'And no network calls inside a transaction.'],
]);

const outro = outroScene({
  lab: 'Transaction race lab',
  blurb: 'race two withdrawals and try each fix',
  said: 'Now try it yourself: open the transaction race lab on The Java Loom, race two withdrawals, and try each fix.',
});

const spec: ExplainerSpec = {
  slug: 'transactions',
  title: 'Transactions Deep Dive',
  subtitle: 'All or nothing, and the races it doesn’t stop',
  scenes: [intro, bank, thread, prop, rollback, race, short, recap, outro],
};

export default spec;
