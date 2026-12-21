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
 * gRPC and Protocol Buffers, explained from zero.
 * Letters vs a phone line, the .proto contract, how Protobuf encodes fields, the schema-evolution
 * rules, what a call looks like on HTTP/2, and the deploy that turned euros into delivery notes.
 */

const intro = introScene({
  title: "gRPC &\n**Protocol Buffers**",
  subtitle: "Field numbers are the contract",
  emoji: "📞 📄 🔢 🧵 ⚠️",
  say: [
    [0.3, "gRPC and Protocol Buffers, explained from zero."],
    [
      3,
      "How a call really travels, and the one schema change that silently corrupts data.",
    ],
  ],
});

/* ---------- 1. letters vs a phone line ---------- */
const phone = scene(
  "phone",
  "Letters vs a phone line",
  27,
  [
    box("rest", 85, 64, 540, 110, "✉️ REST + JSON", {
      sub: "letters in plain English\neasy to read, long, parsed by hand",
      tone: "info",
      size: 26,
      keys: enter(0.5),
    }),
    box("grpc", 655, 64, 540, 110, "📞 gRPC + Protobuf", {
      sub: "a phone line with a shared codebook\n“field 2 = 1999”",
      tone: "ok",
      size: 26,
      keys: enter(4),
    }),
    chip(
      "c1",
      85,
      220,
      "📄 contract first: the .proto file generates client stub and server base class",
      "spring",
      { size: 22, keys: enter(10) },
    ),
    chip(
      "c2",
      85,
      280,
      "🔢 binary and typed: often 3–10× smaller than JSON, cheaper to parse",
      "java",
      { size: 22, keys: enter(14) },
    ),
    chip(
      "c3",
      85,
      340,
      "🧵 streaming built in: from the server, the client, or both",
      "info",
      { size: 22, keys: enter(18) },
    ),
    txt(
      "catch",
      85,
      420,
      1110,
      "the catch: fields travel by **number**, so careless changes corrupt data **silently**",
      24,
      {
        tone: "warn",
        keys: enter(22),
      },
    ),
  ],
  [
    [
      0.3,
      "REST with JSON is like posting letters in plain English. Anyone can read them, but they are long, and each one is parsed by hand.",
    ],
    [
      4,
      "gRPC is a phone line with a shared codebook. Both sides know that field two means the amount, so they just say “field two, nineteen ninety-nine”.",
    ],
    [
      10,
      "It is contract first. You write a proto file, and the compiler generates the client stub and the server base class.",
    ],
    [
      14,
      "Messages are binary and typed, often three to ten times smaller than JSON.",
    ],
    [18, "And streaming is built in, in either direction."],
    [
      22,
      "The catch: fields travel by number, not by name. So a careless change doesn’t fail loudly. It corrupts data silently.",
    ],
  ],
);

/* ---------- 2. the contract ---------- */
const PROTO = `service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);                 // unary
  rpc WatchOrders (WatchRequest) returns (stream OrderEvent);     // server streaming
  rpc UploadLines (stream OrderLine) returns (UploadSummary);     // client streaming
  rpc Chat (stream ChatMessage) returns (stream ChatMessage);     // bidirectional
}
message Order {
  string id = 1;
  int64 amount_cents = 2;        // money as integer minor units
  optional string coupon = 7;    // explicit presence: hasCoupon()
  reserved 8, 9;                 // deleted numbers: never reuse
}
enum OrderStatus { ORDER_STATUS_UNSPECIFIED = 0; ORDER_STATUS_PAID = 1; }`;
const contract = scene(
  "contract",
  "The contract: a .proto file",
  30,
  [
    code("proto", 85, 64, 1110, codeH(13, 18), PROTO, {
      size: 18,
      keys: [
        ...enter(0.5),
        at(2, { hl: 1 }),
        at(5, { hl: 2 }),
        at(7, { hl: 3 }),
        at(9, { hl: 4 }),
        at(12, { hl: 8 }),
        at(17, { hl: 10 }),
        at(21, { hl: 12 }),
        at(25, { hl: -1 }),
      ],
    }),
    chip(
      "gen",
      85,
      500,
      "⚙️ protoc generates OrderServiceGrpc: ImplBase for the server, stubs for clients",
      "spring",
      { size: 22, keys: enter(25) },
    ),
  ],
  [
    [
      0.3,
      "Here’s the contract. A service lists its methods, and there are four kinds.",
    ],
    [2, "Unary: one request, one response. That’s the default."],
    [
      5,
      "Server streaming: one request, a stream of responses, like a live feed.",
    ],
    [
      7,
      "Client streaming: a stream of requests, one summary back, like an upload.",
    ],
    [9, "And bidirectional: both sides stream at once."],
    [
      12,
      "Every field has a number. Money goes in integer minor units, never a float.",
    ],
    [
      17,
      "Numbers of deleted fields are reserved, so nobody can ever reuse them.",
    ],
    [
      21,
      "And enums start with an unspecified value at zero, because zero is the default.",
    ],
    [
      25,
      "The compiler turns this into a base class you extend on the server, and stubs you call from clients.",
    ],
  ],
);

