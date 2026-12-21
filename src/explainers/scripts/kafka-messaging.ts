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
  exit,
  introScene,
  line,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Kafka and event-driven Spring, explained from zero.
 * The numbered ledgers, keys and partition ordering, consumer groups and offsets, delivery semantics,
 * poison records and dead-letter topics, and the double emails after every deploy.
 */

const intro = introScene({
  title: "Kafka &\n**Event-Driven Spring**",
  subtitle: "Partitions, offsets, and duplicates by design",
  emoji: "📒 🔑 👥 🔁 ☠️",
  say: [
    [0.3, "Kafka and event-driven Spring, explained from zero."],
    [
      3,
      "How partitions keep order, why duplicates are normal, and what exactly once really means.",
    ],
  ],
});

/* ---------- 1. the ledgers ---------- */
const LEDGERS: [string, string[]][] = [
  ["partition 0", ["#0 order 7", "#1 order 42", "#2 order 42", "#3 order 9"]],
  ["partition 1", ["#0 order 13", "#1 order 5", "#2 order 13"]],
  ["partition 2", ["#0 order 8", "#1 order 21"]],
];
const ledgers = scene(
  "ledgers",
  "A topic is a cabinet of numbered ledgers",
  33,
  [
    ...LEDGERS.map(([p], i) =>
      txt(`p${i}`, 85, 84 + i * 76, 170, p, 22, {
        tone: "ghost",
        keys: enter(2 + i * 0.3),
      }),
    ),
    ...LEDGERS.flatMap(([, rows], i) =>
      rows.map((r, j) =>
        box(`e${i}${j}`, 270 + j * 205, 70 + i * 76, 190, 60, r, {
          tone: r.includes("42") ? "spring" : "none",
          size: 20,
          keys: [
            ...enter(2.5 + i * 0.3 + j * 0.25),
            ...(r.includes("42")
              ? [at(9, { glow: true }), at(13, { glow: false })]
              : []),
          ],
        }),
      ),
    ),
    chip(
      "key",
      85,
      310,
      "🔑 the key picks the ledger: hash(key) % partitions",
      "spring",
      { size: 22, keys: enter(9) },
    ),
    chip(
      "ord",
      85,
      370,
      "✓ order is guaranteed only within one partition",
      "warn",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "ret",
      85,
      430,
      "📆 reading doesn’t delete: entries expire after retention",
      "info",
      { size: 22, keys: enter(18) },
    ),
    line(
      "par",
      510,
      "more partitions = more parallel readers · adding them later remaps keys",
      22,
      { tone: "ghost", keys: enter(24) },
    ),
  ],
  [
    [0.3, "Think of a Kafka topic as a cabinet of ledgers."],
    [
      2,
      "Each ledger is a partition. Entries are only ever appended, each with a line number called an offset.",
    ],
    [
      9,
      "The key decides which ledger an entry goes into. Every event for order forty-two lands in the same partition...",
    ],
    [
      13,
      "so they stay in order. Ordering is guaranteed only within one partition. So key by the thing that must stay in order: the order ID, or the account ID.",
    ],
    [
      18,
      "Reading an entry doesn’t delete it. Entries expire after a retention period, so anyone can replay history.",
    ],
    [
      24,
      "Partitions are also the unit of parallelism. And adding partitions later changes which ledger each key maps to.",
    ],
  ],
);

/* ---------- 2. consumer groups and offsets ---------- */
const groups = scene(
  "groups",
  "Consumer groups keep their own bookmarks",
  33,
  [
    ...[0, 1, 2].map((i) =>
      box(`pp${i}`, 85, 64 + i * 80, 260, 64, `partition ${i}`, {
        tone: "java",
        size: 22,
        keys: enter(0.5 + i * 0.2),
      }),
    ),
    box("c1", 520, 64, 300, 64, "👤 billing-1", {
      sub: "bookmark: #3",
      tone: "spring",
      size: 22,
      keys: enter(3),
    }),
    box("c2", 520, 184, 300, 64, "👤 billing-2", {
      sub: "bookmark: #2",
      tone: "spring",
      size: 22,
      keys: [
        ...enter(3.5),
        at(16, { tone: "bad", text: "💥 billing-2 stops" }),
      ],
    }),
    arrow("ca", 345, 96, 520, 96, { tone: "spring", keys: drawIn(3) }),
    arrow("cb", 345, 176, 520, 216, {
      tone: "spring",
      keys: [...drawIn(3.5), ...exit(17)],
    }),
    arrow("cc", 345, 256, 520, 216, {
      tone: "spring",
      keys: [...drawIn(3.5), ...exit(17)],
    }),
    arrow("cd", 345, 176, 520, 110, { tone: "warn", keys: drawIn(18) }),
    arrow("ce", 345, 256, 520, 116, { tone: "warn", keys: drawIn(18.5) }),
    box("an", 880, 64, 315, 184, "📊 analytics group", {
      sub: "its own bookmarks · same history",
      tone: "info",
      size: 22,
      keys: enter(9),
    }),
    chip("one", 85, 320, "👥 one partition → one member of a group", "info", {
      size: 22,
      keys: enter(5),
    }),
    chip(
      "reb",
      85,
      380,
      "🔄 rebalance: billing-1 takes over from the last bookmark",
      "warn",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "dup",
      85,
      440,
      "🔁 work done after that bookmark runs again: duplicates",
      "bad",
      { size: 22, keys: enter(23) },
    ),
    chip(
      "lag",
      85,
      500,
      "📈 lag = end offset − bookmark: alert on it",
      "none",
      { size: 22, keys: enter(28) },
    ),
  ],
  [
    [0.3, "Consumers work in teams, called consumer groups."],
    [
      3,
      "Each partition is assigned to exactly one member of the group, and that member writes a bookmark: the committed offset.",
    ],
    [
      9,
      "Another group, like analytics, keeps its own bookmarks over the same history. Nobody gets in anyone’s way.",
    ],
    [16, "Now one member stops, maybe during a deploy."],
    [
      18,
      "A rebalance hands its partitions to another member, which resumes from the last committed bookmark.",
    ],
    [
      23,
      "Anything processed after that bookmark, but not yet committed, is processed again. Duplicates are normal.",
    ],
    [28, "Lag is how far behind the bookmark is. Monitor it, and alert on it."],
  ],
);

