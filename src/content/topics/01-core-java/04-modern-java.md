---
slug: modern-java
title: Modern Java (8 → 21 → 25)
level: Advanced
readTime: 15
tags: records, sealed, pattern matching, streams, LTS
summary: The language and platform features that changed how senior engineers write Java — records, sealed types, pattern matching, switch expressions, streams done right and what landed in 21 and 25 LTS.
---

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
