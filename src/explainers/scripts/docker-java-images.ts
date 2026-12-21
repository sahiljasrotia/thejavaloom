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
  outroScene,
  recapScene,
  scene,
  txt,
} from "../kit";
import type { Tone } from "../kit";

/*
 * Docker images for Java, explained from zero.
 * The stack of transparent sheets, fat jar vs layered jar, the multi-stage Dockerfile, PID 1 and signals,
 * the JVM inside a container and faster start-up, and the 400 MB deploy.
 */

const intro = introScene({
  title: "Docker Images\nfor **Java**",
  subtitle: "Ship a megabyte per commit, not 300",
  emoji: "🗂️ 📦 🐳 🛑 ⚡",
  say: [
    [0.3, "Docker images for Java, explained from zero."],
    [
      3,
      "How layer order decides whether a one-line change ships three hundred kilobytes or three hundred megabytes.",
    ],
  ],
});

/* ---------- 1. transparent sheets ---------- */
const SHEETS: [string, string, Tone][] = [
  ["🐧 OS", "changes rarely", "none"],
  ["☕ JRE", "changes rarely", "java"],
  ["📚 dependencies", "changes sometimes", "info"],
  ["🧩 your classes", "changes every commit", "spring"],
];
const sheets = scene(
  "sheets",
  "An image is a stack of transparent sheets",
  30,
  [
    ...SHEETS.map(([t, sub, tone], i) =>
      box(`s${i}`, 85, 400 - i * 92, 520, 76, t, {
        sub,
        tone,
        size: 24,
        keys: [
          ...enter(1 + i * 0.8),
          ...(i >= 2 ? [at(16, { tone: "bad", sub: "redrawn" })] : []),
        ],
      }),
    ),
    chip("id", 665, 130, "🔖 each sheet is identified by its content", "info", {
      w: 530,
      size: 22,
      keys: enter(6),
    }),
    chip("re", 665, 190, "♻️ already on the server? not sent again", "ok", {
      w: 530,
      size: 22,
      keys: enter(9),
    }),
    chip(
      "below",
      665,
      250,
      "⚠️ reused only if every sheet below is unchanged",
      "warn",
      { w: 530, size: 22, keys: enter(12) },
    ),
    chip("dep", 665, 330, "📚 bump a dependency →", "bad", {
      w: 530,
      size: 22,
      keys: enter(16),
    }),
    chip("dep2", 665, 390, "... every sheet above it is redrawn", "bad", {
      w: 530,
      size: 22,
      keys: enter(17),
    }),
    txt(
      "rule",
      665,
      470,
      530,
      "rarely-changing at the bottom, **your code on top**",
      22,
      { tone: "spring", keys: enter(22) },
    ),
  ],
  [
    [0.3, "Think of a Docker image as a stack of transparent sheets."],
    [
      1,
      "Each Dockerfile step draws a new sheet on top. Looking down through the stack shows the container’s file system.",
    ],
    [6, "Each sheet is identified by its content."],
    [9, "If the registry or a server already has it, it isn’t sent again."],
    [
      12,
      "But a sheet is only reused if every sheet below it is also unchanged.",
    ],
    [
      16,
      "Change a lower sheet, and everything above it is redrawn, pushed, and pulled again.",
    ],
    [
      22,
      "So put what changes rarely at the bottom, and your own code, which changes on every commit, on top.",
    ],
  ],
);

