---
slug: aws-compute-java
title: Running Java on AWS: Lambda, Containers & Cold Starts
level: Advanced
readTime: 22
tags: AWS Lambda, SnapStart, ECS, Fargate, EKS, GraalVM, cold start
summary: Choosing between EC2, ECS/Fargate, EKS and Lambda for JVM services, how Lambda's execution model creates cold starts, and the real fixes — SnapStart with priming, provisioned concurrency, native images — plus running the JVM well in containers.
---

## Start here: the mental model

**In one sentence:** on AWS you choose how much of the server you manage — from whole virtual machines (EC2) to containers someone else schedules (ECS/Fargate, EKS) to functions that exist only while a request runs (Lambda) — and the JVM's slow start and warm-up make that choice matter more for Java than for most languages.

**An analogy: places to stay.**

- **EC2** is renting an apartment: full control, you fix the boiler, you pay whether you're home or not.
- **ECS on Fargate** is a serviced apartment: you bring your suitcase (container image), someone else runs the building.
- **EKS** is a serviced apartment *block* you run with your own building rules (Kubernetes): powerful, more to operate.
- **Lambda** is a hotel room by the minute: nothing to manage, pay only while you're inside — but checking in (a **cold start**) takes time, and for a JVM app that check-in can take seconds.

**The Java-specific problem:** a JVM is slow to start and slow at first (class loading, Spring context, JIT compilation), then fast for hours. Long-running containers amortise that. Lambda can pay it again on every new execution environment — the **cold start** — unless you design around it.

## Key terms

| Term | Plain meaning |
|---|---|
| EC2 | Virtual machines you manage (OS, patching, scaling groups) |
| ECS | AWS's container orchestrator: tasks and services |
| Fargate | Serverless compute for ECS/EKS tasks: no EC2 instances to manage |
| EKS | Managed Kubernetes control plane |
| Task role / execution role | ECS: the app's AWS permissions vs the agent's (pull image, write logs, read secrets) |
| Execution environment | Lambda's micro-VM that runs your function; reused across invocations |
| Cold start | Creating a new environment: download code, start the runtime, run your init code |
| Init phase | Static initialisers, handler constructor, Spring context — before the first request |
| Concurrency | Environments busy at once ≈ requests/s × duration (one request per environment at a time) |
| Provisioned concurrency | Environments kept initialised and warm, billed while configured |
| SnapStart | Lambda snapshots the initialised environment and restores it instead of re-initialising |
| CRaC hooks | `beforeCheckpoint` / `afterRestore` callbacks to prepare for and recover from a snapshot |
| GraalVM native image | Ahead-of-time compiled binary: millisecond startup, no JIT warm-up |
| Graviton | AWS's ARM CPUs; usually better price-performance for the JVM |

## Choosing where a Java service runs

```diagram
{
 "type": "flow",
 "title": "Where should this Java service run?",
 "nodes": [
  { "id": "traffic", "label": "Traffic steady, or spiky / idle most of the time?", "kind": "decision", "detail": "Lambda shines when there are long idle periods or unpredictable bursts. Steady load is cheaper on always-on containers." },
  { "id": "latency", "label": "Can users tolerate a rare 0.5–5 s cold start?", "kind": "decision", "detail": "Async work (queues, schedules, file processing) usually can. Synchronous user-facing APIs need SnapStart, provisioned concurrency or a native image." },
  { "id": "lambda", "label": "Lambda", "kind": "ok", "detail": "Event handlers, glue, scheduled jobs, spiky APIs. Max 15 min per invocation, one request per environment at a time." },
  { "id": "k8s", "label": "Already run Kubernetes / need its ecosystem?", "kind": "decision", "detail": "Helm charts, operators, service mesh, multi-cloud portability, platform team in place." },
  { "id": "eks", "label": "EKS", "kind": "ok", "detail": "Most flexible; most to operate (upgrades, add-ons, node groups or Karpenter)." },
  { "id": "ecs", "label": "ECS on Fargate", "kind": "ok", "detail": "The simplest way to run long-lived Spring Boot services on AWS: task definitions, services, ALB integration, no nodes." },
  { "id": "ec2", "label": "EC2 / ECS on EC2", "kind": "warn", "detail": "When you need special hardware (GPUs), very large heaps, licensing constraints, or the lowest cost at large steady scale." }
 ],
 "variants": [
  { "label": "nightly report job", "path": ["traffic", "latency", "lambda"], "answers": { "traffic": "idle most of the day", "latency": "yes, it's async" }, "tone": "ok", "note": "Lambda (or an ECS scheduled task if it runs longer than 15 minutes)." },
  { "label": "checkout API, 2k req/s all day", "path": ["traffic", "k8s", "ecs"], "answers": { "traffic": "steady", "k8s": "no" }, "tone": "ok", "note": "ECS on Fargate behind an ALB: JVM warm for days, predictable p99." },
  { "label": "platform with 80 services on Kubernetes", "path": ["traffic", "k8s", "eks"], "answers": { "traffic": "steady", "k8s": "yes" }, "tone": "ok", "note": "EKS, with IRSA or EKS Pod Identity for AWS permissions." },
  { "label": "spiky public API, strict p99", "path": ["traffic", "latency", "lambda"], "answers": { "traffic": "spiky", "latency": "no — needs mitigation" }, "tone": "warn", "note": "Lambda is still viable with SnapStart + priming or provisioned concurrency; otherwise containers with autoscaling." }
 ]
}
```

