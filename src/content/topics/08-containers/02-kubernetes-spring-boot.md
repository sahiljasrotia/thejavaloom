---
slug: kubernetes-spring-boot
title: Kubernetes for Spring Boot: Rollouts, Disruptions & Config
level: Advanced
readTime: 21
tags: Kubernetes, Deployment, rolling update, PodDisruptionBudget, ConfigMap, Secret, Gateway API
summary: Running Spring Boot on Kubernetes without dropped requests — the pod lifecycle, how rolling updates really pace themselves (maxSurge, maxUnavailable, readiness), the termination race, PodDisruptionBudgets during node drains, and configuration and secrets done properly.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Kubernetes for Spring Boot in 2 minutes",
 "cards": [
  {
   "emoji": "🔄",
   "title": "Rolling updates",
   "text": "New pods start, old pods stop, a few at a time. `maxSurge` = extra pods allowed; `maxUnavailable` = how many may be down.",
   "tone": "info"
  },
  {
   "emoji": "🚦",
   "title": "Readiness gates the rollout",
   "text": "A new pod gets traffic only when its **readiness** probe passes. A wrong probe means traffic hits Spring before it's started.",
   "punch": "Readiness = “send me traffic now”.",
   "tone": "ok"
  },
  {
   "emoji": "🏁",
   "title": "The termination race",
   "text": "On delete, the pod gets SIGTERM **while** load balancers are still sending it traffic for a few seconds. Those requests get 502s.",
   "tone": "bad"
  },
  {
   "emoji": "😴",
   "title": "The fix",
   "text": "A `preStop` sleep (5–10 s) so endpoints update first, then Spring's **graceful shutdown** finishes in-flight requests. Keep the total under `terminationGracePeriodSeconds`.",
   "tone": "ok"
  },
  {
   "emoji": "🧯",
   "title": "PodDisruptionBudgets",
   "text": "Node drains (upgrades) evict pods. A PDB like `minAvailable: 2` stops Kubernetes taking too many down at once.",
   "tone": "info"
  },
  {
   "emoji": "🔐",
   "title": "Config and secrets",
   "text": "ConfigMaps for config, Secrets (or an external secrets manager) for passwords. Mount them; don't bake them into the image.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "Every deploy causes a burst of 502 errors for a few seconds. Most likely fix?",
  "options": [
   "Increase replicas",
   "Add a preStop sleep and enable graceful shutdown",
   "Disable readiness probes",
   "Use a Recreate strategy"
  ],
  "answer": 1,
  "why": "The pod stopped while still receiving traffic. Sleep until endpoints update, then drain in-flight requests."
 }
}
```

## Start here: the mental model

**In one sentence:** Kubernetes is a control loop that keeps making reality match what you declared — "4 replicas of version 2, each with 1 CPU" — and almost every production problem comes from what happens *in between*: while pods start, while they stop, and while nodes are drained underneath them.

**An analogy: a restaurant changing shifts.**

- The **Deployment** is the manager's staffing plan: "always 4 waiters on the floor".
- A **rolling update** swaps old waiters for new ones a few at a time. `maxSurge` is how many extra waiters may be on the floor during the swap; `maxUnavailable` is how many may be missing.
- **Readiness** is the new waiter saying "I've learned the menu, send me tables". Until then, no customers are seated with them.
- **Termination** is a waiter going home: the host must stop seating customers at their tables *before* they leave, and they must finish serving the tables they have. Get the order wrong and customers are abandoned mid-meal (dropped requests).
- A **node drain** is the building closing a room for repairs; a **PodDisruptionBudget** is the rule "never close a room if it would leave fewer than 3 waiters working".

**The goal for a senior engineer:** deploys, node upgrades and autoscaling happen many times a day — none of them should produce a single 5xx.

## Key terms

| Term | Plain meaning |
|---|---|
| Pod | One or more containers scheduled together; the unit Kubernetes runs |
| Deployment / ReplicaSet | Declares N identical pods; each rollout creates a new ReplicaSet |
| Service / EndpointSlice | Stable virtual IP and the list of *ready* pod IPs behind it |
| Ingress / Gateway API | HTTP routing from outside the cluster to Services |
| `maxSurge` / `maxUnavailable` | How far a rollout may go above / below the desired replica count |
| `minReadySeconds` | How long a new pod must stay ready before it counts as available |
| `progressDeadlineSeconds` | How long a rollout may make no progress before it's marked failed |
| `preStop` hook | Runs before SIGTERM; used to wait while endpoints are updated |
| `terminationGracePeriodSeconds` | Total time for preStop + shutdown before SIGKILL (default 30 s) |
| PodDisruptionBudget (PDB) | Limits how many pods voluntary disruptions (drains) may take down at once |
| ConfigMap / Secret | Configuration and sensitive values injected as env vars or files |
| StatefulSet / Job / CronJob | Stable-identity pods; run-to-completion work; scheduled work |

## The pod lifecycle

```diagram
{
 "type": "states",
 "title": "A Spring Boot pod's life",
 "width": 700,
 "height": 290,
 "start": "pending",
 "states": [
  { "id": "pending", "label": "Pending", "x": 90, "y": 60, "detail": "Accepted, waiting for a node with enough *requested* CPU and memory, then pulling the image. Stuck here = unschedulable (requests too big) or image pull problems." },
  { "id": "starting", "label": "Running, not ready", "x": 330, "y": 60, "tone": "warn", "detail": "Containers started; the startup probe protects slow JVM start-up, then the readiness probe decides when to receive traffic. Not in the Service's endpoints yet." },
  { "id": "ready", "label": "Ready", "x": 590, "y": 60, "tone": "ok", "detail": "Readiness passes: the pod's IP is added to the EndpointSlice and starts getting requests." },
  { "id": "terminating", "label": "Terminating", "x": 590, "y": 230, "tone": "warn", "detail": "Deleted (rollout, scale-down, drain). Removal from endpoints and preStop/SIGTERM start at the same time — the termination race." },
  { "id": "crash", "label": "CrashLoopBackOff", "x": 330, "y": 230, "tone": "bad", "detail": "The container keeps exiting (bad config, failed liveness probe, OOMKilled). Restarts back off up to 5 minutes." },
  { "id": "gone", "label": "Gone", "x": 90, "y": 230, "detail": "Exited and removed. Exit 143 = clean SIGTERM; 137 = SIGKILL (grace period exceeded or OOMKilled)." }
 ],
 "transitions": [
  { "from": "pending", "to": "starting", "label": "scheduled + pulled", "detail": "The scheduler only looks at **requests**, never actual usage." },
  { "from": "starting", "to": "ready", "label": "readiness passes", "detail": "With `minReadySeconds`, it must stay ready that long before the rollout counts it as available." },
  { "from": "starting", "to": "crash", "label": "exits / liveness fails", "detail": "Often a liveness probe that's too aggressive for JVM start-up. Use a startup probe." },
  { "from": "crash", "to": "starting", "label": "back-off restart", "bend": -40, "detail": "10 s, 20 s, 40 s … up to 5 min between restarts." },
  { "from": "ready", "to": "starting", "label": "readiness fails", "bend": -40, "detail": "Temporarily removed from endpoints (e.g. overloaded or a required dependency is down). Not restarted." },
  { "from": "ready", "to": "terminating", "label": "pod deleted", "detail": "Rollout, scale-down, eviction, or `kubectl delete`." },
  { "from": "terminating", "to": "gone", "label": "exits or SIGKILL", "detail": "Exits after graceful shutdown, or is killed when `terminationGracePeriodSeconds` runs out." }
 ]
}
```

Probe design (what each probe should check, and why the database belongs in neither liveness nor usually readiness) is covered in the *Observability* lesson's probe playground. The short version for Spring Boot: `/actuator/health/liveness` for liveness, `/actuator/health/readiness` for readiness (both enabled automatically on Kubernetes), and a **startup probe** with a generous `failureThreshold` so slow JVM start-up isn't mistaken for a hang.

## How a rolling update paces itself

```diagram
{
 "type": "flow",
 "title": "Rolling 4 replicas from v1 to v2",
 "logNote": "replicas: 4. Pods count as available once ready (plus minReadySeconds).",
 "nodes": [
  {
   "id": "start",
   "label": "4 × v1 ready",
   "detail": "Desired state changes to v2 (new image tag)."
  },
  {
   "id": "budget",
   "label": "maxSurge / maxUnavailable?",
   "kind": "decision",
   "detail": "Percentages round: surge rounds up, unavailable rounds down. 25% of 4 = 1 and 1."
  },
  {
   "id": "surge",
   "label": "Create v2 pods up to 4 + maxSurge",
   "detail": "New ReplicaSet scaled up; old one untouched until new pods are available."
  },
  {
   "id": "down",
   "label": "Delete v1 pods down to 4 − maxUnavailable",
   "detail": "Old pods are removed immediately, before new ones are ready."
  },
  {
   "id": "wait",
   "label": "Wait until new pods are ready + minReadySeconds",
   "kind": "decision",
   "detail": "This is what makes readiness and start-up time matter: a rollout is only as fast as pods become available."
  },
  {
   "id": "loop",
   "label": "Repeat until 4 × v2 available",
   "kind": "ok",
   "detail": "`kubectl rollout status` follows this; `kubectl rollout undo` goes back to the previous ReplicaSet."
  },
  {
   "id": "stall",
   "label": "Rollout stalls → progressDeadline exceeded",
   "kind": "bad",
   "detail": "New pods never become ready (crash loop, failing readiness). Old pods keep serving if maxUnavailable allowed few to go; alert on `ProgressDeadlineExceeded` and roll back."
  }
 ],
 "variants": [
  {
   "label": "maxSurge 1, maxUnavailable 0",
   "path": [
    "start",
    "budget",
    "surge",
    "wait",
    "loop"
   ],
   "answers": {
    "budget": "1 / 0",
    "wait": "yes"
   },
   "tone": "ok",
   "note": "Never below 4 available. Needs room for one extra pod. The safe default for latency-sensitive services.",
   "logs": [
    "4 × v1 ready · capacity 4/4",
    "// surge 1 → up to 5 pods; unavailable 0 → never fewer than 4 available",
    "+ v2-a created (5 pods: 4 v1 ready, 1 v2 starting)",
    "v2-a ready → − v1-a terminating · capacity stays 4/4",
    "… repeated 3 more times → 4 × v2 · rollout complete, capacity never dropped"
   ]
  },
  {
   "label": "maxSurge 0, maxUnavailable 1",
   "path": [
    "start",
    "budget",
    "down",
    "wait",
    "loop"
   ],
   "answers": {
    "budget": "0 / 1",
    "wait": "yes"
   },
   "tone": "warn",
   "note": "No extra pods (fits a full cluster), but runs at 3/4 capacity during the whole rollout.",
   "logs": [
    "4 × v1 ready · capacity 4/4",
    "// surge 0 → never more than 4 pods; unavailable 1 → may drop to 3",
    "− v1-a terminating → + v2-a created · capacity 3/4",
    "v2-a ready → next v1 pod replaced · capacity 3/4 the whole time",
    "… 4 × v2 · rollout complete, 25% less capacity for its duration"
   ]
  },
  {
   "label": "new version never becomes ready",
   "path": [
    "start",
    "budget",
    "surge",
    "wait",
    "stall"
   ],
   "answers": {
    "budget": "1 / 0",
    "wait": "no — readiness fails"
   },
   "tone": "bad",
   "note": "With maxUnavailable 0 the old pods keep serving; the rollout just stops. With a high maxUnavailable, a bad version can take capacity down.",
   "logs": [
    "4 × v1 ready · capacity 4/4",
    "// surge 1, unavailable 0 → create a new pod first; delete an old one only after a new one is available",
    "+ v2-a created",
    "v2-a: Readiness probe failed: HTTP probe failed with statuscode: 503\n// e.g. missing config property, the context never refreshes",
    "v2-a not ready after 600 s\nDeployment \"orders\" exceeded its progress deadline (ProgressDeadlineExceeded)\n// 4 × v1 still serving — roll back with kubectl rollout undo"
   ]
  }
 ]
}
```

Things that surprise people:

- **Rollouts are paced by readiness.** A pod that is "ready" before Spring has warmed up (JIT, caches, connection pools) takes full traffic cold. Use readiness that reflects real readiness, `minReadySeconds`, or warm-up on start.
- **`maxUnavailable` is about *your* rollout; PDBs are about *other* disruptions.** A rollout does not consult the PDB.
- **Every rollout restarts every pod.** Graceful shutdown on every pod, every deploy, is not optional.
- **Canary and blue/green** (Argo Rollouts, Flagger) add traffic-based steps and automated analysis on top — see the *Spring Cloud & platform* lesson's deployment playground.

## The termination race (and the fix)

When a pod is deleted, Kubernetes does two things **at the same time**: the endpoints controller removes the pod from the Service's EndpointSlices (and kube-proxy, ingress controllers and service meshes then update their routing, each with its own delay), and the kubelet runs the `preStop` hook and then sends SIGTERM. If the app stops accepting connections before every router has caught up, requests still being routed to it fail with connection refused or 502/503.

The fix, as a configuration:

```yaml
spec:
  terminationGracePeriodSeconds: 45          # must cover preStop + Spring's shutdown timeout
  containers:
    - name: app
      lifecycle:
        preStop:
          sleep:                             # native sleep action (Kubernetes 1.30+); older: exec ["sh","-c","sleep 10"]
            seconds: 10                      # let endpoint removal propagate before SIGTERM
      readinessProbe:
        httpGet: { path: /actuator/health/readiness, port: 8080 }
