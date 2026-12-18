---
slug: grpc-protobuf
title: gRPC & Protocol Buffers Fundamentals
level: Advanced
readTime: 22
tags: gRPC, Protocol Buffers, HTTP/2, schema evolution, streaming
summary: How gRPC really works — Protobuf's wire format, HTTP/2 framing, the four RPC types, and the schema-evolution rules that decide whether a deploy breaks every client.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "gRPC & Protobuf in 2 minutes",
 "cards": [
  {
   "emoji": "📄",
   "title": "The contract comes first",
   "text": "You write a `.proto` file (messages + services) and generate Java client and server code from it. Both sides share one schema.",
   "tone": "info"
  },
  {
   "emoji": "🔢",
   "title": "Field numbers, not names",
   "text": "On the wire, Protobuf sends **field number + value**, never the name. That's why it's small and fast, and why numbers are sacred.",
   "punch": "The number IS the field."
  },
  {
   "emoji": "🚫",
   "title": "Never reuse a number",
   "text": "Delete a field? Mark its number `reserved`. Reuse it with a new meaning and old clients read the wrong data, silently.",
   "tone": "bad"
  },
  {
   "emoji": "✅",
   "title": "Safe changes",
   "text": "Adding new fields with new numbers is safe: old code ignores unknown fields. Renaming is safe too (names aren't sent).",
   "tone": "ok"
  },
  {
   "emoji": "🛣️",
   "title": "Runs on HTTP/2",
   "text": "Many calls share **one connection** as separate streams. Fast, but it confuses simple load balancers (see the production lesson).",
   "tone": "info"
  },
  {
   "emoji": "4️⃣",
   "title": "Four call types",
   "text": "**Unary** (request → response), **server streaming**, **client streaming**, **bidirectional**.",
   "punch": "Internal, low-latency, typed calls → gRPC. Public web APIs → REST.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "You removed field `amount = 4` and later added `delivery_note = 4`. What happens with old clients?",
  "options": [
   "Old clients decode delivery_note bytes as amount: silent data corruption",
   "Nothing, names differ",
   "Compilation fails",
   "gRPC rejects the call"
  ],
  "answer": 0,
  "why": "Only the number is on the wire. Always `reserved 4;` when deleting a field."
 }
}
```

## Start here: the mental model

**In one sentence:** gRPC lets one service call a method on another service as if it were a local Java method. The contract is a `.proto` file, the data travels as compact binary Protocol Buffers, and the transport is HTTP/2.

**An analogy: a phone call vs posting letters.**

- **REST + JSON** is like posting letters written in English. Anyone can read them, they're easy to debug, but they are long, and every letter is opened, read and interpreted by hand.
- **gRPC + Protobuf** is like a phone line with an agreed codebook. Both sides have the same codebook (the `.proto` file), so they can say "field 2 = 1999" instead of `"amountCents": 1999`. One phone line (an HTTP/2 connection) carries many conversations at once.

**Three things that make gRPC different from REST:**

1. **Contract first.** You write the `.proto` file, and the compiler generates the client stub and the server base class in Java (and Go, Python, …). Nobody hand-writes request/response classes.
2. **Binary and typed.** Messages are Protobuf, usually 3–10× smaller than the equivalent JSON and much cheaper to parse.
3. **Streaming is built in.** Besides request → response, a call can stream many messages from the server, from the client, or both directions at once.

**The catch:** because the wire format refers to fields by *number*, not by name, careless changes to a `.proto` file silently corrupt data instead of failing loudly. Most senior gRPC questions are about this.

## Key terms

| Term | Plain meaning |
|---|---|
| `.proto` file | The contract: messages (data types) and services (methods) |
| Protocol Buffers (Protobuf) | Google's binary serialization format used by gRPC |
| `protoc` | The compiler that turns `.proto` into Java classes and stubs |
| Field number | The number after `=` (`string id = 1;`). This, not the name, is what goes on the wire |
| Wire type | How a field's bytes are laid out: VARINT (0), I64 (1), LEN (2), I32 (5) |
| Stub | Generated client class; calling `stub.getOrder(req)` makes the RPC |
| `ImplBase` | Generated server base class you extend to implement a service |
| Channel | Long-lived client-side connection manager to a target (`orders:9090`) |
| HTTP/2 stream | One logical request/response exchange inside a shared TCP connection |
| Unary / streaming RPC | One request + one response, vs many messages in one or both directions |
| Status code | gRPC's result code (`OK`, `NOT_FOUND`, `DEADLINE_EXCEEDED`…) sent in HTTP/2 trailers |
| Unknown fields | Fields a reader's schema doesn't know; Protobuf keeps them instead of failing |
| `reserved` | Marks deleted field numbers/names so nobody can reuse them |

## The contract: a .proto file

```protobuf
syntax = "proto3";

