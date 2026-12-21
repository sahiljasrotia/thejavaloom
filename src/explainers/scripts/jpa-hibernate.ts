import type { ExplainerSpec } from '../engine';
import { arrow, at, box, chip, code, codeH, drawIn, enter, exit, introScene, line, outroScene, panel, recapScene, scene, txt } from '../kit';
import type { Tone } from '../kit';

/*
 * JPA and Hibernate, explained from zero.
 * The persistence context as a librarian's desk, dirty checking, N+1 and its fixes, fetch defaults and
 * LazyInitializationException, batching writes, and the orders page that ran 501 queries.
 */

const intro = introScene({
  title: 'JPA &\n**Hibernate**',
  subtitle: 'Count the queries before they count you',
  emoji: '📚 ✏️ 🔁 🐢 ⚡',
  say: [
    [0.3, 'JPA and Hibernate, explained from zero.'],
    [3, 'What the persistence context really does, where hidden queries come from, and how one page went from five hundred queries to one.'],
  ],
});

/* ---------- 1. the librarian's desk ---------- */
const desk = scene(
  'librarian',
  'The persistence context is a desk',
  30,
  [
    box('db', 85, 80, 260, 120, '🗄️ database', { sub: 'the stacks', tone: 'b', size: 24, keys: enter(0.5) }),
    panel('pc', 470, 64, 725, 250, '📚 persistence context · this transaction’s desk', 'spring', { keys: enter(2) }),
    box('o42', 510, 130, 300, 90, 'Order #42', {
      sub: 'status = NEW',
      tone: 'none',
      size: 22,
      keys: [...enter(4), at(12, { sub: '✏️ status = PAID', tone: 'warn' }), at(20, { sub: 'status = PAID', tone: 'ok' })],
    }),
    box('snap', 850, 130, 300, 90, '📸 snapshot', { sub: 'status = NEW', tone: 'ghost', size: 22, keys: enter(5) }),
    arrow('load', 347, 140, 506, 160, { tone: 'b', text: 'find(42)', keys: drawIn(3.5) }),
    chip('same', 510, 245, '🔁 find(42) again → same object, no query', 'info', { size: 20, keys: enter(8) }),
    chip('dirty', 85, 350, '🔍 at flush: compare with the snapshot → UPDATE orders SET status = …', 'warn', { size: 22, keys: enter(15) }),
    line('nosave', 430, 'no `save()` needed for a managed entity', 24, { tone: 'ok', keys: enter(20) }),
    line('clear', 495, 'transaction ends → the desk is cleared', 22, { tone: 'ghost', keys: enter(25) }),
  ],
  [
    [0.3, 'Hibernate works like a librarian’s desk. You ask for order forty-two, and it’s fetched from the stacks, the database.'],
    [4, 'It stays on the desk for this transaction: the persistence context. Hibernate also keeps a snapshot of how it looked.'],
    [8, 'Ask for it again, and you get the same object, with no second query.'],
    [12, 'Now change a field. You don’t call save.'],
    [15, 'At flush, Hibernate compares every entity on the desk with its snapshot, and writes an update for what changed. That’s dirty checking.'],
    [20, 'So a managed entity needs no save call.'],
    [25, 'When the transaction ends, the desk is cleared.'],
  ],
);

/* ---------- 2. N + 1 ---------- */
const NPLUS = ['List<Order> orders = orderRepo.findAll();       // 1 query', 'orders.forEach(o -> o.getLines().size());       // + 1 query per order'].join('\n');
const FIX: [string, string, Tone, number][] = [
  ['🔗 fetch join · @EntityGraph', 'one query, lines included', 'ok', 15],
  ['📦 default_batch_fetch_size=50', '100 lazy loads → 2 IN queries', 'ok', 19],
  ['🧾 DTO projection', 'only the columns the screen needs', 'ok', 23],
];
const nplus = scene(
  'n-plus-one',
  'The N+1 problem',
  30,
  [
    code('src', 85, 64, 1110, codeH(2, 20), NPLUS, { size: 20, keys: [...enter(0.5), at(2, { hl: 0 }), at(5, { hl: 1 }), at(12, { hl: -1 })] }),
    chip('q1', 85, 180, 'SELECT * FROM orders', 'info', { size: 20, keys: [...enter(2.5), ...exit(14)] }),
    ...Array.from({ length: 10 }, (_, i) =>
      chip(`q${i + 2}`, 85 + (i % 5) * 222, 232 + Math.floor(i / 5) * 50, `lines of order ${i + 1}`, 'bad', { size: 18, w: 210, keys: [...enter(5.5 + i * 0.25), ...exit(14)] }),
    ),
    chip('more', 85, 340, '… × 100 orders = 101 queries', 'bad', { size: 22, keys: [...enter(9), ...exit(14)] }),
    ...FIX.map(([t, sub, tone, a], i) => box(`fx${i}`, 85 + i * 375, 180, 355, 90, t, { sub, tone, size: 20, keys: enter(a) })),
    line('detect', 330, 'detect it: count statements in tests, not in production', 22, { tone: 'warn', keys: enter(26) }),
  ],
  [
    [0.3, 'The most common JPA bug. Load all orders: one query.'],
    [5, 'Then touch each order’s lines. Lines are lazy, so each touch is another query.'],
    [9, 'A hundred orders, a hundred and one queries. That’s N plus one.'],
    [15, 'Fix one: a fetch join, or an entity graph, loads the lines in the same query.'],
    [19, 'Fix two: a batch fetch size. Hibernate loads lazy lines for fifty orders at once, with an IN query.'],
    [23, 'Fix three: for read screens, skip entities, and project only the columns you need.'],
    [26, 'And catch it early: assert the number of statements in your tests.'],
  ],
);

