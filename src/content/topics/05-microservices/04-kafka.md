---
slug: kafka-messaging
title: Kafka & Event-Driven Spring
level: Expert
readTime: 15
tags: Kafka, partitions, consumer groups, exactly-once, DLT, ordering
summary: Kafka internals that matter for design — partitions, ordering, consumer groups and rebalancing, delivery semantics, exactly-once, retries with DLTs, schema evolution and Spring Kafka specifics.
---

## Core model

```
Topic "orders" (replication.factor=3, partitions=6)
 P0: [0][1][2][3]…  leader broker 1, ISR {1,2,3}
 P1: [0][1][2]…     leader broker 2
 …
Producer: partition = hash(key) % partitions  → same key ⇒ same partition ⇒ ordered
Consumer group "billing": each partition assigned to exactly one consumer in the group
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
