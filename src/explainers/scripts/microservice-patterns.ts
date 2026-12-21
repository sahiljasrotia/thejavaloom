import type { ExplainerSpec } from "../engine";
import {
  arrow,
  at,
  box,
  chip,
  code,
  codeH,
  drawIn,
  enter,
  introScene,
  line,
  outroScene,
  panel,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Microservice data patterns, explained from zero.
 * The holiday booking analogy, the dual-write problem, the transactional outbox, the order saga with
 * compensations, idempotent consumers, and CQRS.
 */

const intro = introScene({
  title: "Saga, Outbox\n& **CQRS**",
  subtitle: "Consistent data without one big transaction",
  emoji: "✈️ 📤 🧩 🔁 🪞",
  say: [
    [0.3, "Microservice data patterns, explained from zero."],
    [
      3,
      "How services stay consistent when each one owns its own database, and there’s no transaction that spans them all.",
    ],
  ],
});

/* ---------- 1. booking a holiday ---------- */
const TRIP: [string, string, number][] = [
  ["✈️ flight", "airline A", 3],
  ["🏨 hotel", "hotel chain B", 4],
  ["🚗 car", "rental firm C", 5],
];
const holiday = scene(
  "holiday",
  "Booking a holiday across three companies",
  30,
  [
    ...TRIP.map(([t, sub, a], i) =>
      box(`b${i}`, 85 + i * 380, 64, 350, 100, t, {
        sub,
        tone: "ok",
        size: 28,
        keys: [
          ...enter(a),
          ...(i === 2 ? [at(9, { tone: "bad", text: "🚗 sold out" })] : []),
          ...(i < 2 ? [at(13 - i * 1.5, { tone: "warn", strike: true })] : []),
        ],
      }),
    ),
    ...[0, 1].map((i) =>
      arrow(`ba${i}`, 437 + i * 380, 114, 463 + i * 380, 114, {
        tone: "spring",
        keys: drawIn(3.5 + i),
      }),
    ),
    chip(
      "no",
      85,
      190,
      "✗ no “book everything or nothing” button across companies",
      "bad",
      { size: 22, keys: enter(6) },
    ),
    chip(
      "comp",
      85,
      250,
      "↩ cancel the hotel, then the flight: compensations",
      "warn",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "ref",
      85,
      310,
      "🔖 a booking reference on every request: sending twice books once",
      "info",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "note",
      85,
      370,
      "📒 note “send hotel request” in the same moment you record the flight",
      "spring",
      { size: 22, keys: enter(22) },
    ),
    line(
      "map",
      450,
      "steps = **saga** · undo = **compensation** · reference = **idempotency** · notebook = **outbox**",
      22,
      { tone: "ghost", keys: enter(26) },
    ),
  ],
  [
    [0.3, "A travel agent books a holiday from three different companies."],
    [3, "A flight, then a hotel, then a car."],
    [
      6,
      "There’s no single button that books everything or nothing across companies.",
    ],
    [9, "So when the car company is sold out..."],
    [
      11,
      "the agent cancels the hotel, then the flight. Those are compensating actions: a business undo, not a rollback.",
    ],
    [
      17,
      "Every request carries a booking reference, so sending it twice still books only one room.",
    ],
    [
      22,
      "And the agent writes “send the hotel request” in a notebook, at the same moment the flight is recorded, so nothing is forgotten after a crash.",
    ],
    [26, "Those four ideas are the whole lesson."],
  ],
);

/* ---------- 2. the dual-write problem ---------- */
const DUAL = `@Transactional
public void placeOrder(Order o) {
    orders.save(o);                               // 1. database
    kafka.send("orders", new OrderCreated(o.id())); // 2. message
}`;
const dual = scene(
  "dual-write",
  "The dual-write problem",
  27,
  [
    code("src", 85, 64, 1110, codeH(5, 20), DUAL, {
      size: 20,
      keys: [
        ...enter(0.5),
        at(2, { hl: 2 }),
        at(4, { hl: 3 }),
        at(9, { hl: -1 }),
      ],
    }),
    box("c1", 85, 260, 540, 110, "💥 crash after the commit", {
      sub: "order saved, no event: nobody reserves stock",
      tone: "bad",
      size: 24,
      keys: enter(7),
    }),
    box("c2", 655, 260, 540, 110, "💥 commit fails after the send", {
      sub: "event sent for an order that doesn’t exist",
      tone: "bad",
      size: 24,
      keys: enter(13),
    }),
    chip(
      "x",
      85,
      400,
      "✗ Kafka and the database can’t commit together: 2PC is fragile",
      "warn",
      { size: 22, keys: enter(19) },
    ),
  ],
  [
    [0.3, "Here’s the naive version."],
    [2, "Save the order in the database..."],
    [4, "then send an event to Kafka."],
    [
      7,
      "If the process dies after the commit but before the send, the order exists and nothing else ever happens.",
    ],
    [
      13,
      "If the send succeeds and the commit then fails, other services act on an order that doesn’t exist.",
    ],
    [
      19,
      "Two systems can’t commit atomically, and distributed transactions are fragile. This is the dual-write problem.",
    ],
  ],
);

/* ---------- 3. the outbox ---------- */
const outbox = scene(
  "outbox",
  "The transactional outbox",
  30,
  [
    panel("tx", 85, 64, 470, 170, "one database transaction", "spring", {
      keys: enter(0.5),
    }),
    box("ord", 105, 110, 200, 100, "orders", {
      sub: "status PENDING",
      tone: "ok",
      size: 24,
      keys: enter(2),
    }),
    box("ob", 335, 110, 200, 100, "📤 outbox", {
      sub: "OrderCreated",
      tone: "ok",
      size: 24,
      keys: enter(3.5),
    }),
    box("relay", 625, 110, 240, 100, "🔁 relay", {
      sub: "poller or CDC",
      tone: "info",
      size: 24,
      keys: enter(9),
    }),
    box("kafka", 935, 110, 260, 100, "Kafka", {
      sub: "orders topic",
      tone: "java",
      size: 24,
      keys: enter(12),
    }),
    arrow("a1", 555, 160, 625, 160, { tone: "spring", keys: drawIn(9.5) }),
    arrow("a2", 865, 160, 935, 160, { tone: "spring", keys: drawIn(12.5) }),
    chip(
      "poll",
      85,
      270,
      "🗳️ poller: SELECT … FOR UPDATE SKIP LOCKED, publish, mark sent",
      "none",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "cdc",
      85,
      330,
      "📼 CDC: Debezium tails the database log into Kafka",
      "none",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "alo",
      85,
      400,
      "✓ published at least once: maybe twice, never zero times",
      "warn",
      { size: 22, keys: enter(23) },
    ),
  ],
  [
    [0.3, "The fix is the transactional outbox."],
    [2, "In one local transaction, save the order..."],
    [
      3.5,
      "and insert an event row into an outbox table. Both commit, or neither does.",
    ],
    [9, "A separate relay reads the outbox..."],
    [12, "and publishes each event to Kafka."],
    [
      15,
      "The relay can be a simple poller, using select for update skip locked...",
    ],
    [19, "or change data capture, like Debezium tailing the database log."],
    [
      23,
      "Either way, an event is published at least once. Maybe twice, but never zero times.",
    ],
  ],
);

/* ---------- 4. the saga ---------- */
const STEPS: [string, string, number][] = [
  ["① reserve stock", "inventory · cheap, can undo", 2],
  ["② charge card", "payment · the pivot", 5],
  ["③ confirm order", "order · retry until done", 9],
];
const saga = scene(
  "saga",
  "An order saga, with compensations",
  36,
  [
    ...STEPS.map(([t, sub, a], i) =>
      box(`s${i}`, 85 + i * 380, 64, 350, 100, t, {
        sub,
        tone: i === 1 ? "warn" : "ok",
        size: 26,
        keys: [
          ...enter(a),
          ...(i === 1
            ? [
                at(14, {
                  tone: "bad",
                  text: "② card declined",
                  sub: "payment · nothing charged",
                }),
              ]
            : []),
          ...(i === 2 ? [at(14, { tone: "ghost" })] : []),
          ...(i === 0
            ? [
                at(17, {
                  tone: "warn",
                  text: "↩ release stock",
                  sub: "inventory · compensation",
                }),
              ]
            : []),
        ],
      }),
    ),
    ...[0, 1].map((i) =>
      arrow(`sa${i}`, 437 + i * 380, 114, 463 + i * 380, 114, {
        tone: "spring",
        keys: drawIn(4 + i * 4),
      }),
    ),
    chip(
      "cancel",
      85,
      190,
      "❌ order CANCELLED · customer told · nothing half-done",
      "bad",
      { size: 22, keys: enter(20) },
    ),
    txt("rules", 85, 260, 1110, "design rules", 22, {
      tone: "ghost",
      keys: enter(24),
    }),
    chip(
      "r1",
      85,
      300,
      "↩ compensations are business undo, and must be idempotent",
      "none",
      { size: 22, keys: enter(24) },
    ),
    chip(
      "r2",
      85,
      360,
      "🔒 PENDING status is a semantic lock while the saga runs",
      "none",
      { size: 22, keys: enter(27) },
    ),
    chip(
      "r3",
      85,
      420,
      "🎼 choreography for 2–4 steps · orchestration (Temporal, Camunda) beyond",
      "info",
      { size: 22, keys: enter(30) },
    ),
  ],
  [
    [0.3, "Now the saga: a chain of local transactions."],
    [
      2,
      "First, reserve stock. It’s cheap, likely to fail, and easy to undo, so it goes first.",
    ],
    [
      5,
      "Then charge the card. This is the pivot: once money moves, it’s hard to take back.",
    ],
    [
      9,
      "After the pivot, only steps that will succeed if you retry them, like confirming the order.",
    ],
    [14, "Suppose the card is declined."],
    [17, "Run the compensations in reverse: release the stock..."],
    [20, "and cancel the order. Nothing is left half-done."],
    [
      24,
      "The rules: compensations are business undo, and must be safe to run twice.",
    ],
    [
      27,
      "A pending status acts as a lock, so nothing else touches the order mid-saga.",
    ],
    [
      30,
      "Use choreography, with services reacting to events, for a few steps. Use an orchestrator for anything longer, with timeouts and human steps.",
    ],
  ],
);

/* ---------- 5. idempotent consumers ---------- */
const IDEM = `@KafkaListener(topics = "payments")
@Transactional
public void on(PaymentCharged e) {
    if (!processed.insertIfAbsent(e.eventId())) return;  // seen it
    orders.confirm(e.orderId());
}`;
const idem = scene(
  "idempotent",
  "At least once, processed once",
  27,
  [
    chip("ev1", 85, 64, "📨 PaymentCharged #e-71", "info", {
      size: 22,
      keys: enter(0.5),
    }),
    chip("ev2", 450, 64, "📨 PaymentCharged #e-71 (again)", "warn", {
      size: 22,
      keys: enter(3),
    }),
    code("src", 85, 130, 1110, codeH(6, 20), IDEM, {
      size: 20,
      keys: [
        ...enter(6),
        at(8, { hl: 3 }),
        at(13, { hl: 4 }),
        at(17, { hl: -1 }),
      ],
    }),
    chip(
      "uq",
      85,
      360,
      "🔑 a unique constraint on event_id, in the same transaction",
      "ok",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "nat",
      85,
      420,
      "✓ or naturally idempotent: upsert · “set PAID if PENDING” · versions",
      "ok",
      { size: 22, keys: enter(21) },
    ),
  ],
  [
    [0.3, "Because events arrive at least once..."],
    [3, "the same payment event can arrive twice."],
    [6, "So every consumer must be idempotent."],
    [
      8,
      "Record each event ID as you process it. If it’s already there, return.",
    ],
    [13, "Otherwise, do the work, in the same transaction."],
    [
      17,
      "A unique constraint on the event ID makes this safe even with two consumers racing.",
    ],
    [
      21,
      "Or make the operation naturally idempotent: an upsert, or “set paid only if it’s still pending”.",
    ],
  ],
);

/* ---------- 6. CQRS ---------- */
const READS: [string, Tone][] = [
  ["🔎 search · Elasticsearch", "info"],
  ["📊 dashboard · materialized view", "info"],
  ["⚡ hot reads · Redis", "info"],
];
const cqrs = scene(
  "cqrs",
  "CQRS: separate writes from reads",
  30,
  [
    box("w", 85, 64, 330, 150, "✍️ write model", {
      sub: "normalized · enforces the rules",
      tone: "spring",
      size: 26,
      keys: enter(0.5),
    }),
    box("ev", 475, 104, 200, 70, "events", {
      tone: "java",
      size: 24,
      keys: enter(4),
    }),
    arrow("wa", 415, 139, 475, 139, { tone: "spring", keys: drawIn(4) }),
    ...READS.map(([t, tone], i) =>
      box(`r${i}`, 755, 64 + i * 55, 440, 46, t, {
        tone,
        size: 20,
        keys: enter(6 + i * 0.7),
      }),
    ),
    arrow("ra", 675, 139, 755, 139, { tone: "spring", keys: drawIn(6) }),
    chip("cost", 85, 260, "⏳ cost: reads are eventually consistent", "warn", {
      size: 22,
      keys: enter(12),
    }),
    chip(
      "ryw",
      85,
      320,
      "↩ read your own writes: return the new state from the command",
      "ok",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "es",
      85,
      390,
      "📜 event sourcing: state = replay of an event log · ledgers, audit",
      "none",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "nd",
      85,
      450,
      "✗ neither is a default: use them where they pay off",
      "bad",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [
      0.3,
      "CQRS splits the model that accepts writes from the models that serve reads.",
    ],
    [4, "The write side publishes events..."],
    [
      6,
      "and each read model is built from them, shaped for exactly one kind of query.",
    ],
    [
      12,
      "The cost: reads are eventually consistent, so they can be a moment behind.",
    ],
    [
      16,
      "Handle “read your own writes” by returning the new state straight from the command.",
    ],
    [
      21,
      "Event sourcing goes further: state is a replay of an append-only event log. Great for ledgers and audit.",
    ],
    [25, "Neither is a default. Use them where they pay off."],
  ],
);

const recap = recapScene([
  [
    "🤔  Modular monolith first; split by bounded context",
    "Start with a modular monolith, and split along bounded contexts.",
  ],
  [
    "📤  Never dual-write: use the transactional outbox",
    "Never dual-write. Use the transactional outbox.",
  ],
  [
    "🧩  Saga: local steps + compensations in reverse",
    "A saga is local steps, with compensations in reverse.",
  ],
  [
    "⚖️  Cheap steps first, pivot, then retryable steps",
    "Cheap steps first, then the pivot, then retryable steps.",
  ],
  [
    "🔁  At least once → idempotent consumers",
    "Delivery is at least once, so consumers must be idempotent.",
  ],
  [
    "🪞  CQRS and event sourcing are tools, not defaults",
    "And CQRS is a tool, not a default.",
  ],
]);

const outro = outroScene({
  lab: "Saga & outbox lab",
  blurb: "break a saga and watch it compensate",
  said: "Now try it yourself: open the saga and outbox lab on The Java Loom, and watch a saga compensate.",
});

const spec: ExplainerSpec = {
  slug: "microservice-patterns",
  title: "Saga, Outbox & CQRS",
  subtitle: "Consistent data without one big transaction",
  scenes: [intro, holiday, dual, outbox, saga, idem, cqrs, recap, outro],
};

export default spec;
