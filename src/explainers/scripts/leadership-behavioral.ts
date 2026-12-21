import type { ExplainerSpec } from "../engine";
import {
  arrow,
  box,
  chip,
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
 * Leadership & behavioural rounds, told as stories.
 * The pilot's logbook, mid vs senior signals, STAR+, one weak answer rebuilt into a strong
 * STAR story, an incident story template, and the story bank to prepare.
 */

const intro = introScene({
  title: "Leadership &\n**Behavioural Rounds**",
  subtitle: "Telling your stories with STAR+",
  emoji: "🧗 ⭐ 📚 🚨 🤝",
  say: [
    [0.3, "Leadership and behavioural rounds, explained from zero."],
    [
      3,
      "What senior interview loops really check beyond code, and how to tell your stories so they land.",
    ],
  ],
});

/* ---------- 1. the pilot's logbook ---------- */
const LOG: [string, string, Tone, number][] = [
  ["💰 the stakes", "what was at risk, in numbers", "warn", 6],
  ["🙋 your role", "“I”, not “we”", "info", 9],
  [
    "🧭 the decision",
    "the options you weighed, and why you chose one",
    "spring",
    12,
  ],
  ["📊 the outcome", "measured", "ok", 15.5],
  [
    "🪞 the reflection",
    "what you learned, and what changed afterwards",
    "java",
    18.5,
  ],
];
const logbook = scene(
  "logbook",
  "A pilot’s logbook",
  28,
  [
    ...LOG.map(([t, sub, tone, a], i) =>
      box(`l${i}`, 85, 64 + i * 88, 1110, 74, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    txt(
      "q",
      85,
      520,
      1110,
      "the real question: can you be trusted with **more scope**?",
      24,
      { tone: "spring", keys: enter(22) },
    ),
  ],
  [
    [
      0.3,
      "Airlines don’t hire senior pilots on theory. They read the logbook: flight hours, incidents handled, and how the pilot behaved when things went wrong. Your stories are your logbook.",
    ],
    [6, "A strong story shows the stakes, in numbers,"],
    [9, "your own role, saying I, not we,"],
    [12, "the decision, with the options you weighed,"],
    [15.5, "a measured outcome,"],
    [18.5, "and a reflection: what you learned, and what changed afterwards."],
    [
      22,
      "Because the real question is whether you can be trusted with more scope.",
    ],
  ],
);

/* ---------- 2. mid vs senior ---------- */
const SIGNALS: [string, string, number][] = [
  [
    "“I fixed the bug”",
    "found the root cause, and guarded the whole class of bug",
    2,
  ],
  [
    "“I implemented the design”",
    "wrote the proposal, aligned three teams, chose option B",
    7,
  ],
  [
    "“The project was late”",
    "cut scope with the PM, shipped the core in 6 weeks",
    12,
  ],
  [
    "“I helped a junior”",
    "mentored them until they led the next migration",
    17,
  ],
];
const signals = scene(
  "signals",
  "What senior sounds like",
  28,
  [
    txt("h1", 85, 64, 420, "mid-level", 22, {
      tone: "ghost",
      weight: 700,
      keys: enter(0.5),
    }),
    txt("h2", 535, 64, 660, "senior / staff", 22, {
      tone: "ok",
      weight: 700,
      keys: enter(0.5),
    }),
    ...SIGNALS.flatMap(([a, b, t], i) => [
      box(`m${i}`, 85, 104 + i * 96, 420, 80, a, {
        tone: "ghost",
        size: 22,
        keys: enter(t),
      }),
      box(`s${i}`, 535, 104 + i * 96, 660, 80, b, {
        tone: "ok",
        size: 20,
        keys: enter(t + 1.5),
      }),
    ]),
    txt(
      "scope",
      85,
      500,
      1110,
      "scope grows: **my ticket → a system → several teams’ outcomes**",
      24,
      { tone: "spring", keys: enter(22) },
    ),
  ],
  [
    [0.3, "Here’s the difference between a mid-level answer and a senior one."],
    [
      2,
      "Not just, I fixed the bug. I found the root cause, and added a guard so the whole class of bug can’t come back.",
    ],
    [
      7,
      "Not, I implemented the design. I wrote the proposal, aligned three teams, and we chose option B because of a clear reason.",
    ],
    [
      12,
      "Not, the project was late. I cut scope with the product manager, and shipped the core in six weeks.",
    ],
    [
      17,
      "Not, I helped a junior. I mentored them until they led the next migration themselves.",
    ],
    [
      22,
      "The scope grows from your ticket, to a system, to the outcomes of several teams.",
    ],
  ],
);

/* ---------- 3. STAR+ ---------- */
const STARS: [string, string, Tone, number][] = [
  ["S · Situation", "one or two sentences: scale and stakes", "info", 1],
  ["T · Task", "what you were responsible for", "spring", 4],
  ["A · Action", "what you did, with the trade-offs you weighed", "ok", 7],
  [
    "R · Result",
    "quantified: latency −40%, incidents −60%, $200K a year",
    "java",
    11,
  ],
  [
    "+ · Reflection",
    "what you’d do differently, how it changed your practice",
    "warn",
    15,
  ],
];
const star = scene(
  "star",
  "STAR+: the story shape",
  26,
  [
    ...STARS.map(([t, sub, tone, a], i) =>
      box(`s${i}`, 85, 64 + i * 88, 1110, 74, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    chip(
      "time",
      85,
      520,
      "⏱ 2–3 minutes per story · keep deeper detail ready for follow-ups",
      "info",
      { size: 22, keys: enter(19) },
    ),
  ],
  [
    [0.3, "Every story follows one shape, called STAR plus."],
    [1, "Situation: one or two sentences, with the scale and the stakes."],
    [4, "Task: what you, personally, were responsible for."],
    [
      7,
      "Action: what you did, saying I, and the trade-offs you weighed. This is the longest part.",
    ],
    [
      11,
      "Result: with numbers. Latency down forty percent, incidents down sixty, money saved.",
    ],
    [
      15,
      "And the plus: a reflection. What you learned, and what you’d do differently.",
    ],
    [
      19,
      "Keep each story to two or three minutes, with more depth ready for follow-ups.",
    ],
  ],
);

/* ---------- 4. a weak answer ---------- */
const MISSING = [
  "stakes",
  "your role",
  "reasoning",
  "evidence",
  "outcome",
  "reflection",
];
const weak = scene(
  "weak-answer",
  "“Tell me about a time you disagreed”",
  26,
  [
    box(
      "q",
      85,
      64,
      1110,
      150,
      "“Our architect wanted to rewrite everything as microservices. We thought it was a bad idea. We discussed it and in the end we did a mix. It went OK.”",
      { tone: "ghost", size: 24, keys: enter(2) },
    ),
    txt("m", 85, 250, 1110, "what’s missing", 22, {
      tone: "bad",
      weight: 700,
      keys: enter(11),
    }),
    ...MISSING.map((m, i) =>
      chip(
        `x${i}`,
        85 + (i % 3) * 370,
        300 + Math.floor(i / 3) * 64,
        `❌ ${m}`,
        "bad",
        {
          size: 22,
          w: 340,
          keys: enter(12 + i * 1.2),
        },
      ),
    ),
    txt(
      "we",
      85,
      460,
      1110,
      "four “we”s, no numbers, no decision: the interviewer learns nothing about **you**",
      24,
      { tone: "warn", keys: enter(20) },
    ),
  ],
  [
    [
      0.3,
      "Let’s rebuild one answer. The question: tell me about a time you disagreed with a technical decision.",
    ],
    [
      2,
      "Here’s a weak answer. Our architect wanted to rewrite everything as microservices. We thought it was a bad idea. We discussed it, and in the end we did a mix. It went OK.",
    ],
    [
      11,
      "What’s missing? The stakes, your role, your reasoning, the evidence, the outcome, and any reflection.",
    ],
    [
      20,
      "Lots of we, no numbers, no decision. The interviewer learns nothing about you.",
    ],
  ],
);

/* ---------- 5. the same story, told well ---------- */
const STORY: [string, string, Tone, number][] = [
  [
    "S · 40 engineers, 5 teams, one monolith",
    "weekly deploys, often blocked · architect proposes 15 services in 9 months",
    "info",
    0.5,
  ],
  [
    "T · tech lead for the orders team",
    "I owned delivery for the two most-changed domains",
    "spring",
    7,
  ],
  [
    "A · I pulled data, wrote a 2-page RFC, ran a spike",
    "70% of merge conflicts came from orders and pricing",
    "ok",
    12,
  ],
  [
    "R · both extracted and live in 3 months",
    "deploys weekly → daily · merge conflicts down about 60%",
    "java",
    27,
  ],
  [
    "+ · data and an alternative beat opinions",
    "and if overruled: disagree, then commit",
    "warn",
    35,
  ],
];
const strong = scene(
  "strong-answer",
  "The same story, told with STAR+",
  46,
  [
    ...STORY.map(([t, sub, tone, a], i) =>
      box(`s${i}`, 85, 64 + i * 88, 1110, 74, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    chip(
      "act",
      85,
      340,
      "🤝 reviewed the RFC one-to-one with the architect first: no surprises",
      "ok",
      { size: 22, keys: [...enter(20), ...exit(26.5)] },
    ),
    chip(
      "why",
      85,
      510,
      "✅ numbers · clear ownership · a real alternative · respect · a lesson",
      "ok",
      { size: 22, keys: enter(41) },
    ),
  ],
  [
    [
      0.3,
      "Now the same story, told well. Situation: forty engineers in five teams shared one monolith. Deploys were weekly, and often blocked.",
    ],
    [
      4,
      "The architect proposed a rewrite into fifteen microservices, over nine months.",
    ],
    [
      7,
      "Task: as tech lead for the orders team, I owned delivery for the two most-changed domains, and I was worried the rewrite would freeze feature work.",
    ],
    [
      12,
      "Action: I pulled the data. Seventy percent of our merge conflicts came from two modules, orders and pricing.",
    ],
    [
      16,
      "I wrote a two-page RFC comparing a full rewrite with a modular monolith, extracting just those two with the strangler pattern.",
    ],
    [
      20,
      "I reviewed it one-to-one with the architect first, so they weren’t surprised in a group meeting. And we ran a two-week spike extracting pricing.",
    ],
    [
      27,
      "Result: we extracted orders and pricing first. Both were live in three months. Those teams went from weekly to daily deploys, and merge conflicts dropped by about sixty percent.",
    ],
    [
      35,
      "Reflection: data and a concrete alternative worked far better than arguing opinions. And if the decision had gone the other way, I’d have committed to making the rewrite succeed.",
    ],
    [
      41,
      "Numbers, clear ownership, a real alternative, respect for the other person, and a lesson.",
    ],
  ],
);

/* ---------- 6. incident stories ---------- */
const INC: [string, string, Tone, number][] = [
  ["🔔 Detect", "SLO burn alert", "info", 1],
  ["🩹 Mitigate", "roll back, flag off", "ok", 4],
  ["📢 Communicate", "every 30 min", "spring", 8],
  ["🔍 Diagnose", "the evidence trail", "java", 11],
  ["🧱 Follow up", "fixes that landed", "ok", 15],
];
const incident = scene(
  "incident",
  "Telling an incident story",
  30,
  [
    ...INC.map(([t, sub, tone, a], i) =>
      box(`i${i}`, 85 + i * 228, 64, 198, 100, t, {
        sub,
        tone,
        size: 20,
        keys: enter(a),
      }),
    ),
    ...[0, 1, 2, 3].map((i) =>
      arrow(`a${i}`, 287 + i * 228, 114, 309 + i * 228, 114, {
        tone: "spring",
        keys: drawIn(3.6 + i * 3.5),
      }),
    ),
    chip(
      "order",
      85,
      210,
      "⚠️ mitigation before root cause: interviewers listen for this order",
      "warn",
      { size: 22, keys: enter(5) },
    ),
    chip(
      "deep",
      85,
      270,
      "🔍 be specific: REQUIRES_NEW exhausted the Hikari pool at peak load",
      "info",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "fix",
      85,
      330,
      "🧱 blameless postmortem · CI guard, alert, runbook · zero repeats in 12 months",
      "ok",
      { size: 22, keys: enter(15) },
    ),
  ],
  [
    [0.3, "Incident stories have their own shape."],
    [
      1,
      "Detect: how it was noticed, and how fast. An error-budget alert fired, and I took the incident commander role.",
    ],
    [
      4,
      "Mitigate first. Roll back, switch a flag off, scale out. Stop the bleeding before you hunt for the root cause.",
    ],
    [8, "Communicate on a steady cadence, with a clear owner."],
    [
      11,
      "Diagnose with real technical depth. For example, a requires-new transaction was holding a second database connection, and exhausted the Hikari pool at peak load.",
    ],
    [
      15,
      "Then follow up, blamelessly, with fixes that actually landed: a CI guard, an alert, a runbook. And quantify it. Zero repeats in twelve months.",
    ],
    [24, "Never blame a person. Fix the system that let it happen."],
  ],
);

/* ---------- 7. the story bank ---------- */
const BANK: [string, number][] = [
  ["🏗️ a system you designed", 1],
  ["🚨 an incident you led", 1.6],
  ["🚚 a big migration", 2.2],
  ["⚡ a performance win", 2.8],
  ["⚔️ a disagreement", 3.4],
  ["🤝 influence, no authority", 5],
  ["🌱 mentoring", 5.6],
  ["💥 a real failure", 6.2],
  ["✋ pushing back on scope", 6.8],
  ["🧹 tech debt vs features", 7.4],
];
const bank = scene(
  "story-bank",
  "Build a story bank",
  30,
  [
    ...BANK.map(([t, a], i) =>
      box(
        `b${i}`,
        85 + (i % 5) * 225,
        64 + Math.floor(i / 5) * 100,
        210,
        84,
        t,
        {
          tone: i === 7 ? "warn" : "info",
          size: 20,
          keys: enter(a),
        },
      ),
    ),
    chip(
      "reuse",
      85,
      290,
      "♻️ each story answers several questions: conflict, ownership, judgement",
      "ok",
      { size: 22, keys: enter(9) },
    ),
    chip(
      "infl",
      85,
      350,
      "🤝 influence: data, prototypes, an RFC, allies · then disagree and commit",
      "spring",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "ask",
      85,
      410,
      "🙋 ask back: “What would success look like in 6 months?”",
      "info",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "ask2",
      85,
      470,
      "🙋 “How are technical decisions made here?” · “What’s on-call like?”",
      "info",
      { size: 22, keys: enter(22.5) },
    ),
  ],
  [
    [
      0.3,
      "Prepare eight to ten real stories: a system you designed, an incident you led, a migration, a performance win, and a disagreement.",
    ],
    [
      5,
      "Influencing without authority, mentoring, a real failure, pushing back on scope, and tech debt.",
    ],
    [9, "Each one can answer several different questions."],
    [
      13,
      "For influence without authority, show the tools: data, a prototype, a written RFC, and allies. And when you’re overruled, disagree, then commit.",
    ],
    [
      19,
      "Then ask good questions back. What would success look like in six months?",
    ],
    [
      22.5,
      "How are technical decisions made here? Curiosity signals seniority.",
    ],
  ],
);

const recap = recapScene([
  [
    "🧗  They test scope and influence, not just code",
    "They test scope and influence.",
  ],
  [
    "⭐  STAR+: Situation, Task, Action, Result, Reflection",
    "Tell every story with STAR plus.",
  ],
  [
    "🙋  Say “I” for your actions; credit the team for the rest",
    "Say I for what you did.",
  ],
  [
    "📊  Quantify the stakes and the results",
    "Put numbers on the stakes and the results.",
  ],
  [
    "🚨  Incidents: detect, mitigate, communicate, diagnose, follow up",
    "Mitigate before you diagnose.",
  ],
  [
    "📚  8–10 reusable stories, including a real failure",
    "And build a bank of stories, including a real failure.",
  ],
]);

const outro = outroScene({
  lab: "STAR story builder",
  blurb: "write a story and see what’s missing",
  said: "Now try it yourself: open the STAR story builder on The Java Loom, load the weak story, and fix it until every check passes.",
});

const spec: ExplainerSpec = {
  slug: "leadership-behavioral",
  title: "Leadership & Behavioural Rounds",
  subtitle: "Telling your stories with STAR+",
  scenes: [
    intro,
    logbook,
    signals,
    star,
    weak,
    strong,
    incident,
    bank,
    recap,
    outro,
  ],
};

export default spec;
