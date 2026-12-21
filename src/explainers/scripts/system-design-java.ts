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
  introScene,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * System design rounds for Java engineers, explained from zero.
 * The architect's framework, back-of-the-envelope maths, a distributed rate limiter,
 * a URL shortener, trade-offs, and a 45-minute notification-service round.
 */

const intro = introScene({
  title: "System Design Rounds\n**for Java Engineers**",
  subtitle: "A framework, quick maths and worked designs",
  emoji: "🏠 🧮 🚦 🔗 📨",
  say: [
    [0.3, "System design rounds, explained from zero."],
    [
      3,
      "A framework you can repeat, the maths to do out loud, and three worked designs with real Java choices.",
    ],
  ],
});

/* ---------- 1. the architect ---------- */
const STEPS: [string, string, number][] = [
  ["Requirements", "1 · 5–8 min", 4],
  ["Estimates", "2 · 3–5 min", 7],
  ["API & data", "3 · 5–8 min", 9.5],
  ["High level", "4 · 10–15 min", 12],
  ["Deep dives", "5 · 15 min", 14.5],
  ["Wrap-up", "6 · 3–5 min", 17.5],
];
const architect = scene(
  "architect",
  "An architect doesn’t start with walls",
  30,
  [
    ...STEPS.map(([t, sub, a], i) =>
      box(`s${i}`, 85 + i * 188, 64, 170, 100, t, {
        sub,
        tone: i === 0 ? "ok" : i === 4 ? "warn" : "info",
        size: 20,
        keys: enter(a),
      }),
    ),
    chip(
      "q",
      85,
      210,
      "❓ who uses it, how many, read- or write-heavy, latency, consistency",
      "ok",
      { size: 22, keys: enter(4) },
    ),
    chip(
      "hard",
      85,
      270,
      "🔍 spend the deep dive on the 1–2 genuinely hard parts, not the CRUD",
      "warn",
      { size: 22, keys: enter(14.5) },
    ),
    txt(
      "grade",
      85,
      350,
      1110,
      "at 9+ years they grade **judgement**: drive it, state assumptions, quantify, name trade-offs",
      24,
      { tone: "spring", keys: enter(21) },
    ),
  ],
  [
    [
      0.3,
      "A good architect doesn’t start by drawing walls. They ask how many people will live there, what the budget is, and which rooms matter most.",
    ],
    [
      4,
      "So start with requirements. Who uses it, how many, is it read- or write-heavy, and what latency and consistency does it need?",
    ],
    [7, "Then quick estimates,"],
    [9.5, "the API and the data model,"],
    [12, "and a high-level design: the boxes and arrows."],
    [
      14.5,
      "Spend the deep dive on the one or two genuinely hard parts, not on the CRUD.",
    ],
    [17.5, "And wrap up with trade-offs, monitoring, and how it evolves."],
    [
      21,
      "At nine years and up, they’re grading judgement. Drive the conversation, say your assumptions out loud, put numbers on things, and name what you’re giving up.",
    ],
  ],
);

/* ---------- 2. back-of-the-envelope ---------- */
const MATHS: [string, Tone, number][] = [
  ["📅 1 day = 86,400 s ≈ 100,000 s", "info", 0.5],
  [
    "📈 1M requests/day ≈ 12/s · 100M/day ≈ 1,200/s · plan for 2–3× at peak",
    "ok",
    3.5,
  ],
  [
    "⚡ memory 100 ns · SSD read 100 µs · same-DC hop 0.5 ms · cross-region 50–150 ms",
    "spring",
    9,
  ],
  [
    "🖥️ a Spring Boot pod: 1–5K simple req/s · Postgres: 10K+ simple writes/s",
    "java",
    15,
  ],
  [
    "💾 1 KB × 100M rows/day ≈ 100 GB/day ≈ 36 TB a year, before replication",
    "warn",
    20,
  ],
];
const maths = scene(
  "maths",
  "Back-of-the-envelope maths",
  28,
  [
    ...MATHS.map(([t, tone, a], i) =>
      chip(`m${i}`, 85, 64 + i * 64, t, tone, { size: 22, keys: enter(a) }),
    ),
    txt(
      "loud",
      85,
      420,
      1110,
      "do the maths **out loud**: the interviewer grades the reasoning",
      24,
      {
        tone: "spring",
        keys: enter(24),
      },
    ),
  ],
  [
    [0.3, "Now the maths. One day is about a hundred thousand seconds."],
    [
      3.5,
      "So a million requests a day is about twelve a second, and a hundred million is about twelve hundred. Plan for two to three times that at peak.",
    ],
    [
      9,
      "Know the latency ladder: memory in nanoseconds, an SSD read in microseconds, half a millisecond inside a data centre, and fifty to a hundred and fifty across regions.",
    ],
    [
      15,
      "One tuned Spring Boot pod serves a few thousand simple requests a second. A Postgres primary handles ten thousand or more simple writes.",
    ],
    [
      20,
      "And storage: one kilobyte times a hundred million rows a day is about a hundred gigabytes a day, or thirty-six terabytes a year.",
    ],
    [
      24,
      "Do this out loud. They’re grading the reasoning, not the exact number.",
    ],
  ],
);

