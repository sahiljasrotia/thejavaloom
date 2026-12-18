---
slug: boot-autoconfiguration
title: Spring Boot Auto-configuration Internals
level: Advanced
readTime: 15
tags: auto-configuration, conditions, starters, properties, profiles
summary: What @SpringBootApplication expands to, how auto-configurations are discovered and conditionally applied, externalized config precedence and building your own starter.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Boot auto-configuration in 2 minutes",
 "cards": [
  {
   "emoji": "🎁",
   "title": "@SpringBootApplication = 3 things",
   "text": "`@Configuration` + `@ComponentScan` + `@EnableAutoConfiguration`. The last one does the magic."
  },
  {
   "emoji": "📜",
   "title": "Where the magic comes from",
   "text": "Boot reads `META-INF/spring/…AutoConfiguration.imports` in every JAR: a list of config classes it *might* apply.",
   "tone": "info"
  },
  {
   "emoji": "❓",
   "title": "Conditions decide",
   "text": "`@ConditionalOnClass` (is the library there?), `@ConditionalOnMissingBean` (did you define your own?), `@ConditionalOnProperty`.",
   "punch": "Your bean wins; Boot backs off.",
   "tone": "ok"
  },
  {
   "emoji": "🥇",
   "title": "Config precedence",
   "text": "Command line > environment variables > `application-{profile}.yml` > `application.yml`. That's how the same JAR runs everywhere.",
   "tone": "info"
  },
  {
   "emoji": "🔍",
   "title": "Debugging it",
   "text": "Run with `--debug` for the **conditions report**: what matched, what didn't, and why. Or hit `/actuator/conditions`.",
   "tone": "ok"
  },
  {
   "emoji": "🗄️",
   "title": "“Failed to configure a DataSource”",
   "text": "A JDBC/JPA starter is on the classpath, so Boot wants a database, but there's no URL. Add the URL, or remove the starter.",
   "tone": "bad"
  }
 ],
 "quiz": {
  "q": "You define your own ObjectMapper @Bean. What does Boot's Jackson auto-configuration do?",
  "options": [
   "Fails with a duplicate-bean error",
   "Overrides yours",
   "Backs off, thanks to @ConditionalOnMissingBean",
   "Merges the two"
  ],
  "answer": 2,
  "why": "Most auto-configs are guarded by @ConditionalOnMissingBean: define your own bean and Boot steps aside."
 }
}
```

## Start here: the mental model

**In one sentence:** Spring Boot looks at what's on your classpath, what beans you've defined and what properties you've set, and automatically configures sensible beans for everything else — and steps aside the moment you define your own.

**An analogy: a hotel room that sets itself up.** When you check in, staff notice what you brought:

- You brought a laptop (the Postgres driver is on the classpath) → they set up Wi-Fi (a `DataSource`).
- You brought your own router (you defined a `DataSource` bean) → they leave theirs in the box (`@ConditionalOnMissingBean`).
- You left a note "no breakfast" (`spring.autoconfigure.exclude` or a property) → they skip it.

Every one of those decisions is a **condition** on an auto-configuration class. Spring Boot can print them all for you (`--debug`), which turns "magic" into a readable report.

**Why seniors are asked about it.** You will debug beans that appear or vanish unexpectedly, startup failures like "Failed to configure a DataSource", and — on platform teams — write internal starters so 50 teams get the same defaults. Interviewers want to hear that you can *explain and control* the magic.

**How to think about it:** *Which auto-configuration created this bean? Which condition matched or failed? How do I override it — a property, a customizer bean, my own bean, or an exclusion?*

## Key terms

| Term | Plain meaning |
|---|---|
| Starter | A dependency that pulls in libraries + their auto-configuration (e.g. `spring-boot-starter-web`) |
| Auto-configuration | A `@AutoConfiguration` class that defines beans if its conditions match |
| Condition | Rule deciding whether configuration applies (`@ConditionalOnClass`, `OnMissingBean`, `OnProperty`…) |
| Back off | Auto-config skips its bean because you defined one (`@ConditionalOnMissingBean`) |
| `AutoConfiguration.imports` | File in each jar listing its auto-configuration classes |
| Conditions Evaluation Report | `--debug` / `/actuator/conditions` output explaining every decision |
| `@ConfigurationProperties` | Type-safe, validated binding of properties to a class |
| Externalised configuration | Properties from files, env vars, command line, config servers |
| Profile | Named set of configuration (`dev`, `prod`) activated at runtime |
| `ApplicationContextRunner` | Test utility for auto-configurations |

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

## Worked example: "Failed to configure a DataSource"

**Symptom.** A developer adds `spring-boot-starter-data-jpa` to a service that only reads from Kafka. The app no longer starts:

```
APPLICATION FAILED TO START
Failed to configure a DataSource: 'url' attribute is not specified and no embedded datasource could be configured.
Reason: Failed to determine a suitable driver class
```

**Step 1 — read the report.** Start with `--debug` and look under *Positive matches*:

```
DataSourceAutoConfiguration matched:
   - @ConditionalOnClass found required classes 'javax.sql.DataSource', 'EmbeddedDatabaseType'
```

The JPA starter brought `spring-jdbc` and Hikari onto the classpath, so the DataSource auto-configuration matched — but there is no URL and no embedded database.

**Step 2 — pick the right fix for the intent.**

| Intent | Fix |
|---|---|
| The service really needs a database | Set `spring.datasource.url/username/password` (from a secret) |
| JPA was added by mistake | Remove the starter (best) |
| A shared library needs JPA only in some services | `spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration` |
| Tests | Testcontainers with `@ServiceConnection`, not H2 on the main classpath |

**Step 3 — the opposite trap.** Another team defined their own `ObjectMapper` bean to change one setting. Dates started serialising as numbers: `JacksonAutoConfiguration` backed off entirely, dropping Boot's `JavaTimeModule` and `spring.jackson.*` settings. The right tool was a customizer:

```java
@Bean Jackson2ObjectMapperBuilderCustomizer jackson() {
    return b -> b.featuresToDisable(SerializationFeature.FAIL_ON_EMPTY_BEANS);
}
```

**How to tell it in an interview.** "I use the conditions report to see why an auto-config matched. Adding a starter adds conditions that match; defining your own bean makes auto-config back off completely — so prefer properties and customizers over replacing beans."

## Cheat sheet

- **`@SpringBootApplication`** = `@Configuration` + `@EnableAutoConfiguration` + `@ComponentScan`.
- **Auto-configs run after your configuration** and usually use `@ConditionalOnMissingBean` → your beans win.
- **Debug with `--debug`** or `/actuator/conditions`; exclude with `spring.autoconfigure.exclude`.
- **Override in this order:** property → customizer bean → your own bean → exclusion.
- **Typed config:** `@ConfigurationProperties` records with `@Validated`, not scattered `@Value`.
- **Precedence:** command line > env vars > external files > packaged `application.yml`.
- **Internal starters:** separate autoconfigure + starter modules, conditions on everything, opt-out property, `ApplicationContextRunner` tests.
- **Never `@ComponentScan` inside an auto-configuration.**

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