/* ---------- 2. fat jar vs layered ---------- */
const DF = `FROM eclipse-temurin:21-jdk AS build        # JDK + Maven: never shipped
...
RUN java -Djarmode=tools -jar app.jar extract --layers --destination /layers

FROM eclipse-temurin:21-jre                  # runtime: JRE only
COPY --from=build /layers/dependencies/ ./
COPY --from=build /layers/spring-boot-loader/ ./
COPY --from=build /layers/snapshot-dependencies/ ./
COPY --from=build /layers/application/ ./    # the only layer a commit changes
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "org.springframework.boot.loader.launch.JarLauncher"]`;
const layered = scene(
  "layered-jar",
  "The fat jar trap, and the layered fix",
  36,
  [
    box("fat", 85, 64, 530, 110, "📦 one 80 MB fat jar", {
      sub: "your code + all of Spring in one file",
      tone: "bad",
      size: 26,
      keys: [...enter(0.5), ...exit(14)],
    }),
    box("push", 665, 64, 530, 110, "🔁 every commit: 80 MB new layer", {
      sub: "pushed once, pulled by every node",
      tone: "bad",
      size: 26,
      keys: [...enter(4), ...exit(14)],
    }),
    txt(
      "only",
      85,
      200,
      1110,
      "when only a few hundred kilobytes actually changed",
      24,
      { tone: "warn", keys: [...enter(8), ...exit(14)] },
    ),
    code("src", 85, 64, 1110, codeH(10, 16), DF, {
      size: 16,
      keys: [
        ...enter(14.5),
        at(15, { hl: 0 }),
        at(18, { hl: 2 }),
        at(21, { hl: 4 }),
        at(24, { hl: 8 }),
        at(28, { hl: 9 }),
        at(31, { hl: -1 }),
      ],
    }),
    chip(
      "res",
      85,
      380,
      "✓ a commit now ships about 1 MB · or let Buildpacks / Jib do it",
      "ok",
      { size: 22, keys: enter(31) },
    ),
    chip(
      "ign",
      85,
      440,
      "🙈 .dockerignore: target/, .git/ · BuildKit cache mount for ~/.m2",
      "info",
      { size: 22, keys: enter(33) },
    ),
  ],
  [
    [
      0.3,
      "The Java-specific mistake: copying one eighty megabyte fat jar into the image.",
    ],
    [
      4,
      "Your code and all of Spring are one file, so every commit is a brand new eighty megabyte layer.",
    ],
    [8, "Even though only a few hundred kilobytes changed."],
    [
      14.5,
      "The fix is a multi-stage build. The first stage has the JDK and Maven, and never ships.",
    ],
    [18, "It extracts Spring Boot’s layered jar into folders."],
    [21, "The runtime stage starts from a JRE only."],
    [
      24,
      "Then four copy steps, rarest change first, with your application classes last.",
    ],
    [
      28,
      "And an exec-form entrypoint, with a heap of seventy-five percent of the container’s memory.",
    ],
    [
      31,
      "Now a commit ships about one megabyte. Buildpacks or Jib can do all of this for you, without a Dockerfile.",
    ],
  ],
);

/* ---------- 3. PID 1 and signals ---------- */
const pid1 = scene(
  "pid-1",
  "PID 1: who hears the stop signal?",
  30,
  [
    box("shell", 85, 64, 530, 140, "CMD java -jar app.jar", {
      sub: "shell form: /bin/sh is PID 1",
      tone: "bad",
      size: 24,
      keys: enter(0.5),
    }),
    box("exec", 665, 64, 530, 140, 'ENTRYPOINT ["java", …]', {
      sub: "exec form: Java is PID 1",
      tone: "ok",
      size: 24,
      keys: enter(8),
    }),
    chip("s1", 85, 230, "🛑 SIGTERM goes to the shell, not Java", "bad", {
      w: 530,
      size: 22,
      keys: enter(3),
    }),
    chip("s2", 85, 290, "⏱ 30 s later: SIGKILL · no graceful stop", "bad", {
      w: 530,
      size: 22,
      keys: enter(5),
    }),
    chip("e1", 665, 230, "✓ Java gets SIGTERM, drains requests", "ok", {
      w: 530,
      size: 22,
      keys: enter(10),
    }),
    chip("e2", 665, 290, "📜 a script? end it with exec java …", "info", {
      w: 530,
      size: 22,
      keys: enter(13),
    }),
    box("c137", 85, 370, 530, 90, "exit 137", {
      sub: "SIGKILL: grace period ran out, or OOM",
      tone: "bad",
      size: 28,
      keys: enter(18),
    }),
    box("c143", 665, 370, 530, 90, "exit 143", {
      sub: "a clean SIGTERM exit",
      tone: "ok",
      size: 28,
      keys: enter(22),
    }),
  ],
  [
    [0.3, "Next: who receives the stop signal?"],
    [
      3,
      "With the shell form, the shell is process one. Kubernetes sends SIGTERM to the shell, which doesn’t pass it to Java.",
    ],
    [
      5,
      "Thirty seconds later, the container is killed. No graceful shutdown at all.",
    ],
    [8, "With the exec form, Java itself is process one..."],
    [10, "so it receives SIGTERM, and drains in-flight requests."],
    [
      13,
      "If you need a start-up script, end it with exec java, so Java replaces the shell.",
    ],
    [
      18,
      "Two exit codes to know. A hundred and thirty-seven means SIGKILL: the grace period ran out, or the OOM killer struck.",
    ],
    [22, "A hundred and forty-three is a clean exit after SIGTERM."],
  ],
);

