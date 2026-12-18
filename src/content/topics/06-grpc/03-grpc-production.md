---
slug: grpc-production
title: gRPC in Production: Load Balancing, Streaming & Operations
level: Expert
readTime: 20
tags: gRPC, load balancing, Kubernetes, keepalive, flow control, service mesh
summary: Why long-lived HTTP/2 connections defeat L4 load balancers, how client-side and proxy (L7) balancing fix it, connection lifecycle and keepalive, streaming back-pressure, graceful shutdown, and exposing gRPC to browsers.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "gRPC in production in 2 minutes",
 "cards": [
  {
   "emoji": "⚖️",
   "title": "Why L4 balancing fails",
   "text": "gRPC keeps **one long-lived HTTP/2 connection**. An L4 load balancer balances *connections*, so every call sticks to one pod.",
   "tone": "bad"
  },
  {
   "emoji": "📈",
   "title": "Autoscaling that doesn't scale",
   "text": "New pods start, but existing clients never open connections to them. They sit idle while old pods melt.",
   "punch": "New pods get no traffic.",
   "tone": "warn"
  },
  {
   "emoji": "🔀",
   "title": "Fix: balance per request",
   "text": "**Client-side** (headless service + `round_robin`), or an **L7 proxy** (Envoy, a mesh, a gRPC-aware ingress) that spreads each call.",
   "tone": "ok"
  },
  {
   "emoji": "♻️",
   "title": "Rotate connections",
   "text": "Set `MAX_CONNECTION_AGE` on the server so clients reconnect regularly and discover new pods. Keepalive detects dead connections.",
   "tone": "info"
  },
  {
   "emoji": "🌊",
   "title": "Streaming back-pressure",
   "text": "Don't push faster than the client reads. Use flow control (`isReady` / `onReadyHandler`) or you'll buffer gigabytes in memory.",
   "tone": "warn"
  },
  {
   "emoji": "🌐",
   "title": "Browsers can't speak raw gRPC",
   "text": "Use **gRPC-Web** via a proxy, or transcode to JSON/REST at the gateway.",
   "tone": "info"
  }
 ],
 "quiz": {
  "q": "You scaled a gRPC service from 3 to 10 pods, but CPU only rises on the original 3. Why?",
  "options": [
   "The new pods are broken",
   "Clients keep their existing HTTP/2 connections; L4 balancing never moves calls to new pods",
   "The HPA is misconfigured",
   "Protobuf is CPU-heavy"
  ],
  "answer": 1,
  "why": "Use per-request balancing (client-side or an L7 proxy) and MAX_CONNECTION_AGE so clients rediscover pods."
 }
}
```

## Start here: the mental model

**In one sentence:** load balancers decide where traffic goes **when a connection is opened**, but gRPC opens one connection and keeps it for hours — so unless you balance *per request*, every call from a client goes to the same server, forever.

**An analogy: a call centre.**

- **REST/HTTP 1.1** is like customers phoning in: each call is routed by the switchboard to whichever agent is free.
- **gRPC over HTTP/2** is like a company that, on day one, gets a *dedicated line* to one agent and then makes every call of the year on that line. The switchboard (an L4 load balancer) only acted once, on day one.
- Hire three new agents (scale out) and they sit idle: no dedicated lines go to them.
- The fixes: have the customer spread calls across lines to *every* agent (**client-side load balancing**), put a receptionist in the middle who routes each call (**L7 proxy / service mesh**), or make every line expire every few minutes so it's re-routed (**max connection age**).

**What else changes in production:** connections need keepalives to survive NAT and idle timeouts, streams need back-pressure so a fast producer doesn't exhaust memory, and deploys must drain long-lived streams gracefully.

## Key terms

| Term | Plain meaning |
|---|---|
| L4 load balancer | Balances TCP connections (kube-proxy ClusterIP Service, AWS NLB) |
| L7 load balancer | Understands HTTP/2 and balances each request/stream (Envoy, Istio, Linkerd, AWS ALB with gRPC) |
| Client-side load balancing | The gRPC client connects to every backend and spreads calls itself |
| `pick_first` / `round_robin` | Built-in LB policies; `pick_first` is grpc-java's default |
| Headless Service | A Kubernetes Service with `clusterIP: None`: DNS returns every pod IP |
| Name resolver | Turns a target like `dns:///orders:9090` into a list of addresses |
| xDS | Envoy's control-plane APIs; proxyless gRPC clients can use them directly |
| Subchannel | One connection from a channel to one backend address |
| `GOAWAY` | HTTP/2 frame: "finish your current streams, open new ones elsewhere" |
| Max connection age | Server closes connections after a set time so clients reconnect and rebalance |
| Keepalive | HTTP/2 PINGs that keep idle connections alive and detect dead ones |
| Flow control | HTTP/2 windows + gRPC `isReady()`/`request(n)` to apply back-pressure |
| gRPC-Web / transcoding | Ways to call gRPC from browsers or as REST/JSON |