| | EC2 | ECS / Fargate | EKS | Lambda |
|---|---|---|---|---|
| You manage | OS, JVM, scaling | Image, task size | Image, cluster add-ons | Code + config |
| Scaling | Auto Scaling groups | Service auto scaling | HPA / Karpenter | Automatic, per request |
| JVM warm-up | Once per instance | Once per task | Once per pod | Once per environment (cold start) |
| Billing | Per second, always on | Per task vCPU/GB-second | Nodes + control plane | Per request + GB-second (incl. init) |
| Limits | — | — | — | 15 min, 10 GB memory, 1 request per environment |
| Best for | Special needs, huge steady scale | Most Spring Boot services | Kubernetes-standard platforms | Events, glue, spiky/idle workloads |

## The JVM in containers (ECS, EKS)

The usual container rules from the JVM lesson apply, plus a few AWS specifics:

- **Size the heap from the task's memory:** `-XX:MaxRAMPercentage=75` and set the ECS task (or pod) memory limit. The JVM reads the cgroup limit; heap + metaspace + thread stacks + direct buffers must fit or the task is killed (`OutOfMemoryError: Container killed due to memory usage`, exit code 137).
- **CPU:** Fargate task CPU (0.25–16 vCPU) is what the JVM sees via cgroups. With fewer than 2 vCPUs (or under ~1.8 GB) the JVM picks SerialGC; set `-XX:+UseG1GC` (or ZGC) explicitly, and consider `-XX:ActiveProcessorCount` if CPU is throttled.
- **Graviton (arm64):** build multi-arch images (`docker buildx --platform linux/amd64,linux/arm64`) and run on ARM for typically better price-performance; the JVM itself needs no code changes.
- **Graceful shutdown with an ALB:** on deploy, ECS deregisters the task from the target group and waits for the **deregistration delay** (default 300 s) before sending SIGTERM. Lower it to slightly above your longest request (e.g. 30 s), and enable `server.shutdown=graceful` with `spring.lifecycle.timeout-per-shutdown-phase` so in-flight requests finish.
- **Health checks:** ALB target group health check → `/actuator/health/readiness`; container health check (if any) → liveness. Don't let a slow dependency make the ALB drain every task at once.
- **Permissions:** the app's AWS access comes from the **task role** (ECS) or **IRSA / EKS Pod Identity** (EKS) — never from access keys in environment variables.

## Lambda's execution model and the cold start

