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
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * AWS messaging and data, explained from zero.
 * The sorting office, SQS visibility timeouts and DLQs, Lambda partial batch failures, fan-out with
 * SNS / EventBridge / Kinesis, DynamoDB key design and conditional writes, and customers charged twice.
 */

const intro = introScene({
  title: "SQS, SNS &\n**DynamoDB**",
  subtitle: "At-least-once queues and key-first data",
  emoji: "📬 📢 🗃️ 🔁 💳",
  say: [
    [0.3, "AWS messaging and data, explained from zero."],
    [
      3,
      "Why every queue message can arrive twice, and why DynamoDB tables start from your queries.",
    ],
  ],
});

/* ---------- 1. the sorting office ---------- */
const OFFICE: [string, string, Tone, number][] = [
  ["📬 SQS", "a tray of parcels: take one, it hides for a while", "info", 2],
  [
    "✅ delete",
    "confirm delivery and it’s gone · forget, and it comes back",
    "ok",
    6,
  ],
  ["🗄️ dead-letter queue", "back too many times? a separate shelf", "warn", 10],
  [
    "📢 SNS",
    "a loudspeaker: one announcement, copied to every tray",
    "spring",
    14,
  ],
  [
    "🗃️ DynamoDB",
    "numbered pigeonholes: instant by number, slow to search",
    "java",
    18,
  ],
];
const office = scene(
  "sorting-office",
  "A sorting office",
  26,
  [
    ...OFFICE.map(([t, sub, tone, a], i) =>
      box(`o${i}`, 85, 64 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "Think of a sorting office."],
    [
      2,
      "SQS is a tray of parcels. A worker takes one, and it becomes invisible to others for a while: the visibility timeout.",
    ],
    [
      6,
      "If the worker deletes it, it’s gone. If the worker crashes or takes too long, it reappears for someone else. So every message can be processed more than once.",
    ],
    [
      10,
      "A parcel that comes back too many times goes to a separate shelf: the dead-letter queue.",
    ],
    [
      14,
      "SNS is a loudspeaker. One announcement is copied to every subscribed queue.",
    ],
    [
      18,
      "And DynamoDB is a wall of numbered pigeonholes. Instant by number, at any size. Slow and expensive to search.",
    ],
  ],
);

/* ---------- 2. the visibility timeout ---------- */
const vis = scene(
  "visibility",
  "The visibility timeout",
  33,
  [
    box("vis", 85, 64, 300, 90, "👀 visible", {
      tone: "info",
      size: 26,
      keys: enter(0.5),
    }),
    box("fl", 490, 64, 300, 90, "✈️ in flight", {
      sub: "hidden for 30 s",
      tone: "warn",
      size: 26,
      keys: enter(2),
    }),
    box("del", 895, 64, 300, 90, "✅ deleted", {
      tone: "ok",
      size: 26,
      keys: enter(4),
    }),
    arrow("a1", 385, 100, 490, 100, {
      tone: "spring",
      text: "receive",
      keys: drawIn(2),
    }),
    arrow("a2", 790, 100, 895, 100, {
      tone: "ok",
      text: "delete",
      keys: drawIn(4),
    }),
    arrow("a3", 490, 135, 385, 135, {
      tone: "bad",
      text: "timeout",
      keys: drawIn(7),
    }),
    chip(
      "r1",
      85,
      200,
      "⏱ visibility timeout > worst-case processing · Lambda: ≥ 6× its timeout",
      "ok",
      { size: 22, keys: enter(11) },
    ),
    chip("r2", 85, 260, "💓 long work? extend it while you work", "ok", {
      size: 22,
      keys: enter(15),
    }),
    chip("r3", 85, 320, "🗑️ delete only after success", "ok", {
      size: 22,
      keys: enter(18),
    }),
    chip(
      "r4",
      85,
      380,
      "🗄️ always a DLQ: maxReceiveCount 3–5, alarm on its depth",
      "warn",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "r5",
      85,
      440,
      "🔁 FIFO? a failing message blocks its group: keep group IDs narrow",
      "info",
      { size: 22, keys: enter(26) },
    ),
  ],
  [
    [0.3, "A message starts visible."],
    [2, "A worker receives it, and it’s hidden while in flight."],
    [4, "Delete it after success, and it’s gone."],
    [
      7,
      "But if the visibility timeout runs out first, it becomes visible again, and another worker gets it.",
    ],
    [11, "So make the timeout longer than your worst-case processing time."],
    [15, "For long work, extend it as you go, like a heartbeat."],
    [
      18,
      "Delete only after success. Deleting first, then crashing, loses the message.",
    ],
    [21, "Always configure a dead-letter queue, and alarm on its depth."],
    [
      26,
      "FIFO queues keep order per group, but a failing message blocks its whole group. Keep group IDs narrow, like the order ID.",
    ],
  ],
);

/* ---------- 3. Lambda batches ---------- */
const BATCH = `public SQSBatchResponse handleRequest(SQSEvent event, Context ctx) {
    var failures = new ArrayList<SQSBatchResponse.BatchItemFailure>();
    for (var msg : event.getRecords()) {
        try { process(msg); }
        catch (Exception e) { failures.add(new BatchItemFailure(msg.getMessageId())); }
    }
    return new SQSBatchResponse(failures);   // ReportBatchItemFailures
}`;
const batches = scene(
  "batches",
  "Lambda and partial batch failures",
  27,
  [
    ...Array.from({ length: 10 }, (_, i) =>
      chip(
        `m${i}`,
        85 + i * 111,
        64,
        i === 6 ? "☠️" : "📨",
        i === 6 ? "bad" : "info",
        {
          w: 96,
          size: 22,
          keys: [
            ...enter(0.5 + i * 0.1),
            ...(i !== 6 ? [at(5, { tone: "warn" })] : []),
          ],
        },
      ),
    ),
    txt(
      "all",
      85,
      124,
      1110,
      "one bad message → the **whole batch** of 10 comes back",
      22,
      { tone: "warn", keys: [...enter(3), ...exit(9)] },
    ),
    code("src", 85, 124, 1110, codeH(8, 18), BATCH, {
      size: 18,
      keys: [
        ...enter(9.5),
        at(10, { hl: 4 }),
        at(14, { hl: 6 }),
        at(18, { hl: -1 }),
      ],
    }),
    chip(
      "mc",
      85,
      400,
      "🧢 maximum concurrency: cap how hard a backlog hits downstream",
      "info",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "sp",
      85,
      460,
      "🌱 in Spring Boot: @SqsListener deletes only if the method returns",
      "ok",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "With Lambda, AWS polls the queue and hands your function a batch of up to ten messages.",
    ],
    [3, "By default, one bad message makes the whole batch visible again..."],
    [5, "so the nine good ones are processed again too."],
    [
      9.5,
      "Instead, catch failures per message, and report only those message IDs.",
    ],
    [14, "With report batch item failures turned on, only they are retried."],
    [
      18,
      "And cap the mapping’s maximum concurrency, so a backlog can’t flood downstream systems.",
    ],
    [
      22,
      "In a Spring Boot service, an SQS listener deletes the message only if your method returns normally.",
    ],
  ],
);

/* ---------- 4. fan-out ---------- */
const FAN: [string, string, Tone, number][] = [
  ["📬 SQS", "one team’s workers do a job once", "info", 1],
  [
    "📢 SNS → one SQS queue per service",
    "everyone needs the same event · a slow one only delays itself",
    "spring",
    4,
  ],
  [
    "🎯 EventBridge",
    "rules pick which subset each consumer gets · archive and replay",
    "ok",
    9,
  ],
  ["📜 Kinesis / MSK", "an ordered log consumers can replay", "java", 13],
];
const fanout = scene(
  "fan-out",
  "SQS, SNS, EventBridge or Kinesis?",
  24,
  [
    ...FAN.map(([t, sub, tone, a], i) =>
      box(`f${i}`, 85, 64 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    chip(
      "ob",
      85,
      440,
      "📤 saving and publishing are two systems: use the outbox",
      "warn",
      { size: 22, keys: enter(17) },
    ),
  ],
  [
    [0.3, "Which service when?"],
    [1, "SQS, when one team’s workers should do a job once."],
    [
      4,
      "SNS, fanning out to one SQS queue per service, when several services need the same event. A slow consumer only delays itself.",
    ],
    [
      9,
      "EventBridge, when different consumers want different subsets of events, chosen by rules.",
    ],
    [
      13,
      "And Kinesis or Kafka, when consumers need an ordered history they can replay.",
    ],
    [
      17,
      "Remember: saving to your database and publishing are two systems. Use the outbox pattern.",
    ],
  ],
);

/* ---------- 5. DynamoDB ---------- */
const DDB: [string, string, string][] = [
  ["ORDER#123", "META", "status, total"],
  ["ORDER#123", "LINE#1", "sku, qty"],
  ["ORDER#123", "LINE#2", "sku, qty"],
];
const dynamo = scene(
  "dynamodb",
  "DynamoDB: queries first, then keys",
  36,
  [
    txt("h1", 85, 64, 340, "partition key", 20, {
      tone: "ghost",
      keys: enter(3),
    }),
    txt("h2", 445, 64, 300, "sort key", 20, { tone: "ghost", keys: enter(3) }),
    txt("h3", 765, 64, 430, "attributes", 20, {
      tone: "ghost",
      keys: enter(3),
    }),
    ...DDB.flatMap(([pk, sk, at2], i) => [
      box(`pk${i}`, 85, 94 + i * 58, 340, 50, pk, {
        tone: "spring",
        size: 20,
        keys: enter(3.5 + i * 0.4),
      }),
      box(`sk${i}`, 445, 94 + i * 58, 300, 50, sk, {
        tone: "info",
        size: 20,
        keys: enter(5 + i * 0.4),
      }),
      box(`at${i}`, 765, 94 + i * 58, 430, 50, at2, {
        tone: "none",
        size: 20,
        keys: enter(5.5 + i * 0.4),
      }),
    ]),
    txt("q", 85, 280, 1110, "one Query: “order 123 and all its lines”", 22, {
      tone: "ok",
      keys: enter(9),
    }),
    chip(
      "hot",
      85,
      330,
      "🔥 partition key = high cardinality: not STATUS#PENDING (a hot partition)",
      "bad",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "scan",
      85,
      390,
      "🐢 Query, never Scan · GSIs are eventually consistent",
      "warn",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "cond",
      85,
      450,
      "🔒 conditional writes: create-only, version checks, idempotency",
      "ok",
      { size: 22, keys: enter(23) },
    ),
    chip(
      "big",
      85,
      510,
      "📦 items ≤ 400 KB: large blobs go to S3 with a pointer",
      "none",
      { size: 22, keys: enter(29) },
    ),
  ],
  [
    [
      0.3,
      "In a relational database, you model entities, then write queries. In DynamoDB, you list the queries first.",
    ],
    [3, "The partition key decides which server holds the item."],
    [5, "The sort key keeps related items together, in order."],
    [9, "So “order one two three and all its lines” is a single query."],
    [
      13,
      "Choose a partition key with many values, evenly used. A key like “status pending” concentrates traffic on one hot partition.",
    ],
    [
      18,
      "Use Query, never Scan, which reads and pays for the whole table. And secondary indexes are only eventually consistent.",
    ],
    [
      23,
      "Conditional writes prevent lost updates: create only if absent, update only if the version matches, or record a message ID before doing the work.",
    ],
    [
      29,
      "Items are capped at four hundred kilobytes, so large blobs go to S3.",
    ],
  ],
);

/* ---------- 6. charged twice ---------- */
const FIX: [string, number][] = [
  [
    "① idempotency: conditional put of PAYMENT#orderId + provider idempotency key",
    17,
  ],
  ["② visibility timeout 30 s → 5 min, extended for slow calls", 21],
  ["③ a 10 s client timeout to the payment provider", 24],
  ["④ DLQ with maxReceiveCount 5 + an alarm", 27],
];
const charged = scene(
  "charged-twice",
  "Customers charged twice",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "💳💳 a few customers a day charged twice · same SQS message ID, 35 s apart",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(31, {
            text: "✅ zero duplicate charges, even in the next provider incident",
            tone: "ok",
          }),
        ],
      },
    ),
    box("p99", 85, 130, 540, 100, "provider p99: 40 s", {
      sub: "during the peak",
      tone: "warn",
      size: 26,
      keys: [...enter(4), ...exit(16.5)],
    }),
    box("vt", 655, 130, 540, 100, "visibility timeout: 30 s", {
      sub: "the default",
      tone: "bad",
      size: 26,
      keys: [...enter(6), ...exit(16.5)],
    }),
    txt(
      "ex",
      85,
      260,
      1110,
      "the message reappeared while worker 1 was still waiting → worker 2 charged again",
      22,
      { tone: "warn", keys: [...enter(9), ...exit(16.5)] },
    ),
    txt(
      "ok",
      85,
      310,
      1110,
      "not an SQS bug: **at-least-once working as designed**",
      22,
      { tone: "ghost", keys: [...enter(13), ...exit(16.5)] },
    ),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. A few customers a day are charged twice. Both charges come from the same SQS message, thirty-five seconds apart.",
    ],
    [
      4,
      "During the peak, the payment provider’s p99 had risen to forty seconds.",
    ],
    [6, "And the queue’s visibility timeout was the default thirty."],
    [
      9,
      "So the message reappeared while the first worker was still waiting, and a second worker charged again.",
    ],
    [
      13,
      "Nothing was wrong with SQS. That’s at-least-once delivery, working as designed.",
    ],
    [
      17,
      "The fix, in layers. Make the payment idempotent, with a conditional write and a provider idempotency key.",
    ],
    [
      21,
      "Raise the visibility timeout to five minutes, and extend it for slow calls.",
    ],
    [24, "Bound the provider call with a ten-second timeout."],
    [27, "And add a dead-letter queue, with an alarm."],
    [31, "Zero duplicate charges since."],
  ],
);

