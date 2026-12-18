---
slug: grpc-spring-boot
title: gRPC Services with Spring Boot
level: Advanced
readTime: 22
tags: Spring gRPC, grpc-java, deadlines, status codes, interceptors, testing
summary: Building and calling gRPC services in Spring Boot — stubs, deadlines and cancellation that propagate across hops, the status-code error model, interceptors for auth and tracing, and fast in-process tests.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "gRPC with Spring Boot in 2 minutes",
 "cards": [
  {
   "emoji": "🧱",
   "title": "Server = extend the generated base",
   "text": "Implement the generated `…ImplBase`, write responses to the `StreamObserver`, then call `onCompleted()`. Spring registers it as a service.",
   "tone": "info"
  },
  {
   "emoji": "📞",
   "title": "Clients = channel + stub",
   "text": "A **channel** is a long-lived connection: create it once and reuse it. **Stubs** are cheap: blocking, async or future style.",
   "punch": "One channel per target, reused.",
   "tone": "ok"
  },
  {
   "emoji": "⏳",
   "title": "Always set a deadline",
   "text": "`stub.withDeadlineAfter(300, MILLISECONDS)`. gRPC has **no default timeout**: a stuck call can wait forever.",
   "tone": "bad"
  },
  {
   "emoji": "🔗",
   "title": "Deadlines travel",
   "text": "The remaining time propagates across hops, and cancellation too. If the user gives up, the whole chain stops working on it.",
   "tone": "ok"
  },
  {
   "emoji": "🚦",
   "title": "Status codes, not exceptions",
   "text": "Return `NOT_FOUND`, `INVALID_ARGUMENT`, `UNAVAILABLE`… Only retry `UNAVAILABLE` (and sometimes `DEADLINE_EXCEEDED` for idempotent calls).",
   "tone": "info"
  },
  {
   "emoji": "🧪",
   "title": "Test in-process",
   "text": "`InProcessServerBuilder` runs a real server in memory with no ports: fast tests that still exercise interceptors and serialisation.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "A downstream gRPC service hangs and callers pile up for minutes. What was missing?",
  "options": [
   "A deadline on each call (gRPC has none by default)",
   "A bigger thread pool",
   "TLS",
   "A newer protobuf version"
  ],
  "answer": 0,
  "why": "Without a deadline the call waits indefinitely. Set one per call, sized within the caller's own budget."
 }
}
```

## Start here: the mental model

**In one sentence:** in Spring Boot a gRPC service is just a bean that extends the generated `ImplBase`, a client is a generated stub on top of a managed channel, and the three things that make it production-ready are **deadlines**, **proper status codes** and **interceptors**.

**An analogy: a relay race with a stopwatch.**

- The client starts a stopwatch: "I need an answer within 300 ms." That is the **deadline**.
- The gateway passes the baton *and the same stopwatch* to the orders service, which passes it to inventory. Everyone can see how much time is left. That is **deadline propagation**.
- When the stopwatch hits zero, everyone downstream stops running: there is no point finishing a leg for a race the client already gave up on. That is **cancellation**.
- Without a shared stopwatch, each runner uses their own (say 30 s). The client gave up long ago, but inventory keeps working, retries pile up, and the slow part of the system gets *more* load exactly when it's struggling.

**The one rule to remember:** every client call sets a deadline, and every server passes the remaining time on. grpc-java does the passing on automatically, as long as you don't break the context (more below).

## Key terms

| Term | Plain meaning |
|---|---|
| Spring gRPC | The official Spring project that auto-configures grpc-java servers and clients in Boot |
| `BindableService` | What a generated `ImplBase` implements; any such bean becomes a served service |
| `ManagedChannel` | Client connection manager to one target; create once, reuse, shut down on exit |
| Blocking / async / future stub | Three client styles: return value, `StreamObserver` callback, `ListenableFuture` |
| `StreamObserver` | Callback interface: `onNext`, `onError`, `onCompleted` |
| Deadline | Absolute point in time by which the call must finish (`grpc-timeout` header on the wire) |
| `io.grpc.Context` | Request-scoped holder of deadline, cancellation and values; propagates to outgoing calls |
| Status code | One of 17 canonical codes (`NOT_FOUND`, `UNAVAILABLE`…) plus a description |
| Rich error model | `google.rpc.Status` with typed details (`BadRequest`, `ErrorInfo`, `RetryInfo`) |
| Metadata | gRPC headers and trailers (auth tokens, trace ids, locale) |
| Interceptor | `ServerInterceptor` / `ClientInterceptor`: the gRPC equivalent of a servlet filter |
| In-process transport | A server and channel in the same JVM with no sockets: fast, real tests |

## A server in Spring Boot

With Spring gRPC on the classpath (`spring-grpc-spring-boot-starter`, or the gRPC support in newer Boot versions — check the Spring gRPC docs for the version that matches your Boot), any bean implementing `BindableService` is registered on a Netty server, port `9090` by default (`spring.grpc.server.port`).

```java
@Service
class OrderGrpcService extends OrderServiceGrpc.OrderServiceImplBase {