```diagram
{
 "type": "segments",
 "title": "Where a Spring Boot Lambda's first-request time goes (illustrative)",
 "unit": "ms",
 "variants": [
  {
   "label": "plain JVM",
   "note": "Spring Boot on the Java 21 managed runtime, 2 GB. Typical cold start: several seconds.",
   "segments": [
    { "label": "env + JVM", "size": 400, "color": "#8a94a3", "detail": "Micro-VM, code download, JVM start. Mostly outside your control (smaller deployment package helps a little)." },
    { "label": "class loading", "size": 1200, "color": "#f5a524", "detail": "Thousands of classes from Spring, Jackson, the AWS SDK. Fewer dependencies = fewer classes." },
    { "label": "Spring context", "size": 2200, "color": "#e5484d", "detail": "Component scanning, bean creation, auto-configuration, opening clients." },
    { "label": "first request", "size": 900, "color": "#a35cff", "detail": "Interpreted code + JIT compiling hot paths, lazy initialisation of HTTP clients and serializers." }
   ]
  },
  {
   "label": "SnapStart + priming",
   "note": "The initialised (and primed) environment is restored from a snapshot instead of being rebuilt.",
   "segments": [
    { "label": "restore snapshot", "size": 350, "color": "#3e9bff", "detail": "Lambda resumes the Firecracker micro-VM from a cached snapshot taken when you published the version." },
    { "label": "afterRestore hooks", "size": 50, "color": "#14b8a6", "detail": "Re-create things that must be unique or fresh: connections, random seeds, cached credentials." },
    { "label": "first request", "size": 200, "color": "#a35cff", "detail": "Much of the class loading and JIT work was done during priming before the snapshot, so it's already in the image." }
   ]
  },
  {
   "label": "GraalVM native image",
   "note": "Compiled ahead of time with Spring Boot AOT: no JVM start, no JIT warm-up, smaller memory.",
   "segments": [
    { "label": "env + binary", "size": 150, "color": "#8a94a3", "detail": "Custom runtime (`provided.al2023`) starts a native executable." },
    { "label": "Spring context (AOT)", "size": 120, "color": "#6db33f", "detail": "Bean definitions were generated at build time, so startup does little reflection." },
    { "label": "first request", "size": 60, "color": "#a35cff", "detail": "Already machine code. Trade-offs: long builds, reflection/resource config, lower peak throughput than a fully warmed JIT." }
   ]
  }
 ]
}
```

What happens on a request:

1. **An environment is free and warm** → Lambda calls your handler directly (a *warm start*, a few ms of overhead).
2. **No free environment** → Lambda creates one: starts the micro-VM and runtime, runs your **init phase** (static fields, handler constructor — where you build the Spring context and SDK clients), then invokes the handler. That's a **cold start**.
3. Each environment handles **one request at a time**. Concurrency needed ≈ requests per second × average duration: 200 req/s × 0.1 s = 20 environments. A burst from 20 to 200 req/s needs ~180 new environments — 180 cold starts at once.
4. Idle environments are reclaimed after an unspecified time (often minutes), so sparse traffic means a high share of cold starts.

Important details:

- **Memory buys CPU.** Lambda allocates CPU proportional to memory: about 1 vCPU at 1,769 MB, up to 6 vCPUs at 10,240 MB. A JVM at 512 MB has a fraction of a vCPU and cold-starts far more slowly. Java functions are often *cheaper* at 1–2 GB because they finish faster.
- **The init phase is billed** for on-demand functions (since August 2025), and has a 10-second limit before Lambda retries initialisation as part of the invocation.
- **Do expensive set-up in init, once:** SDK clients, connection pools, the Spring context — stored in static or instance fields and reused by every warm invocation.

## Reducing cold starts

**1. SnapStart (no extra charge for Java).** When you publish a version, Lambda runs your init phase, snapshots the micro-VM's memory and disk, and caches it. A cold start restores the snapshot instead of initialising again.

```java
public class OrderHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse>, Resource {

    private static final ConfigurableApplicationContext ctx = SpringApplication.run(LambdaApp.class);
    private final OrderService orders = ctx.getBean(OrderService.class);

    public OrderHandler() {
        Core.getGlobalContext().register(this);            // org.crac
    }

    @Override
    public void beforeCheckpoint(org.crac.Context<? extends Resource> c) {
        // priming: run real code paths so classes are loaded and JIT-compiled into the snapshot
        for (int i = 0; i < 200; i++) orders.price(SAMPLE_ORDER);   // no side effects!
    }

    @Override
    public void afterRestore(org.crac.Context<? extends Resource> c) {
        ctx.getBean(DataSource.class).unwrap(HikariDataSource.class).getHikariPoolMXBean().softEvictConnections();
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, com.amazonaws.services.lambda.runtime.Context lambdaCtx) {
        return orders.handle(event);
    }
}
```

SnapStart rules worth knowing:

- Snapshots belong to **published versions**; invoke through a version or alias (`$LATEST` doesn't use SnapStart).
- **Uniqueness:** everything created during init is cloned into every restored environment. Don't generate IDs, random seeds or tokens in init; re-create them in `afterRestore`. `java.security.SecureRandom` is snapshot-safe on the managed runtimes, but your own `java.util.Random` instances and any IDs you cached are not.
- **Stale state:** network connections, cached credentials and timestamps from init may be stale after restore. Re-validate in `afterRestore`.
- **Priming** (calling your code in `beforeCheckpoint`, or invoking a dummy request) is what turns SnapStart from "good" into "great": the snapshot then includes loaded classes and compiled code.
- Not available together with provisioned concurrency, EFS, or ephemeral storage above 512 MB, and not for container-image functions.

**2. Provisioned concurrency.** Keep N environments initialised at all times (optionally scheduled with Application Auto Scaling). No cold starts up to N; traffic beyond N spills over to on-demand environments, which do cold-start. You pay for the provisioned capacity while it's configured, used or not.

**3. GraalVM native image.** Spring Boot AOT + native compilation, deployed on a custom runtime. Fastest start and lowest memory, but long builds, reflection/proxy configuration for some libraries, no JIT (lower peak throughput), and debugging differs. Good for small, focused functions.

**4. Do less.** Fewer dependencies, no classpath scanning of huge packages, lazy beans, the lightweight AWS CRT or URLConnection HTTP client for the SDK instead of Apache, `-XX:+TieredCompilation -XX:TieredStopAtLevel=1` (via `JAVA_TOOL_OPTIONS`) for short-lived functions, and consider a lighter framework or plain handlers for tiny functions.

The playground above lets you compare these strategies under steady, bursty and sparse traffic.

## Lambda and databases

Each environment opens its own connections, and a burst of 500 environments means 500 × pool-size connections to your database.

- Use **RDS Proxy** in front of RDS/Aurora: it pools and multiplexes connections across environments, and handles failover faster.
- Keep the **pool tiny** in Lambda (`maximumPoolSize=1` or 2 — one request per environment).
- Cap function concurrency with **reserved concurrency** so a burst can't overwhelm downstream systems.
- For DynamoDB and other AWS APIs there's no connection problem: create the SDK client once in init and reuse it.

## Worked example: a Spring Boot API with 6-second cold starts

**Symptom.** A public pricing API on Lambda (Spring Boot, Java 21, 1,024 MB) had p50 of 45 ms but p99 of 6.1 s. Traffic was spiky: quiet overnight, bursts after marketing emails.

**Step 1 — measure.** CloudWatch `Init Duration` in the REPORT lines showed 4.2–5.5 s inits, and ~3% of requests were cold during bursts. X-Ray showed the first request after init took another ~800 ms (JIT, lazy clients).

**Step 2 — quick wins.** Memory 1,024 → 2,048 MB (more CPU): init dropped to ~2.8 s and cost per request *fell* because warm requests finished faster. Switched the SDK to the CRT HTTP client and removed two unused starters.

**Step 3 — SnapStart with priming.** Enabled SnapStart on a published alias, added a CRaC `beforeCheckpoint` that ran 200 pricing calculations against an in-memory sample, and `afterRestore` that evicted pooled connections.

**Result.** Cold-start p99 fell from 6.1 s to about 0.7 s, with no provisioned-concurrency bill. For the one endpoint with a hard 300 ms p99 SLO, a small provisioned concurrency during business hours covered the base load.

**How to tell it in an interview.** "Cold starts were JVM init plus Spring context plus JIT warm-up. We gave the function more memory (CPU), trimmed dependencies, then enabled SnapStart with priming so the snapshot contained a warmed JVM, handling uniqueness and stale connections in CRaC hooks. Provisioned concurrency only where the SLO demanded it."

## Cheat sheet

- **Steady traffic → containers (ECS/Fargate, EKS); idle or spiky event work → Lambda.**
- **Lambda concurrency ≈ req/s × duration;** one request per environment.
- **Memory = CPU** in Lambda (1,769 MB ≈ 1 vCPU); Java often gets cheaper with more memory.
- **Init once:** SDK clients, Spring context and pools in static/constructor init; init is billed.
- **SnapStart:** published versions/aliases, prime in `beforeCheckpoint`, fix uniqueness and stale connections in `afterRestore`.
- **Provisioned concurrency** for strict SLOs; spillover still cold-starts.
- **Native image** for the fastest starts, at the cost of build complexity and peak throughput.
- **Databases:** RDS Proxy, tiny pools, reserved concurrency.
- **Containers:** `MaxRAMPercentage`, explicit GC, Graviton, task role, lower ALB deregistration delay + graceful shutdown.

<!-- signals -->
- Chooses compute by traffic shape, latency needs and operational cost, not habit.
- Explains Lambda's execution environment model, concurrency maths and what makes up a Java cold start.
- Knows SnapStart's mechanics and caveats (versions, priming, uniqueness, stale connections) and when provisioned concurrency or native images fit better.
- Protects databases from Lambda concurrency (RDS Proxy, reserved concurrency).
- Runs the JVM correctly in Fargate/EKS: memory and CPU sizing, graceful deregistration, IAM roles.

<!-- pitfalls -->
- Running a heavy Spring Boot app on Lambda at 512 MB and blaming Java.
- Creating SDK clients or the Spring context inside the handler method.
- Generating IDs or random seeds during init with SnapStart.
- Letting a Lambda burst open thousands of database connections.
- Default 300 s ALB deregistration delay making every deploy slow, or no graceful shutdown making it lossy.
- Static AWS access keys in environment variables instead of roles.

<!-- questions -->
### Q: What causes Java cold starts on Lambda, and how do you reduce them?
A cold start happens when Lambda must create a new execution environment: start the micro-VM and JVM, load classes, run init code (Spring context, SDK clients), then serve the first request with mostly interpreted code. Reduce it by: more memory (more CPU), fewer dependencies and lighter clients, doing init once outside the handler, SnapStart (restore a snapshot of the initialised environment; prime code paths in `beforeCheckpoint`), provisioned concurrency for strict SLOs, or a GraalVM native image. Measure with `Init Duration` and the share of cold invocations.

### Q: [Core] When would you choose Lambda over ECS/Fargate for a Java service?
Lambda for event-driven, spiky or mostly idle workloads where per-request billing and zero server management win: queue consumers, file processing, scheduled jobs, low-traffic APIs. ECS/Fargate (or EKS) for steady, latency-sensitive services where the JVM stays warm, long-lived connections matter, requests can exceed 15 minutes, or steady load makes always-on compute cheaper.

### Q: How does SnapStart work, and what can go wrong?
When a version is published, Lambda runs init, snapshots the Firecracker micro-VM (memory + disk) and caches it; new environments restore from the snapshot instead of initialising. Pitfalls: state created in init is shared by every restored environment (unique IDs, random seeds, tokens must be re-created after restore), network connections and cached credentials may be stale (re-validate in `afterRestore`), it works only for published versions/aliases, and it can't be combined with provisioned concurrency, EFS, large ephemeral storage or container images. Priming in `beforeCheckpoint` makes the snapshot include loaded classes and JIT-compiled code.

### Q: [Advanced] How do you stop Lambda from overwhelming a relational database?
Each concurrent environment holds its own connections, so bursts multiply connections. Put RDS Proxy in front to pool and multiplex connections; use a pool size of 1–2 per environment; cap concurrency with reserved concurrency (or SQS batch size and max concurrency for queue triggers); and prefer async buffering through SQS for write-heavy bursts.

### Q: How do you size memory and CPU for the JVM on Fargate?
Choose the task's vCPU and memory, then let the JVM size itself from the cgroup limits: `-XX:MaxRAMPercentage` (≈ 70–75%) for heap, leaving room for metaspace, thread stacks, direct buffers and the agent. Set the GC explicitly because small CPU counts make the JVM pick SerialGC. Watch container memory (not just heap) and GC metrics, and right-size from real usage; consider Graviton for better price-performance.

### Q: [Expert] Why might a Java Lambda be cheaper with more memory?
Lambda bills GB-seconds and allocates CPU proportionally to memory. A CPU-bound JVM function (init, JIT, serialization) at low memory runs on a fraction of a vCPU and takes much longer; doubling memory can more than halve duration, so cost per invocation stays the same or drops while latency improves. Measure with a tool like AWS Lambda Power Tuning instead of guessing.
