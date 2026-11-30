---
slug: jpa-hibernate
title: Spring Data JPA & Hibernate Performance
level: Expert
readTime: 16
tags: JPA, Hibernate, N+1, persistence context, fetching, batching
summary: Persistence context mechanics, entity states, the N+1 problem and its fixes, fetching strategies, batching, second-level cache and when to drop down to SQL.
---

## Persistence context = first-level cache + unit of work

Within a transaction, the `EntityManager` keeps one managed instance per `(type, id)`, plus a **snapshot** of its loaded state. At **flush** (before commit, before JPQL queries touching those tables in AUTO mode), Hibernate **dirty-checks** every managed entity and emits UPDATEs.

```diagram
{
 "type": "states",
 "title": "JPA entity states",
 "width": 660,
 "height": 250,
 "start": "new",
 "states": [
  {
   "id": "new",
   "label": "TRANSIENT",
   "x": 90,
   "y": 55,
   "detail": "`new Order()` — not known to any persistence context, no row yet."
  },
  {
   "id": "managed",
   "label": "MANAGED",
   "x": 330,
   "y": 55,
   "tone": "ok",
   "detail": "Tracked by the persistence context with a snapshot. Just change a field: dirty checking issues the UPDATE at flush — no `save()` needed."
  },
  {
   "id": "removed",
   "label": "REMOVED",
   "x": 570,
   "y": 55,
   "tone": "bad",
   "detail": "Scheduled for DELETE at flush."
  },
  {
   "id": "detached",
   "label": "DETACHED",
   "x": 330,
   "y": 205,
   "tone": "warn",
   "detail": "Was managed, but the context was closed/cleared. Changes are NOT tracked; touching lazy associations throws `LazyInitializationException`."
  },
  {
   "id": "db",
   "label": "DB ROW",
   "x": 90,
   "y": 205,
   "detail": "Data exists in the database but no Java object is managing it."
  },
  {
   "id": "deleted",
   "label": "DELETED",
   "x": 570,
   "y": 205,
   "detail": "The row is gone after flush/commit; the Java object is now just an unmanaged object (Hibernate treats it as transient)."
  }
 ],
 "transitions": [
  {
   "from": "new",
   "to": "managed",
   "label": "persist()",
   "detail": "INSERT happens at flush (immediately for IDENTITY ids, which disables JDBC batching)."
  },
  {
   "from": "db",
   "to": "managed",
   "label": "find()",
   "detail": "`find()` or a JPQL query loads the row into the persistence context: one managed instance per (type, id) — the first-level cache."
  },
  {
   "from": "managed",
   "to": "detached",
   "label": "clear()",
   "detail": "`clear()`, `close()` or the end of the transaction (with open-in-view off) detaches everything. Common in batch jobs to keep memory flat."
  },
  {
   "from": "detached",
   "to": "managed",
   "label": "merge()",
   "detail": "SELECTs the row and copies the detached state onto a **different** managed instance, which it returns. Spring Data `save()` on an entity it thinks is not new does exactly this."
  },
  {
   "from": "managed",
   "to": "removed",
   "label": "remove()",
   "detail": "Cascades `REMOVE` if configured."
  },
  {
   "from": "removed",
   "to": "deleted",
   "label": "flush → DELETE",
   "detail": "DELETE is issued at flush/commit, after cascades and orphan removal."
  }
 ]
}
```

Consequences:
- You don't need `save()` on a managed entity — changing a field is enough.
- `save()` on a detached entity = `merge()` → **SELECT then copy** state.
- Loading 100k entities in one TX → huge memory + slow flushes. Use pagination/streams with `clear()`, or projections.

## N+1 queries

```java
List<Order> orders = orderRepo.findAll();               // 1 query
orders.forEach(o -> o.getLines().size());               // N queries (lazy collection)
```

Fixes:

| Technique | Example | Notes |
|---|---|---|
| Fetch join | `select o from Order o join fetch o.lines where …` | Watch duplicates (`distinct` is implicit in Hibernate 6) and **no pagination with collection fetch** (HHH90003004: in-memory paging!) |
| `@EntityGraph` | `@EntityGraph(attributePaths = {"lines", "customer"})` | Declarative per repository method |
| Batch fetching | `hibernate.default_batch_fetch_size=50` / `@BatchSize` | Turns N into N/50 `IN` queries; great default |
| DTO projection | `select new com.acme.OrderSummary(o.id, o.total) …` or interface/record projections | Read models: no entities, no dirty checking |
| Two-step paging | page IDs first, then fetch join by `id in :ids` | Pagination + collections |

**Detect it**: `spring.jpa.properties.hibernate.generate_statistics=true`, datasource-proxy / p6spy, Hypersistence `SQLStatementCountValidator` in tests asserting query counts.

## Fetching defaults

- `@ManyToOne` / `@OneToOne` are **EAGER** by default → make them `LAZY` explicitly.
- `@OneToMany` / `@ManyToMany` are LAZY.
- `LazyInitializationException` = accessing a lazy association outside the persistence context. Fix by fetching what you need in the query — **not** by `open-in-view` or `FetchType.EAGER`.

## Associations done right

