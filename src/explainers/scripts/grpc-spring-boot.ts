import type { ExplainerSpec } from "../engine";
import {
  arrow,
  at,
  box,
  chip,
  code,
  codeH,
  drawIn,
  enter,
  exit,
  introScene,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * gRPC in Spring Boot, explained from zero.
 * A relay race with one stopwatch, services and clients, deadlines and the Context that carries them,
 * status codes and interceptors, and the retry storm hidden behind a 30-second default.
 */

const intro = introScene({
  title: "gRPC in\n**Spring Boot**",
  subtitle: "Deadlines, status codes and interceptors",
  emoji: "⏱️ 🏃 🧵 🚦 🔐",
  say: [
    [0.3, "gRPC in Spring Boot, explained from zero."],
    [
      3,
      "Why every call needs a deadline, and how a missing one turned a two-minute blip into a twenty-five-minute outage.",
    ],
  ],
});

/* ---------- 1. a relay race with one stopwatch ---------- */
const HOPS: [string, string, number][] = [
  ["📱 client", "300 ms", 0.5],
  ["🚪 gateway", "260 ms left", 3],
  ["📦 orders", "180 ms left", 3.6],
  ["🏭 inventory", "90 ms left", 4.2],
];
const relay = scene(
  "relay",
  "A relay race with one stopwatch",
  28,
  [
    ...HOPS.map(([t, sub, a], i) =>
      box(`h${i}`, 85 + i * 290, 64, 240, 100, t, {
        sub,
        tone: "info",
        size: 24,
        keys: [
          ...enter(a),
          at(9, { tone: "bad", sub: i === 0 ? "gave up" : "stops: cancelled" }),
        ],
      }),
    ),
    ...[0, 1, 2].map((i) =>
      arrow(`a${i}`, 325 + i * 290, 114, 375 + i * 290, 114, {
        tone: "spring",
        keys: drawIn(3 + i * 0.6),
      }),
    ),
    chip("d", 85, 210, "⏱ deadline: “I need an answer within 300 ms”", "ok", {
      size: 22,
      keys: enter(0.5),
    }),
    chip(
      "p",
      85,
      270,
      "🏃 propagation: the same stopwatch is passed down every hop",
      "ok",
      { size: 22, keys: enter(3) },
    ),
    chip(
      "c",
      85,
      330,
      "🛑 cancellation: at zero, everyone downstream stops",
      "ok",
      { size: 22, keys: enter(9) },
    ),
    chip(
      "n",
      85,
      390,
      "😵 without it: each hop waits 30 s, retries pile up on the slowest service",
      "bad",
      { size: 22, keys: enter(14) },
    ),
    txt(
      "rule",
      85,
      470,
      1110,
      "every client call sets a deadline · every server passes the remaining time on",
      24,
      {
        tone: "spring",
        weight: 700,
        keys: enter(20),
      },
    ),
  ],
  [
    [
      0.3,
      "Think of a relay race with a stopwatch. The client says: I need an answer within three hundred milliseconds. That’s the deadline.",
    ],
    [
      3,
      "The gateway passes the baton, and the same stopwatch, to orders, then to inventory. Everyone can see how much time is left.",
    ],
    [
      9,
      "When it hits zero, everyone downstream stops. There’s no point finishing a race the client already gave up on.",
    ],
    [
      14,
      "Without a shared stopwatch, each hop waits thirty seconds, and retries pile up on the slowest service, exactly when it’s struggling.",
    ],
    [
      20,
      "The one rule: every client call sets a deadline, and every server passes the remaining time on.",
    ],
  ],
);

/* ---------- 2. a service is a bean ---------- */
const SERVICE = `@Service
class OrderGrpcService extends OrderServiceGrpc.OrderServiceImplBase {
    @Override
    public void getOrder(GetOrderRequest req, StreamObserver<Order> out) {
        var entity = orders.findById(req.getOrderId())
            .orElseThrow(() -> Status.NOT_FOUND.asRuntimeException());
        var stock = inventory.getStock(stockRequest(entity));   // inherits the caller's deadline
        out.onNext(OrderMapper.toProto(entity, stock));
        out.onCompleted();                                      // exactly once
    }
}`;
const server = scene(
  "server",
  "A gRPC service is just a bean",
  30,
  [
    code("src", 85, 64, 1110, codeH(11, 18), SERVICE, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 1 }),
        at(5, { hl: 5 }),
        at(9, { hl: 6 }),
        at(13, { hl: 8 }),
        at(17, { hl: -1 }),
      ],
    }),
    chip(
      "r1",
      85,
      410,
      "💥 any other exception becomes UNKNOWN: map domain errors centrally",
      "warn",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "r2",
      85,
      470,
      "🧵 blocking JDBC in a handler? run handlers on virtual threads",
      "info",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "r3",
      85,
      530,
      "🧱 proto types stay at the edge: map to domain objects",
      "ok",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [
      0.3,
      "In Spring Boot, a gRPC service is a bean that extends the generated base class. It’s served on port ninety ninety by default.",
    ],
    [5, "To fail, throw a status: here, not found, with a description."],
    [
      9,
      "An outgoing call made right here inherits the caller’s remaining deadline and cancellation, for free.",
    ],
    [
      13,
      "Then send exactly one response, and complete exactly once. Forget it, and the client waits until its deadline.",
    ],
    [
      17,
      "Any other exception reaches the client as unknown, with no description. Map domain errors to status codes in one place.",
    ],
    [21, "If handlers block on JDBC, run them on virtual threads."],
    [24, "And keep proto types at the edge, like REST DTOs."],
  ],
);