/* ---------- 3. delivery semantics ---------- */
const SEM: [string, string, string, Tone, number][] = [
  ["at most once", "commit, then process", "crash → message lost", "bad", 1],
  ["at least once", "process, then commit", "crash → duplicates", "warn", 5],
  [
    "exactly once",
    "idempotent producer + transactions",
    "Kafka-to-Kafka only",
    "info",
    10,
  ],
];
const semantics = scene(
  "semantics",
  "What “exactly once” really means",
  30,
  [
    ...SEM.map(([t, how, risk, tone, a], i) =>
      box(`m${i}`, 85 + i * 380, 64, 350, 150, t, {
        sub: `${how}\n${risk}`,
        tone,
        size: 28,
        keys: [...enter(a), ...(i === 1 ? [at(8, { glow: true })] : [])],
      }),
    ),
    chip(
      "ext",
      85,
      250,
      "📧 a database write or an email is outside Kafka’s transaction",
      "bad",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "ide",
      85,
      310,
      "✓ so: at least once + idempotent consumers (or the outbox)",
      "ok",
      { size: 22, keys: enter(20) },
    ),
    txt(
      "prod",
      85,
      390,
      1110,
      "producer: `acks=all` · `enable.idempotence=true` · replication 3 · `min.insync.replicas=2`",
      20,
      { tone: "ghost", keys: enter(24) },
    ),
  ],
  [
    [0.3, "There are three delivery guarantees."],
    [
      1,
      "Commit the offset before processing, and a crash loses the message. That’s at most once.",
    ],
    [
      5,
      "Process first, then commit, and a crash means duplicates. That’s at least once: the default, and usually the right one.",
    ],
    [
      10,
      "Exactly once uses an idempotent producer and Kafka transactions. But it only covers reading from Kafka and writing back to Kafka.",
    ],
    [
      16,
      "A database write, an HTTP call or an email is outside that transaction.",
    ],
    [
      20,
      "So in practice: at least once delivery, with idempotent consumers, or the outbox.",
    ],
    [
      24,
      "On the producer side, wait for all in-sync replicas, with three copies and at least two in sync.",
    ],
  ],
);

/* ---------- 4. poison records ---------- */
const ERR = `@Bean
DefaultErrorHandler errorHandler(KafkaTemplate<Object, Object> template) {
    var dlt = new DeadLetterPublishingRecoverer(template);   // → orders.DLT
    var backoff = new ExponentialBackOffWithMaxRetries(3);
    var handler = new DefaultErrorHandler(dlt, backoff);
    handler.addNotRetryableExceptions(ValidationException.class);
    return handler;
}`;
const poison = scene(
  "poison",
  "Poison records and dead-letter topics",
  30,
  [
    chip(
      "pp",
      85,
      64,
      "☠️ one bad record: fails forever, and the partition stops behind it",
      "bad",
      { size: 22, keys: enter(0.5) },
    ),
    code("src", 85, 124, 1110, codeH(8, 18), ERR, {
      size: 18,
      keys: [
        ...enter(4),
        at(5, { hl: 2 }),
        at(9, { hl: 3 }),
        at(13, { hl: 5 }),
        at(17, { hl: -1 }),
      ],
    }),
    chip(
      "des",
      85,
      400,
      "🧩 ErrorHandlingDeserializer: a bad payload goes to the DLT too",
      "info",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "nb",
      85,
      460,
      "⏩ @RetryableTopic: the partition keeps flowing, but order is lost",
      "warn",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "A poison record fails every time. With endless retries, everything behind it in that partition waits forever.",
    ],
    [4, "Spring Kafka’s error handler fixes that."],
    [
      5,
      "After retries run out, the record is published to a dead-letter topic.",
    ],
    [9, "It retries three times, with exponential back-off."],
    [
      13,
      "And validation errors skip the retries entirely, because they’ll never succeed.",
    ],
    [
      17,
      "Add an error-handling deserializer, so a payload that can’t even be read goes to the dead-letter topic too.",
    ],
    [
      22,
      "Non-blocking retries, with retryable topics, keep the partition flowing, but you lose ordering for the retried records.",
    ],
  ],
);

