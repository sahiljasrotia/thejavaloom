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
 * Modern Java (17 to 25), explained from zero.
 * Free text vs dropdowns, the LTS timeline, records, sealed types with pattern-matching switch,
 * streams and Optional done well, and the status-flag mess replaced by a sealed hierarchy.
 */

const intro = introScene({
  title: "Modern Java:\n**17 to 25**",
  subtitle: "Records, sealed types and pattern matching",
  emoji: "📋 🔽 🧩 🌊 🚀",
  say: [
    [0.3, "Modern Java, explained from zero."],
    [
      3,
      "How records, sealed types and pattern matching turn forgotten cases into compile errors.",
    ],
  ],
});

/* ---------- 1. free text vs dropdowns ---------- */
const form = scene(
  "form",
  "A form with dropdowns",
  26,
  [
    box("old", 85, 64, 1110, 90, "📝 old Java", {
      sub: "every field optional free text: check everything at runtime",
      tone: "ghost",
      size: 26,
      keys: enter(0.5),
    }),
    box("rec", 85, 170, 1110, 90, "📋 record", {
      sub: "fixed fields that can’t change after submission",
      tone: "ok",
      size: 26,
      keys: enter(4),
    }),
    box("sea", 85, 276, 1110, 90, "🔽 sealed interface", {
      sub: "a dropdown with a fixed list: Approved · Declined · Pending",
      tone: "spring",
      size: 26,
      keys: enter(8),
    }),
    box("sw", 85, 382, 1110, 90, "🧩 pattern-matching switch", {
      sub: "a handler that must deal with every option on the dropdown",
      tone: "java",
      size: 26,
      keys: enter(12),
    }),
    txt(
      "add",
      85,
      500,
      1110,
      "add an option → the compiler points to **every** handler you must update",
      24,
      { tone: "warn", keys: enter(17) },
    ),
  ],
  [
    [
      0.3,
      "Old Java was like a form where every field is optional free text. You had to check everything at runtime.",
    ],
    [
      4,
      "Modern Java gives you a better form. A record has fixed fields that can’t change after submission.",
    ],
    [8, "A sealed interface is a dropdown with a fixed list of options."],
    [
      12,
      "And a pattern-matching switch is a handler that must deal with every option.",
    ],
    [
      17,
      "Add a new option, and the compiler points to every handler you need to update.",
    ],
  ],
);

/* ---------- 2. the LTS timeline ---------- */
const LTS: [string, string, Tone, number][] = [
  ["8 · 2014", "lambdas, streams\nOptional, java.time", "ghost", 2],
  ["11 · 2018", "var, HttpClient\nsingle-file launcher", "ghost", 5],
  ["17 · 2021", "records, sealed\ntext blocks, switch", "info", 8],
  ["21 · 2023", "virtual threads\npattern switch", "ok", 11],
  ["25 · 2025", "scoped values\ncompact headers", "spring", 15],
];
const timeline = scene(
  "timeline",
  "The LTS releases to know",
  28,
  [
    ...LTS.map(([t, sub, tone, a], i) =>
      box(`l${i}`, 85 + i * 225, 64, 210, 130, t, {
        sub,
        tone,
        size: 24,
        keys: enter(a),
      }),
    ),
    chip(
      "boot",
      85,
      240,
      "🌱 Spring Boot 3 needs Java 17+ and jakarta.* instead of javax.*",
      "warn",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "mig",
      85,
      300,
      "🛠️ Boot 2 → 3: javax → jakarta, Hibernate 6, Security 6 · automate with OpenRewrite",
      "info",
      { size: 22, keys: enter(23) },
    ),
  ],
  [
    [
      0.3,
      "Companies standardise on long-term support releases, so know these five.",
    ],
    [2, "Java eight brought lambdas, streams, Optional and the date-time API."],
    [5, "Eleven brought var and the HTTP client."],
    [
      8,
      "Seventeen brought records, sealed classes, text blocks and switch expressions.",
    ],
    [
      11,
      "Twenty-one brought virtual threads, record patterns and pattern matching for switch.",
    ],
    [
      15,
      "And twenty-five finalised scoped values, and added compact object headers.",
    ],
    [
      19,
      "Spring Boot three needs Java seventeen or newer, and the jakarta namespace instead of javax.",
    ],
    [
      23,
      "A Boot two to three migration also means Hibernate six and Spring Security six. OpenRewrite automates most of it.",
    ],
  ],
);