/* ---------- 3. channels, stubs and deadlines ---------- */
const DEADLINE = `Order order = orderStub
    .withDeadlineAfter(300, TimeUnit.MILLISECONDS)   // per call: returns a new stub
    .getOrder(request);

// ❌ the deadline is lost: this runs on a pool thread with an empty Context
CompletableFuture.supplyAsync(() -> inventory.getStock(req), pool);
// ✅ carried over
Executor withContext = Context.currentContextExecutor(pool);
CompletableFuture.supplyAsync(() -> inventory.getStock(req), withContext);`;
const deadlines = scene(
  "deadlines",
  "Channels, stubs and deadlines",
  36,
  [
    box("ch", 85, 64, 540, 96, "🔌 channel", {
      sub: "expensive · thread-safe · one per target, reused",
      tone: "ok",
      size: 24,
      keys: enter(0.5),
    }),
    box("st", 655, 64, 540, 96, "📞 stub", {
      sub: "cheap · immutable · with… returns a new one",
      tone: "info",
      size: 24,
      keys: enter(5),
    }),
    chip(
      "bug",
      85,
      180,
      "🐌 a channel per request = new TCP + TLS + HTTP/2 every call",
      "bad",
      { size: 22, keys: [...enter(3), ...exit(10)] },
    ),
    code("src", 85, 180, 1110, codeH(9, 18), DEADLINE, {
      size: 18,
      keys: [
        ...enter(10),
        at(10.5, { hl: 1 }),
        at(17, { hl: 5 }),
        at(23, { hl: 7 }),
        at(25, { hl: 8 }),
        at(27, { hl: -1 }),
      ],
    }),
    chip(
      "k",
      85,
      470,
      "🛑 long server work: check Context.current().isCancelled() and stop early",
      "warn",
      { size: 22, keys: enter(27) },
    ),
    chip(
      "v",
      85,
      530,
      "🎯 deadline values: start from the user SLO, near the dependency’s p99.9",
      "info",
      { size: 22, keys: enter(31) },
    ),
  ],
  [
    [
      0.3,
      "A client needs a channel. It’s expensive and thread-safe: create one per target at start-up and reuse it.",
    ],
    [
      3,
      "A channel per request opens a new connection every call. That’s a classic performance bug.",
    ],
    [
      5,
      "A stub is cheap and immutable. Its “with” methods return a new stub, and never change the shared one.",
    ],
    [
      10,
      "So set the deadline per call. On the wire it becomes a grpc-timeout header, and the server turns it back into a deadline.",
    ],
    [
      17,
      "Here’s where it silently breaks. The deadline lives in the gRPC Context, which is thread-local. Hop to a pool thread, and it’s gone.",
    ],
    [23, "Wrap the executor with the current Context, and it’s carried over."],
    [
      27,
      "On the server, long work should check whether the call was cancelled, and stop early.",
    ],
    [
      31,
      "Choose values from the user-facing SLO, near each dependency’s p99.9. Shorter than normal latency just turns slow successes into failures.",
    ],
  ],
);

/* ---------- 4. status codes, not exceptions ---------- */
const CODES: [string, string, Tone, number][] = [
  ["INVALID_ARGUMENT", "≈ 400 · bad input", "warn", 3],
  ["NOT_FOUND", "≈ 404", "warn", 5],
  ["FAILED_PRECONDITION", "≈ 400 · wrong state", "warn", 7],
  ["UNAVAILABLE", "≈ 503 · safe to retry", "ok", 10],
  ["DEADLINE_EXCEEDED", "≈ 504 · retry only if idempotent", "info", 14],
  ["UNKNOWN", "you missed a mapping", "bad", 18],
];
const errors = scene(
  "errors",
  "Status codes and interceptors",
  34,
  [
    ...CODES.map(([t, sub, tone, a], i) =>
      box(
        `c${i}`,
        85 + (i % 3) * 375,
        64 + Math.floor(i / 3) * 110,
        360,
        96,
        t,
        { sub, tone, size: 22, keys: enter(a) },
      ),
    ),
    chip(
      "rich",
      85,
      300,
      "🧾 rich errors: google.rpc.Status with BadRequest field violations",
      "info",
      { size: 22, keys: enter(21) },
    ),
    txt(
      "ic",
      85,
      380,
      1110,
      "interceptors wrap every call, like servlet filters",
      22,
      { tone: "ghost", keys: enter(25) },
    ),
    chip("i1", 85, 420, "📈 tracing and metrics", "spring", {
      size: 22,
      keys: enter(25),
    }),
    chip("i2", 430, 420, "🔐 auth: JWT → Context value", "spring", {
      size: 22,
      keys: enter(27),
    }),
    chip("i3", 860, 420, "📝 logging", "spring", { size: 22, keys: enter(29) }),
  ],
  [
    [
      0.3,
      "gRPC errors are status codes, not exceptions. There are seventeen, and a handful matter most.",
    ],
    [3, "Invalid argument is bad input, like a four hundred."],
    [5, "Not found, like a four oh four."],
    [
      7,
      "Failed precondition: the system is in the wrong state, like cancelling a shipped order. Retrying won’t help.",
    ],
    [
      10,
      "Unavailable is the standard “safe to retry” code: the server is down or draining.",
    ],
    [
      14,
      "Deadline exceeded: you ran out of time, but the server may still have done the work. Retry only idempotent calls.",
    ],
    [18, "And unknown means an exception slipped through without a mapping."],
    [
      21,
      "When the client must act on the details, send a rich error with field violations, not a clever description string.",
    ],
    [25, "Interceptors wrap every call, like servlet filters: tracing first,"],
    [
      27,
      "then authentication, which decodes the token and puts the principal in the Context,",
    ],
    [29, "then logging, then your service."],
  ],
);

