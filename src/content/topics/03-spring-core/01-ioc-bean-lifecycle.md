---
slug: ioc-bean-lifecycle
title: IoC Container & Bean Lifecycle
level: Advanced
readTime: 14
tags: ApplicationContext, BeanPostProcessor, scopes, circular dependencies
summary: How the ApplicationContext boots, the full bean lifecycle, post-processor extension points, scopes and proxies, and why circular dependencies are now an error.
---

## Container bootstrap (refresh)

```
SpringApplication.run()
 └─ create ApplicationContext (AnnotationConfigServletWebServerApplicationContext)
 └─ refresh():
     1. prepareBeanFactory
     2. invokeBeanFactoryPostProcessors   ← ConfigurationClassPostProcessor parses
                                             @Configuration/@ComponentScan/@Import/@Bean
                                             → BeanDefinitions (no instances yet!)
     3. registerBeanPostProcessors
     4. initMessageSource, initApplicationEventMulticaster
     5. onRefresh()                        ← embedded Tomcat created
     6. finishBeanFactoryInitialization    ← instantiate all non-lazy singletons
     7. finishRefresh()                    ← ContextRefreshedEvent, web server started
 └─ ApplicationRunner / CommandLineRunner, ApplicationReadyEvent
```

Two key extension points:
- **`BeanFactoryPostProcessor`** – modifies *definitions* before instantiation (`PropertySourcesPlaceholderConfigurer`, `ConfigurationClassPostProcessor`). `BeanDefinitionRegistryPostProcessor` can register new ones.
- **`BeanPostProcessor`** – modifies *instances* (wraps them in proxies: AOP, `@Transactional`, `@Async`, `@Validated`).

## Bean lifecycle

```
instantiate (constructor)
 → populate properties (field/setter injection, @Autowired via AutowiredAnnotationBPP)
 → Aware callbacks (BeanNameAware, BeanFactoryAware, ApplicationContextAware)
 → BeanPostProcessor.postProcessBeforeInitialization   (@PostConstruct runs here)
 → InitializingBean.afterPropertiesSet → custom init-method
 → BeanPostProcessor.postProcessAfterInitialization    (AOP proxy created here!)
 → READY … SmartLifecycle.start()
 → on close: @PreDestroy → DisposableBean.destroy → destroy-method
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
