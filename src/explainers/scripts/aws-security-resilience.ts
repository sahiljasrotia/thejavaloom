import type { ExplainerSpec } from "../engine";
import {
  arrow,
  at,
  box,
  chip,
  drawIn,
  enter,
  introScene,
  line,
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * AWS security and resilience, explained from zero.
 * The office building's badges, how IAM evaluates a request, roles instead of keys, secrets and KMS,
 * the three-floor VPC, surviving an AZ failure (and the JVM DNS trap), and cross-account AccessDenied.
 */

const intro = introScene({
  title: "AWS Security\n& **Resilience**",
  subtitle: "IAM, roles, VPCs, and losing a data centre",
  emoji: "🪪 🚫 🔑 🏢 🌩️",
  say: [
    [0.3, "AWS security and resilience, explained from zero."],
    [
      3,
      "How every AWS call is allowed or denied, why services never hold keys, and how to survive losing a whole data centre.",
    ],
  ],
});

/* ---------- 1. the badge system ---------- */
const BADGE: [string, string, Tone, number][] = [
  [
    "🪪 role + identity policy",
    "your badge, and the doors it opens",
    "info",
    2,
  ],
  [
    "🚪 resource policy",
    "a door’s own list of who may enter (an S3 bucket policy)",
    "spring",
    6,
  ],
  [
    "🏢 SCPs",
    "management locks whole floors, whatever your badge says",
    "warn",
    10,
  ],
  ["🚫 explicit deny", "a sign saying “never”: beats everything", "bad", 14],
  [
    "⏳ STS",
    "a temporary badge that expires in an hour, not a master key",
    "ok",
    18,
  ],
];
const badges = scene(
  "badges",
  "An office building’s badge system",
  26,
  [
    ...BADGE.map(([t, sub, tone, a], i) =>
      box(`b${i}`, 85, 64 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "IAM is like an office building’s badge system."],
    [
      2,
      "Your badge is a role. Its identity policy lists the doors you may open.",
    ],
    [
      6,
      "Some doors have their own list of who may enter. That’s a resource policy, like an S3 bucket policy.",
    ],
    [
      10,
      "Building management can lock whole floors, whatever your badge says. Those are service control policies.",
    ],
    [
      14,
      "And a sign on a door saying “never”, an explicit deny, beats everything.",
    ],
    [
      18,
      "Services never get a permanent master key. They get a temporary badge from STS that expires in about an hour.",
    ],
  ],
);

/* ---------- 2. evaluation ---------- */
const GATES: [string, string, Tone, number][] = [
  ["① any explicit Deny?", "yes → denied, full stop", "bad", 2],
  [
    "② do the guard rails allow it?",
    "SCPs, permission boundaries · no → denied",
    "warn",
    6,
  ],
  [
    "③ at least one Allow?",
    "no → denied by default (implicit deny)",
    "info",
    10,
  ],
  ["✅ allowed", "", "ok", 14],
];
const evalScene = scene(
  "evaluation",
  "How IAM decides",
  30,
  [
    ...GATES.map(([t, sub, tone, a], i) =>
      box(`g${i}`, 85 + i * 40, 64 + i * 92, 950, 78, t, {
        sub: sub || undefined,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    chip(
      "same",
      85,
      450,
      "🏠 same account: identity OR resource policy allows",
      "ok",
      { size: 22, keys: enter(18) },
    ),
    chip("cross", 85, 510, "🌍 cross-account: BOTH sides must allow", "warn", {
      size: 22,
      keys: enter(22),
    }),
  ],
  [
    [0.3, "For every AWS call, IAM asks three questions, in order."],
    [2, "One: does anything say deny? Then it’s denied, full stop."],
    [6, "Two: do the guard rails above you allow it?"],
    [
      10,
      "Three: does at least one policy say allow? If not, it’s denied by default.",
    ],
    [14, "Only then is the call allowed."],
    [
      18,
      "Within one account, an allow in either the identity policy or the resource policy is enough.",
    ],
    [22, "Across accounts, both sides must allow it."],
  ],
);

/* ---------- 3. roles and secrets ---------- */
const keys = scene(
  "roles-secrets",
  "Roles instead of keys, secrets outside the image",
  33,
  [
    box("bad", 85, 64, 530, 110, "✗ access keys in application.yml", {
      sub: "or environment variables",
      tone: "bad",
      size: 24,
      keys: enter(0.5),
    }),
    box("good", 665, 64, 530, 110, "✓ a role where the code runs", {
      sub: "ECS task · Lambda · EKS pod · EC2",
      tone: "ok",
      size: 24,
      keys: enter(3),
    }),
    chip(
      "sdk",
      85,
      200,
      "🔄 S3Client.create(): the SDK finds the role and refreshes credentials",
      "info",
      { size: 22, keys: enter(7) },
    ),
    chip(
      "tr",
      85,
      260,
      "⚠️ ECS task role (your app) ≠ task execution role (pulls the image)",
      "warn",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "sm",
      85,
      330,
      "🔐 Secrets Manager (rotation) · Parameter Store (config)",
      "spring",
      { size: 22, keys: enter(16) },
    ),
    line(
      "imp",
      395,
      "`spring.config.import: aws-secretsmanager:/prod/orders/db`",
      20,
      { tone: "ghost", keys: enter(19) },
    ),
    chip(
      "kms",
      85,
      440,
      "🗝️ KMS keys have their own policy: read the bucket ≠ decrypt the object",
      "bad",
      { size: 22, keys: enter(23) },
    ),
    chip(
      "lp",
      85,
      500,
      "🎯 least privilege: one role per service, scoped actions and resources",
      "ok",
      { size: 22, keys: enter(28) },
    ),
  ],
  [
    [0.3, "Never put AWS access keys in your config or environment variables."],
    [3, "Attach a role to wherever the code runs."],
    [
      7,
      "The SDK finds that role automatically, and keeps temporary credentials refreshed.",
    ],
    [
      11,
      "On ECS, don’t confuse the task role, which your app uses, with the execution role, which pulls the image.",
    ],
    [
      16,
      "Store passwords in Secrets Manager, which can rotate them, and plain config in Parameter Store.",
    ],
    [19, "Spring loads them at start-up with one line of config."],
    [
      23,
      "The trap: a KMS key has its own policy. A role that may read a bucket may still be unable to decrypt what’s in it.",
    ],
    [
      28,
      "And keep least privilege: one role per service, scoped to what it actually uses.",
    ],
  ],
);

/* ---------- 4. the VPC ---------- */
const FLOORS: [string, string, Tone][] = [
  ["🌐 public floor", "load balancer · NAT gateway", "info"],
  ["☕ app floor", "Spring Boot tasks · only from the load balancer", "spring"],
  ["🗄️ data floor", "the database · only from the app", "java"],
];
const vpc = scene(
  "vpc",
  "A VPC in three floors",
  27,
  [
    ...FLOORS.map(([t, sub, tone], i) =>
      box(`f${i}`, 85, 64 + i * 100, 760, 84, t, {
        sub,
        tone,
        size: 24,
        keys: enter(1 + i * 3),
      }),
    ),
    ...[0, 1].map((i) =>
      arrow(`fa${i}`, 465, 148 + i * 100, 465, 164 + i * 100, {
        tone: "spring",
        keys: drawIn(4 + i * 3),
      }),
    ),
    txt("az", 885, 100, 310, "each floor in 2–3 AZs", 22, {
      tone: "ghost",
      keys: enter(11),
    }),
    chip(
      "sg",
      85,
      380,
      "🛡️ security groups reference each other: “only the app may reach the DB”",
      "ok",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "ep",
      85,
      440,
      "💸 gateway endpoints for S3 and DynamoDB: no NAT charges",
      "info",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "xaz",
      85,
      500,
      "💸 watch cross-AZ traffic: charged per GB, both ways",
      "warn",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [0.3, "Networking is a building with three floors."],
    [1, "The public floor holds only the load balancer and the NAT gateway."],
    [
      4,
      "The app floor holds your Spring Boot tasks, reachable only from the load balancer.",
    ],
    [7, "The data floor holds the database, reachable only from the app."],
    [11, "And each floor exists in two or three availability zones."],
    [
      13,
      "Security groups can reference each other, which is the cleanest way to say “only the app may reach the database”.",
    ],
    [18, "Gateway endpoints for S3 and DynamoDB remove NAT data charges."],
    [
      22,
      "And watch cross-zone traffic, which is charged per gigabyte in both directions.",
    ],
  ],
);

/* ---------- 5. surviving an AZ failure ---------- */
const AZS = ["AZ a", "AZ b", "AZ c"];
const azScene = scene(
  "az-failure",
  "Surviving the loss of a data centre",
  36,
  [
    ...AZS.map((t, i) =>
      box(`az${i}`, 85 + i * 380, 64, 350, 100, t, {
        sub: i === 0 ? "writer DB" : i === 1 ? "standby DB" : "app tasks",
        tone: "ok",
        size: 26,
        keys: [
          ...enter(0.5 + i * 0.3),
          ...(i === 0 ? [at(4, { tone: "bad", sub: "🌩️ power lost" })] : []),
          ...(i === 1 ? [at(8, { tone: "spring", sub: "new writer ✓" })] : []),
        ],
      }),
    ),
    chip(
      "n1",
      85,
      190,
      "📏 capacity for N−1: two zones must carry the load",
      "ok",
      { size: 22, keys: enter(6) },
    ),
    chip(
      "fo",
      85,
      250,
      "🔄 Multi-AZ database fails over in tens of seconds · DNS moves",
      "ok",
      { size: 22, keys: enter(9) },
    ),
    txt(
      "trap",
      85,
      320,
      1110,
      "the Java trap: the JVM **caches DNS**, and the pool keeps connections to the old writer",
      22,
      { tone: "bad", keys: enter(14) },
    ),
    chip("ttl", 85, 370, "⏱ networkaddress.cache.ttl=5", "ok", {
      size: 22,
      keys: enter(20),
    }),
    chip(
      "jdbc",
      85,
      430,
      "🔌 AWS Advanced JDBC Wrapper or RDS Proxy · Hikari evicts broken connections",
      "ok",
      { size: 22, keys: enter(23) },
    ),
    chip(
      "fis",
      85,
      490,
      "🧪 test it with Fault Injection Service before production does",
      "info",
      { size: 22, keys: enter(29) },
    ),
  ],
  [
    [
      0.3,
      "Assume one data centre, one availability zone, will go dark one day.",
    ],
    [4, "Here, the zone holding the database writer loses power."],
    [
      6,
      "Run tasks in at least two zones, with enough spare capacity that the survivors can carry the load.",
    ],
    [
      9,
      "A Multi-AZ database promotes its standby in tens of seconds, and the endpoint’s DNS moves to it.",
    ],
    [
      14,
      "Now the Java-specific trap. The JVM caches DNS, and your connection pool keeps connections to the old writer.",
    ],
    [20, "So set a low DNS cache TTL..."],
    [
      23,
      "and use the AWS advanced JDBC wrapper or RDS Proxy, so failover is fast.",
    ],
    [
      29,
      "And test it with fault injection, before production tests it for you.",
    ],
  ],
);

/* ---------- 6. cross-account AccessDenied ---------- */
const STEPS: [string, string, Tone, number][] = [
  [
    "① who’s calling?",
    "sts:GetCallerIdentity → the right role in account B",
    "info",
    5,
  ],
  [
    "② bucket policy in account A",
    "only allowed A’s principals → implicit deny · add B’s role",
    "warn",
    10,
  ],
  [
    "③ still denied!",
    "objects encrypted with a KMS key in account A",
    "bad",
    17,
  ],
  [
    "④ kms:Decrypt",
    "in the key policy AND the role’s identity policy",
    "ok",
    22,
  ],
];
const cross = scene(
  "access-denied",
  "Cross-account AccessDenied",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🚫 service in account B reads a bucket in account A → AccessDenied",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(27, {
            text: "✅ reads work: identity, bucket and key policies all allow it",
            tone: "ok",
          }),
        ],
      },
    ),
    ...STEPS.map(([t, sub, tone, a], i) =>
      box(`s${i}`, 85, 130 + i * 92, 1110, 78, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    line(
      "tip",
      510,
      "the error message and CloudTrail say which policy type denied",
      20,
      { tone: "ghost", keys: enter(31) },
    ),
  ],
  [
    [
      0.3,
      "A real case. A reporting service in account B must read invoices from a bucket in account A. Every read fails with access denied, though its role allows get object.",
    ],
    [5, "First, who’s calling? The caller identity shows the right role."],
    [
      10,
      "Across accounts, both sides must allow. The bucket policy only allowed account A. Add account B’s role.",
    ],
    [
      17,
      "Still denied! The objects were encrypted with a KMS key in account A.",
    ],
    [
      22,
      "Decrypt must be allowed in the key policy, and in the role’s own policy. After both, reads worked.",
    ],
    [27, "Three policies had to agree."],
    [
      31,
      "Newer error messages, and CloudTrail, tell you which policy type denied.",
    ],
  ],
);

const recap = recapScene([
  [
    "🚫  Explicit deny wins; otherwise you need an allow",
    "An explicit deny wins. Otherwise you need an allow.",
  ],
  [
    "🌍  Cross-account: both sides must allow",
    "Across accounts, both sides must allow.",
  ],
  ["🪪  Roles, never access keys", "Roles, never access keys."],
  ["🗝️  KMS key policies matter", "KMS key policies matter."],
  [
    "🏢  Public, app and data subnets; SG-to-SG rules",
    "Three tiers, with security groups between them.",
  ],
  [
    "🌩️  2–3 AZs, N−1 capacity, low JVM DNS TTL",
    "And two or three zones, with a low DNS cache.",
  ],
]);

const outro = outroScene({
  lab: "IAM evaluation stepper",
  blurb: "step through allow and deny decisions",
  said: "Now try it yourself: open the IAM evaluation stepper on The Java Loom, and step through each decision.",
});

const spec: ExplainerSpec = {
  slug: "aws-security-resilience",
  title: "AWS Security & Resilience",
  subtitle: "IAM, roles, VPCs, and losing a data centre",
  scenes: [intro, badges, evalScene, keys, vpc, azScene, cross, recap, outro],
};

export default spec;
