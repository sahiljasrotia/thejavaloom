---
slug: kafka-messaging
title: Kafka & Event-Driven Spring
level: Expert
readTime: 19
tags: Kafka, partitions, consumer groups, exactly-once, DLT, ordering
summary: Kafka internals that matter for design — partitions, ordering, consumer groups and rebalancing, delivery semantics, exactly-once, retries with DLTs, schema evolution and Spring Kafka specifics.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Kafka in 2 minutes",
 "cards": [
  {
   "emoji": "📜",
   "title": "A log, not a queue",
   "text": "A topic is split into **partitions**: append-only logs. Messages stay for the retention period; consumers track their own offset.",
   "tone": "info"
  },
  {
   "emoji": "🔢",
   "title": "Order is per partition",
   "text": "Same key → same partition → in order. No ordering across partitions. Key by order ID to keep one order's events in sequence.",
   "punch": "Ordering = choose the key.",
   "tone": "ok"
  },
  {
   "emoji": "👥",
   "title": "Consumer groups",
   "text": "Each partition is read by **one** consumer in a group. 12 partitions = at most 12 parallel consumers per group.",
   "tone": "info"
  },
  {
   "emoji": "💾",
   "title": "Don't lose writes",
   "text": "Producer: `acks=all`, idempotence on, `min.insync.replicas=2` with replication factor 3.",
   "tone": "ok"
  },
  {
   "emoji": "🔁",
   "title": "At-least-once is normal",
   "text": "Commit offsets **after** processing; a crash or rebalance redelivers. So consumers must be idempotent.",
   "tone": "warn"
  },
  {
   "emoji": "☠️",
   "title": "Retries and DLT",
   "text": "Spring Kafka's `DefaultErrorHandler` retries with backoff, then sends the record to a **dead-letter topic** instead of blocking the partition.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "After every deploy, some customers get the same email twice. Most likely cause?",
  "options": [
   "Kafka is broken",
   "acks=1 on the producer",
   "Too many partitions",
   "A rebalance redelivered records processed but not yet committed; the consumer isn't idempotent"
  ],
  "answer": 3,
  "why": "Deploys trigger rebalances. Records processed after the last commit are delivered again. Deduplicate on an event ID."
 }
}
```

## Start here: the mental model

**In one sentence:** Kafka is a durable, append-only log split into partitions; producers add records to the end, consumers read at their own pace and remember how far they got (offsets), and ordering is guaranteed only within a partition.

**An analogy: a set of numbered ledgers.**

- A **topic** is a filing cabinet of ledgers; each **partition** is one ledger where entries are only ever appended, each with a line number (**offset**).
- The **key** decides which ledger an entry goes into — all entries for order 42 always go into the same ledger, so they stay in order.
- A **consumer group** is a team of clerks. Each ledger is assigned to exactly one clerk in the team; the clerk writes a bookmark (**committed offset**) showing how far they've processed.
- Other teams (other groups) keep their own bookmarks in the same ledgers — everyone reads the same history independently. Entries aren't deleted when read; they expire after the **retention** period.
- If a clerk faints, another clerk takes over their ledgers from the last bookmark (**rebalance**) — and redoes whatever the first clerk processed but hadn't bookmarked yet (**duplicates**).

**Why it matters.** Kafka sits at the centre of most event-driven systems. Senior questions focus on ordering, delivery guarantees, duplicates, poison messages, consumer lag and what "exactly-once" really means.

## Key terms

| Term | Plain meaning |
|---|---|
| Topic | Named stream of records |
| Partition | Ordered, append-only log; unit of parallelism and ordering |
| Offset | A record's position in a partition |
| Key | Determines the partition (`hash(key) % partitions`) |
| Broker | A Kafka server; partitions have a leader broker and replicas |
| Replication factor / ISR | Number of copies / replicas currently in sync |
| `acks` | How many replicas must confirm a write (0, 1, all) |
| Consumer group | Consumers sharing work; each partition goes to one member |
| Committed offset | The group's saved progress per partition |
| Consumer lag | How far behind the group is (end offset − committed offset) |
| Rebalance | Reassigning partitions when members join or leave |
| DLT | Dead-letter topic for records that keep failing |

## Core model

```diagram
{
 "type": "layers",
 "title": "Producer → partitions → consumer group",
 "layout": "columns",
 "groups": [
  {
   "label": "Producer",
   "sub": "acks=all, idempotent",
   "arrow": "hash(key) % 6",
   "detail": "Batches records per partition (`linger.ms`, `batch.size`) and retries safely with idempotence on.",
   "items": [
    {
     "label": "key = orderId",
     "detail": "Same key → same partition → ordered. Choose the entity whose events must stay in order."
    },
    {
     "label": "no key",
     "tone": "bad",
     "detail": "Sticky/round-robin partitioning: maximum spread, no ordering guarantee."
    }
   ]
  },
  {
   "label": "Topic orders",
   "sub": "6 partitions · RF=3 · minISR=2",
   "arrow": "one partition → one consumer",
   "detail": "Each partition is an append-only log with its own leader and in-sync replicas. Ordering exists only within a partition.",
   "items": [
    {
     "label": "P0",
     "sub": "leader B1 · ISR 1,2,3",
     "detail": "Followers that are caught up form the ISR. With acks=all + minISR=2 a write survives one broker loss."
    },
    {
     "label": "P1",
     "sub": "leader B2",
     "detail": "Leaders are spread across brokers."
    },
    {
     "label": "P2",
     "sub": "leader B3",
     "detail": "High watermark = highest offset replicated to all ISR members; consumers only see up to it."
    },
    {
     "label": "P3…P5",
     "detail": "Partition count caps consumer-group parallelism. Adding partitions later remaps keys."
    }
   ]
  },
  {
   "label": "Consumer group billing",
   "sub": "3 consumers",
   "detail": "Partitions are divided among members; each group tracks its own committed offsets, so groups read independently (pub/sub).",
   "items": [
    {
     "label": "c1 ← P0, P1",
     "detail": "Processes its partitions sequentially, commits offsets after processing (at-least-once)."
    },
    {
     "label": "c2 ← P2, P3",
     "detail": "If it crashes, a rebalance hands its partitions to others starting from the last committed offset → duplicates."
    },
    {
     "label": "c3 ← P4, P5",
     "detail": "A 7th consumer in this group would sit idle with 6 partitions."
    }
   ]
  }
 ]
}
```

- **Ordering is per partition only.** Choose the key = the entity whose events must be ordered (orderId, accountId).
- Max parallelism of a group = number of partitions. Increasing partitions later **changes key → partition mapping** (breaks ordering for in-flight keys).
- Offsets are committed per (group, partition); a consumer is a position in a log — enabling replay.
- Retention by time/size, or **compacted topics** (keep latest value per key — changelogs, KTables).

## Producer durability

```yaml
spring.kafka.producer:
  acks: all                          # wait for all in-sync replicas
  properties:
    enable.idempotence: true          # default since Kafka 3.0: no duplicates on retry, ordered
    max.in.flight.requests.per.connection: 5
    delivery.timeout.ms: 120000
    linger.ms: 5                      # batching
    compression.type: lz4
