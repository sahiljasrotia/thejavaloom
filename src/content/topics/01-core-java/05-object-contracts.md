---
slug: object-contracts-generics
title: Object Contracts, Generics & Exceptions
level: Core
readTime: 15
tags: equals, hashCode, immutability, generics, PECS, exceptions
summary: equals/hashCode contracts, designing immutable types, type erasure, wildcards (PECS) and an exception strategy that scales across a large codebase.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "equals, generics & exceptions in 2 minutes",
 "cards": [
  {
   "emoji": "🤝",
   "title": "equals and hashCode go together",
   "text": "If two objects are `equals`, they **must** return the same `hashCode`. Break this and HashMap and HashSet quietly misbehave.",
   "punch": "Override both or neither.",
   "tone": "bad"
  },
  {
   "emoji": "👻",
   "title": "The vanishing object",
   "text": "Put an object in a HashSet, then change a field used in its hashCode. Now `contains` can't find it: it's sitting in the wrong bucket.",
   "tone": "warn"
  },
  {
   "emoji": "🧊",
   "title": "Immutable by design",
   "text": "Final class, private final fields, no setters, defensive copies of mutable inputs (or just use a **record**). Free thread-safety.",
   "tone": "ok"
  },
  {
   "emoji": "🫥",
   "title": "Type erasure",
   "text": "Generics exist only at compile time. At runtime `List<String>` and `List<Integer>` are both just `List`, so you can't do `new T()` or `instanceof List<String>`.",
   "tone": "info"
  },
  {
   "emoji": "📥",
   "title": "PECS",
   "text": "**Producer Extends, Consumer Super.** Reading from it? `? extends T`. Writing into it? `? super T`. Example: `Collections.copy(List<? super T> dest, List<? extends T> src)`.",
   "punch": "Read → extends. Write → super."
  },
  {
   "emoji": "🚨",
   "title": "Exception strategy",
   "text": "Mostly unchecked exceptions, one handler at the edge (e.g. `@ControllerAdvice`), wrap with the cause, and never swallow `catch (Exception e) {}`.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "An Order is in a HashSet. You change its status field, which is used in hashCode(). What does set.contains(order) return?",
  "options": [
   "Probably false: the object is in the bucket for its old hash",
   "true, always",
   "It throws ConcurrentModificationException",
   "It depends on equals() only"
  ],
  "answer": 0,
  "why": "HashSet looks in the bucket for the new hash and doesn't find it. Never mutate fields used in hashCode while the object is in a hash collection."
 }
}
```

## Start here: the mental model

**In one sentence:** `equals` and `hashCode` define what "the same object" means for your type, generics let the compiler check types for you (then disappear at runtime), and exceptions are how your code reports that something couldn't be done.

**An analogy for equals/hashCode.** A library shelves books by the first letter of the title (`hashCode`) and then compares the full title (`equals`):

- Two copies of the same book must get the **same shelf letter** — otherwise the librarian looks on the wrong shelf and says "not found".
- Two different books may share a shelf letter — that's fine, the full-title check sorts them out.
- If you change a book's title after shelving it, it now sits on the wrong shelf forever.

That is the whole contract: **equal objects must have equal hash codes**, and the fields used must not change while the object is in a hash-based collection.

**Generics in one picture.** `List<String>` is a promise checked by the compiler. At runtime the JVM only sees `List` (*type erasure*). Wildcards answer "who can I read from, and who can I write into?" — remember **PECS: Producer `extends`, Consumer `super`**.

**Why it matters.** These are the bugs that pass code review: a set with duplicates, a JPA entity that "disappears" from a `HashSet` after saving, an API that won't accept a `List<Integer>` where it should, a checked exception that commits a transaction instead of rolling back.

## Key terms

| Term | Plain meaning |
|---|---|
| `equals` contract | Reflexive, symmetric, transitive, consistent, and `x.equals(null)` is false |
| `hashCode` contract | Equal objects must return equal hash codes |
| Identity vs equality | Same object in memory (`==`) vs same value (`equals`) |
| Immutable object | State can't change after construction — safe to share and use as a key |
| Type erasure | Generic type parameters are removed after compilation |
| Wildcard | `?` in a generic type: `? extends T` (read) or `? super T` (write) |
| PECS | Producer Extends, Consumer Super |
| Invariance | `List<Integer>` is *not* a `List<Number>` |
| Checked exception | Must be declared or caught (`IOException`) |
| Unchecked exception | `RuntimeException` and subclasses — no declaration needed |
| Exception translation | Wrapping a low-level exception in a domain one, keeping the cause |

## equals & hashCode contract

1. **Reflexive, symmetric, transitive, consistent**, `x.equals(null) == false`.
2. Equal objects **must** have equal hash codes (not vice-versa).
3. Use the fields that define identity; keep them immutable.

```java
@Override public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof Isbn other)) return false;     // pattern matching
    return value.equals(other.value);
}
@Override public int hashCode() { return value.hashCode(); }
```

**`instanceof` vs `getClass()`**: `instanceof` allows subclasses to be equal (can break symmetry if a subclass adds state); `getClass()` is strict. Prefer final classes/records so the question disappears.

### JPA entities are special
Hibernate proxies are subclasses, and IDs are null before persist. Use a **business key** (natural ID) or the ID with a constant `hashCode()`:

```java
@Override public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof Order other)) return false;    // NOT getClass() – proxies!
    return id != null && id.equals(other.getId());
}
@Override public int hashCode() { return getClass().hashCode(); } // stable across persist
```

## Immutability checklist

- `final` class (or private constructor + factories), all fields `private final`.
- No setters; "withers" return new instances.
- Defensive copies in and out for mutable components (`List.copyOf`, `Date` → use `Instant`).
- Benefits: thread-safe by construction, safe map keys, cacheable, simpler reasoning. Cost: allocation (cheap young-gen objects).

## Generics & type erasure

Generics are a **compile-time** feature; at runtime `List<String>` and `List<Integer>` are both `List`. Consequences:

- No `new T()`, no `T.class`, no `instanceof List<String>`, no generic arrays.
- Bridge methods are generated for overriding with generic types.
- Recover type info with **type tokens**: `Class<T>`, Jackson's `TypeReference<List<Foo>>`, Spring's `ParameterizedTypeReference` / `ResolvableType`.

### PECS — Producer Extends, Consumer Super

```java
// Copy from a producer of T (extends) into a consumer of T (super)
static <T> void copy(List<? super T> dest, List<? extends T> src) {
    for (T t : src) dest.add(t);
}
static <T extends Comparable<? super T>> T max(Collection<? extends T> c) { ... }
```

- `List<? extends Number>` – read as `Number`, can't add (except null).
- `List<? super Integer>` – can add `Integer`, read only as `Object`.
- Generics are **invariant**: `List<Integer>` is not a `List<Number>`. Arrays are covariant (and throw `ArrayStoreException`).

## Exceptions strategy

| | Checked | Unchecked |
|---|---|---|
| Base | `Exception` | `RuntimeException` |
| Intent | Recoverable by caller | Programming error / unrecoverable at that layer |
| Modern use | I/O at boundaries | Most domain & framework code (Spring translates to `DataAccessException`) |

Senior practices:
- **Translate at boundaries**: low-level exceptions → domain exceptions (`PaymentDeclinedException`), keeping the cause.
- One **global handler** (`@RestControllerAdvice`) maps exceptions → `ProblemDetail` (RFC 9457).
- Never swallow; log **once** where handled, not at every layer.
- `try-with-resources` for `AutoCloseable`; suppressed exceptions are retained.
- Don't use exceptions for control flow in hot paths (stack trace capture is expensive; override `fillInStackTrace` for pre-allocated exceptions if needed).
- `@Transactional` rolls back on **unchecked** exceptions by default only — checked ones commit unless `rollbackFor`.

## Worked example: the order that vanished from a Set

**Symptom.** A batch job collects orders into a `HashSet<Order>` before saving them. After `repository.saveAll(...)`, `set.contains(order)` returns `false` for orders that are obviously in the set.

**Step 1 — inspect `equals`/`hashCode`.**

```java
@Entity class Order {
    @Id @GeneratedValue Long id;
    @Override public int hashCode() { return Objects.hash(id); }
    @Override public boolean equals(Object o) { return o instanceof Order other && Objects.equals(id, other.id); }
}
```

**Step 2 — follow the hash.** Before saving, `id` is `null`, so every order is filed under `Objects.hash(null)`. `saveAll` assigns real ids, which changes `hashCode()`. The set still holds each order in the bucket of its *old* hash, so lookups with the new hash look in the wrong bucket.

**Step 3 — fix it.** Two good options:

```java
// Option A: business key assigned at creation (best)
@NaturalId @Column(nullable = false, updatable = false)
private String orderNumber;   // equals/hashCode use orderNumber