/* ---------- 5. double emails ---------- */
const MAIL = `@KafkaListener(topics = "shipments", groupId = "notifications")
@Transactional
public void on(ShipmentDispatched e) {
    if (!sent.insertIfAbsent(e.eventId(), "SHIPPED_EMAIL")) return;
    mailer.sendShippedEmail(e.orderId());
}`;
const emails = scene(
  "double-emails",
  "Double emails after every deploy",
  39,
  [
    chip(
      "sym",
      85,
      64,
      "📧📧 “your order has shipped” arrives twice, minutes after each deploy",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(34, {
            text: "✅ one email per shipment, deploys included",
            tone: "ok",
          }),
        ],
      },
    ),
    box("why1", 85, 130, 350, 90, "🚀 rolling deploy", {
      sub: "a pod stops",
      tone: "warn",
      size: 24,
      keys: [...enter(4), ...exit(15)],
    }),
    box("why2", 465, 130, 350, 90, "🔄 rebalance", {
      sub: "resume from last commit",
      tone: "warn",
      size: 24,
      keys: [...enter(6), ...exit(15)],
    }),
    box("why3", 845, 130, 350, 90, "🔁 batch replayed", {
      sub: "emails sent again",
      tone: "bad",
      size: 24,
      keys: [...enter(8), ...exit(15)],
    }),
    txt(
      "ok",
      85,
      240,
      1110,
      "that’s at least once **working as designed**: the email is what must be idempotent",
      22,
      { tone: "warn", keys: [...enter(11), ...exit(15)] },
    ),
    code("src", 85, 130, 1110, codeH(6, 18), MAIL, {
      size: 18,
      keys: [
        ...enter(15.5),
        at(16, { hl: 3 }),
        at(21, { hl: 4 }),
        at(24, { hl: -1 }),
      ],
    }),
    chip("gs", 85, 330, "🛑 graceful shutdown: commit before exiting", "ok", {
      size: 22,
      keys: enter(24),
    }),
    chip(
      "st",
      85,
      390,
      "📌 static membership + cooperative-sticky: fewer rebalances",
      "ok",
      { size: 22, keys: enter(27) },
    ),
    chip(
      "dl",
      85,
      450,
      "☠️ dead-letter topic + an alert on consumer lag",
      "ok",
      { size: 22, keys: enter(31) },
    ),
  ],
  [
    [
      0.3,
      "A real case. Customers get the “your order has shipped” email twice, almost always right after a deploy.",
    ],
    [4, "A rolling deploy stops a pod."],
    [
      6,
      "Its partitions are rebalanced, and the new owner resumes from the last committed offset.",
    ],
    [
      8,
      "Everything processed after that commit is processed again, and emails go out twice.",
    ],
    [
      11,
      "That’s at least once delivery working as designed. Kafka can’t make an email exactly once, so the email must be idempotent.",
    ],
    [
      15.5,
      "Record the event ID with a unique constraint. If it’s already there, return.",
    ],
    [21, "Only then send the email."],
    [
      24,
      "Then make it rarer: shut down gracefully, so the consumer commits before exiting.",
    ],
    [
      27,
      "Use static membership and cooperative-sticky assignment, so a restarting pod gets its partitions back without a full rebalance.",
    ],
    [31, "And add a dead-letter topic, and an alert on consumer lag."],
    [34, "Result: one email per shipment, even during deploys."],
  ],
);

const recap = recapScene([
  [
    "🔑  Order only within a partition: key by the entity",
    "Ordering is per partition, so key by the entity.",
  ],
  [
    "👥  One partition → one consumer in a group",
    "Each partition goes to one consumer in a group.",
  ],
  [
    "🔁  At least once: duplicates are normal",
    "At least once means duplicates are normal.",
  ],
  [
    "📧  Exactly once stops at Kafka: idempotent consumers",
    "Exactly once stops at Kafka, so make consumers idempotent.",
  ],
  [
    "☠️  Bounded retries + a dead-letter topic",
    "Bounded retries, and a dead-letter topic.",
  ],
  ["📈  Watch consumer lag", "And watch consumer lag."],
]);

const outro = outroScene({
  lab: "Kafka playground",
  blurb: "add consumers and trigger a rebalance",
  said: "Now try it yourself: open the Kafka playground on The Java Loom, add consumers, and trigger a rebalance.",
});

const spec: ExplainerSpec = {
  slug: "kafka-messaging",
  title: "Kafka & Event-Driven Spring",
  subtitle: "Partitions, offsets, and duplicates by design",
  scenes: [intro, ledgers, groups, semantics, poison, emails, recap, outro],
};

export default spec;
