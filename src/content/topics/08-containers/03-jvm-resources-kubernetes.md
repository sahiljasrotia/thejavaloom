---
slug: jvm-resources-kubernetes
title: JVM Resources on Kubernetes: Requests, Limits, Throttling & Autoscaling
level: Expert
readTime: 21
tags: Kubernetes, requests, limits, CFS throttling, QoS, HPA, KEDA, ActiveProcessorCount
summary: Sizing Java pods so they start fast, stay inside their memory and don't stall on CPU quotas — requests vs limits, QoS classes and eviction, CFS throttling and the JVM, what the JVM thinks its CPU count is, and autoscaling JVM services without flapping.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "JVM resources on Kubernetes in 2 minutes",
 "cards": [
  {
   "emoji": "📏",
   "title": "Requests vs limits",
   "text": "**Request** = what the scheduler reserves for you. **Limit** = the hard ceiling. Memory over the limit → OOMKilled. CPU over the limit → throttled.",
   "tone": "info"
  },
  {
   "emoji": "🐌",
   "title": "CPU throttling",
   "text": "With a CPU limit, a burst (GC, JIT, startup) uses up your quota early in each 100 ms window, then you **freeze** until the next one.",
   "tone": "bad"
  },
  {
   "emoji": "📉",
   "title": "p99 spikes at 35% CPU",
   "text": "Average CPU looks low, but throttled periods cause latency spikes. Check `container_cpu_cfs_throttled_periods_total`.",
   "punch": "Low average CPU ≠ no throttling.",
   "tone": "warn"
  },
  {
   "emoji": "🔢",
   "title": "What the JVM thinks it has",
   "text": "The JVM sizes GC threads and pools from the CPU limit. With a tiny limit it may pick SerialGC. Set the GC explicitly, or `-XX:ActiveProcessorCount`.",
   "tone": "info"
  },
  {
   "emoji": "💾",
   "title": "Memory: request = limit",
   "text": "Set memory request = limit for predictable behaviour, and heap at about 75% of it. Many teams skip CPU limits and keep CPU requests.",
   "tone": "ok"
  },
  {
   "emoji": "📈",
   "title": "Autoscaling JVMs",
   "text": "Startup CPU spikes can trigger the HPA wrongly. Use a stabilisation window, scale on request rate or latency, and use startup probes.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "A service at 35% average CPU has p99 latency spikes. What should you check first?",
  "options": [
   "Heap size",
   "Network policy",
   "CFS throttling caused by the CPU limit",
   "DNS"
  ],
  "answer": 2,
  "why": "Short bursts hit the quota and the container pauses until the next period. Raise or remove the CPU limit, or tune GC threads."
 }
}
```

## Start here: the mental model

**In one sentence:** a **request** is what Kubernetes *reserves* for your pod when it decides where to put it, a **limit** is the *ceiling* the kernel enforces while it runs — and the JVM, which bursts CPU at start-up and during GC, behaves very differently depending on where you put those two numbers.

**An analogy: a shared office kitchen.**

- The **request** is the seat booked for you. The scheduler only places you in a kitchen with enough free *booked* seats; it never looks at how much people actually cook.
- The **CPU limit** is a timer on your hob: within every 100 ms you may cook for at most "limit × 100 ms". Use it up early — say, four burners at once during a big batch (garbage collection) — and your hob switches off until the next 100 ms starts. That's **CPU throttling**: you weren't out of CPU on the machine, you were out of *quota*.
- The **memory limit** is the size of your fridge. Overfill it and the kernel doesn't ask nicely: the container is **OOMKilled** on the spot (exit code 137).
- **Autoscaling** adds or removes cooks based on how busy they look relative to their booked seats — so a wrong request makes the autoscaler wrong too.

**Why Java is special:** the JVM needs lots of CPU for its first 30–60 seconds (class loading, Spring context, JIT compilation), runs parallel GC threads in bursts, and sizes its thread pools and heap from what the container tells it. Tight CPU limits make start-up slow enough for probes to kill the pod, and quota bursts show up as mysterious p99 spikes.

## Key terms

| Term | Plain meaning |
|---|---|
| CPU / memory request | Reserved capacity used for scheduling, and CPU's relative share under contention |
| CPU limit | CFS quota: max CPU time per 100 ms period; exceeding it means throttling |
| Memory limit | Hard cap; exceeding it gets the container OOMKilled (exit 137) |
| CFS throttling | The kernel pausing a container's threads until the next quota period |
| QoS class | Guaranteed / Burstable / BestEffort — decides eviction order under node pressure |
| `ActiveProcessorCount` | JVM flag overriding the number of CPUs the JVM believes it has |
| HPA | Horizontal Pod Autoscaler: scales replicas to keep a metric near a target |
| Target utilisation | HPA's CPU target, as a percentage of the CPU *request* |
| Stabilisation window | How long HPA waits before scaling down (default 5 min) |
| VPA | Vertical Pod Autoscaler: recommends or sets requests from observed usage |
| KEDA | Event-driven autoscaling on queue length, Kafka lag, etc. (can scale to zero) |
| Topology spread | Rules that spread replicas across nodes and zones |

## Requests vs limits

| | CPU | Memory |
|---|---|---|
| **Request** | Scheduling + guaranteed share when the node is busy | Scheduling + eviction priority |
| **Limit** | Throttling (CFS quota) — the app slows down | OOMKill — the container dies |
| Over the request, under the limit | Uses idle node CPU for free (bursting) | Allowed, but first to be evicted under node memory pressure |
| Common senior advice | Set a request; set a generous limit or none for latency-critical JVMs | Set request = limit; size heap at ~70–75% of it |

```diagram
{
 "type": "tree",
 "title": "QoS classes and who gets evicted first",
 "root": {
  "label": "Node under memory pressure",
  "sub": "kubelet evicts pods to protect the node",
  "children": [
   { "label": "BestEffort", "sub": "no requests or limits · evicted first", "tone": "bad", "detail": "No reservation at all. Fine for throwaway jobs, never for a service." },
   { "label": "Burstable", "sub": "requests < limits, or only some set · evicted next", "tone": "warn", "detail": "Pods using the most memory *above their request* go first. A JVM whose heap grows well past its memory request is a prime candidate." },
   { "label": "Guaranteed", "sub": "requests = limits for every container, CPU and memory · evicted last", "tone": "ok", "detail": "Most predictable. For JVM services, at least set memory request = limit; many teams still leave CPU limit off or higher than the request, which makes the pod Burstable but avoids throttling." }
  ]
 }
}
```

## CPU limits and throttling

The CPU limit becomes a CFS quota per 100 ms period. A limit of 1 CPU = 100 ms of CPU time per 100 ms of wall time, **summed across all threads**. A JVM on a 16-core node can burn that in 25 ms with four busy threads — a parallel GC, JIT compiler threads and a few request threads — and is then frozen for the remaining 75 ms.

```diagram
{
 "type": "segments",
 "title": "One 100 ms CFS period for a JVM doing a GC burst",
 "unit": "ms",
 "variants": [
  {
   "label": "limit: 1 CPU",
   "note": "4 threads run in parallel and exhaust the 100 ms quota after 25 ms. Every request in flight waits up to 75 ms: a p99 spike with no CPU shortage on the node.",
   "segments": [
    { "label": "running (4 threads)", "size": 25, "color": "#6db33f", "detail": "4 threads × 25 ms = the whole 100 ms quota." },
    { "label": "throttled", "size": 75, "color": "#e5484d", "detail": "All threads paused until the next period. Visible as `container_cpu_cfs_throttled_periods_total` rising." }
   ]
  },
  {
   "label": "limit: 2 CPUs",
   "note": "Twice the quota: the burst runs for 50 ms, then 50 ms of throttling. Better, still spiky.",
   "segments": [
    { "label": "running (4 threads)", "size": 50, "color": "#6db33f", "detail": "4 threads × 50 ms = 200 ms quota." },
    { "label": "throttled", "size": 50, "color": "#e5484d", "detail": "Paused for the rest of the period." }
   ]
  },
  {
   "label": "no limit (request 1)",
   "note": "No quota: the burst finishes and requests carry on. Under contention, the request still guarantees a fair share.",
   "segments": [
    { "label": "running (4 threads)", "size": 100, "color": "#6db33f", "detail": "Bursts on idle node CPU. The request (1 CPU) still guarantees its share when the node is busy." }
   ]
  }
 ]
}
```

What to do about it:

- **Measure it:** alert on throttled periods ratio (`container_cpu_cfs_throttled_periods_total / container_cpu_cfs_periods_total`), not just average CPU. A pod at 30% average CPU can be throttled in half of its periods.
- **Latency-critical JVM services:** set CPU requests to real steady-state usage and either no CPU limit or a limit at 2–4× the request. Protect the node with requests, priority classes and namespace quotas instead.
- **If you must have tight limits** (multi-tenant clusters), size the JVM to the limit: fewer GC threads, a smaller common pool, and expect slower start-up.

## What the JVM thinks its CPU count is

`Runtime.availableProcessors()` drives GC thread counts, JIT compiler threads, the common ForkJoin pool (parallel streams, `CompletableFuture` defaults) and many libraries' pool sizes (Netty event loops, Reactor schedulers).

- **With a CPU limit:** the JVM uses the limit, rounded up (limit 1.5 → 2).
- **Without a limit:** recent JDKs (19+, and recent 11/17 updates) **ignore CPU shares**, so the JVM sees **every core on the node** — 16, 32, 64 — and sizes everything for that, while your request might be 1 CPU.
- **Fix:** set `-XX:ActiveProcessorCount` to roughly your CPU request (or limit), e.g. via `JAVA_TOOL_OPTIONS`, so pools match the CPU you actually get. Check it in the start-up log or with `jcmd <pid> VM.info`.

## Start-up, probes and CPU

A Spring Boot service needs a burst of CPU to start: a typical service burns 10–20 CPU-seconds before it's ready. Divide by the CPU it can get:

| CPU available | Start-up (≈ 18 CPU-s) | With liveness killing after ~30 s |
|---|---|---|
| limit 0.5 | ~36 s | killed mid-start-up → CrashLoopBackOff |
| limit 1 | ~18 s | fine |
| limit 2 / no limit | ~5–9 s | fine |

- **Use a startup probe** (`failureThreshold × periodSeconds` comfortably above the slowest start-up) instead of a long `initialDelaySeconds` on liveness.
- **Don't starve start-up:** a generous or absent CPU limit lets the JVM burst while starting, while the request reflects steady state. In-place pod resize (beta since Kubernetes 1.33) also allows giving more CPU only during start-up.
- **Faster start-up** (CDS, AOT cache, CRaC, native image) is covered in the Docker lesson.

The playground above combines all of this: set requests, limits, the startup probe and `ActiveProcessorCount`, then drive traffic and the HPA.

## Autoscaling JVM services

**HPA on CPU** computes `desired = ceil(current × currentUtilisation / target)`, where utilisation is **relative to the CPU request**, averaged over ready pods, with a 10% tolerance band. Consequences for Java:

- **The request defines the meaning of "70%".** A request of 0.25 CPU makes a normally busy pod look 300% utilised: the HPA scales to its maximum. A request of 4 makes it look idle and it never scales. Set requests from real usage first (VPA in recommendation mode helps).
- **JIT warm-up looks like load.** For their first minute, new pods burn extra CPU compiling; if the HPA counts it, it adds more pods, which also warm up — overshoot. Kubernetes ignores not-ready pods and early CPU samples by default; readiness that waits for warm-up and a scale-up `behavior` policy help.
- **Scale down slowly** (default 5-minute stabilisation) and **up quickly but in bounded steps** (`behavior.scaleUp.policies`).
- **CPU is often the wrong signal.** For I/O-bound services scale on requests per second, latency or concurrency (Prometheus Adapter custom metrics). For consumers scale on queue depth or Kafka lag with **KEDA** — it can also scale to zero.
- **Don't run VPA in auto mode on CPU together with HPA on CPU** — they fight. Use VPA recommendations to set requests, HPA for replicas.

## Scheduling and bin-packing

- The scheduler places pods by **requests**. Requests far above real usage waste nodes; far below cause noisy neighbours and evictions.
- **Spread replicas:** `topologySpreadConstraints` across zones and nodes (or pod anti-affinity), so one node or zone failure can't take most replicas.
- **Priority classes** decide who is pre-empted when the cluster is full; give user-facing services higher priority than batch.
- **Node autoscaling** (Cluster Autoscaler, Karpenter) adds nodes when pods are Pending; JVM pods that request too much CPU or memory can't be placed, and the cluster grows instead.

## Worked example: p99 spikes at 35% CPU

**Symptom.** A Spring Boot pricing service had p99 latency spiking from 40 ms to 250–400 ms every few seconds, while dashboards showed 35% average CPU. Adding replicas barely helped. After a node-type change, pods also started crash-looping during deploys.

**Step 1 — throttling.** The pods had `requests.cpu: 1, limits.cpu: 1` on 32-core nodes. `container_cpu_cfs_throttled_periods_total` showed throttling in 45% of periods. G1's parallel GC phases and the JIT used the 100 ms quota in a few milliseconds, freezing request threads for the rest of the period.

**Step 2 — the JVM's view.** On the new nodes someone had removed the CPU limit "to fix throttling" in one environment: the JVM then saw 32 CPUs, started 23 parallel GC threads and a 31-thread common pool, and memory use grew past the limit → OOMKills during start-up.

**Step 3 — crash loops.** The other environment kept the 1-CPU limit with a slower node type: start-up took 34 s, and the liveness probe killed pods at 30 s.

**Step 4 — fix.**

1. `requests.cpu: 1`, `limits.cpu: 3`, memory request = limit = 1.5 Gi.
2. `JAVA_TOOL_OPTIONS=-XX:ActiveProcessorCount=2 -XX:MaxRAMPercentage=72`.
3. A startup probe allowing 90 s; liveness only after start-up.
4. HPA on CPU at 65% of the (now realistic) request, with a 5-minute scale-down window.

**Result.** p99 back to ~45 ms, throttled periods under 2%, start-up ~10 s, and fewer replicas than before.

**How to tell it in an interview.** "Average CPU hid CFS throttling: GC bursts exhausted a 1-CPU quota and froze request threads. We raised the limit above the request, pinned the JVM's processor count to the request so pools didn't size for 32 cores, added a startup probe for slow starts, and only then tuned the HPA, because its target is relative to the request."

## Cheat sheet

- **Requests = scheduling and fair share; limits = throttling (CPU) or OOMKill (memory).**
- **Memory:** request = limit, heap ~70–75% of it (see the JVM container memory budget).
- **CPU:** request = steady-state usage; no limit or a generous one for latency-critical JVMs; alert on throttled-period ratio.
- **`-XX:ActiveProcessorCount`** ≈ CPU request when there's no limit (the JVM otherwise sees every node core).
- **Startup probe** sized for the slowest start; don't starve start-up of CPU.
- **HPA:** utilisation is relative to the request; account for JIT warm-up; slow scale-down; consider RPS/latency metrics or KEDA for queues.
- **Spread replicas** across nodes and zones; priority classes for critical services.

<!-- signals -->
- Explains requests vs limits for CPU and memory separately, and QoS/eviction consequences.
- Diagnoses CFS throttling with the right metrics and knows why JVMs are especially exposed.
- Knows how the JVM derives its CPU count in containers and sets `ActiveProcessorCount` deliberately.
- Designs probes and CPU settings around JVM start-up.
- Configures autoscaling with realistic requests, warm-up and the right metric (CPU, RPS, lag via KEDA).

<!-- pitfalls -->
- CPU limit = request = 1 on a JVM service and wondering about p99 spikes at low average CPU.
- Removing CPU limits without setting `ActiveProcessorCount`, so the JVM sizes itself for the whole node.
- Liveness probes that kill slow-starting JVMs (no startup probe).
- HPA targets with unrealistic requests (always max or never scales).
- VPA (auto) and HPA both acting on CPU.
- Memory limit below heap + non-heap, or memory requests far below real usage (evictions).

<!-- questions -->
### Q: What's the difference between CPU requests and limits, and what happens when each is exceeded?
The request is used by the scheduler to place the pod and, under contention, guarantees the container a proportional share of CPU; using more than the request is allowed when the node has idle CPU. The limit is enforced as a CFS quota per 100 ms period: once the container's threads have used it up, they are throttled (paused) until the next period. Exceeding a memory limit, in contrast, gets the container OOMKilled.

### Q: [Core] What are Kubernetes QoS classes?
Guaranteed (every container has requests equal to limits for CPU and memory), Burstable (some requests or limits set, but not equal), and BestEffort (none set). Under node memory pressure the kubelet evicts BestEffort first, then Burstable pods using the most memory above their requests, and Guaranteed last.

### Q: Why can a JVM service show latency spikes at low average CPU on Kubernetes?
CFS throttling: the CPU limit is a quota per 100 ms summed across all threads, and the JVM runs many threads in bursts (parallel GC, JIT, request threads). A burst can exhaust the quota in a few milliseconds and freeze the whole container for the rest of the period, adding up to tens of milliseconds to any in-flight request while average CPU looks low. Confirm with the throttled-periods metrics; fix with higher or no CPU limits, fewer JVM threads, or more CPU.

### Q: [Advanced] How does the JVM decide how many CPUs it has in a container, and why does it matter?
It reads the cgroup CPU limit (quota/period, rounded up); recent JDKs ignore CPU shares, so with no limit it sees all the node's cores. That number sizes GC threads, JIT compiler threads, the common ForkJoin pool and many library pools. Without a limit on a large node, a pod requesting 1 CPU can start dozens of threads and use extra memory. Set `-XX:ActiveProcessorCount` to match the CPU you actually get.

### Q: How would you autoscale a Spring Boot service on Kubernetes?
Start by setting realistic requests (VPA recommendations, load tests), since HPA CPU utilisation is relative to the request. Use HPA on CPU only if the service is CPU-bound; otherwise scale on RPS, latency or concurrency via custom metrics, and use KEDA for queue/Kafka-lag driven consumers. Account for JVM start-up and JIT warm-up (readiness, startup probes, scale-up policies), keep a scale-down stabilisation window, set min replicas for availability, and don't combine VPA auto mode with HPA on CPU.

### Q: [Expert] Should JVM services have CPU limits?
It's a trade-off. Limits give predictable isolation in multi-tenant clusters but cause throttling, which hurts JVMs because of bursty GC and JIT threads and slow start-up. Many teams set accurate CPU requests (for scheduling and fair share under contention) and no limit or a generous one (2–4× request) for latency-critical services, while pinning the JVM's view with `ActiveProcessorCount`, and rely on namespace quotas and priority classes for protection. Memory is different: always set a memory limit, equal to the request.