    private final OrderRepository orders;
    private final InventoryServiceGrpc.InventoryServiceBlockingStub inventory;

    OrderGrpcService(OrderRepository orders, InventoryServiceGrpc.InventoryServiceBlockingStub inventory) {
        this.orders = orders;
        this.inventory = inventory;
    }

    @Override
    public void getOrder(GetOrderRequest req, StreamObserver<Order> out) {
        var entity = orders.findById(req.getOrderId())
            .orElseThrow(() -> Status.NOT_FOUND
                .withDescription("order " + req.getOrderId() + " not found")
                .asRuntimeException());

        // Outgoing call inherits the caller's remaining deadline and cancellation
        var stock = inventory.getStock(StockRequest.newBuilder().setSku(entity.sku()).build());

        out.onNext(OrderMapper.toProto(entity, stock));
        out.onCompleted();                 // exactly one onNext + onCompleted for unary
    }
}
```

Rules the base class doesn't enforce for you:

- **Call `onCompleted()` or `onError()` exactly once.** Forgetting it leaves the client waiting until its deadline.
- **Throwing a `StatusRuntimeException` is fine;** grpc-java turns it into the status. Any *other* uncaught exception becomes `UNKNOWN` with no description — map domain exceptions centrally (Spring gRPC lets you register `GrpcExceptionHandler` beans for this).
- **Don't block the Netty event loop.** Handlers run on the server's executor; with Java 21+ configure a virtual-thread executor so blocking JDBC calls are cheap.
- **Keep the proto types at the edge.** Map to and from domain objects in the gRPC layer, as you would with REST DTOs.

## Calling a service: channels and stubs

```yaml
spring:
  grpc:
    client:
      channels:
        inventory:
          address: dns:///inventory.internal:9090
```

```java
@Configuration
class GrpcClients {
    @Bean
    InventoryServiceGrpc.InventoryServiceBlockingStub inventory(GrpcChannelFactory channels) {
        return InventoryServiceGrpc.newBlockingStub(channels.createChannel("inventory"));
    }
}
```

- **A channel is expensive and thread-safe; a stub is cheap and immutable.** Create one channel per target at startup and reuse it. Creating a channel per request opens a new TCP + TLS + HTTP/2 connection every time and is a classic performance bug.
- `stub.withDeadlineAfter(…)`, `withCallCredentials(…)`, `withInterceptors(…)` return a **new** stub; they never change the shared one.
- Choose the stub style by the calling code: blocking stubs on virtual threads are simple and scale well; async stubs (`StreamObserver`) are needed for streaming; future stubs compose with other async work.

## Deadlines and cancellation

```java
Order order = orderStub
    .withDeadlineAfter(300, TimeUnit.MILLISECONDS)   // per call, never on the shared stub
    .getOrder(GetOrderRequest.newBuilder().setOrderId(id).build());
