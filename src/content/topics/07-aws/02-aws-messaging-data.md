---
slug: aws-messaging-data
title: SQS, SNS & DynamoDB Patterns for Java Services
level: Advanced
readTime: 30
tags: SQS, SNS, EventBridge, Kinesis, DynamoDB, Spring Cloud AWS, idempotency
summary: At-least-once delivery done right — SQS visibility timeouts, DLQs, FIFO and partial batch failures, SNS fan-out and EventBridge routing, and DynamoDB data modelling with conditional writes, optimistic locking and hot-partition avoidance.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Queues & DynamoDB in 2 minutes",
 "cards": [
  {
   "emoji": "📮",
   "title": "Why queues?",
   "text": "Placing an order shouldn't wait for email, invoices and the warehouse. Save the order, **drop a message**, reply instantly. Others do their part later.",
   "punch": "Queues let the user stop waiting."
  },
  {
   "emoji": "📥",
   "title": "SQS = a tray of parcels",
   "text": "A worker takes a message and SQS **hides** it (it doesn't delete it!). Worker finishes → deletes it. Worker dies → it reappears for someone else.",
   "punch": "Receive ≠ delete.",
   "tone": "info"
  },
  {
   "emoji": "👯",
   "title": "So duplicates WILL happen",
   "text": "If a worker is slower than the hiding time (the **visibility timeout**, 30 s by default), a second worker gets the same message. Customer charged twice. 😬",
   "punch": "Every consumer must be idempotent.",
   "tone": "bad"
  },
  {
   "emoji": "🛡️",
   "title": "How to be idempotent",
   "text": "Before charging, write “order 981 charged” to DynamoDB **only if it isn't there yet**. A second copy of the message sees it and skips.",
   "punch": "Same message twice = same result.",
   "tone": "ok"
  },
  {
   "emoji": "☠️",
   "title": "Poison messages → DLQ",
   "text": "A message that always fails would loop forever. After N tries, SQS moves it to a **dead-letter queue**. Alarm on it, fix the bug, replay.",
   "tone": "warn"
  },
  {
   "emoji": "📢",
   "title": "SNS = loudspeaker",
   "text": "Publish once and every subscribed queue gets a copy. Billing, email and the warehouse each get their **own queue**, so a slow one can't block the others.",
   "punch": "SNS → one SQS queue per service."
  },
  {
   "emoji": "🧭",
   "title": "EventBridge vs Kinesis",
   "text": "**EventBridge:** routing rules, like “big orders → fraud team”. **Kinesis:** an ordered, replayable log, like Kafka.",
   "tone": "info"
  },
  {
   "emoji": "🗂️",
   "title": "DynamoDB = pigeonholes",
   "text": "Look up by key: instant at any size. Search everything (a **scan**): slow and costly. So write your queries down first, then design the keys.",
   "punch": "Access patterns first, table second.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "A payment worker sometimes charges customers twice. The visibility timeout is 30 s and the payment call sometimes takes 40 s. Best fix?",
  "options": [
   "Make the charge idempotent and raise the visibility timeout above the worst-case processing time",
   "Switch to a FIFO queue",
   "Delete the message before charging",
   "Add more workers"
  ],
  "answer": 0,
  "why": "The message reappeared while worker 1 was still busy. Idempotency stops the double charge; a longer timeout stops the second delivery. Deleting first would lose payments when a worker crashes."
 }
}
```

## Start here: the mental model

**In one sentence:** SQS is a to-do list that hands each item to one worker *for a limited time*, SNS and EventBridge broadcast an event to many listeners, and DynamoDB is a key-value database that is fast at any scale *only* if you design the keys around how you'll read the data.

**An analogy: a sorting office.**

- **SQS** is a tray of parcels. A worker takes one, and it becomes invisible to others for a while (the **visibility timeout**). If the worker confirms delivery (**deletes** it), it's gone. If not — the worker crashed, or took too long — the parcel reappears in the tray for someone else. That's why every message can be processed **more than once**.
- **Dead-letter queue (DLQ)**: a parcel that has come back too many times goes to a separate shelf so it stops blocking everyone.
- **SNS** is a loudspeaker: one announcement, copied to every subscribed tray (SQS queue), function or webhook — the **fan-out**.
- **DynamoDB** is a giant set of numbered pigeonholes. Finding things by pigeonhole number (the key) is instant at any size; searching every pigeonhole (a **scan**) is slow and expensive.

**New to AWS?** Read *AWS in plain words* next. It explains each service from zero. Senior-level detail sits under **Senior depth** headings.

## AWS in plain words

**Why queues and events exist at all.** When a user places an order, many things should happen: charge the card, email a receipt, tell the warehouse, update analytics. If the order API does all of that before replying, the user waits. And if the email server is down, the whole order fails. So instead the API **writes the order, drops a message somewhere, and replies at once**. Other services pick the message up and do their part in their own time. AWS gives you three ways to "drop a message somewhere": **SQS**, **SNS** and **EventBridge**. DynamoDB is often where those services keep their data.

Press **▶ Play** to follow one "order placed" event. Then try the journeys where things go wrong.

```diagram
{
 "type": "flow",
 "title": "One “order placed” event, three services",
 "logNote": "what happens, in order",
 "nodes": [
  { "id": "api", "label": "Order API (Spring Boot)", "sub": "saves the order, replies to the user", "kind": "step", "detail": "Saves the order, publishes one “OrderPlaced” message, and answers the user straight away. It does not wait for email, billing or the warehouse." },
  { "id": "sns", "label": "SNS topic “orders”", "sub": "loudspeaker: copies to every subscriber", "kind": "step", "detail": "One publish, many copies. Every queue subscribed to the topic gets its own copy of the message." },
  { "id": "q", "label": "SQS queue per service", "sub": "billing · email · warehouse", "kind": "step", "detail": "Each service has its own queue, its own pace and its own retries. A slow email service never slows down billing." },
  { "id": "worker", "label": "Billing worker takes the message", "sub": "message is hidden while it works", "kind": "step", "detail": "Receiving a message doesn't remove it. SQS only *hides* it for the visibility timeout (30 s by default). The worker must delete it when it's done." },
  { "id": "back", "label": "Worker crashed or was too slow → message reappears", "kind": "warn", "detail": "The hiding time ran out, so SQS makes the message visible again and another worker gets it. This is why every consumer must be **idempotent**: doing the same message twice must be safe." },
  { "id": "ddb", "label": "DynamoDB table", "sub": "remembers “order 981 already charged”", "kind": "ok", "detail": "The worker records the order ID with a conditional write *before* charging. A second copy of the message sees the record and skips the charge." },
  { "id": "done", "label": "Success → worker deletes it", "kind": "ok", "detail": "Deleted messages are gone for good. Job done." },
  { "id": "dlq", "label": "Failed too many times → dead-letter queue (DLQ)", "kind": "bad", "detail": "After `maxReceiveCount` attempts (say 5) the message is moved to a side queue, so one broken message can't block or loop forever. You alarm on it, fix the bug and send the messages back." }
 ],
 "variants": [
  {
   "label": "happy path",
   "path": ["api", "sns", "q", "worker", "ddb", "done"],
   "tone": "ok",
   "note": "Publish once, every service gets a copy, each worker records what it did and deletes the message.",
   "logs": [
    "Order 981 saved; user sees “Order placed” after 60 ms",
    "SNS copies OrderPlaced to 3 queues: billing, email, warehouse",
    "Billing queue now holds 1 visible message",
    "Billing worker receives it; it's hidden for 30 s",
    "DynamoDB: put PAYMENT#981 only if it doesn't exist → OK → charge the card",
    "Worker deletes the message. Email and warehouse did the same on their own queues"
   ]
  },
  {
   "label": "worker too slow (duplicate)",
   "path": ["api", "sns", "q", "worker", "back", "worker", "ddb", "done"],
   "tone": "warn",
   "note": "The same message was delivered twice. Idempotency (the DynamoDB record) is what stops a double charge.",
   "logs": [
    "Order 981 saved, OrderPlaced published",
    "SNS → billing queue",
    "1 visible message",
    "Worker A receives it, calls the payment provider… which takes 40 s",
    "30 s visibility timeout runs out → message visible again",
    "Worker B receives the same message",
    "Worker A already wrote PAYMENT#981; B's conditional write fails → B skips the charge",
    "Message deleted. One charge, not two"
   ]
  },
  {
   "label": "broken message (DLQ)",
   "path": ["api", "sns", "q", "worker", "back", "worker", "back", "dlq"],
   "tone": "bad",
   "note": "A message that can never succeed (bad data, a bug) is parked in the DLQ instead of retrying forever.",
   "logs": [
    "Order 982 saved with a malformed address",
    "SNS → billing queue",
    "1 visible message",
    "Attempt 1: worker throws ValidationException",
    "Timeout → visible again",
    "Attempts 2–4 fail the same way",
    "Visible again (receive count 5)",
    "Receive count > maxReceiveCount → moved to billing-dlq; alarm fires; the queue keeps flowing"
   ]
  }
 ]
}
```

**The services in this lesson, one at a time.**

**SQS (Simple Queue Service)**
- *What:* a queue. Producers add messages and workers take them one by one.
- *Like:* a tray of parcels in a sorting office. Taking a parcel hides it for a while. If you don't confirm delivery in time, it goes back in the tray.
- *Why:* buffer work, absorb traffic bursts and retry failures, without the sender having to wait.

**Dead-letter queue (DLQ)**
- *What:* a second SQS queue where messages go after failing too many times.
- *Like:* a "problem parcels" shelf.
- *Why:* one broken message shouldn't loop forever or block others, and you want to see it.

**SNS (Simple Notification Service)**
- *What:* publish one message and SNS copies it to every subscriber (SQS queues, Lambdas, HTTP endpoints, email).
- *Like:* a loudspeaker announcement.
- *Why:* one event, many interested services, and the sender doesn't need to know who they are (**fan-out**).

**EventBridge**
- *What:* an event bus with *rules*: "send OrderPlaced events over €1,000 to the fraud team's queue".
- *Like:* a smart post room that reads each envelope and routes it.
- *Why:* routing by content, events from other AWS services and SaaS tools, archive and replay.

**Kinesis Data Streams**
- *What:* an ordered, replayable log of events, like Kafka.
- *Like:* a CCTV recording you can rewind, rather than a tray that empties.
- *Why:* high-volume streams (clicks, IoT) where several consumers read at their own position and can re-read history.

**DynamoDB**
- *What:* a fully managed key-value and document database. Reads and writes stay fast at any size, *if* you look items up by key.
- *Like:* a wall of numbered pigeonholes. Opening pigeonhole #123 is instant; searching every pigeonhole is slow and expensive.
- *Why:* huge scale with no servers to manage. The price is that you must design the keys around the questions you'll ask.

**The three ideas that answer most interview questions:**
1. SQS may deliver a message **more than once**, so make every consumer **idempotent**.
2. The **visibility timeout** must be longer than the processing time.
3. In DynamoDB you design **keys from access patterns**, and you prevent lost updates with **conditional writes**.

## Key terms

| Term | Plain meaning |
|---|---|
| Standard queue | At-least-once delivery, best-effort ordering, practically unlimited throughput |
| FIFO queue | Ordered per message group, deduplicated within a 5-minute window, lower throughput |
| Visibility timeout | How long a received message stays hidden before it can be received again |
| Receive count | How many times a message has been received; drives DLQ redrive |
| Dead-letter queue (DLQ) | Where messages go after `maxReceiveCount` failed attempts |
| Long polling | `WaitTimeSeconds` up to 20 s: fewer empty receives, lower cost |
| Partial batch response | Lambda tells SQS which messages in a batch failed, so only those retry |
| SNS topic / filter policy | Pub/sub fan-out; subscribers can receive only matching messages |
| EventBridge | Event bus with content-based routing rules, many targets, archive and replay |
| Kinesis Data Streams | Ordered, replayable stream with shards (Kafka-like) |
| Partition key / sort key | DynamoDB's primary key: the partition key picks the storage partition; the sort key orders items within it |
| GSI | Global secondary index: an alternative key, eventually consistent |
| Conditional write | Write only if a condition holds (`attribute_not_exists`, version matches) |
| Hot partition | One key receiving a disproportionate share of traffic and getting throttled |

## SQS: how a message moves

> **In plain words:** a message in SQS is in one of a few states. **Visible**: waiting for a worker. **In flight**: a worker has it and it's hidden. **Deleted**: done. If the worker doesn't delete it before the hiding time (the *visibility timeout*) runs out, it becomes visible again and someone else gets it. After too many attempts it moves to the DLQ. If nobody processes it before the retention period ends (4 days by default), it's lost. Tap the states and arrows below.

```diagram
{
 "type": "states",
 "title": "Life of an SQS message",
 "width": 680,
 "height": 270,
 "start": "visible",
 "states": [
  {
   "id": "visible",
   "label": "VISIBLE",
   "x": 110,
   "y": 70,
   "tone": "info",
   "detail": "In the queue, available to `ReceiveMessage`. Counts toward `ApproximateNumberOfMessagesVisible`."
  },
  {
   "id": "inflight",
   "label": "IN FLIGHT",
   "x": 370,
   "y": 70,
   "tone": "warn",
   "detail": "Received by a consumer and hidden for the visibility timeout (default 30 s, max 12 h). Counts toward `ApproximateNumberOfMessagesNotVisible`."
  },
  {
   "id": "deleted",
   "label": "DELETED",
   "x": 590,
   "y": 70,
   "tone": "ok",
   "detail": "The consumer called `DeleteMessage` with the receipt handle: processed for good."
  },
  {
   "id": "dlq",
   "label": "DLQ",
   "x": 110,
   "y": 220,
   "tone": "bad",
   "detail": "Moved to the dead-letter queue once the receive count exceeds `maxReceiveCount`. Alarm on its depth; redrive back after fixing the bug."
  },
  {
   "id": "expired",
   "label": "EXPIRED",
   "x": 590,
   "y": 220,
   "tone": "bad",
   "detail": "Retention period ended (default 4 days, max 14) before anyone processed it. The data is lost."
  }
 ],
 "transitions": [
  {
   "from": "visible",
   "to": "inflight",
   "label": "ReceiveMessage",
   "detail": "Up to 10 messages per call; receive count +1."
  },
  {
   "from": "inflight",
   "to": "deleted",
   "label": "DeleteMessage",
   "detail": "Only after processing succeeded — never before."
  },
  {
   "from": "inflight",
   "to": "visible",
   "label": "timeout expires",
   "bend": 60,
   "detail": "Consumer crashed, threw, or was too slow. Another consumer gets it: if the first is still working, it's now processed twice."
  },
  {
   "from": "visible",
   "to": "dlq",
   "label": "> maxReceiveCount",
   "detail": "The receive count went above `maxReceiveCount`: a poison message stops cycling forever."
  },
  {
   "from": "visible",
   "to": "expired",
   "label": "retention ends",
   "detail": "Usually means consumers were down or far too slow, and there was no alarm on queue age."
  }
 ]
}
```

**Rules that prevent duplicates and lost work:**

- **Visibility timeout > worst-case processing time.** For Lambda triggers AWS recommends at least 6× the function timeout. For long or variable work, extend it while you work (`ChangeMessageVisibility`, a "heartbeat").
- **Delete only after success.** Deleting first and then crashing loses the message.
- **Make the consumer idempotent anyway** (at-least-once delivery, timeouts, redrives): record processed message IDs with a conditional write, or make the operation naturally idempotent (upsert, "set status = SHIPPED").
- **Always configure a DLQ** with a sensible `maxReceiveCount` (3–5) and alarm on DLQ depth and `ApproximateAgeOfOldestMessage`.
- **Long polling** (`WaitTimeSeconds=20`) cuts empty receives and cost.
- **Big payloads** go to S3 with a pointer in the message (claim-check pattern).

The playground at the top of this lesson simulates consumers, visibility timeouts, poison messages and a DLQ, so you can watch duplicates appear when processing outlasts the timeout.

### Senior depth

**Standard vs FIFO:**

| | Standard | FIFO |
|---|---|---|
| Delivery | At least once (rare duplicates) | Exactly-once *processing* within a 5-min dedup window |
| Ordering | Best effort | Strict per `MessageGroupId` |
| Throughput | Practically unlimited | 300 msg/s per API action (3,000 with batching); high-throughput mode for more |
| Use when | Most work queues | Per-entity ordering matters (all events of one order, in order) |

FIFO ordering has a cost: a failing message **blocks its message group** until it succeeds or reaches the DLQ. Pick the group ID as narrowly as ordering requires (the order ID, not "all orders").

## Consuming SQS from Java

> **In plain words:** in a normal Spring Boot service, you add one annotation (`@SqsListener`) and Spring polls the queue for you. The message is deleted only if your method returns without throwing. In Lambda, AWS polls the queue and hands your function a *batch* of up to 10 messages. You then tell AWS which of them failed, so only those are retried.

**Spring Cloud AWS (long-running service):**

```java
@Component
class PaymentListener {
    private final PaymentService payments;
    PaymentListener(PaymentService payments) { this.payments = payments; }

