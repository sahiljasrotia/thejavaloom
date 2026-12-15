# The Java Loom

Interview prep for **senior Java & Spring Boot engineers (9+ years)**. Instead of "what is a HashMap?" trivia, it goes deep on internals, production experience and design judgement: JVM, concurrency, Spring internals, production Spring Boot, distributed systems, gRPC, AWS, Docker & Kubernetes, system design and leadership.

## Features

- **41 interactive playgrounds, one per lesson.** Learn by breaking things: leak memory until G1 gives up, race threads on `count++`, deadlock a transfer, starve a `ThreadPoolExecutor`, pin virtual threads, lose an update between two transactions, trigger N+1 queries, kill a Kafka consumer mid-batch, start a retry storm, stampede a cache, grow an ArrayList, sift a heap, evict from an LRU, unbalance a tree, lose updates on a ConcurrentHashMap, reuse a Protobuf field number, drop a gRPC deadline, pin gRPC traffic to one pod, cold-start a Lambda, duplicate an SQS message, debug an IAM deny, ship a 1 MB image layer instead of 240 MB, drop requests during a rolling deploy, throttle a JVM with a CPU limit. Each has Run/Step/Reset, live metrics, an event log, controls, and preset *break-it scenarios* that explain what to watch for.
- **Lessons as steppers**: each topic walks section by section (← → keys), ending with senior signals and *Check yourself* questions
- **41 deep-dive topics** in 9 tracks, each with diagrams, production-grade code, a *"what interviewers expect at 9+ years"* section and common pitfalls
- **211 senior-level interview questions** with model answers, tagged Core / Advanced / Expert
- **Question bank** with search, filters by track and level, and bookmarks
- **Practice mode**: flashcards you rate *Got it* or *Review again*, with keyboard shortcuts
- **8-week roadmap** with a hands-on drill each weekend
- Progress tracking (saved in the browser), `⌘K` / `Ctrl+K` search, light and dark themes, works on phones
- **Installable PWA**: install from the browser ("Install app" button or the browser menu), works fully offline once loaded, and prompts you when a new version is deployed

| Track | Topics |
|---|---|
| ☕ Core Java & JVM | JVM architecture & memory, GC tuning, HashMap internals, HashMap vs ConcurrentHashMap, lists/deques/priority queues, LinkedHashMap/TreeMap & specialised maps, concurrent collections & iterators, modern Java 8→25, object contracts/generics/exceptions |
| 🧵 Concurrency | Java Memory Model, locks & synchronizers, executors & pool sizing, CompletableFuture, virtual threads |
| 🌱 Spring Internals | IoC & bean lifecycle, AOP & proxies, transactions, Boot auto-configuration |
| 🚀 Spring Boot in Production | REST API design, JPA/Hibernate performance, Security/OAuth2/JWT, testing, observability, performance tuning |
| 🕸️ Microservices & Distributed | Saga/outbox/CQRS, resilience, Spring Cloud & platform, Kafka, caching & Redis |
| 🔌 gRPC & Protobuf | Protobuf encoding & schema evolution, gRPC services in Spring Boot (deadlines, status codes, interceptors, testing), gRPC in production (load balancing, keepalive, streaming) |
| ☁️ Java on AWS | Lambda vs containers & cold starts (SnapStart), SQS/SNS/EventBridge & DynamoDB patterns, IAM, networking & multi-AZ resilience |
| 🐳 Docker & Kubernetes | Docker images for Java (layers, multi-stage, base images, PID 1, start-up), Kubernetes for Spring Boot (rollouts, termination, PDBs, config), JVM resources on Kubernetes (requests/limits, throttling, ActiveProcessorCount, HPA) |
| 🧭 Design & Leadership | Design patterns, system design rounds, leadership & behavioral |

## Run locally

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check + production build into dist/
npm run preview
```

## Deploy

This is a static Vite + React app. On Vercel, import the repo and keep the defaults (framework **Vite**, build `npm run build`, output `dist`). `vercel.json` rewrites every route to `index.html` so client-side routes like `/topic/transactions` work on refresh.

## Playgrounds

Each widget lives in `src/viz/widgets/` and is registered per topic slug in `src/viz/registry.ts` (lazy-loaded, so a page only downloads its own simulator). They share a small kit in `src/viz/kit.tsx`: `useSim` (tick loop with run/step/reset/speed), the `Playground` shell (metrics, stage, scenarios, controls, event log) and controls (`Seg`, `Slider`, `Toggle`, `Spark`). Which scenarios you've tried is remembered in the browser.

## Adding or editing content

Each topic is a Markdown file in `src/content/topics/<NN-track>/`. Files are picked up automatically and sorted by filename.

```markdown
---
slug: my-topic
title: My Topic
level: Advanced            # Core | Advanced | Expert
readTime: 10
tags: tag one, tag two
summary: One-sentence summary shown on cards and in the header.
---

## Deep-dive body (normal Markdown, fenced code with a language is highlighted;
## fences with no language are shown as diagrams)

<!-- signals -->
- What a 9+ yr candidate should demonstrate

<!-- pitfalls -->
- Common mistakes

<!-- questions -->
### Q: A question (defaults to the topic's level)
Markdown answer…

### Q: [Expert] A question with its own level
Markdown answer…
```

Track names, icons and colors are set in `src/content/index.ts`.

## Tech stack

React 19, React Router 7, Vite 6, TypeScript, `marked` + `highlight.js`, `vite-plugin-pwa` (Workbox service worker precaching every route and playground chunk). No backend: progress lives in `localStorage`.