```

**Prefer a deadline (absolute time) over a timeout (duration).** On the wire the client sends `grpc-timeout: 300m`, and the server converts it back into a deadline on *its* clock. When that server makes an outgoing call from inside the handler, grpc-java takes the **earlier** of the call's own deadline and `Context.current().getDeadline()` — so the remaining budget propagates hop by hop with no code.

```diagram
{
 "type": "flow",
 "title": "A 300 ms budget across three hops",
 "logNote": "Times are measured from the moment the client starts the call.",
 "nodes": [
  { "id": "client", "label": "Client sets deadline = now + 300 ms", "detail": "`withDeadlineAfter(300, MILLISECONDS)` → header `grpc-timeout: 300m`." },
  { "id": "gw", "label": "Gateway: 20 ms of work", "detail": "Its server Context holds the deadline; ~280 ms remain." },
  { "id": "orders", "label": "Orders: 40 ms of work", "detail": "Outgoing call to inventory inherits the remaining ~240 ms." },
  { "id": "inv", "label": "Inventory answers in time?", "kind": "decision", "detail": "Inventory sees `grpc-timeout: ~239m` and can check `Context.current().isCancelled()`." },
  { "id": "ok", "label": "OK returned to the client at ~150 ms", "kind": "ok", "detail": "Well inside the budget." },
  { "id": "expire", "label": "Deadline passes at 300 ms", "kind": "bad", "detail": "Every hop's Context is cancelled at the same moment: inventory stops, orders stops, the client gets `DEADLINE_EXCEEDED`." },
  { "id": "own", "label": "Each hop uses its own 5 s timeout", "kind": "warn", "detail": "The deadline was dropped (new thread without the Context, or a fresh deadline on each hop)." },
  { "id": "waste", "label": "Client gave up at 300 ms; inventory works until ~1.2 s", "kind": "bad", "detail": "Wasted work on the slowest service, plus orders may retry and double it." }
 ],
 "variants": [
  {
   "label": "fast path",
   "path": ["client", "gw", "orders", "inv", "ok"],
   "answers": { "inv": "yes, 80 ms" },
   "tone": "ok",
   "note": "Each hop sees a smaller remaining budget; nobody needs to configure anything.",
   "logs": [
    "t=0 ms    client → gateway   grpc-timeout: 300m",
    "t=1 ms    gateway: Context deadline = t+300 ms\n// 20 ms of validation and auth",
    "t=21 ms   gateway → orders   grpc-timeout: 279m\nt=61 ms   orders → inventory grpc-timeout: 239m\n// budget shrinks automatically at each hop",
    "t=141 ms  inventory → orders  grpc-status: 0 (OK)",
    "t=150 ms  client receives Order  status OK  (150 of 300 ms used)"
   ]
  },
  {
   "label": "inventory slow, deadline propagated",
   "path": ["client", "gw", "orders", "inv", "expire"],
   "answers": { "inv": "no, needs 900 ms" },
   "tone": "bad",
   "note": "The client gets a fast, honest failure and all downstream work stops at 300 ms.",
   "logs": [
    "t=0 ms    client → gateway   grpc-timeout: 300m",
    "t=1 ms    gateway: Context deadline = t+300 ms",
    "t=61 ms   orders → inventory grpc-timeout: 239m",
    "t=61 ms   inventory starts a 900 ms query\n// checks Context.current().isCancelled() between batches",
    "t=300 ms  deadline reached: Context cancelled on every hop\n[inventory] CANCELLED: context cancelled → query aborted\n[client]    DEADLINE_EXCEEDED: deadline exceeded after 0.300s"
   ]
  },
  {
   "label": "inventory slow, deadline lost",
   "path": ["client", "gw", "orders", "inv", "own", "waste"],
   "answers": { "inv": "no, needs 900 ms" },
   "tone": "bad",
   "note": "Same failure for the client, but the slow service keeps burning capacity on an answer nobody will read.",
   "logs": [
    "t=0 ms    client → gateway   grpc-timeout: 300m",
    "t=1 ms    gateway: Context deadline = t+300 ms",
    "t=61 ms   orders → inventory  (call made from a CompletableFuture without the Context)\n// no grpc-timeout header: new call, fresh 5 s timeout",
    "t=61 ms   inventory starts a 900 ms query",
    "t=300 ms  client: DEADLINE_EXCEEDED\n// orders and inventory don't know the client gave up",
    "t=961 ms  inventory finishes; orders builds a response nobody reads\n// 660 ms of wasted work on the slowest service, per request"
   ]
  }
 ]
}
```

**Where propagation silently breaks:** the deadline and cancellation live in `io.grpc.Context`, which is thread-local. Hop to another thread and it's gone:

```java
// ❌ lost: the supplier runs on a pool thread with an empty Context
CompletableFuture.supplyAsync(() -> inventory.getStock(req), pool);