/* ---------- 4. the JVM in a container ---------- */
const START: [string, string, number][] = [
  [
    "① CPU at start-up",
    "a 0.5 CPU limit makes start-up several times slower",
    16,
  ],
  [
    "② CDS / AOT cache",
    "pre-parsed classes from a training run · 20–40% faster",
    19,
  ],
  ["③ CRaC · SnapStart", "restore a warmed-up JVM from a checkpoint", 22],
  [
    "④ GraalVM native image",
    "milliseconds to start · costs build time and peak speed",
    25,
  ],
];
const jvm = scene(
  "jvm-in-container",
  "The JVM inside a container",
  32,
  [
    chip(
      "mem",
      85,
      64,
      "🧠 a memory limit → default heap is only 25% of it",
      "warn",
      {
        size: 22,
        w: 860,
        keys: [
          ...enter(0.5),
          at(4, {
            text: "🧠 -XX:MaxRAMPercentage=70–75 · room for metaspace, threads, buffers",
            tone: "ok",
          }),
        ],
      },
    ),
    chip(
      "cpu",
      85,
      124,
      "🔢 fewer than 2 CPUs → SerialGC: set the collector explicitly",
      "warn",
      { size: 22, keys: enter(8) },
    ),
    chip(
      "opt",
      85,
      184,
      "⚙️ JAVA_TOOL_OPTIONS: one image, settings per environment",
      "info",
      { size: 22, keys: enter(11) },
    ),
    txt("fast", 85, 260, 1110, "starting faster, cheapest first", 22, {
      tone: "ghost",
      keys: enter(15),
    }),
    ...START.map(([t, sub, a], i) =>
      box(`f${i}`, 85, 300 + i * 66, 1110, 56, t, {
        sub,
        tone: i === 3 ? "info" : "ok",
        size: 20,
        keys: enter(a),
      }),
    ),
  ],
  [
    [
      0.3,
      "The JVM reads the container’s limits. With a memory limit, the default heap is only a quarter of it.",
    ],
    [
      4,
      "So set max RAM percentage to around seventy-five, and leave room for memory outside the heap.",
    ],
    [
      8,
      "With fewer than two CPUs, the JVM quietly picks the serial collector. Set the collector explicitly.",
    ],
    [
      11,
      "And pass settings through JAVA_TOOL_OPTIONS, so one image runs everywhere.",
    ],
    [
      15,
      "Spring Boot services take seconds to start. Options, from cheapest to most invasive:",
    ],
    [16, "Give it CPU at start-up."],
    [
      19,
      "Use class data sharing, or the newer AOT cache, built from a training run. Often twenty to forty percent faster.",
    ],
    [
      22,
      "Restore a warmed-up JVM from a checkpoint, with CRaC or Lambda SnapStart.",
    ],
    [
      25,
      "Or compile a GraalVM native image: milliseconds to start, at the cost of build time and peak throughput.",
    ],
  ],
);