/* ---------- 3. distributed rate limiter ---------- */
const RL = `public record Decision(boolean allowed, long remaining, Duration retryAfter) {}
final class RedisTokenBucket implements RateLimiter {        // refills lazily on each call
    public Decision tryAcquire(String key, int permits) {
        Limit l = limits.forKey(key);
        List<Long> r = redis.execute(SCRIPT, List.of("rl:{" + key + "}"),   // atomic Lua
            args(l.capacity(), l.refillPerSecond(), clock.millis(), permits));
        return new Decision(r.get(0) == 1, r.get(1), Duration.ofMillis(r.get(2)));
    }
}`;
const limiter = scene(
  "rate-limiter",
  "Worked design: a distributed rate limiter",
  36,
  [
    chip(
      "req",
      85,
      64,
      "🎯 100 requests a minute per API key · under 2 ms overhead · 50 gateway pods",
      "info",
      { size: 22, keys: enter(0.5) },
    ),
    code("src", 85, 114, 1110, codeH(9, 18), RL, {
      size: 18,
      keys: [
        ...enter(4),
        at(4.5, { hl: 0 }),
        at(8, { hl: 1 }),
        at(12, { hl: 4 }),
        at(19, { hl: -1 }),
      ],
    }),
    chip(
      "algo",
      85,
      412,
      "🪣 token bucket allows bursts · a sliding window is smoother",
      "ok",
      {
        size: 22,
        keys: [
          ...enter(8),
          at(29, {
            text: "↩️ reject with 429, Retry-After and RateLimit-Remaining headers",
            tone: "spring",
          }),
        ],
      },
    ),
    chip(
      "atom",
      85,
      466,
      "⚛️ read, refill and take in one Lua script: no race across 50 pods",
      "ok",
      { size: 22, keys: enter(12) },
    ),
    chip(
      "down",
      85,
      520,
      "🔌 Redis down? usually fail open, with conservative per-pod limits",
      "warn",
      { size: 22, keys: enter(19) },
    ),
  ],
  [
    [
      0.3,
      "First worked design: a rate limiter for a public API. A hundred requests a minute per API key, less than two milliseconds of overhead, shared by fifty gateway pods.",
    ],
    [
      4,
      "The decision says allowed or not, how many are left, and when to retry.",
    ],
    [
      8,
      "A token bucket refills lazily on each call. It allows short bursts; a sliding window is smoother, if that matters more.",
    ],
    [
      12,
      "Read, refill and take happen in one Lua script, so Redis runs them atomically, with no race between pods.",
    ],
    [16, "The curly braces keep each key on one cluster slot."],
    [
      19,
      "Decide what happens when Redis is down. Usually you fail open, with conservative limits on each pod.",
    ],
    [
      25,
      "For very hot keys, pre-check locally with Caffeine, and sync with Redis now and then.",
    ],
    [29, "And reject with a four twenty-nine, plus a Retry-After header."],
  ],
);

