---
slug: design-patterns
title: Design Patterns in Java & Spring
level: Advanced
readTime: 11
tags: SOLID, strategy, factory, decorator, template method, hexagonal
summary: The patterns that actually show up in senior codebases — and where Spring already implements them — plus SOLID applied pragmatically and hexagonal/clean architecture.
---

## Patterns you'll find inside Spring

| Pattern | In Spring |
|---|---|
| Singleton | Default bean scope (container-managed, not static) |
| Factory / Factory Method | `BeanFactory`, `FactoryBean<T>`, `@Bean` methods |
| Proxy | AOP: `@Transactional`, `@Cacheable`, `@Async`, Spring Data repositories |
| Template Method | `JdbcTemplate`, `RestTemplate`, `TransactionTemplate`, `AbstractRoutingDataSource` |
| Strategy | `PlatformTransactionManager`, `HandlerMapping`, `PasswordEncoder`, `ResourceLoader` |
| Observer | `ApplicationEvent` / `@EventListener` |
| Chain of Responsibility | Servlet filter chain, `SecurityFilterChain`, `HandlerInterceptor` |
| Adapter | `HandlerAdapter`, `MessageListenerAdapter` |
| Decorator | `BeanPostProcessor` wrapping, `TaskDecorator`, `ServletRequestWrapper` |
| Front Controller | `DispatcherServlet` |
| Builder | `UriComponentsBuilder`, `RestClient.builder()`, `MockMvc` request builders |

## Strategy via DI — the senior favourite

```java
public interface PaymentGateway { PaymentMethod supports(); Receipt charge(Payment p); }

@Component class StripeGateway implements PaymentGateway { … supports() { return CARD; } }
@Component class PaypalGateway implements PaymentGateway { … supports() { return PAYPAL; } }

@Service
class PaymentService {
    private final Map<PaymentMethod, PaymentGateway> gateways;
    PaymentService(List<PaymentGateway> all) {
        this.gateways = all.stream().collect(toUnmodifiableMap(PaymentGateway::supports, identity()));
    }
    Receipt pay(Payment p) {
        return Optional.ofNullable(gateways.get(p.method()))
            .orElseThrow(() -> new UnsupportedPaymentMethod(p.method())).charge(p);
    }
}
```

Open/Closed in practice: add a gateway by adding a class — no `switch` edits.

## Decorator without inheritance explosion

```java
@Bean PriceCalculator priceCalculator(BasePriceCalculator base, PromotionRepo promos, TaxRates tax) {
    return new TaxDecorator(new PromotionDecorator(base, promos), tax);
}
```

## Builders & immutability

Records + static factories cover most needs; builders (Lombok `@Builder` or hand-written) for many optional parameters. Validate in the build/compact constructor.

## SOLID, pragmatically