```
Broker/topic: `min.insync.replicas=2` with RF=3 → tolerate one broker loss without data loss.

## Delivery semantics

| | How | Risk |
|---|---|---|
| At-most-once | Commit offset **before** processing | Lose messages on crash |
| **At-least-once** (default) | Process, then commit | Duplicates on crash/rebalance → idempotent consumers |
| Exactly-once | Idempotent producer + **transactions** (`read_committed` consumers); atomic consume-transform-produce | Only within Kafka; external side effects (DB, HTTP) still need idempotency/outbox |

## Consumer groups & rebalancing

Rebalances happen on join/leave, crash (missed `session.timeout.ms` heartbeats) or slow processing (> `max.poll.interval.ms` between polls). Mitigations:
- Keep per-poll processing short (`max.poll.records`), or hand off work carefully.
- **Cooperative sticky assignor** (incremental rebalancing) and **static membership** (`group.instance.id`) to avoid stop-the-world rebalances on rolling deploys.
- KIP-848 new consumer group protocol (Kafka 4.0) moves assignment to the broker.

## Spring Kafka essentials

```java
@KafkaListener(topics = "orders", groupId = "billing", concurrency = "3")
public void on(@Payload OrderPlaced evt, @Header(KafkaHeaders.RECEIVED_KEY) String key) {
    billing.handle(evt);          // throw → error handler decides retry/DLT
}