// ✅ carried over
Executor ctxPool = Context.currentContextExecutor(pool);
CompletableFuture.supplyAsync(() -> inventory.getStock(req), ctxPool);
// or: Context.current().wrap(callable)
```

Server side, long work should check `Context.current().isCancelled()` (or register a `Context.CancellationListener`) and stop early. The playground above simulates exactly this: turn propagation off and watch the wasted work and load on the last hop grow.

**Choosing deadline values:** start from the user-facing SLO (e.g. 1 s at the edge), subtract each hop's own work, and set each client deadline near the dependency's p99.9 + margin. A deadline shorter than the dependency's normal latency just converts slow successes into failures.

## Errors: status codes, not exceptions

```diagram
{
 "type": "tree",
 "title": "Picking the right status code",
 "root": {
  "label": "Request failed",
  "children": [
   {
    "label": "Caller's fault",
    "sub": "don't retry as-is",
    "tone": "warn",
    "children": [
     { "label": "INVALID_ARGUMENT", "sub": "≈ 400", "detail": "Malformed input regardless of system state (bad email, negative quantity). Add a `BadRequest` detail with field violations." },
     { "label": "NOT_FOUND", "sub": "≈ 404", "detail": "The entity doesn't exist (or the caller mustn't know it exists)." },
     { "label": "ALREADY_EXISTS", "sub": "≈ 409", "detail": "Create with an id that's taken." },
     { "label": "FAILED_PRECONDITION", "sub": "≈ 400", "detail": "System isn't in the right state (cancel a shipped order). Retrying won't help until the state changes." },
     { "label": "UNAUTHENTICATED / PERMISSION_DENIED", "sub": "≈ 401 / 403", "detail": "No valid credentials vs authenticated but not allowed." }
    ]
   },
   {
    "label": "Transient",
    "sub": "may retry with back-off",
    "tone": "ok",
    "children": [
     { "label": "UNAVAILABLE", "sub": "≈ 503", "detail": "Server down, connection refused, draining. The standard 'safe to retry' code." },
     { "label": "RESOURCE_EXHAUSTED", "sub": "≈ 429", "detail": "Rate limited or out of quota. Back off; honour a `RetryInfo` detail if present." },
     { "label": "ABORTED", "sub": "≈ 409", "detail": "Concurrency conflict (optimistic lock). Retry the whole read-modify-write at a higher level." },
     { "label": "DEADLINE_EXCEEDED", "sub": "≈ 504", "detail": "Ran out of time. The server may still have done the work: retry only idempotent calls." }
    ]
   },
   {
    "label": "Server's fault",
    "sub": "alert, don't retry blindly",
    "tone": "bad",
    "children": [
     { "label": "INTERNAL", "sub": "≈ 500", "detail": "An invariant broke. Log and alert; don't leak stack traces in the description." },
     { "label": "UNKNOWN", "sub": "≈ 500", "detail": "What you get from an unmapped exception. Seeing it means your exception mapping has a gap." },
     { "label": "UNIMPLEMENTED", "sub": "≈ 501", "detail": "Method not implemented, often a version mismatch between client and server." },
     { "label": "DATA_LOSS", "sub": "≈ 500", "detail": "Unrecoverable data corruption. Rare; page someone." }
    ]
   }
  ]
 }
}
```

For errors the client must act on, send structured details with the **rich error model** instead of encoding meaning in the description string:

```java
var status = com.google.rpc.Status.newBuilder()
    .setCode(Code.INVALID_ARGUMENT.getNumber())
    .setMessage("order has invalid lines")
    .addDetails(Any.pack(BadRequest.newBuilder()
        .addFieldViolations(FieldViolation.newBuilder()
            .setField("lines[2].quantity").setDescription("must be > 0"))
        .build()))
    .build();