```

```yaml
# application.yaml
server:
  shutdown: graceful                         # default since Spring Boot 3.4
spring:
  lifecycle:
    timeout-per-shutdown-phase: 25s
```

The sequence and timings are animated in the *Performance tuning* lesson's "Pod shutdown during a rolling deploy" diagram; the playground above lets you run full rollouts and node drains with and without each piece.

## Node drains and PodDisruptionBudgets

Node upgrades, autoscaler scale-downs and Spot interruptions **evict** pods. A PDB tells the eviction API how much disruption your service tolerates:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: orders }
spec:
  minAvailable: 3            # or maxUnavailable: 1
  selector:
    matchLabels: { app: orders }
```

- `kubectl drain` (and managed node upgrades, Karpenter, the cluster autoscaler) use the eviction API, which **refuses** an eviction that would violate the PDB and retries later.
- Without a PDB, a drain can evict all replicas on a node at once — and if your scheduler packed 3 of 4 replicas onto one node, that's an outage.
- **Spread replicas** across nodes and zones with `topologySpreadConstraints` so one node or zone failure can't take most of them.
- PDBs don't protect against **involuntary** disruptions (node crash, OOMKill) or `kubectl delete`, and a PDB that allows zero disruptions (`minAvailable` = replicas) blocks node upgrades forever.