/* ---------- 3. records ---------- */
const MONEY = `public record Money(BigDecimal amount, Currency currency) {
    public Money {                                    // compact constructor: validate here
        Objects.requireNonNull(amount);
        if (amount.scale() > currency.getDefaultFractionDigits())
            throw new IllegalArgumentException("scale");
    }
    public Money plus(Money o) { return new Money(amount.add(o.amount), currency); }
}`;
const records = scene(
  "records",
  "Records: immutable data in one line",
  30,
  [
    code("src", 85, 64, 1110, codeH(8, 18), MONEY, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 0 }),
        at(6, { hl: 1 }),
        at(10, { hl: 6 }),
        at(14, { hl: -1 }),
      ],
    }),
    chip(
      "g",
      85,
      330,
      "🎁 free: constructor, accessors amount(), equals, hashCode, toString",
      "ok",
      { size: 22, keys: enter(1) },
    ),
    chip(
      "sh",
      85,
      390,
      "🫧 shallowly immutable: copy lists with List.copyOf",
      "warn",
      { size: 22, keys: enter(14) },
    ),
    chip(
      "use",
      85,
      450,
      "✅ DTOs, value objects, map keys, @ConfigurationProperties",
      "ok",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "jpa",
      85,
      510,
      "❌ not JPA entities (they need mutability and proxies) · fine as projections",
      "bad",
      { size: 22, keys: enter(22) },
    ),
  ],
  [
    [0.3, "A record is immutable data in one line."],
    [
      1,
      "You get the constructor, accessors, equals, hash code and to string for free.",
    ],
    [
      6,
      "Validate in the compact constructor, which runs before the fields are assigned.",
    ],
    [10, "And operations return new values, instead of changing this one."],
    [
      14,
      "Records are only shallowly immutable. A list field can still be changed, so copy it on the way in.",
    ],
    [
      18,
      "Use them for DTOs, value objects, map keys and configuration properties.",
    ],
    [
      22,
      "But not for JPA entities, which need mutability and proxies. They’re fine as query projections.",
    ],
  ],
);

/* ---------- 4. sealed types + pattern matching ---------- */
const SEALED = `public sealed interface PaymentResult permits Approved, Declined, Pending {}
public record Approved(String txId) implements PaymentResult {}
public record Declined(String reason, int code) implements PaymentResult {}
public record Pending(Duration retryAfter) implements PaymentResult {}

String describe(PaymentResult r) {
    return switch (r) {                                      // exhaustive: no default
        case Approved(var txId) -> "OK " + txId;
        case Declined(var reason, var code) when code >= 500 -> "Retryable: " + reason;
        case Declined(var reason, var code) -> "Rejected: " + reason;
        case Pending(var after) -> "Retry in " + after.toSeconds() + "s";
    };
}`;
const sealed = scene(
  "sealed",
  "Sealed types and pattern matching",
  32,
  [
    code("src", 85, 64, 1110, codeH(13, 18), SEALED, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 0 }),
        at(5, { hl: 2 }),
        at(9, { hl: 7 }),
        at(13, { hl: 8 }),
        at(19, { hl: 6 }),
        at(25, { hl: -1 }),
      ],
    }),
    chip(
      "dom",
      85,
      470,
      "⚠️ guarded cases go first, or it’s a “dominated case label” error",
      "warn",
      { size: 22, keys: enter(16) },
    ),
    chip(
      "vis",
      85,
      530,
      "🧭 a typed, compiler-checked alternative to the visitor pattern",
      "spring",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [0.3, "Now combine them."],
    [1, "A sealed interface lists exactly which types may implement it."],
    [5, "Each case is a record that carries only the data it really has."],
    [9, "A switch can match a record and pull out its parts in one step."],
    [
      13,
      "A guard adds a condition: declined with a code of five hundred or more is retryable.",
    ],
    [16, "Guarded cases must come before the plain case of the same type."],
    [
      19,
      "And there’s no default. The compiler proves every case is covered. Add a new permitted type, and every switch that ignores it stops compiling.",
    ],
    [
      25,
      "That’s data-oriented programming: a typed, compiler-checked alternative to the visitor pattern.",
    ],
  ],
);

