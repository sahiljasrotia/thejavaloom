---
slug: docker-java-images
title: Docker Images for Java: Layers, Size & Startup
level: Advanced
readTime: 20
tags: Docker, Dockerfile, layered jars, Buildpacks, Jib, distroless, CDS
summary: Building small, secure, cache-friendly images for Spring Boot — how layers and the build cache really work, multi-stage builds, base-image choices, PID 1 and signals, JVM container awareness, and start-up tricks like CDS and AOT caches.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Docker images for Java in 2 minutes",
 "cards": [
  {
   "emoji": "🥞",
   "title": "Images are layers",
   "text": "Each Dockerfile step adds a layer. If a layer hasn't changed, Docker reuses the cached copy, and so does every step below it.",
   "tone": "info"
  },
  {
   "emoji": "🔀",
   "title": "Order matters",
   "text": "Put what rarely changes (dependencies) **first** and your code **last**. Then a code change rebuilds and pushes one small layer, not 300 MB.",
   "punch": "Slow-changing first, your code last.",
   "tone": "ok"
  },
  {
   "emoji": "🏗️",
   "title": "Multi-stage builds",
   "text": "Build with a full JDK + Maven, then copy only the result into a small **JRE** image. No compilers in production.",
   "tone": "ok"
  },
  {
   "emoji": "🧩",
   "title": "Split the fat JAR",
   "text": "Spring Boot's **layered JARs** (`java -Djarmode=tools … extract --layers`) put dependencies, snapshots and your classes in separate layers.",
   "tone": "info"
  },
  {
   "emoji": "🛑",
   "title": "PID 1 and SIGTERM",
   "text": "Use exec form: `ENTRYPOINT [\"java\", …]`. A shell wrapper eats SIGTERM, so Java never shuts down gracefully and gets SIGKILLed.",
   "tone": "bad"
  },
  {
   "emoji": "⚡",
   "title": "Start faster",
   "text": "Class Data Sharing / AOT cache (Java 24+ `-XX:AOTCache`), Spring AOT, or a native image. Seconds off every start.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "Every deploy pushes a 400 MB image even for a one-line change. Best fix?",
  "options": [
   "Layer it: dependencies in their own early layer, app classes last (layered JARs + multi-stage)",
   "Compress the image",
   "Use Alpine",
   "Push less often"
  ],
  "answer": 0,
  "why": "The fat JAR is one layer, so any change invalidates all of it. Split dependencies out and only your few-KB classes change."
 }
}
```

## Start here: the mental model

**In one sentence:** a Docker image is a stack of read-only layers, each the result of one Dockerfile step, and every layer above the first one that changed has to be rebuilt, pushed and pulled again — so the order of your steps decides whether a one-line code change ships 300 KB or 300 MB.

**An analogy: a stack of transparent sheets.**

- Each instruction in a Dockerfile (`FROM`, `COPY`, `RUN`) draws on a new transparent sheet laid on top of the previous ones. Looking down through the stack shows the container's file system.
- Sheets are identified by their content. If a sheet is identical to one the registry or a server already has, it isn't sent again.
- But a sheet is only reused if **every sheet below it** is also unchanged. Change the bottom sheet and everything above it is redrawn.
- So put what changes **rarely** at the bottom (the OS and the JRE), then what changes **sometimes** (your dependencies), and what changes **on every commit** (your own classes) on top.

**The Java-specific mistake:** copying a single 80 MB "fat jar" into the image. Your code and all of Spring live in one file, so every commit produces a new 80 MB layer to push to the registry and pull on every node — when only a few hundred KB actually changed.

## Key terms

| Term | Plain meaning |
|---|---|
| Image / layer | An image is an ordered stack of read-only, content-addressed layers |
| Build cache | Docker reuses a layer if the step and everything before it are unchanged |
| Multi-stage build | Build in one image (JDK, Maven), copy only the result into a small runtime image |
| Fat jar | Spring Boot's single executable jar containing your code and all dependencies |
| Layered jar | Boot's jar split into layers: dependencies, loader, snapshot dependencies, application |
| Buildpacks | `spring-boot:build-image`: builds an optimised OCI image without a Dockerfile |
| Jib | Google's Maven/Gradle plugin that builds layered images without a Docker daemon |
| Distroless | Base images with only the runtime: no shell, no package manager |
| PID 1 | The first process in a container; it receives the stop signal |
| Exec form | `ENTRYPOINT ["java", "-jar", "app.jar"]`: runs Java directly, not through a shell |
| cgroups | Kernel limits on CPU and memory that the JVM reads to size itself |
| CDS / AOT cache | Pre-parsed class data saved at build time to cut JVM start-up time |
| SBOM | Software bill of materials: the list of every package inside the image |

## Layers and the build cache

```diagram
{
 "type": "layers",
 "title": "A Spring Boot image, bottom to top",
 "layout": "stack",
 "groups": [
  { "label": "application", "sub": "your classes + resources · ~0.3–2 MB · changes every commit", "tone": "ok", "detail": "The only layer that should change on a normal commit. Small, so pushes and pulls take seconds." },
  { "label": "snapshot-dependencies", "sub": "-SNAPSHOT jars · changes often in active development", "detail": "Kept apart from released dependencies so they don't invalidate the big layer below." },
  { "label": "spring-boot-loader", "sub": "the launcher classes · changes on Boot upgrades", "detail": "`org.springframework.boot.loader`: tiny, rarely changes." },
  { "label": "dependencies", "sub": "released jars · ~50–150 MB · changes on dependency bumps", "tone": "warn", "detail": "The heavy layer. Cached on every node until you change `pom.xml` / `build.gradle`." },
  { "label": "JRE", "sub": "~50–200 MB · changes on base-image updates", "detail": "A JRE, not a JDK: compilers and tools have no business in production. Or a `jlink` runtime with only the modules you use." },
  { "label": "base OS", "sub": "Debian/Ubuntu slim, distroless, or Alpine (musl)", "tone": "info", "detail": "Shared by every image on the node that uses the same base. Rebuild regularly to pick up security patches." }
 ]
}
```

A layered Dockerfile for Spring Boot 3.3+:

```dockerfile
# ---- build stage: full JDK + Maven, never shipped ----
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -q dependency:go-offline   # cached until pom.xml changes
COPY src/ src/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -q package -DskipTests
RUN java -Djarmode=tools -jar target/app.jar extract --layers --launcher --destination /layers

