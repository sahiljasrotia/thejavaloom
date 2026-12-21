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
 * equals, hashCode, generics and exceptions, explained from zero.
 * The library shelf, the equals/hashCode contract and JPA entities, type erasure, PECS,
 * an exception strategy, and the order that vanished from a HashSet.
 */

const intro = introScene({
  title: "equals, hashCode\n**& Generics**",
  subtitle: "The contracts behind every collection",
  emoji: "📚 #️⃣ 🧬 📥 🚨",
  say: [
    [0.3, "Equals, hash code, generics and exceptions, explained from zero."],
    [
      3,
      "The bugs that pass code review: a set with duplicates, and an entity that vanishes after it’s saved.",
    ],
  ],
});

/* ---------- 1. the library shelf ---------- */
const library = scene(
  "library",
  "A library shelf",
  26,
  [
    box("hc", 85, 64, 540, 100, "🔤 hashCode", {
      sub: "the shelf letter",
      tone: "info",
      size: 26,
      keys: enter(0.5),
    }),
    box("eq", 655, 64, 540, 100, "📖 equals", {
      sub: "compare the full title",
      tone: "ok",
      size: 26,
      keys: enter(3),
    }),
    chip(
      "r1",
      85,
      210,
      "✅ two copies of the same book must get the same shelf letter",
      "ok",
      { size: 22, keys: enter(6) },
    ),
    chip(
      "r2",
      85,
      270,
      "👍 different books may share a letter: equals sorts them out",
      "info",
      { size: 22, keys: enter(10) },
    ),
    chip(
      "r3",
      85,
      330,
      "🙈 change a title after shelving: it sits on the wrong shelf forever",
      "bad",
      { size: 22, keys: enter(14) },
    ),
    txt(
      "rule",
      85,
      420,
      1110,
      "equal objects **must** have equal hash codes · and those fields must not change in a set",
      24,
      {
        tone: "warn",
        keys: enter(19),
      },
    ),
  ],
  [
    [
      0.3,
      "Think of a library. Books are shelved by the first letter of the title: that’s the hash code.",
    ],
    [3, "Then the librarian compares the full title: that’s equals."],
    [
      6,
      "Two copies of the same book must get the same shelf letter. Otherwise the librarian looks on the wrong shelf, and says “not found”.",
    ],
    [
      10,
      "Different books may share a letter. That’s fine: comparing titles sorts them out.",
    ],
    [
      14,
      "But change a book’s title after it’s shelved, and it sits on the wrong shelf forever.",
    ],
    [
      19,
      "That’s the whole contract. Equal objects must have equal hash codes, and those fields must not change while the object is in a hash-based collection.",
    ],
  ],
);

/* ---------- 2. the contract in code, and JPA ---------- */
const EQ = `@Override public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof Isbn other)) return false;     // pattern matching
    return value.equals(other.value);
}
@Override public int hashCode() { return value.hashCode(); }   // the same field`;
const contract = scene(
  "contract",
  "The contract, and JPA entities",
  32,
  [
    code("src", 85, 64, 1110, codeH(6, 18), EQ, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(1, { hl: 2 }),
        at(5, { hl: 5 }),
        at(9, { hl: -1 }),
      ],
    }),
    chip(
      "rules",
      85,
      290,
      "📏 reflexive · symmetric · transitive · consistent · never equal to null",
      "info",
      { size: 22, keys: enter(9) },
    ),
    chip(
      "final",
      85,
      350,
      "🔒 instanceof lets subclasses in and can break symmetry: prefer records or final classes",
      "warn",
      { size: 22, keys: enter(13) },
    ),
    chip(
      "jpa",
      85,
      410,
      "🗃️ JPA entities: instanceof (proxies are subclasses), ids are null before persist",
      "spring",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "safe",
      85,
      470,
      "✅ a business key, or the id with a constant hashCode · never Lombok @Data",
      "ok",
      { size: 22, keys: enter(23) },
    ),
  ],
  [
    [0.3, "In code, equals checks identity first,"],
    [
      1,
      "then the type, with a pattern match, then the fields that define the value.",
    ],
    [5, "Hash code must use the same fields. Override both, or neither."],
    [
      9,
      "Equals must be reflexive, symmetric, transitive and consistent, and never equal to null.",
    ],
    [
      13,
      "An instanceof check lets subclasses be equal, which can break symmetry if they add state. Records and final classes make the question go away.",
    ],
    [
      18,
      "JPA entities are special. Hibernate proxies are subclasses, so use instanceof. And the generated ID is null until the entity is saved.",
    ],
    [
      23,
      "So use a business key, or the ID with a constant hash code. And never put Lombok’s data annotation on an entity.",
    ],
  ],
);

