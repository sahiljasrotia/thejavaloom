---
slug: aop-proxies
title: AOP & Proxies
level: Advanced
readTime: 14
tags: AOP, JDK proxy, CGLIB, self-invocation, aspects
summary: JDK dynamic proxies vs CGLIB, how Spring weaves @Transactional/@Cacheable/@Async, the self-invocation trap and writing production-grade aspects.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring AOP in 2 minutes",
 "cards": [
  {
   "emoji": "🎭",
   "title": "Spring wraps your bean",
   "text": "`@Transactional`, `@Cacheable`, `@Async`: Spring hands out a **proxy** that runs extra code around your real method."
  },
  {
   "emoji": "🔧",
   "title": "Two kinds of proxy",
   "text": "**JDK proxy:** implements your interface. **CGLIB:** subclasses your class (Boot's default). That's why `final` methods can't be advised.",
   "tone": "info"
  },
  {
   "emoji": "🪞",
   "title": "The self-invocation trap",
   "text": "`this.save()` inside the same class skips the proxy, so **no transaction, no cache, no async**. The #1 Spring interview gotcha.",
   "punch": "Self-calls bypass the proxy.",
   "tone": "bad"
  },
  {
   "emoji": "🛠️",
   "title": "Fixes",
   "text": "Move the method to another bean (best), inject yourself lazily, or use `TransactionTemplate` for programmatic control.",
   "tone": "ok"
  },
  {
   "emoji": "📖",
   "title": "The vocabulary",
   "text": "**Aspect** = the module. **Advice** = the code that runs (before/after/around). **Pointcut** = where it applies. **Join point** = the method call.",
   "tone": "info"
  },
  {
   "emoji": "🔢",
   "title": "Order matters",
   "text": "Retry outside the transaction = each attempt gets a fresh transaction. Inside = retrying a doomed one. Set `@Order` deliberately.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "`placeOrder()` calls `this.audit()`, which is annotated with @Transactional(REQUIRES_NEW). Does audit get its own transaction?",
  "options": [
   "Yes, always",
   "No: the self-call skips the proxy",
   "Only with JDK proxies",
   "Only if audit is public"
  ],
  "answer": 1,
  "why": "The annotation is applied by the proxy; `this` is the raw object. Move audit() to a separate bean."
 }
}
```

## Start here: the mental model

**In one sentence:** Spring adds behaviour like transactions, caching, security and retries by putting a *proxy* object in front of your bean — callers talk to the proxy, the proxy runs the extra behaviour, then calls your real method.

**An analogy: a receptionist.** You never walk straight into the manager's office; the receptionist (proxy) intercepts you: checks your badge (security), opens a meeting record (transaction), checks whether the answer is already on file (cache), and only then lets you in to the manager (your method). On the way out, the receptionist closes the meeting record (commit or rollback).

The catch: if the manager calls *themself* from inside the office (`this.otherMethod()`), nobody passes the reception desk — so none of those checks happen. That is the **self-invocation trap**, behind most "my `@Transactional` / `@Async` / `@Cacheable` doesn't work" questions.

**Two ways to build a proxy:**

| | JDK dynamic proxy | CGLIB (Spring Boot default) |
|---|---|---|
| How | Implements your interfaces | Generates a subclass of your class |
| Needs | An interface | A non-final class |
| Can't intercept | Methods not on the interface | `final` and `private` methods |

**How to think about any annotation-driven feature:** *Is the call coming from outside the bean, through the proxy? Is the method public and not final? Which advice runs first if there are several?*

## Key terms

| Term | Plain meaning |
|---|---|
| AOP | Aspect-Oriented Programming: adding cross-cutting behaviour without editing each method |
| Proxy | Wrapper object that intercepts calls to the real bean (target) |
| Target | The real bean behind the proxy |
| Aspect | Module of cross-cutting behaviour (e.g. auditing) |
| Advice | The code that runs: `@Before`, `@After`, `@Around`… |
| Pointcut | Expression choosing which methods the advice applies to |
| Join point | A point where advice can run — in Spring AOP, a method execution |
| Interceptor chain | The ordered list of advice around a method |
| Self-invocation | A bean calling its own method via `this`, bypassing the proxy |
| Weaving | Linking aspects into code: at runtime via proxies (Spring) or at compile/load time (AspectJ) |

## Proxy-based AOP

Spring AOP creates a **proxy** around the target bean at the end of initialization (`postProcessAfterInitialization`). Callers hold the proxy; the proxy runs the advice chain then delegates to the target.

```diagram
{
 "type": "flow",
 "title": "A call through a Spring AOP proxy",
 "dir": "row",
 "nodes": [
  {
   "id": "caller",
   "label": "Caller",
   "sub": "OrderController",
   "detail": "Holds a reference to the proxy, injected by Spring."
  },
  {
   "id": "proxy",
   "label": "Proxy",
   "sub": "OrderService$$SpringCGLIB$$0",
   "detail": "A generated subclass (CGLIB, Boot's default) or interface implementation (JDK proxy)."
  },
  {
   "id": "tx",
   "label": "TransactionInterceptor",
   "sub": "BEGIN … COMMIT",
   "detail": "Binds a connection to the thread, commits or rolls back on unchecked exceptions."
  },
  {
   "id": "cache",
   "label": "CacheInterceptor",
   "sub": "@Cacheable",
   "detail": "Returns cached value or proceeds and stores the result."
  },
  {
   "id": "target",
   "label": "target.place()",
   "sub": "your code",
   "kind": "ok",
   "detail": "The real bean."
  },
  {
   "id": "self",
   "label": "this.place()",
   "sub": "raw target",
   "kind": "bad",
   "detail": "`this` is the raw object, not the proxy. No interceptor sees this call: no transaction, no cache, no security."
  }
 ],
 "variants": [
  {
   "label": "external call",
   "path": [
    "caller",
    "proxy",
    "tx",
    "cache",
    "target"
   ],
   "tone": "ok",
   "note": "Every advisor runs around the target method, outer to inner."
  },
  {
   "label": "self-invocation",
   "path": [
    "caller",
    "proxy",
    "target",
    "self"
   ],
   "answers": {
    "proxy": "placeAll(): no advice",
    "target": "placeAll()"
   },
   "tone": "bad",
   "note": "Move `place()` to another bean, use `TransactionTemplate`, or AspectJ weaving."
  }
 ]
}
```

| | JDK dynamic proxy | CGLIB (ByteBuddy-like subclassing) |
|---|---|---|
| Requires | An interface | A non-final class |
| Mechanism | `java.lang.reflect.Proxy` implements interfaces | Generates a subclass overriding methods |
| Can't proxy | Non-interface methods | `final` classes/methods, `private` methods |
| Spring Boot default | — | **CGLIB** (`spring.aop.proxy-target-class=true`) |

## The self-invocation trap

```java
@Service
public class OrderService {
    public void placeAll(List<Order> orders) {
        orders.forEach(this::place);          // `this` = target, NOT the proxy
    }
    @Transactional(propagation = REQUIRES_NEW)
    public void place(Order o) { ... }        // advice never runs from placeAll
}
```

Fixes (best first): move the method to **another bean**; use `TransactionTemplate` programmatically; inject self via `@Lazy` / `ObjectProvider` (smell); AspectJ compile/load-time weaving (no proxies).

Same trap applies to `@Async`, `@Cacheable`, `@Retryable`, `@PreAuthorize`, `@Validated`.

## AspectJ terminology

- **Join point** – a method execution (Spring AOP supports only method execution).
- **Pointcut** – expression selecting join points: `execution(* com.acme..service.*.*(..))`, `@annotation(com.acme.Audited)`, `within(...)`, `bean(*Service)`.
- **Advice** – `@Before`, `@AfterReturning`, `@AfterThrowing`, `@After`, `@Around`.
- **Aspect** – pointcuts + advice. Order with `@Order` (lower = outer).

## A production-grade aspect

```java
@Target(METHOD) @Retention(RUNTIME)
public @interface Audited { String action(); }

