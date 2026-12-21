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
 * JVM resources on Kubernetes, explained from zero.
 * The shared office kitchen, requests vs limits, CFS throttling in 100 ms periods, what the JVM thinks
 * its CPU count is, start-up and probes, the HPA, and p99 spikes at 35% CPU.
 */

const intro = introScene({
  title: "The JVM on\n**Kubernetes**",
  subtitle: "Requests, limits, throttling and autoscaling",
  emoji: "🍳 ⏲️ 🧊 🔢 📈",
  say: [
    [0.3, "The JVM on Kubernetes, explained from zero."],
    [
      3,
      "Why a service at thirty-five percent CPU can still be slow, and how requests and limits change the way Java behaves.",
    ],
  ],
});

/* ---------- 1. the office kitchen ---------- */
const KITCHEN: [string, string, Tone, number][] = [
  [
    "🪑 request",
    "the seat booked for you: the scheduler only counts bookings",
    "info",
    2,
  ],
  [
    "⏲️ CPU limit",
    "a hob timer: use your 100 ms of cooking early, then wait",
    "warn",
    7,
  ],
  [
    "🧊 memory limit",
    "the fridge: overfill it and you’re thrown out (OOMKilled, 137)",
    "bad",
    13,
  ],
  [
    "👩‍🍳 autoscaler",
    "adds cooks by how busy they look vs their booked seat",
    "spring",
    18,
  ],
];
const kitchen = scene(
  "kitchen",
  "A shared office kitchen",
  26,
  [
    ...KITCHEN.map(([t, sub, tone, a], i) =>
      box(`k${i}`, 85, 64 + i * 104, 1110, 88, t, {
        sub,
        tone,
        size: 26,
        keys: enter(a),
      }),
    ),
  ],
  [
    [0.3, "Think of a node as a shared office kitchen."],
    [
      2,
      "Your request is the seat booked for you. The scheduler only looks at bookings, never at how much people actually cook.",
    ],
    [
      7,
      "The CPU limit is a timer on your hob. In every hundred milliseconds, you may cook for a fixed amount. Use it up early, and the hob switches off until the next period.",
    ],
    [
      13,
      "The memory limit is your fridge. Overfill it, and the kernel throws you out on the spot: OOM killed, exit code one three seven.",
    ],
    [
      18,
      "And the autoscaler adds cooks based on how busy they look, compared with their booked seat.",
    ],
  ],
);

/* ---------- 2. requests vs limits ---------- */
const GRID: [string, string, string, Tone, Tone][] = [
  [
    "request",
    "scheduling + fair share when busy",
    "scheduling + eviction order",
    "info",
    "info",
  ],
  [
    "limit",
    "throttling: the app slows down",
    "OOMKill: the container dies",
    "warn",
    "bad",
  ],
  [
    "advice",
    "request = steady use · generous or no limit",
    "request = limit · heap ~70–75%",
    "ok",
    "ok",
  ],
];
const grid = scene(
  "requests-limits",
  "Requests vs limits",
  27,
  [
    txt("h1", 300, 64, 440, "🔥 CPU", 24, { tone: "ghost", keys: enter(0.5) }),
    txt("h2", 760, 64, 435, "🧠 memory", 24, {
      tone: "ghost",
      keys: enter(0.5),
    }),
    ...GRID.flatMap(([k, cpu, mem, t1, t2], i) => {
      const a = [1, 6, 15][i];
      return [
        txt(`r${i}`, 85, 134 + i * 110, 200, k, 24, { keys: enter(a) }),
        box(`c${i}`, 300, 110 + i * 110, 440, 90, cpu, {
          tone: t1,
          size: 22,
          keys: enter(a + 0.5),
        }),
        box(`m${i}`, 760, 110 + i * 110, 435, 90, mem, {
          tone: t2,
          size: 22,
          keys: enter(a + (i === 1 ? 4 : 1)),
        }),
      ];
    }),
  ],
  [
    [0.3, "Requests and limits mean different things for CPU and memory."],
    [
      1,
      "A request is used for scheduling. For CPU, it’s also your fair share when the node is busy.",
    ],
    [6, "A CPU limit means throttling: the app just slows down."],
    [10, "A memory limit is a hard wall: cross it, and the container dies."],
    [
      15,
      "So for latency-critical JVMs: a CPU request at steady-state usage, with a generous limit or none.",
    ],
    [
      20,
      "And for memory, request equals limit, with the heap at about seventy-five percent of it.",
    ],
  ],
);

