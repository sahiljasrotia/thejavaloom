---
slug: testing-strategy
title: Testing Strategy for Spring Boot
level: Advanced
readTime: 15
tags: JUnit 5, Mockito, test slices, Testcontainers, contract tests
summary: A test pyramid that actually works for microservices — slices, Testcontainers, context caching, contract tests and keeping a large suite fast and trustworthy.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring Boot testing in 2 minutes",
 "cards": [
  {
   "emoji": "🔺",
   "title": "Lots of fast tests, few slow ones",
   "text": "Many **unit tests** (plain Java, milliseconds), some **slice and integration tests**, very few end-to-end tests.",
   "tone": "info"
  },
  {
   "emoji": "🔪",
   "title": "Test slices",
   "text": "`@WebMvcTest` loads only the web layer; `@DataJpaTest` only JPA. Faster than `@SpringBootTest` and more focused.",
   "punch": "Load only what the test needs.",
   "tone": "ok"
  },
  {
   "emoji": "🐳",
   "title": "Testcontainers",
   "text": "Test against a **real** Postgres, Kafka or Redis in Docker. H2 hides SQL-dialect bugs until production.",
   "tone": "ok"
  },
  {
   "emoji": "♻️",
   "title": "Context caching",
   "text": "Spring reuses the app context between tests with the same config. Every `@MockBean` variation creates a **new** context, so the suite gets slow.",
   "tone": "warn"
  },
  {
   "emoji": "🤝",
   "title": "Contract tests",
   "text": "Consumer and provider agree on the API (Pact, Spring Cloud Contract). Catch breaking changes without spinning up the whole system.",
   "tone": "info"
  },
  {
   "emoji": "🏛️",
   "title": "Architecture tests",
   "text": "ArchUnit: “controllers must not call repositories directly”. Rules that fail the build instead of a code review.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "Your test suite starts 40 Spring contexts and takes 25 minutes. The most likely culprit?",
  "options": [
   "Too many unit tests",
   "Testcontainers is slow",
   "Many different @MockBean/@TestPropertySource combinations breaking context caching",
   "JUnit 5"
  ],
  "answer": 2,
  "why": "Each unique context configuration is built from scratch. Standardise test base classes so contexts are reused."
 }
}
```

## Start here: the mental model

**In one sentence:** a good test suite gives you confidence to change code quickly — so you want many fast tests of logic, enough integration tests against *real* infrastructure to catch wiring and SQL bugs, and a few end-to-end checks — while keeping the whole thing fast enough to run on every commit.

**An analogy: checking a car.**

- **Unit tests** check each part on the bench — the brake pad, the light bulb. Fast, precise, cheap.
- **Slice tests** check one system in place — the brakes fitted to the wheel (`@WebMvcTest`, `@DataJpaTest`).
- **Integration tests** start the engine with real fuel — the whole service with a real Postgres and Kafka in containers.
- **Contract tests** check that your car's plug fits the charging station someone else builds.
- **End-to-end tests** are a test drive on the real road — valuable, but slow and occasionally flaky, so you do a few.

**Why seniors get asked about it.** At 9+ years you're expected to shape a team's testing approach: what to test where, how to keep a 2,000-test suite under 10 minutes, how to stop flaky tests eroding trust, and how to catch breaking API changes between teams.

**How to decide where a test belongs:** *What could break? (logic, mapping, SQL, wiring, contract between services). What's the cheapest test that would catch it with real confidence?*

## Key terms

| Term | Plain meaning |
|---|---|
| Unit test | Tests one class or function in isolation, no Spring |
| Test slice | Starts only part of Spring (`@WebMvcTest`, `@DataJpaTest`, `@JsonTest`) |
| `@SpringBootTest` | Starts the full application context |
| Testcontainers | Starts real databases/brokers in Docker for tests |
| `@ServiceConnection` | Boot 3.1+ wiring of a container's host/port into your config |
| Mock / stub | Fake collaborator that returns canned answers / records calls |
| `@MockitoBean` | Replaces a bean in the Spring context with a Mockito mock |
| Context caching | Spring reuses a started context across test classes with the same configuration |
| Contract test | Verifies provider and consumer agree (Pact, Spring Cloud Contract) |
| Flaky test | Passes and fails without code changes |
| ArchUnit | Library for testing architecture rules (layering, dependencies) |

## The shape of a healthy suite

```diagram
{
 "type": "layers",
 "title": "A healthy test suite for a Spring Boot service",
 "layout": "pyramid",
 "groups": [
  {
   "label": "E2E / smoke",
   "sub": "a handful · minutes · staging",
   "tone": "warn",
   "detail": "Prove the deployed system works end to end. Slow and flaky by nature — keep them few and focused on critical journeys."
  },
  {
   "label": "Contract tests",
   "sub": "per API / event · seconds",
   "detail": "Consumer-driven contracts (Pact, Spring Cloud Contract) catch breaking API and event changes in CI without spinning up the whole estate."
  },
  {
   "label": "Integration & slices",
   "sub": "tens–hundreds · seconds each",
   "detail": "`@WebMvcTest`, `@DataJpaTest` and `@SpringBootTest` with Testcontainers (`@ServiceConnection`). In microservices this layer often deserves more weight than a classic pyramid suggests (the honeycomb).",
   "items": [
    {
     "label": "@WebMvcTest",
     "detail": "Mappings, validation, error JSON, security rules."
    },
    {
     "label": "@DataJpaTest + Testcontainers",
     "detail": "Real Postgres, real SQL dialect."
    },
    {
     "label": "@SpringBootTest + Kafka",
     "detail": "Critical flows inside one service."
    }
   ]
  },
  {
   "label": "Unit tests",
   "sub": "thousands · milliseconds",
   "tone": "ok",
   "detail": "Plain JUnit, no Spring: domain rules, pricing, mappers. Constructor injection + injected `Clock` make these trivial."
  }
 ]
}
```

Senior opinion: for microservices, the "testing honeycomb" (more integration tests around the service boundary, fewer brittle mocks) often beats a mock-heavy pyramid. Test **behaviour through public APIs**, not implementation details.

## Unit tests — no Spring

Constructor injection makes services trivially testable:

```java
class PricingServiceTest {
    private final TaxRates rates = mock(TaxRates.class);
    private final PricingService service = new PricingService(rates, Clock.fixed(NOW, UTC));