@Aspect @Component @Order(Ordered.LOWEST_PRECEDENCE - 10)
@RequiredArgsConstructor
class AuditAspect {
    private final AuditLog audit;

    @Around("@annotation(audited)")
    Object around(ProceedingJoinPoint pjp, Audited audited) throws Throwable {
        long start = System.nanoTime();
        try {
            Object result = pjp.proceed();
            audit.success(audited.action(), pjp.getArgs(), elapsed(start));
            return result;
        } catch (Throwable t) {
            audit.failure(audited.action(), t, elapsed(start));
            throw t;                                    // never swallow
        }
    }
}
```

Use AOP for genuinely **cross-cutting** concerns: transactions, security, caching, metrics/tracing (Micrometer's `@Observed`/`@Timed`), auditing, idempotency, multi-tenancy routing. Avoid hiding business logic in aspects — it hurts readability.

## Ordering matters

`@Transactional` default order is `LOWEST_PRECEDENCE`. If a `@Retryable` aspect is *inside* the transaction, retries reuse a rollback-only transaction and fail. Put retry **outside** (higher precedence / lower order value) so each attempt gets a fresh transaction.

## Worked example: retries that made things worse

**Symptom.** An order service retries `placeOrder` on `OptimisticLockingFailureException`. Instead of succeeding on the second attempt, every retried order fails with:

```
UnexpectedRollbackException: Transaction silently rolled back because it has been marked as rollback-only
```

```java
@Service
public class OrderService {
    @Transactional
    @Retryable(retryFor = OptimisticLockingFailureException.class, maxAttempts = 3)
    public void placeOrder(OrderCommand cmd) { … }
}
```

**Step 1 — draw the interceptor chain.** Both annotations become interceptors on the same proxy. Here the transaction interceptor ran *outside* the retry interceptor:

`caller → TransactionInterceptor (BEGIN) → RetryInterceptor → placeOrder()`

Attempt 1 fails inside the repository; the repository's own transactional participation marks the **shared** transaction rollback-only. The retry interceptor catches the exception and tries again — inside the same doomed transaction. Attempt 2 "succeeds", then the commit fails.

**Step 2 — fix the order.** Each retry needs a fresh transaction, so retry must wrap the transaction. Simplest and clearest: put them on different beans.

```java
@Service
class OrderFacade {
    private final OrderService orders;
    @Retryable(retryFor = OptimisticLockingFailureException.class, maxAttempts = 3, backoff = @Backoff(100))
    public void placeOrder(OrderCommand cmd) { orders.placeOrder(cmd); }   // new TX per attempt
}