/* ---------- 3. the wire format ---------- */
const wire = scene(
  "wire",
  "How Protobuf encodes a field",
  30,
  [
    box("name", 85, 64, 250, 96, "amount_cents", {
      sub: "the name",
      tone: "ghost",
      size: 24,
      keys: [
        ...enter(0.5),
        at(3, { strike: true, tone: "bad", sub: "never sent" }),
      ],
    }),
    box("num", 365, 64, 250, 96, "field 2", {
      sub: "the number",
      tone: "ok",
      size: 26,
      keys: enter(3),
    }),
    box("wt", 645, 64, 250, 96, "wire type 0", {
      sub: "VARINT",
      tone: "info",
      size: 26,
      keys: enter(3),
    }),
    box("val", 925, 64, 270, 96, "1999", {
      sub: "the value",
      tone: "java",
      size: 26,
      keys: enter(3),
    }),
    txt(
      "tag",
      85,
      190,
      1110,
      "tag = (field number << 3) | wire type → **number + wire type are the contract**",
      22,
      { tone: "warn", keys: enter(7) },
    ),
    chip(
      "r1",
      85,
      250,
      "✏️ rename a field: wire-safe · renumber it: breaking",
      "warn",
      { size: 22, keys: enter(11) },
    ),
    chip(
      "r2",
      85,
      310,
      "1️⃣ numbers 1–15 take a one-byte tag: give them to hot fields",
      "info",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "r3",
      85,
      370,
      '0️⃣ proto3 doesn’t send defaults: 0, "", false look like “not set” → optional',
      "warn",
      { size: 22, keys: enter(18) },
    ),
    chip(
      "r4",
      85,
      430,
      "📦 unknown fields are kept and written back: adding fields is safe",
      "ok",
      { size: 22, keys: enter(24) },
    ),
  ],
  [
    [
      0.3,
      "Now the wire. Take the field amount cents, set to nineteen ninety-nine.",
    ],
    [
      3,
      "The name is never sent. Only the field number, a wire type, and the value.",
    ],
    [
      7,
      "The tag packs the number and the wire type together. Those two things are the real contract.",
    ],
    [
      11,
      "So renaming a field is safe on the wire, but changing its number breaks every reader.",
    ],
    [
      15,
      "Numbers one to fifteen take a single byte of tag, so give them to the fields you send most.",
    ],
    [
      18,
      "Proto three doesn’t send default values. Zero and “not set” look identical, unless you mark the field optional, which gives you a has method.",
    ],
    [
      24,
      "And a reader keeps fields it doesn’t know, and writes them back out. That’s what makes adding fields safe.",
    ],
  ],
);