## Why L4 load balancing fails for gRPC

```diagram
{
 "type": "flow",
 "title": "Scaling orders from 3 to 6 pods",
 "logNote": "Four client pods call the orders service at 25 calls/s each (100 calls/s in total).",
 "nodes": [
  { "id": "conn", "label": "Each client opens ONE HTTP/2 connection", "detail": "All of that client's calls are multiplexed on it, for hours." },
  { "id": "how", "label": "Who chooses the backend?", "kind": "decision", "detail": "The answer decides whether new pods ever receive traffic." },
  { "id": "l4", "label": "kube-proxy picks a pod once, per connection", "kind": "warn", "detail": "ClusterIP Services (iptables/IPVS) and NLBs balance TCP connections, not requests." },
  { "id": "stuck", "label": "3 new pods: 0 calls/s. One old pod: 50 calls/s", "kind": "bad", "detail": "Random connection placement is often uneven, and nothing ever moves an existing connection." },
  { "id": "rr", "label": "Client resolves every pod IP and round-robins", "kind": "ok", "detail": "Headless Service + `round_robin`. New pods are used once the client re-resolves DNS." },
  { "id": "age", "label": "Server maxConnectionAge sends GOAWAY", "detail": "Clients reconnect and re-resolve, so they discover the new pods within minutes." },
  { "id": "even", "label": "~17 calls/s on every pod", "kind": "ok", "detail": "Even load, and scale-out actually helps." },
  { "id": "proxy", "label": "Envoy / mesh sidecar balances each request", "kind": "ok", "detail": "L7 proxies terminate HTTP/2 and pick a backend per stream from the live endpoint list." }
 ],
 "variants": [
  {
   "label": "ClusterIP Service (L4)",
   "path": ["conn", "how", "l4", "stuck"],
   "answers": { "how": "the kernel, per connection" },
   "tone": "bad",
   "note": "The default Kubernetes setup. HPA adds pods; CPU on the old ones doesn't drop.",
   "logs": [
    "client-1..4 → orders.svc:9090  TCP connect\n// kube-proxy picks a pod at random for each connection",
    "client-1 → orders-a   client-2 → orders-a\nclient-3 → orders-b   client-4 → orders-c",
    "kube-proxy: conntrack entries fixed for the life of each connection\n// every call on that connection goes to the same pod",
    "HPA: scaled orders 3 → 6 (CPU 85% on orders-a)\norders-d, orders-e, orders-f: READY, 0 calls/s\norders-a: 50 calls/s, p99 410 ms"
   ]
  },
  {
   "label": "client-side round_robin",
   "path": ["conn", "how", "rr", "age", "even"],
   "answers": { "how": "the gRPC client, per call" },
   "tone": "ok",
   "note": "Target `dns:///orders-headless:9090` with `round_robin`, plus `maxConnectionAge` on the server so new pods are discovered.",
   "logs": [
    "client-1 resolves orders-headless → [10.0.1.4, 10.0.2.7, 10.0.3.9]\n// one subchannel (connection) per pod",
    "round_robin: call 1 → .1.4, call 2 → .2.7, call 3 → .3.9, …",
    "HPA: scaled orders 3 → 6\n// clients don't know yet: DNS is only re-resolved on reconnect",
    "orders-a: maxConnectionAge 5m reached → GOAWAY to client-1\nclient-1 re-resolves → 6 addresses, opens 3 new subchannels",
    "all clients reconnected within ~5 min\norders-a..f: 16–17 calls/s each"
   ]
  },
  {
   "label": "service mesh (L7)",
   "path": ["conn", "how", "proxy", "even"],
   "answers": { "how": "a proxy, per request" },
   "tone": "ok",
   "note": "Istio/Linkerd sidecars (or an Envoy layer) balance every request using live endpoints from the control plane. No client changes.",
   "logs": [
    "client-1 → local sidecar (localhost)  one HTTP/2 connection",
    "sidecar: endpoints for orders from control plane (EDS): 3 pods\n// balances each request (round robin / least request)",
    "HPA: scaled orders 3 → 6\ncontrol plane pushes 6 endpoints to every sidecar within seconds",
    "orders-a..f: 16–17 calls/s each\n// cost: an extra proxy hop and sidecar CPU/memory per pod"
   ]
  }
 ]
}
```

The playground above runs this: pick a balancing mode, scale out, kill a pod, and watch per-pod load and latency.

**The options, compared:**

| Approach | How | Pros | Cons |
|---|---|---|---|
| L4 + `maxConnectionAge` | Keep ClusterIP; server recycles connections | No client or infra changes | Still uneven between recycles; only rebalances slowly |
| Client-side `round_robin` | Headless Service, `dns:///` target, LB policy | No extra hop, lowest latency | Every client must be configured; DNS refresh lag; no global view of load |
| L7 proxy / mesh | Envoy, Istio, Linkerd, ALB gRPC target groups | Per-request balancing, retries, mTLS, telemetry for free | Extra hop and resource cost; another system to run |
| Proxyless xDS | grpc-java xDS resolver talks to the mesh control plane | Mesh features without sidecars | More complex client setup |