/* ---------- 5. the retry storm ---------- */
const FIX: [string, number][] = [
  ["① Context.currentContextExecutor(pool): the deadline propagates again", 19],
  ["② a 400 ms cap per hop, still bounded by the inherited deadline", 22],
  ["③ retry only UNAVAILABLE · maxAttempts 2 · retry throttling", 25],
  ["④ inventory checks isCancelled() between query batches", 28],
];
const storm = scene(
  "retry-storm",
  "A retry storm behind a 30-second default",
  38,
  [
    chip(
      "sym",
      85,
      64,
      "🌪️ a 2-minute database slowdown in inventory → a 25-minute checkout outage",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(32, {
            text: "✅ next slowdown: fast errors for 2 minutes, recovered with the database",
            tone: "ok",
          }),
        ],
      },
    ),
    box("e", 85, 130, 200, 96, "edge", {
      sub: "1 s deadline",
      tone: "ok",
      size: 24,
      keys: [...enter(4), ...exit(18.5)],
    }),
    box("o", 305, 130, 380, 96, "orders", {
      sub: "CompletableFuture: no Context",
      tone: "warn",
      size: 24,
      keys: [...enter(6), ...exit(18.5)],
    }),
    box("i", 705, 130, 490, 96, "inventory", {
      sub: "30 s stub deadline “to be safe” × 4 retries",
      tone: "bad",
      size: 24,
      keys: [...enter(9), ...exit(18.5)],
    }),
    txt(
      "math",
      85,
      260,
      1110,
      "each user request that gave up after 1 s left up to **4 × 30 s** of work queued",
      22,
      {
        tone: "warn",
        keys: [...enter(13), ...exit(18.5)],
      },
    ),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. A two-minute database slowdown in inventory became a twenty-five-minute checkout outage. Inventory stayed at full CPU long after the database recovered.",
    ],
    [4, "The edge gave each request one second."],
    [
      6,
      "But orders called inventory from a completable future, on its own pool, with no Context, so no deadline.",
    ],
    [
      9,
      "The stub had a thirty-second deadline “to be safe”, plus four retry attempts.",
    ],
    [
      13,
      "So every request that timed out at the edge left up to two minutes of work queued in inventory. Nearly every answer was thrown away.",
    ],
    [19, "The fix. Wrap the executor, so the deadline propagates again."],
    [
      22,
      "Cap each hop at four hundred milliseconds, still bounded by the inherited deadline.",
    ],
    [25, "Retry only unavailable, at most twice, with retry throttling."],
    [28, "And inventory checks for cancellation between query batches."],
    [
      32,
      "In the next slowdown, checkout returned fast errors for two minutes, and recovered as soon as the database did.",
    ],
  ],
);

const recap = recapScene([
  [
    "⏱  Every call gets a deadline, set per call",
    "Every call gets a deadline.",
  ],
  [
    "🧵  Deadlines travel in io.grpc.Context: wrap executors",
    "Deadlines travel in the Context, so wrap your executors.",
  ],
  [
    "🔌  One channel per target; stubs are cheap",
    "One channel per target, reused.",
  ],
  [
    "🚦  Map exceptions to status codes; UNKNOWN = missed one",
    "Map exceptions to status codes, in one place.",
  ],
  [
    "🔁  Retry only UNAVAILABLE, with throttling",
    "Retry only unavailable, with throttling.",
  ],
  [
    "🔐  Interceptors for auth, tracing and logging",
    "And use interceptors for auth, tracing and logging.",
  ],
]);

const outro = outroScene({
  lab: "Deadline propagation playground",
  blurb: "turn propagation off and watch wasted work grow",
  said: "Now try it yourself: open the deadline propagation playground on The Java Loom, turn propagation off, and watch the wasted work grow.",
});

const spec: ExplainerSpec = {
  slug: "grpc-spring-boot",
  title: "gRPC in Spring Boot",
  subtitle: "Deadlines, status codes and interceptors",
  scenes: [intro, relay, server, deadlines, errors, storm, recap, outro],
};

export default spec;