@Bean
DefaultErrorHandler errorHandler(KafkaTemplate<Object, Object> template) {
    var recoverer = new DeadLetterPublishingRecoverer(template);       // → orders.DLT
    var backoff = new ExponentialBackOffWithMaxRetries(3);
    backoff.setInitialInterval(500); backoff.setMultiplier(2);
    var handler = new DefaultErrorHandler(recoverer, backoff);
    handler.addNotRetryableExceptions(ValidationException.class, DeserializationException.class);
    return handler;
}
```

- **Blocking retries** (above) hold the partition — preserve order but stall it.
- **Non-blocking retries** (`@RetryableTopic`) move failures to `orders-retry-0/1…` topics then DLT — partition keeps flowing, **ordering is lost** for retried records.
- Handle **poison pills**: `ErrorHandlingDeserializer` so a bad payload goes to the DLT instead of looping forever.
- `AckMode.RECORD/BATCH/MANUAL` — default BATCH commits after the listener processes the poll batch.
- Observability: `spring.kafka.template.observation-enabled`, `listener.observation-enabled` for tracing; monitor **consumer lag**.

## Schema evolution

Use a **schema registry** (Avro/Protobuf/JSON Schema) with compatibility rules (BACKWARD for consumers upgrading first). Events are a public API: add optional fields, never rename/repurpose, version event types. Include `eventId`, `occurredAt`, `type`, `version` in envelopes (CloudEvents).

## Kafka vs RabbitMQ (quick)

Kafka: durable log, replay, very high throughput, ordered partitions, consumer-managed offsets — event streaming, CDC, analytics. RabbitMQ: smart broker routing (exchanges), per-message acks, priorities, delayed messages, lower latency for task queues. Pick by use case, not hype.

## Worked example: double emails after every deploy

**Symptom.** Customers sometimes receive the "your order has shipped" email twice — almost always within minutes of a deployment of the notification service.

**Step 1 — connect it to the consumer lifecycle.** The listener processes records and commits offsets in batches. A rolling deploy stops a pod: its partitions are reassigned (rebalance) and the new owner starts from the last **committed** offset. Everything the old pod processed after its last commit is processed again. That's **at-least-once delivery** working as designed.

**Step 2 — make the side effect idempotent.** The email send is the real problem: Kafka can't make an external effect exactly-once.

```java
@KafkaListener(topics = "shipments", groupId = "notifications")
@Transactional
public void on(ShipmentDispatched e) {
    boolean firstTime = sentNotifications.insertIfAbsent(e.eventId(), "SHIPPED_EMAIL"); // unique constraint
    if (!firstTime) return;
    mailer.sendShippedEmail(e.orderId());
}
```

**Step 3 — reduce how often it happens.**

- Graceful shutdown so the consumer commits before exiting (`spring.lifecycle.timeout-per-shutdown-phase`).
- Cooperative-sticky assignment and static membership (`group.instance.id`) so a restarting pod gets its partitions back without a full rebalance.

**Step 4 — add the safety nets that were missing.** An `ErrorHandlingDeserializer` + `DefaultErrorHandler` with 3 retries and a dead-letter topic, so one bad record can't block a partition, and an alert on consumer lag.

**How to tell it in an interview.** "Rebalances on deploy redelivered processed-but-uncommitted records — normal at-least-once behaviour. We made the email idempotent with a processed-events table keyed by event id, committed on graceful shutdown, and used static membership to avoid needless rebalances."

## Cheat sheet

- **Ordering is per partition only;** key by the entity that needs ordering (orderId, accountId).
- **Partitions cap a group's parallelism;** adding partitions later remaps keys and breaks ordering.
- **Durable writes:** `acks=all`, `enable.idempotence=true`, RF = 3, `min.insync.replicas=2`.
- **Commit after processing = at-least-once (duplicates); before = at-most-once (losses).**
- **Exactly-once is Kafka-to-Kafka only;** external side effects need idempotent consumers or the outbox.
- **Poison records:** `ErrorHandlingDeserializer`, bounded retries, DLT, alerts.
- **Rebalances:** keep processing under `max.poll.interval.ms`; cooperative-sticky + static membership.
- **Govern schemas** with a registry and backward-compatible changes.

<!-- signals -->
- Designs keys/partitions around ordering requirements and parallelism, and knows repartitioning breaks ordering.
- Can explain at-least-once vs exactly-once honestly (EOS is Kafka-internal).
- Knows rebalance triggers and mitigations (cooperative assignor, static membership, poll interval).
- Has a retry/DLT strategy, handles poison pills, and governs schemas.

<!-- pitfalls -->
- Assuming global ordering across a topic.
- Long processing in the listener exceeding `max.poll.interval.ms` → rebalance loops and duplicates.
- Non-blocking retry topics for events that require strict ordering.
- `acks=1` / `min.insync.replicas=1` for financial events.
- JSON without schema governance → breaking consumers silently.

<!-- questions -->
### Q: How does Kafka guarantee ordering and how do you design for it?
Kafka guarantees order within a partition. Producers send all events for an entity with the same key so they hash to the same partition; with idempotence enabled (and `max.in.flight ≤ 5`) retries don't reorder. Consumers process a partition sequentially (one thread per partition in a group). Design: key by the aggregate requiring order, size partitions for future parallelism up front (repartitioning remaps keys), avoid non-blocking retries for ordered flows, and make consumers tolerate duplicates via versions/sequence numbers.

### Q: [Expert] Does Kafka exactly-once mean my database will be updated exactly once?
No. Kafka EOS (idempotent producer + transactions + `isolation.level=read_committed`) guarantees that a consume-process-produce cycle **within Kafka** commits output records and consumer offsets atomically. Side effects outside Kafka (DB writes, HTTP calls, emails) aren't part of that transaction; on failure/rebalance the record can be redelivered and the side effect repeated. For DB effects you need idempotent consumers (processed-event table with unique constraint in the same DB transaction, or upserts/version checks), or store offsets in the DB in the same transaction as the update.

### Q: What causes consumer rebalances and how do you reduce their impact?
Consumers joining/leaving (deployments, scaling), crashes or GC pauses missing heartbeats (`session.timeout.ms`), processing taking longer than `max.poll.interval.ms`, and subscription/partition changes. Reduce impact: cooperative-sticky assignor for incremental rebalances, static membership so restarting pods reclaim partitions without rebalance, tune `max.poll.records` and poll interval, offload long work carefully, graceful shutdown that commits offsets, and on Kafka 4 the new consumer protocol.

### Q: How do you handle a message that always fails processing?
Classify: transient (retry with back-off) vs permanent (validation errors, deserialization failures — don't retry). Use `ErrorHandlingDeserializer` for undeserializable payloads, `DefaultErrorHandler` with limited retries and a `DeadLetterPublishingRecoverer` to send to a DLT with error headers. Alert on DLT traffic, provide a tool to inspect and replay after fixes, and make the consumer idempotent so replays are safe.

### Q: [Core] What is a consumer group?
A set of consumers sharing a `group.id` that collectively consume a topic: each partition is assigned to exactly one member, giving parallelism and load balancing; different groups each get every message independently (pub/sub).