```java
ManagedChannel channel = ManagedChannelBuilder
    .forTarget("dns:///orders-headless.shop.svc.cluster.local:9090")
    .defaultLoadBalancingPolicy("round_robin")
    .build();
```

```java
// server side, so clients periodically reconnect and see new pods
NettyServerBuilder.forPort(9090)
    .maxConnectionAge(5, TimeUnit.MINUTES)
    .maxConnectionAgeGrace(30, TimeUnit.SECONDS)   // let in-flight calls finish
```

## Connection lifecycle and keepalive

```diagram
{
 "type": "states",
 "title": "Channel connectivity states",
 "width": 680,
 "height": 300,
 "start": "idle",
 "states": [
  {
   "id": "idle",
   "label": "IDLE",
   "x": 90,
   "y": 130,
   "detail": "No connection. A new channel starts here, and returns here after the idle timeout (30 min by default in grpc-java)."
  },
  {
   "id": "connecting",
   "label": "CONNECTING",
   "x": 330,
   "y": 130,
   "tone": "warn",
   "detail": "Resolving the name, TCP + TLS handshake, HTTP/2 settings. Calls wait (or fail fast unless `waitForReady`)."
  },
  {
   "id": "ready",
   "label": "READY",
   "x": 580,
   "y": 130,
   "tone": "ok",
   "detail": "Connected. Calls flow; keepalive PINGs detect a dead peer."
  },
  {
   "id": "tf",
   "label": "TRANSIENT_FAILURE",
   "x": 330,
   "y": 260,
   "tone": "bad",
   "detail": "Last attempt failed. New calls fail with `UNAVAILABLE` immediately (unless `waitForReady`), and the channel retries with exponential back-off."
  }
 ],
 "transitions": [
  {
   "from": "idle",
   "to": "connecting",
   "label": "first call",
   "detail": "Channels connect lazily, so the first call after startup pays the handshake. Warm up with `getState(true)` if that matters."
  },
  {
   "from": "connecting",
   "to": "ready",
   "label": "handshake ok",
   "detail": "The connection is usable."
  },
  {
   "from": "connecting",
   "to": "tf",
   "label": "connect failed",
   "detail": "Connection refused, DNS failure, TLS error.",
   "bend": 42
  },
  {
   "from": "tf",
   "to": "connecting",
   "label": "back-off elapsed",
   "detail": "1 s initial, ×1.6 each time with jitter, capped at 120 s.",
   "bend": 42
  },
  {
   "from": "ready",
   "to": "idle",
   "label": "idle timeout / GOAWAY",
   "detail": "No calls for the idle timeout, or the server sent GOAWAY (max connection age, shutdown) with nothing in flight.",
   "bend": 115
  },
  {
   "from": "ready",
   "to": "tf",
   "label": "connection lost",
   "detail": "Keepalive PING unanswered, TCP reset, server crash.",
   "bend": -35
  }
 ]
}
```