## Configuration and secrets

- **Environment variables or files from ConfigMaps/Secrets**, read through Spring's normal property sources: `SPRING_DATASOURCE_URL`, or `spring.config.import=configtree:/etc/config/` for mounted files (one file per property).
- **Secrets are base64-encoded, not encrypted**, unless the cluster encrypts etcd at rest. Restrict them with RBAC, and prefer an external store (AWS Secrets Manager, Vault) synced with the External Secrets Operator or the Secrets Store CSI driver.
- **Changing a ConfigMap doesn't restart pods.** Env vars are read once at start; mounted files update eventually but Spring won't re-read them. Roll the Deployment on config change (a checksum annotation in the pod template, as Helm charts do) rather than relying on refresh.
- **One image, many environments:** environment differences live in ConfigMaps/Secrets and Helm values or Kustomize overlays, never in the image.
- **Spring Cloud Kubernetes** can read ConfigMaps via the API and do discovery, but most teams don't need it: Kubernetes Services already do discovery and load balancing.

## Worked example: 502s on every deploy

**Symptom.** Each deploy of the checkout service produced a burst of ~40 HTTP 502s at the ingress, and a node upgrade the week before had caused 3 minutes of total outage.

**Step 1 — the 502s.** Ingress logs showed the 502s went to pods that had received SIGTERM up to ~2 s earlier. The app had `server.shutdown=graceful`, but no `preStop`: Tomcat stopped accepting new connections the moment SIGTERM arrived, while the ingress controller was still routing to the pod for another 1–3 s.

