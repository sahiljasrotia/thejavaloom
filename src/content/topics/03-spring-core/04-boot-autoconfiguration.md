---
slug: boot-autoconfiguration
title: Spring Boot Auto-configuration Internals
level: Advanced
readTime: 11
tags: auto-configuration, conditions, starters, properties, profiles
summary: What @SpringBootApplication expands to, how auto-configurations are discovered and conditionally applied, externalized config precedence and building your own starter.
---

## `@SpringBootApplication` =

```java
@SpringBootConfiguration        // a @Configuration
@EnableAutoConfiguration        // → AutoConfigurationImportSelector
@ComponentScan                  // from this package down
```

## Discovery

`AutoConfigurationImportSelector` (a `DeferredImportSelector`, so it runs **after** your configuration) loads candidates from:

```diagram
{
 "type": "flow",
 "title": "How auto-configurations get picked",
 "nodes": [
  {
   "id": "enable",
   "label": "@EnableAutoConfiguration",
   "sub": "inside @SpringBootApplication",
   "detail": "Imports `AutoConfigurationImportSelector`."
  },
  {
   "id": "sel",
   "label": "AutoConfigurationImportSelector",
   "sub": "a DeferredImportSelector",
   "detail": "Deferred: runs **after** your own configuration has been parsed, so your beans can win."
  },
  {
   "id": "files",
   "label": "Read candidates from every jar",
   "sub": "META-INF/spring/…AutoConfiguration.imports",
   "detail": "Boot 2.7+/3.x format. Legacy Boot 2 used `META-INF/spring.factories` (no longer read for auto-config in Boot 3)."
  },
  {
   "id": "filter",
   "label": "Fast filter: @ConditionalOnClass",
   "detail": "Checked from precomputed metadata / ASM without loading classes — most candidates are discarded here."
  },
  {
   "id": "sort",
   "label": "Sort",
   "sub": "before / after / @AutoConfigureOrder",
   "detail": "Ordering matters for `@ConditionalOnBean` checks."
  },
  {
   "id": "eval",
   "label": "Evaluate remaining conditions",
   "sub": "OnBean, OnMissingBean, OnProperty…",
   "detail": "Recorded in the Conditions Evaluation Report (`--debug`, `/actuator/conditions`)."
  },
  {
   "id": "reg",
   "label": "Register bean definitions",
   "kind": "ok",
   "detail": "Typically `@ConditionalOnMissingBean`, so defining your own bean makes the auto-config back off."
  }
 ]
}
```

Each class is an `@AutoConfiguration` guarded by **conditions**, so it backs off when you define your own beans.

```java
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@ConditionalOnClass(JdbcTemplate.class)
@ConditionalOnSingleCandidate(DataSource.class)
@EnableConfigurationProperties(JdbcProperties.class)
public class JdbcTemplateAutoConfiguration {
    @Bean @ConditionalOnMissingBean(JdbcOperations.class)
    JdbcTemplate jdbcTemplate(DataSource ds, JdbcProperties props) { ... }
}
```

| Condition | Matches when |
|---|---|
| `@ConditionalOnClass` / `OnMissingClass` | Class on classpath (checked via ASM, without loading) |
| `@ConditionalOnBean` / `OnMissingBean` | Bean present / absent (order-sensitive → only in auto-config) |
| `@ConditionalOnProperty` | Property has value (`havingValue`, `matchIfMissing`) |
| `@ConditionalOnWebApplication` | Servlet / reactive context |
| `@ConditionalOnResource`, `OnExpression`, `OnCloudPlatform`, `OnThreading` (3.2 virtual) | … |

**Debug it**: `--debug` or `debug=true` prints the **Conditions Evaluation Report**; `/actuator/conditions` shows it at runtime; exclude with `@SpringBootApplication(exclude = …)` or `spring.autoconfigure.exclude`.

## Externalized configuration (high → low precedence, abridged)

1. Command-line args (`--server.port=9090`)
2. `SPRING_APPLICATION_JSON`
3. OS environment variables (`SERVER_PORT` — relaxed binding)
4. Profile-specific `application-{profile}.yml` **outside** the jar, then inside
5. `application.yml` outside the jar, then inside
6. `@PropertySource`, then defaults

`spring.config.import` pulls in Config Server, Vault, Kubernetes ConfigMaps, or extra files (`optional:file:./secrets.yml`).

### Type-safe properties

```java
@ConfigurationProperties(prefix = "payments")
@Validated
public record PaymentProperties(
    @NotNull URI baseUrl,
    @DefaultValue("2s") Duration timeout,
    @Min(1) @DefaultValue("3") int maxRetries) {}
```

Prefer this over scattered `@Value`: validation at startup, IDE metadata (`spring-boot-configuration-processor`), relaxed binding, immutability.

## Profiles

`spring.profiles.active=prod`, profile groups (`spring.profiles.group.prod=aws,metrics`), `@Profile("!prod")`. Senior opinion: keep profile-specific behaviour minimal; prefer **config differences** over **code differences**; follow 12-factor (config in the environment).

## Writing a starter (platform team staple)

