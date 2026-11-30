---
slug: transactions
title: Transactions Deep Dive
level: Expert
readTime: 14
tags: "@Transactional", propagation, isolation, locking, rollback
summary: How @Transactional actually works, propagation and isolation levels, rollback rules, optimistic vs pessimistic locking and the traps that cause data bugs in production.
---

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