/* ---------- 3. generics and type erasure ---------- */
const erasure = scene(
  "erasure",
  "Generics: checked by the compiler, then erased",
  30,
  [
    box("src", 85, 64, 540, 100, "List<String> · List<Integer>", {
      sub: "what the compiler checks",
      tone: "ok",
      size: 24,
      keys: enter(0.5),
    }),
    box("rt", 655, 64, 540, 100, "List", {
      sub: "what the JVM sees at runtime",
      tone: "ghost",
      size: 26,
      keys: enter(3),
    }),
    chip(
      "n1",
      85,
      210,
      "🚫 no new T() · no T.class · no instanceof List<String> · no generic arrays",
      "bad",
      { size: 22, keys: enter(7) },
    ),
    chip(
      "n2",
      85,
      270,
      "🌉 bridge methods are generated so overriding still works",
      "info",
      { size: 22, keys: enter(12) },
    ),
    chip(
      "tok",
      85,
      330,
      "🎟️ keep type info with tokens: Class<T>, TypeReference, ParameterizedTypeReference",
      "ok",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "inv",
      85,
      410,
      "🧱 invariant: a List<Integer> is not a List<Number>",
      "warn",
      { size: 22, keys: enter(21) },
    ),
    chip(
      "arr",
      85,
      470,
      "💥 arrays are covariant: Integer[] is an Object[] → ArrayStoreException at runtime",
      "bad",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [0.3, "Generics are a promise checked by the compiler."],
    [
      3,
      "At runtime, the type parameters are gone. List of string and list of integer are both just List. That’s type erasure.",
    ],
    [
      7,
      "So you can’t write new T, or ask for T dot class, or check instanceof list of string.",
    ],
    [
      12,
      "The compiler adds bridge methods, so overriding generic methods still works.",
    ],
    [
      15,
      "When you need the type at runtime, pass a token: a class object, Jackson’s type reference, or Spring’s parameterized type reference.",
    ],
    [
      21,
      "Generics are invariant. A list of integers is not a list of numbers.",
    ],
    [
      25,
      "Arrays are covariant instead, which compiles fine, and then throws an array store exception at runtime.",
    ],
  ],
);

/* ---------- 4. PECS ---------- */
const COPY = `static <T> void copy(List<? super T> dest, List<? extends T> src) {
    for (T t : src) dest.add(t);       // read from the producer, write into the consumer
}
static <T extends Comparable<? super T>> T max(Collection<? extends T> c) { ... }`;
const pecs = scene(
  "pecs",
  "PECS: Producer Extends, Consumer Super",
  28,
  [
    box("pe", 85, 64, 540, 110, "📤 producer: ? extends T", {
      sub: "List<? extends Number>\nread as Number · can’t add",
      tone: "info",
      size: 24,
      keys: enter(0.5),
    }),
    box("cs", 655, 64, 540, 110, "📥 consumer: ? super T", {
      sub: "List<? super Integer>\nadd Integers · read only as Object",
      tone: "ok",
      size: 24,
      keys: enter(6),
    }),
    code("src", 85, 210, 1110, codeH(4, 18), COPY, {
      size: 18,
      keys: [
        ...enter(12),
        at(12.5, { hl: 0 }),
        at(16, { hl: 1 }),
        at(19, { hl: 3 }),
        at(24, { hl: -1 }),
      ],
    }),
    txt(
      "why",
      85,
      380,
      1110,
      "so copy() accepts a List<Integer> source **and** a List<Number> destination",
      22,
      { tone: "spring", keys: enter(24) },
    ),
  ],
  [
    [
      0.3,
      "Wildcards answer one question: who can I read from, and who can I write into? Remember PECS: producer extends, consumer super.",
    ],
    [
      6,
      "A list of something that extends Number produces numbers: you can read them, but you can’t add to it.",
    ],
    [
      12,
      "A list of something that is a super type of integer consumes integers: you can add them, but you only read back objects.",
    ],
    [16, "So copy reads from a producer, and writes into a consumer."],
    [
      19,
      "The same rule explains the famous max signature: the collection produces Ts, and the comparison consumes them.",
    ],
    [
      24,
      "And copy now accepts integers as the source, and a list of numbers as the destination.",
    ],
  ],
);

/* ---------- 5. an exception strategy ---------- */
const EXC: [string, Tone, number][] = [
  [
    "🔁 translate at boundaries: SQLException → PaymentFailedException, keeping the cause",
    "ok",
    9,
  ],
  [
    "🧭 one global @RestControllerAdvice maps exceptions to ProblemDetail",
    "ok",
    13,
  ],
  ["📝 never swallow · log once, where it’s handled", "info", 16],
  [
    "⚠️ @Transactional rolls back on unchecked only: checked exceptions commit unless rollbackFor",
    "bad",
    19,
  ],
  [
    "🧹 try-with-resources closes everything, keeping suppressed exceptions",
    "info",
    24,
  ],
];
const exceptions = scene(
  "exceptions",
  "An exception strategy",
  30,
  [
    box("ch", 85, 64, 540, 100, "checked: Exception", {
      sub: "the caller can recover · I/O at the boundaries",
      tone: "info",
      size: 24,
      keys: enter(0.5),
    }),
    box("un", 655, 64, 540, 100, "unchecked: RuntimeException", {
      sub: "most domain and framework code",
      tone: "spring",
      size: 24,
      keys: enter(4),
    }),
    ...EXC.map(([t, tone, a], i) =>
      chip(`e${i}`, 85, 200 + i * 62, t, tone, { size: 22, keys: enter(a) }),
    ),
  ],
  [
    [
      0.3,
      "Exceptions. Checked exceptions are for things the caller can really recover from, like I/O at the boundaries.",
    ],
    [
      4,
      "Unchecked exceptions are the norm for domain and framework code. Spring turns database errors into unchecked ones too.",
    ],
    [
      9,
      "Translate low-level exceptions into domain ones at the boundaries, and keep the cause.",
    ],
    [
      13,
      "Map them to HTTP responses in one global handler, as problem details.",
    ],
    [
      16,
      "Never swallow an exception, and log it once, where it’s handled, not at every layer.",
    ],
    [
      19,
      "And a trap: transactional only rolls back on unchecked exceptions. A checked one commits, unless you set rollback for.",
    ],
    [
      24,
      "Use try with resources, which closes everything and keeps suppressed exceptions.",
    ],
  ],
);

/* ---------- 6. the order that vanished from a Set ---------- */
const FIX: [string, number][] = [
  [
    "① best: an immutable business key, set at creation · @NaturalId orderNumber",
    20,
  ],
  ["② or: id-based equals with a constant hashCode, stable across persist", 24],
];
const vanished = scene(
  "vanished",
  "The order that vanished from a HashSet",
  34,
  [
    chip(
      "sym",
      85,
      64,
      "🫥 after saveAll(...), set.contains(order) is false for orders that are in the set",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(29, {
            text: "✅ the hash no longer changes on save, so lookups find every order",
            tone: "ok",
          }),
        ],
      },
    ),
    box("b", 85, 130, 540, 100, "before save: id = null", {
      sub: "every order filed under hash(null)",
      tone: "warn",
      size: 24,
      keys: [...enter(4), ...exit(18.5)],
    }),
    box("a", 655, 130, 540, 100, "after save: id = 42", {
      sub: "hashCode() changes · the order stays in the old bucket",
      tone: "bad",
      size: 24,
      keys: [...enter(8), ...exit(18.5)],
    }),
    txt(
      "why",
      85,
      260,
      1110,
      "contains() looks in the bucket for the **new** hash → “not found”",
      22,
      { tone: "warn", keys: [...enter(12), ...exit(18.5)] },
    ),
    txt(
      "lib",
      85,
      310,
      1110,
      "the book’s title changed after it was shelved",
      22,
      { tone: "ghost", keys: [...enter(15), ...exit(18.5)] },
    ),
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
      "A real case. A batch job collects orders in a HashSet, then saves them. Afterwards, the set says it doesn’t contain orders that are obviously in it.",
    ],
    [
      4,
      "Hash code was based on the generated ID. Before saving, the ID is null, so every order is filed under the hash of null.",
    ],
    [
      8,
      "Saving assigns real IDs, which changes each hash code. But the set still holds each order in the bucket of its old hash.",
    ],
    [
      12,
      "So contains looks in the bucket for the new hash, and finds nothing.",
    ],
    [15, "It’s the library book whose title changed after it was shelved."],
    [
      20,
      "The best fix is an immutable business key, like an order number assigned at creation.",
    ],
    [
      24,
      "For entities without one, use ID-based equals, with a constant hash code that doesn’t change when the entity is saved.",
    ],
    [29, "Now the hash never moves, and every order is found."],
  ],
);

