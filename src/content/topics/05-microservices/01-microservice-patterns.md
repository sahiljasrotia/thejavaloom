---
slug: microservice-patterns
title: Microservices Data Patterns: Saga, Outbox, CQRS
level: Expert
readTime: 20
tags: saga, outbox, CQRS, event sourcing, DDD, consistency
summary: Service boundaries with DDD, database-per-service, keeping data consistent without 2PC — sagas, transactional outbox, idempotent consumers, CQRS and event sourcing trade-offs.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Microservice data patterns in 2 minutes",
 "cards": [
  {
   "emoji": "🤔",
   "title": "Do you even need microservices?",
   "text": "They buy independent deploys and scaling, and cost you distributed-systems pain. A modular monolith is often the right start.",
   "tone": "warn"
  },
  {
   "emoji": "🗄️",
   "title": "One database per service",
   "text": "No shared tables. That gives autonomy, but no cross-service transactions. So how do you stay consistent?",
   "tone": "info"
  },
  {
   "emoji": "🧩",
   "title": "Saga",
   "text": "A chain of local transactions. If step 3 fails, run **compensations** (refund, release stock) for steps 2 and 1.",
   "punch": "No 2PC. Compensate instead.",
   "tone": "ok"
  },
  {
   "emoji": "📤",
   "title": "Transactional outbox",
   "text": "Write the business row **and** an event row in the same DB transaction. A relay publishes the events later. Never “saved but not published”.",
   "tone": "ok"
  },
  {
   "emoji": "🔁",
   "title": "Idempotent consumers",
   "text": "Events arrive at least once. Record processed event IDs, so a redelivery does nothing.",
   "tone": "warn"
  },
  {
   "emoji": "🪞",
   "title": "CQRS",
   "text": "Separate write models from read models (built from events). Fast, tailored reads; the cost is eventual consistency.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "The order service saves an order and then publishes to Kafka, but sometimes crashes in between. Fix?",
  "options": [
   "Publish first, then save",
   "Use 2PC with Kafka",
   "Retry forever",
   "Transactional outbox: save the order and the event in one DB transaction, relay later"
  ],
  "answer": 3,
  "why": "Two systems can't commit atomically. The outbox makes the event part of the DB transaction; a relay delivers it at least once."
 }
}
```

## Start here: the mental model

**In one sentence:** once each service owns its own database, you can no longer wrap a business operation in one transaction — so you design it as a sequence of local transactions connected by reliable messages, with undo steps for when something fails.

**An analogy: booking a holiday.** A travel agent books a flight, a hotel and a car from three different companies. There's no single "book everything or nothing" button across companies. Instead:

- Book the flight. Then the hotel. Then the car. (**Saga steps**, each a local transaction.)
- If the car company has nothing available, cancel the hotel and the flight. (**Compensating actions** — semantic undo, not a rollback.)
- Every request is sent with a booking reference so that sending it twice doesn't book two hotels. (**Idempotency.**)
- The agent writes "send hotel request" in their notebook in the same moment they record the flight booking, so if they faint mid-call, the request still gets sent when they wake up. (**Transactional outbox.**)

**Why it matters.** "How do you keep data consistent across services?" is one of the most common senior system-design questions. The wrong answers are "distributed transactions" (fragile) and "just call the other service in the same method" (the dual-write problem).

**How to think about it:** first ask *should this even be separate services?* If yes: what are the steps, which can be undone, which is the point of no return, and how does each message get delivered at least once and processed exactly once?

## Key terms

| Term | Plain meaning |
|---|---|
| Bounded context | A part of the domain with its own model and language — a natural service boundary |
| Database per service | Each service owns its data; others go through its API or events |
| Distributed transaction / 2PC | One transaction across several databases — fragile, usually avoided |
| Saga | Sequence of local transactions with compensations for failures |
| Choreography | Services react to each other's events (no central coordinator) |
| Orchestration | A coordinator tells each service what to do next |
| Compensating transaction | Business-level undo (refund, release stock) |
| Dual-write problem | Updating a DB and sending a message separately — one can fail |
| Transactional outbox | Writing the event to an outbox table in the same DB transaction |
| CDC | Change Data Capture: streaming DB changes (e.g. Debezium) |
| Idempotent consumer | Processing the same message twice has the same effect as once |
| CQRS | Separate models for writing and for reading |

## First question: should it be a microservice?

Microservices buy **independent deployability and team autonomy** at the cost of distributed-systems complexity. A well-structured **modular monolith** (Spring Modulith) is often the right start. Split along **bounded contexts** (DDD), not technical layers; aim for services owned by one team, with their own data.

Smells of a *distributed monolith*: synchronous call chains 5 deep, shared database, lock-step deployments, chatty APIs.

## Database per service → consistency problem

No cross-service ACID transactions. 2PC/XA is fragile (blocking coordinator, poor availability, unsupported by most brokers/cloud DBs). Instead: **eventual consistency** with explicit workflows.

## Saga

A sequence of local transactions; each step publishes an event/command; failures trigger **compensating transactions**.

```diagram
{
 "type": "flow",
 "title": "Order saga: local transactions + compensations",
 "nodes": [
  {
   "id": "order",
   "label": "order-svc: INSERT order (PENDING)",
   "sub": "+ outbox row → OrderCreated",
   "detail": "Local ACID transaction. The PENDING status is a semantic lock: other flows know this order is in progress."
  },
  {
   "id": "stock",
   "label": "inventory-svc: stock available?",
   "kind": "decision",
   "detail": "Choreography: reacts to `OrderCreated`. Orchestration: receives a `ReserveStock` command from the saga orchestrator."
  },
  {
   "id": "reserved",
   "label": "Reserve stock → StockReserved",
   "detail": "Compensatable step: can be undone by releasing the reservation."
  },
  {
   "id": "pay",
   "label": "payment-svc: charge card succeeds?",
   "kind": "decision",
   "detail": "The pivot step: once money moves, later steps should be retryable rather than failing."
  },
  {
   "id": "confirm",
   "label": "order-svc: CONFIRMED",
   "kind": "ok",
   "detail": "Saga complete. Every step was a local transaction; the whole is eventually consistent."
  },
  {
   "id": "release",
   "label": "Compensate: release reservation",
   "kind": "warn",
   "detail": "Semantic undo, not a rollback. Must be idempotent — the triggering event may be delivered twice."
  },
  {
   "id": "cancel",
   "label": "order-svc: CANCELLED",
   "kind": "bad",
   "detail": "Customer notified. Nothing left half-done."
  }
 ],
 "variants": [
  {
   "label": "happy path",
   "path": [
    "order",
    "stock",
    "reserved",
    "pay",
    "confirm"
   ],
   "answers": {
    "stock": "yes",
    "pay": "yes"
   },
   "tone": "ok",
   "note": "Three services, three local transactions, no distributed lock or 2PC."
  },
  {
   "label": "payment declined",
   "path": [
    "order",
    "stock",
    "reserved",
    "pay",
    "release",
    "cancel"
   ],
   "answers": {
    "stock": "yes",
    "pay": "declined"
   },
   "tone": "warn",
   "note": "Earlier completed steps are compensated in reverse order."
  },
  {
   "label": "out of stock",
   "path": [
    "order",
    "stock",
    "cancel"
   ],
   "answers": {
    "stock": "no"
   },
   "tone": "bad",
   "note": "Fails before anything needs compensating — put cheap, likely-to-fail checks first."
  }
 ]
}
```

| | Choreography | Orchestration |
|---|---|---|
| Coupling | Low, implicit | Explicit, centralized |
| Visibility | Hard to see the whole flow | Flow in one place; easy to monitor |
| Good for | 2–4 simple steps | Complex flows, timeouts, human steps |
| Tools | Kafka events | Temporal, Camunda, Axon, custom state machine |

Saga design rules: compensations must be **idempotent** and **semantic** (refund, not "undo"); some steps are *pivot* (point of no return) — order them so retryable steps come last; use **semantic locks** (status = PENDING) to handle lack of isolation.

## Transactional outbox

```sql
BEGIN;
  UPDATE orders SET status='PAID' WHERE id=42;
  INSERT INTO outbox(id, aggregate_type, aggregate_id, type, payload, created_at)
       VALUES (uuid, 'Order', 42, 'OrderPaid', '{...}', now());