package acme.orders.v1;
option java_multiple_files = true;
option java_package = "com.acme.orders.v1";

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);                       // unary
  rpc WatchOrders (WatchOrdersRequest) returns (stream OrderEvent);     // server streaming
  rpc UploadLines (stream OrderLine) returns (UploadSummary);           // client streaming
  rpc Chat (stream ChatMessage) returns (stream ChatMessage);           // bidirectional
}

message GetOrderRequest { string order_id = 1; }

message Order {
  string id = 1;
  int64 amount_cents = 2;           // money as integer minor units, never float
  string currency = 3;
  OrderStatus status = 4;
  google.protobuf.Timestamp created_at = 5;
  repeated OrderLine lines = 6;
  optional string coupon = 7;       // proto3 'optional' = explicit presence (hasCoupon())
  reserved 8, 9;                    // numbers of deleted fields: never reuse
  reserved "discount";
}

enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 0;     // proto3 enums must start at 0: the default value
  ORDER_STATUS_PAID = 1;
  ORDER_STATUS_SHIPPED = 2;
}
```

The `protobuf-maven-plugin` (or the Gradle `com.google.protobuf` plugin) with the `protoc-gen-grpc-java` plugin generates, per service, `OrderServiceGrpc` with:

- `OrderServiceGrpc.OrderServiceImplBase`: extend it on the server;
- `newBlockingStub(channel)`, `newStub(channel)` (async, `StreamObserver` callbacks) and `newFutureStub(channel)` (`ListenableFuture`) for clients.

Conventions worth knowing: put the version in the package (`acme.orders.v1`), name fields in `snake_case` (Java gets `getAmountCents()`), use well-known types (`Timestamp`, `Duration`, `google.protobuf.StringValue` wrappers) instead of inventing your own, and give every RPC its own request and response message, even if they're tiny today, so you can add fields later without changing the signature.

## How Protobuf encodes a message

Each field is written as a **tag** followed by a **value**. The tag is `(field_number << 3) | wire_type`, encoded as a varint.

```diagram
{
 "type": "segments",
 "title": "The same Order as JSON vs Protobuf (bytes)",
 "unit": "bytes",
 "variants": [
  {
   "label": "Protobuf: 13 bytes",
   "note": "Order{id=\"o-1\", amount_cents=1999, currency=\"EUR\"} → 0A 03 6F 2D 31 · 10 CF 0F · 1A 03 45 55 52",
   "segments": [
    { "label": "tag 0A", "size": 1, "color": "#a35cff", "detail": "`0A` = field 1, wire type 2 (LEN): (1 << 3) | 2." },
    { "label": "len 03", "size": 1, "color": "#8a94a3", "detail": "Length prefix: the string is 3 bytes long." },
    { "label": "\"o-1\"", "size": 3, "color": "#3e9bff", "detail": "UTF-8 bytes `6F 2D 31`. No quotes, no field name." },
    { "label": "tag 10", "size": 1, "color": "#a35cff", "detail": "`10` = field 2, wire type 0 (VARINT): (2 << 3) | 0." },
    { "label": "1999", "size": 2, "color": "#6db33f", "detail": "Varint `CF 0F`: 7 bits per byte, high bit = 'more bytes follow'. Small numbers take fewer bytes." },
    { "label": "tag 1A", "size": 1, "color": "#a35cff", "detail": "`1A` = field 3, wire type 2 (LEN)." },
    { "label": "len 03", "size": 1, "color": "#8a94a3", "detail": "3 bytes follow." },
    { "label": "\"EUR\"", "size": 3, "color": "#3e9bff", "detail": "`45 55 52`." }
   ]
  },
  {
   "label": "JSON: 48 bytes",
   "note": "{\"id\":\"o-1\",\"amountCents\":1999,\"currency\":\"EUR\"} — field names travel in every message.",
   "segments": [
    { "label": "punctuation", "size": 17, "color": "#8a94a3", "detail": "Braces, quotes, colons and commas." },
    { "label": "field names", "size": 21, "color": "#f5c26b", "detail": "`id`, `amountCents`, `currency` — repeated in every single message." },
    { "label": "values", "size": 10, "color": "#3e9bff", "detail": "`o-1`, `1999` as 4 ASCII digits, `EUR`. Numbers must be parsed from text." }
   ]
  }
 ]
}
```

What follows from the encoding:

- **Names are not on the wire, numbers are.** Renaming a field is wire-compatible; renumbering it is a breaking change.
- **Field numbers 1–15 take one byte of tag**, 16–2047 take two. Give the hot, frequent fields small numbers.
- **Default values are not sent in proto3.** `0`, `""`, `false` and the first enum value are simply omitted. That's why a reader can't tell "amount is 0" from "amount wasn't set" unless the field is `optional` (explicit presence, `hasX()`) or a wrapper type.
- **Unknown fields are preserved.** A reader that doesn't know field 7 keeps its bytes and writes them back out when it re-serializes. This is what makes adding fields safe.
- **Repeated scalars are packed** by default in proto3: one tag, one length, then all the values.

## Schema evolution: the rules that prevent outages

During a rolling deploy, old and new versions of every client and server run at the same time, for minutes or months (think mobile apps). Every change must be safe in **both directions**: new writer → old reader and old writer → new reader.

| Change | Safe? | What actually happens |
|---|---|---|
| Add a field with a new number | ✅ Safe | Old readers keep it as an unknown field; new readers see the default when it's absent |
| Delete a field and `reserved` its number + name | ✅ Safe | Old readers see the default value; the number can never be reused |
| Rename a field | ⚠️ Wire-safe | Binary is fine; breaks JSON transcoding, `FieldMask`s and code using the old name |
| Add an enum value | ⚠️ Careful | Old Java readers get `UNRECOGNIZED` (`getStatusValue()` returns the number); `switch` without a default breaks |
| `int32` ↔ `int64` / `uint32` ↔ `uint64` | ⚠️ Risky | Same wire type; values that don't fit are silently truncated |
| Change a field's number | ❌ Breaking | Old readers see the field as missing (default), new data goes to an unknown field |
| Reuse a deleted field's number | ❌ Breaking | Old readers decode the new field *as the old one*: silent corruption |
| Change type across wire types (`int64` → `string`) | ❌ Breaking | Readers can't decode it; the value is treated as unknown and lost |
| Move a field into or out of a `oneof` | ❌ Risky | Can drop data when several members are set |

The playground above encodes real bytes for each of these changes and shows what an old client and a new client decode.

**Make it mechanical:** run `buf breaking --against '.git#branch=main'` in CI so a pull request that renumbers or reuses a field fails the build. For a breaking change you truly need, publish a new package (`acme.orders.v2`) and run both services side by side until clients have moved.

## HTTP/2: what's underneath a call

```diagram
{
 "type": "layers",
 "title": "The gRPC stack in Java",
 "layout": "stack",
 "groups": [
  {
   "label": "Your code",
   "sub": "stub.getOrder(req) · extends OrderServiceImplBase",
   "tone": "ok",
   "detail": "Generated stubs and base classes. You never touch HTTP/2 directly."
  },
  {
   "label": "gRPC runtime (grpc-java)",
   "sub": "interceptors · deadlines · status codes · load balancing · retries",
   "detail": "Client and server interceptors run here (auth, logging, metrics). The channel owns name resolution and the load-balancing policy.",
   "items": [
    { "label": "Channel", "detail": "Resolves `dns:///orders:9090` to addresses and keeps sub-channels (connections) to them." },
    { "label": "LB policy", "detail": "`pick_first` (default) or `round_robin`, chosen per channel or via service config." },
    { "label": "Interceptors", "detail": "Like servlet filters: add metadata (headers), auth, tracing, metrics." }
   ]
  },
  {
   "label": "Message framing",
   "sub": "5-byte prefix: compressed flag + 4-byte length, then the Protobuf bytes",
   "detail": "Each gRPC message inside an HTTP/2 DATA frame is length-prefixed, which is how a stream can carry many messages."
  },
  {
   "label": "HTTP/2 (Netty)",
   "sub": "streams · HEADERS / DATA / trailers · HPACK · flow control",
   "detail": "A call is one HTTP/2 stream: `POST /acme.orders.v1.OrderService/GetOrder`, `content-type: application/grpc`, `grpc-timeout` header, then DATA frames, then trailers with `grpc-status` and `grpc-message`."
  },
  {
   "label": "TCP + TLS",
   "sub": "one long-lived connection, many concurrent calls",
   "tone": "warn",
   "detail": "Because the connection is long-lived and multiplexed, a plain L4 load balancer pins *all* calls from a client to one server. See the production lesson."
  }
 ]
}
```

A unary call on the wire:

```
HEADERS  :method POST  :path /acme.orders.v1.OrderService/GetOrder
         content-type application/grpc   grpc-timeout 300m   authorization Bearer …
