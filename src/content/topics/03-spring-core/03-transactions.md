---
slug: transactions
title: Transactions Deep Dive
level: Expert
readTime: 19
tags: "@Transactional", propagation, isolation, locking, rollback
summary: How @Transactional actually works, propagation and isolation levels, rollback rules, optimistic vs pessimistic locking and the traps that cause data bugs in production.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring transactions in 2 minutes",
 "cards": [
  {
   "emoji": "🎭",
   "title": "@Transactional is a proxy",
   "text": "The proxy opens a transaction, calls your method, then commits, or rolls back on an exception. Self-calls skip it.",
   "tone": "info"
  },
  {
   "emoji": "🔗",
   "title": "Propagation",
   "text": "**REQUIRED** (default): join the existing transaction or start one. **REQUIRES_NEW:** suspend it and start a fresh one (audit logs).",
   "tone": "info"
  },
  {
   "emoji": "⚠️",
   "title": "Checked exceptions don't roll back",
   "text": "By default only `RuntimeException` and `Error` trigger a rollback. Throw a checked exception and the data **commits**.",
   "punch": "Use rollbackFor, or unchecked exceptions.",
   "tone": "bad"
  },
  {
   "emoji": "👀",
   "title": "Isolation",
   "text": "READ COMMITTED (the usual default) still allows **lost updates**: two transactions read stock=1 and both sell it.",
   "tone": "warn"
  },
  {
   "emoji": "🔐",
   "title": "Locking",
   "text": "**Optimistic:** `@Version` column, conflicts fail at commit (great for low contention). **Pessimistic:** `SELECT … FOR UPDATE` blocks others.",
   "tone": "ok"
  },
  {
   "emoji": "🐢",
   "title": "Keep transactions short",
   "text": "No HTTP calls inside a transaction: you hold DB connections and locks while waiting on the network.",
   "punch": "Network calls outside the transaction.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "Two requests buy the last item at the same time and stock goes to -1. Simplest robust fix?",
  "options": [
   "Add a @Version column (optimistic locking) or an atomic `UPDATE … WHERE stock > 0`",
   "Make the method synchronized",
   "Use REQUIRES_NEW",
   "Increase the isolation timeout"
  ],
  "answer": 0,
  "why": "Both read stock=1. A version check or a conditional update makes the second write fail instead of overselling. synchronized breaks with more than one instance."
 }
}
```

## Start here: the mental model

**In one sentence:** a transaction groups several database changes so they either all happen or none do, and `@Transactional` asks Spring to start, commit or roll back that group around your method — on the current thread, through a proxy.

**An analogy: a bank transfer form.** Moving €100 from savings to current is two steps: debit savings, credit current. A transaction is the clerk who refuses to file only half the form. If anything goes wrong between the two steps, both are undone (rollback).

**But transactions alone don't stop two clerks working on the same account.** If Alice and Bob both read "balance 100" at the same time, both subtract, and both write back, one change is lost. Avoiding that needs either *locking* (Bob waits for Alice) or *versioning* (Bob's write is rejected because the row changed).

**The four questions behind every `@Transactional` design:**

1. **Boundary** — which method starts and ends the transaction? (Usually the service method.)
2. **Propagation** — if a transaction already exists, join it or start a new one?
3. **Isolation & locking** — what can concurrent transactions see, and how do I prevent lost updates?
4. **Rollback** — which exceptions undo the work? (By default only unchecked ones.)

**Why seniors get asked about it.** Data-corruption bugs in Spring apps almost always come from transactions: lost updates, a rollback that didn't happen, a remote call inside a transaction, or `REQUIRES_NEW` starving the connection pool.

## Key terms

| Term | Plain meaning |
|---|---|
| ACID | Atomic, Consistent, Isolated, Durable — the guarantees of a transaction |
| Commit / rollback | Make changes permanent / undo them |
| Propagation | What happens when a transactional method is called inside an existing transaction |
| `REQUIRED` | Join the current transaction or start one (default) |
| `REQUIRES_NEW` | Suspend the current one and start an independent one (needs a second connection) |
| Isolation level | How much concurrent transactions can see of each other's work |
| Lost update | Two transactions read the same value and one overwrites the other's change |
| Optimistic locking | Detect conflicts at write time with a `@Version` column |
| Pessimistic locking | Lock the row when reading (`SELECT … FOR UPDATE`) |
| Rollback-only | A transaction marked so it can only roll back, even if you try to commit |
| Open Session in View | Keeps the DB session open for the whole web request (disable it) |

## How it works

`TransactionInterceptor` (AOP) → `PlatformTransactionManager` (`JpaTransactionManager`, `DataSourceTransactionManager`, `KafkaTransactionManager`…) → binds a connection/`EntityManager` to the **current thread** via `TransactionSynchronizationManager` (ThreadLocal). Any repository or `JdbcTemplate` call on that thread joins it.

Implications:
- New thread (`@Async`, `CompletableFuture`, parallel stream) = **no transaction**.
- Reactive code uses `TransactionalOperator` / Reactor context instead.

## Propagation

| Propagation | Existing TX | No TX | Typical use |
|---|---|---|---|
| `REQUIRED` (default) | Join | Create | Almost everything |
| `REQUIRES_NEW` | **Suspend**, create new | Create | Audit log that must persist even if outer rolls back |
| `NESTED` | Savepoint | Create | Partial rollback (JDBC only, not JPA) |
| `SUPPORTS` | Join | Run without | Read helpers |
| `MANDATORY` | Join | **Throw** | Enforce caller has TX |
| `NOT_SUPPORTED` | Suspend | Run without | Long non-TX work |
| `NEVER` | **Throw** | Run without | Assert no TX |

⚠️ `REQUIRES_NEW` takes a **second connection** while the first is held → under load with a small pool, every thread holds one and waits for another → **connection pool deadlock**.

### Rollback-only surprise
```java
@Transactional void outer() {
    try { inner.save(); }            // inner is REQUIRED, throws RuntimeException
    catch (Exception e) { /* swallow */ }
}   // commit → UnexpectedRollbackException: Transaction silently rolled back
```
The inner participant marked the **shared** transaction rollback-only.

## Rollback rules

Default: roll back on `RuntimeException` and `Error`; **commit on checked exceptions**. Override with `@Transactional(rollbackFor = Exception.class)` or team-wide convention.

## Isolation & anomalies

| Level | Dirty read | Non-repeatable read | Phantom | Notes |
|---|---|---|---|---|
| READ_UNCOMMITTED | ✔ | ✔ | ✔ | Rarely used |
| READ_COMMITTED | ✘ | ✔ | ✔ | **PostgreSQL / Oracle / SQL Server default** |
| REPEATABLE_READ | ✘ | ✘ | ✔* | **MySQL InnoDB default** (*gap locks prevent most phantoms) |
| SERIALIZABLE | ✘ | ✘ | ✘ | Postgres SSI may abort with serialization failure → retry |

The anomaly that bites in practice is the **lost update** / **write skew** under READ_COMMITTED: two requests read balance 100, both subtract 30, both write 70.

## Locking strategies

**Optimistic** (`@Version`) – no locks; `UPDATE … WHERE id=? AND version=?`; 0 rows → `OptimisticLockException` → retry or return 409. Best for low-contention, user-facing edits.

```java
@Entity class Account { @Id Long id; @Version long version; BigDecimal balance; }
```

**Pessimistic** – `SELECT … FOR UPDATE`:
```java
@Lock(LockModeType.PESSIMISTIC_WRITE)
@QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "3000"))
Optional<Account> findForUpdateById(Long id);
```
Best for high-contention hot rows (inventory counters, seat booking); keep transactions short; consistent lock ordering avoids deadlocks. `SKIP LOCKED` is great for job queues.

**Atomic SQL** – often best of all: `UPDATE stock SET qty = qty - :n WHERE sku = :s AND qty >= :n`.

## Production checklist

- Keep transactions **short** — no remote HTTP calls inside (holds DB connection + locks; and you can't roll back the HTTP call).
- `@Transactional(readOnly = true)` on queries: Hibernate skips dirty checking & flush, can route to replicas.
- Put `@Transactional` on the **service** layer, not controllers or repositories only.
- Set **timeouts** (`timeout = 5`) and Hikari `connectionTimeout`.
- Spring Boot's `spring.jpa.open-in-view` is **true** by default — disable it (lazy loading in views holds connections for the whole request).
- For "DB write + send message" use the **transactional outbox**, or at least `@TransactionalEventListener(AFTER_COMMIT)`.

## Worked example: inventory that went negative

**Symptom.** During a flash sale, a product with 5 units in stock sold 9 units — yet the stock table still shows `4`.

```java
@Transactional
public void reserve(long productId, int qty) {
    Product p = products.findById(productId).orElseThrow();   // SELECT stock = 5
    if (p.getStock() < qty) throw new OutOfStock();
    p.setStock(p.getStock() - qty);                            // UPDATE at commit
}
```

**Step 1 — replay the race.** Under PostgreSQL's default READ COMMITTED isolation, nine requests read `stock = 5` at almost the same moment. Each passes the check, and dirty checking writes the absolute value it computed: `UPDATE product SET stock = 4`. Nine sales, stock 4 — eight updates were lost and four units were oversold. Every transaction is individually fine; together they lose updates. Transactions give atomicity, not protection from this race.

**Step 2 — choose a fix by contention.**

| Option | Code | Behaviour |
|---|---|---|
| Atomic SQL (best here) | `UPDATE product SET stock = stock - :q WHERE id = :id AND stock >= :q` | DB does the maths; 0 rows updated means out of stock |
| Optimistic | `@Version long version;` on the entity | Conflicting writers get an exception → retry or 409 |
| Pessimistic | `@Lock(PESSIMISTIC_WRITE)` on the finder | Buyers queue on the row lock; keep the transaction short |

**Step 3 — implement the atomic version.**

```java
@Modifying
@Query("update Product p set p.stock = p.stock - :qty where p.id = :id and p.stock >= :qty")
int reserve(long id, int qty);