COMMIT;
```

A relay publishes outbox rows:
- **Polling publisher** – `SELECT … FOR UPDATE SKIP LOCKED LIMIT 100`, publish, mark sent. Simple.
- **CDC** – Debezium tails the WAL/binlog → Kafka (Outbox Event Router). Low latency, no polling load.

Guarantees **at-least-once** publication, so consumers must be idempotent.

## Idempotent consumer

```java
@KafkaListener(topics = "payments")
@Transactional
public void on(PaymentCharged evt) {
    if (!processed.insertIfAbsent(evt.eventId())) return;   // unique constraint on event_id
    orders.markPaid(evt.orderId());
}
```

Or make the operation naturally idempotent (upsert, set status if current status = X, version checks).

## CQRS

Separate **write model** (normalized, enforces invariants) from **read models** (denormalized, query-optimized — Elasticsearch, materialized views, Redis), updated from events. Benefits: independent scaling, fit-for-purpose stores. Costs: eventual consistency in reads (UI must handle "read your writes" — e.g. return the new state from the command, or version-aware polling), more moving parts.

## Event sourcing

State = fold over an append-only event log. Gives audit trail, temporal queries, rebuildable projections. Costs: event schema evolution (upcasters), snapshots for long streams, steep learning curve, GDPR deletion (crypto-shredding). Use selectively (ledgers, compliance-heavy domains) — not as a default.

## Other patterns to name

API Gateway / BFF · Strangler fig (migrating monoliths) · Anti-corruption layer · Service mesh (mTLS, retries, traffic shifting) · Database view / API composition for queries spanning services · Event-carried state transfer vs notification events.

## Worked example: order placement across three services

**Services.** `order-service` (orders), `inventory-service` (stock), `payment-service` (cards). Each has its own database.

**The naive version — and why it breaks.**

```java
@Transactional
public void placeOrder(Order o) {
    orders.save(o);                       // 1. DB write
    kafka.send("orders", new OrderCreated(o.id()));   // 2. message
}
```

If the process dies after the commit but before `send`, the order exists and nobody ever reserves stock or charges the card. If `send` succeeds and the commit then fails, other services act on an order that doesn't exist. This is the **dual-write problem**.

**Step 1 — outbox in the same transaction.**

```java
@Transactional
public void placeOrder(Order o) {
    orders.save(o.withStatus(PENDING));
    outbox.save(new OutboxEvent(UUID.randomUUID(), "OrderCreated", o.id(), toJson(o)));
}
```

A relay (Debezium reading the WAL, or a poller using `SELECT … FOR UPDATE SKIP LOCKED`) publishes outbox rows to Kafka. Publishing may happen more than once, but never zero times.

**Step 2 — the saga.**

| Step | Service | On failure |
|---|---|---|
| 1. Reserve stock | inventory | Cancel order (nothing else to undo) |
| 2. Charge card (pivot) | payment | Release stock, cancel order |
| 3. Confirm order | order | Retry until it succeeds |

Cheap, likely-to-fail steps go first; the charge is the *pivot* (hard to undo), so steps after it must be retryable.

**Step 3 — idempotent consumers.**

```java
@KafkaListener(topics = "payments")
@Transactional
public void on(PaymentCharged e) {
    if (processedEvents.existsById(e.eventId())) return;   // already handled
    processedEvents.save(new ProcessedEvent(e.eventId()));  // unique constraint
    orders.confirm(e.orderId());
}
```

**How to tell it in an interview.** "Each service commits its change and an outbox event in one local transaction; a CDC relay publishes events at least once; consumers dedupe by event id; the saga runs compensations in reverse if a step fails, and we order steps so the payment is the pivot."

## Cheat sheet

- **Start with a modular monolith;** split along bounded contexts when team autonomy or scaling demands it.
- **No shared databases** between services.
- **Never dual-write:** use the transactional outbox (polling or CDC).
- **Delivery is at-least-once** → every consumer must be idempotent (dedupe table, upserts, versions).
- **Sagas:** local transactions + compensations; choreography for short flows, orchestration for complex ones.
- **Order saga steps:** retryable and cheap first, pivot in the middle, guaranteed-to-succeed last.
- **Use semantic locks** (status = PENDING) to handle the lack of isolation between steps.
- **CQRS and event sourcing are tools, not defaults** — use them where read/write shapes differ or audit matters.

<!-- signals -->
- Questions whether microservices are warranted; mentions modular monolith and bounded contexts.
- Chooses choreography vs orchestration with reasons and designs compensations carefully (pivot steps, idempotency).
- Implements outbox + idempotent consumers to get effectively-once behaviour.
- Applies CQRS/event sourcing selectively and handles read-your-writes UX.

<!-- pitfalls -->
- Shared database between services ("integration database").
- Publishing to Kafka inside the DB transaction and assuming atomicity (dual-write problem).
- Sagas without timeouts or with non-idempotent compensations.
- Event sourcing everywhere because it's interesting.

<!-- questions -->
### Q: Explain the dual-write problem and how you solve it.
A service needs to update its database and publish an event. Doing both separately means a crash or failure between the two leaves them inconsistent (DB updated, no event; or event sent, DB rolled back). Kafka transactions don't span the DB. Solution: transactional outbox — write the event to an outbox table in the same local transaction and have a relay (polling or Debezium CDC) publish it; consumers dedupe by event ID. Alternative: listen to yourself (publish first, update DB on consumption) or event sourcing where the event store is the source of truth.

### Q: [Expert] Design an order-placement saga across Order, Payment and Inventory. What happens if payment succeeds but inventory fails?
Orchestrated saga: Order service creates order `PENDING` (+ outbox command `ChargePayment`). Payment charges and emits `PaymentCharged`; orchestrator sends `ReserveStock`. Inventory fails with `OutOfStock` → orchestrator issues compensating `RefundPayment`, then sets order `CANCELLED` and notifies the user. Each step is idempotent keyed by saga ID; the orchestrator persists saga state (step, status) so it resumes after crashes; timeouts trigger compensation if a participant never replies. Better ordering: reserve stock (retryable/compensatable) *before* charging, making payment the pivot, to minimize refunds. Monitor stuck sagas with alerts.

### Q: When would you use CQRS?
When read and write workloads differ significantly in shape or scale: complex searches/dashboards over data owned by multiple services, high read:write ratios needing denormalized views, or when the write model's invariants make it a poor query model. Not for simple CRUD. You accept eventual consistency in read models and must handle replay/rebuild of projections and versioning of events.

### Q: How do you migrate a monolith to microservices safely?
Strangler fig: put a gateway/routing layer in front; identify a bounded context with clear seams and business value; build the new service, sync data (CDC from the monolith DB or dual-run), route a slice of traffic (feature flags/canary), compare results, then cut over and delete the old code. Start by modularizing the monolith internally (Spring Modulith, ArchUnit) to find boundaries. Prioritize by change frequency and scaling needs, and invest in platform capabilities (CI/CD, observability) first.

### Q: [Core] What is eventual consistency?
A guarantee that, if no new updates are made, all replicas/services will converge to the same state eventually — but reads may temporarily return stale data. Systems must be designed (UX, idempotency, reconciliation) to tolerate that window.
