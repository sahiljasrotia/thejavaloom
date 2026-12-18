---
slug: aws-security-resilience
title: IAM, Networking & Resilience on AWS
level: Expert
readTime: 30
tags: IAM, STS, VPC, Secrets Manager, KMS, multi-AZ, Aurora, cost
summary: How IAM really decides allow vs deny, how Java apps get credentials without keys, VPC and security-group basics, secrets and encryption, and designing Spring Boot services that survive an AZ failure without a surprise bill.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "AWS security & resilience in 2 minutes",
 "cards": [
  {
   "emoji": "🪪",
   "title": "IAM = access badges",
   "text": "Every AWS call is checked: who are you, what are you touching, are you allowed? **Nothing is allowed** unless a policy says so."
  },
  {
   "emoji": "⛔",
   "title": "The one rule",
   "text": "An explicit **Deny** beats everything. Otherwise you need at least one **Allow**. No Allow at all = denied.",
   "punch": "Deny > Allow > nothing (which also means deny).",
   "tone": "bad"
  },
  {
   "emoji": "🎟️",
   "title": "Roles, never keys",
   "text": "Don't put AWS keys in config. Attach a **role** to your ECS task, Lambda or pod. The SDK picks up temporary credentials that expire within the hour.",
   "punch": "Leaked temporary creds die. Leaked keys don't.",
   "tone": "ok"
  },
  {
   "emoji": "🪣",
   "title": "The classic AccessDenied",
   "text": "`arn:aws:s3:::my-bucket` is the bucket. `arn:aws:s3:::my-bucket/*` is the files in it. Allow only the first and `getObject` fails.",
   "tone": "warn"
  },
  {
   "emoji": "🔐",
   "title": "Secrets and KMS",
   "text": "Passwords go in **Secrets Manager**, and Spring loads them at startup. Data is encrypted with **KMS** keys, and each key has its own policy: you may read a file but not be allowed to decrypt it.",
   "tone": "info"
  },
  {
   "emoji": "🏢",
   "title": "VPC = a building",
   "text": "Public lobby: the load balancer only. Staff floors: your app. Basement: the database. **Security groups** are the guards: “the DB accepts only the app.”"
  },
  {
   "emoji": "💥",
   "title": "One data centre will die",
   "text": "Run in 2–3 **Availability Zones**, keep spare capacity, and use a **Multi-AZ** database that fails over by itself.",
   "punch": "Design for N−1.",
   "tone": "warn"
  },
  {
   "emoji": "☕",
   "title": "The Java failover trap",
   "text": "After a database failover, the JVM's DNS cache and your connection pool may still point at the dead database. Use a low DNS TTL plus the AWS JDBC Wrapper or RDS Proxy.",
   "tone": "bad"
  }
 ],
 "quiz": {
  "q": "A role in account B has `s3:GetObject` on a bucket in account A, but still gets AccessDenied. Why?",
  "options": [
   "S3 is down",
   "Cross-account access needs an Allow on both sides: B's role policy and A's bucket policy",
   "The role needs AdministratorAccess",
   "IAM changes take 24 hours to apply"
  ],
  "answer": 1,
  "why": "Within one account, one Allow is enough. Across accounts, both the caller's policy and the resource's policy must allow it (and with KMS encryption, the key policy too)."
 }
}
```

## Start here: the mental model

**In one sentence:** on AWS every API call is checked against a set of policies (who you are, what you're touching, and the guard rails above you), your services should get short-lived credentials from roles instead of storing keys, and "highly available" means surviving the loss of a whole data centre (an Availability Zone).

**An analogy: an office building.**

- **IAM** is the access-badge system. Your badge (a **role**) lists the doors you may open (**identity policy**). Some doors also have their own list of who may enter (**resource policy**, e.g. an S3 bucket policy). Building management can lock whole floors regardless of your badge (**SCPs** in AWS Organizations). A sign on a door saying "never" (**explicit deny**) beats everything.
- **Roles instead of keys:** you don't get a permanent master key; you show your employee ID at reception and get a **temporary badge** that expires in an hour (**STS** credentials).
- **VPC** is the building's floor plan: public lobby (public subnets), staff-only floors (private subnets), guards at each door (**security groups**).
- **Multi-AZ** is having offices in three buildings across town. If one building loses power, the others keep working — if you designed for it.

**New to AWS?** Read *AWS in plain words* next. It explains each idea from zero. Senior-level detail sits under **Senior depth** headings.

**The rule interviewers want to hear:** *an explicit deny always wins; otherwise you need at least one allow from a policy that applies, and every guard rail above you must allow it too. Everything else is an implicit deny.*

## AWS in plain words

This lesson covers three questions every AWS service has to answer. **Who is allowed to do what?** (IAM) **Who can reach whom on the network?** (VPC) **What happens when a data centre fails?** (multi-AZ). Press **▶ Play** to follow one AWS call from your Java code, then try the journeys where it goes wrong.

```diagram
{
 "type": "flow",
 "title": "What happens when your code calls s3.getObject()",
 "logNote": "what happens, in order",
 "nodes": [
  { "id": "code", "label": "Your code: s3.getObject(\"invoices/42.pdf\")", "kind": "step", "detail": "A Spring Boot service running on ECS wants a file from an S3 bucket. Every AWS call must be signed with credentials." },
  { "id": "role", "label": "SDK asks: which IAM role am I wearing?", "sub": "the ECS task role", "kind": "step", "detail": "The AWS SDK looks for credentials automatically. On ECS it finds the **task role** you attached to the service, so there is no password in your code or config." },
  { "id": "sts", "label": "Temporary credentials from STS", "sub": "valid ~1 hour, refreshed for you", "kind": "ok", "detail": "AWS hands out a temporary badge for that role. If it ever leaks, it stops working within the hour." },
  { "id": "keys", "label": "Access keys found in an env variable", "sub": "permanent, never expire", "kind": "bad", "detail": "Long-lived keys copied into config. They work, but they never expire, and they end up in Git, logs and screenshots." },
  { "id": "net", "label": "Network: private subnet → VPC endpoint → S3", "kind": "step", "detail": "The container lives in a private subnet with no route from the internet. A **VPC endpoint** gives it a private path to S3 without going over the internet." },
  { "id": "iam", "label": "IAM checks the policies", "sub": "is this role allowed s3:GetObject on this file?", "kind": "decision", "detail": "AWS looks at every policy that applies: the role's own policy, the bucket's policy, and any organisation-wide guard rails. An explicit Deny always wins; otherwise at least one Allow is needed." },
  { "id": "ok", "label": "Allowed → file returned", "kind": "ok", "detail": "The call succeeds and CloudTrail records who did what." },
  { "id": "denied", "label": "AccessDenied", "kind": "bad", "detail": "No policy allowed it (or one denied it). The error message usually says which kind of policy was the problem." },
  { "id": "leak", "label": "Leaked key used by someone else", "kind": "bad", "detail": "Anyone holding the key can make the same calls, from anywhere, until someone notices and deletes it." }
 ],
 "variants": [
  {
   "label": "normal: role + allow",
   "path": ["code", "role", "sts", "net", "iam", "ok"],
   "tone": "ok",
   "note": "No secrets stored anywhere, private network path, and a policy that allows exactly this bucket.",
   "logs": [
    "OrderService calls s3.getObject(\"invoices/42.pdf\")",
    "SDK finds the ECS task role: orders-task-role",
    "STS returns temporary credentials (expire 10:47)",
    "Request leaves the private subnet through the S3 VPC endpoint",
    "IAM: role policy allows s3:GetObject on arn:aws:s3:::acme-invoices/* → allow",
    "200 OK, 84 KB PDF returned"
   ]
  },
  {
   "label": "policy too narrow",
   "path": ["code", "role", "sts", "net", "iam", "denied"],
   "tone": "bad",
   "note": "The policy named the bucket (arn:aws:s3:::acme-invoices) but not the files in it (…/acme-invoices/*). Nothing allowed the call, so it's denied: an implicit deny.",
   "logs": [
    "OrderService calls s3.getObject(\"invoices/42.pdf\")",
    "SDK finds the ECS task role",
    "STS returns temporary credentials",
    "Request goes through the VPC endpoint",
    "IAM: role policy allows the bucket ARN only; the object ARN doesn't match → no allow",
    "403 AccessDenied: no identity-based policy allows the s3:GetObject action"
   ]
  },
  {
   "label": "keys in env vars",
   "path": ["code", "keys", "net", "iam", "ok", "leak"],
   "tone": "bad",
   "note": "It works, which is why people do it. But a permanent key is a permanent risk. Use roles.",
   "logs": [
    "OrderService calls s3.getObject(…)",
    "SDK finds AWS_ACCESS_KEY_ID in the environment and uses it before the task role",
    "Request goes through the VPC endpoint",
    "IAM: the key's user has s3:* on * → allow",
    "200 OK",
    "Months later the same key turns up in a public repo and is used to download every bucket"
   ]
  }
 ]
}
```

**The ideas in this lesson, one at a time.**

**IAM policy**
- *What:* a JSON document listing what is allowed or denied: actions (`s3:GetObject`) on resources (`arn:aws:s3:::acme-invoices/*`).
- *Like:* the list of doors written on an access badge.
- *Why:* everything in AWS is denied unless a policy allows it.

**IAM role**
- *What:* an identity that has policies but no password. Services and people *assume* it and get temporary credentials.
- *Like:* a visitor badge you pick up at reception and hand back at the end of the day.
- *Why:* your ECS task, Lambda or pod gets permissions without anyone storing a secret.

**STS (Security Token Service)**
- *What:* the service that hands out those temporary credentials.
- *Like:* the reception desk that prints the badges.
- *Why:* credentials that expire on their own limit the damage when they leak.

**VPC and subnets**
- *What:* a VPC is your private network in AWS. A subnet is a slice of it in one AZ. **Public** subnets can be reached from the internet; **private** subnets can't.
- *Like:* a building with a public lobby and staff-only floors.
- *Why:* only the load balancer sits in the lobby. Your app and database live on staff-only floors.

**Security group**
- *What:* a firewall attached to each container, server or database: "allow port 5432 only from the app".
- *Like:* a guard at each door who checks where you came from.
- *Why:* even inside your own network, only the right things can talk to each other.

**NAT gateway and VPC endpoint**
- *What:* a NAT gateway lets private subnets make *outgoing* calls to the internet. A VPC endpoint is a private path straight to an AWS service such as S3.
- *Like:* a staff-only exit, and a private corridor to the warehouse next door.
- *Why:* private apps still need to call out. Endpoints are safer and often much cheaper than sending everything through NAT.

**Secrets Manager and Parameter Store**
- *What:* safe storage for passwords and config, which your app reads at startup.
- *Like:* a locked key cabinet that only certain badges can open.
- *Why:* no passwords in Git or in container images. Secrets Manager can also rotate database passwords automatically.

**KMS (Key Management Service)**
- *What:* AWS-managed encryption keys. Most services encrypt data at rest with one at the tick of a box.
- *Like:* a bank vault holding the master keys, which never leave it.
- *Why:* encryption without you having to store or protect key files.

**Availability Zone (AZ) and Multi-AZ**
- *What:* a Region has several AZs: separate data centres with their own power and network. Multi-AZ means running copies in at least two of them.
- *Like:* offices in three buildings across town.
- *Why:* when one building loses power, the others keep serving. A Multi-AZ database keeps a standby copy in another AZ and switches to it automatically.

## Key terms

| Term | Plain meaning |
|---|---|
| Principal | Who is calling: IAM role, user, AWS service, or federated identity |
| Identity-based policy | Attached to a role/user: what it may do |
| Resource-based policy | Attached to a resource (S3 bucket, SQS queue, KMS key): who may use it |
| SCP / RCP | AWS Organizations guard rails: maximum permissions for accounts (SCP) or resources (RCP) |
| Permissions boundary | Maximum permissions a role can ever have, whatever its policies say |
| Explicit deny / implicit deny | A `"Deny"` statement vs simply no matching `"Allow"` |
| STS / AssumeRole | Issues temporary credentials for a role |
| IRSA / EKS Pod Identity | Ways for Kubernetes pods to assume IAM roles |
| VPC, subnet | Your private network, and a slice of it inside one AZ |
| Security group | Stateful firewall attached to an ENI (instance, task, DB) |
| NACL | Stateless subnet-level firewall (rules both directions) |
| VPC endpoint | Private path to AWS services without the internet or a NAT gateway |
| KMS / envelope encryption | Managed keys; data encrypted with a data key, which is encrypted by a KMS key |
| Availability Zone (AZ) | One or more isolated data centres in a region |

## How IAM evaluates a request

> **In plain words:** for every AWS call, IAM collects all the policies that apply and answers three questions in order. **1. Does anything say "Deny"?** Then it's denied, full stop. **2. Do the company-wide guard rails allow it?** (Organisations can block, say, every region outside the EU.) **3. Does at least one policy say "Allow"?** If not, it's denied by default. Pick a scenario below and watch it go through the gates.

```diagram
{
 "type": "flow",
 "title": "Allow or deny? (simplified policy evaluation)",
 "nodes": [
  { "id": "deny", "label": "Any explicit Deny in any applicable policy?", "kind": "decision", "detail": "Identity, resource, SCP/RCP, boundary, session policy — an explicit deny anywhere ends evaluation." },
  { "id": "scp", "label": "Do Organizations SCPs (and RCPs) allow it?", "kind": "decision", "detail": "Guard rails: they never grant anything, they only limit. Every level of the OU tree must allow." },
  { "id": "resource", "label": "Same account: does a resource policy allow this principal?", "kind": "decision", "detail": "Within one account, an allow in either the resource policy or the identity policy is enough (with nuances for role sessions)." },
  { "id": "identity", "label": "Does an identity policy allow it?", "kind": "decision", "detail": "The role's attached and inline policies. Cross-account requests need an allow here AND in the target's resource policy." },
  { "id": "boundary", "label": "Permissions boundary (if any) allows it?", "kind": "decision", "detail": "The boundary caps what the role's identity policies can grant." },
  { "id": "allow", "label": "ALLOW", "kind": "ok", "detail": "Every gate passed." },
  { "id": "explicit", "label": "DENY (explicit)", "kind": "bad", "detail": "A Deny statement matched. Error message often names the policy type: 'with an explicit deny in a service control policy'." },
  { "id": "implicit", "label": "DENY (implicit)", "kind": "bad", "detail": "Nothing allowed it. The most common cause: a typo or wrong resource ARN in the allow statement." }
 ],
 "variants": [
  { "label": "Lambda reads its own bucket", "path": ["deny", "scp", "resource", "identity", "boundary", "allow"], "answers": { "deny": "no", "scp": "yes", "resource": "no resource policy", "identity": "yes", "boundary": "none set" }, "tone": "ok", "note": "The normal case: the role's policy allows `s3:GetObject` on `arn:aws:s3:::orders-docs/*`." },
  { "label": "policy says bucket, not objects", "path": ["deny", "scp", "resource", "identity", "implicit"], "answers": { "deny": "no", "scp": "yes", "resource": "no resource policy", "identity": "no — ARN lacks /*" }, "tone": "bad", "note": "`arn:aws:s3:::orders-docs` is the bucket; objects are `arn:aws:s3:::orders-docs/*`. Classic AccessDenied." },
  { "label": "SCP blocks the region", "path": ["deny", "explicit"], "answers": { "deny": "yes, SCP denies non-EU regions" }, "tone": "bad", "note": "Even AdministratorAccess can't override an SCP deny." },
  { "label": "role with a boundary", "path": ["deny", "scp", "resource", "identity", "boundary", "implicit"], "answers": { "deny": "no", "scp": "yes", "resource": "no resource policy", "identity": "yes (AdministratorAccess)", "boundary": "no — boundary allows only s3 and dynamodb" }, "tone": "bad", "note": "Boundaries let teams create roles safely: nothing they create can exceed the boundary." }
 ]
}
```

The playground at the top of this lesson runs a small policy evaluator over real-looking policies, step by step, including cross-account access and condition keys.

### Senior depth

**Debugging AccessDenied:**

1. Read the error: newer messages name the policy type that denied (`…because no identity-based policy allows the s3:GetObject action`, or `…with an explicit deny in a service control policy`).
2. Check **which principal** actually made the call (`aws sts get-caller-identity`; in the app, log the resolved role ARN at startup).
3. Check the **resource ARN** pattern (bucket vs objects, table vs `table/*/index/*` for GSIs), the **action** name, and **conditions** (`aws:SecureTransport`, `aws:SourceVpce`, `aws:RequestedRegion`, tags).
4. Use **IAM Access Analyzer** policy validation and the **policy simulator**; CloudTrail shows the exact request.

## Credentials in Java: roles, never keys

> **In plain words:** don't put AWS access keys in `application.yml` or in environment variables. Attach an IAM role to wherever the code runs (ECS task, Lambda, EKS pod, EC2 instance). The AWS SDK finds that role automatically and keeps temporary credentials refreshed. Your code just does `S3Client.create()`, with no credentials in sight.

### Senior depth

The AWS SDK for Java v2's `DefaultCredentialsProvider` tries, in order: Java system properties, environment variables, web identity token (IRSA), the shared profile files, container credentials (ECS task role, EKS Pod Identity), then the EC2 instance profile. In production you want one of the **role-based** sources to win — no access keys anywhere.

| Runs on | Gets credentials from |
|---|---|
| EC2 | Instance profile role (via IMDSv2 — require v2) |
| ECS / Fargate | **Task role** for the app; the *task execution role* is only for pulling images, logs and injecting secrets |
| EKS | EKS Pod Identity or IRSA (service-account-to-role mapping) |
| Lambda | The function's execution role |
| Developer laptop | IAM Identity Center (SSO) profiles: `aws sso login` |

```java
// Build clients once and reuse them: they're thread-safe and expensive to create
@Bean
S3Client s3() {
    return S3Client.builder()
        .region(Region.EU_WEST_1)
        .httpClientBuilder(AwsCrtHttpClient.builder())
        .build();        // DefaultCredentialsProvider: picks up the task/pod/function role
}
```

**Least privilege in practice:** one role per service; actions and resources scoped to what the service uses; conditions for extra safety (`aws:SecureTransport`, `aws:PrincipalOrgID` on resource policies); Access Analyzer to generate policies from CloudTrail activity and to find resources shared outside your organisation.

## Secrets and encryption

> **In plain words:** store database passwords and API keys in **Secrets Manager** (or **Parameter Store** for plain config), and let Spring load them at startup with one line of config. Data on disk in AWS is encrypted with **KMS** keys; for most services that's a checkbox. The only trap is that a KMS key has its own access policy, so a role that may read a bucket may still be unable to *decrypt* what's in it.

- **Secrets Manager** for credentials that rotate (database passwords, API keys) — built-in rotation for RDS/Aurora. **Parameter Store** for configuration and simpler secrets (SecureString), cheaper.
- **Spring Cloud AWS** loads them as properties at startup:

```yaml
spring:
  config:
    import:
      - aws-secretsmanager:/prod/orders/db
      - aws-parameterstore:/config/orders/
```

- On ECS you can also inject secrets as environment variables via the task definition (fetched by the execution role); refresh requires a new task.
- **KMS** keys encrypt everything at rest (S3, EBS, RDS, DynamoDB, SQS) — mostly a checkbox. For your own data, use **envelope encryption**: ask KMS for a data key, encrypt locally with it (AES-GCM), store the encrypted data key alongside the ciphertext. KMS never sees your data, and you avoid a KMS call per record (AWS Encryption SDK does this for you).
- KMS key policies are resource policies: a role's IAM allow is useless if the key policy doesn't let the account (or the role) use the key.

## VPC networking for Java services

> **In plain words:** think of three floors. **Public floor:** only the load balancer and the NAT gateway. **App floor:** your Spring Boot containers, reachable only from the load balancer. **Data floor:** the database, reachable only from the app. Each floor exists in two or three AZs. Security groups are the guards that enforce "only from X". Tap each layer below.

```diagram
{
 "type": "layers",
 "title": "A typical VPC for a Spring Boot service (per AZ)",
 "layout": "stack",
 "groups": [
  { "label": "Internet", "sub": "users, partners, third-party APIs", "detail": "Inbound reaches only the load balancer; outbound from private subnets goes through a NAT gateway." },
  { "label": "Public subnets", "sub": "ALB · NAT gateway", "tone": "warn", "detail": "Have a route to the Internet Gateway. Put only load balancers and NAT gateways here — never app servers or databases.", "items": [
    { "label": "ALB", "detail": "Security group allows 443 from the internet (or CloudFront)." },
    { "label": "NAT gateway", "detail": "Outbound internet for private subnets. Charged per hour and per GB processed — a common surprise on the bill." }
  ] },
  { "label": "Private app subnets", "sub": "ECS tasks / EKS pods / Lambda ENIs", "tone": "ok", "detail": "No inbound route from the internet. Security group allows 8080 only from the ALB's security group (SG referencing SG, not CIDRs).", "items": [
    { "label": "VPC endpoints", "detail": "Gateway endpoints for S3 and DynamoDB are free; interface endpoints (SQS, Secrets Manager, ECR…) keep traffic private and off the NAT." }
  ] },
  { "label": "Private data subnets", "sub": "Aurora / RDS · ElastiCache", "tone": "ok", "detail": "Security group allows 5432 only from the app's security group. Multi-AZ by default." }
 ]
}
```

### Senior depth

- **Security groups are stateful** (return traffic is allowed automatically) and can reference other security groups — the cleanest way to say "only the app may reach the database". **NACLs are stateless**, per subnet, and best left mostly default.
- **Every subnet lives in one AZ.** For high availability, use at least two (preferably three) AZs for each tier.
- **Cost traps:** NAT gateway data processing, and **cross-AZ traffic** (charged per GB in each direction) from chatty services or replicas in other AZs. VPC endpoints for S3/DynamoDB cut NAT costs to zero for those services.

## Surviving an AZ failure

> **In plain words:** assume one of your data centres (AZs) will go dark one day. To survive it: run your app in at least two AZs behind the load balancer, keep enough spare capacity that the surviving AZs can carry the load, and use a Multi-AZ database that switches to its standby automatically. The Java-specific trap: the JVM and your connection pool may keep talking to the *old* database address after the switch, so tune them for fast failover.

### Senior depth

- **Load balancer + targets in ≥ 2 AZs.** ALB is multi-AZ; make sure ECS services/EKS deployments spread tasks across AZs (spread placement, topology spread constraints).
- **Capacity for N−1:** with 3 AZs, size so the remaining two can carry the load (or let auto scaling add capacity quickly — it may compete with everyone else during a real AZ event).
- **Databases:** RDS Multi-AZ or Aurora with a replica in another AZ. Aurora failover typically completes in tens of seconds; the writer endpoint's DNS then points to the new writer.
- **The Java DNS trap:** the JVM caches DNS results (`networkaddress.cache.ttl`, 30 s by default without a security manager — and *forever* if one is installed). Connection pools also keep connections to the old writer. Set a low TTL (e.g. `networkaddress.cache.ttl=5` in `java.security` or `Security.setProperty` at startup), use the **AWS Advanced JDBC Wrapper** (fast failover plugin that knows the Aurora topology) or **RDS Proxy**, and let Hikari evict broken connections.
- **Stateless services:** sessions and caches in ElastiCache/DynamoDB, not in memory, so any task can serve any request.
- **Test it:** AWS Fault Injection Service can simulate AZ power interruptions; game-day your failover before production does.

**Cost levers that don't hurt reliability:** Graviton instances/Fargate ARM, Compute Savings Plans for steady base load, Spot for fault-tolerant batch and stateless workers (handle the 2-minute interruption notice), right-sizing from real metrics, S3 lifecycle policies, gateway endpoints instead of NAT for S3/DynamoDB, and keeping chatty services in the same AZ when it's safe.

## Worked example: cross-account AccessDenied

**Symptom.** A new reporting service in account **B** (`111122223333`) had to read invoices from bucket `acme-invoices` in account **A**. Every `GetObject` failed with `AccessDenied`, although the service's role had `s3:GetObject` on `arn:aws:s3:::acme-invoices/*`.

**Step 1 — who's calling?** Startup log of `sts:GetCallerIdentity`: `arn:aws:sts::111122223333:assumed-role/reporting-task-role/…`. Correct role.

**Step 2 — cross-account rule.** For cross-account access, **both** sides must allow: the identity policy in B *and* the bucket policy in A. The bucket policy only allowed account A's principals → implicit deny.

**Step 3 — fix the bucket policy (account A):**

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111122223333:role/reporting-task-role" },
  "Action": "s3:GetObject",
  "Resource": "arn:aws:s3:::acme-invoices/*",
  "Condition": { "Bool": { "aws:SecureTransport": "true" } }
}
```

**Step 4 — still denied!** The objects were encrypted with a customer-managed **KMS key** in account A. Decrypting needs `kms:Decrypt` allowed in the KMS **key policy** for the role, and in the role's identity policy. After adding both, reads worked.

**How to tell it in an interview.** "Cross-account access needs an allow on both sides: the caller's identity policy and the resource's policy. And with SSE-KMS, the KMS key policy is a third resource policy that must allow decrypt. I check the caller identity, the resource ARN pattern, conditions, and use the error message and CloudTrail to see which policy type denied."

## Cheat sheet

- **Explicit deny > everything; otherwise need an allow, and SCPs/boundaries must not cap it.**
- **Same account:** identity *or* resource policy allow (no deny). **Cross-account:** both.
- **S3 ARNs:** bucket `arn:aws:s3:::b` vs objects `arn:aws:s3:::b/*`.
- **No access keys:** task role, Pod Identity/IRSA, Lambda role, instance profile (IMDSv2), SSO for humans.
- **ECS task role ≠ task execution role.**
- **Secrets:** Secrets Manager (rotation) / Parameter Store; `spring.config.import`; KMS key policies matter.
- **VPC:** ALB + NAT in public subnets; apps and DBs private; SG-to-SG rules; gateway endpoints for S3/DynamoDB.
- **AZ resilience:** ≥ 2–3 AZs per tier, N−1 capacity, Multi-AZ databases, low JVM DNS TTL + AWS JDBC Wrapper or RDS Proxy.
- **Cost:** Graviton, Savings Plans, Spot for stateless/batch, watch NAT and cross-AZ data.

<!-- signals -->
- States the IAM evaluation logic precisely, including cross-account and guard rails (SCPs, boundaries).
- Gets credentials from roles everywhere and knows the SDK's default provider chain and the ECS task vs execution role split.
- Designs VPCs with private app/data tiers, SG references and endpoints, and knows the cost implications.
- Plans for AZ failure end to end, including JVM DNS caching and connection pools during database failover.
- Debugs AccessDenied methodically: caller identity, ARN, conditions, policy type in the error, CloudTrail.

<!-- pitfalls -->
- Long-lived access keys in environment variables or code.
- `Resource: "*"` and `Action: "*"` to "make it work".
- Forgetting the KMS key policy when using SSE-KMS or encrypted queues.
- App servers or databases in public subnets.
- A single-AZ deployment behind a multi-AZ load balancer.
- Leaving JVM DNS caching and stale pooled connections unhandled during Aurora failover.

<!-- questions -->
### Q: How does AWS decide whether a request is allowed?
Default is deny. If any applicable policy has a matching explicit Deny, the request is denied. Otherwise, Organizations SCPs (and RCPs) must allow it, then there must be an Allow from an identity-based policy or (in the same account) a resource-based policy, and any permissions boundary and session policy must also allow it. Cross-account requests need an Allow in both the caller's identity policy and the target's resource policy. Anything not explicitly allowed is implicitly denied.

### Q: [Core] Why use IAM roles instead of access keys for applications?
Roles give temporary credentials via STS that rotate automatically and expire, are bound to where the code runs (task, pod, function, instance), and can't leak as long-lived secrets in code, images or logs. The SDK's default credentials provider picks them up with no code. Access keys are long-lived, must be stored and rotated manually, and are a top cause of breaches.

### Q: What's the difference between an ECS task role and a task execution role?
The task execution role is used by the ECS agent/Fargate to set the task up: pull the image from ECR, write logs to CloudWatch, and fetch secrets referenced in the task definition. The task role is what your application code uses to call AWS APIs (S3, SQS, DynamoDB). Keep them separate and least-privilege; app permissions on the execution role is a common mistake.

### Q: [Advanced] Security groups vs NACLs?
Security groups attach to network interfaces, are stateful (return traffic allowed automatically), support only allow rules, and can reference other security groups — ideal for "only the app tier may reach the DB". NACLs apply to whole subnets, are stateless (rules needed in both directions, including ephemeral ports), support allow and deny, and are evaluated in rule-number order — useful for coarse subnet-level blocks, usually left near default.

### Q: How do you make a Spring Boot service on AWS survive an Availability Zone outage?
Run every tier in at least two (ideally three) AZs: ALB across AZs, ECS/EKS tasks spread across AZs with capacity for N−1, stateless services with external session/cache stores, and Multi-AZ RDS or Aurora with replicas in other AZs. Make the app handle database failover: low JVM DNS TTL, the AWS Advanced JDBC Wrapper or RDS Proxy, connection validation and eviction in Hikari, and retries with back-off for idempotent operations. Test with Fault Injection Service.

### Q: [Expert] Explain envelope encryption with KMS.
Instead of sending data to KMS, you call `GenerateDataKey` to get a plaintext data key and the same key encrypted under a KMS key. You encrypt the data locally (e.g. AES-GCM) with the plaintext key, discard it, and store the encrypted data key next to the ciphertext. To decrypt, you call KMS `Decrypt` on the small encrypted data key, then decrypt the data locally. KMS never sees the data, payload size limits don't matter, KMS calls are minimised (and can be cached), and access is controlled by the KMS key policy plus IAM. The AWS Encryption SDK implements this pattern.