/* ---------- 3. fetch defaults ---------- */
const lazy = scene(
  'fetch-defaults',
  'Lazy, eager, and the cleared desk',
  27,
  [
    chip('m1', 85, 70, '@ManyToOne · @OneToOne → EAGER by default', 'bad', { size: 22, keys: [...enter(0.5), at(6, { text: '@ManyToOne(fetch = LAZY) · say it explicitly', tone: 'ok' })] }),
    chip('m2', 85, 130, '@OneToMany · @ManyToMany → LAZY', 'ok', { size: 22, w: 470, keys: enter(3) }),
    box('ctl', 85, 220, 330, 90, 'controller', { sub: 'transaction already ended', tone: 'none', size: 22, keys: enter(10) }),
    arrow('touch', 417, 265, 560, 265, { tone: 'bad', text: 'order.getLines()', keys: drawIn(12) }),
    box('ex', 565, 220, 630, 90, '💥 LazyInitializationException', { sub: 'the desk is already cleared', tone: 'bad', size: 22, keys: enter(13) }),
    chip('bad1', 85, 350, '✗ EAGER everywhere', 'bad', { size: 22, keys: enter(17), strike: true }),
    chip('bad2', 380, 350, '✗ open-in-view', 'bad', { size: 22, keys: enter(18) }),
    line('fix', 445, 'fix: **fetch what the use case needs** in the query', 24, { tone: 'ok', keys: enter(21) }),
  ],
  [
    [0.3, 'Watch the defaults. Many-to-one and one-to-one are eager: they load every time, whether you need them or not.'],
    [6, 'So mark them lazy, explicitly. Collections are already lazy.'],
    [10, 'Now the controller touches a lazy collection, after the transaction ended.'],
    [13, 'The desk is cleared. LazyInitializationException.'],
    [17, 'Don’t fix it by making everything eager, or by turning on open-in-view.'],
    [21, 'Fetch what the use case needs, in the query.'],
  ],
);

/* ---------- 4. batching writes ---------- */
const batch = scene(
  'batching',
  'Inserting 1,000 rows',
  25,
  [
    box('id', 85, 70, 530, 110, 'GenerationType.IDENTITY', { sub: 'the database makes the id on insert', tone: 'bad', size: 24, keys: enter(0.5) }),
    chip('id1', 85, 200, '🐢 1,000 round trips: batching disabled', 'bad', { size: 22, keys: enter(4) }),
    box('seq', 665, 70, 530, 110, 'GenerationType.SEQUENCE', { sub: 'allocationSize = 50: ids reserved ahead', tone: 'ok', size: 24, keys: enter(9) }),
    chip('seq1', 665, 200, '⚡ jdbc.batch_size = 50 → 20 round trips', 'ok', { size: 22, keys: enter(13) }),
    line('bulk', 330, 'bigger loads: `JdbcTemplate.batchUpdate`, Postgres `COPY`', 22, { tone: 'spring', keys: enter(17) }),
    line('clr', 390, 'and flush + clear the context every N rows', 22, { tone: 'warn', keys: enter(20) }),
  ],
  [
    [0.3, 'Writes have a trap too. With identity columns, the database creates the id during the insert.'],
    [4, 'Hibernate needs that id at once, so it can’t batch. A thousand inserts, a thousand round trips.'],
    [9, 'With a sequence, Hibernate reserves fifty ids at a time, ahead of the insert.'],
    [13, 'Now it can batch them: fifty per round trip. Twenty trips instead of a thousand.'],
    [17, 'For bigger loads, use JDBC batch updates, or Postgres COPY.'],
    [20, 'And flush and clear the persistence context every few hundred rows, so memory stays flat.'],
  ],
);