const recap = recapScene([
  [
    "📬  SQS is at least once: idempotent consumers",
    "SQS is at least once, so make consumers idempotent.",
  ],
  [
    "⏱  Visibility timeout > processing time",
    "Visibility timeout longer than processing time.",
  ],
  ["🗄️  Always a DLQ, with alarms", "Always a dead-letter queue, with alarms."],
  [
    "📦  Lambda: ReportBatchItemFailures",
    "Report batch item failures in Lambda.",
  ],
  [
    "📢  SNS → SQS per service · EventBridge for rules",
    "Fan out with SNS to a queue per service.",
  ],
  [
    "🗃️  DynamoDB: access patterns first, conditional writes",
    "And design DynamoDB keys from your queries.",
  ],
]);

const outro = outroScene({
  lab: "SQS visibility playground",
  blurb: "slow a consumer and watch duplicates",
  said: "Now try it yourself: open the SQS visibility playground on The Java Loom, slow a consumer down, and watch duplicates appear.",
});

const spec: ExplainerSpec = {
  slug: "aws-messaging-data",
  title: "SQS, SNS & DynamoDB",
  subtitle: "At-least-once queues and key-first data",
  scenes: [intro, office, vis, batches, fanout, dynamo, charged, recap, outro],
};

export default spec;