/* ---------- 4. schema evolution ---------- */
const CHANGES: [string, Tone][] = [
  ["✅ add a field with a new number", "ok"],
  ["✅ delete a field and reserve its number and name", "ok"],
  ["⚠️ rename a field: breaks JSON transcoding and field masks", "warn"],
  ["⚠️ add an enum value: old Java readers see UNRECOGNIZED", "warn"],
  ["❌ change a field’s number", "bad"],
  ["❌ reuse a deleted number", "bad"],
  ["❌ change type across wire types (int64 → string)", "bad"],
];
const CHANGE_AT = [3, 6, 10, 14, 19, 19, 23];
const evolution = scene(
  "evolution",
  "Schema evolution: safe in both directions",
  34,
  [
    txt(
      "both",
      85,
      64,
      1110,
      "during a rolling deploy: new writer → old reader **and** old writer → new reader",
      22,
      { tone: "ghost", keys: enter(0.5) },
    ),
    ...CHANGES.map(([t, tone], i) =>
      chip(`c${i}`, 85, 110 + i * 56, t, tone, {
        size: 22,
        keys: enter(CHANGE_AT[i]),
      }),
    ),
    chip(
      "buf",
      85,
      520,
      "🛡️ buf breaking in CI · a truly breaking change gets a new package: v2",
      "spring",
      { size: 22, keys: enter(27) },
    ),
  ],
  [
    [
      0.3,
      "During a rolling deploy, old and new versions run side by side, for minutes, or for months on mobile. Every change must work in both directions.",
    ],
    [3, "Adding a field with a new number is safe."],
    [6, "Deleting a field is safe, if you reserve its number and its name."],
    [
      10,
      "Renaming is fine on the wire, but breaks JSON transcoding and field masks.",
    ],
    [
      14,
      "A new enum value reaches old Java readers as unrecognized. A switch without a default can break.",
    ],
    [
      19,
      "Changing a field’s number, or reusing a deleted one, breaks readers.",
    ],
    [
      23,
      "So does changing a type across wire types, like int sixty-four to string.",
    ],
    [
      27,
      "Make it mechanical. Run buf breaking in CI, and for a change you really need, publish a new version two package.",
    ],
  ],
);

/* ---------- 5. HTTP/2 underneath ---------- */
const FRAMES: [string, string, Tone, number][] = [
  ["HEADERS", "method path · deadline", "info", 3],
  ["DATA", "Protobuf bytes", "java", 5],
  ["HEADERS", ":status 200", "ok", 7],
  ["DATA", "the response", "java", 7],
  ["TRAILERS", "grpc-status", "warn", 10],
];
const http2 = scene(
  "http2",
  "HTTP/2: what’s underneath a call",
  32,
  [
    ...FRAMES.map(([t, sub, tone, a], i) =>
      box(`f${i}`, 85 + i * 225, 64, 210, 100, t, {
        sub,
        tone,
        size: 22,
        keys: enter(a),
      }),
    ),
    txt(
      "tr",
      85,
      190,
      1110,
      "HTTP status is 200 even when the call fails: **the real result is in the trailers**",
      22,
      { tone: "warn", keys: enter(10) },
    ),
    chip(
      "p1",
      85,
      250,
      "🔌 every proxy must speak HTTP/2 end to end · browsers need gRPC-Web",
      "warn",
      { size: 22, keys: enter(15) },
    ),
    chip(
      "p2",
      85,
      310,
      "🧵 one TCP connection, many concurrent calls: one HTTP/2 stream each",
      "info",
      { size: 22, keys: enter(19) },
    ),
    chip(
      "p3",
      85,
      370,
      "📌 a long stream is pinned to one server: cap its lifetime, resume from an ID",
      "warn",
      { size: 22, keys: enter(23) },
    ),
    txt(
      "edge",
      85,
      450,
      1110,
      "REST at the edge · gRPC between services · events for anything async",
      24,
      { tone: "spring", weight: 700, keys: enter(27) },
    ),
  ],
  [
    [0.3, "Underneath, every call is one HTTP 2 stream."],
    [3, "Headers name the method, and carry the deadline."],
    [5, "Data frames carry the Protobuf bytes, each with a length prefix."],
    [7, "The response starts with status two hundred, then its message."],
    [
      10,
      "And the real result comes last, in the trailers. That’s why the HTTP status is two hundred even when the call fails.",
    ],
    [
      15,
      "So every proxy in the path must speak HTTP 2 end to end, and browsers need gRPC-Web.",
    ],
    [19, "Hundreds of calls share one connection, each on its own stream."],
    [
      23,
      "A long-lived stream stays pinned to one server. Give it a maximum lifetime, and let the client resume from the last event ID.",
    ],
    [
      27,
      "A common senior answer: REST at the edge, gRPC between services, and events for anything that can wait.",
    ],
  ],
);