**Keepalive, carefully:**

- **Why:** NAT gateways, firewalls and load balancers silently drop idle TCP connections (AWS NLB after 350 s, ALB after 60 s by default). Without keepalive the client discovers the dead connection only when a call hangs until its deadline.
- **Client:** `keepAliveTime(60, SECONDS)` and `keepAliveTimeout(20, SECONDS)` send an HTTP/2 PING after 60 s of no activity on the connection.
- **Server:** it must *permit* that rate: `permitKeepAliveTime` defaults to **5 minutes**. A client pinging more often gets a `GOAWAY` with `ENHANCE_YOUR_CALM` / `too_many_pings`, and connections start flapping. Set `permitKeepAliveTime` ≤ the client's `keepAliveTime` (and `permitKeepAliveWithoutCalls(true)` if clients ping when idle).
- **Idle connections:** `maxConnectionIdle` on the server closes connections that carry no calls; the channel reconnects on demand.

**Graceful shutdown:** on SIGTERM, first fail readiness so no new traffic arrives, then `server.shutdown()` (sends `GOAWAY`: no new streams, running ones continue), wait with `awaitTermination(grace)`, then `shutdownNow()`. Long streams need an application-level "reconnect elsewhere" message or a maximum stream lifetime, or the deploy waits for the full `terminationGracePeriodSeconds`.

## Streaming without running out of memory

A stream doesn't magically slow the sender down. If the server calls `onNext` in a tight loop while the client reads slowly, messages queue in the server's memory.

```java
@Override
public void exportOrders(ExportRequest req, StreamObserver<Order> plain) {
    var out = (ServerCallStreamObserver<Order>) plain;
    Iterator<Order> source = repo.streamAll(req);     // lazy cursor, not a List

    out.setOnReadyHandler(() -> {
        while (out.isReady() && source.hasNext()) {   // only write while the transport can take it
            out.onNext(source.next());
        }
        if (!source.hasNext()) out.onCompleted();
    });
    out.setOnCancelHandler(() -> close(source));      // client went away: release the DB cursor
}
```

- `isReady()` turns false when HTTP/2 flow-control windows and gRPC's buffer are full; `onReadyHandler` runs when it's writable again.
- On the receiving side, `disableAutoRequest()` + `request(n)` let the consumer pull messages at its own pace instead of having them pushed into memory.
- **Message size:** grpc-java rejects inbound messages over **4 MB** by default (`maxInboundMessageSize`) with `RESOURCE_EXHAUSTED`. Don't just raise the limit: stream large data in chunks.
- **Per-stream lifetime:** long streams outlive deploys and pin to one pod. Put a cap on stream duration and let the client resume from a cursor.

## Retries, hedging and tail latency

The service config (from DNS, the control plane, or `defaultServiceConfig` on the channel) can declare per-method policies:

```json
{ "methodConfig": [
  { "name": [{ "service": "acme.catalog.v1.CatalogService", "method": "GetProduct" }],
    "timeout": "0.25s",
    "hedgingPolicy": { "maxAttempts": 3, "hedgingDelay": "0.03s",
                       "nonFatalStatusCodes": ["UNAVAILABLE"] } } ] }
```

