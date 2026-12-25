---
slug: senior-java-interview-questions
title: 5 senior Java interview questions, and the 30-second answers to say out loud
description: What actually comes up after 9+ years: thread pools, Spring proxies, the outbox pattern, gRPC on Kubernetes and JVMs in containers, with the follow-up the interviewer will ask next.
date: 2026-12-25
image: /og/home.jpg
---
Senior Java interviews don't check whether you know what a HashMap is. They check whether you've seen things break in production, and whether you can explain the fix clearly in under a minute.

Here are five questions that come up again and again in senior loops, with a short answer you can actually say out loud, and the follow-up the interviewer is likely to ask next.

## 1. core=10, max=50, unbounded `LinkedBlockingQueue`: how many threads run under load?

**Say it:** "Only 10. The pool adds threads above core only when the queue rejects a task, and an unbounded queue never rejects. So tasks pile up, latency and memory grow, and you never get past 10 threads."

- To actually scale to 50, use a bounded queue (e.g. `ArrayBlockingQueue(200)`) or a `SynchronousQueue`.
- Pick a rejection policy on purpose. `CallerRunsPolicy` can stall the caller's thread, such as a request thread.

**They'll ask next:** how do you size the pool?

## 2. Why doesn't `@Transactional` work when I call the method from the same class?

**Say it:** "Spring's transactions live in a proxy around the bean. A call from inside the class goes through `this`, the raw object, so it skips the proxy and no transaction starts. Move the method to another bean, use `TransactionTemplate`, or switch to AspectJ weaving."

- The same applies to `@Async`, `@Cacheable` and `@Retryable`.
- The method also can't be private or final, and the bean must be Spring-managed.

**They'll ask next:** JDK dynamic proxy vs CGLIB? One is interface-based, the other subclass-based; Spring Boot uses CGLIB by default.

## 3. What is the dual-write problem and how do you solve it?

**Say it:** "A service updates its database and publishes an event as two separate steps. A crash in between leaves them disagreeing, and there's no transaction that spans both. The fix is the transactional outbox: write the event into an outbox table in the same local transaction, then a relay (polling or Debezium) publishes it, and consumers de-duplicate by event id."

- Publishing after commit still loses events on a crash. Publishing before commit sends events for rolled-back data.
- Delivery becomes at-least-once, so consumers must be idempotent.

**They'll ask next:** design a saga for order, payment and inventory.

## 4. Why doesn't Kubernetes load-balance gRPC well, and how do you fix it?

**Say it:** "A normal Kubernetes Service balances per connection, and gRPC sends every call over one long-lived HTTP/2 connection. So each client sticks to one pod and new pods get nothing. Fixes: client-side balancing with a headless Service and `round_robin`, a service mesh or Envoy that balances per request, and at least `maxConnectionAge` on the server so connections are recycled."

- Scaling up doesn't help until connections are recycled.
- Mismatched keepalive settings cause `too_many_pings` disconnects.

**They'll ask next:** retries vs hedging? Hedging sends extra copies after a delay to cut tail latency, and is only safe for idempotent calls.

## 5. How does the JVM size its heap and threads in a container?

**Say it:** "Modern JVMs read the cgroup limits. Max heap defaults to just 25% of the memory limit, so I set `MaxRAMPercentage`, usually around 75%, leaving room for Metaspace, thread stacks and direct buffers. The CPU count comes from the CPU limit and sizes GC threads, JIT threads and the common pool; `ActiveProcessorCount` overrides it."

- Below 2 CPUs or about 1.8 GB, the JVM picks SerialGC unless told otherwise.
- Use the exec form of `ENTRYPOINT` so Java gets SIGTERM directly.

**They'll ask next:** how would you cut start-up time? CDS/AppCDS, fewer auto-configurations, lazy initialisation, or a native image.

---

## Want the other 34?

These five come from **[The day before your interview](/day-before)**, a page with 39 must-know senior Java questions. Each has a 30-second answer, the key points, the likely follow-up and a link to the full lesson. You can tick off the ones you can already say and filter to the ones you can't.

It's part of **[The Java Loom](/)**, a free interview-prep site I built for senior Java and Spring Boot engineers:

- **41 lessons**, each with an interactive playground you can break: race threads through a HashMap resize, starve a thread pool, deadlock a transfer, start a retry storm, pin gRPC traffic to one pod.
- **41 animated videos** with voice-over and subtitles, 185 minutes in total.
- **211 senior-level questions** with model answers, plus flashcards and an 8-week roadmap.

It's free, needs no sign-up, and works offline.

*Which question do you always ask, or always get asked, in senior Java interviews? Tell me on [LinkedIn](https://www.linkedin.com/in/jasrotiasahil/).*