/* ---------- 6. the euros that became delivery notes ---------- */
const FIX: [string, number][] = [
  ['① reserved 3; reserved "currency";', 22],
  ["② string delivery_note = 10;   a brand-new number", 25],
  ["③ buf breaking in CI blocks deletes without reserved", 28],
];
const euros = scene(
  "delivery-notes",
  "Invoices in the currency “Leave at the back door”",
  36,
  [
    chip(
      "sym",
      85,
      64,
      "🧾 invoices in the currency “Leave at the back door” · no errors in any log",
      "bad",
      {
        size: 22,
        keys: [
          ...enter(0.5),
          at(32, {
            text: "✅ old and new services agree again · unsafe changes now fail the build",
            tone: "ok",
          }),
        ],
      },
    ),
    box("old", 85, 130, 540, 100, "removed: string currency = 3", {
      sub: "“everything is EUR now” · no reserved",
      tone: "warn",
      size: 24,
      keys: [...enter(4), ...exit(20.5)],
    }),
    box("new", 655, 130, 540, 100, "added: string delivery_note = 3", {
      sub: "“3 is free”",
      tone: "bad",
      size: 24,
      keys: [...enter(7), ...exit(20.5)],
    }),
    txt(
      "why",
      85,
      260,
      1110,
      "same number + same wire type → the old reader **trusts it**",
      22,
      { tone: "warn", keys: [...enter(11), ...exit(20.5)] },
    ),
    txt(
      "raw",
      85,
      310,
      1110,
      "protoc --decode_raw showed field 3 · a string · read as currency",
      20,
      { tone: "ghost", keys: [...enter(15), ...exit(20.5)] },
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
      "A real case. After a payments deploy, the old invoicing service started issuing invoices in the currency “Leave at the back door”. No exceptions, no errors.",
    ],
    [
      4,
      "A team had removed the currency field, number three, without reserving it.",
    ],
    [
      7,
      "Two sprints later, someone added a delivery note field, also number three, because three looked free.",
    ],
    [
      11,
      "Same number, same wire type. The old reader had no way to know, so it trusted the bytes.",
    ],
    [
      15,
      "Decoding the raw bytes showed it: field three, a string, read as the currency.",
    ],
    [22, "The fix: reserve number three and the old name."],
    [25, "Give the new field a brand-new number."],
    [
      28,
      "And run buf breaking in CI, so deleting a field without reserving it fails the build.",
    ],
    [32, "Old and new services agree again, and unsafe changes can’t ship."],
  ],
);

const recap = recapScene([
  [
    "🔢  Field numbers and wire types are the contract",
    "Field numbers, not names, are the contract.",
  ],
  [
    "🚫  Never change or reuse a number: reserve deleted ones",
    "Never change or reuse a number. Reserve deleted ones.",
  ],
  [
    "➕  Adding fields is safe: unknown fields are kept",
    "Adding fields is safe.",
  ],
  [
    "0️⃣  proto3 hides defaults: optional for presence",
    "Use optional when zero and “not set” differ.",
  ],
  [
    "🧵  One HTTP/2 stream per call; result in trailers",
    "A call is one HTTP 2 stream, with its result in the trailers.",
  ],
  [
    "🛡️  buf breaking in CI · REST at the edge, gRPC inside",
    "And buf breaking in CI.",
  ],
]);

const outro = outroScene({
  lab: "Schema evolution lab",
  blurb: "change a .proto and decode the real bytes",
  said: "Now try it yourself: open the schema evolution lab on The Java Loom, change a proto file, and see what old and new clients decode.",
});

const spec: ExplainerSpec = {
  slug: "grpc-protobuf",
  title: "gRPC & Protocol Buffers",
  subtitle: "Field numbers are the contract",
  scenes: [intro, phone, contract, wire, evolution, http2, euros, recap, outro],
};

export default spec;