/* ---------- 3. throttling ---------- */
const PERIODS = 4;
const throttle = scene(
  "throttling",
  "CPU throttling: out of quota, not out of CPU",
  33,
  [
    txt(
      "lim",
      85,
      64,
      1110,
      "limit 1 CPU = 100 ms of CPU time per 100 ms, **summed across all threads**",
      22,
      { tone: "info", keys: enter(0.5) },
    ),
    ...Array.from({ length: PERIODS }, (_, i) => [
      box(`run${i}`, 85 + i * 280, 120, 70, 90, "🔥", {
        tone: "warn",
        size: 26,
        keys: enter(5 + i * 0.6),
      }),
      box(`frz${i}`, 155 + i * 280, 120, 190, 90, "🧊 frozen 75 ms", {
        tone: "bad",
        size: 20,
        keys: enter(5.3 + i * 0.6),
      }),
    ]).flat(),
    txt(
      "gc",
      85,
      230,
      1110,
      "4 busy threads (GC, JIT, requests) burn the quota in 25 ms",
      22,
      { tone: "warn", keys: enter(9) },
    ),
    chip(
      "avg",
      85,
      290,
      "📊 average CPU: 30% · throttled in half the periods",
      "bad",
      { size: 22, keys: enter(14) },
    ),
    chip(
      "alert",
      85,
      350,
      "🔔 alert on throttled periods ÷ periods, not average CPU",
      "ok",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "fix",
      85,
      410,
      "✓ latency-critical: no CPU limit, or 2–4× the request",
      "ok",
      { size: 22, keys: enter(24) },
    ),
    line(
      "tight",
      490,
      "must keep tight limits? size the JVM to them: fewer GC threads, slower start",
      20,
      { tone: "ghost", keys: enter(28) },
    ),
  ],
  [
    [
      0.3,
      "A CPU limit becomes a quota per hundred milliseconds, summed across every thread.",
    ],
    [
      5,
      "On a big node, four busy threads, say parallel GC, the JIT compiler, and a few requests, burn a one CPU quota in twenty-five milliseconds...",
    ],
    [
      9,
      "and the whole container is frozen for the remaining seventy-five. Every period.",
    ],
    [
      14,
      "Dashboards show thirty percent average CPU, while the pod is throttled in half of its periods. That’s where p99 spikes come from.",
    ],
    [19, "So alert on the ratio of throttled periods, not average CPU."],
    [
      24,
      "For latency-critical services, use no CPU limit, or one at two to four times the request.",
    ],
    [28, "If you must keep tight limits, size the JVM to them."],
  ],
);