    @SqsListener(value = "payments-queue", maxConcurrentMessages = "10", maxMessagesPerPoll = "10")
    void on(PaymentRequested event) {
        payments.charge(event);   // idempotent on a business key, e.g. event.orderId()
    }   // default acknowledgement mode ON_SUCCESS: deleted only if this method returns normally
}
```

**Lambda (event source mapping) with partial batch failures:**

```java
public class PaymentHandler implements RequestHandler<SQSEvent, SQSBatchResponse> {
    @Override
    public SQSBatchResponse handleRequest(SQSEvent event, Context ctx) {
        var failures = new ArrayList<SQSBatchResponse.BatchItemFailure>();
        for (var msg : event.getRecords()) {
            try {
                process(msg);
            } catch (Exception e) {
                failures.add(new SQSBatchResponse.BatchItemFailure(msg.getMessageId()));
            }
        }
        return new SQSBatchResponse(failures);   // needs FunctionResponseTypes = ReportBatchItemFailures
    }
}
```

Without `ReportBatchItemFailures`, one bad message makes the **whole batch** visible again, and the nine good messages are processed again too. Use the event source mapping's **maximum concurrency** to cap how hard a backlog hits downstream systems.

## Fan-out and routing: SNS, EventBridge, Kinesis

> **In plain words:** use **SQS** when one team's workers should do a job once. Use **SNS → one SQS queue per service** when several services all need the same event. Use **EventBridge** when different consumers want different *subsets* of events, picked by rules. Use **Kinesis** (or Kafka) when consumers need an ordered history they can replay. Pick a scenario below.

```diagram
{
 "type": "flow",
 "title": "Which AWS messaging service?",
 "nodes": [
  { "id": "one", "label": "One consumer group does the work?", "kind": "decision", "detail": "A job that one worker pool should do once." },
  { "id": "sqs", "label": "SQS queue", "kind": "ok", "detail": "Buffer work, absorb bursts, retry with DLQ. FIFO if per-entity order matters." },
  { "id": "replay", "label": "Need ordered replay / many independent readers of a stream?", "kind": "decision", "detail": "Consumers that re-read history, analytics, event sourcing." },
  { "id": "stream", "label": "Kinesis Data Streams or MSK (Kafka)", "kind": "ok", "detail": "Ordered per partition key, retained (Kinesis up to 365 days), each consumer tracks its own position." },
  { "id": "rules", "label": "Route by event content to many kinds of targets?", "kind": "decision", "detail": "Different teams want different subsets; SaaS or AWS service events; schemas." },
  { "id": "eb", "label": "EventBridge", "kind": "ok", "detail": "Rules match on any field in the event; targets include Lambda, SQS, Step Functions, API destinations; archive and replay." },
  { "id": "sns", "label": "SNS topic → SQS queue per subscriber", "kind": "ok", "detail": "High-throughput fan-out. Each subscriber gets its own queue (buffering, DLQ, own pace); filter policies on attributes or body." }
 ],
 "variants": [
  { "label": "send emails", "path": ["one", "sqs"], "answers": { "one": "yes" }, "tone": "ok", "note": "A queue with a DLQ; the email worker is idempotent on the message's business key." },
  { "label": "OrderPlaced → billing, shipping, analytics", "path": ["one", "replay", "rules", "sns"], "answers": { "one": "no", "replay": "no", "rules": "no, simple fan-out" }, "tone": "ok", "note": "SNS → one SQS queue per service. Never let several services share a queue: they'd steal each other's messages." },
  { "label": "cross-team domain events with routing", "path": ["one", "replay", "rules", "eb"], "answers": { "one": "no", "replay": "no", "rules": "yes" }, "tone": "ok", "note": "EventBridge bus with rules per consumer; archive for replay after incidents." },
  { "label": "clickstream for analytics + ML", "path": ["one", "replay", "stream"], "answers": { "one": "no", "replay": "yes" }, "tone": "ok", "note": "Kinesis or MSK: high-volume, ordered, re-readable." }
 ]
}
```

- **SNS → SQS** is the classic fan-out: each subscriber has its own queue, so a slow or broken consumer only delays itself.
- **EventBridge** trades some latency and throughput for powerful routing, schema discovery, cross-account buses and archive/replay.
- **Kinesis / MSK** are logs: consumers track offsets, can replay, and ordering holds per partition key/shard (Kinesis: 1 MB/s or 1,000 records/s of writes per shard).
- **Transactional publishing:** writing to your database and publishing to SNS/SQS are two systems — use the outbox pattern (or DynamoDB Streams as the outbox) to avoid "saved but never published".

## DynamoDB: design keys from access patterns

> **In plain words:** every DynamoDB item has a key. The first part, the **partition key** (e.g. `ORDER#123`), decides which storage server holds the item. The optional second part, the **sort key**, keeps related items next to each other in order, so you can fetch "order 123 and all its lines" in one call. Looking things up by key is fast at any size. Anything else needs a scan (slow, expensive) or an extra index (a **GSI**). So before creating the table, write down every question the app will ask, and design the keys to answer each one directly.

