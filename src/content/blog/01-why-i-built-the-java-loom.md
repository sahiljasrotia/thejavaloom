---
slug: why-i-built-the-java-loom
title: I built a free interview-prep site for senior Java engineers, where you learn by breaking things
description: 41 interactive lessons, 41 animated videos and 211 senior-level questions on the JVM, concurrency, Spring, microservices, gRPC, AWS and Kubernetes. Free, no sign-up.
date: 2026-12-25
image: /og/blog-why-i-built-the-java-loom.jpg
video: /blog/the-java-loom-demo.mp4
poster: /blog/poster.jpg
---
Most Java interview prep is written for your first job. *What is a HashMap? What's the difference between an interface and an abstract class?*

Senior interviews ask something else. They want to know what happens in production, and what you'd do about it:

- The pod keeps getting OOMKilled, but heap usage is only 60%. Where's the memory going?
- Why does `@Transactional` do nothing when you call the method from the same class?
- Your thread pool has core=10, max=50 and an unbounded queue. How many threads run under load?
- Why does all your gRPC traffic land on one pod after you scale up?

You can't really memorise your way through those. You have to have seen them break. So I built a place where you can break them on purpose.

**👉 [thejavaloom.vercel.app](/)**, free, no sign-up, works offline.

## What's inside

**41 lessons in 9 tracks:**

| Track | What it covers |
|---|---|
| ☕ Core Java & JVM | Memory layout, GC tuning, HashMap and ConcurrentHashMap internals, collections, modern Java 8 → 25 |
| 🧵 Concurrency | Java Memory Model, locks, executors and pool sizing, CompletableFuture, virtual threads |
| 🌱 Spring internals | Bean lifecycle, AOP and proxies, transactions, Boot auto-configuration |
| 🚀 Spring Boot in production | REST design, JPA performance, Security and JWT, testing, observability, tuning |
| 🕸️ Microservices | Saga, outbox, CQRS, resilience, Spring Cloud, Kafka, caching |
| 🔌 gRPC | Protobuf schema evolution, deadlines and status codes, load balancing on Kubernetes |
| ☁️ Java on AWS | Lambda cold starts and SnapStart, SQS/SNS/DynamoDB patterns, IAM, multi-AZ |
| 🐳 Docker & Kubernetes | Image layers, graceful rollouts, JVM memory and CPU limits in containers |
| 🧭 Design & leadership | Design patterns, system design rounds, behavioural questions |

Every lesson has the same shape: a 2-minute card version for when you're short on time, then the deep dive (diagrams, production-grade code, common pitfalls, and a "what interviewers expect at 9+ years" section), then a few questions to check yourself.

## Learn it by breaking it

Each lesson comes with a playground: a small simulation with Run, Step and Reset, live metrics, an event log, and preset "break-it" scenarios.

- Race four threads through a HashMap resize and watch entries vanish, while ConcurrentHashMap next to it keeps every one.
- Leak memory until G1 gives up.
- Deadlock a bank transfer, then fix the lock ordering.
- Starve a `ThreadPoolExecutor` with an unbounded queue.
- Lose an update between two transactions.
- Trigger N+1 queries, kill a Kafka consumer mid-batch, start a retry storm.
- Pin gRPC traffic to one pod, cold-start a Lambda, throttle a JVM with a CPU limit.

Seeing the failure first makes the explanation stick in a way that reading about it doesn't.

## Animated videos for every lesson

There are 41 short animated videos, 185 minutes in all, one per lesson. Each explains the topic from zero with a voice-over and subtitles, and they're chaptered, so you can jump to the part you need. Good for a commute, or for the topics you've been putting off.

## 211 questions, and the night before

The **question bank** has 211 senior-level questions with model answers, tagged Core, Advanced or Expert. You can search, filter by track, bookmark, or practise them as **flashcards**: say your answer out loud, reveal, and rate yourself honestly.

If your interview is tomorrow, there's a page just for that: **[The day before your interview](/day-before)**. It has 39 questions that come up in almost every senior Java loop. Each one has:

- a 30-second answer to **say out loud**,
- the key points,
- the follow-up they'll ask next,
- a link to the full lesson.

Tick off the ones you can already say, filter to the ones you can't, and stop there. Then sleep.

There's also an **8-week roadmap** if you have more time, with a hands-on drill every weekend.

## Free, private, offline

There's no account and no paywall, and there are no cookies. Your progress, bookmarks and ticks stay in your own browser. You can install it as an app on your phone or laptop, and it works offline once loaded, which is handy on a train.

## Try it, and tell me what's missing

👉 **[thejavaloom.vercel.app](/)**

If you're preparing for a senior Java role, I hope it saves you some time. And if you interview senior engineers, I'd love to hear which question you always ask that isn't in there yet.

— Sahil Jasrotia · [LinkedIn](https://www.linkedin.com/in/jasrotiasahil/) · [YouTube](https://www.youtube.com/@thejavaloom)
