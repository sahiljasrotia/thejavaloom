---
slug: ioc-bean-lifecycle
title: IoC Container & Bean Lifecycle
level: Advanced
readTime: 18
tags: ApplicationContext, BeanPostProcessor, scopes, circular dependencies
summary: How the ApplicationContext boots, the full bean lifecycle, post-processor extension points, scopes and proxies, and why circular dependencies are now an error.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring IoC in 2 minutes",
 "cards": [
  {
   "emoji": "🏗️",
   "title": "Spring builds your objects",
   "text": "You declare beans; the **ApplicationContext** creates them, wires their dependencies and manages their lifecycle. That's Inversion of Control."
  },
  {
   "emoji": "🔄",
   "title": "Bean lifecycle",
   "text": "Instantiate → inject → `@PostConstruct` → **BeanPostProcessors** (this is where proxies get made) → ready → `@PreDestroy` at shutdown.",
   "tone": "info"
  },
  {
   "emoji": "💉",
   "title": "Constructor injection",
   "text": "Final fields, impossible to build half-initialised, easy to test with plain `new`. Field injection hides dependencies.",
   "punch": "Constructor injection, always.",
   "tone": "ok"
  },
  {
   "emoji": "📦",
   "title": "Scopes",
   "text": "**Singleton** (default: one per context), **prototype** (new each time), **request/session** (web). Injecting a short scope into a singleton needs a proxy.",
   "tone": "info"
  },
  {
   "emoji": "🔁",
   "title": "Circular dependencies",
   "text": "A needs B, B needs A. Since Boot 2.6 it's an **error** by default. Usually it means the design should be split.",
   "tone": "bad"
  },
  {
   "emoji": "🎭",
   "title": "@PostConstruct isn't proxied yet",
   "text": "Calling a `@Transactional` method from `@PostConstruct` runs **without** a transaction. Use `ApplicationReadyEvent` instead.",
   "punch": "Warm-up logic → ApplicationReadyEvent.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "Where are AOP proxies (for @Transactional, @Async) created in the bean lifecycle?",
  "options": [
   "In the constructor",
   "At the first method call",
   "When the JAR is compiled",
   "In a BeanPostProcessor, after initialisation"
  ],
  "answer": 3,
  "why": "A BeanPostProcessor wraps the bean in a proxy after init. That's why self-calls and @PostConstruct don't go through it."
 }
}
```

## Start here: the mental model

**In one sentence:** instead of your classes creating their own dependencies with `new`, Spring reads a description of every object you need (a *bean definition*), creates them in the right order, wires them together, and manages their whole life — that is *Inversion of Control*.

**An analogy: building a house with a general contractor.**

- **Without IoC**, every room builds its own plumbing and wiring: the kitchen calls `new Pipe()`, the bathroom calls `new Pipe()`, and swapping the supplier means editing every room.
- **With IoC**, you hand the contractor (the Spring container) a blueprint. It orders materials, decides what must be built first, connects everything, and inspects it before handover. Rooms just say "I need water" (a constructor parameter) and the contractor delivers it.
- **Bean definitions** are the blueprint; **beans** are the built rooms; **post-processors** are inspectors who can modify the blueprint (BeanFactoryPostProcessor) or the finished room (BeanPostProcessor — this is where proxies for `@Transactional` get wrapped around your bean).

**Why seniors are asked about it.** Many "Spring magic" bugs come from the lifecycle: calling a `@Transactional` method from `@PostConstruct`, a request-scoped bean injected into a singleton, circular dependencies, a bean overridden by accident. Knowing *when* each step happens explains them all.

**The lifecycle in one line:** definitions registered → definitions post-processed → object constructed → dependencies injected → `@PostConstruct` → proxy wrapped → ready → `@PreDestroy` on shutdown.

## Key terms

| Term | Plain meaning |
|---|---|
| IoC (Inversion of Control) | The framework creates and wires objects instead of your code |
| Dependency Injection | Supplying an object's dependencies from outside (constructor, setter, field) |
| ApplicationContext | The Spring container that holds and manages beans |
| Bean | An object created and managed by the container |
| Bean definition | Metadata describing how to create a bean (class, scope, dependencies) |
| Scope | Lifetime of a bean: singleton, prototype, request, session |
| BeanFactoryPostProcessor | Hook that changes bean *definitions* before any bean is created |
| BeanPostProcessor | Hook that changes bean *instances* (e.g. wraps them in proxies) |
| `@PostConstruct` / `@PreDestroy` | Callbacks after injection / before destruction |
| Circular dependency | A needs B and B needs A |
| Scoped proxy | Stand-in object that looks up the current request/session bean on each call |

## Container bootstrap (refresh)

```diagram
{
 "type": "flow",
 "title": "SpringApplication.run() → context refresh",
 "nodes": [
  {
   "id": "run",
   "label": "SpringApplication.run()",
   "sub": "environment, banner, listeners",
   "detail": "Prepares the `Environment` (property sources, profiles) and publishes `ApplicationStartingEvent` / `EnvironmentPreparedEvent`."
  },
  {
   "id": "ctx",
   "label": "Create ApplicationContext",
   "sub": "AnnotationConfigServletWebServerApplicationContext",
   "detail": "Type depends on the classpath: servlet, reactive, or plain."
  },
  {
   "id": "bfpp",
   "label": "invokeBeanFactoryPostProcessors",
   "sub": "configuration parsed → BeanDefinitions",
   "detail": "`ConfigurationClassPostProcessor` processes `@Configuration`, `@ComponentScan`, `@Import`, `@Bean` and auto-configurations. Result: bean **definitions** only — no instances yet."
  },
  {
   "id": "bpp",
   "label": "registerBeanPostProcessors",
   "detail": "Instantiates the BeanPostProcessors early (autowiring, `@PostConstruct`, AOP proxy creators) so they can process every other bean."
  },
  {
   "id": "misc",
   "label": "initMessageSource / event multicaster",
   "detail": "Infrastructure for i18n and `ApplicationEvent`s."
  },
  {
   "id": "web",
   "label": "onRefresh() → embedded Tomcat created",
   "detail": "The web server is created here but only starts accepting traffic at the end of refresh."
  },
  {
   "id": "singletons",
   "label": "finishBeanFactoryInitialization",
   "sub": "all non-lazy singletons instantiated",
   "kind": "warn",
   "detail": "Where most startup time goes, and where wiring errors surface (missing beans, cycles). Measure with `BufferingApplicationStartup` + `/actuator/startup`."
  },
  {
   "id": "finish",
   "label": "finishRefresh → web server started",
   "detail": "`SmartLifecycle` beans start, `ContextRefreshedEvent` is published."
  },
  {
   "id": "ready",
   "label": "Runners → ApplicationReadyEvent",
   "kind": "ok",
   "detail": "`ApplicationRunner`/`CommandLineRunner` run, readiness flips to ACCEPTING_TRAFFIC. The safe place for warm-up logic that needs proxies."
  }
 ]
}
```

Two key extension points:
- **`BeanFactoryPostProcessor`** – modifies *definitions* before instantiation (`PropertySourcesPlaceholderConfigurer`, `ConfigurationClassPostProcessor`). `BeanDefinitionRegistryPostProcessor` can register new ones.
- **`BeanPostProcessor`** – modifies *instances* (wraps them in proxies: AOP, `@Transactional`, `@Async`, `@Validated`).

## Bean lifecycle

```diagram
{
 "type": "flow",
 "title": "One bean's lifecycle",
 "nodes": [
  {
   "id": "ctor",
   "label": "Instantiate (constructor)",
   "detail": "Constructor dependencies are resolved first. Constructor cycles fail here."
  },
  {
   "id": "pop",
   "label": "Populate properties",
   "sub": "@Autowired fields / setters",
   "detail": "AutowiredAnnotationBeanPostProcessor injects fields and setters."
  },
  {
   "id": "aware",
   "label": "Aware callbacks",
   "sub": "BeanNameAware, ApplicationContextAware…",
   "detail": "Rarely needed in application code."
  },
  {
   "id": "before",
   "label": "BPP before-init → @PostConstruct",
   "kind": "warn",
   "detail": "You are holding the RAW object here: calling your own `@Transactional` method is not transactional yet."
  },
  {
   "id": "init",
   "label": "afterPropertiesSet / init-method",
   "detail": "`InitializingBean` and custom init methods."
  },
  {
   "id": "after",
   "label": "BPP after-init → AOP proxy created",
   "kind": "ok",
   "detail": "`AbstractAutoProxyCreator` wraps beans that have advisors (`@Transactional`, `@Async`, `@Cacheable`…). Callers get the proxy from now on."
  },
  {
   "id": "ready",
   "label": "Ready",
   "sub": "singleton cached / prototype handed out",
   "detail": "Singletons go into the singleton cache; prototypes are handed to the caller and forgotten."
  },
  {
   "id": "destroy",
   "label": "Context close → @PreDestroy",
   "detail": "Then `DisposableBean.destroy()` and destroy-method, in reverse dependency order. Not called for prototypes."
  }
 ],
 "variants": [
  {
   "label": "singleton",
   "path": [
    "ctor",
    "pop",
    "aware",
    "before",
    "init",
    "after",
    "ready",
    "destroy"
   ],
   "tone": "ok",
   "note": "The container owns the whole lifecycle, including destruction."
  },
  {
   "label": "prototype",
   "path": [
    "ctor",
    "pop",
    "aware",
    "before",
    "init",
    "after",
    "ready"
   ],
   "tone": "warn",
   "note": "Prototype beans never get destroy callbacks — the caller must release resources."
  }
 ]
}
```

Consequence: inside `@PostConstruct` you hold the **raw** object — calling your own `@Transactional` method there is not transactional. Use `ApplicationReadyEvent` / `SmartInitializingSingleton` for work requiring proxies.

## Dependency injection styles

| Style | Verdict |
|---|---|
| **Constructor** | ✅ Preferred: immutable, mandatory deps explicit, testable without Spring, fails fast |
| Setter | Optional deps, reconfiguration |
| Field (`@Autowired` on field) | ❌ Hidden deps, needs reflection in tests, can't be final |

Resolution: by **type**; ambiguity resolved by `@Primary`, `@Qualifier`, or parameter name. Inject all implementations with `List<PaymentGateway>` or `Map<String, PaymentGateway>` (bean name → bean) — a clean strategy pattern. `ObjectProvider<T>` for lazy/optional lookup.

## Scopes

| Scope | Lifetime |
|---|---|
| `singleton` (default) | One per container — must be **stateless/thread-safe** |
| `prototype` | New each lookup; container doesn't manage destruction |
| `request` / `session` / `application` | Web scopes |
| `websocket` | Per WebSocket session |

**Scoped bean into a singleton** – the singleton gets one instance at creation time. Fix with a **scoped proxy** (`@RequestScope` uses `proxyMode = TARGET_CLASS` by default), `ObjectProvider<T>.getObject()`, or `@Lookup` method injection.

## Circular dependencies

Spring Boot **2.6+ forbids them by default** (`spring.main.allow-circular-references=false`). Constructor cycles were always impossible; setter/field cycles used to be resolved via the **three-level singleton cache** (early references exposed through `ObjectFactory` so AOP proxies could be created early). A cycle is a design smell: extract a third component, use events, or invert the dependency. `@Lazy` on an injection point is a tactical escape hatch.

## `@Configuration` vs `@Component` `@Bean` methods

`@Configuration` classes are **CGLIB-proxied** (`proxyBeanMethods = true`): calling `dataSource()` from another `@Bean` method returns the singleton, not a new instance. In "lite mode" (`@Component` or `proxyBeanMethods = false`, which Boot auto-configs use for startup speed), inter-bean calls create new objects — inject via method parameters instead.

## Events

```java
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
void on(OrderPlaced e) { mailer.sendConfirmation(e.orderId()); }   // only if TX commits
```

`ApplicationEventPublisher` decouples modules synchronously (same thread, same TX unless `@Async`). Spring Modulith builds on this with an event publication registry for reliability.

## Worked example: the warm-up that wasn't transactional

**Symptom.** A catalog service pre-loads prices at startup. In production, half the price rows end up written and half missing after a crash during startup — as if there were no transaction.

```java
@Service
public class PriceCache {
    private final PriceRepository repo;
    public PriceCache(PriceRepository repo) { this.repo = repo; }