# ---- runtime stage: JRE only ----
FROM eclipse-temurin:21-jre
RUN useradd --uid 10001 --no-create-home app
WORKDIR /app
COPY --from=build /layers/dependencies/ ./
COPY --from=build /layers/spring-boot-loader/ ./
COPY --from=build /layers/snapshot-dependencies/ ./
COPY --from=build /layers/application/ ./
USER 10001
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "org.springframework.boot.loader.launch.JarLauncher"]
```

What makes it fast and small:

- **Multi-stage:** the JDK, Maven and the source never reach the runtime image.
- **Dependency step before `COPY src/`:** a code change doesn't re-download the world; BuildKit's `--mount=type=cache` keeps the Maven repository between builds.
- **Four `COPY` steps, rarest change first:** a commit only rebuilds and pushes the `application` layer.
- **`.dockerignore`** excluding `target/`, `.git/` and IDE files, so the build context is small and doesn't bust the cache.

The playground above compares a fat-jar image, a layered image and a Buildpacks/Jib image for code changes, dependency bumps and base-image updates — watch how many MB each deploy pushes and pulls.

**No Dockerfile at all:** `./mvnw spring-boot:build-image` (Cloud Native Buildpacks) or Jib (`./mvnw jib:build`) produce the same layering automatically, run as non-root, and set sensible JVM memory flags. Jib doesn't even need a Docker daemon, which suits CI. Write your own Dockerfile when you need control the plugins don't give you.

## Choosing a base image

| Base | Size | Pros | Cons |
|---|---|---|---|
| `eclipse-temurin:21-jre` (Ubuntu) | Medium | Familiar, glibc, has a shell for debugging | More packages = more CVEs to patch |
| Distroless Java / Chainguard | Small | No shell or package manager: tiny attack surface, non-root by default | Debug with `kubectl debug` ephemeral containers, not `exec` |
| Alpine (musl) JRE | Smallest | Tiny | musl differs from glibc: DNS, native libraries and performance surprises |
| `jlink` custom runtime on a slim base | Smallest JRE | Only the modules you use | You maintain the build; reflection-heavy apps may miss modules |

Whatever you choose: **pin versions** (ideally by digest), **rebuild regularly** to pick up patches, **scan** images in CI (Trivy, Grype, Docker Scout) and publish an **SBOM**. Never bake secrets into an image — layers are forever, even if a later step deletes the file.

## PID 1, signals and graceful stop

```diagram
{
 "type": "flow",
 "title": "docker stop / Kubernetes pod deletion",
 "logNote": "Docker and Kubernetes send SIGTERM to PID 1, wait (10 s in Docker, terminationGracePeriodSeconds in Kubernetes), then SIGKILL.",
 "nodes": [
  {
   "id": "term",
   "label": "SIGTERM sent to PID 1",
   "detail": "Only the first process in the container gets it."
  },
  {
   "id": "who",
   "label": "Who is PID 1?",
   "kind": "decision",
   "detail": "Decided by the form of `ENTRYPOINT`/`CMD`."
  },
  {
   "id": "java",
   "label": "java (exec form)",
   "kind": "ok",
   "detail": "`ENTRYPOINT [\"java\", …]`. The JVM receives SIGTERM, runs shutdown hooks, and Spring Boot's graceful shutdown finishes in-flight requests."
  },
  {
   "id": "shell",
   "label": "/bin/sh -c \"java …\" (shell form)",
   "kind": "warn",
   "detail": "`ENTRYPOINT java -jar app.jar` starts a shell as PID 1. Most shells don't forward SIGTERM to their child."
  },
  {
   "id": "graceful",
   "label": "In-flight requests finish, pools close, exit 0",
   "kind": "ok",
   "detail": "`server.shutdown=graceful` (the default since Spring Boot 3.4) stops accepting new requests and waits for active ones."
  },
  {
   "id": "kill",
   "label": "Grace period expires → SIGKILL",
   "kind": "bad",
   "detail": "The JVM dies mid-request: no shutdown hooks, open transactions rolled back by the database, clients see connection resets. Exit code 137."
  }
 ],
 "variants": [
  {
   "label": "exec form",
   "path": [
    "term",
    "who",
    "java",
    "graceful"
   ],
   "answers": {
    "who": "the JVM"
   },
   "tone": "ok",
   "logs": [
    "t=0.0s   SIGTERM → PID 1 (java)",
    "t=0.0s   // the JVM's signal handler starts shutdown hooks",
    "t=0.0s   o.s.b.w.e.tomcat.GracefulShutdown : Commencing graceful shutdown. Waiting for active requests to complete",
    "t=1.2s   o.s.b.w.e.tomcat.GracefulShutdown : Graceful shutdown complete\nt=1.3s   HikariPool-1 - Shutdown completed.\nt=1.3s   container exited with code 143 (128 + SIGTERM)  // clean stop"
   ]
  },
  {
   "label": "shell form",
   "path": [
    "term",
    "who",
    "shell",
    "kill"
   ],
   "answers": {
    "who": "/bin/sh"
   },
   "tone": "bad",
   "logs": [
    "t=0.0s   SIGTERM → PID 1 (/bin/sh)",
    "t=0.0s   // which ignores it: no default handler for PID 1, and it doesn't forward signals",
    "t=0.0s   // java (PID 7) never hears about it and keeps serving requests",
    "t=10.0s  SIGKILL → every process in the container\n// requests in flight are cut off; no logs, no shutdown hooks\nt=10.0s  container exited with code 137 (128 + SIGKILL)"
   ]
  }
 ]
}
```

- Always use the **exec form** (JSON array). If you need a script to set things up, end it with `exec java …` so Java replaces the shell as PID 1.
- `docker run --init` or `tini` add a tiny init process that forwards signals and reaps zombies — useful if you spawn child processes.
- Exit code **137** means SIGKILL: either the grace period ran out or the kernel's OOM killer struck. **143** is a normal SIGTERM exit.

## The JVM inside a container

- **Container awareness:** the JVM reads cgroup limits (v1 since JDK 10/8u191, v2 since JDK 15 and recent 11/8 updates). With a memory limit, the default heap is **25%** of it — usually too small for a dedicated service, so set `-XX:MaxRAMPercentage=70–75`.
- **Leave room for non-heap memory:** metaspace, thread stacks, code cache, direct buffers and GC structures live outside `-Xmx`. The *JVM & memory* lesson's container-budget playground shows how `-Xmx` = limit ends in an OOMKill.
- **CPU:** the JVM sizes GC threads, the JIT compiler and the common ForkJoin pool from the CPUs it sees. With fewer than 2 CPUs (or less than ~1.8 GB) it falls back to SerialGC — set the collector explicitly.
- **Configure through `JAVA_TOOL_OPTIONS`** (picked up by every JVM, logged at start-up) or the entrypoint, so the same image runs with different settings per environment.

## Starting faster

Spring Boot services usually take 3–15 s to start in a container: class loading, bean creation, then a slow first minute while the JIT warms up. Options, from cheapest to most invasive:

1. **Give it CPU at start-up.** Start-up is CPU-bound; a CPU limit of 0.5 makes it several times slower (see the Kubernetes resources lesson).
2. **Class Data Sharing (CDS):** a training run at build time records parsed classes; later starts map them from an archive. Spring Boot 3.3+ supports it directly (`-XX:ArchiveClassesAtExit=app.jsa -Dspring.context.exit=onRefresh`, then run with `-XX:SharedArchiveFile=app.jsa`). Often 20–40% faster start.
3. **JDK 24+ AOT cache (Project Leyden):** like CDS but also caches classes already loaded and linked (and, from JDK 25, method profiles for the JIT). Create it with a training run — a single step since JDK 25: `-XX:AOTCacheOutput=app.aot` — then start production with `-XX:AOTCache=app.aot`.
4. **CRaC / Lambda SnapStart:** checkpoint a warmed-up JVM and restore it (see the AWS compute lesson).
5. **GraalVM native image:** millisecond start and small memory, at the cost of build time, reflection configuration and lower peak throughput.

## Worked example: the 400 MB deploy

**Symptom.** Deploys of a Spring Boot service to 60 Kubernetes nodes took 6–8 minutes; most of the time pods sat in `ContainerCreating` pulling images. The registry bill had tripled.

**Step 1 — look at the image.** `docker history` showed a 410 MB image: `FROM openjdk:21` (a full JDK), `COPY . .` (including `target/` and `.git/`), `RUN mvn package`, `CMD java -jar target/app.jar`. Every commit changed the `COPY . .` layer, so everything after it was new: ~300 MB per deploy, pulled by 60 nodes.

**Step 2 — fix the build.**

1. Multi-stage build: Maven and the JDK stay in the build stage; runtime on `eclipse-temurin:21-jre`.
2. Layered jar extraction with four `COPY` steps, rarest first.
3. `.dockerignore` for `target/`, `.git/`, `*.iml`.
4. Exec-form entrypoint and a non-root user (the old shell-form `CMD` was also causing 30 s SIGKILL shutdowns).

**Result.** Image 410 MB → 190 MB; a typical commit now pushes and pulls one ~1 MB layer. Pod start-up during deploys dropped from minutes to ~15 s, and graceful shutdown started working.

**How to tell it in an interview.** "The image was one fat layer that changed on every commit. A multi-stage build with Spring Boot's layered jar put dependencies in their own cached layer, so a commit ships about a megabyte. Exec-form entrypoint fixed signal handling, and the JRE-only base halved the size."

## Cheat sheet

- **Order layers by change frequency:** OS → JRE → dependencies → loader → snapshots → your code.
- **Multi-stage builds;** JRE (or distroless / `jlink`) at runtime, never a JDK or Maven.
- **Layered jars** (`-Djarmode=tools … extract --layers`), or Buildpacks / Jib which do it for you.
- **BuildKit cache mounts** for `~/.m2`; a `.dockerignore`.
- **Exec-form `ENTRYPOINT`;** 137 = SIGKILL (grace period or OOM), 143 = clean SIGTERM exit.
- **Non-root user, pinned base, regular rebuilds, image scanning, SBOM, no secrets in layers.**
- **`-XX:MaxRAMPercentage=70–75`**, explicit GC, `JAVA_TOOL_OPTIONS` per environment.
- **Faster start:** CPU at start-up, CDS / AOT cache, CRaC, or native image.

<!-- signals -->
- Explains layers and the build cache, and designs the Dockerfile so commits ship small layers.
- Uses multi-stage builds, layered jars or Buildpacks/Jib, and can say when each fits.
- Knows PID 1 and signal handling, exit codes 137/143, and connects them to graceful shutdown.
- Chooses base images with security in mind: minimal, non-root, pinned, scanned, rebuilt.
- Sizes the JVM from cgroup limits and knows the start-up levers (CDS, AOT cache, CRaC, native).

<!-- pitfalls -->
- One fat-jar `COPY` so every commit ships the whole application.
- `COPY . .` before dependency resolution, busting the cache on every change.
- Shipping a full JDK and build tools in production images.
- Shell-form `ENTRYPOINT`/`CMD`, so SIGTERM never reaches the JVM.
- Running as root; secrets added in one layer and "deleted" in the next.
- Default 25% heap in a container, or `-Xmx` equal to the memory limit.

<!-- questions -->
### Q: How do Docker layers and the build cache affect Java images?
Each Dockerfile instruction creates a content-addressed layer; Docker reuses a cached layer only if the instruction and every layer before it are unchanged, and registries and nodes only transfer layers they don't have. A single fat jar puts code and all dependencies in one layer that changes every commit. Ordering steps by change frequency — base OS, JRE, dependencies, loader, snapshot dependencies, application — using Spring Boot's layered jar (or Buildpacks/Jib) means a commit rebuilds, pushes and pulls only a small application layer.

### Q: [Core] Why use a multi-stage build?
The build stage has everything needed to compile and package (JDK, Maven/Gradle, source, caches); the runtime stage starts from a minimal JRE or distroless image and copies only the built artefacts. The result is a much smaller image with fewer packages (fewer CVEs), no source or build tools, and faster pulls — while the build stays reproducible inside Docker.

### Q: Why does it matter whether ENTRYPOINT uses exec form or shell form?
Docker and Kubernetes send SIGTERM only to PID 1. With exec form (`["java", …]`) the JVM is PID 1, receives SIGTERM, runs shutdown hooks and Spring Boot shuts down gracefully. With shell form, `/bin/sh -c` is PID 1 and usually doesn't forward the signal, so the JVM keeps running until SIGKILL after the grace period: requests are cut off, hooks don't run, exit code 137. Use exec form, or `exec java …` at the end of a wrapper script, or an init like tini.

### Q: [Advanced] How do you choose a base image for a Java service?
Use a JRE, not a JDK. Prefer minimal images — distroless/Chainguard or a slim Debian/Ubuntu JRE, or a `jlink` runtime — to cut size and CVEs, run as non-root, pin by digest and rebuild regularly for patches, scan in CI and publish an SBOM. Be careful with Alpine's musl (DNS and native-library differences). Without a shell, debug with ephemeral containers (`kubectl debug`) rather than `exec`.

### Q: How does the JVM decide its heap and thread counts in a container?
Modern JVMs read cgroup (v1 and v2) limits. Default max heap is 25% of the memory limit, adjustable with `-XX:MaxRAMPercentage`; the rest must cover metaspace, thread stacks, code cache, direct buffers and GC structures. Available processors come from the CPU limit (CPU requests/shares are ignored by default on recent JDKs) and size GC threads, JIT compiler threads and the common ForkJoin pool; `-XX:ActiveProcessorCount` overrides it. Below 2 CPUs or ~1.8 GB the JVM picks SerialGC unless told otherwise.

### Q: [Expert] How would you cut a Spring Boot container's start-up time?
Measure first (start-up actuator endpoint, `-Xlog:class+load`, JFR). Then: don't starve it of CPU at start-up; trim auto-configuration and classpath scanning, use lazy initialisation where safe; enable CDS (Spring Boot 3.3+ training run) or the JDK 24+ AOT cache; consider CRaC (or Lambda SnapStart) to restore a warmed JVM; or compile to a GraalVM native image when start-up and memory matter more than peak throughput and build complexity.
