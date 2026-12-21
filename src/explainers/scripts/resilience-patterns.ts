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
 * Resilience patterns, explained from zero.
 * The busy restaurant, the cascade, timeouts and retry storms, the circuit breaker's three states,
 * bulkheads and fallbacks, and the recommendations outage that took down checkout.
 */

const intro = introScene({
  title: "Resilience\n**Patterns**",
  subtitle: "Timeouts, retries, circuit breakers, bulkheads",
  emoji: "📞 ⏱ 🔁 🔌 🧱",
  say: [
    [0.3, "Resilience patterns, explained from zero."],
    [
      3,
      "Why one slow service can take down everything above it, and the four tools that stop it.",
    ],
  ],
});

/* ---------- 1. the busy restaurant ---------- */
const TOOLS: [string, string, Tone, number][] = [
  ["⏱ timeout", "hang up after 30 s, don’t hold forever", "info", 3],
  [
    "🔁 retry with back-off + jitter",
    "try again later, not the same second as everyone",
    "warn",
    7,
  ],
  [
    "🔌 circuit breaker",
    "ten busy tones? stop calling for half an hour",
    "bad",
    12,
  ],
  ["🧱 bulkhead", "a separate line for the taxi company", "spring", 17],
  ["🍲 fallback", "can’t get through? eat yesterday’s leftovers", "ok", 21],
];
const restaurant = scene(
  "restaurant",
  "Calling a busy restaurant",
  27,
  [
    chip("ph", 85, 64, "📞 the line is busy...", "none", {
      size: 24,
      keys: enter(0.5),
    }),
    ...TOOLS.map(([t, sub, tone, a], i) =>
      box(`t${i}`, 85, 130 + i * 84, 1110, 72, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "You’re calling a busy restaurant."],
    [
      3,
      "A timeout: you hang up after thirty seconds, instead of holding forever and doing nothing else.",
    ],
    [
      7,
      "A retry with back-off and jitter: you try again in a minute, then a few minutes, and not at the same second as everyone else.",
    ],
    [
      12,
      "A circuit breaker: after ten busy tones, you stop calling for half an hour, then try once.",
    ],
    [
      17,
      "A bulkhead: a separate phone line for the taxi company, so a jammed restaurant line can’t stop you getting a taxi.",
    ],
    [
      21,
      "And a fallback: if you can’t get through, you eat yesterday’s leftovers, instead of going hungry.",
    ],
  ],
);

/* ---------- 2. the cascade ---------- */
const CHAIN: [string, number][] = [
  ["A · edge", 9],
  ["B · checkout", 5],
  ["C · recommendations", 1],
];
const cascade = scene(
  "cascade",
  "How one slow service becomes an outage",
  27,
  [
    ...CHAIN.map(([t, a], i) =>
      box(`c${i}`, 85 + i * 380, 64, 350, 100, t, {
        tone: "ok",
        size: 26,
        keys: [
          ...enter(0.5 + i * 0.3),
          at(a, {
            tone: i === 2 ? "warn" : "bad",
            sub:
              i === 2
                ? "🐢 slow database"
                : i === 1
                  ? "threads all waiting on C"
                  : "users see errors",
          }),
        ],
      }),
    ),
    ...[0, 1].map((i) =>
      arrow(`ca${i}`, 437 + i * 380, 114, 463 + i * 380, 114, {
        tone: "spring",
        keys: drawIn(1 + i * 0.3),
      }),
    ),
    txt(
      "back",
      85,
      190,
      1110,
      "the failure travels **upstream**, toward your users",
      24,
      { tone: "warn", keys: enter(12) },
    ),
    chip("f1", 85, 260, "⏱ timeouts and 🧱 bulkheads stop it spreading", "ok", {
      size: 22,
      keys: enter(15),
    }),
    chip("f2", 85, 320, "🔌 circuit breakers give C room to recover", "ok", {
      size: 22,
      keys: enter(18),
    }),
    chip("f3", 85, 380, "🔁 bad retries make it worse: a retry storm", "bad", {
      size: 22,
      keys: enter(21),
    }),
  ],
  [
    [0.3, "Here’s the failure everyone should understand."],
    [1, "Service C slows down."],
    [5, "B’s threads wait on C, and B’s thread pool fills."],
    [9, "A’s calls to B time out, and A’s users see errors."],
    [
      12,
      "A small slowdown deep in the system becomes a full outage at the edge.",
    ],
    [15, "Timeouts and bulkheads stop the spread."],
    [18, "Circuit breakers give C room to recover."],
    [21, "And retries done badly make it worse."],
  ],
);

/* ---------- 3. timeouts and retries ---------- */
const retries = scene(
  "retries",
  "Timeouts first, then careful retries",
  33,
  [
    chip(
      "to",
      85,
      64,
      "⏱ every remote call: a connect and a read timeout · defaults are often infinite",
      "info",
      { size: 22, keys: enter(0.5) },
    ),
    chip(
      "p99",
      85,
      124,
      "📏 size it from the dependency’s p99, not “30 seconds”",
      "info",
      { size: 22, keys: enter(5) },
    ),
    txt(
      "only",
      85,
      196,
      1110,
      "retry only **idempotent** calls, on **transient** errors: connect failures, 503, 429 · never a 400",
      22,
      { tone: "warn", keys: enter(9) },
    ),
    ...[0, 1, 2, 3].map((i) =>
      box(`l${i}`, 85 + i * 280, 260, 250, 80, `layer ${i + 1}`, {
        sub: "3 attempts",
        tone: "warn",
        size: 22,
        keys: [...enter(14 + i * 0.5)],
      }),
    ),
    box(
      "storm",
      85,
      360,
      1110,
      70,
      "3 × 3 × 3 × 3 = 81 calls for one user request",
      { tone: "bad", size: 26, keys: enter(17) },
    ),
    chip(
      "fix",
      85,
      455,
      "✓ one layer retries · back-off + jitter · a retry budget",
      "ok",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "Timeouts come first. Every remote call needs a connect timeout and a read timeout, and the defaults are often infinite.",
    ],
    [5, "Size them from the dependency’s p99, plus a margin."],
    [
      9,
      "Retry only calls that are safe to repeat, and only on transient errors. Never retry a bad request.",
    ],
    [14, "Now picture four layers, each retrying three times."],
    [
      17,
      "One user request becomes eighty-one calls, exactly when the dependency is weakest. That’s a retry storm.",
    ],
    [
      22,
      "So retry in one layer only, with exponential back-off and jitter, and cap retries with a budget.",
    ],
  ],
);

/* ---------- 4. the circuit breaker ---------- */
const breaker = scene(
  "breaker",
  "The circuit breaker’s three states",
  33,
  [
    box("closed", 85, 64, 330, 120, "🟢 CLOSED", {
      sub: "calls pass · results logged",
      tone: "ok",
      size: 28,
      keys: [...enter(0.5), at(4, { glow: true }), at(8, { glow: false })],
    }),
    box("open", 475, 64, 330, 120, "🔴 OPEN", {
      sub: "fail fast · no calls sent",
      tone: "bad",
      size: 28,
      keys: [...enter(7), at(8, { glow: true }), at(14, { glow: false })],
    }),
    box("half", 865, 64, 330, 120, "🟡 HALF-OPEN", {
      sub: "a few trial calls",
      tone: "warn",
      size: 28,
      keys: [...enter(13), at(14, { glow: true }), at(20, { glow: false })],
    }),
    arrow("ab", 415, 124, 475, 124, { tone: "bad", keys: drawIn(7) }),
    arrow("ac", 805, 124, 865, 124, { tone: "warn", keys: drawIn(13) }),
    txt("t1", 85, 200, 330, "50% failed or slow, after 20 calls", 20, {
      tone: "ghost",
      keys: enter(4),
    }),
    txt("t2", 475, 200, 330, "wait 20 s", 20, {
      tone: "ghost",
      keys: enter(11),
    }),
    txt("t3", 865, 200, 330, "pass → CLOSED · fail → OPEN", 20, {
      tone: "ghost",
      keys: enter(16),
    }),
    chip("slow", 85, 270, "🐢 count slow calls too, not just errors", "warn", {
      size: 22,
      keys: enter(21),
    }),
    chip(
      "win",
      85,
      330,
      "📊 a big enough window, so a few errors don’t make it flap",
      "info",
      { size: 22, keys: enter(24) },
    ),
    chip(
      "alert",
      85,
      390,
      "🔔 alert when it opens: a fallback can hide an outage",
      "bad",
      { size: 22, keys: enter(28) },
    ),
  ],
  [
    [
      0.3,
      "A circuit breaker starts closed. Calls pass through, and their outcomes are recorded in a sliding window.",
    ],
    [4, "Once enough calls have been seen, and too many fail or are slow..."],
    [
      7,
      "it opens. Calls now fail immediately, freeing threads and giving the dependency a break.",
    ],
    [11, "After a wait..."],
    [13, "it goes half-open, and lets a few trial calls through."],
    [16, "If they succeed, it closes. If they fail, it opens again."],
    [
      21,
      "Count slow calls, not just errors. A dependency that answers in five seconds is as bad as one that fails.",
    ],
    [
      24,
      "Use a big enough window, so a handful of errors doesn’t make it flap.",
    ],
    [
      28,
      "And alert when it opens, because a fallback can quietly hide an outage.",
    ],
  ],
);

/* ---------- 5. the checkout outage ---------- */
const FIX = `@CircuitBreaker(name = "recs", fallbackMethod = "noRecs")
@Bulkhead(name = "recs")                 // max 20 concurrent calls
public List<Product> recommendations(String userId) { ... }

List<Product> noRecs(String userId, Throwable t) { return List.of(); }`;
const outage = scene(
  "checkout-outage",
  "The recommendations outage that took down checkout",
  42,
  [
    chip(
      "sym",
      85,
      64,
      "💥 recommendations DB slow for 10 min → checkout returns 503 for everyone",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(37, {
            text: "✅ next incident: checkout 100% up · the “you may also like” box is empty",
            tone: "ok",
          }),
        ],
      },
    ),
    box("n1", 85, 130, 350, 90, "no read timeout", {
      sub: "default RestTemplate",
      tone: "bad",
      size: 24,
      keys: [...enter(4), ...exit(16)],
    }),
    box("n2", 465, 130, 350, 90, "200 / 200 threads stuck", {
      sub: "30–60 s each",
      tone: "bad",
      size: 24,
      keys: [...enter(7), ...exit(16)],
    }),
    box("n3", 845, 130, 350, 90, "3 client retries", {
      sub: "tripled the load",
      tone: "bad",
      size: 24,
      keys: [...enter(11), ...exit(16)],
    }),
    code("src", 85, 130, 1110, codeH(5, 18), FIX, {
      size: 18,
      keys: [
        ...enter(16.5),
        at(17, { hl: 0 }),
        at(21, { hl: 1 }),
        at(24, { hl: 4 }),
        at(28, { hl: -1 }),
      ],
    }),
    chip(
      "rt",
      85,
      330,
      "⏱ 300 ms read timeout on the HTTP client · retries for recommendations: 0",
      "info",
      { size: 22, keys: enter(28) },
    ),
    txt(
      "cls",
      85,
      400,
      1110,
      "classify: 💳 payment required, retried once with a key · ✨ recommendations optional",
      22,
      { tone: "ghost", keys: enter(32) },
    ),
  ],
  [
    [
      0.3,
      "A real case. The recommendations database was slow for ten minutes, and checkout returned errors for everyone.",
    ],
    [4, "Checkout called recommendations with no read timeout."],
    [
      7,
      "At three hundred requests a second, all two hundred Tomcat threads were stuck within seconds.",
    ],
    [
      11,
      "And clients retried three times, tripling the load on a service that was already struggling.",
    ],
    [16.5, "The fix: a circuit breaker with a slow-call threshold..."],
    [
      21,
      "a bulkhead, so at most twenty threads can ever wait on recommendations...",
    ],
    [24, "and a fallback that returns an empty list. The page still renders."],
    [
      28,
      "Plus a three hundred millisecond timeout on the HTTP client itself, and no retries for an optional call.",
    ],
    [
      32,
      "Classify every dependency. Payment is required, and retried once with an idempotency key. Recommendations are optional.",
    ],
    [
      37,
      "In the next incident, checkout stayed fully up. The “you may also like” box was simply empty.",
    ],
  ],
);

const recap = recapScene([
  [
    "⏱  A timeout on every remote call, from the p99",
    "A timeout on every remote call, sized from the p99.",
  ],
  [
    "🔁  Retry idempotent, transient failures, in one layer",
    "Retry only idempotent, transient failures, in one layer.",
  ],
  [
    "🎲  Exponential back-off with jitter",
    "Back off exponentially, with jitter.",
  ],
  [
    "🔌  Breaker: closed → open → half-open; count slow calls",
    "A circuit breaker counts slow calls too.",
  ],
  ["🧱  Bulkhead per dependency", "A bulkhead for each dependency."],
  [
    "🍲  Cheap, local fallbacks, and an alert",
    "And cheap, local fallbacks, with an alert.",
  ],
]);

const outro = outroScene({
  lab: "Resilience playground",
  blurb: "break a dependency and watch the breaker",
  said: "Now try it yourself: open the resilience playground on The Java Loom, break a dependency, and watch the circuit breaker.",
});

const spec: ExplainerSpec = {
  slug: "resilience-patterns",
  title: "Resilience Patterns",
  subtitle: "Timeouts, retries, circuit breakers, bulkheads",
  scenes: [intro, restaurant, cascade, retries, breaker, outage, recap, outro],
};

export default spec;
