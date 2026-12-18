---
slug: leadership-behavioral
title: Leadership & Behavioral Rounds
level: Expert
readTime: 15
tags: STAR, leadership, ownership, incidents, mentoring, influence
summary: What senior/staff interview loops evaluate beyond code — ownership, technical leadership, incident handling, influencing without authority — and how to tell your stories with STAR+.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Leadership rounds in 2 minutes",
 "cards": [
  {
   "emoji": "🧗",
   "title": "What changes at 9+ years",
   "text": "They're testing **scope and influence**: did you shape decisions across teams, raise others, and own outcomes? Not just whether you can code.",
   "tone": "info"
  },
  {
   "emoji": "⭐",
   "title": "STAR+",
   "text": "**Situation, Task, Action, Result**, plus what you learned and would change. Keep the action part about **“I”**, not “we”.",
   "punch": "Specific actions, measurable results.",
   "tone": "ok"
  },
  {
   "emoji": "📚",
   "title": "Build a story bank",
   "text": "8–10 real stories (conflict, failure, incident, influence, mentoring, a big decision) that you can reuse for many questions.",
   "tone": "ok"
  },
  {
   "emoji": "🚨",
   "title": "Incident stories",
   "text": "Detect → mitigate first → communicate → root cause → blameless follow-ups that actually landed.",
   "tone": "info"
  },
  {
   "emoji": "🤝",
   "title": "Influence without authority",
   "text": "Data, prototypes, writing it down (RFCs), finding allies, and disagree-and-commit when you're overruled.",
   "tone": "info"
  },
  {
   "emoji": "🙋",
   "title": "Ask good questions back",
   "text": "“What would success look like in 6 months?” “How are technical decisions made here?” Curiosity signals seniority.",
   "tone": "ok"
  }
 ],
 "quiz": {
  "q": "Which answer sounds most senior for “tell me about a conflict”?",
  "options": [
   "A specific disagreement, the data you gathered, how you aligned people, the measurable outcome, and what you'd do differently",
   "“We disagreed but eventually it worked out.”",
   "“I don't really have conflicts.”",
   "“My manager decided.”"
  ],
  "answer": 0,
  "why": "Specific, owned actions with a result and a reflection. Vague “we” stories and conflict-free claims are red flags."
 }
}
```

## Start here: the mental model

**In one sentence:** behavioural rounds check whether you can be trusted with more scope — making good decisions under ambiguity, leading people without formal authority, handling failure maturely, and connecting your technical work to business outcomes — and they judge that from the stories you tell.

**An analogy: a pilot's logbook.** Airlines don't hire senior pilots on theory; they look at flight hours, incidents handled and how the pilot behaved when things went wrong. Your stories are your logbook. A strong story shows:

- **The stakes** — what was at risk, in numbers.
- **Your role** — "I", not "we".
- **The decision** — the options you considered and why you chose one.
- **The outcome** — measured.
- **The reflection** — what you learned and what changed afterwards.

**What "senior" looks like in a story.**

| Mid-level signal | Senior / staff signal |
|---|---|
| "I fixed the bug" | "I found the root cause and added a guard so the whole class of bug can't recur" |
| "I implemented the design" | "I wrote the proposal, aligned three teams, and we chose option B because…" |
| "The project was late" | "I cut scope with the PM, shipped the core in 6 weeks, and measured the impact" |
| "I helped a junior" | "I mentored them until they led the next migration themselves" |

**How to prepare:** build a bank of 8–10 stories, each reusable for several questions, and practise telling each in 2–3 minutes with depth ready for follow-ups.

## Key terms

| Term | Plain meaning |
|---|---|
| STAR | Situation, Task, Action, Result — the standard story structure |
| STAR+ | STAR plus Reflection: what you learned or changed |
| Ownership | Taking responsibility for outcomes, not just tasks |
| Influence without authority | Getting others to act without being their manager |
| RFC / design doc | Written proposal used to align people on a technical decision |
| ADR | Architecture Decision Record: short record of a decision and its context |
| Blameless postmortem | Incident review focused on systems, not blaming individuals |
| Disagree and commit | Arguing your view, then fully supporting the final decision |
| Scope | The size of problem you own: a task, a system, a team, an organisation |
| DORA metrics | Deployment frequency, lead time, change failure rate, time to restore |

## What changes at 9+ years

Interviewers stop asking "can you code?" and start asking **"can you multiply a team's output and make good decisions under ambiguity?"** Expect probing on scope (team vs org), impact (numbers), and judgement (trade-offs you rejected).

| Dimension | Junior signal | Senior/staff signal |
|---|---|---|
| Scope | My ticket | A system / multiple teams' outcomes |
| Ambiguity | Needs specs | Turns vague goals into a plan, defines success metrics |
| Technical direction | Follows | Writes RFCs/ADRs, aligns stakeholders, sunsets legacy |
| Quality | Fixes bugs | Builds guardrails (CI checks, platforms, SLOs) |
| People | Asks for help | Mentors, grows other seniors, delegates |
| Communication | Status updates | Tailors message to execs vs engineers, disagrees & commits |

## STAR+ structure

- **S**ituation – one or two sentences of context (scale, stakes).
- **T**ask – *your* responsibility.
- **A**ction – what **you** did ("I", not "we"), including the trade-offs you considered.
- **R**esult – quantified: latency −40%, incidents −60%, $200K/yr saved, 3 teams onboarded.
- **+ Reflection** – what you'd do differently, what you learned, how it changed your practice.

Keep each story 2–3 minutes; have follow-up depth ready.

## Build a story bank (8–10 stories, each reusable)

1. **A system you designed** end-to-end and its trade-offs.
2. **A production incident** you led: detection, mitigation, root cause, follow-ups (blameless postmortem).
3. **A major migration** (monolith → services, Java 8 → 21, on-prem → cloud) delivered incrementally.
4. **A performance/scalability win** with numbers.
5. **A disagreement** with a peer/manager/architect and how it resolved.
6. **Influencing without authority** — getting other teams to adopt a standard/library.
7. **Mentoring** someone to a promotion or ownership.
8. **A failure** or wrong decision and what you changed afterwards.
9. **Pushing back on scope/deadline** with data and an alternative plan.
10. **Reducing tech debt** while still shipping features (how you justified it to the business).

## Incident leadership template

```diagram
{
 "type": "flow",
 "title": "Telling an incident story",
 "dir": "row",
 "nodes": [
  {
   "id": "detect",
   "label": "Detect",
   "sub": "SLO burn alert",
   "detail": "How was it noticed — and how fast? \"An error-budget burn alert fired; I took the incident commander role.\""
  },
  {
   "id": "mitigate",
   "label": "Mitigate",
   "sub": "stop the bleeding",
   "detail": "Rollback, feature flag off, scale out, shed load. Mitigation before root cause — interviewers listen for this order."
  },
  {
   "id": "comms",
   "label": "Communicate",
   "sub": "every 30 min",
   "detail": "Status page, stakeholder channel, clear owner. Shows you can lead under pressure, not just debug."
  },
  {
   "id": "diagnose",
   "label": "Diagnose",
   "sub": "technical depth",
   "detail": "The evidence trail: traces showed Hikari pending connections, a query regression, a REQUIRES_NEW pool deadlock… Be specific."
  },
  {
   "id": "follow",
   "label": "Follow-up",
   "sub": "systemic fixes",
   "kind": "ok",
   "detail": "Blameless postmortem with owners and dates: CI guard (query-count test), alert, runbook, canary analysis. Quantify the result: \"zero repeats in 12 months\"."
  }
 ]
}
```

## Questions to expect

- Tell me about the most complex system you've built. What would you change?
- Describe a time you disagreed with a technical decision.
- How do you decide between building vs buying?
- How do you handle an underperforming team member / a brilliant jerk?
- How do you balance tech debt against feature delivery?
- How do you onboard engineers to a large codebase?
- What's a technical decision you regret?

## Questions to ask them

How are technical decisions made (RFCs, architecture review)? What does the on-call load look like? How is "senior/staff" scoped here? What's the biggest technical risk in the next year? How do you measure engineering success?

## Worked example: turning a weak answer into a strong one

**Question:** *"Tell me about a time you disagreed with a technical decision."*

**Weak answer.** "Our architect wanted to rewrite everything as microservices. We thought it was a bad idea. We discussed it and in the end we did a mix. It went OK."

What's missing: stakes, your role, your reasoning, evidence, outcome, reflection.

**Strong answer (about 2½ minutes).**

- **Situation.** "Our monolith served 40 engineers in five teams; deploys were weekly and often blocked by other teams. Our architect proposed a full rewrite into 15 microservices over 9 months."
- **Task.** "As tech lead for the orders team, I owned the delivery plan for the two most-changed domains, and I was worried the rewrite would freeze feature work."
- **Action.** "I pulled data: 70% of our merge conflicts came from two modules — orders and pricing. I wrote a two-page RFC comparing a full rewrite with a modular monolith plus extracting those two domains using the strangler pattern, with risks and rough cost for each. I reviewed it one-to-one with the architect first, so they weren't surprised in a group meeting, and we ran a two-week spike extracting pricing."
- **Result.** "We agreed to extract orders and pricing first. Both were live in 3 months; deploy frequency for those teams went from weekly to daily, and merge conflicts dropped by about 60%. The rest of the rewrite was deprioritised."
- **Reflection.** "Bringing data and a concrete alternative worked much better than arguing opinions — and involving the architect early turned it into a joint decision. If the decision had gone the other way, I'd have committed to making the rewrite succeed."

**Why it works.** Numbers, clear ownership ("I pulled data", "I wrote"), a considered alternative, respect for the other person, a measured outcome, and a lesson.

## Cheat sheet

- **Structure every story as STAR+** and keep it to 2–3 minutes.
- **Say "I"** for your actions; credit the team for the rest.
- **Quantify** stakes and results: latency, error rate, money, time, incidents, people.
- **Show judgement:** the options you considered and why you rejected them.
- **Prepare 8–10 stories:** design, incident, migration, performance, disagreement, influence, mentoring, failure, pushing back on scope, tech debt.
- **Incidents:** detect → mitigate → communicate → diagnose → follow up, blamelessly.
- **Failure stories need a real failure** and a concrete change you made afterwards.
- **Ask them good questions** about how decisions are made, on-call, and how senior/staff scope is defined.

<!-- signals -->
- Stories have scale, personal ownership, trade-offs and quantified outcomes.
- Shows leadership through influence: RFCs, standards, mentoring, cross-team alignment.
- Handles failure and disagreement maturely, with reflection.
- Connects technical work to business outcomes (revenue, cost, risk, developer productivity).

<!-- pitfalls -->
- "We did…" with no clarity on your contribution.
- Stories with no numbers, no conflict, no trade-off.
- Blaming others in incident or conflict stories.
- Over-indexing on technology names instead of decisions and impact.

<!-- questions -->
### Q: Tell me about a time you disagreed with a senior stakeholder on a technical decision.
Structure: the decision (e.g. architect mandating a rewrite to microservices), why you disagreed (data: deploy frequency, team size, coupling analysis), how you engaged (wrote a short RFC comparing modular monolith + strangler extraction vs big-bang rewrite with risk/cost estimates, ran a 2-week spike), the outcome (agreed to extract two high-change domains first; delivered in 3 months, deploy frequency 4×), and reflection (involving them earlier in the analysis built trust; disagree-and-commit when the call goes the other way).

### Q: Describe a production incident you led.
Pick one with real stakes. Cover detection (alert on error-budget burn), your role (incident commander vs hands-on), mitigation first (rollback/flag/scale), clear communication cadence, root cause with technical depth (e.g. `REQUIRES_NEW` causing Hikari pool deadlock under peak load), and systemic follow-ups (load test in CI, pool metrics alert, coding guideline, runbook). Emphasize blameless culture and what changed organisationally.

### Q: How do you balance tech debt and feature delivery?
Make debt visible and quantified in business terms (incident minutes, lead time, onboarding time, cloud cost); maintain a prioritized debt register; reserve a sustainable capacity share (e.g. 15–20%) and pair debt work with related features ("boy-scout" refactors); tackle large items through incremental migrations with milestones; and track outcomes (DORA metrics) to justify continued investment.

### Q: How do you mentor engineers?
Tailored to the person's goals: pair on design rather than only code review, delegate ownership of meaningful scope with a safety net, give specific and timely feedback, encourage writing (design docs) and presenting, and sponsor them for visible work. Measure success by their growth — e.g. a mid-level engineer leading a cross-team project or getting promoted.