- **S**RP – one reason to change (one actor). Not "one method per class".
- **O**CP – extend via new strategies/handlers; don't predict every extension point (YAGNI).
- **L**SP – subtypes honour contracts (the `Square extends Rectangle` problem; `UnsupportedOperationException` in immutable lists is an LSP smell in the JDK itself).
- **I**SP – small role interfaces (Spring Data's `CrudRepository` vs `ListCrudRepository`, `Repository`).
- **D**IP – depend on abstractions owned by the **domain** (ports), implemented by adapters.

## Hexagonal (ports & adapters) / clean architecture

```diagram
{
 "type": "layers",
 "title": "Hexagonal architecture (ports & adapters)",
 "layout": "stack",
 "groups": [
  {
   "label": "Driving adapters (in)",
   "sub": "translate the outside world into use-case calls",
   "arrow": "call port in: PlaceOrderUseCase",
   "detail": "Know about HTTP, Kafka, JSON — never contain business rules.",
   "items": [
    {
     "label": "OrderController",
     "sub": "REST",
     "detail": "Maps request DTO → command, calls the use case, maps result → response DTO."
    },
    {
     "label": "KafkaOrderListener",
     "sub": "events",
     "detail": "Same use case, different entry point: the domain doesn't care where a command came from."
    }
   ]
  },
  {
   "label": "Application + domain",
   "sub": "use cases, entities, policies — no Spring or JPA annotations ideally",
   "arrow": "depends only on port-out interfaces it owns",
   "tone": "ok",
   "detail": "The centre. Dependencies point INWARDS: nothing here imports an adapter. Unit-testable without Spring.",
   "items": [
    {
     "label": "PlaceOrderService",
     "sub": "implements port in",
     "detail": "Orchestrates the use case and transaction boundary."
    },
    {
     "label": "Order, Money",
     "sub": "entities / value objects",
     "detail": "Invariants live here (an order can't be confirmed twice, money can't mix currencies)."
    },
    {
     "label": "OrderRepository, PaymentPort",
     "sub": "port-out interfaces",
     "detail": "Declared by the domain in its own language; implemented by outbound adapters (Dependency Inversion)."
    }
   ]
  },
  {
   "label": "Driven adapters (out)",
   "sub": "implement port-out interfaces",
   "detail": "Swappable infrastructure. Enforce the direction with ArchUnit or Spring Modulith tests.",
   "items": [
    {
     "label": "JpaOrderRepository",
     "detail": "Maps domain ↔ JPA entities (or uses the domain entity directly if you accept the annotations)."
    },
    {
     "label": "StripePaymentAdapter",
     "detail": "Wraps the vendor SDK, translates its errors into domain exceptions, adds resilience."
    }
   ]
  }
 ]
}
```

Benefits: testable domain, swappable infrastructure, clear dependency direction (enforce with ArchUnit). Cost: mapping layers and indirection — apply it to complex domains, not CRUD services. Package **by feature**, not by layer (`order/`, `payment/` rather than `controllers/`, `services/`).

## Anti-patterns to call out

Anemic domain model with god services · `Util`/`Manager` classes · deep inheritance hierarchies · premature abstraction (interfaces with one impl "just in case") · service locator · leaking JPA entities across layers.

<!-- signals -->
- Recognizes patterns already provided by Spring rather than re-implementing them.
- Uses strategy-by-DI and decorators to keep code open for extension.
- Applies SOLID and hexagonal architecture with judgement about cost.
- Prefers composition over inheritance and package-by-feature.

<!-- pitfalls -->
- Pattern-itis: AbstractFactoryFactoryBeans for simple problems.
- Static singletons and service locators instead of DI.
- Hexagonal architecture for a 5-endpoint CRUD service.
- Interfaces for everything with exactly one implementation and no seam value.

<!-- questions -->
### Q: Which design patterns does Spring use internally?
Proxy (AOP for transactions, caching, security, repositories), Template Method (`JdbcTemplate`, `TransactionTemplate`), Factory (`BeanFactory`, `FactoryBean`), Singleton (bean scope), Strategy (transaction managers, handler mappings, password encoders), Observer (application events), Chain of Responsibility (filters, interceptors), Adapter (`HandlerAdapter`), Front Controller (`DispatcherServlet`), Decorator (BPP wrapping, `TaskDecorator`), Builder (`RestClient.builder`).

### Q: [Expert] How would you structure a large Spring Boot codebase so it stays maintainable for 5+ years?
Package by feature/bounded context with explicit public APIs per module (Spring Modulith or Java modules), internal packages hidden; dependencies point inwards toward the domain (ports & adapters where complexity warrants); cross-module communication via application events or well-defined interfaces; ArchUnit/Modulith tests to enforce boundaries in CI; shared kernel kept tiny; consistent cross-cutting conventions via internal starters; ADRs documenting decisions; regular dependency upgrades. This keeps the option to extract microservices later along existing seams.

### Q: Replace a large switch over payment types with a better design.
Introduce a `PaymentGateway` strategy interface with a `supports()` discriminator; each type gets its own Spring bean; inject `List<PaymentGateway>` and build an immutable `Map` at construction; dispatch via lookup with a clear error for unsupported types. Each strategy is independently testable and adding a type doesn't modify existing code. Sealed interfaces + pattern matching are an alternative when the set is closed and logic is small.

### Q: [Core] Composition vs inheritance?
Inheritance couples subclasses to parent implementation details (fragile base class) and is fixed at compile time. Composition delegates to collaborators via interfaces, allowing behaviour to be swapped or combined at runtime (strategies, decorators) and keeping classes small. Prefer composition; use inheritance for true is-a relationships with stable base classes.
