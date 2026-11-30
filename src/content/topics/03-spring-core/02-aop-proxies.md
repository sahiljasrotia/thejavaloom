---
slug: aop-proxies
title: AOP & Proxies
level: Advanced
readTime: 10
tags: AOP, JDK proxy, CGLIB, self-invocation, aspects
summary: JDK dynamic proxies vs CGLIB, how Spring weaves @Transactional/@Cacheable/@Async, the self-invocation trap and writing production-grade aspects.
---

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