/* ---------- 5. streams and Optional, used well ---------- */
const STREAMS: [string, Tone, number][] = [
  [
    "🌊 lazy and single-use: steps fuse into one pass, limit and findFirst short-circuit",
    "info",
    0.5,
  ],
  ["📋 .toList() returns an unmodifiable list (Java 16+)", "ok", 5],
  [
    "🔑 Collectors.toMap throws on duplicate keys: pass a merge function",
    "warn",
    8,
  ],
  [
    "🏊 parallelStream() shares the common pool: avoid it in servers and for blocking I/O",
    "bad",
    12,
  ],
  ["🎁 Optional: a return type, never a field or parameter", "spring", 17],
  [
    "🐢 orElse(...) is eager, orElseGet(...) is lazy · never get() without checking",
    "warn",
    21,
  ],
];
const streams = scene(
  "streams",
  "Streams and Optional, used well",
  30,
  [
    ...STREAMS.map(([t, tone, a], i) =>
      chip(`s${i}`, 85, 64 + i * 64, t, tone, { size: 22, keys: enter(a) }),
    ),
  ],
  [
    [
      0.3,
      "Streams are lazy and single-use. Steps fuse into one pass, and limit or find first stop early.",
    ],
    [5, "Calling toList returns an unmodifiable list."],
    [
      8,
      "Collecting with toMap throws on duplicate keys, unless you pass a merge function.",
    ],
    [
      12,
      "Parallel streams share the common fork-join pool. Avoid them in servers, for small data, and for blocking I/O.",
    ],
    [
      17,
      "Optional is a return type for “maybe absent”. Never a field or a parameter.",
    ],
    [
      21,
      "orElse evaluates its argument every time; orElseGet is lazy. And never call get without checking.",
    ],
  ],
);

/* ---------- 6. the status flag mess ---------- */
const BEFORE = `class PaymentResult {
    String status;          // "APPROVED", "DECLINED", "PENDING"
    String txId;            // only for APPROVED
    String declineReason;   // only for DECLINED
    Duration retryAfter;    // only for PENDING
}`;
const FIX: [string, number][] = [
  ["① sealed interface PaymentResult permits Approved, Declined, Pending", 16],
  ["② each case a record with only the data it really has", 19],
  [
    "③ switch with no default: add Refunded → every unhandled switch fails to compile",
    22,
  ],
];
const flags = scene(
  "status-flags",
  "Replacing a status-flag mess",
  34,
  [
    chip(
      "sym",
      85,
      64,
      "🐛 a declined payment’s txId was null · a new “REFUNDED” status was silently ignored",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(28, {
            text: "✅ adding an outcome became a compile-time checklist, not an incident",
            tone: "ok",
          }),
        ],
      },
    ),
    code("src", 85, 130, 1110, codeH(6, 18), BEFORE, {
      size: 18,
      keys: [
        ...enter(3),
        at(3.5, { hl: 1 }),
        at(7, { hl: 2 }),
        at(11, { hl: -1 }),
        ...exit(15),
      ],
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
      "A real case. Payment code kept breaking: it read a transaction ID on a declined payment and got null, and a new refunded status was silently ignored by two if-else chains.",
    ],
    [3, "The result was one class with a status string,"],
    [7, "and a nullable field for each case, each meaningful only sometimes."],
    [
      11,
      "Nothing stopped code from reading the wrong field, or forgetting a status.",
    ],
    [16, "The fix: a sealed interface with three permitted cases."],
    [
      19,
      "Each case is a record carrying only its own data. No nullable maybe-fields.",
    ],
    [
      22,
      "And switches with no default. When the team added a refunded record, every switch that didn’t handle it stopped compiling.",
    ],
    [
      28,
      "Adding a new outcome became a compile-time checklist, instead of a production incident.",
    ],
  ],
);

const recap = recapScene([
  [
    "📋  Records: immutable data, validate in the compact constructor",
    "Records for immutable data.",
  ],
  [
    "🔽  Sealed interface + records = a closed set of cases",
    "Sealed interfaces for a fixed set of cases.",
  ],
  [
    "🧩  Pattern switch with no default: exhaustive",
    "Pattern-matching switches, with no default.",
  ],
  [
    "🌊  Streams: toList(), merge functions, no parallel in servers",
    "Streams with care, and no parallel streams in servers.",
  ],
  ["🎁  Optional only as a return type", "Optional only as a return type."],
  [
    "🌱  Boot 3 needs Java 17+ and jakarta.*",
    "And Spring Boot three needs Java seventeen.",
  ],
]);

const outro = outroScene({
  lab: "Sealed switch lab",
  blurb: "add a case and see which switches break",
  said: "Now try it yourself: open the sealed switch lab on The Java Loom, add a new case, and see which switches stop compiling.",
});

const spec: ExplainerSpec = {
  slug: "modern-java",
  title: "Modern Java: 17 to 25",
  subtitle: "Records, sealed types and pattern matching",
  scenes: [
    intro,
    form,
    timeline,
    records,
    sealed,
    streams,
    flags,
    recap,
    outro,
  ],
};

export default spec;
