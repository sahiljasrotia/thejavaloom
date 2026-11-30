---
slug: leadership-behavioral
title: Leadership & Behavioral Rounds
level: Expert
readTime: 10
tags: STAR, leadership, ownership, incidents, mentoring, influence
summary: What senior/staff interview loops evaluate beyond code — ownership, technical leadership, incident handling, influencing without authority — and how to tell your stories with STAR+.
---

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