/* ---------- 5. the 501-query page ---------- */
const PROJ = [
  'public record OrderRow(long id, Instant createdAt, String customer, long lines, BigDecimal total) {}',
  '',
  '@Query("""',
  '  select new com.acme.OrderRow(o.id, o.createdAt, c.name, count(l), sum(l.price))',
  '  from Order o join o.customer c join o.lines l',
  '  group by o.id, o.createdAt, c.name order by o.createdAt desc""")',
  'List<OrderRow> recentOrders(Pageable page);',
].join('\n');
const incident = scene(
  'orders-page',
  'The orders page that ran 501 queries',
  36,
  [
    chip('sym', 85, 64, '🐢 recent orders page: 4 seconds', 'bad', { w: 520, size: 24, keys: [...enter(0.5), at(26, { text: '⚡ recent orders page: 60 ms', tone: 'ok' })] }),
    ...(
      [
        ['1 × orders', 'info'],
        ['100 × order lines', 'bad'],
        ['100 × customer (EAGER)', 'bad'],
        ['100 × payments', 'bad'],
        ['… ≈ 500 statements', 'bad'],
      ] as [string, Tone][]
    ).map(([t, tone], i) => chip(`s${i}`, 85 + (i % 3) * 370, 135 + Math.floor(i / 3) * 56, t, tone, { size: 20, w: 350, keys: [...enter(4 + i * 0.8), ...exit(14)] })),
    txt('need', 85, 270, 1110, 'the screen shows: id · date · customer · line count · total', 22, { tone: 'ghost', keys: [...enter(10), ...exit(14)] }),
    code('src', 85, 130, 1110, codeH(7, 17), PROJ, { size: 17, keys: [...enter(14.5), at(15, { hl: 0 }), at(19, { hl: 3 }), at(25, { hl: -1 })] }),
    chip('one', 85, 365, '✅ 1 statement · 100 rows · no entities', 'ok', { size: 22, keys: enter(25) }),
    chip('d1', 85, 425, 'open-in-view: false', 'warn', { size: 20, keys: enter(29) }),
    chip('d2', 345, 425, 'default_batch_fetch_size: 50', 'warn', { size: 20, keys: enter(30) }),
    chip('d3', 735, 425, '🧪 a test asserts the query count', 'info', { size: 20, keys: enter(32) }),
  ],
  [
    [0.3, 'A real incident. The recent orders admin page takes four seconds.'],
    [4, 'Turn on SQL logging. One query for orders, then a hundred for lines, a hundred for the eager customer, a hundred for payments. About five hundred statements.'],
    [10, 'But the screen only shows five columns. It doesn’t need entities at all.'],
    [15, 'So project straight into a record.'],
    [19, 'One query joins, groups and sums, and returns exactly what the screen shows.'],
    [25, 'One statement, a hundred rows. The page drops to sixty milliseconds.'],
    [29, 'Then set safe defaults: open-in-view off, a batch fetch size, and a test that fails if the query count creeps back up.'],
  ],
);

const recap = recapScene([
  ['📚  The persistence context tracks what you loaded', 'The persistence context tracks every entity you loaded.'],
  ['✏️  Managed entities save themselves at flush', 'Managed entities save themselves at flush.'],
  ['🔁  N+1: fetch join, batch size, or projection', 'Fix N plus one with a fetch join, a batch size, or a projection.'],
  ['🐢  @ManyToOne is eager by default: make it lazy', 'Many-to-one is eager by default. Make it lazy.'],
  ['⚡  SEQUENCE ids + jdbc.batch_size for bulk inserts', 'Use sequence ids and a batch size for bulk inserts.'],
  ['🧪  Assert query counts in tests', 'And assert query counts in your tests.'],
]);

const outro = outroScene({
  lab: 'N+1 query lab',
  blurb: 'load orders and watch the query counter',
  said: 'Now try it yourself: open the N plus one query lab on The Java Loom, load some orders, and watch the query counter.',
});

const spec: ExplainerSpec = {
  slug: 'jpa-hibernate',
  title: 'JPA & Hibernate',
  subtitle: 'Count the queries before they count you',
  scenes: [intro, desk, nplus, lazy, batch, incident, recap, outro],
};

export default spec;