responseObserver.onError(StatusProto.toStatusRuntimeException(status));

// client
} catch (StatusRuntimeException e) {
    var rich = StatusProto.fromThrowable(e);   // null if no details were sent
    ...
}
```

## Interceptors: auth, tracing, logging

Interceptors wrap every call, like servlet filters. Typical server chain: tracing/metrics → authentication → logging → your service.

```java
static final Context.Key<Jwt> PRINCIPAL = Context.key("principal");

@Bean
@GlobalServerInterceptor
ServerInterceptor jwtAuth(JwtDecoder decoder) {
    Metadata.Key<String> AUTH = Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER);
    return new ServerInterceptor() {
        @Override
        public <Q, R> ServerCall.Listener<Q> interceptCall(ServerCall<Q, R> call, Metadata headers,
                                                          ServerCallHandler<Q, R> next) {
            String value = headers.get(AUTH);
            if (value == null || !value.startsWith("Bearer ")) {
                call.close(Status.UNAUTHENTICATED.withDescription("missing bearer token"), new Metadata());
                return new ServerCall.Listener<>() {};
            }
            try {
                Jwt jwt = decoder.decode(value.substring(7));
                Context ctx = Context.current().withValue(PRINCIPAL, jwt);
                return Contexts.interceptCall(ctx, call, headers, next);   // value visible in the handler
            } catch (JwtException e) {
                call.close(Status.UNAUTHENTICATED.withDescription("invalid token"), new Metadata());
                return new ServerCall.Listener<>() {};
            }
        }
    };
}
```

- **Pass request-scoped values through `Context`** (`Contexts.interceptCall`), not `ThreadLocal`s or `MDC` alone: gRPC callbacks can run on different threads.
- **Observability:** Micrometer's `ObservationGrpcServerInterceptor` / `ObservationGrpcClientInterceptor` give metrics and traces per method and status (Spring gRPC wires them when Micrometer is present). Dashboards should break errors down by `grpc.status_code`, not HTTP status.
- **Service-to-service identity** is often mTLS from a service mesh; the interceptor then checks the peer identity or a forwarded JWT for user-level authorization.
- Health: register the standard `grpc.health.v1.Health` service, and use Kubernetes' native `grpc:` liveness and readiness probes instead of HTTP ones.

## Testing gRPC services

Use the **in-process transport**: a real gRPC server and channel in the same JVM, no ports, fast and deterministic. You test the real serialization, status mapping and interceptors.

```java
class OrderGrpcServiceTest {
    String name = InProcessServerBuilder.generateName();
    Server server;
    ManagedChannel channel;
    InventoryServiceGrpc.InventoryServiceBlockingStub inventory = mock(...);

    @BeforeEach
    void start() throws IOException {
        server = InProcessServerBuilder.forName(name).directExecutor()
            .addService(new OrderGrpcService(repo, inventory))
            .build().start();
        channel = InProcessChannelBuilder.forName(name).directExecutor().build();
    }

    @AfterEach
    void stop() { channel.shutdownNow(); server.shutdownNow(); }

