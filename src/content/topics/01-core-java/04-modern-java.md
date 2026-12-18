---
slug: modern-java
title: Modern Java (8 → 21 → 25)
level: Advanced
readTime: 19
tags: records, sealed, pattern matching, streams, LTS
summary: The language and platform features that changed how senior engineers write Java — records, sealed types, pattern matching, switch expressions, streams done right and what landed in 21 and 25 LTS.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Modern Java in 2 minutes",
 "cards": [
  {
   "emoji": "📅",
   "title": "LTS versions to know",
   "text": "**8** (lambdas, streams), **11**, **17** (records, sealed; Spring Boot 3 needs it), **21** (virtual threads, pattern matching), **25** (newest LTS).",
   "punch": "Spring Boot 3 = Java 17+."
  },
  {
   "emoji": "📝",
   "title": "Records",
   "text": "`record Money(BigDecimal amount, String currency) {}`: constructor, getters, equals, hashCode and toString for free. Immutable data carriers in one line.",
   "tone": "ok"
  },
  {
   "emoji": "🔐",
   "title": "Sealed types",
   "text": "`sealed interface Payment permits Card, Wallet, Bank`: the compiler knows *every* subtype. Add a new one and every non-exhaustive switch fails to compile.",
   "tone": "info"
  },
  {
   "emoji": "🧩",
   "title": "Pattern matching switch",
   "text": "`switch (p) { case Card c -> …; case Wallet w -> …; }` with no `default` needed when the type is sealed. Goodbye instanceof chains.",
   "punch": "Sealed + switch = safe exhaustive logic.",
   "tone": "ok"
  },
  {
   "emoji": "🌊",
   "title": "Streams done right",
   "text": "Great for transforming collections. Avoid side effects in `map`, don't reach for `parallel()` by default, and a plain loop is fine when it's clearer.",
   "tone": "warn"
  },
  {
   "emoji": "🎁",
   "title": "Optional",
   "text": "Use it as a **return type** for “maybe no result”. Not for fields, not for parameters, and never call `get()` without checking.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "You add a new subtype to a sealed interface. What happens to switch expressions over it that have no default?",
  "options": [
   "They silently skip the new case",
   "They throw at runtime",
   "Nothing changes",
   "They fail to compile until you handle the new subtype"
  ],
  "answer": 3,
  "why": "Exhaustiveness checking: the compiler knows all permitted subtypes, so a missing case is a compile error, not a production bug."
 }
}
```

## Start here: the mental model

**In one sentence:** modern Java (17–25) lets you describe your data precisely — records for plain data, sealed types for "one of these cases", and pattern matching to handle each case — with the compiler checking you didn't forget one.

**An analogy.** Old Java was like a form where every field is optional free text: you had to check everything at runtime. Modern Java is like a well-designed form with dropdowns:

- A **record** is a form with fixed fields that can't change after submission (immutable data with `equals`/`hashCode`/`toString` for free).
- A **sealed interface** is a dropdown with a fixed list of options ("Approved", "Declined", "Pending").
- A **pattern-matching `switch`** is a handler that must deal with every option on the dropdown — if someone adds a new option, the compiler points to every handler you need to update.

**Why it matters for seniors.** Interviewers ask about modern features to see whether you keep your codebase current and whether you can *model a domain* safely. Being able to explain a Java 8 → 17/21 migration (and Spring Boot 2 → 3) is a very common senior question.

**How to think about it:**

1. Is this just data? → **record**.
2. Is it one of a fixed set of shapes? → **sealed interface + records**.
3. Need to act on each shape? → **switch with patterns**, no `default`, so the compiler checks exhaustiveness.
4. Processing collections? → **streams** when it reads better; plain loops when it doesn't.

## Key terms

| Term | Plain meaning |
|---|---|
| LTS | Long-Term Support release (8, 11, 17, 21, 25) — what companies standardise on |
| Record | Immutable data class with generated constructor, accessors, `equals`, `hashCode`, `toString` |
| Compact constructor | Record constructor without parameter list, used for validation |
| Sealed type | Class/interface whose permitted subtypes are listed explicitly |
| Pattern matching | Testing a value's shape and extracting its parts in one step (`case Declined(var r, var c)`) |
| Guard (`when`) | Extra condition on a `case` pattern |
| Exhaustiveness | Compiler proof that a `switch` covers every possible input |
| Switch expression | `switch` that returns a value, using `->` arms |
| Text block | Multi-line string literal using `"""` |
| Stream | Lazy pipeline of operations over a sequence of elements |
| Virtual thread | Lightweight thread managed by the JVM (Java 21) |
| Jakarta EE | The `jakarta.*` namespace that replaced `javax.*` (required by Spring Boot 3) |

## LTS timeline you should know

| LTS | Year | Headline features |
|---|---|---|
| 8 | 2014 | Lambdas, Streams, `Optional`, `java.time`, default methods, CompletableFuture |
| 11 | 2018 | `var` (10), `HttpClient`, `String` helpers, single-file `java` launcher, ZGC (exp.) |
| 17 | 2021 | Records, sealed classes, text blocks, switch expressions, `instanceof` pattern, strong encapsulation of JDK internals |
| 21 | 2023 | **Virtual threads**, record patterns, pattern matching for `switch`, sequenced collections, generational ZGC |
| 25 | 2025 | Scoped values (final), flexible constructor bodies, compact source files & instance `main`, module import declarations, compact object headers, AOT method profiling |

> Spring Boot 3.x requires **Java 17+** (Jakarta EE 9+ namespaces, `jakarta.*`). Migrating from Boot 2 means `javax → jakarta`, plus Hibernate 6 and Spring Security 6 changes.

## Records

```java
public record Money(BigDecimal amount, Currency currency) {
    public Money {                                  // compact canonical constructor
        Objects.requireNonNull(amount);
        if (amount.scale() > currency.getDefaultFractionDigits())
            throw new IllegalArgumentException("scale");
    }
    public Money plus(Money o) { check(o); return new Money(amount.add(o.amount), currency); }
}
```

- Final, shallowly immutable, auto `equals/hashCode/toString`, accessors without `get`.
- Great for DTOs, value objects, map keys, multiple return values, Spring `@ConfigurationProperties`.
- **Not** good as JPA entities (need no-arg ctor, mutability, proxies) — but fine as JPA projections / embeddables (Hibernate 6.2+).
- "Shallow": a `List` field can still be mutated → defensively copy with `List.copyOf`.

## Sealed types + pattern matching = algebraic data types

```java
public sealed interface PaymentResult permits Approved, Declined, Pending {}
public record Approved(String txId) implements PaymentResult {}
public record Declined(String reason, int code) implements PaymentResult {}
public record Pending(Duration retryAfter) implements PaymentResult {}

String describe(PaymentResult r) {
    return switch (r) {                                  // exhaustive: no default needed
        case Approved(var txId)                 -> "OK " + txId;
        case Declined(var reason, var code) when code >= 500 -> "Retryable: " + reason;
        case Declined(var reason, var code)     -> "Rejected: " + reason;
        case Pending(var after)                 -> "Retry in " + after.toSeconds() + "s";
    };
}
```

The compiler checks **exhaustiveness** — add a new permitted subtype and every switch that doesn't handle it fails to compile. This is the "data-oriented programming" style: a typed, compiler-checked alternative to the visitor pattern.

## Streams — use them well

```java
Map<Department, Double> avgSalary = employees.stream()
    .filter(Employee::active)
    .collect(Collectors.groupingBy(Employee::dept,
             Collectors.averagingDouble(Employee::salary)));

List<String> top = orders.stream()
    .sorted(Comparator.comparing(Order::total).reversed())
    .limit(10).map(Order::id).toList();         // Java 16 toList(): unmodifiable
```

- **Lazy** & single-use; intermediate ops fuse into one pass; short-circuiting (`findFirst`, `anyMatch`, `limit`).
- `parallelStream()` uses the common `ForkJoinPool` — avoid for blocking I/O, small data, or inside servers where the common pool is shared. Splittable sources (arrays, `ArrayList`) parallelize well; `LinkedList`/`iterate` don't.
- Don't mutate external state in `forEach`/`map` — use collectors.
- `Collectors.toMap` throws on duplicate keys — pass a merge function.
- Java 22+ **Stream Gatherers** (final in 24): custom intermediate ops (`windowFixed`, `fold`, `mapConcurrent`).

## Optional — return type, not a field

Use for **return values** that may be absent. Don't use as fields, parameters or in collections; don't call `get()` without checking — prefer `orElseThrow`, `map`, `orElseGet` (lazy) vs `orElse` (eager!).

## Other things worth name-dropping

- **Text blocks** for SQL/JSON in tests.
- **`var`** – local inference; use when the type is obvious from the right-hand side.
- **Helpful NPEs** (14) – tells you which variable was null.
- **`HttpClient`** (11) – HTTP/2, async; Spring 6.1's `RestClient` / `JdkClientHttpRequestFactory`.
- **Strong encapsulation** (16/17) – `--add-opens` needed for old reflection-heavy libs.
- **Foreign Function & Memory API** (22) – replacement for JNI and `Unsafe` off-heap access.
- **Scoped values** (25) – immutable, inheritable alternative to `ThreadLocal`, designed for virtual threads.

## Worked example: replacing a status flag mess with sealed types

**Before.** A payment result was a class with nullable fields and a status string:

```java
class PaymentResult {
    String status;          // "APPROVED", "DECLINED", "PENDING"
    String txId;            // only for APPROVED
    String declineReason;   // only for DECLINED
    Integer declineCode;    // only for DECLINED
    Duration retryAfter;    // only for PENDING
}
```

Bugs kept appearing: code read `txId` on a declined payment (null), a new status `"REFUNDED"` was added and two `if/else` chains silently ignored it.

**After.**

```java
public sealed interface PaymentResult permits Approved, Declined, Pending {}
public record Approved(String txId) implements PaymentResult {}
public record Declined(String reason, int code) implements PaymentResult {}
public record Pending(Duration retryAfter) implements PaymentResult {}

HttpStatus toStatus(PaymentResult r) {
    return switch (r) {
        case Approved a -> HttpStatus.CREATED;
        case Declined(var reason, var code) when code >= 500 -> HttpStatus.SERVICE_UNAVAILABLE;
        case Declined d -> HttpStatus.PAYMENT_REQUIRED;
        case Pending p -> HttpStatus.ACCEPTED;
    };
}
```

**What changed.**

- Each case carries only the data it really has — no nullable "maybe" fields.
- When the team adds `record Refunded(BigDecimal amount)` to the `permits` list, **every** switch without a `Refunded` case stops compiling, so nothing is forgotten.
- Records give correct `equals`/`hashCode` for free, so these values work as map keys and in tests.

**How to tell it in an interview.** "We modelled outcomes as a sealed interface of records. Adding a new outcome became a compile-time checklist instead of a production incident."

## Cheat sheet

- **Records:** immutable data, validate in the compact constructor, copy mutable inputs (`List.copyOf`); not for JPA entities.
- **Sealed + switch:** no `default` on sealed hierarchies, so new subtypes break the build where they must be handled.
- **Guarded cases go before unguarded ones** of the same type (otherwise "dominated case label").
- **Streams:** lazy, single-use; prefer `toList()`; use `groupingBy`/`toMap` (with a merge function) for aggregation.
- **Avoid `parallelStream()`** in servers unless the work is CPU-bound and large.
- **Optional:** return type only; `orElseGet` for expensive defaults; never `get()` without checking.
- **Spring Boot 3 needs Java 17+** and `jakarta.*`; use OpenRewrite for the migration.
- **Java 21:** virtual threads, record patterns, pattern-matching switch, sequenced collections. **Java 25:** scoped values, compact object headers.

<!-- signals -->
- Uses sealed interfaces + records + exhaustive switch to model domain states instead of enums-with-flags or instanceof chains.
- Knows when not to use streams (checked exceptions, complex control flow, hot loops) and the pitfalls of parallel streams.
- Can describe a real migration (8 → 17/21, Boot 2 → 3, javax → jakarta) and its gotchas.
- Knows which features are final vs preview in the JDK they target.

<!-- pitfalls -->
- `orElse(expensiveCall())` — always evaluated; use `orElseGet`.
- Using `parallelStream()` in a web request with blocking calls — starves the common pool for everyone.
- Records as JPA entities, or assuming records are deeply immutable.
- `Collectors.toList()` vs `Stream.toList()` — the latter is unmodifiable and null-tolerant; code that later calls `add()` breaks.

<!-- questions -->
### Q: What problems do sealed classes solve that enums or abstract classes don't?
Enums give a closed set of **instances** with the same shape; sealed types give a closed set of **types**, each with its own data. Abstract classes are open to any subclass, so the compiler can't reason about completeness. With sealed + records + pattern-matching `switch`, the compiler enforces exhaustiveness, so adding a variant surfaces every place that must handle it — safer refactoring of domain states such as payment results, workflow steps, or AST nodes. They also document intent and allow controlled extension across a module/package.

### Q: [Expert] How did you migrate a large codebase from Java 8/Spring Boot 2 to Java 21/Boot 3?
A structured answer: inventory (dependencies, `javax.*`, internal JDK API usage via `jdeps --jdk-internals`), upgrade the build toolchain first (Maven/Gradle plugins, Lombok, MapStruct, Mockito), move to Boot 2.7 and fix deprecations (Security `WebSecurityConfigurerAdapter` removal, properties migrator `spring-boot-properties-migrator`), run **OpenRewrite** recipes for `javax → jakarta` and Boot 3, handle Hibernate 6 changes (ID generators, query semantics, `@Type`), then switch the runtime JDK, retune GC, and only then adopt new language features. Ship behind canaries, compare latency/GC metrics, and keep a rollback path.

### Q: When would you avoid streams?
Hot loops where allocation and lambda overhead matter (measure with JMH), code with checked exceptions or complex early-exit logic, when debugging/readability suffers (deep nested collectors), and parallel streams with blocking I/O or small inputs. Plain loops are not a code smell.

### Q: Explain `map` vs `flatMap` on Streams and on Optional.
`map` transforms each element `T → R`. `flatMap` takes `T → Stream<R>` (or `Optional<R>`) and flattens, avoiding `Stream<Stream<R>>` / `Optional<Optional<R>>`. Example: `orders.stream().flatMap(o -> o.lines().stream())` gives all order lines; `user.flatMap(User::address)` when `address()` itself returns `Optional`.

### Q: [Core] What do records generate and can you customize them?
A private final field and public accessor per component, a canonical constructor, and `equals`, `hashCode`, `toString` based on all components. You can add a compact constructor for validation/normalization, extra constructors (delegating to the canonical one), static factories, instance methods, and override accessors or `equals`. You can't add instance fields or extend another class (records implicitly extend `Record`), but you can implement interfaces.