    @Test void appliesRegionalTax() {
        when(rates.forRegion("EU")).thenReturn(new BigDecimal("0.20"));
        assertThat(service.gross(net("100"), "EU")).isEqualByComparingTo("120");
    }
}
```

Inject `Clock`, ID generators and randomness for determinism. Prefer real value objects over mocks; mock only at boundaries (ports).

## Test slices

| Annotation | Loads | Use for |
|---|---|---|
| `@WebMvcTest(OrderController.class)` | MVC infra, advice, filters, Jackson | Request mapping, validation, error JSON, security rules |
| `@DataJpaTest` | JPA, repositories, Flyway/Liquibase | Queries, mappings (use real DB via Testcontainers, not H2) |
| `@JsonTest` | Jackson | Serialization contracts |
| `@RestClientTest` | `RestClient`/`RestTemplate` + `MockRestServiceServer` | Outbound client mapping |
| `@DataRedisTest`, `@DataMongoTest`, … | — | Store-specific |

Mock collaborators in slices with **`@MockitoBean`** (Boot 3.4+; replaces `@MockBean`).

## Integration tests with Testcontainers

```java
@SpringBootTest(webEnvironment = RANDOM_PORT)
@Testcontainers
class OrderFlowIT {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16-alpine");
    @Container @ServiceConnection
    static KafkaContainer kafka = new KafkaContainer(DockerImageName.parse("apache/kafka:3.8.0"));

    @Autowired TestRestTemplate http;   // or RestTestClient / WebTestClient

    @Test void placingAnOrderPublishesEvent() {
        var res = http.postForEntity("/api/orders", newOrder(), OrderView.class);
        assertThat(res.getStatusCode()).isEqualTo(CREATED);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
            assertThat(consumedEvents()).anyMatch(e -> e.orderId().equals(res.getBody().id())));
    }
}
```

`@ServiceConnection` (Boot 3.1+) wires connection details automatically — no `@DynamicPropertySource` boilerplate. Use **Awaitility** for async assertions, never `Thread.sleep`. WireMock for third-party HTTP APIs.

## Keeping the suite fast

- **Context caching**: Spring caches contexts by configuration key. Every distinct `@MockitoBean` set, profile, or property combination creates a new context → slow suites. Standardize base test classes.
- Avoid `@DirtiesContext`.
- Singleton containers shared across test classes (static, started once) or Testcontainers reuse locally.
- Run unit tests in parallel (JUnit 5 `junit.jupiter.execution.parallel.enabled`).

## Contract testing

Consumer-driven contracts verify that a provider still satisfies what consumers actually use — catches breaking API/event changes in CI without spinning up the whole estate. Pact (polyglot, broker) or Spring Cloud Contract (generates provider tests + stubs).

## Architecture tests

**ArchUnit** enforces layering rules ("domain must not depend on Spring", "controllers only call services"); **Spring Modulith** verifies module boundaries and documents them.

## Beyond correctness

- **Mutation testing** (PIT) to measure test effectiveness on critical modules.
- Load tests (Gatling/k6) for performance budgets in CI.
- Flaky tests are bugs: quarantine with an owner + deadline, fix root causes (time, ordering, shared state, async).

## Worked example: from a 25-minute build to 7 minutes

**Symptom.** A service with ~1,800 tests takes 25 minutes in CI. Developers skip running tests locally; flaky failures are re-run "until green".

**Step 1 — measure.** The Gradle build scan shows integration tests take 85% of the time. The Spring test logs show **19 different application contexts** started, each taking 8–10 s, plus a Postgres container started per test class.

**Step 2 — find why contexts weren't reused.** Spring caches a context by its configuration. Each class used a slightly different set of `@MockitoBean`s, profiles or properties — so each needed its own context. Three classes also used `@DirtiesContext`, throwing the cached context away.

**Step 3 — consolidate.**

```java
@SpringBootTest
@Import(TestcontainersConfig.class)        // one shared Postgres + Kafka, started once
abstract class IntegrationTest {
    @MockitoBean PaymentClient paymentClient;   // one agreed mock set for all ITs
    @MockitoBean CrmClient crmClient;
}