    @Test
    void unknownOrderIsNotFound() {
        var stub = OrderServiceGrpc.newBlockingStub(channel);
        var ex = assertThrows(StatusRuntimeException.class,
            () -> stub.getOrder(GetOrderRequest.newBuilder().setOrderId("nope").build()));
        assertEquals(Status.Code.NOT_FOUND, ex.getStatus().getCode());
    }
}
```

Beyond that: `@SpringBootTest` with the in-process server for wiring and interceptors, Testcontainers for real dependencies, `grpcurl` with server reflection for manual checks, and `buf breaking` as your contract test against the main branch.

## Worked example: retry storm hidden behind a 30 s default

**Symptom.** A 2-minute database slowdown in inventory became a 25-minute outage of checkout. Inventory's CPU stayed at 100% long after the database recovered.

**Step 1 — trace one request.** The edge gave checkout 1 s. Checkout called orders with a 1 s deadline, but orders called inventory from a `CompletableFuture` on its own pool — no `Context`, so no deadline. The stub had been configured with `withDeadlineAfter(30, SECONDS)` "to be safe", plus a retry policy of 4 attempts on `UNAVAILABLE` and `DEADLINE_EXCEEDED`.

**Step 2 — do the arithmetic.** Each user request that timed out at the edge after 1 s left up to 4 × 30 s of work queued in inventory. At 400 req/s, inventory received far more calls than users sent, and almost all of the answers were thrown away.

**Step 3 — fix.**

```java
// propagate the caller's deadline and cancellation
Executor ctxExecutor = Context.currentContextExecutor(pool);

// sensible per-hop cap, still bounded by the inherited deadline
inventory.withDeadlineAfter(400, MILLISECONDS).getStock(req);
```

```json
{ "methodConfig": [{
    "name": [{ "service": "acme.inventory.v1.InventoryService" }],
    "retryPolicy": { "maxAttempts": 2, "initialBackoff": "0.05s", "maxBackoff": "0.2s",
                     "backoffMultiplier": 2, "retryableStatusCodes": ["UNAVAILABLE"] } }],
  "retryThrottling": { "maxTokens": 10, "tokenRatio": 0.1 } }