**Step 2 — the outage.** All 4 replicas had been scheduled onto 2 nodes (3 + 1) and there was no PDB. The node upgrade drained the node with 3 replicas in one go; the last pod couldn't handle the load and its readiness started failing.

**Step 3 — fix.**

1. `preStop` sleep of 10 s, `terminationGracePeriodSeconds: 45`, `timeout-per-shutdown-phase: 25s`.
2. Rolling update with `maxSurge: 1, maxUnavailable: 0` and `minReadySeconds: 10`.
3. `PodDisruptionBudget` with `maxUnavailable: 1`, and `topologySpreadConstraints` across zones and nodes.

**Result.** Zero 5xx during the next 50 deploys and two cluster upgrades.

**How to tell it in an interview.** "Endpoint removal and SIGTERM happen in parallel, so the app stopped accepting while routers still sent traffic — a preStop sleep fixed that. The outage was a drain evicting most replicas at once; a PDB plus topology spread made node upgrades safe."

## Cheat sheet

- **Rollouts are paced by readiness:** `maxSurge: 1, maxUnavailable: 0` + `minReadySeconds` for latency-sensitive services.
- **Alert on `ProgressDeadlineExceeded`;** `kubectl rollout undo` to roll back.
- **Termination race:** endpoints removal ∥ preStop+SIGTERM → `preStop` sleep 5–10 s; grace period > preStop + shutdown timeout.
- **`server.shutdown=graceful`** (default since Boot 3.4) + `timeout-per-shutdown-phase`.
- **Startup probe for slow JVMs;** liveness never checks dependencies.
- **PDB + topology spread** so drains and zone failures can't take most replicas; don't set a PDB that allows zero disruptions.
- **Config:** env/files from ConfigMaps and Secrets, external secret stores, roll pods on config change; one image for all environments.