/* ---------- 4. the JVM's CPU count and start-up ---------- */
const START: [string, string, Tone][] = [
  ["limit 0.5", "~36 s → killed by liveness at 30 s", "bad"],
  ["limit 1", "~18 s · fine", "ok"],
  ["limit 2 / none", "~5–9 s · fine", "ok"],
];
const cpus = scene(
  "cpu-count",
  "How many CPUs does the JVM think it has?",
  36,
  [
    box("w", 85, 64, 530, 120, "with a CPU limit", {
      sub: "the JVM sees the limit, rounded up",
      tone: "ok",
      size: 26,
      keys: enter(0.5),
    }),
    box("wo", 665, 64, 530, 120, "with no limit", {
      sub: "it sees every core on the node: 32!",
      tone: "bad",
      size: 26,
      keys: enter(4),
    }),
    txt(
      "sz",
      85,
      200,
      1110,
      "→ 23 GC threads · a 31-thread common pool · Netty loops sized for 32 cores",
      22,
      { tone: "warn", keys: enter(8) },
    ),
    chip(
      "apc",
      85,
      250,
      "✓ -XX:ActiveProcessorCount ≈ your CPU request",
      "ok",
      { size: 22, keys: enter(13) },
    ),
    txt("st", 85, 330, 1110, "a Spring Boot start burns ~18 CPU-seconds", 22, {
      tone: "ghost",
      keys: enter(18),
    }),
    ...START.map(([t, sub, tone], i) =>
      box(`st${i}`, 85 + i * 380, 370, 350, 90, t, {
        sub,
        tone,
        size: 24,
        keys: enter(20 + i * 2.5),
      }),
    ),
    chip(
      "probe",
      85,
      490,
      "🚀 a startup probe sized for the slowest start, not a long liveness delay",
      "info",
      { size: 22, keys: enter(29) },
    ),
  ],
  [
    [
      0.3,
      "Next: how many CPUs does the JVM think it has? With a CPU limit, it uses the limit, rounded up.",
    ],
    [
      4,
      "With no limit, recent JDKs see every core on the node: maybe thirty-two.",
    ],
    [
      8,
      "And size everything for that: GC threads, the common fork-join pool, Netty event loops. Memory grows with them.",
    ],
    [13, "So set active processor count to roughly your CPU request."],
    [
      18,
      "Start-up needs CPU too. A typical Spring Boot start burns about eighteen CPU-seconds.",
    ],
    [
      20,
      "At half a CPU, that’s thirty-six seconds, and a liveness probe kills it at thirty. Crash loop.",
    ],
    [22.5, "At one CPU, about eighteen seconds."],
    [25, "With two, or no limit, five to nine."],
    [
      29,
      "So use a startup probe sized for the slowest start, instead of a long delay on liveness.",
    ],
  ],
);