@TestConfiguration(proxyBeanMethods = false)
class TestcontainersConfig {
    @Bean @ServiceConnection
    PostgreSQLContainer<?> postgres() { return new PostgreSQLContainer<>("postgres:16-alpine"); }
}
```

**Step 4 — use slices where a full context isn't needed.** 40 controller tests only checked request mapping and validation → converted to `@WebMvcTest`.

**Step 5 — kill flakiness at the source.** `Thread.sleep(2000)` waits replaced with Awaitility; tests no longer share database rows (each creates its own data).

**Result.** 4 contexts instead of 19, one container start, 7-minute builds, no re-runs.

**How to tell it in an interview.** "I measured first: context churn and per-class containers dominated. A shared base class with one mock set restored context caching, singleton containers removed repeated startups, slices replaced full contexts where possible, and Awaitility fixed the flaky waits."

## Cheat sheet

- **Unit tests for logic,** no Spring; inject `Clock` and randomness for determinism.
- **Slices for one layer:** `@WebMvcTest` (mapping, validation, errors, security), `@DataJpaTest` (queries, mappings).
- **Real infrastructure via Testcontainers,** not H2 — dialects differ.
- **Protect context caching:** one shared set of mocks/properties; avoid `@DirtiesContext`.
- **Async assertions with Awaitility,** never `Thread.sleep`.
- **WireMock** for third-party HTTP; **contract tests** between your own services.
- **ArchUnit / Spring Modulith** to enforce boundaries.
- **Flaky tests are bugs:** quarantine with an owner and a deadline, then fix the cause.

<!-- signals -->
- Has an opinionated strategy (pyramid vs honeycomb) tied to architecture and risk.
- Uses slices and Testcontainers with real dependencies instead of H2 / embedded fakes.
- Understands context caching and has sped up a slow suite.
- Uses contract and architecture tests to scale across teams.

<!-- pitfalls -->
- H2 in tests while production runs Postgres (different SQL, locking, JSON types).
- `@SpringBootTest` for everything → 20-minute builds.
- `Thread.sleep` in async tests; assertions on log output.
- Over-mocking: tests that pass while the real integration is broken.

<!-- questions -->
### Q: How would you structure tests for a Spring Boot microservice?
Fast unit tests for domain logic without Spring; slice tests for the web layer (`@WebMvcTest`: mappings, validation, error contract, security) and persistence (`@DataJpaTest` with Testcontainers for real SQL); a handful of `@SpringBootTest` + Testcontainers flows covering the critical paths end-to-end inside the service (HTTP → DB → Kafka); WireMock for external HTTP; consumer-driven contract tests for APIs/events between services; and ArchUnit for structural rules. Smoke tests post-deploy.

### Q: [Expert] Your test suite takes 25 minutes. How do you speed it up?
Measure first (build scans / test reports to find slowest classes). Typical wins: reduce the number of distinct Spring contexts (consolidate `@MockitoBean` usage into shared base classes, avoid `@DirtiesContext`, unify properties/profiles) so caching works; convert `@SpringBootTest` tests that only test one layer into slices or plain unit tests; share Testcontainers via singleton pattern; parallelize unit tests and split integration tests across CI shards; replace sleeps with Awaitility; run mutation/load tests in nightly pipelines instead of every PR.

### Q: Why not use H2 for repository tests?
Because you're testing a different database: dialect differences (JSON, arrays, upserts, window functions), different locking and isolation behaviour, missing extensions, and migrations that pass on H2 but fail on Postgres. Testcontainers gives the production engine and version with modest overhead, and `@ServiceConnection` makes it near-zero config.

### Q: [Core] `@Mock` vs `@MockitoBean`?
`@Mock` (Mockito) creates a mock in a plain unit test — no Spring involved. `@MockitoBean` (formerly `@MockBean`) replaces or adds a bean in the Spring `ApplicationContext` with a Mockito mock for slice/integration tests; it changes the context cache key, so overuse slows suites.