- **Retry policy:** retry *after* a failure with back-off. Use for `UNAVAILABLE`.
- **Hedging:** send a second copy if the first hasn't answered within `hedgingDelay` (around the p95), take whichever returns first, cancel the rest. It cuts tail latency on **idempotent reads**, at the cost of extra load — bound it with `retryThrottling`.
- **Transparent retries:** grpc-java already retries, invisibly, calls that never left the client or were refused before the server's application saw them.

## gRPC at the edges: browsers, REST, gateways

- **Browsers** can't read HTTP/2 trailers through `fetch`, so they use **gRPC-Web** (Envoy's `grpc_web` filter translates) or the Connect protocol. Server streaming works; client and bidi streaming don't.
- **JSON/REST from the same proto:** annotate methods with `google.api.http` (`get: "/v1/orders/{order_id}"`) and let Envoy's gRPC-JSON transcoder or a gateway serve REST — one implementation, two protocols.
- **Ingress and cloud LBs** must speak HTTP/2 to the backends: NGINX `grpc_pass`, Envoy/Gateway API `GRPCRoute`, AWS ALB target groups with protocol version **gRPC**. An NLB in front of gRPC is L4 and has the same pinning problem as ClusterIP.
- **Tooling:** enable server reflection in non-production so `grpcurl` and Postman can call services without the `.proto` files.

## Worked example: autoscaling that didn't scale

**Symptom.** Black Friday load test: HPA scaled `pricing` from 4 to 12 pods, but p99 latency stayed at 800 ms and 4 pods sat at 95% CPU while 8 were idle.

**Step 1 — look at per-pod traffic.** `grpc_server_handled_total` by pod showed the 8 new pods at ~0 calls/s. The 20 `checkout` client pods each held one long-lived HTTP/2 connection made through the ClusterIP Service before the scale-out.

**Step 2 — confirm.** `ss -tnp` on a checkout pod: one ESTABLISHED connection to one pricing pod IP, hours old.

**Step 3 — fix, in two stages.**

1. Immediately: `maxConnectionAge(2, MINUTES)` + `maxConnectionAgeGrace(30, SECONDS)` on the pricing server. Within minutes, connections were recycled and spread across all 12 pods.
2. Properly: checkout switched to a headless Service with `round_robin`, so every client spreads calls over all pods; later the platform adopted a mesh, which balances per request and applies retries and mTLS centrally.

**Result.** p99 dropped from 800 ms to 120 ms after the first change, with no new pods needed.

**How to tell it in an interview.** "gRPC multiplexes everything on one long-lived connection, and an L4 Service balances connections, not requests — so new pods got nothing. We bounded connection age to force rebalancing, then moved to client-side round-robin over a headless Service, and later to a mesh doing per-request L7 balancing."

## Cheat sheet

- **L4 balancers pin gRPC connections;** scale-out alone doesn't spread load.
- **Fix with** client-side `round_robin` + headless Service, an L7 proxy/mesh, or at least server `maxConnectionAge` (+ grace).
- **grpc-java's default LB is `pick_first`,** and DNS is re-resolved on reconnect, not on a timer.
- **Keepalive:** client `keepAliveTime` must be ≥ server `permitKeepAliveTime` (default 5 min), or `too_many_pings`.
- **Channel states:** IDLE → CONNECTING → READY; TRANSIENT_FAILURE fails calls fast with `UNAVAILABLE`.
- **Streams:** write only while `isReady()`, pull with `request(n)`, cap stream lifetime, release resources on cancel.
- **4 MB inbound limit by default;** chunk large payloads.
- **Hedging** for idempotent reads to cut tail latency, with retry throttling.
- **Browsers:** gRPC-Web or JSON transcoding; cloud LBs must be HTTP/2-aware (ALB gRPC target group).
- **Graceful shutdown:** unready → `shutdown()` (GOAWAY) → await → `shutdownNow()`.