/* ---------- 5. the 400 MB deploy ---------- */
const OLD: [string, Tone][] = [
  ["FROM openjdk:21", "bad"],
  ["COPY . .", "bad"],
  ["RUN mvn package", "warn"],
  ["CMD java -jar …", "bad"],
];
const deploy = scene(
  "big-deploy",
  "The 400 MB deploy",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🐢 deploys to 60 nodes take 6–8 min · pods stuck pulling images",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(30, {
            text: "✅ 410 MB → 190 MB · a commit ships ~1 MB · pods start in ~15 s",
            tone: "ok",
          }),
        ],
      },
    ),
    ...OLD.map(([t, tone], i) =>
      box(`o${i}`, 85 + i * 280, 130, 260, 70, t, {
        tone,
        size: 22,
        keys: [...enter(4 + i * 0.7), ...exit(15)],
      }),
    ),
    txt(
      "why",
      85,
      225,
      1110,
      "`COPY . .` changes every commit → ~300 MB new, pulled by 60 nodes",
      22,
      { tone: "warn", keys: [...enter(8), ...exit(15)] },
    ),
    txt(
      "why2",
      85,
      270,
      1110,
      "and shell-form CMD → 30 s SIGKILL shutdowns",
      22,
      { tone: "warn", keys: [...enter(12), ...exit(15)] },
    ),
    ...[
      "① multi-stage: JDK and Maven stay in the build",
      "② layered jar: four COPY steps, rarest first",
      "③ .dockerignore: target/, .git/",
      "④ exec-form entrypoint + non-root user",
    ].map((t, i) =>
      box(`n${i}`, 85, 130 + i * 76, 1110, 62, t, {
        tone: "ok",
        size: 22,
        keys: enter(15.5 + i * 3),
      }),
    ),
  ],
  [
    [
      0.3,
      "A real case. Deploys to sixty nodes take six to eight minutes, with pods stuck pulling images.",
    ],
    [
      4,
      "The Dockerfile: a full JDK base, copy everything, build inside, and a shell-form command.",
    ],
    [
      8,
      "Copy everything changes on every commit, so about three hundred megabytes is new each time, pulled by sixty nodes.",
    ],
    [
      12,
      "And the shell-form command means every shutdown is a thirty-second SIGKILL.",
    ],
    [15.5, "The fix: a multi-stage build, so the JDK and Maven never ship."],
    [18.5, "A layered jar, with four copy steps, rarest first."],
    [21.5, "A docker ignore file, for target and dot git."],
    [24.5, "And an exec-form entrypoint, with a non-root user."],
    [
      30,
      "Result: the image drops from four hundred and ten megabytes to a hundred and ninety. A commit ships about one megabyte, and pods start in fifteen seconds.",
    ],
  ],
);

const recap = recapScene([
  [
    "🗂️  Layers by change frequency: OS → JRE → deps → code",
    "Order layers by how often they change.",
  ],
  [
    "📦  Multi-stage + layered jar (or Buildpacks / Jib)",
    "Use a multi-stage build, with a layered jar.",
  ],
  [
    "🛑  Exec-form ENTRYPOINT: Java is PID 1",
    "Use the exec form, so Java is process one.",
  ],
  [
    "🔢  137 = SIGKILL or OOM · 143 = clean stop",
    "A hundred and thirty-seven means SIGKILL.",
  ],
  [
    "🧠  MaxRAMPercentage 70–75, explicit GC",
    "Size the heap at seventy to seventy-five percent.",
  ],
  [
    "🔒  Non-root, pinned, scanned, no secrets in layers",
    "And run as non-root, pinned, scanned, with no secrets in layers.",
  ],
]);

const outro = outroScene({
  lab: "Image layer lab",
  blurb: "change code and watch what gets pushed",
  said: "Now try it yourself: open the image layer lab on The Java Loom, change some code, and watch how much gets pushed.",
});

const spec: ExplainerSpec = {
  slug: "docker-java-images",
  title: "Docker Images for Java",
  subtitle: "Ship a megabyte per commit, not 300",
  scenes: [intro, sheets, layered, pid1, jvm, deploy, recap, outro],
};

export default spec;