const recap = recapScene([
  [
    "🔤  Override equals and hashCode together, same fields",
    "Override equals and hash code together.",
  ],
  [
    "🔒  Immutable fields · records or final classes",
    "Use immutable fields, and prefer records.",
  ],
  [
    "🗃️  JPA: business key, or id with a constant hashCode",
    "For entities, a business key, or an ID with a constant hash.",
  ],
  [
    "🧬  Generics are erased: use type tokens",
    "Generics are erased at runtime.",
  ],
  [
    "📥  PECS: read from extends, write into super",
    "Producer extends, consumer super.",
  ],
  [
    "⚠️  @Transactional rolls back on unchecked only",
    "And transactional only rolls back on unchecked exceptions.",
  ],
]);

const outro = outroScene({
  lab: "equals / hashCode lab",
  blurb: "break the contract and watch a HashSet misbehave",
  said: "Now try it yourself: open the equals and hash code lab on The Java Loom, break the contract, and watch a HashSet misbehave.",
});

const spec: ExplainerSpec = {
  slug: "object-contracts-generics",
  title: "equals, hashCode & Generics",
  subtitle: "The contracts behind every collection",
  scenes: [
    intro,
    library,
    contract,
    erasure,
    pecs,
    exceptions,
    vanished,
    recap,
    outro,
  ],
};

export default spec;