```diagram
{
 "type": "tree",
 "title": "Anatomy of an internal starter",
 "root": {
  "label": "acme-observability",
  "sub": "two Maven/Gradle modules",
  "detail": "Split the dependency-only starter from the code so consumers get one coordinate.",
  "children": [
   {
    "label": "acme-observability-spring-boot-starter",
    "sub": "deps only",
    "detail": "A pom/gradle module with no code: depends on the autoconfigure module plus the libraries it needs (Micrometer, OTel bridge…)."
   },
   {
    "label": "acme-observability-spring-boot-autoconfigure",
    "sub": "the code",
    "detail": "Contains auto-configurations, properties and tests.",
    "children": [
     {
      "label": "AcmeObservabilityAutoConfiguration",
      "sub": "@AutoConfiguration + conditions",
      "tone": "ok",
      "detail": "`@ConditionalOnClass` for optional libraries, `@ConditionalOnProperty(prefix=\"acme.observability\", name=\"enabled\", matchIfMissing=true)` for opt-out, `@ConditionalOnMissingBean` on every bean so teams can override."
     },
     {
      "label": "AcmeObservabilityProperties",
      "sub": "@ConfigurationProperties",
      "detail": "Typed, validated, documented properties; add `spring-boot-configuration-processor` for IDE metadata."
     },
     {
      "label": "META-INF/spring/…AutoConfiguration.imports",
      "detail": "One fully-qualified class name per line. Never `@ComponentScan` from an auto-configuration."
     },
     {
      "label": "AutoConfigurationTests",
      "sub": "ApplicationContextRunner",
      "detail": "Fast context tests across property combinations: `new ApplicationContextRunner().withConfiguration(AutoConfigurations.of(…)).withPropertyValues(…).run(ctx -> assertThat(ctx).hasSingleBean(…))`."
     }
    ]
   },
   {
    "label": "acme-platform-bom",
    "sub": "optional",
    "detail": "Pins the starter version to a Spring Boot version so 50 teams upgrade consistently."
   }
  ]
 }
}
```

```java
new ApplicationContextRunner()
    .withConfiguration(AutoConfigurations.of(AcmeObservabilityAutoConfiguration.class))
    .withPropertyValues("acme.observability.enabled=false")
    .run(ctx -> assertThat(ctx).doesNotHaveBean(AcmeTracer.class));
```

Rules: always `@ConditionalOnMissingBean` so users can override; never `@ComponentScan` in auto-config; namespace properties; document them.

## Startup performance

Lazy init (`spring.main.lazy-initialization`, trade-off: errors surface late), AOT processing + GraalVM native, CDS (`-XX:SharedArchiveFile`, Boot 3.3 `-Dspring.context.exit=onRefresh` training run), CRaC, trimming starters, `ApplicationStartup` (`BufferingApplicationStartup` + `/actuator/startup`) to find slow beans.

<!-- signals -->
- Can trace a bean back to the auto-configuration and condition that created it, and knows how to debug that.
- Explains why `@ConditionalOnBean` is only reliable in auto-configs (ordering).
- Has built an internal starter with `ApplicationContextRunner` tests.
- Knows config precedence and uses typed, validated `@ConfigurationProperties`.

<!-- pitfalls -->
- `@ComponentScan` picking up auto-config classes or test configs from other packages.
- Defining a bean with the same type and silently disabling a whole auto-configuration (e.g. your own `ObjectMapper` losing Boot's Jackson customizations — use `Jackson2ObjectMapperBuilderCustomizer`).
- Secrets in `application.yml` committed to git.
- Hard-coding environment-specific logic in `@Profile` beans.

<!-- questions -->
### Q: How does Spring Boot auto-configuration work?
`@EnableAutoConfiguration` imports `AutoConfigurationImportSelector`, which reads the `AutoConfiguration.imports` files from all jars on the classpath, filters them early with fast condition checks (`AutoConfigurationImportFilter` for `OnClass`, etc.), sorts them by `before`/`after` ordering, and registers them after the user's configuration has been processed. Each auto-configuration's `@Conditional` annotations are evaluated; beans are typically `@ConditionalOnMissingBean`, so user-defined beans win. Properties are bound via `@EnableConfigurationProperties`.

### Q: How would you build a starter so 50 teams get consistent logging/tracing/security defaults?
Separate autoconfigure and starter modules; an `@AutoConfiguration` per concern with `@ConditionalOnClass` (only if the relevant library is present), `@ConditionalOnProperty(prefix="acme.x", name="enabled", matchIfMissing=true)` for opt-out, and `@ConditionalOnMissingBean` for overrides. Expose typed properties with metadata. Version it via a BOM aligned with the Boot version, test with `ApplicationContextRunner` across property combinations, and publish an upgrade guide. Keep it minimal — opinionated defaults, not a framework on top of the framework.

### Q: [Expert] Why is `@ConditionalOnBean` dangerous in regular @Configuration classes?
Conditions are evaluated when the configuration class is processed. For user configuration, the order in which configuration classes are parsed isn't guaranteed relative to the bean definitions you are checking, so the condition may evaluate before the other bean is registered and give the wrong answer. Auto-configurations are deferred until after user config and can be explicitly ordered with `after`/`before`, which is why the Boot docs restrict it to auto-configuration.

### Q: [Core] How do you override an auto-configured bean?
Define your own bean of the same type (the auto-config's `@ConditionalOnMissingBean` backs off), tune it via properties, use a customizer bean if the auto-config offers one (e.g. `RestClientCustomizer`, `Jackson2ObjectMapperBuilderCustomizer`), or exclude the auto-configuration entirely.
