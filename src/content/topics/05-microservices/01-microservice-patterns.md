---
slug: microservice-patterns
title: Microservices Data Patterns: Saga, Outbox, CQRS
level: Expert
readTime: 15
tags: saga, outbox, CQRS, event sourcing, DDD, consistency
summary: Service boundaries with DDD, database-per-service, keeping data consistent without 2PC — sagas, transactional outbox, idempotent consumers, CQRS and event sourcing trade-offs.
---

## First question: should it be a microservice?

Microservices buy **independent deployability and team autonomy** at the cost of distributed-systems complexity. A well-structured **modular monolith** (Spring Modulith) is often the right start. Split along **bounded contexts** (DDD), not technical layers; aim for services owned by one team, with their own data.

Smells of a *distributed monolith*: synchronous call chains 5 deep, shared database, lock-step deployments, chatty APIs.

## Database per service → consistency problem

No cross-service ACID transactions. 2PC/XA is fragile (blocking coordinator, poor availability, unsupported by most brokers/cloud DBs). Instead: **eventual consistency** with explicit workflows.

## Saga

A sequence of local transactions; each step publishes an event/command; failures trigger **compensating transactions**.

```
Choreography (events):
 Order(PENDING) ─OrderCreated→ Payment ─PaymentCharged→ Inventory ─StockReserved→ Order(CONFIRMED)
                                  │                         │
                                  └─PaymentFailed→ Order(CANCELLED)
                                                            └─OutOfStock→ Payment(refund) → Order(CANCELLED)

Orchestration (central coordinator):
 OrderSagaOrchestrator: charge() → reserve() → confirm()   | on failure: refund() → cancel()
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