<!-- signals -->
- Explains rollout mechanics precisely (surge/unavailable rounding, readiness gating, progress deadline) and picks settings deliberately.
- Knows the termination race and fixes it with preStop, grace periods and Spring's graceful shutdown.
- Separates rollouts from voluntary disruptions and uses PDBs and topology spread correctly.
- Treats configuration and secrets as deploy-time inputs, with an external secret store and rollouts on change.
- Measures success as zero errors during deploys, drains and scaling.

<!-- pitfalls -->
- No `preStop` delay, so every deploy drops a burst of requests.
- `terminationGracePeriodSeconds` shorter than preStop + shutdown, ending in SIGKILL.
- Liveness probes that fail during slow start-up or when a dependency is down (restart storms).
- No PDB, or a PDB with `minAvailable` equal to replicas that blocks node upgrades.
- Expecting a ConfigMap change to reconfigure running pods.
- Treating Kubernetes Secrets as encrypted.

<!-- questions -->
### Q: How do maxSurge and maxUnavailable control a rolling update?
`maxSurge` is how many pods above the desired count may exist during the rollout (percentages round up); `maxUnavailable` is how many below the desired count may be unavailable (percentages round down). The controller creates new pods up to the surge, deletes old pods down to the unavailable floor, and proceeds only as new pods become available (ready for `minReadySeconds`). `maxSurge: 1, maxUnavailable: 0` keeps full capacity at the cost of one extra pod; `0/1` fits a full cluster but runs at reduced capacity. If new pods never become ready, the rollout stalls and is marked failed after `progressDeadlineSeconds`.

### Q: [Core] Why might a Spring Boot service drop requests during a deploy, and how do you fix it?
When a pod is deleted, removal from Service endpoints (and from every proxy's routing) happens in parallel with preStop and SIGTERM. If the app stops accepting connections immediately, routers that haven't caught up still send requests to it. Fix: a `preStop` sleep of 5–10 s so routing updates first, Spring's graceful shutdown to finish in-flight requests, and `terminationGracePeriodSeconds` longer than preStop plus the shutdown timeout so it isn't SIGKILLed.

### Q: What is a PodDisruptionBudget and what doesn't it protect against?
A PDB limits how many pods of a set may be down due to voluntary disruptions — evictions through the eviction API, used by `kubectl drain`, node upgrades and autoscalers — via `minAvailable` or `maxUnavailable`. Evictions that would violate it are refused and retried. It doesn't cover involuntary disruptions (node failure, OOMKill), direct deletes, or the Deployment's own rolling update (that's governed by `maxUnavailable`). Combine with topology spread so replicas aren't concentrated on one node or zone.

### Q: [Advanced] How should a Spring Boot app get configuration and secrets on Kubernetes?
Build one image and inject environment-specific values from ConfigMaps and Secrets as environment variables or mounted files (`spring.config.import=configtree:`), managed with Helm or Kustomize. Remember Secrets are only base64-encoded: enable etcd encryption, restrict RBAC, and prefer an external secret manager synced by External Secrets Operator or the CSI driver. Since running pods don't pick up changes reliably, trigger a rollout on config change (checksum annotation) rather than live refresh.

### Q: What's the difference between liveness, readiness and startup probes?
Startup: runs first and holds off the others until the app has started — protects slow JVM start-up. Readiness: decides whether the pod receives traffic; failing removes it from endpoints without restarting. Liveness: decides whether the container is stuck and must be restarted; it should only check the process itself, never dependencies, or one database outage restarts every pod. In Spring Boot, use the actuator's liveness and readiness health groups.

### Q: [Expert] A rollout is stuck. How do you investigate?
`kubectl rollout status` and `kubectl describe deployment` (conditions, `ProgressDeadlineExceeded`), then the new ReplicaSet's pods: `describe pod` for events (image pull errors, unschedulable due to requests, failing probes), `logs --previous` for crash loops, exit codes (137 = SIGKILL/OOMKill, 1 = app error). Check whether surge capacity exists (pending pods), whether readiness depends on something unavailable, and quotas. Roll back with `kubectl rollout undo` while investigating; keep `maxUnavailable: 0` so a bad version can't reduce capacity.