    @PostConstruct
    void warmUp() { refreshAll(); }          // ← called during initialisation

    @Transactional
    public void refreshAll() {
        repo.deleteAll();
        repo.saveAll(loadFromSupplier());
    }
}
```

**Step 1 — place the call on the lifecycle.** `@PostConstruct` runs in the *before-initialisation* post-processor step. The transactional proxy is only created later, in the *after-initialisation* step. So at that moment Spring is calling a method on the **raw object** — there is no proxy, so there is no transaction.

**Step 2 — notice the second problem.** Even after startup, `warmUp()` calls `this.refreshAll()`. A call on `this` never goes through the proxy either (self-invocation).

**Step 3 — fix it.** Run the warm-up once the context is fully ready, through the proxy:

```java
@Component
class PriceCacheWarmer {
    private final PriceCache cache;            // injected = the proxy
    PriceCacheWarmer(PriceCache cache) { this.cache = cache; }

    @EventListener(ApplicationReadyEvent.class)
    void warmUp() { cache.refreshAll(); }      // goes through TransactionInterceptor
}
```

**How to tell it in an interview.** "`@PostConstruct` runs before the AOP proxy exists, and it called the method on `this` anyway, so neither path was transactional. We moved warm-up to an `ApplicationReadyEvent` listener in another bean, which calls through the proxy."

## Cheat sheet

- **Constructor injection** by default: immutable, explicit, testable without Spring.
- **Definitions first, instances later:** BeanFactoryPostProcessors edit definitions; BeanPostProcessors edit instances.
- **Proxies are created after `@PostConstruct`** — never rely on `@Transactional`/`@Async` inside it.
- **Singletons are shared by all threads** — keep them stateless.
- **Shorter-lived bean into a longer-lived one** → scoped proxy, `ObjectProvider` or `@Lookup`.
- **Circular dependencies are forbidden by default since Boot 2.6** — refactor (extract a third bean, use events) rather than re-enabling them.
- **`@Configuration` classes are proxied** so `@Bean` methods return singletons; in lite mode inject via parameters instead.
- **Use `ApplicationReadyEvent`** for startup work that needs the fully wired, proxied context.

<!-- signals -->
- Distinguishes bean *definitions* from instances and BFPP from BPP with examples.
- Knows where in the lifecycle proxies are created and the `@PostConstruct` self-call consequence.
- Treats circular dependencies as a design issue and knows Boot 2.6's change.
- Explains `proxyBeanMethods` and why Boot auto-configuration uses lite mode.

<!-- pitfalls -->
- Mutable state in singleton beans (request data in fields) → race conditions.
- Injecting a request-scoped bean into a singleton without a proxy.
- Calling `@Bean` methods directly in lite mode and getting multiple instances.
- `ApplicationContextAware` service-locator everywhere instead of DI.

<!-- questions -->
### Q: Explain the Spring bean lifecycle in detail.
Definition registration (config parsing by `ConfigurationClassPostProcessor`), BFPPs adjust definitions, then for each singleton: instantiate via constructor (resolving constructor deps), populate properties, invoke `Aware` interfaces, run BPP `before` hooks (incl. `@PostConstruct` via `CommonAnnotationBeanPostProcessor`), `afterPropertiesSet`, custom init, BPP `after` hooks (where `AbstractAutoProxyCreator` wraps the bean in an AOP proxy). The bean is published to the singleton cache; `SmartLifecycle` beans start after refresh. On shutdown, destruction callbacks run in reverse dependency order (`@PreDestroy`, `DisposableBean`, `destroy-method`).

### Q: [Expert] How did Spring resolve circular dependencies, and why is it disabled now?
For singleton setter/field injection, Spring instantiated bean A, put an `ObjectFactory` for an "early reference" in the third-level cache, then populated A's properties. When B needed A, it got the early reference (with `SmartInstantiationAwareBeanPostProcessor.getEarlyBeanReference` creating the AOP proxy early if needed), finished B, then finished A. It can't work for constructor injection (no instance to expose). It was disabled by default in 2.6 because cycles indicate poor modularity, make initialization order fragile, and can lead to beans being used before they're fully initialized.

### Q: How do you inject a prototype bean into a singleton so you get a new instance each time?
Injecting directly gives a single instance created at singleton creation time. Use `ObjectProvider<MyPrototype>` and call `getObject()` per use, a `@Lookup` abstract method (Spring overrides it via CGLIB), a scoped proxy (`proxyMode = TARGET_CLASS`), or a factory (`Supplier<T>` bean).

### Q: What is the difference between BeanFactoryPostProcessor and BeanPostProcessor?
BFPP operates on the **bean factory/definitions** before any (normal) beans are instantiated — e.g. resolving `${}` placeholders, registering bean definitions from `@Configuration`. BPP operates on each **bean instance** around initialization — e.g. autowiring annotations, `@PostConstruct`, creating proxies for AOP/transactions/async. Declaring a BFPP `@Bean` method should be `static` so it doesn't force early instantiation of its configuration class.

### Q: [Core] Are Spring singleton beans thread-safe?
No — Spring doesn't add synchronization. A singleton is shared by all request threads, so it must be stateless (only immutable config and thread-safe collaborators) or protect mutable state with concurrency primitives. Per-request state belongs in method locals, request-scoped beans, or passed parameters.