/* ---------- 4. URL shortener ---------- */
const FLOW: [string, string, Tone, number][] = [
  ["📱 client", "GET /aZ3kq9", "ghost", 4],
  ["🌍 CDN / edge", "most hits end here", "info", 5],
  ["⚡ Redis", "cache-aside", "ok", 6],
  ["🗄️ key-value store", "code → long URL", "spring", 7],
];
const shortener = scene(
  "url-shortener",
  "Worked design: a URL shortener",
  32,
  [
    chip(
      "num",
      85,
      64,
      "✍️ 100 writes/s · 📖 10K reads/s · 16 billion URLs ≈ 8 TB over 5 years",
      "info",
      { size: 22, keys: enter(0.5) },
    ),
    ...FLOW.map(([t, sub, tone, a], i) =>
      box(`b${i}`, 85 + i * 290, 130, 240, 100, t, {
        sub,
        tone,
        size: 22,
        keys: enter(a),
      }),
    ),
    ...[0, 1, 2].map((i) =>
      arrow(`a${i}`, 330 + i * 290, 180, 370 + i * 290, 180, {
        tone: "spring",
        keys: drawIn(4.6 + i),
      }),
    ),
    chip(
      "id",
      85,
      270,
      "🔢 ID: base62, 7 characters ≈ 3.5 trillion codes · block ranges or Snowflake",
      "ok",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "hash",
      85,
      330,
      "🚫 don’t hash the URL: collisions, and codes people can guess",
      "bad",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "301",
      85,
      390,
      "↪️ 301 is cached by browsers, so you lose analytics · 302 sees every click",
      "warn",
      { size: 22, keys: enter(20.5) },
    ),
    chip(
      "kafka",
      85,
      450,
      "📊 clicks go to Kafka asynchronously · the redirect never waits",
      "info",
      { size: 22, keys: enter(26) },
    ),
  ],
  [
    [
      0.3,
      "The classic warm-up: a URL shortener. A hundred writes a second, ten thousand reads, so a hundred to one. Over five years that’s about sixteen billion URLs, around eight terabytes.",
    ],
    [
      4,
      "Reads are the whole game. An edge cache and Redis absorb most of them, because a few links get almost all the clicks.",
    ],
    [
      11,
      "For the code, base sixty-two of a sixty-four-bit ID. Seven characters gives three and a half trillion codes. Each pod can reserve blocks of IDs, or use Snowflake-style IDs.",
    ],
    [17, "Don’t hash the URL. You get collisions, and codes people can guess."],
    [
      20.5,
      "Then a real trade-off. A three-oh-one is cached by browsers, so you stop seeing clicks. A three-oh-two keeps your analytics, at the cost of more traffic.",
    ],
    [
      26,
      "Clicks go to Kafka asynchronously, so a redirect never waits for analytics.",
    ],
  ],
);

/* ---------- 5. the 45-minute notification round ---------- */
const PIPE: [string, string, Tone, number][] = [
  ["🛂 API", "idempotency key · 202", "info", 9],
  ["📨 Kafka", "otp · transactional · marketing", "spring", 11],
  ["⚙️ channel workers", "preferences · templates", "ok", 13],
  ["📤 providers", "SES · Twilio · FCM", "java", 15],
];
const notify = scene(
  "notification-round",
  "A 45-minute round: notifications",
  40,
  [
    chip(
      "req",
      85,
      64,
      "🎯 email, SMS, push · 50M a day, 5× peaks · OTPs in under 10 s · no duplicates",
      "info",
      { size: 22, keys: enter(0.5) },
    ),
    chip(
      "est",
      85,
      120,
      "🧮 50M ÷ 86,400 ≈ 600/s average · about 3,000/s at peak",
      "ok",
      { size: 22, keys: enter(5) },
    ),
    ...PIPE.map(([t, sub, tone, a], i) =>
      box(`p${i}`, 85 + i * 290, 186, 240, 100, t, {
        sub,
        tone,
        size: 22,
        keys: enter(a),
      }),
    ),
    ...[0, 1, 2].map((i) =>
      arrow(`a${i}`, 330 + i * 290, 236, 370 + i * 290, 236, {
        tone: "spring",
        keys: drawIn(10.6 + i * 2),
      }),
    ),
    chip(
      "prio",
      85,
      320,
      "🚦 separate topics: a marketing blast can’t delay an OTP",
      "ok",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "out",
      85,
      380,
      "🔌 circuit breaker per provider · fail over to a second SMS provider",
      "warn",
      { size: 22, keys: enter(23) },
    ),
    chip(
      "dup",
      85,
      440,
      "🔁 record (notificationId, channel) before sending · retries never double-send",
      "ok",
      { size: 22, keys: enter(28) },
    ),
    chip(
      "slo",
      85,
      500,
      "📈 SLOs: p99 OTP latency, delivery rate · alert on consumer lag",
      "spring",
      { size: 22, keys: enter(33) },
    ),
  ],
  [
    [
      0.3,
      "Now a full round. Design a notification service. First, ask. Email, SMS and push, fifty million a day, five-times peaks during sales, OTPs in under ten seconds, and no duplicates.",
    ],
    [
      5,
      "Estimate: fifty million over eighty-six thousand seconds is about six hundred a second, and three thousand at peak.",
    ],
    [
      9,
      "The API checks an idempotency key, stores the request, and answers two-oh-two.",
    ],
    [11, "Kafka topics split by priority, partitioned by user."],
    [13, "Channel workers apply preferences and templates,"],
    [15, "and provider adapters send through SES, Twilio or FCM."],
    [
      18,
      "Deep dive one: priority. Separate topics and consumer groups, so a marketing blast can never delay a password reset.",
    ],
    [
      23,
      "Two: provider outages. A circuit breaker per provider, failover to a second SMS provider, and a dead-letter topic after a few tries.",
    ],
    [
      28,
      "Three: duplicates. Record the notification and channel before sending, so a retry never sends twice.",
    ],
    [
      33,
      "Wrap up with SLOs and monitoring. And narrate your choices: I’m splitting topics by priority, because the real risk is a marketing blast delaying OTPs.",
    ],
  ],
);