DATA     00 | 00 00 00 05 | 0A 03 6F 2D 31          ← 1-byte flag, 4-byte length, Protobuf
HEADERS  :status 200  content-type application/grpc
DATA     00 | 00 00 00 0D | 0A 03 6F 2D 31 10 CF 0F 1A 03 45 55 52
HEADERS  grpc-status 0                                 ← trailers: the real result
```

Note that HTTP status is `200` even for most failures: the gRPC result is in the **trailers** (`grpc-status`, `grpc-message`, and `grpc-status-details-bin` for rich errors). This is why gRPC needs proxies that fully support HTTP/2 trailers, and why browsers need gRPC-Web.

What HTTP/2 gives gRPC:

- **Multiplexing:** hundreds of concurrent calls share one TCP connection, without head-of-line blocking at the HTTP level (TCP-level loss still stalls all streams).
- **HPACK header compression:** repeated headers like `:path` and `authorization` become a few bytes.
- **Flow control:** per-stream and per-connection windows stop a fast sender from overwhelming a slow receiver; gRPC streaming builds back-pressure on top of it.

## The four kinds of RPC

```diagram
{
 "type": "flow",
 "title": "Choosing an RPC type",
 "nodes": [
  { "id": "q1", "label": "One request, one response?", "kind": "decision", "detail": "Most calls are this: fetch, create, update." },
  { "id": "unary", "label": "Unary", "kind": "ok", "detail": "`rpc GetOrder(GetOrderRequest) returns (Order)`. Simplest to retry, cache, load-balance and reason about. Default choice." },
  { "id": "q2", "label": "Server pushes many results or live updates?", "kind": "decision", "detail": "A large result set, or a feed of events." },
  { "id": "server", "label": "Server streaming", "kind": "ok", "detail": "`returns (stream OrderEvent)`. Client sends one request and reads messages until the server completes. Good for large exports and change feeds." },
  { "id": "q3", "label": "Client uploads many items, gets one summary?", "kind": "decision", "detail": "Batch ingestion, telemetry upload." },
  { "id": "client", "label": "Client streaming", "kind": "ok", "detail": "`rpc UploadLines(stream OrderLine) returns (UploadSummary)`. Server replies once the client calls `onCompleted()`." },
  { "id": "bidi", "label": "Bidirectional streaming", "kind": "warn", "detail": "Both sides send independently on one stream: chat, collaborative editing, game state. Most powerful, hardest to load-balance, retry and debug." }
 ],
 "variants": [
  { "label": "fetch an order", "path": ["q1", "unary"], "answers": { "q1": "yes" }, "tone": "ok", "note": "Unary. Don't stream just because you can." },
  { "label": "live order status feed", "path": ["q1", "q2", "server"], "answers": { "q1": "no", "q2": "yes" }, "tone": "ok", "note": "Server streaming. Plan for reconnects: the client resumes from the last event id it saw." },
  { "label": "bulk upload 50k lines", "path": ["q1", "q2", "q3", "client"], "answers": { "q1": "no", "q2": "no", "q3": "yes" }, "tone": "ok", "note": "Client streaming, with flow control so a fast client doesn't overflow the server." },
  { "label": "two-way chat", "path": ["q1", "q2", "q3", "bidi"], "answers": { "q1": "no", "q2": "no", "q3": "no" }, "tone": "warn", "note": "Bidirectional. Long-lived streams pin to one server: plan connection draining and reconnects." }
 ]
}
```

A long-lived stream is pinned to one server for its whole life. Load balancers can't move it, deploys must drain it, and on any network blip the client has to reconnect and resume. Give streams a maximum lifetime and make resumption explicit (`resume_after_event_id`).

## gRPC vs REST vs messaging

| | REST / JSON | gRPC | Kafka / SQS |
|---|---|---|---|
| Style | Resources over HTTP verbs | Methods on services | Fire-and-forget events |
| Contract | OpenAPI (often after the fact) | `.proto`, code generated | Schema registry (Avro/Protobuf) |
| Payload | Text JSON | Binary Protobuf | Any |
| Streaming | SSE / WebSocket bolt-ons | Native, 4 types | Native (log) |
| Browsers | Native | Needs gRPC-Web or JSON transcoding | No |
| Coupling | Synchronous | Synchronous | Asynchronous |
| Best for | Public APIs, browser clients, caching | Internal service-to-service, low latency, polyglot, streaming | Decoupling, buffering, fan-out |

A common senior answer: **REST (or GraphQL) at the edge, gRPC between internal services, events for anything that doesn't need an immediate answer.** You can expose a gRPC service as REST too, with JSON transcoding (`google.api.http` annotations in the proto, served by Envoy or a gateway) instead of maintaining two implementations.

## Worked example: the deploy that turned euros into delivery notes

**Setup.** `Order` had `string currency = 3;`. A team removed `currency` ("everything is EUR now") without adding `reserved 3;`. Two sprints later another engineer added `string delivery_note = 3;` because 3 was "free".

**Symptom.** After the payments service deployed the new schema, the old invoicing service (still on the old schema) started generating invoices in the currency `"Leave at the back door"`. No exceptions, no errors in any log.

**Step 1 — decode the bytes.** `protoc --decode_raw < order.bin` showed field 3 present with a LEN value. The new writer meant "delivery note"; the old reader's schema said field 3 is `currency`, same wire type (LEN), so it decoded perfectly — into the wrong meaning.

**Step 2 — why nothing failed.** Protobuf has no field names or checksums on the wire. Same number + same wire type = the reader trusts it. Had the new field been an `int32`, the old reader would have seen a wire-type mismatch and put the bytes in unknown fields — data loss instead of corruption, but still silent.

**Step 3 — the fix.**

```protobuf
message Order {
  string id = 1;
  int64 amount_cents = 2;
  reserved 3;                    // was: string currency
  reserved "currency";
  string delivery_note = 10;     // new number
}
```

Plus `buf breaking` in CI. Its wire rules reject deleting a field without reserving its number (`FIELD_NO_DELETE_UNLESS_NUMBER_RESERVED`), and once a number is reserved, `protoc` itself refuses to compile a field that uses it.

**How to tell it in an interview.** "Protobuf identifies fields by number and wire type only. Reusing a number with the same wire type silently re-interprets data in old readers. We reserve every deleted number and name, and `buf breaking` in CI blocks unsafe changes."

## Cheat sheet

- **Field numbers are the contract,** names are not. Never change or reuse a number; `reserved` deleted ones.
- **Add fields freely;** old readers keep them as unknown fields.
- **proto3 doesn't send defaults;** use `optional` or wrappers when "unset" and "zero" mean different things.
- **Enums:** first value `X_UNSPECIFIED = 0`; handle `UNRECOGNIZED` in Java.
- **Money as `int64` minor units** (or `google.type.Money`), time as `google.protobuf.Timestamp`.
- **One request/response message per RPC,** version in the package (`v1`), `buf lint` + `buf breaking` in CI.
- **A call = one HTTP/2 stream;** the result is in the trailers (`grpc-status`), not the HTTP status.
- **Unary by default;** stream only for large results, live feeds, uploads or real two-way traffic.
- **REST at the edge, gRPC inside, events for async.** Browsers need gRPC-Web or JSON transcoding.

<!-- signals -->
- Explains that Protobuf encodes field numbers and wire types, and derives the evolution rules from that.
- Uses `reserved`, `optional`, well-known types and `buf breaking` without being prompted.
- Knows a gRPC call is an HTTP/2 stream with status in trailers, and what that means for proxies and browsers.
- Chooses between unary and streaming deliberately, and plans for resumption, draining and back-pressure.
- Positions gRPC against REST and messaging by use case, not by hype.

<!-- pitfalls -->
- Reusing or renumbering field numbers, or deleting fields without `reserved`.
- Assuming proto3 tells you whether a scalar was set (it doesn't, without `optional`).
- `switch` over an enum without handling `UNRECOGNIZED` from newer servers.
- Reusing one request message across many RPCs, then being unable to evolve them independently.
- Streaming everything "for performance", then fighting load balancing and retries.
- Putting gRPC behind a proxy or load balancer that doesn't support HTTP/2 end to end.

<!-- questions -->
### Q: How does Protobuf encode a message, and why does that matter for schema changes?
Each field is written as a tag — `(field_number << 3) | wire_type` as a varint — followed by the value: varints for integers/bools/enums, length-prefixed bytes for strings, bytes and nested messages, fixed 4/8 bytes for fixed/float/double. Field names never appear. So the field **number** and **wire type** are the contract: renaming is wire-safe, but changing a number, reusing a deleted number, or changing to a type with a different wire type breaks old readers — often silently. proto3 omits default values, and readers preserve unknown fields, which is why adding fields is safe in both directions.

### Q: [Core] What are the four types of gRPC calls?
Unary (one request, one response), server streaming (one request, a stream of responses), client streaming (a stream of requests, one response) and bidirectional streaming (both sides stream independently on one HTTP/2 stream). Unary is the default; streaming is for large result sets, live feeds, uploads and conversational protocols.

### Q: Which `.proto` changes are backward compatible?
Safe: adding new fields with new numbers, deleting fields while reserving their numbers and names, adding RPCs and services. Careful: adding enum values (old clients see `UNRECOGNIZED`), renaming fields (breaks JSON and field masks), widening `int32` to `int64` (truncation in old readers). Breaking: changing or reusing field numbers, changing types across wire types, moving fields in or out of a `oneof`, changing a method's request/response type. Enforce with `buf breaking` in CI, and use a new versioned package for intentional breaks.

### Q: [Expert] Why is the HTTP status usually 200 even when a gRPC call fails?
A gRPC call is one HTTP/2 stream: headers, length-prefixed messages in DATA frames, then **trailers** carrying `grpc-status`, `grpc-message` and optionally `grpc-status-details-bin`. The response headers (with `:status 200`) can be sent before the server knows the outcome — essential for streaming — so the real result goes in trailers. Consequences: every hop must support HTTP/2 trailers end to end, browsers can't read trailers via fetch (hence gRPC-Web, which moves them into the body), and monitoring must read `grpc-status`, not HTTP status, to count errors.

### Q: How does proto3 handle "field not set" vs "field set to zero"?
For plain scalar fields (implicit presence), it can't: defaults (`0`, `""`, `false`, enum 0) are not serialized, so both look identical and the getter returns the default. When the difference matters — partial updates, "discount 0%" vs "no discount" — mark the field `optional` (generates `hasX()`), use a wrapper type like `google.protobuf.Int64Value`, or a `oneof`. Message-typed fields always have presence.

### Q: [Advanced] When would you choose gRPC over REST, and when not?
gRPC fits internal, service-to-service calls where you control both sides: strong generated contracts, smaller and faster payloads, deadlines and cancellation built in, streaming, and polyglot stubs. REST fits public and browser-facing APIs (native browser support, HTTP caching, human-readable debugging, broad tooling) and partners who won't adopt Protobuf. Neither replaces messaging for asynchronous decoupling. A common setup is REST/GraphQL at the edge, gRPC internally, and JSON transcoding where one gRPC service must also speak REST.