<!-- signals -->
- Explains connection-level vs request-level balancing and why gRPC exposes the difference.
- Knows the concrete fixes (headless + `round_robin`, mesh/L7, `maxConnectionAge`) and their trade-offs.
- Configures keepalive on both sides consistently and understands `GOAWAY`.
- Designs streams with back-pressure, cancellation handling, bounded lifetime and resumption.
- Plans graceful shutdown and edge exposure (gRPC-Web, transcoding, HTTP/2-capable load balancers).

<!-- pitfalls -->
- Putting gRPC behind a ClusterIP Service or NLB and expecting scale-out to balance load.
- Aggressive client keepalive without matching server permissions.
- Ignoring `isReady()` in server streaming and buffering millions of messages.
- Raising `maxInboundMessageSize` to hundreds of MB instead of streaming.
- Hedging or retrying non-idempotent calls.
- Killing pods with active streams without draining them.

<!-- questions -->
### Q: Why doesn't Kubernetes load-balance gRPC traffic well by default, and how do you fix it?
A ClusterIP Service is balanced by kube-proxy at the connection level (iptables/IPVS choose a pod when the TCP connection is opened). gRPC multiplexes all calls over one long-lived HTTP/2 connection, so each client sticks to one pod and new pods receive nothing. Fixes: client-side load balancing (headless Service, `dns:///` target, `round_robin`), an L7 proxy or service mesh that balances per request (Envoy, Istio, Linkerd), proxyless xDS, and at minimum `maxConnectionAge` on servers so connections are periodically recycled and re-balanced.

### Q: [Core] What is HTTP/2 multiplexing and why does it matter for gRPC?
Multiple concurrent request/response streams share one TCP connection, interleaved as frames. gRPC gets low per-call overhead (no new handshakes, compressed headers) and native streaming. The flip side is that one connection carries everything, which changes how load balancing, connection lifecycle and failure detection must work.

### Q: How do keepalive settings work, and what is "too_many_pings"?
Client keepalive sends HTTP/2 PINGs after `keepAliveTime` without activity, and treats the connection as dead if no ack arrives within `keepAliveTimeout` — detecting connections silently dropped by NATs or load balancers. Servers protect themselves with `permitKeepAliveTime` (default 5 minutes in grpc-java) and `permitKeepAliveWithoutCalls`; a client pinging more often gets `GOAWAY` with `ENHANCE_YOUR_CALM` ("too_many_pings"), and connections churn. Configure both sides together, keeping intervals below infrastructure idle timeouts.

### Q: [Expert] How do you implement back-pressure in a gRPC server stream?
Cast the observer to `ServerCallStreamObserver`, write only while `isReady()` is true, and continue from `setOnReadyHandler` when the transport becomes writable again — HTTP/2 flow-control windows make `isReady()` false when the receiver is slow. Read from a lazy source (cursor/iterator), handle cancellation with `setOnCancelHandler` to release resources, and on the consuming side use `disableAutoRequest()` with `request(n)` to pull at its own pace. Without this, a fast producer buffers messages in memory until the JVM runs out.

### Q: What's the difference between retries and hedging in gRPC?
Retries send another attempt only after one fails (with back-off), for transient errors like `UNAVAILABLE`. Hedging sends additional attempts proactively if no response arrives within `hedgingDelay`, takes the first successful response and cancels the rest — reducing tail latency at the cost of extra load. Both are configured in the service config per method; hedging is only for idempotent operations, and both should be bounded with `retryThrottling` so they back off when most calls fail.

### Q: [Advanced] How do you expose a gRPC service to a browser or a REST client?
Browsers can't access HTTP/2 trailers or frame-level control via fetch, so use gRPC-Web (a proxy such as Envoy's `grpc_web` filter translates; unary and server streaming only) or the Connect protocol. For REST clients, annotate the proto with `google.api.http` rules and use gRPC-JSON transcoding (Envoy filter or a gateway), so one implementation serves both. Any load balancer in between must support HTTP/2 to the backend (e.g. ALB target groups with protocol version gRPC).