/* ---------- 6. trade-offs ---------- */
const TRADE: [string, Tone, number][] = [
  [
    "⚖️ consistency vs availability: “I’m choosing availability here, because…”",
    "info",
    0.5,
  ],
  [
    "🔁 read replicas → replication lag → read-your-writes from the primary",
    "warn",
    5,
  ],
  [
    "🗄️ SQL for transactions · key-value for hot lookups · search engine for text",
    "ok",
    10,
  ],
  [
    "🧯 always: timeouts, retries, idempotency, dead letters, back-pressure",
    "spring",
    15,
  ],
  [
    "🚩 pitfalls: boxes before requirements, buzzword soup, 20 minutes on CRUD",
    "bad",
    20,
  ],
];
const tradeoffs = scene(
  "trade-offs",
  "Name the trade-offs",
  28,
  [
    ...TRADE.map(([t, tone, a], i) =>
      chip(`t${i}`, 85, 64 + i * 64, t, tone, { size: 22, keys: enter(a) }),
    ),
  ],
  [
    [
      0.3,
      "Every choice costs something. Seniors say what they’re giving up, and why.",
    ],
    [
      5,
      "Read replicas add lag. So send a user’s reads to the primary just after their own write, and they always see their change.",
    ],
    [
      10,
      "Pick storage by access pattern: SQL for transactions, key-value for hot lookups, a search engine for text.",
    ],
    [
      15,
      "Always cover failure: timeouts, retries, idempotency, dead letters and back-pressure.",
    ],
    [
      20,
      "And avoid the classic mistakes: drawing boxes before requirements, naming technologies with no reason, and spending twenty minutes on the easy CRUD.",
    ],
  ],
);

const recap = recapScene([
  [
    "❓  Requirements and scale before boxes",
    "Requirements and scale before boxes.",
  ],
  [
    "🧮  1M/day ≈ 12/s · peak 2–3× · do the maths out loud",
    "Do the maths out loud.",
  ],
  [
    "🚦  Rate limiter: token bucket in Redis, atomic Lua, fail open",
    "A rate limiter is a token bucket in Redis, updated atomically.",
  ],
  [
    "🔗  URL shortener: base62 IDs, cache the reads, 301 vs 302",
    "A URL shortener lives on caching.",
  ],
  [
    "📨  Priority topics, idempotency, circuit breakers, SLOs",
    "Notifications need priorities, idempotency and circuit breakers.",
  ],
  ["⚖️  Name what you give up, and why", "And always name the trade-off."],
]);

const outro = outroScene({
  lab: "Rate limiter playground",
  blurb: "burst traffic, compare algorithms, take Redis down",
  said: "Now try it yourself: open the rate limiter playground on The Java Loom, send a burst, compare the algorithms, and see what happens when Redis goes down.",
});

const spec: ExplainerSpec = {
  slug: "system-design-java",
  title: "System Design Rounds for Java Engineers",
  subtitle: "A framework, quick maths and worked designs",
  scenes: [
    intro,
    architect,
    maths,
    limiter,
    shortener,
    notify,
    tradeoffs,
    recap,
    outro,
  ],
};

export default spec;