```

Retries only on `UNAVAILABLE`, never past the deadline, and throttled when most calls are failing. Inventory checks `Context.current().isCancelled()` between query batches.

**Result.** In the next slowdown, checkout returned fast errors for ~2 minutes and recovered as soon as the database did.

**How to tell it in an interview.** "The deadline didn't propagate because work moved to another thread without the gRPC Context, and a 30 s timeout plus retries multiplied load on the struggling service. We propagate the Context, cap each hop, retry only `UNAVAILABLE` with throttling, and servers stop work on cancellation."

## Cheat sheet

- **Service = bean extending `ImplBase`;** call `onCompleted()`/`onError()` exactly once.
- **One `ManagedChannel` per target,** reused; stubs are cheap and immutable.
- **Every call gets a deadline** (`withDeadlineAfter` on the call, not the shared stub).
- **Deadlines and cancellation propagate via `io.grpc.Context`** — wrap executors with `Context.currentContextExecutor`.
- **Check `Context.current().isCancelled()`** in long server work.
- **Map exceptions to status codes centrally;** `UNKNOWN` means you missed one.
- **Retry only `UNAVAILABLE`** (and idempotent calls on other transient codes), with back-off, a small `maxAttempts` and retry throttling.
- **Rich errors** via `google.rpc.Status` details (`BadRequest`, `ErrorInfo`, `RetryInfo`).
- **Interceptors** for auth, tracing and logging; pass values through `Context`.
- **Test with the in-process transport;** standard health service + Kubernetes gRPC probes.

<!-- signals -->
- Sets a deadline on every call and explains how it propagates through `io.grpc.Context`, including where it breaks.
- Chooses precise status codes and uses the rich error model for actionable errors.
- Configures retries narrowly (codes, attempts, throttling) and knows `DEADLINE_EXCEEDED` doesn't mean the work wasn't done.
- Reuses channels, keeps proto types at the edge, and doesn't block event-loop threads.
- Tests with the in-process transport and observes per-method, per-status metrics.

<!-- pitfalls -->
- No deadline, or a huge "safe" one, on internal calls.
- Losing the Context when switching threads, so cancellation and deadlines stop propagating.
- Creating a channel per request.
- Letting exceptions escape as `UNKNOWN`, or putting stack traces in descriptions.
- Retrying `DEADLINE_EXCEEDED` on non-idempotent calls, or retrying at every layer.
- Forgetting `onCompleted()`, leaving clients hanging until the deadline.

<!-- questions -->
### Q: How do deadlines propagate across services in grpc-java?
The client sets a deadline (`withDeadlineAfter`), sent as the `grpc-timeout` header. The server turns it into a deadline in the request's `io.grpc.Context`. Any outgoing call made while that Context is current uses the earlier of its own deadline and the inherited one, so the remaining budget shrinks hop by hop automatically, and cancellation (client gave up, deadline hit) cancels downstream calls too. It breaks when work hops to another thread without the Context — fix with `Context.currentContextExecutor(executor)` or `Context.current().wrap(...)`. Servers should check `isCancelled()` to stop wasted work.

### Q: [Core] Why should every gRPC call have a deadline?
Without one a call can wait indefinitely, holding a thread, a stream and memory; under a slow dependency these pile up until the caller fails too (cascading failure). A deadline bounds resource use, gives users a fast failure, and through propagation lets downstream services stop work nobody will read.

### Q: Which gRPC status codes are safe to retry?
`UNAVAILABLE` is the canonical retryable code (server down, draining, connection failure). `RESOURCE_EXHAUSTED` can be retried with back-off when it means rate limiting. `ABORTED` should be retried at a higher level (re-run the read-modify-write). `DEADLINE_EXCEEDED` is ambiguous — the server may have completed the work — so only retry idempotent operations or ones with an idempotency key. Never retry `INVALID_ARGUMENT`, `NOT_FOUND`, `PERMISSION_DENIED`, `FAILED_PRECONDITION` or `INTERNAL` as-is. Configure via service config with small `maxAttempts`, back-off and `retryThrottling`, at one layer only.

### Q: [Advanced] How do you return validation errors from a gRPC service?
Use `INVALID_ARGUMENT` with the rich error model: build a `google.rpc.Status` with a `BadRequest` detail listing field violations, and send it with `StatusProto.toStatusRuntimeException`. It travels in the `grpc-status-details-bin` trailer, and clients read it with `StatusProto.fromThrowable`. Other useful details are `ErrorInfo` (machine-readable reason + domain), `RetryInfo` (retry delay) and `PreconditionFailure`. Map domain exceptions centrally so nothing escapes as `UNKNOWN`.

### Q: How do you implement authentication for gRPC in Spring Boot?
A server interceptor reads the `authorization` metadata, validates the token (e.g. with Spring Security's `JwtDecoder`), rejects with `UNAUTHENTICATED`/`PERMISSION_DENIED` via `call.close(...)`, and puts the principal into `io.grpc.Context` with `Contexts.interceptCall` so handlers can read it. Clients attach tokens with `CallCredentials` or a client interceptor. Transport security is TLS — often mTLS for service identity, typically provided by a service mesh — with per-method authorization in the interceptor or service.

### Q: [Expert] How would you test a gRPC service?
Unit-test domain logic without gRPC. For the gRPC layer use the in-process transport (`InProcessServerBuilder` / `InProcessChannelBuilder`): real serialization, status mapping and interceptors, no sockets, millisecond tests. Use `@SpringBootTest` with an in-process server for wiring, Testcontainers for real dependencies, `buf breaking` in CI as the contract test against the deployed schema, and `grpcurl` with reflection for manual checks. Assert on `Status.Code`, not on message strings.