/* ---------- 5. the HPA ---------- */
const hpa = scene(
  "hpa",
  "Autoscaling JVM services",
  30,
  [
    box(
      "f",
      85,
      64,
      1110,
      80,
      "desired = ceil(current × utilisation ÷ target)",
      {
        sub: "utilisation is relative to the CPU request",
        tone: "spring",
        size: 26,
        keys: enter(0.5),
      },
    ),
    box("lo", 85, 170, 540, 100, "request 0.25 CPU", {
      sub: "a normal pod looks 300% busy → max replicas",
      tone: "bad",
      size: 22,
      keys: enter(5),
    }),
    box("hi", 655, 170, 540, 100, "request 4 CPU", {
      sub: "a busy pod looks idle → never scales",
      tone: "bad",
      size: 22,
      keys: enter(9),
    }),
    chip(
      "jit",
      85,
      300,
      "🔥 JIT warm-up looks like load: new pods trigger more pods",
      "warn",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "slow",
      85,
      360,
      "⬇️ scale down slowly (5 min) · ⬆️ up quickly, in bounded steps",
      "ok",
      { size: 22, keys: enter(17) },
    ),
    chip(
      "keda",
      85,
      420,
      "📬 consumers: scale on queue depth or Kafka lag with KEDA",
      "info",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "vpa",
      85,
      480,
      "✗ never VPA on CPU in auto mode plus HPA on CPU: they fight",
      "bad",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [
      0.3,
      "The horizontal pod autoscaler targets a utilisation, and utilisation is relative to the CPU request.",
    ],
    [
      5,
      "Request a quarter of a CPU, and a normal pod looks three hundred percent busy. The HPA scales to its maximum.",
    ],
    [9, "Request four CPUs, and a busy pod looks idle. It never scales."],
    [
      13,
      "JIT warm-up looks like load too, so new pods can trigger even more pods.",
    ],
    [17, "Scale down slowly, and up quickly, in bounded steps."],
    [21, "For queue consumers, scale on queue depth or Kafka lag, with KEDA."],
    [
      25,
      "And never run the vertical autoscaler on CPU in auto mode alongside the HPA on CPU. They fight.",
    ],
  ],
);

/* ---------- 6. p99 spikes ---------- */
const FIX: [string, number][] = [
  ["① requests.cpu 1 · limits.cpu 3 · memory request = limit = 1.5 Gi", 18],
  ["② -XX:ActiveProcessorCount=2 -XX:MaxRAMPercentage=72", 21],
  ["③ startup probe allowing 90 s", 24],
  ["④ HPA at 65% of the now-realistic request", 26.5],
];
const incident = scene(
  "p99-spikes",
  "p99 spikes at 35% CPU",
  37,
  [
    chip(
      "sym",
      85,
      64,
      "📈 p99 40 ms → 250–400 ms every few seconds, at 35% average CPU",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(31, {
            text: "✅ p99 ~45 ms · throttling under 2% · start ~10 s · fewer replicas",
            tone: "ok",
          }),
        ],
      },
    ),
    box("e1", 85, 130, 350, 110, "limit 1 CPU", {
      sub: "throttled in 45% of periods",
      tone: "bad",
      size: 24,
      keys: [...enter(4), ...exit(17.5)],
    }),
    box("e2", 465, 130, 350, 110, "limit removed", {
      sub: "JVM saw 32 CPUs → OOMKills",
      tone: "bad",
      size: 24,
      keys: [...enter(8), ...exit(17.5)],
    }),
    box("e3", 845, 130, 350, 110, "slow node, limit 1", {
      sub: "start 34 s, liveness kills at 30",
      tone: "bad",
      size: 24,
      keys: [...enter(12), ...exit(17.5)],
    }),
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
      "A real case. A pricing service spikes from forty milliseconds to four hundred at p99, every few seconds, at thirty-five percent average CPU.",
    ],
    [
      4,
      "With a one CPU limit on thirty-two core nodes, it was throttled in forty-five percent of periods.",
    ],
    [
      8,
      "In another environment, someone removed the limit to fix that. The JVM saw thirty-two CPUs, sized its pools for them, and got OOM killed.",
    ],
    [
      12,
      "And on a slower node type, start-up took thirty-four seconds, and liveness killed pods at thirty.",
    ],
    [
      18,
      "The fix: a request of one CPU, with a limit of three, and memory request equal to limit.",
    ],
    [
      21,
      "Active processor count set to two, and the heap at seventy-two percent.",
    ],
    [24, "A startup probe allowing ninety seconds."],
    [
      26.5,
      "And only then, an HPA at sixty-five percent of a realistic request.",
    ],
    [
      31,
      "Result: p99 back to forty-five milliseconds, almost no throttling, ten-second starts, and fewer replicas than before.",
    ],
  ],
);

const recap = recapScene([
  [
    "🪑  Requests schedule; limits throttle (CPU) or kill (memory)",
    "Requests schedule. Limits throttle CPU, or kill on memory.",
  ],
  [
    "🧊  Memory request = limit; heap ~70–75%",
    "Memory request equals limit, with the heap at seventy-five percent.",
  ],
  [
    "⏲️  Alert on throttled periods, not average CPU",
    "Alert on throttled periods, not average CPU.",
  ],
  [
    "🔢  ActiveProcessorCount ≈ CPU request",
    "Set active processor count to your request.",
  ],
  [
    "🚀  Startup probe; don’t starve start-up of CPU",
    "Use a startup probe, and don’t starve start-up.",
  ],
  [
    "📈  HPA utilisation is relative to the request",
    "And remember: HPA utilisation is relative to the request.",
  ],
]);

const outro = outroScene({
  lab: "CPU limits & HPA playground",
  blurb: "set limits and watch throttling and scaling",
  said: "Now try it yourself: open the CPU limits and HPA playground on The Java Loom, and watch throttling and scaling.",
});

const spec: ExplainerSpec = {
  slug: "jvm-resources-kubernetes",
  title: "The JVM on Kubernetes",
  subtitle: "Requests, limits, throttling and autoscaling",
  scenes: [intro, kitchen, grid, throttle, cpus, hpa, incident, recap, outro],
};

export default spec;