@Service
class OrderService {
    @Transactional
    public void placeOrder(OrderCommand cmd) { … }
}
```

**How to tell it in an interview.** "The retry ran inside the transaction, so every retry reused a transaction already marked rollback-only. We moved retry to a facade bean so each attempt goes through the transactional proxy and gets a new transaction."

## Cheat sheet

- **Proxies only intercept calls that come through the proxy** — not `this.method()`.
- **Fix self-invocation** by moving the method to another bean (best), using `TransactionTemplate`, or AspectJ weaving.
- **CGLIB can't intercept `final` or `private` methods** — annotations there are silently ignored.
- **Order matters:** retry must wrap the transaction; use `@Order` or separate beans.
- **Same trap** for `@Transactional`, `@Async`, `@Cacheable`, `@Retryable`, `@PreAuthorize`, `@Validated`.
- **Use `@Around` advice** for timing, auditing, idempotency — and always rethrow exceptions.
- **Keep business logic out of aspects**; aspects are for cross-cutting concerns.
- **`getClass()` on a bean returns the proxy subclass** (`Foo$$SpringCGLIB$$0`).

<!-- signals -->
- Explains JDK vs CGLIB proxies and Boot's CGLIB default.
- Recognizes self-invocation as the cause of "my @Transactional/@Async/@Cacheable doesn't work".
- Knows aspect ordering issues (retry vs transaction).
- Uses annotations + `@Around` for reusable cross-cutting behaviour, without swallowing exceptions.

<!-- pitfalls -->
- Annotating `private` or `final` methods and expecting advice.
- Advising everything with broad pointcuts (`execution(* *(..))`) → startup and runtime overhead.
- Swallowing exceptions in `@Around`.
- Relying on proxy `equals`/`getClass()` (proxies are subclasses — `getClass()` returns `Foo$$SpringCGLIB$$0`).

<!-- questions -->
### Q: Why doesn't my @Transactional method work when called from the same class?
Spring AOP is proxy-based: the transaction interceptor lives in the proxy. Internal calls use `this`, which is the raw target, bypassing the proxy. Move the method to a different bean (cleanest), use `TransactionTemplate`, or use AspectJ weaving. Also check: method must be public (non-public is supported for class-based proxies since 6.0 but not private), not final, and the bean must be Spring-managed.

### Q: JDK dynamic proxy vs CGLIB proxy?
JDK proxies implement the bean's interfaces at runtime; you can only cast/inject the bean by interface type. CGLIB generates a subclass, so it works for classes without interfaces, but can't intercept final/private methods and can't subclass final classes; the constructor is invoked through Objenesis without running it twice. Spring Boot defaults to CGLIB to avoid "bean is not of type X" injection surprises.

### Q: [Expert] In what order are @Transactional and @Retryable applied, and why does it matter?
Both are advisors with an order. If the retry interceptor sits inside the transaction interceptor, the first failure marks the transaction rollback-only and subsequent retries run inside the same doomed transaction (or the persistence context holds stale state) — they all fail, then commit throws `UnexpectedRollbackException`. The retry advice must wrap the transaction so each attempt opens a new transaction: give retry a higher precedence (lower `@Order`) or put the retry on the calling bean.

### Q: [Core] What is a pointcut?
A predicate that selects join points (method executions in Spring AOP) where advice should apply — e.g. `execution(public * com.acme.service..*(..))` or `@annotation(Audited)`. Combine with `&&`, `||`, `!` and reuse via named `@Pointcut` methods.
