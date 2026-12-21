import type { ExplainerSpec } from "../engine";
import {
  at,
  box,
  chip,
  code,
  codeH,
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
 * Spring Cloud and platform concerns, explained from zero.
 * The office building, picking the right layer on Kubernetes, the gateway, sync vs async calls,
 * deployment strategies, and renaming a column without downtime (expand / contract).
 */

const intro = introScene({
  title: "Spring Cloud &\n**the Platform**",
  subtitle: "Gateways, config, discovery, safe deploys",
  emoji: "🏢 🚪 📋 🐤 🗄️",
  say: [
    [0.3, "Spring Cloud and platform concerns, explained from zero."],
    [
      3,
      "Which layer should own routing, discovery and config, and how to ship database changes with no downtime.",
    ],
  ],
});

/* ---------- 1. the office building ---------- */
const OFFICE: [string, string, Tone, number][] = [
  [
    "🚪 API gateway",
    "reception: one entrance, checks badges, sends you to a floor",
    "spring",
    2,
  ],
  [
    "📇 service discovery",
    "the directory: “accounts is on floor 4”, even after a move",
    "info",
    6,
  ],
  [
    "📋 config server",
    "one notice board, not a copy in every office",
    "info",
    10,
  ],
  [
    "☎️ service mesh",
    "secure internal phone lines, with automatic redial",
    "none",
    14,
  ],
  ["🐤 canary deploy", "5% of staff try the new layout first", "ok", 18],
];
const office = scene(
  "office",
  "A platform is like an office building",
  26,
  [
    ...OFFICE.map(([t, sub, tone, a], i) =>
      box(`o${i}`, 85, 64 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "Think of a microservice platform as an office building."],
    [
      2,
      "The API gateway is reception: one entrance, it checks badges, and sends visitors to the right floor.",
    ],
    [
      6,
      "Service discovery is the building directory. It knows where accounts is, even after accounts moves.",
    ],
    [
      10,
      "A config server is the shared notice board, instead of a copy taped inside every office.",
    ],
    [
      14,
      "A service mesh is secure internal phone lines, with automatic redial.",
    ],
    [
      18,
      "And a canary deploy lets five percent of staff try the new layout before everyone moves.",
    ],
  ],
);

/* ---------- 2. pick the right layer ---------- */
const LAYERS: [string, string, string][] = [
  ["discovery", "Eureka, Consul", "Kubernetes Services + DNS"],
  ["config", "Spring Cloud Config", "ConfigMaps · Secrets · Vault"],
  ["retries, mTLS", "Resilience4j", "or a mesh: not both"],
  ["edge, BFF", "Spring Cloud Gateway", "programmable routing"],
  ["messaging", "Spring Cloud Stream", "Kafka / Rabbit binders"],
];
const layer = scene(
  "right-layer",
  "Pick the right layer",
  30,
  [
    txt("h1", 290, 64, 430, "Spring Cloud", 22, {
      tone: "ghost",
      keys: enter(0.5),
    }),
    txt("h2", 760, 64, 435, "on Kubernetes", 22, {
      tone: "ghost",
      keys: enter(0.5),
    }),
    ...LAYERS.flatMap(([k, sc, k8], i) => {
      const a = 2 + i * 3.5;
      const useK8s = i < 2;
      return [
        txt(`k${i}`, 85, 116 + i * 74, 190, k, 22, { keys: enter(a) }),
        box(`s${i}`, 290, 104 + i * 74, 430, 60, sc, {
          tone: useK8s ? "ghost" : "spring",
          size: 22,
          keys: [...enter(a), ...(useK8s ? [at(a + 1, { strike: true })] : [])],
        }),
        box(`p${i}`, 760, 104 + i * 74, 435, 60, k8, {
          tone: useK8s ? "ok" : i === 2 ? "warn" : "none",
          size: 22,
          keys: enter(a + 0.5),
        }),
      ];
    }),
    line(
      "ask",
      490,
      "for each concern: **does the platform already do this well?**",
      22,
      { tone: "spring", keys: enter(22) },
    ),
  ],
  [
    [0.3, "Interviewers want to see that you pick the right layer."],
    [
      2,
      "On Kubernetes, don’t run Eureka just because a tutorial did. Services and DNS already do discovery.",
    ],
    [
      5.5,
      "Config can come from ConfigMaps and Secrets, with Vault for real secrets.",
    ],
    [
      9,
      "Retries and mutual TLS can live in your code or in a service mesh. Pick one, never both.",
    ],
    [
      12.5,
      "Spring Cloud still adds real value at the edge: Spring Cloud Gateway, for programmable routing and backends for frontends...",
    ],
    [16, "and Spring Cloud Stream, for messaging."],
    [22, "For each concern, ask: does the platform already do this well?"],
  ],
);

/* ---------- 3. the gateway ---------- */
const GW = `spring.cloud.gateway.routes:
  - id: orders
    uri: lb://orders-service
    predicates: [ Path=/api/orders/** ]
    filters:
      - name: RequestRateLimiter      # Redis token bucket
      - name: CircuitBreaker          # fallbackUri: forward:/fallback
      - TokenRelay=                   # pass the user's token on`;
const gateway = scene(
  "gateway",
  "Spring Cloud Gateway: the front door",
  30,
  [
    code("src", 85, 64, 1110, codeH(8, 18), GW, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(2, { hl: 3 }),
        at(6, { hl: 5 }),
        at(10, { hl: 6 }),
        at(13, { hl: 7 }),
        at(17, { hl: -1 }),
      ],
    }),
    chip(
      "do",
      85,
      330,
      "✓ routing · auth at the edge · rate limits · CORS · canary routing",
      "ok",
      { size: 22, keys: enter(17) },
    ),
    chip("dont", 85, 390, "✗ no business logic in the gateway", "bad", {
      size: 22,
      keys: enter(21),
    }),
    chip(
      "sync",
      85,
      450,
      "🔄 sync REST or gRPC for queries · async events for workflows",
      "info",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [0.3, "The gateway is your front door."],
    [2, "A route matches a path, like slash api slash orders..."],
    [6, "and applies filters: a rate limiter backed by Redis..."],
    [10, "a circuit breaker with a fallback..."],
    [13, "and token relay, which passes the user’s token on to the service."],
    [
      17,
      "Use it for routing, authentication, rate limits, CORS and canary routing.",
    ],
    [21, "But keep business logic out of it."],
    [
      24,
      "Behind it, use synchronous calls for queries that need an answer, and asynchronous events for workflows.",
    ],
  ],
);

/* ---------- 4. deployment strategies ---------- */
const DEP: [string, string, Tone, number][] = [
  ["🔄 rolling", "replace pods one by one · the default", "none", 1],
  [
    "🔵🟢 blue / green",
    "two full copies · switch at once · instant rollback",
    "info",
    5,
  ],
  ["🐤 canary", "10% → 50% → 100% · automated checks", "ok", 10],
];
const deploys = scene(
  "deploys",
  "Rolling, blue/green, canary",
  27,
  [
    ...DEP.map(([t, sub, tone, a], i) =>
      box(`d${i}`, 85 + i * 380, 64, 350, 150, t, {
        sub,
        tone,
        size: 28,
        keys: enter(a),
      }),
    ),
    chip(
      "argo",
      85,
      250,
      "🤖 Argo Rollouts or Flagger compare errors and latency to the stable version",
      "info",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "ff",
      85,
      310,
      "🚩 feature flags: deploy the code, release the feature later",
      "spring",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "both",
      85,
      380,
      "⚠️ in every strategy, old and new versions run side by side",
      "warn",
      { size: 22, keys: enter(23) },
    ),
  ],
  [
    [0.3, "Three ways to deploy."],
    [1, "Rolling replaces pods one by one. It’s the default."],
    [
      5,
      "Blue green runs two full copies, and switches all traffic at once, so rollback is instant.",
    ],
    [
      10,
      "A canary sends ten percent of traffic to the new version, then fifty, then all of it.",
    ],
    [
      15,
      "Tools like Argo Rollouts compare its error rate and latency to the stable version automatically.",
    ],
    [19, "Feature flags separate deploying code from releasing a feature."],
    [
      23,
      "And in every strategy, old and new versions run side by side for a while. That matters for the database.",
    ],
  ],
);

/* ---------- 5. renaming a column ---------- */
const PHASES: [string, string, string, number][] = [
  ["① expand", "ADD COLUMN delivery_notes", "code still uses the old one", 13],
  [
    "② dual-write",
    "backfill in batches",
    "write both · read new, fall back",
    17,
  ],
  ["③ switch", "no change", "only the new column", 21],
  ["④ contract", "DROP COLUMN shipping_note", "nothing to change", 25],
];
const rename = scene(
  "expand-contract",
  "Renaming a column without downtime",
  39,
  [
    chip(
      "ask",
      85,
      64,
      "🗄️ rename shipping_note → delivery_notes · 6 pods, rolling deploy",
      "info",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(33, {
            text: "✅ every step works with the previous version: rollback stays safe",
            tone: "ok",
          }),
        ],
      },
    ),
    box("alt", 85, 130, 1110, 80, "ALTER TABLE orders RENAME COLUMN …", {
      sub: "runs before the new pods start",
      tone: "warn",
      size: 24,
      keys: [...enter(3), ...exit(12.8)],
    }),
    box("old", 85, 230, 540, 100, "💥 old pods still read shipping_note", {
      sub: "every order read fails",
      tone: "bad",
      size: 22,
      keys: [...enter(6), ...exit(12.8)],
    }),
    box("rb", 655, 230, 540, 100, "💥 rollback is impossible", {
      sub: "old code can’t run on the new schema",
      tone: "bad",
      size: 22,
      keys: [...enter(9), ...exit(12.8)],
    }),
    ...PHASES.map(([t, db, codeTxt, a], i) =>
      box(`ph${i}`, 85, 130 + i * 84, 1110, 72, t, {
        sub: `🗄️ ${db}  ·  💻 ${codeTxt}`,
        tone: i === 3 ? "spring" : "ok",
        size: 24,
        keys: enter(a),
      }),
    ),
    chip("can", 85, 480, "🐤 each release goes out as a canary", "info", {
      size: 22,
      keys: enter(29),
    }),
  ],
  [
    [
      0.3,
      "A real case. Rename a column on a service running six pods with rolling deploys.",
    ],
    [
      3,
      "The obvious way: a migration renames the column before the new pods start.",
    ],
    [
      6,
      "But the old pods are still running, and still query the old name. Every order read fails until the rollout ends.",
    ],
    [
      9,
      "And rollback is impossible, because the old code can’t run against the new schema.",
    ],
    [
      13,
      "Instead, expand: add the new column. The code still uses the old one.",
    ],
    [
      17,
      "Next release: backfill in batches, write both columns, and read the new one, falling back to the old.",
    ],
    [21, "Then switch: only the new column."],
    [25, "Finally, contract: drop the old column."],
    [29, "Ship each release as a canary."],
    [
      33,
      "At every step, both the running version and the previous one work with the schema, so rollback is always safe.",
    ],
  ],
);

const recap = recapScene([
  [
    "🏢  Pick the layer: platform first, Spring Cloud where it adds value",
    "Pick the right layer. Platform first, Spring Cloud where it adds value.",
  ],
  [
    "☸️  On Kubernetes: Services for discovery, ConfigMaps for config",
    "On Kubernetes, use Services and ConfigMaps.",
  ],
  [
    "🚪  Gateway: routing, auth, rate limits; no business logic",
    "The gateway routes, but holds no business logic.",
  ],
  ["🔁  Retries in one layer only", "Retries in one layer only."],
  [
    "🐤  Canary with automated analysis",
    "Canary releases, with automated checks.",
  ],
  [
    "🗄️  Expand → migrate → switch → contract",
    "And expand, migrate, switch, contract.",
  ],
]);

const outro = outroScene({
  lab: "Deployment lab",
  blurb: "roll out a canary and a schema change",
  said: "Now try it yourself: open the deployment lab on The Java Loom, and roll out a canary.",
});

const spec: ExplainerSpec = {
  slug: "spring-cloud",
  title: "Spring Cloud & the Platform",
  subtitle: "Gateways, config, discovery, safe deploys",
  scenes: [intro, office, layer, gateway, deploys, rename, recap, outro],
};

export default spec;