In a relational database you model entities and then write queries. In DynamoDB you **list the queries first** and design keys so each one is a single `GetItem` or `Query`.

**Example: orders service access patterns**

| Access pattern | Key design |
|---|---|
| Get order by ID | `PK = ORDER#123`, `SK = META` |
| List an order's lines | `PK = ORDER#123`, `SK begins_with LINE#` |
| A customer's orders, newest first | GSI1: `GSI1PK = CUSTOMER#42`, `GSI1SK = 2026-12-01T10:15:00Z#123` |
| Orders by status for ops | GSI2: `GSI2PK = STATUS#PENDING#<shard 0–9>` (sharded to avoid a hot key) |

### Senior depth

Key rules:

- **Partition key = high cardinality and evenly used.** Each physical partition serves up to 3,000 read units and 1,000 write units per second. `STATUS#PENDING` as a partition key concentrates traffic on one partition — a **hot partition** — so shard it (`#0`…`#9`) or rethink the pattern.
- **`Query`, not `Scan`.** A scan reads the whole table and pays for every item.
- **GSIs are eventually consistent** and have their own throughput; strongly consistent reads exist only on the base table.
- **Items are at most 400 KB.** Store large blobs in S3 with a pointer.
- **TTL** deletes expired items for free but lazily (typically within a few days), so filter out expired items in reads.
- **Capacity:** on-demand for unpredictable traffic; provisioned + auto scaling for steady, cost-sensitive traffic.

