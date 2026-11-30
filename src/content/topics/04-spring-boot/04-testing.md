---
slug: testing-strategy
title: Testing Strategy for Spring Boot
level: Advanced
readTime: 11
tags: JUnit 5, Mockito, test slices, Testcontainers, contract tests
summary: A test pyramid that actually works for microservices — slices, Testcontainers, context caching, contract tests and keeping a large suite fast and trustworthy.
---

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
