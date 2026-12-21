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
 * Spring Boot on Kubernetes, explained from zero.
 * The restaurant changing shifts, how a rolling update paces itself, the termination race and its fix,
 * node drains and PodDisruptionBudgets, config and secrets, and 502s on every deploy.
 */

const intro = introScene({
  title: "Spring Boot on\n**Kubernetes**",
  subtitle: "Zero 5xx through deploys and node upgrades",
  emoji: "🍽️ 🔄 🏁 🧱 🔐",
  say: [
    [0.3, "Spring Boot on Kubernetes, explained from zero."],
    [
      3,
      "Deploys, node upgrades and autoscaling happen many times a day. None of them should produce a single error.",
    ],
  ],
});

/* ---------- 1. changing shifts ---------- */
const SHIFT: [string, string, Tone, number][] = [
  ["📋 Deployment", "“always 4 waiters on the floor”", "spring", 2],
  [
    "🔄 rolling update",
    "swap waiters a few at a time · maxSurge / maxUnavailable",
    "info",
    5,
  ],
  ["🙋 readiness", "“I know the menu: send me tables”", "ok", 10],
  [
    "🚪 termination",
    "stop seating them first, then they finish their tables",
    "warn",
    14,
  ],
  [
    "🧱 PodDisruptionBudget",
    "“never leave fewer than 3 waiters working”",
    "bad",
    19,
  ],
];
const shifts = scene(
  "shifts",
  "A restaurant changing shifts",
  27,
  [
    ...SHIFT.map(([t, sub, tone, a], i) =>
      box(`s${i}`, 85, 64 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "Picture a restaurant changing shifts."],
    [
      2,
      "The Deployment is the manager’s plan: always four waiters on the floor.",
    ],
    [
      5,
      "A rolling update swaps old waiters for new ones a few at a time. Max surge is how many extra may be on the floor. Max unavailable is how many may be missing.",
    ],
    [10, "Readiness is a new waiter saying “I know the menu, send me tables”."],
    [
      14,
      "Termination is a waiter going home. Stop seating customers with them first, then let them finish their tables. Get the order wrong, and meals are abandoned.",
    ],
    [
      19,
      "And a disruption budget is the rule: never close a room if it leaves fewer than three waiters working.",
    ],
  ],
);

/* ---------- 2. rollout pacing ---------- */
const PODS = ["v1", "v1", "v1", "v1"];
const rollout = scene(
  "rollout",
  "Rollouts are paced by readiness",
  30,
  [
    ...PODS.map((v, i) =>
      box(`p${i}`, 85 + i * 225, 64, 205, 80, v, {
        tone: "none",
        size: 26,
        keys: [
          ...enter(0.5 + i * 0.2),
          at(6 + i * 3, { tone: "ghost", strike: true }),
        ],
      }),
    ),
    ...PODS.map((_, i) =>
      box(`n${i}`, 85 + i * 225, 160, 205, 80, "v2 starting", {
        tone: "warn",
        size: 22,
        keys: [
          ...enter(3 + i * 3),
          at(5 + i * 3, { tone: "ok", text: "v2 ready ✓" }),
        ],
      }),
    ),
    txt("cfg", 985, 82, 210, "maxSurge 1\nmaxUnavailable 0", 20, {
      tone: "ghost",
      keys: enter(2),
    }),
    chip(
      "cold",
      85,
      280,
      "🥶 “ready” before the JIT warms up → full traffic, cold",
      "warn",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "mrs",
      85,
      340,
      "⏳ minReadySeconds: must stay ready before it counts",
      "ok",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "pd",
      85,
      400,
      "🚨 alert on ProgressDeadlineExceeded · kubectl rollout undo",
      "info",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [
      0.3,
      "Here’s how a rolling update paces itself, with max surge one and max unavailable zero.",
    ],
    [3, "One new pod starts..."],
    [5, "and only when it’s ready is an old pod removed. Then the next."],
    [11, "Capacity never drops below four."],
    [
      17,
      "The catch: if a pod reports ready before Spring and the JIT have warmed up, it takes full traffic cold.",
    ],
    [
      21,
      "Min ready seconds makes a new pod stay ready for a while before it counts.",
    ],
    [
      24,
      "And alert when a rollout stops making progress. Rolling back is one command.",
    ],
  ],
);

/* ---------- 3. the termination race ---------- */
const PRESTOP = `terminationGracePeriodSeconds: 45     # covers preStop + shutdown
lifecycle:
  preStop:
    sleep: { seconds: 10 }             # let routers catch up
# application.yaml
server.shutdown: graceful
spring.lifecycle.timeout-per-shutdown-phase: 25s`;
const race = scene(
  "termination-race",
  "The termination race",
  36,
  [
    box("del", 85, 64, 260, 80, "🗑️ pod deleted", {
      tone: "none",
      size: 24,
      keys: enter(0.5),
    }),
    box(
      "ep",
      455,
      64,
      740,
      64,
      "🚦 endpoints removed → kube-proxy, ingress, mesh update… slowly",
      { tone: "info", size: 20, keys: enter(3) },
    ),
    box("sig", 455, 140, 740, 64, "🛑 SIGTERM → Tomcat stops accepting", {
      tone: "bad",
      size: 20,
      keys: [
        ...enter(5),
        at(20, { tone: "ok", text: "😴 preStop 10 s → then SIGTERM → drain" }),
      ],
    }),
    arrow("a1", 345, 96, 455, 96, { tone: "spring", keys: drawIn(3) }),
    arrow("a2", 345, 116, 455, 172, { tone: "spring", keys: drawIn(5) }),
    txt("par", 85, 230, 1110, "both happen **at the same time**", 24, {
      tone: "warn",
      keys: [...enter(8), ...exit(15)],
    }),
    chip(
      "fail",
      85,
      280,
      "💥 routers still send requests → connection refused, 502",
      "bad",
      { size: 22, keys: [...enter(11), ...exit(15)] },
    ),
    code("src", 85, 230, 1110, codeH(7, 18), PRESTOP, {
      size: 18,
      keys: [
        ...enter(15.5),
        at(16, { hl: 3 }),
        at(23, { hl: 0 }),
        at(27, { hl: 5 }),
        at(31, { hl: -1 }),
      ],
    }),
  ],
  [
    [0.3, "The most common source of errors on deploy is a race."],
    [
      3,
      "When a pod is deleted, it’s removed from the Service’s endpoints, and every router updates, each with its own delay.",
    ],
    [
      5,
      "At the same time, the pod receives SIGTERM, and Tomcat stops accepting connections.",
    ],
    [8, "Both happen at the same time."],
    [
      11,
      "So routers still send requests to a pod that no longer accepts them.",
    ],
    [15.5, "The fix: a pre-stop sleep of about ten seconds."],
    [
      20,
      "Traffic stops arriving first. Only then does Spring receive SIGTERM and drain in-flight requests.",
    ],
    [
      23,
      "The grace period must cover the sleep plus Spring’s shutdown timeout.",
    ],
    [
      27,
      "And turn on graceful shutdown. It’s the default since Spring Boot three point four.",
    ],
  ],
);

/* ---------- 4. node drains and PDBs ---------- */
const drains = scene(
  "drains",
  "Node drains and disruption budgets",
  33,
  [
    box("n1", 85, 64, 530, 150, "🖥️ node A", {
      sub: "3 of 4 replicas",
      tone: "none",
      size: 26,
      keys: [
        ...enter(0.5),
        at(6, { tone: "bad", sub: "drained: 3 evicted at once" }),
      ],
    }),
    box("n2", 665, 64, 530, 150, "🖥️ node B", {
      sub: "1 replica",
      tone: "none",
      size: 26,
      keys: [
        ...enter(1),
        at(8, { tone: "bad", sub: "one pod takes all the load" }),
      ],
    }),
    chip(
      "pdb",
      85,
      250,
      "🧱 PDB maxUnavailable: 1 → eviction API refuses the 2nd, retries later",
      "ok",
      { size: 22, keys: enter(12) },
    ),
    chip(
      "spread",
      85,
      310,
      "🗺️ topologySpreadConstraints: replicas across nodes and zones",
      "ok",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "inv",
      85,
      370,
      "⚠️ PDBs don’t cover crashes, OOMKills or kubectl delete",
      "warn",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "zero",
      85,
      430,
      "✗ minAvailable = replicas blocks node upgrades forever",
      "bad",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [
      0.3,
      "Now node upgrades. Suppose three of four replicas landed on one node.",
    ],
    [6, "The upgrade drains that node, and evicts all three at once."],
    [8, "The last pod takes all the load, and falls over."],
    [
      12,
      "A PodDisruptionBudget fixes it. The eviction API refuses any eviction that would break the budget, and retries later.",
    ],
    [
      17,
      "Topology spread constraints keep replicas across nodes and zones in the first place.",
    ],
    [21, "Budgets only cover voluntary disruptions, not crashes or OOM kills."],
    [
      25,
      "And a budget that allows zero disruptions blocks node upgrades forever.",
    ],
  ],
);

/* ---------- 5. config ---------- */
const config = scene(
  "config",
  "Config and secrets",
  24,
  [
    chip(
      "one",
      85,
      64,
      "📦 one image for every environment: differences live in ConfigMaps",
      "spring",
      { size: 22, keys: enter(0.5) },
    ),
    chip(
      "b64",
      85,
      130,
      "🔓 Secrets are base64, not encrypted: RBAC + an external store",
      "warn",
      { size: 22, keys: enter(5) },
    ),
    chip(
      "ext",
      85,
      190,
      "🔐 AWS Secrets Manager or Vault, via External Secrets",
      "info",
      { size: 22, keys: enter(9) },
    ),
    chip(
      "roll",
      85,
      256,
      "🔄 a ConfigMap change doesn’t restart pods: roll on a checksum",
      "warn",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "scak",
      85,
      322,
      "☸️ Spring Cloud Kubernetes is rarely needed: Services already do discovery",
      "none",
      { size: 22, keys: enter(18) },
    ),
  ],
  [
    [
      0.3,
      "Build one image for every environment. The differences live in ConfigMaps and Secrets.",
    ],
    [5, "Secrets are only base64 encoded, not encrypted. Restrict them..."],
    [9, "and prefer an external store, like AWS Secrets Manager or Vault."],
    [
      13,
      "Changing a ConfigMap doesn’t restart pods, so roll the Deployment when config changes.",
    ],
    [
      18,
      "And you rarely need Spring Cloud Kubernetes. Services already do discovery.",
    ],
  ],
);

/* ---------- 6. 502s on every deploy ---------- */
const FIX: [string, number][] = [
  ["① preStop sleep 10 s · grace period 45 s · shutdown phase 25 s", 15],
  ["② maxSurge 1 · maxUnavailable 0 · minReadySeconds 10", 19],
  ["③ PDB maxUnavailable 1 + topology spread across zones", 23],
];
const incident = scene(
  "deploy-502s",
  "502s on every deploy",
  34,
  [
    chip(
      "sym",
      85,
      64,
      "💥 ~40 × 502 per deploy · a node upgrade caused 3 min of outage",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(28, {
            text: "✅ zero 5xx over the next 50 deploys and 2 cluster upgrades",
            tone: "ok",
          }),
        ],
      },
    ),
    box("c1", 85, 130, 540, 100, "graceful shutdown, but no preStop", {
      sub: "stopped accepting while the ingress still routed",
      tone: "bad",
      size: 22,
      keys: [...enter(4), ...exit(14.5)],
    }),
    box("c2", 655, 130, 540, 100, "4 replicas on 2 nodes (3 + 1)", {
      sub: "no PDB: one drain took three",
      tone: "bad",
      size: 22,
      keys: [...enter(9), ...exit(14.5)],
    }),
    ...FIX.map(([t, a], i) =>
      box(`f${i}`, 85, 130 + i * 86, 1110, 72, t, {
        tone: "ok",
        size: 22,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. Every deploy caused about forty 502 errors, and a node upgrade caused three minutes of outage.",
    ],
    [
      4,
      "The 502s: graceful shutdown was on, but there was no pre-stop sleep, so pods stopped accepting while the ingress still routed to them.",
    ],
    [
      9,
      "The outage: four replicas sat on two nodes, three and one, with no disruption budget. One drain took three at once.",
    ],
    [15, "The fix: a pre-stop sleep, with a grace period that covers it."],
    [19, "A rollout that never drops capacity, with min ready seconds."],
    [23, "And a disruption budget, with replicas spread across zones."],
    [
      28,
      "Result: zero server errors over the next fifty deploys and two cluster upgrades.",
    ],
  ],
);

const recap = recapScene([
  [
    "🔄  maxSurge 1, maxUnavailable 0, minReadySeconds",
    "Roll out without dropping capacity.",
  ],
  [
    "😴  preStop sleep: endpoints and SIGTERM race",
    "Add a pre-stop sleep, because endpoints and SIGTERM race.",
  ],
  [
    "⏱  Grace period > preStop + shutdown timeout",
    "Make the grace period cover both.",
  ],
  [
    "🧱  PDB + topology spread for drains",
    "A disruption budget and topology spread for drains.",
  ],
  [
    "🔐  One image; config in ConfigMaps, secrets external",
    "One image, with config outside it.",
  ],
  ["🚀  Startup probe for slow JVMs", "And a startup probe for slow JVMs."],
]);

const outro = outroScene({
  lab: "Rollout & drain playground",
  blurb: "run a rollout and drain a node",
  said: "Now try it yourself: open the rollout and drain playground on The Java Loom, run a rollout, and drain a node.",
});

const spec: ExplainerSpec = {
  slug: "kubernetes-spring-boot",
  title: "Spring Boot on Kubernetes",
  subtitle: "Zero 5xx through deploys and node upgrades",
  scenes: [
    intro,
    shifts,
    rollout,
    race,
    drains,
    config,
    incident,
    recap,
    outro,
  ],
};

export default spec;