@Transactional
public void reserve(long productId, int qty) {
    if (products.reserve(productId, qty) == 0) throw new OutOfStock();
}
```

**How to tell it in an interview.** "Read-check-write under READ COMMITTED lost updates during a spike. For a hot counter we let the database do it with a conditional UPDATE and checked the affected row count; for user-edited entities we use `@Version` and return 409 on conflict."

## Cheat sheet

- **Transactions are bound to the current thread** — new threads (`@Async`, parallel streams) don't see them.
- **Default rollback:** unchecked exceptions and errors only; add `rollbackFor = Exception.class` if needed.
- **`REQUIRED`** joins; **`REQUIRES_NEW`** suspends and takes a second connection (pool-deadlock risk); **`NESTED`** uses a savepoint (JDBC only).
- **Swallowing an exception from a joined method** → `UnexpectedRollbackException` at commit.
- **Lost updates** need locking or versioning, not just `@Transactional`.
- **Hot counters:** atomic `UPDATE … WHERE`; **user edits:** `@Version`; **queues:** `FOR UPDATE SKIP LOCKED`.
- **Keep transactions short:** no HTTP calls or message sends inside; use the outbox pattern.
- **`readOnly = true`** for queries; **disable `spring.jpa.open-in-view`**.

<!-- signals -->
- Explains the thread-bound nature of transactions and its consequences for async code.
- Knows REQUIRES_NEW's second-connection cost and the rollback-only trap.
- Picks optimistic vs pessimistic vs atomic SQL based on contention, and handles retries/409s.
- Knows DB default isolation levels and anomalies like lost update/write skew.
- Keeps remote calls out of transactions; uses outbox for consistency with messaging.

<!-- pitfalls -->
- Expecting checked exceptions to roll back.
- Catching exceptions inside a transactional method and continuing.
- `@Transactional` on private methods or self-invocation.
- HTTP calls / Kafka sends inside a DB transaction assuming atomicity.
- Leaving `open-in-view` enabled.

<!-- questions -->
### Q: What's the difference between REQUIRED, REQUIRES_NEW and NESTED?
REQUIRED joins the current transaction (one physical TX; any participant's failure marks the whole thing rollback-only). REQUIRES_NEW suspends the current one and starts an independent physical transaction with its own connection; it commits/rolls back independently (good for audit records), but doubles connection usage. NESTED creates a savepoint within the same physical transaction; rolling back the nested part returns to the savepoint while the outer can still commit — supported by `DataSourceTransactionManager` (JDBC), not by JPA's.

### Q: [Expert] Two concurrent requests withdraw from the same account. How do you prevent a lost update?
Options by contention: (1) **Atomic conditional update** — `UPDATE account SET balance = balance - :amt WHERE id = :id AND balance >= :amt`, check affected rows; simplest and fastest. (2) **Optimistic locking** with `@Version` — conflicting writer gets `OptimisticLockingFailureException`; retry with back-off (`@Retryable` outside the TX) or return 409. (3) **Pessimistic lock** `PESSIMISTIC_WRITE` (`SELECT FOR UPDATE`) with a lock timeout — serializes access, good for very hot rows. Plus an idempotency key on the request to avoid double-processing on client retries, and a ledger (append-only entries) instead of mutable balance for auditability.

### Q: Why might you get UnexpectedRollbackException?
An inner method participating in the same transaction (REQUIRED) threw a runtime exception; the interceptor marked the transaction rollback-only. The outer method caught the exception and tried to commit; Spring rolls back and throws `UnexpectedRollbackException` to signal that the commit you asked for didn't happen. Fix: don't swallow, or use REQUIRES_NEW/NESTED for the part that's allowed to fail independently, or `noRollbackFor` if the exception is genuinely benign.

### Q: How do you keep a database update and a Kafka publish consistent?
Distributed 2PC (XA) is generally avoided. Use the **transactional outbox**: in the same DB transaction, write the business change and an `outbox` row; a relay (polling publisher or CDC with Debezium) publishes outbox rows to Kafka and marks them sent. Consumers must be idempotent since delivery is at-least-once. `@TransactionalEventListener(AFTER_COMMIT)` is a lighter alternative but loses the message if the process crashes after commit.

### Q: [Core] What does `readOnly = true` do?
It's a hint: Spring sets the JDBC connection read-only, and Hibernate sets flush mode to MANUAL and skips dirty checking/snapshots — reducing CPU and memory. Some setups use it to route to read replicas (`AbstractRoutingDataSource` / `LazyConnectionDataSourceProxy`). It doesn't prevent writes at the DB level on all drivers.
