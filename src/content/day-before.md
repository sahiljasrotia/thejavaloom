<!--
  The day before the interview: the questions that come up in almost every senior Java loop,
  each with a short answer to say out loud. Shown on /day-before.

  Format: "## <track id>" starts a track; "### Q: <question>" starts a question; the next line is
  "lesson: <slug>" (the lesson with the full answer); the rest is Markdown. Keep each answer to
  "Say it" (what you'd actually say, ~30 seconds), a few key points, and "They'll ask next".
-->

## core-java

### Q: Walk me through what happens inside `HashMap.put`.
lesson: collections-internals

**Say it:** "It spreads the key's hash with `h ^ (h >>> 16)`, picks the bucket with `(n - 1) & hash`, and if the bucket is empty drops a node in. Otherwise it walks the bucket: same hash and `equals` means replace the value, else append. A bucket that reaches 8 nodes becomes a red-black tree once the table has at least 64 slots. When size passes capacity × 0.75 it doubles the table and splits each bucket in two."

- The table is created lazily on the first `put`.
- Treeifying turns a worst-case O(n) bucket into O(log n).
- On resize each bucket splits into a "lo" and "hi" list by `hash & oldCap`, so nothing is rehashed from scratch.

**They'll ask next:** what happens if you mutate a key's `hashCode` fields after inserting it? It's stranded in the wrong bucket: `get` misses it and it leaks.

### Q: HashMap vs ConcurrentHashMap: what's actually different?
lesson: hashmap-vs-concurrenthashmap

**Say it:** "Same shape: an array of buckets that turn into trees. HashMap has no synchronisation, so concurrent writes can lose entries. ConcurrentHashMap fills empty buckets with a CAS, locks only the first node of a bucket for other writes, reads without locks, and resizes with help from the writing threads. It also makes `compute`, `merge` and `computeIfAbsent` atomic."

- HashMap iterators are fail-fast; ConcurrentHashMap's are weakly consistent.
- ConcurrentHashMap forbids null keys and values: `get` returning null must mean "absent", unambiguously.
- `size()` on ConcurrentHashMap is an estimate under concurrent writes.

**They'll ask next:** why can updates still be lost on a ConcurrentHashMap? `get` then `put` is two operations; use `merge` or `compute` instead.

### Q: What breaks if you override `equals` but not `hashCode`?
lesson: object-contracts-generics

**Say it:** "The contract says equal objects must have equal hash codes. Break it and two equal objects land in different buckets, so `HashSet` keeps duplicates, `contains` returns false and `HashMap.get` misses entries you just put in."

- Use the same fields in both methods, and make them immutable.
- Records generate both correctly.
- For JPA entities, base equality on the id or a natural key with a constant `hashCode`, not on every field.

**They'll ask next:** how do you write equals/hashCode for a JPA entity whose id is generated on save?

### Q: How would you choose between G1, ZGC and Parallel GC?
lesson: garbage-collection

**Say it:** "I start from the SLO. Batch jobs where pauses don't matter get Parallel for throughput. Normal request/response services with heaps up to a few tens of GB get G1, the default. Tight tail latency or very large heaps get generational ZGC, accepting roughly 5–15% more CPU. Then I prove it with a load test and GC logs."

- In small containers (under 2 CPUs or about 1.8 GB) the JVM silently picks Serial: be explicit.
- Look at pause times and allocation rate in GC logs, not heap graphs.

**They'll ask next:** G1 logs "to-space exhausted" then a Full GC: what's happening? Not enough free regions to evacuate into; give it more headroom or reduce allocation.

### Q: The pod keeps getting OOMKilled, but heap usage is only 60%. How do you investigate?
lesson: jvm-architecture-memory

**Say it:** "OOMKilled means the kernel killed the process because its total memory (RSS) went over the container limit. A full heap would be a Java `OutOfMemoryError` instead. So I look off-heap: thread stacks, direct buffers from Netty or NIO, Metaspace, code cache, glibc malloc arenas. I turn on Native Memory Tracking and diff a baseline against a later snapshot."

- Fixes: bound the culprit, lower `MaxRAMPercentage` to leave headroom, set `MALLOC_ARENA_MAX=2` if arenas grow.
- Alert on RSS against the limit, not just heap.

**They'll ask next:** how much of the container should the heap get? Usually 50–75%, depending on threads and direct memory.

### Q: How do you find a memory leak in a production Spring Boot app?
lesson: garbage-collection

**Say it:** "First I confirm it's a leak: old-gen usage *after* GC keeps climbing. Then I diff two class histograms and take a heap dump, ideally from a drained or canary pod. In MAT I follow the dominator tree and the path to GC roots. In Spring apps it's usually a singleton holding a growing map, an unbounded cache, `ThreadLocal`s not cleared, or high-cardinality metric tags."

- High usage alone isn't a leak; a rising floor after GC is.
- Add guards afterwards: bounded caches, metric tag limits.

**They'll ask next:** soft vs weak references, and when you'd use each.

## concurrency

### Q: `synchronized` vs `volatile`, and what is happens-before?
lesson: java-memory-model

**Say it:** "Happens-before is the rule that says when one thread's writes are guaranteed visible to another. `volatile` gives visibility and ordering for one variable, but no mutual exclusion, so `count++` on a volatile is still a race. `synchronized` gives both mutual exclusion and visibility: releasing a lock happens-before the next acquire of it."

- Classic example: writer sets `data`, then a volatile `ready = true`; a reader that sees `ready` also sees `data`.
- Without that, the reader can spin forever or see `ready` but stale `data`.
- For counters use `AtomicLong` or `LongAdder`.

**They'll ask next:** what's false sharing? Two hot fields on the same cache line slowing each other down.

### Q: core=10, max=50, unbounded `LinkedBlockingQueue`: how many threads run under load?
lesson: executors-thread-pools

**Say it:** "Only 10. The pool adds threads above core only when the queue rejects a task, and an unbounded queue never rejects. So tasks pile up, latency and memory grow, and you never get past 10 threads."

- To actually scale to 50: a bounded queue (e.g. `ArrayBlockingQueue(200)`) or a `SynchronousQueue`.
- Pick a rejection policy on purpose; `CallerRunsPolicy` can stall the caller's thread, like a request thread.

**They'll ask next:** how do you size the pool? Next question.

### Q: How do you size a thread pool that calls a 200 ms API at 500 requests a second?
lesson: executors-thread-pools

**Say it:** "Little's Law: 500 per second × 0.2 seconds is about 100 calls in flight, so around 100 threads plus headroom for p99, say 150. Then I check the real limits: the HTTP client's connection pool must be at least that big, the downstream's rate limits, and memory for stacks. I bound the queue so queue wait plus call time stays inside the SLO, and set timeouts on the call."

- Monitor active threads and queue depth.
- With virtual threads the thread count stops mattering; a semaphore protects the downstream instead.

**They'll ask next:** how do you carry MDC/trace context onto pool threads? A `TaskDecorator` or context-propagating executor.

### Q: Call three services in parallel and answer within 500 ms with whatever came back.
lesson: completablefuture

**Say it:** "Start all three with `supplyAsync` on a dedicated I/O executor, give each optional one `completeOnTimeout` with a fallback, then wait on `allOf` with `orTimeout(500 ms)` and assemble the results. I also set client timeouts so the threads are actually freed, and record which parts degraded."

- Never use the common ForkJoin pool for blocking I/O.
- `thenApply` maps a value; `thenCompose` chains another future (like `flatMap`).
- With virtual threads, `StructuredTaskScope` does the same with clearer cancellation.

**They'll ask next:** how could a CompletableFuture pipeline deadlock? Blocking with `join()` inside a pool that the awaited task also needs.

### Q: How do virtual threads work, and what can go wrong?
lesson: virtual-threads

**Say it:** "When a virtual thread blocks on I/O, the JDK parks it, saves its stack to the heap and frees the OS carrier thread. So millions of blocked tasks cost only memory, and throughput for blocking code is no longer capped by thread count. The catch is pinning: on Java 21 a virtual thread blocked inside `synchronized` can't unmount and holds the carrier."

- Find pinning with the JFR event `jdk.VirtualThreadPinned`; swap `synchronized` around I/O for `ReentrantLock`, or move to JDK 24+, where monitors no longer pin.
- Don't pool virtual threads: create one per task.
- Limit load on a downstream with a `Semaphore` or connection pool, not a thread count.

**They'll ask next:** would you move a WebFlux service to virtual threads? Only if the reactive code is a cost, not because it's new.

### Q: How do you detect and prevent deadlocks?
lesson: locks-synchronizers

**Say it:** "To detect: a thread dump with `jcmd Thread.print` shows the cycle, and `ThreadMXBean.findDeadlockedThreads()` can back a health check. To prevent: always take locks in one global order, use `tryLock` with a timeout, keep lock scope small, and never call out to foreign code while holding a lock."

- Database deadlocks: update rows in a consistent order, keep transactions short, retry the loser.
- Lock-free or single-writer designs avoid the problem entirely.

**They'll ask next:** when would you choose `ReentrantLock` over `synchronized`? Timeouts, interruptible waits, fairness, multiple conditions.

## spring-core

### Q: Explain the Spring bean lifecycle.
lesson: ioc-bean-lifecycle

**Say it:** "Spring first registers bean definitions, and BeanFactoryPostProcessors can change them. Then for each singleton: construct it, inject dependencies, call `Aware` callbacks, run BeanPostProcessors' before-hooks (which is where `@PostConstruct` runs), `afterPropertiesSet` and init methods, then the after-hooks, where AOP wraps the bean in a proxy. On shutdown, `@PreDestroy` and destroy methods run in reverse dependency order."

- The proxy is created in the *after* hook, so the bean other beans receive is the proxy.
- BeanFactoryPostProcessor works on definitions; BeanPostProcessor works on instances.

**They'll ask next:** are singleton beans thread-safe? Only if they hold no mutable state; Spring doesn't make them safe.

### Q: Why doesn't `@Transactional` work when I call the method from the same class?
lesson: aop-proxies

**Say it:** "Spring's transactions live in a proxy around the bean. A call from inside the class goes through `this`, the raw object, so it skips the proxy and no transaction starts. Move the method to another bean, use `TransactionTemplate`, or switch to AspectJ weaving."

- The same applies to `@Async`, `@Cacheable`, `@Retryable`.
- The method also can't be private or final, and the bean must be Spring-managed.

**They'll ask next:** JDK dynamic proxy vs CGLIB? Interface-based vs subclass; Boot uses CGLIB by default.

### Q: REQUIRED vs REQUIRES_NEW, and how do you stop a lost update?
lesson: transactions

**Say it:** "REQUIRED joins the current transaction, so any failure rolls back the whole thing. REQUIRES_NEW suspends it and opens an independent transaction on a second connection, good for an audit record that must survive. For two withdrawals racing on one account, the simplest fix is one atomic SQL update: `balance = balance - :amt WHERE id = :id AND balance >= :amt`, then check the affected row count."

- Alternatives: optimistic locking with `@Version` and retry, or `SELECT … FOR UPDATE` for very hot rows.
- REQUIRES_NEW doubles connection use and can starve the pool under load.
- NESTED uses a savepoint in the same transaction (JDBC only).

**They'll ask next:** why do you get `UnexpectedRollbackException`? An inner REQUIRED call failed, marked the transaction rollback-only, and the outer code swallowed the exception.

### Q: How does Spring Boot auto-configuration work?
lesson: boot-autoconfiguration

**Say it:** "`@EnableAutoConfiguration` reads the `AutoConfiguration.imports` files from every jar on the classpath. Each listed class is guarded by conditions like `@ConditionalOnClass` and `@ConditionalOnProperty`, and its beans are usually `@ConditionalOnMissingBean`. Auto-configuration runs after your own configuration, so if you define the bean yourself, yours wins."

- Debug it with `--debug` or the `/actuator/conditions` endpoint.
- A company starter is the same mechanism: your own auto-configuration plus defaults.

**They'll ask next:** how would you give 50 teams the same logging and security defaults? A starter with auto-configuration they can override.

## spring-boot

### Q: What is the N+1 problem and how do you fix it?
lesson: jpa-hibernate

**Say it:** "One query loads N parents, then touching a lazy association fires one more query per parent. Fix it by fetching the association in the same query with `join fetch` or `@EntityGraph`, by enabling batch fetching so lazy loads are grouped into `IN` queries, or by selecting a DTO projection with exactly the columns you need."

- Prove it with SQL logging or Hibernate statistics.
- Guard it with a query-count assertion in tests.
- Don't switch to EAGER: it moves the problem, it doesn't fix it.

**They'll ask next:** "firstResult/maxResults specified with collection fetch" warning: Hibernate is paginating in memory; page the ids first, then fetch.

### Q: What happens when a request with a Bearer token hits a Spring Boot resource server?
lesson: spring-security

**Say it:** "The security filter chain picks the matching chain. `BearerTokenAuthenticationFilter` pulls out the token, `JwtDecoder` checks the signature against the issuer's cached public keys, then expiry, issuer and audience, and the claims are mapped to authorities. The result goes into the `SecurityContext`, and the authorization filter checks the rules: 401 if authentication failed, 403 if you're authenticated but not allowed."

- Validation is local: no call to the auth server per request.
- That's also the weakness: you can't revoke a JWT before it expires, so keep tokens short-lived.

**They'll ask next:** how do you stop users reading other users' data (IDOR)? Check ownership on every resource, not just the role.

### Q: How do you make "create payment" idempotent?
lesson: rest-api-design

**Say it:** "The client sends an `Idempotency-Key` header. In one transaction I insert the key with a hash of the request: a unique constraint makes a concurrent duplicate fail fast. Then I do the work and store the response against the key. A retry with the same key gets the saved response; the same key with a different body gets a 422."

- Pass our key on to the payment provider too.
- A reconciliation job covers a crash between the provider call and our database update.
- Clean old keys up with a TTL.

**They'll ask next:** PUT vs PATCH? PUT replaces the whole resource and is idempotent; PATCH applies a partial change.

### Q: What goes in a liveness probe vs a readiness probe?
lesson: observability

**Say it:** "Liveness answers 'is this process broken beyond repair?': if it fails, Kubernetes restarts the container. So it checks only the app itself, never the database. Readiness answers 'should this pod get traffic right now?': fully started, critical dependencies reachable, not shutting down. A slow-starting app also gets a startup probe."

- Putting the database in liveness turns a DB blip into a restart storm.
- Boot flips readiness to refusing traffic during graceful shutdown.

**They'll ask next:** p99 doubled after a release but averages look fine: where do you look? Traces of the slow requests, GC pauses, pool wait times, one bad pod or zone.

### Q: The service is fine at 300 RPS but falls over at 400. How do you approach it?
lesson: performance-tuning

**Say it:** "I reproduce it with a load test and watch what saturates first as load ramps: thread pool queues, Hikari pending connections, CPU and throttling, GC, downstream latency. Latency climbs sharply near saturation, so the first resource to max out is the bottleneck. I profile around 350 RPS with async-profiler in wall-clock mode to see the waits, fix it, then set per-pod capacity and autoscaling with headroom."

- Usual suspects: slow queries starving the connection pool, lock contention, retry storms, an unbounded queue.
- Hikari pool size × pods must fit the database's connection limit.

**They'll ask next:** how do you size HikariCP for 30 pods on one Postgres? Work back from what the database can run at once, not what the app wants: small pools per pod (5–10), short transactions, and PgBouncer if that's still too many connections.

## microservices

### Q: What is the dual-write problem and how do you solve it?
lesson: microservice-patterns

**Say it:** "A service updates its database and publishes an event as two separate steps. A crash in between leaves them disagreeing, and there's no transaction that spans both. The fix is the transactional outbox: write the event into an outbox table in the same local transaction, then a relay (polling or Debezium) publishes it, and consumers de-duplicate by event id."

- Publishing after commit still loses events on a crash; publishing before commit sends events for rolled-back data.
- Delivery becomes at-least-once, so consumers must be idempotent.

**They'll ask next:** design a saga for order, payment and inventory. Next question.

### Q: Order saga: payment succeeded but inventory failed. What happens?
lesson: microservice-patterns

**Say it:** "With an orchestrated saga, the orchestrator sees `OutOfStock`, sends a compensating `RefundPayment`, marks the order cancelled and tells the customer. Every step is idempotent, keyed by the saga id, and saga state is persisted so it resumes after a crash. Better still, I'd reserve stock *before* charging, so the payment is the last step and refunds are rare."

- Timeouts trigger compensation when a participant never answers.
- Alert on sagas stuck in one state.
- Orchestration is easier to follow than choreography once there are more than a few steps.

**They'll ask next:** what is eventual consistency, and how do you explain it to the product team?

### Q: Circuit breakers, retries and retry storms.
lesson: resilience-patterns

**Say it:** "A circuit breaker is closed while calls pass and their results are recorded. When failures or slow calls cross a threshold it opens and fails fast; after a wait it goes half-open and lets a few trial calls through. Retries without control cause storms: a slow dependency gets retried by every layer, multiplying load just when it's weakest. So I retry in one layer only, with few attempts, exponential back-off with jitter and a retry budget, behind a circuit breaker."

- Timeouts come first: without them, nothing else works.
- Bulkhead limits concurrency; rate limiter limits rate; circuit breaker stops calls to a failing dependency.
- Honour `Retry-After`.

**They'll ask next:** how do you configure the breaker's thresholds? From the dependency's SLO and p99, with a window big enough to be meaningful.

### Q: How does Kafka keep ordering, and does exactly-once cover my database?
lesson: kafka-messaging

**Say it:** "Kafka orders messages within a partition. So I key every event for an entity, say the order id, to the same partition, keep the idempotent producer on so retries don't reorder, and process a partition sequentially. Exactly-once only covers consume-process-produce inside Kafka. A database write or HTTP call can still happen twice after a rebalance, so consumers must be idempotent."

- Idempotent consumer: a processed-events table with a unique key, written in the same DB transaction.
- Choose the partition count up front; adding partitions remaps keys.
- A message that always fails goes to a dead-letter topic after limited retries, with alerts and a replay tool.

**They'll ask next:** what causes rebalances and how do you reduce them? Slow processing past `max.poll.interval.ms`, deploys; use cooperative-sticky assignment and static membership.

### Q: How do you keep a cache consistent with the database?
lesson: caching-redis

**Say it:** "I accept bounded staleness and design for it: cache-aside with TTLs, and on writes I commit the database first, then delete the cache key. With several instances holding local caches, I broadcast invalidations, ideally from CDC so writes from any source are caught. Where data must be strictly consistent, I don't cache it."

- Delete rather than update the key on writes: it avoids racing writers leaving old values.
- Watch hit ratio and staleness.

**They'll ask next:** why are Redis distributed locks unsafe for some uses? Pauses and expiry mean two holders are possible; use fencing tokens or the database.

## grpc

### Q: Which `.proto` changes are backward compatible?
lesson: grpc-protobuf

**Say it:** "Protobuf sends field *numbers*, not names. So adding a field with a new number is safe, and deleting one is safe if you reserve its number and name. Changing or reusing a field number, or changing a field's type, breaks old clients. I enforce it with `buf breaking` in CI."

- Careful: new enum values show up as `UNRECOGNIZED` to old clients; renames break JSON and field masks.
- Intentional breaks get a new versioned package.

**They'll ask next:** when would you choose gRPC over REST? Internal, high-volume, typed service-to-service calls and streaming; REST for public and browser clients.

### Q: How do deadlines work across gRPC services?
lesson: grpc-spring-boot

**Say it:** "The client sets a deadline, which travels as the `grpc-timeout` header. The server puts it in the request's `Context`, and any call it makes downstream uses whichever deadline is earlier, so the budget shrinks hop by hop. When the caller gives up, cancellation flows downstream too."

- Every call needs a deadline; without one a slow server ties up resources forever.
- It breaks when work hops threads without the Context: wrap the executor with `Context.currentContextExecutor`.
- `UNAVAILABLE` is the safe code to retry; retry `DEADLINE_EXCEEDED` only for idempotent calls; never `INVALID_ARGUMENT` or `PERMISSION_DENIED`.

**They'll ask next:** why is the HTTP status 200 even when a gRPC call fails? The real status is in the trailers.

### Q: Why doesn't Kubernetes load-balance gRPC well, and how do you fix it?
lesson: grpc-production

**Say it:** "A normal Kubernetes Service balances per *connection*, and gRPC sends every call over one long-lived HTTP/2 connection. So each client sticks to one pod and new pods get nothing. Fixes: client-side balancing with a headless Service and `round_robin`, a service mesh or Envoy that balances per request, and at least `maxConnectionAge` on the server so connections are recycled."

- Scaling up doesn't help until connections are recycled.
- Mismatched keepalive settings cause `too_many_pings` disconnects.

**They'll ask next:** retries vs hedging? Hedging sends extra copies after a delay to cut tail latency; only for idempotent calls.

## aws

### Q: What causes Java cold starts on Lambda, and how do you cut them?
lesson: aws-compute-java

**Say it:** "A cold start means a new environment: start the micro-VM and JVM, load classes, build the Spring context and SDK clients, then serve the first request mostly interpreted. I cut it with more memory (which also means more CPU), fewer dependencies, init done once outside the handler, SnapStart to restore a snapshot of the initialised environment, or provisioned concurrency for strict SLOs."

- SnapStart catch: anything unique made before the snapshot (ids, random seeds, tokens) is shared by every restored environment, and connections or cached credentials may be stale; re-create them after restore.
- Measure `Init Duration` and the share of cold invocations.

**They'll ask next:** how do you stop Lambda overwhelming a relational database? Reserved concurrency and RDS Proxy.

### Q: How do you build a reliable SQS consumer?
lesson: aws-messaging-data

**Say it:** "SQS is at-least-once, so the consumer must be idempotent: dedupe on a business key or a conditional write of the message id. Set the visibility timeout above worst-case processing (or extend it for long work), delete only after success, and send messages that keep failing to a dead-letter queue after 3–5 receives, with alarms on DLQ depth and message age."

- Duplicates appear when processing outlives the visibility timeout and a second consumer picks the message up.
- With Lambda, use partial batch responses so only failed messages retry.
- Limit concurrency to protect downstream systems.

**They'll ask next:** standard vs FIFO? FIFO gives ordering per group and deduplication, at lower throughput.

### Q: How does your Spring Boot service survive an Availability Zone outage?
lesson: aws-security-resilience

**Say it:** "Every tier runs in at least two, ideally three, AZs: the load balancer, tasks spread across zones with enough capacity to lose one, stateless services, and a Multi-AZ database. The app has to ride out database failover too: a low DNS cache TTL in the JVM, the AWS JDBC wrapper or RDS Proxy, connection validation in Hikari, and retries for idempotent operations."

- Test it with Fault Injection Service rather than assuming.
- Apps get credentials from IAM roles, never long-lived access keys.

**They'll ask next:** task role vs task execution role? The execution role lets ECS pull the image and secrets; the task role is what your code uses.

## containers

### Q: How does the JVM size its heap and threads in a container?
lesson: docker-java-images

**Say it:** "Modern JVMs read the cgroup limits. Max heap defaults to just 25% of the memory limit, so I set `MaxRAMPercentage`, usually around 75%, leaving room for Metaspace, thread stacks and direct buffers. The CPU count comes from the CPU limit and sizes GC threads, JIT threads and the common pool; `ActiveProcessorCount` overrides it."

- Below 2 CPUs or about 1.8 GB the JVM picks SerialGC unless told otherwise.
- Use the exec form of `ENTRYPOINT` so Java gets SIGTERM directly.
- Layered, multi-stage images keep pushes small and builds cached.

**They'll ask next:** how would you cut start-up time? CDS/AppCDS, fewer auto-configurations, lazy init, or a native image.

### Q: Why does the service drop requests during a deploy, and how do you fix it?
lesson: kubernetes-spring-boot

**Say it:** "When a pod is deleted, Kubernetes removes it from the Service and sends SIGTERM at the same time. If the app stops accepting connections straight away, routers that haven't caught up still send it requests. Fix: a `preStop` sleep of 5–10 seconds so routing updates first, Spring's graceful shutdown to finish in-flight requests, and a termination grace period longer than both."

- `maxSurge` / `maxUnavailable` control how many pods change at once.
- A PodDisruptionBudget protects against voluntary evictions, not node crashes.

**They'll ask next:** liveness vs readiness vs startup probes. See the Spring Boot question above.

### Q: CPU requests vs limits: should JVM services have CPU limits?
lesson: jvm-resources-kubernetes

**Say it:** "The request is what the scheduler reserves and your fair share under contention. The limit is a hard quota per 100 ms period: use it up and your threads are paused until the next period. JVMs burst, with GC and JIT threads, so limits cause throttling and latency spikes even at low average CPU. Many teams set accurate requests and no CPU limit, or a generous one, for latency-critical services."

- Memory is different: always set a limit, equal to the request. Exceeding it means OOMKilled.
- Watch the throttling metrics, not just average CPU.

**They'll ask next:** how would you autoscale? HPA on CPU or, better, a request-rate or latency metric, with JVM warm-up in mind.

## design-leadership

### Q: Replace a giant switch over payment types with a better design.
lesson: design-patterns

**Say it:** "I'd use Strategy. A `PaymentGateway` interface with a `supports(type)` method; each payment type is its own Spring bean. Spring injects `List<PaymentGateway>`, I build an immutable map once at start-up and dispatch by lookup, with a clear error for unknown types. Adding a type means adding a class, not editing a switch, and each one is tested on its own."

- If the set of types is small and closed, a sealed interface with pattern matching is a fine alternative.
- Patterns Spring itself uses: Proxy (AOP), Template Method (`JdbcTemplate`), Strategy, Observer (events), Chain of Responsibility (filters), Front Controller (`DispatcherServlet`).

**They'll ask next:** composition vs inheritance? Prefer composition; inheritance couples you to the parent's internals.

### Q: Design a rate limiter for a public API.
lesson: system-design-java

**Say it:** "First I clarify: limit per API key, user or IP? What limits and bursts? One region or many? Then: a token bucket for burst-friendly limits, enforced at the gateway, with state in Redis updated by an atomic Lua script keyed by API key. Rejected calls get 429 with `Retry-After`. If Redis is down I fail open with conservative in-memory limits per pod."

- Sliding-window counters give smoother limits than fixed windows.
- Limits configurable per plan; metrics on rejections.
- Structure for any design round: requirements, numbers, API, data, high-level design, deep dive, trade-offs.

**They'll ask next:** how do you generate unique ids at scale? Snowflake-style ids, UUIDv7, or database sequences handed out in blocks.

### Q: Tell me about a time you disagreed with a senior stakeholder.
lesson: leadership-behavioral

**Say it (STAR):** "**Situation:** our architect wanted a big-bang rewrite into microservices. **Task:** I owned delivery and thought the risk was too high. **Action:** I wrote a short RFC with data (deploy frequency, team size, coupling) comparing it with a modular monolith and extracting the two busiest domains first, and ran a two-week spike. **Result:** we extracted those two in three months and deploy frequency went up 4×. Involving the architect early in the analysis built trust."

- Use your own story; this one shows the shape.
- Disagree with data, in writing, and commit once the decision is made.
- End with what you learned.

**They'll ask next:** what would you have done if they'd overruled you?

### Q: Describe a production incident you led.
lesson: leadership-behavioral

**Say it (STAR):** "Cover how it was detected (an error-budget alert), your role (incident commander or hands-on), mitigation *first* (rollback, feature flag, scale out), a steady update cadence to stakeholders, the root cause in real technical depth, and the follow-ups that stop it recurring: a load test in CI, a new alert, a runbook."

- Example root cause from the lessons: `REQUIRES_NEW` exhausting the Hikari pool at peak load.
- Keep it blameless; say what changed in the team afterwards.
- Have numbers: minutes to detect, minutes to mitigate, users affected.

**They'll ask next:** what would you do differently next time?
