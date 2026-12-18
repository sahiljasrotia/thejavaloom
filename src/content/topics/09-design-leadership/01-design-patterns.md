---
slug: design-patterns
title: Design Patterns in Java & Spring
level: Advanced
readTime: 16
tags: SOLID, strategy, factory, decorator, template method, hexagonal
summary: The patterns that actually show up in senior codebases — and where Spring already implements them — plus SOLID applied pragmatically and hexagonal/clean architecture.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Design patterns in 2 minutes",
 "cards": [
  {
   "emoji": "🌱",
   "title": "Spring is full of patterns",
   "text": "**Proxy** (@Transactional), **Template** (JdbcTemplate), **Factory** (BeanFactory), **Observer** (events), **Singleton** (beans).",
   "tone": "info"
  },
  {
   "emoji": "🔀",
   "title": "Strategy via DI",
   "text": "Inject a `Map<String, PaymentHandler>` and look up the right one. Adding a payment type = one new class, no `switch` edits.",
   "punch": "Replace switch-on-type with strategies.",
   "tone": "ok"
  },
  {
   "emoji": "🎁",
   "title": "Decorator",
   "text": "Wrap behaviour around an object (caching, metrics, retry) without a subclass for every combination.",
   "tone": "ok"
  },
  {
   "emoji": "🏗️",
   "title": "Builder and immutability",
   "text": "Many optional fields → a builder that produces an immutable object. Records cover the simple cases.",
   "tone": "info"
  },
  {
   "emoji": "⬡",
   "title": "Hexagonal architecture",
   "text": "The domain sits in the middle with **ports** (interfaces). Adapters (web, DB, Kafka) plug in around it. Test the core without Spring.",
   "tone": "info"
  },
  {
   "emoji": "🚩",
   "title": "Anti-patterns to call out",
   "text": "God services, anaemic models, a pattern “because we might need it”, and deep inheritance trees.",
   "punch": "Patterns solve problems; they aren't goals.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "A 400-line switch on paymentType grows with every new provider. Best refactor?",
  "options": [
   "Strategy: one class per provider, injected as a Map by type",
   "Split it into two switches",
   "A Singleton",
   "Inheritance from a base Payment class"
  ],
  "answer": 0,
  "why": "Open/closed: new providers are new beans, not edits to a giant method. Each strategy is small and testable."
 }
}
```

## Start here: the mental model

**In one sentence:** design patterns are named, reusable answers to recurring design problems — and in a Spring codebase most of them are already built in, so the senior skill is recognising them and using them to keep code easy to change.

**An analogy: building with LEGO instead of carving wood.** Carving gives you exactly one shape; changing it means starting over. LEGO uses standard connectors so you can swap pieces without breaking the model. Patterns are those standard connectors:

- **Strategy** — interchangeable pieces that fit the same slot ("pay by card", "pay by PayPal").
- **Decorator** — adding a layer on top of a piece without changing it (add tax on top of the base price).
- **Template method** — a fixed sequence with a slot you fill in (`JdbcTemplate` opens, executes your callback, closes).
- **Proxy** — a stand-in that adds behaviour before passing the call on (Spring's `@Transactional`).
- **Observer** — "tell me when this happens" (Spring application events).

**SOLID in plain words.** Each class has one reason to change; add behaviour by adding code, not editing old code; subtypes keep their parent's promises; small focused interfaces; depend on abstractions you own.

**Hexagonal architecture** puts your business logic in the middle, with no knowledge of HTTP, Kafka or JPA, and plugs the outside world in through *ports* (interfaces) and *adapters* (implementations).

**Why seniors get asked about it.** Interviewers aren't looking for definitions — they want to see you choose a pattern because it makes a *specific change* cheaper, and avoid patterns when they'd just add layers.

## Key terms

| Term | Plain meaning |
|---|---|
| Strategy | Family of interchangeable algorithms behind one interface |
| Decorator | Wraps an object to add behaviour while keeping the same interface |
| Template method | Fixed algorithm skeleton with steps supplied by subclasses or callbacks |
| Factory | Object responsible for creating other objects |
| Proxy | Stand-in that controls access to another object |
| Observer | Subscribers notified of events |
| Chain of responsibility | Request passed along a chain of handlers (servlet filters) |
| SOLID | Five design principles: SRP, OCP, LSP, ISP, DIP |
| Open/Closed principle | Open for extension, closed for modification |
| Port / adapter | Interface the domain owns / implementation for a technology |
| Package by feature | Organising code by business capability, not technical layer |
| Anemic domain model | Entities with data only; all logic in services |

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

## Worked example: from a 400-line `switch` to strategies

**Before.** A shipping service grew one `switch` per carrier, repeated in three classes:

```java
public Quote quote(Shipment s) {
    switch (s.carrier()) {
        case DHL:   /* 60 lines: auth, request, mapping */
        case UPS:   /* 70 lines */
        case FEDEX: /* 65 lines */
        default: throw new IllegalArgumentException();
    }
}
// …and similar switches in track() and cancel()
```

Every new carrier meant editing three central classes, re-testing all carriers, and merge conflicts between teams.

**After — one strategy per carrier, wired by Spring.**

```java
public interface CarrierGateway {
    Carrier carrier();
    Quote quote(Shipment s);
    Tracking track(String trackingId);
    void cancel(String trackingId);
}

@Component class DhlGateway implements CarrierGateway { … }
@Component class UpsGateway implements CarrierGateway { … }

@Service
class ShippingService {
    private final Map<Carrier, CarrierGateway> gateways;
    ShippingService(List<CarrierGateway> all) {
        gateways = all.stream().collect(toUnmodifiableMap(CarrierGateway::carrier, identity()));
    }
    Quote quote(Shipment s) { return gateway(s.carrier()).quote(s); }
    private CarrierGateway gateway(Carrier c) {
        var g = gateways.get(c);
        if (g == null) throw new UnsupportedCarrier(c);
        return g;
    }
}
```

**What improved.**

- Adding a carrier = adding one class and its tests; nothing existing changes (Open/Closed).
- Each gateway is tested in isolation with a WireMock'd carrier API.
- Cross-cutting concerns (retries, metrics) are added once with a decorator or an aspect.

**When not to do this.** If there are two cases that never change, a `switch` (or a sealed type with pattern matching) is simpler and clearer.

**How to tell it in an interview.** "The switch violated Open/Closed and caused merge conflicts. Strategy-by-DI made each carrier an independent class Spring collects into a map; adding a carrier no longer touches shared code."

## Cheat sheet

- **Spring already implements** proxy, template method, factory, strategy, observer, chain of responsibility, decorator.
- **Strategy via DI:** inject `List<Interface>` and build a map keyed by a discriminator.
- **Decorator:** compose behaviour explicitly in one `@Bean` method; order is business logic.
- **Prefer composition over inheritance.**
- **SOLID pragmatically:** apply it where change is likely; don't add interfaces "just in case".
- **Hexagonal:** domain in the middle, ports owned by the domain, adapters at the edges; enforce with ArchUnit.
- **Package by feature,** keep module APIs small (Spring Modulith).
- **Sealed types + switch** are a good alternative to strategy for small, closed sets.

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