**Preventing lost updates with conditional writes:**

```java
@DynamoDbBean
public class OrderItem {
    private String pk, sk, status;
    private Long version;

    @DynamoDbPartitionKey public String getPk() { return pk; }
    @DynamoDbSortKey      public String getSk() { return sk; }
    @DynamoDbVersionAttribute public Long getVersion() { return version; }   // optimistic locking
    // setters, status getter...
}

DynamoDbTable<OrderItem> orders = enhanced.table("orders", TableSchema.fromBean(OrderItem.class));
OrderItem o = orders.getItem(Key.builder().partitionValue("ORDER#123").sortValue("META").build());
o.setStatus("SHIPPED");
orders.updateItem(o);   // ConditionalCheckFailedException if someone else changed it since we read it
```

Other conditional patterns: create-only (`attribute_not_exists(pk)`), state machine transitions (`#status = :expected`), and an **idempotency table** where the consumer conditionally puts the message ID before doing the work. `TransactWriteItems` (up to 100 items) gives all-or-nothing writes across items and tables, at double the write cost.

## Worked example: customers charged twice

**Symptom.** A few customers per day were charged twice. The payment worker was a Spring Boot service consuming an SQS standard queue.

**Step 1 — correlate.** Both charges had the same SQS message ID and were ~35 s apart. CloudWatch showed the payment provider's p99 had risen to 40 s during the peak; the queue's visibility timeout was the default **30 s**.

