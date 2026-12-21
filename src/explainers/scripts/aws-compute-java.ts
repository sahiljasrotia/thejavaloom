import type { ExplainerSpec } from "../engine";
import {
  at,
  box,
  chip,
  enter,
  exit,
  introScene,
  line,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Running Java on AWS compute, explained from zero.
 * Places to stay (EC2, Fargate, EKS, Lambda), choosing by traffic shape, Lambda environments and cold starts,
 * SnapStart / provisioned concurrency / native image, Lambda and databases, and the 6-second cold start.
 */

const intro = introScene({
  title: "Java on\n**AWS Compute**",
  subtitle: "EC2, Fargate, EKS, Lambda, and cold starts",
  emoji: "🏠 🏨 ❄️ 📸 🗄️",
  say: [
    [0.3, "Java on AWS compute, explained from zero."],
    [
      3,
      "Where a Spring Boot service should run, and how to tame Lambda cold starts.",
    ],
  ],
});

/* ---------- 1. places to stay ---------- */
const STAY: [string, string, Tone, number][] = [
  [
    "🏠 EC2",
    "renting an apartment: full control, you fix the boiler",
    "none",
    2,
  ],
  [
    "🧳 ECS on Fargate",
    "a serviced apartment: bring your suitcase (the image)",
    "ok",
    6,
  ],
  [
    "🏢 EKS",
    "a serviced block, run with your own rules (Kubernetes)",
    "info",
    10,
  ],
  [
    "🏨 Lambda",
    "a hotel room by the minute · but check-in takes time",
    "warn",
    14,
  ],
];
const stay = scene(
  "places",
  "Places to stay",
  26,
  [
    ...STAY.map(([t, sub, tone, a], i) =>
      box(`p${i}`, 85, 64 + i * 96, 1110, 80, t, {
        sub,
        tone,
        size: 26,
        keys: enter(a),
      }),
    ),
    chip(
      "jvm",
      85,
      460,
      "☕ the JVM is slow to start, then fast for hours",
      "spring",
      { size: 22, keys: enter(19) },
    ),
  ],
  [
    [
      0.3,
      "On AWS, you choose how much of the server you manage. Think of places to stay.",
    ],
    [
      2,
      "EC2 is renting an apartment. Full control, but you fix the boiler, and you pay whether you’re home or not.",
    ],
    [
      6,
      "ECS on Fargate is a serviced apartment. You bring your suitcase, the container image, and someone else runs the building.",
    ],
    [10, "EKS is a serviced block you run with your own rules: Kubernetes."],
    [
      14,
      "And Lambda is a hotel room by the minute. Nothing to manage, but checking in takes time.",
    ],
    [
      19,
      "That matters for Java: the JVM is slow to start, then fast for hours.",
    ],
  ],
);

/* ---------- 2. choosing ---------- */
const choose = scene(
  "choose",
  "Choose by the shape of your traffic",
  27,
  [
    box("steady", 85, 64, 530, 150, "📈 steady all day", {
      sub: "ECS / Fargate (or EKS)\nthe JVM warms up once",
      tone: "ok",
      size: 28,
      keys: enter(1),
    }),
    box("spiky", 665, 64, 530, 150, "⚡ idle, spiky, event-driven", {
      sub: "Lambda\npay per call, cold starts",
      tone: "warn",
      size: 28,
      keys: enter(5),
    }),
    chip(
      "k8s",
      85,
      240,
      "☸️ EKS only when the organisation already runs Kubernetes",
      "info",
      { size: 22, keys: enter(10) },
    ),
    chip(
      "mem",
      85,
      310,
      "🧠 containers: MaxRAMPercentage=75 · explicit G1 or ZGC",
      "none",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "alb",
      85,
      370,
      "⏱ ALB deregistration delay 300 s → about 30 s, + graceful shutdown",
      "none",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "role",
      85,
      430,
      "🪪 a task role, never AWS keys in environment variables",
      "none",
      { size: 22, keys: enter(21) },
    ),
    line(
      "grav",
      505,
      "Graviton (arm64): multi-arch images, usually better price-performance",
      20,
      { tone: "ghost", keys: enter(24) },
    ),
  ],
  [
    [0.3, "The rule of thumb."],
    [
      1,
      "Steady traffic all day goes to containers, on ECS with Fargate. The JVM warms up once and stays fast.",
    ],
    [
      5,
      "Idle, spiky or event-driven work goes to Lambda. You pay per call, but you meet cold starts.",
    ],
    [10, "Choose EKS only when the organisation already runs Kubernetes."],
    [
      13,
      "In containers, size the heap from the task’s memory, and pick the collector explicitly.",
    ],
    [
      17,
      "Lower the load balancer’s deregistration delay from three hundred seconds to about thirty, with graceful shutdown.",
    ],
    [
      21,
      "And give the app a task role. Never put AWS keys in environment variables.",
    ],
    [
      24,
      "Graviton ARM instances usually give better price-performance, with no code changes.",
    ],
  ],
);

/* ---------- 3. Lambda environments ---------- */
const PHASES: [string, number, Tone][] = [
  ["micro-VM", 120, "none"],
  ["JVM start", 200, "java"],
  ["Spring context", 470, "bad"],
  ["handler", 120, "ok"],
];
const lambda = scene(
  "cold-start",
  "Lambda: one request per environment",
  36,
  [
    box("warm", 85, 64, 530, 100, "🔥 a free, warm environment", {
      sub: "runs at once: a warm start",
      tone: "ok",
      size: 24,
      keys: enter(1),
    }),
    box("none", 665, 64, 530, 100, "❄️ none free", {
      sub: "create one: a cold start",
      tone: "bad",
      size: 24,
      keys: enter(4),
    }),
    ...PHASES.reduce<{ x: number; out: ReturnType<typeof box>[] }>(
      (acc, [t, w, tone], i) => {
        acc.out.push(
          box(`ph${i}`, acc.x, 190, w - 6, 70, t, {
            tone,
            size: 20,
            keys: enter(6 + i * 1.2),
          }),
        );
        acc.x += w;
        return acc;
      },
      { x: 85, out: [] },
    ).out,
    txt(
      "sec",
      85,
      270,
      1110,
      "Spring Boot: often 3–6 seconds before your code runs",
      22,
      { tone: "warn", keys: enter(11) },
    ),
    box(
      "conc",
      85,
      330,
      1110,
      80,
      "environments needed ≈ requests/s × duration",
      {
        sub: "200/s × 0.1 s = 20 · a burst to 200/s → ~180 cold starts at once",
        tone: "spring",
        size: 24,
        keys: enter(15),
      },
    ),
    chip(
      "mem",
      85,
      440,
      "🧠 memory buys CPU: ~1 vCPU at 1,769 MB · Java is often cheaper at 1–2 GB",
      "info",
      { size: 22, keys: enter(22) },
    ),
    chip(
      "init",
      85,
      500,
      "🔧 build clients, pools and the context once, in init (init is billed)",
      "ok",
      { size: 22, keys: enter(28) },
    ),
  ],
  [
    [
      0.3,
      "Lambda keeps a pool of copies of your function, called execution environments. Each one serves one request at a time.",
    ],
    [1, "If a warm copy is free, the request runs at once."],
    [4, "If none is free, Lambda creates one. That’s a cold start."],
    [
      6,
      "It starts a micro-VM, then the JVM, then builds the Spring context, and only then runs your handler.",
    ],
    [11, "For Spring Boot, that’s often three to six seconds."],
    [
      15,
      "Environments needed is roughly requests per second, times duration. A burst from twenty to two hundred a second means about a hundred and eighty cold starts at once.",
    ],
    [
      22,
      "Memory buys CPU in Lambda. About one vCPU at seventeen hundred megabytes, so Java functions are often cheaper with more memory, because they finish faster.",
    ],
    [
      28,
      "And build SDK clients, pools and the Spring context once, during init, and reuse them on every warm call.",
    ],
  ],
);

/* ---------- 4. the fixes ---------- */
const FIXES: [string, string, Tone, number][] = [
  [
    "📸 SnapStart",
    "snapshot after init, restore instead of starting · free for Java",
    "ok",
    1,
  ],
  [
    "🔥 provisioned concurrency",
    "pay to keep N warm · request N+1 is still cold",
    "info",
    6,
  ],
  [
    "⚡ GraalVM native image",
    "no JVM to start · long builds, reflection config, no JIT",
    "warn",
    10,
  ],
  ["✂️ do less", "fewer starters · CRT HTTP client · more memory", "none", 14],
];
const fixes = scene(
  "fixes",
  "Three ways to cut cold starts",
  33,
  [
    ...FIXES.map(([t, sub, tone, a], i) =>
      box(`f${i}`, 85, 64 + i * 80, 1110, 68, t, {
        sub,
        tone,
        size: 22,
        keys: enter(a),
      }),
    ),
    txt("snap", 85, 400, 1110, "SnapStart rules", 22, {
      tone: "ghost",
      keys: enter(18),
    }),
    chip(
      "prime",
      85,
      440,
      "🏋️ prime in beforeCheckpoint: the snapshot holds a warmed JVM",
      "ok",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "uniq",
      85,
      500,
      "🎲 no IDs or seeds made in init · refresh connections in afterRestore",
      "warn",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [0.3, "Three main fixes."],
    [
      1,
      "SnapStart runs init once, snapshots the memory, and restores new copies from that snapshot. It’s free for Java.",
    ],
    [
      6,
      "Provisioned concurrency keeps a number of copies always warm. You pay for them, and the request beyond them is still cold.",
    ],
    [
      10,
      "A GraalVM native image has no JVM to start at all. It’s fastest, but builds are long, and you lose the JIT.",
    ],
    [14, "And the free one: do less at start-up."],
    [
      18,
      "With SnapStart, prime it: run real code paths before the checkpoint, so the snapshot holds loaded, compiled classes.",
    ],
    [
      24,
      "And remember that everything made during init is cloned into every copy. Don’t generate IDs or seeds there, and refresh connections after restore.",
    ],
  ],
);

/* ---------- 5. Lambda and databases ---------- */
const db = scene(
  "databases",
  "Lambda and databases",
  24,
  [
    box("burst", 85, 64, 530, 120, "⚡ 500 environments", {
      sub: "each with its own pool",
      tone: "warn",
      size: 26,
      keys: enter(0.5),
    }),
    box("rds", 665, 64, 530, 120, "🗄️ 500+ connections", {
      sub: "the database falls over",
      tone: "bad",
      size: 26,
      keys: enter(3),
    }),
    chip(
      "proxy",
      85,
      220,
      "🔀 RDS Proxy pools connections across environments",
      "ok",
      { size: 22, keys: enter(7) },
    ),
    chip(
      "pool",
      85,
      280,
      "1️⃣ a tiny pool per environment: one or two connections",
      "ok",
      { size: 22, keys: enter(11) },
    ),
    chip("res", 85, 340, "🧢 reserved concurrency caps the burst", "ok", {
      size: 22,
      keys: enter(14),
    }),
    chip(
      "ddb",
      85,
      400,
      "✓ DynamoDB and AWS APIs: no connection problem, reuse the client",
      "info",
      { size: 22, keys: enter(18) },
    ),
  ],
  [
    [
      0.3,
      "One more Lambda trap. A burst creates five hundred environments, each with its own connection pool...",
    ],
    [3, "and five hundred connections can knock over the database."],
    [7, "Put RDS Proxy in front: it pools connections across environments."],
    [11, "Keep each pool tiny, one or two connections."],
    [14, "And cap the function’s concurrency."],
    [
      18,
      "DynamoDB and other AWS APIs don’t have this problem. Just reuse the client.",
    ],
  ],
);

/* ---------- 6. the 6-second cold start ---------- */
const STEPS: [string, number][] = [
  ["① memory 1,024 → 2,048 MB: init ~2.8 s, and cost per request fell", 13],
  ["② CRT HTTP client · two unused starters removed", 17],
  [
    "③ SnapStart on an alias · 200 priming calls · evict connections on restore",
    20,
  ],
  ["④ provisioned concurrency only for the 300 ms SLO endpoint", 25],
];
const incident = scene(
  "six-seconds",
  "A Spring Boot API with 6-second cold starts",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "❄️ pricing API on Lambda: p50 45 ms · p99 6.1 s · spiky traffic",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(30, {
            text: "✅ cold-start p99 6.1 s → about 0.7 s, no big provisioned bill",
            tone: "ok",
          }),
        ],
      },
    ),
    box("m1", 85, 130, 540, 100, "Init Duration 4.2–5.5 s", {
      sub: "CloudWatch REPORT lines",
      tone: "bad",
      size: 24,
      keys: [...enter(4), ...exit(12.5)],
    }),
    box("m2", 655, 130, 540, 100, "~3% of requests cold in bursts", {
      sub: "+800 ms of JIT on the first call",
      tone: "warn",
      size: 22,
      keys: [...enter(8), ...exit(12.5)],
    }),
    ...STEPS.map(([t, a], i) =>
      box(`s${i}`, 85, 130 + i * 84, 1110, 70, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. A pricing API on Lambda: p50 of forty-five milliseconds, but p99 of over six seconds.",
    ],
    [4, "CloudWatch showed init taking four to five and a half seconds."],
    [8, "And about three percent of requests were cold during bursts."],
    [
      13,
      "Step one: double the memory. Init dropped to under three seconds, and cost per request actually fell.",
    ],
    [17, "Two: a lighter HTTP client, and two unused starters removed."],
    [
      20,
      "Three: SnapStart on an alias, primed with two hundred calls, and connections evicted after restore.",
    ],
    [
      25,
      "Four: provisioned concurrency, only for the one endpoint with a strict SLO.",
    ],
    [30, "Result: cold-start p99 fell from six seconds to under one."],
  ],
);

const recap = recapScene([
  [
    "📈  Steady → containers · spiky or events → Lambda",
    "Steady traffic to containers. Spiky work to Lambda.",
  ],
  [
    "⚡  Environments ≈ requests/s × duration",
    "Environments needed is rate times duration.",
  ],
  ["🧠  Lambda memory buys CPU", "In Lambda, memory buys CPU."],
  [
    "📸  SnapStart + priming; fix uniqueness on restore",
    "SnapStart, with priming.",
  ],
  [
    "🔀  RDS Proxy, tiny pools, reserved concurrency",
    "RDS Proxy and tiny pools for databases.",
  ],
  ["🪪  Task roles, never keys", "And roles, never keys."],
]);

const outro = outroScene({
  lab: "Lambda cold-start playground",
  blurb: "send requests and try each fix",
  said: "Now try it yourself: open the Lambda cold start playground on The Java Loom, and try each fix.",
});

const spec: ExplainerSpec = {
  slug: "aws-compute-java",
  title: "Java on AWS Compute",
  subtitle: "EC2, Fargate, EKS, Lambda, and cold starts",
  scenes: [intro, stay, choose, lambda, fixes, db, incident, recap, outro],
};

export default spec;