```java
@Entity
class Order {
    @Id @GeneratedValue(strategy = GenerationType.SEQUENCE) Long id;
    @OneToMany(mappedBy = "order", cascade = ALL, orphanRemoval = true)
    private List<OrderLine> lines = new ArrayList<>();

    void addLine(OrderLine l) { lines.add(l); l.setOrder(this); }      // sync both sides
    void removeLine(OrderLine l) { lines.remove(l); l.setOrder(null); }
}
```

- Prefer **bidirectional `@OneToMany(mappedBy)`** or just `@ManyToOne` on the child; unidirectional `@OneToMany` without `@JoinColumn` creates a join table and extra statements.
- `@ManyToMany` with `List` deletes and reinserts all rows on change — use `Set` or model the join entity explicitly.
- Don't cascade from child to parent; don't use `CascadeType.REMOVE` on `@ManyToMany`.

## Batching writes

```yaml
spring.jpa.properties.hibernate:
  jdbc.batch_size: 50
  order_inserts: true
  order_updates: true
```

**`IDENTITY` generation disables insert batching** (Hibernate needs the ID immediately). Use `SEQUENCE` with pooled optimizer (`allocationSize=50`). For bulk loads beyond that: `JdbcTemplate.batchUpdate`, `COPY` (Postgres), or bulk JPQL `update`/`delete` (bypasses persistence context — clear it after).

## Caching

- 2nd-level cache (Ehcache/Infinispan/Hazelcast via JCache) – per entity/collection, good for read-mostly reference data. Beware stale data across services sharing a DB.
- Query cache – rarely worth it (invalidated by any write to the tables).
- Application-level caching (`@Cacheable` on service methods with Redis/Caffeine) is often simpler.

## When to leave JPA

Reporting, complex aggregations, window functions, bulk operations → native SQL, `JdbcClient`, jOOQ, or database views mapped to read-only entities. Using JPA for the write model and SQL for read models (CQRS-lite) is a mature pattern.

<!-- signals -->
- Explains the persistence context, dirty checking and flush timing rather than treating JPA as magic.
- Has a toolbox for N+1 and knows the pagination + fetch-join trap.
- Knows IDENTITY breaks batching, `@ManyToOne` is eager by default, and why `open-in-view` is harmful.
- Measures SQL count in tests; chooses projections or SQL for read-heavy paths.

<!-- pitfalls -->
- `FetchType.EAGER` everywhere to "fix" `LazyInitializationException`.
- Calling `repository.save()` in a loop with IDENTITY ids for 100k rows.
- `findAll()` on large tables, or `deleteAll()` (loads every entity, then deletes one by one).
- Lombok `@Data`/`@EqualsAndHashCode`/`@ToString` on entities (lazy loading, recursion, broken hash).

<!-- questions -->
### Q: What is the N+1 problem and how do you fix it in Spring Data JPA?
Loading N parent entities with one query and then triggering one additional query per parent when a lazy association is accessed. Fixes: fetch the association in the same query (`join fetch` or `@EntityGraph`), enable batch fetching (`default_batch_fetch_size`) so lazy loads are grouped into `IN` queries, or use DTO projections that select exactly the needed columns. Verify with SQL logging/statistics and guard with query-count assertions in tests.

### Q: [Expert] Why does Hibernate warn "firstResult/maxResults specified with collection fetch; applying in memory"?
Pagination with `LIMIT/OFFSET` applies to SQL rows, but a collection fetch join multiplies parent rows by children, so limiting rows would cut collections mid-way. Hibernate therefore loads **all** rows and pages in memory — a memory and performance bomb. Fix with two queries: page over parent IDs (`select o.id from Order o … order by … limit`), then `join fetch` where `o.id in :ids`; or rely on batch fetching instead of fetch joins; or use a projection. Set `hibernate.query.fail_on_pagination_over_collection_fetch=true` to make it an error.

### Q: Explain entity states and what `save()` does in Spring Data JPA.
Transient (new, not associated), managed (in the persistence context, tracked), detached (was managed, context closed/cleared), removed (scheduled for deletion). `SimpleJpaRepository.save()` calls `persist()` if `isNew()` (id null or version null, or `Persistable.isNew`) else `merge()`. With assigned IDs (e.g. UUIDs set in constructor) `isNew` is false → every insert does a SELECT first; implement `Persistable` or use `@Version` to avoid it.

### Q: How would you import 5 million rows efficiently with Spring Boot?
Avoid per-entity persistence-context overhead: use `JdbcTemplate.batchUpdate` / `JdbcClient` with batch size 500–5000 and `rewriteBatchedStatements=true` (MySQL) or `reWriteBatchedInserts=true` (Postgres), or the DB's bulk loader (`COPY`). If using JPA: SEQUENCE ids with pooled optimizer, `jdbc.batch_size`, `order_inserts`, flush/clear every batch, stateless session. Run in chunks with checkpoints (Spring Batch) for restartability, disable/defers secondary indexes if allowed, and monitor DB WAL/replication lag.

### Q: [Core] LAZY vs EAGER fetching?
LAZY loads the association on first access via a proxy or persistent collection; EAGER loads it immediately (join or extra select) every time the entity is loaded. Default all associations to LAZY and fetch what each use case needs explicitly — EAGER can't be turned off per query and causes over-fetching and N+1 on queries.