**Step 2 — explain.** The message became visible again while the first worker was still waiting on the provider. A second worker received it and charged again. The first worker eventually finished and tried to delete the message with its now-outdated receipt handle (which isn't even guaranteed to delete it), but the damage was done. Nothing was "wrong" with SQS: this is at-least-once delivery working as designed.

**Step 3 — fix, in layers.**

1. **Idempotency:** conditional put of `PAYMENT#<orderId>` into DynamoDB before charging, and an idempotency key on the provider call, so a second attempt becomes a no-op.
2. **Visibility:** raised the timeout to 5 minutes and extended it from the worker for slow calls.
3. **Timeouts:** a 10 s client timeout to the provider, so a hung call can't outlive the visibility window.
4. **DLQ** with `maxReceiveCount = 5` and an alarm on its depth.

**Result.** Zero duplicate charges since, even during the next provider incident.

**How to tell it in an interview.** "SQS is at-least-once. Processing outlasted the 30-second visibility timeout, so a second consumer got the same message. We made the payment idempotent with a conditional write and provider idempotency keys, sized and extended the visibility timeout, bounded the provider call, and added a DLQ with alarms."

## Cheat sheet

- **SQS = at-least-once:** idempotent consumers, delete only after success.
- **Visibility timeout > processing time** (Lambda: ≥ 6× function timeout); extend it for long work.
- **DLQ + alarms** on DLQ depth and oldest-message age; redrive after fixing.
- **FIFO** for per-group ordering; narrow group IDs; a failing message blocks its group.
- **Lambda + SQS:** `ReportBatchItemFailures`, maximum concurrency to protect downstream.
- **Fan-out:** SNS → one SQS queue per subscriber; EventBridge for content routing and replay; Kinesis/MSK for ordered replayable streams.
- **DynamoDB:** access patterns first, high-cardinality partition keys, `Query` not `Scan`, GSIs eventually consistent, 400 KB items.
- **Conditional writes** for create-only, optimistic locking (`@DynamoDbVersionAttribute`) and idempotency; transactions for multi-item atomicity.

<!-- signals -->
- Treats at-least-once delivery as a design input: idempotency keys, conditional writes, natural idempotency.
- Sizes visibility timeouts from processing time and extends them; always pairs queues with DLQs and age alarms.
- Picks SQS, SNS, EventBridge or Kinesis/MSK by consumption pattern, not familiarity.
- Models DynamoDB from access patterns, avoids hot partitions, and uses conditional writes and transactions correctly.
- Knows Lambda + SQS specifics: partial batch responses, concurrency limits, batch windows.

<!-- pitfalls -->
- Default 30 s visibility timeout with slow processing → duplicates.
- Deleting the message before processing, or never deleting it.
- No DLQ, so poison messages cycle until retention expires.
- Several services consuming the same queue to "share" events.
- Scans in request paths; low-cardinality partition keys; relying on GSIs for read-your-writes.
- Read-modify-write without a version condition (lost updates).

<!-- questions -->
### Q: How does the SQS visibility timeout work, and how can it cause duplicates?
When a consumer receives a message, SQS hides it for the visibility timeout. If the consumer deletes it in time, it's gone; if not (crash, exception, slow processing), it becomes visible again and another consumer can receive it. If processing takes longer than the timeout, two consumers process the same message concurrently. Prevent it by setting the timeout above worst-case processing time (≥ 6× function timeout for Lambda), extending it with `ChangeMessageVisibility` for long work, bounding downstream calls with timeouts, and — because delivery is at-least-once anyway — making consumers idempotent.

### Q: [Core] SQS standard vs FIFO?
Standard: practically unlimited throughput, at-least-once delivery with occasional duplicates, best-effort ordering. FIFO: strict ordering per message group, deduplication within a 5-minute window (dedup ID or content-based), lower throughput (300 msg/s per API action, 3,000 with batching, more in high-throughput mode). Use FIFO when per-entity ordering matters, with group IDs as narrow as possible since a stuck message blocks its group.

### Q: How do you design a reliable SQS consumer?
Long polling, batch receives, processing then delete on success only; idempotency via a business key or a conditional write of the message ID; visibility timeout sized and extended for long work; bounded downstream timeouts; a DLQ with `maxReceiveCount` 3–5, alarms on DLQ depth and `ApproximateAgeOfOldestMessage`, and a redrive procedure; concurrency limits to protect downstream systems; and for Lambda, partial batch responses so only failed messages retry.

### Q: [Advanced] How do you avoid hot partitions in DynamoDB?
Choose partition keys with high cardinality and even access (user ID, order ID), not status or date. For inherently hot keys, add write sharding (suffix `#0..#N`, query all shards and merge), cache hot reads (DAX/Redis), and spread time-series writes. Adaptive capacity helps with moderate skew, but a single partition is still limited to about 3,000 RCU / 1,000 WCU, so design rather than rely on it.

### Q: How do you implement optimistic locking in DynamoDB from Java?
Add a version attribute and make writes conditional on it: with the Enhanced Client, annotate a `Long` getter with `@DynamoDbVersionAttribute`; `putItem`/`updateItem` then add a condition that the stored version equals the one read and increment it, throwing `ConditionalCheckFailedException` on conflict — the caller re-reads and retries or reports a conflict. With the low-level client, use a `ConditionExpression` like `version = :expected`.

### Q: [Expert] SNS vs EventBridge vs Kinesis for publishing domain events?
SNS (usually → one SQS queue per subscriber): simple, high-throughput fan-out with attribute/body filtering. EventBridge: content-based routing rules across many target types, cross-account buses, schema registry, archive and replay — more flexible, somewhat higher latency and lower throughput limits. Kinesis (or MSK): an ordered, retained log where each consumer tracks its position and can replay; best for high-volume streams, analytics and event sourcing. All need the outbox pattern (or DynamoDB Streams) to publish reliably alongside a database write.