// Option B: id-based equality with a constant hashCode
@Override public int hashCode() { return getClass().hashCode(); }
@Override public boolean equals(Object o) {
    return o instanceof Order other && id != null && id.equals(other.getId());
}
```

**How to tell it in an interview.** "The hash was based on a generated id that changed on persist, so the entity moved buckets. We switched to an immutable business key; for entities without one, id-based `equals` with a constant `hashCode` is the safe pattern."

## Cheat sheet

- **Override `equals` and `hashCode` together**, using the same immutable fields.
- **Prefer records or final classes** so subclassing can't break symmetry.
- **JPA entities:** use `instanceof` (proxies are subclasses), a business key or id-with-constant-hash; never Lombok `@Data`.
- **Generics are compile-time only:** no `new T()`, no `instanceof List<String>`; use `Class<T>` or `TypeReference` to keep type info.
- **PECS:** read from `? extends T`, write into `? super T`.
- **`List<Integer>` is not a `List<Number>`** (invariance); arrays are covariant and can throw `ArrayStoreException`.
- **Exceptions:** unchecked domain exceptions, translated at boundaries, mapped once to HTTP errors, logged once.
- **`@Transactional` rolls back on unchecked exceptions only** unless you set `rollbackFor`.

<!-- signals -->
- Knows the JPA-entity equals/hashCode trap with proxies and generated IDs.
- Explains PECS with a real API signature (`Collections.copy`, `Comparator<? super T>`).
- Has an opinionated exception strategy for a multi-team codebase: hierarchy, translation, single logging point, ProblemDetail.

<!-- pitfalls -->
- Overriding `equals` without `hashCode` (HashSet duplicates).
- Using `getClass()` in entity equals → proxies never equal real instances.
- Catching `Exception` and logging + rethrowing at every layer → duplicated stack traces.
- Raw types (`List list`) disabling type checks.

<!-- questions -->
### Q: What breaks if `hashCode` is not overridden but `equals` is?
Hash-based collections place equal objects in different buckets, so `set.contains(equalObj)` returns false, duplicates appear in `HashSet`, and `HashMap.get` misses. The contract "equal objects have equal hash codes" is violated.

### Q: How do you implement equals/hashCode for a JPA entity?
Avoid all-field equality (lazy associations trigger loads, mutable fields change the hash). Options: (1) use a natural/business key that's immutable and assigned at creation (e.g. `@NaturalId` ISBN or a client-generated UUID) — the cleanest; (2) use the DB id with `instanceof` (proxy-safe) and a constant `hashCode` so the hash doesn't change when the id is assigned on persist. Use getters, not fields, when comparing the other object (proxy fields may be uninitialized).

### Q: Explain type erasure and how frameworks still know generic types.
The compiler checks types then erases parameters to their bounds, inserting casts. But generic type information **declared in signatures** (fields, method return/parameter types, superclass declarations) is preserved in class metadata and accessible via reflection (`getGenericSuperclass`, `ParameterizedType`). That's how the "super type token" trick works: `new TypeReference<List<User>>(){}` creates an anonymous subclass whose superclass declaration carries `List<User>`. Spring's `ResolvableType` uses this to inject `Repository<User>` beans by generic type.

### Q: [Advanced] Checked or unchecked exceptions for a domain/service layer?
Most modern codebases prefer **unchecked** domain exceptions: checked exceptions leak implementation details through signatures, compose poorly with lambdas/streams, and Spring's transactional rollback defaults to unchecked. Use a small hierarchy (e.g. `DomainException` → `NotFoundException`, `ConflictException`, `BusinessRuleViolation`) mapped to HTTP status in one advice. Keep checked exceptions at true boundaries where the caller can realistically recover.

### Q: [Core] What is `? super T` used for?
Consumers. A `Comparator<? super T>` can compare `T` because something that compares supertypes can compare subtypes; a `List<? super Integer>` can accept `Integer`s whether it is a `List<Integer>`, `List<Number>` or `List<Object>`. It makes APIs more flexible for callers.
